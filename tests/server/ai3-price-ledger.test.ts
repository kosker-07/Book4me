// AI3 (#549) price path: S1-174g..k. An approved assistant price change must reach the ledger, not only
// bookings.total: one compensating entry keeps the party's receivable equal to the new total. The write and the
// entry are one statement, so a ledger failure rolls the price back.
//
// Contract: server/ai/assistant-actions.ts applyPrice -> SELECT assistant_apply_price_change(booking, agency, total)
// (migration 197). The function keeps no row lock: it re-reads the total and applies a conditional UPDATE.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
let db: Pool;

const dmcA = "1a3f0000-0000-4000-8000-000000000001";
const subS = "1a3f0000-0000-4000-8000-000000000002";
const dmcB = "1a3f0000-0000-4000-8000-000000000003";
const hotelA = "1a3f0000-0000-4000-8000-000000000011";
const roomA = "1a3f0000-0000-4000-8000-000000000021";
const rateA = "1a3f0000-0000-4000-8000-000000000031";
const inv1 = "1a3f0000-0000-4000-8000-000000000061";
const inv2 = "1a3f0000-0000-4000-8000-000000000062";
const bookingS = "1a3f0000-0000-4000-8000-000000000041";
const bookingQ = "1a3f0000-0000-4000-8000-000000000042";
const userS1 = "1a3f0000-0000-4000-8000-000000000051";
const userS2 = "1a3f0000-0000-4000-8000-000000000052";
const userB1 = "1a3f0000-0000-4000-8000-000000000053";

const actions = () => import("../../server/ai/assistant-actions");
const proposePrice = (value: number, { bookingId = bookingS, tenantId = subS, actorId = userS1 } = {}) => ({
  actorId, tenantId, scope: "read_action", kind: "booking_price",
  bookingId, value, reason: "guest asked for a discount",
});

const adjustEntries = async (booking = bookingS) => (await db.query(
  `SELECT e.id, e.book_owner_id, e.description FROM ledger_entries e
    WHERE e.booking_id=$1 AND e.kind='booking_price_adjust' ORDER BY e.posted_at, e.id`, [booking])).rows;
const total = async (booking = bookingS) => Number((await db.query("SELECT total FROM bookings WHERE id=$1", [booking])).rows[0].total);
/** What the sub-agency still owes its DMC in the DMC's own book. */
const receivable = async () => Number((await db.query(
  `SELECT coalesce(sum(l.debit - l.credit),0) AS n FROM ledger_entries e JOIN ledger_lines l ON l.entry_id=e.id
    WHERE e.booking_id=$1 AND e.book_owner_id=$2 AND e.kind IN ('booking','booking_price_adjust')
      AND l.party_kind='sub' AND l.party_agency_id=$3`, [bookingS, dmcA, subS])).rows[0].n);
/** What the buyer DMC still owes the seller DMC in the operator book. */
const dmcBalance = async (booking = bookingQ) => Number((await db.query(
  `SELECT coalesce(sum(l.debit - l.credit),0) AS n FROM ledger_entries e JOIN ledger_lines l ON l.entry_id=e.id
    WHERE e.booking_id=$1 AND e.book_owner_id IS NULL AND e.kind IN ('booking','booking_price_adjust')
      AND l.party_kind='dmc' AND l.party_agency_id=$2`, [booking, dmcB])).rows[0].n);
const auditCount = async () => Number((await db.query(
  "SELECT count(*) AS n FROM audit_logs WHERE entity_id=$1 AND action='assistant:booking_price'", [bookingS])).rows[0].n);

before(async () => { if (!skip) db = new Pool({ connectionString: url }); });
after(async () => { if (!skip) await db.end() });

beforeEach(async () => {
  if (skip) return;
  await db.query(`TRUNCATE ledger_lines, ledger_entries, booking_nights, inventory_daily, bookings, booking_status_history,
    rate_plans, rooms, hotels, agencies, users, approval_queue, approval_votes, audit_logs CASCADE`);
  await db.query(`INSERT INTO agencies(id,name,type,parent_agency_id) VALUES
    ($1,'AI3 DMC A','master',NULL),($2,'AI3 Sub S','sub',$1),($3,'AI3 DMC B','master',NULL)`, [dmcA, subS, dmcB]);
  await db.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'AI3 Ledger Hotel','Antalya','active')", [hotelA, dmcA]);
  await db.query("INSERT INTO rooms(id,hotel_id,name) VALUES($1,$2,'Double')", [roomA, hotelA]);
  await db.query("INSERT INTO rate_plans(id,room_id,board_name,currency) VALUES($1,$2,'AI3','EUR')", [rateA, roomA]);
  await db.query("INSERT INTO inventory_daily(id,rate_plan_id,stay_date,price,allotment) VALUES($1,$2,'2026-12-01',100,5),($3,$2,'2026-12-02',100,5)", [inv1, rateA, inv2]);
  await db.query(`INSERT INTO users(id,agency_id,email,role,password_hash) VALUES
    ($1,$4,'ai3p-s1@example.test','sub_agency','x'),($2,$4,'ai3p-s2@example.test','sub_agency','x'),($3,$5,'ai3p-b1@example.test','master_agency','x')`,
    [userS1, userS2, userB1, subS, dmcB]);
  // A sub-agency sale of 2 x 120: 240 belongs to the DMC's own book once the booking is approved.
  await db.query(`INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,guest_first_name,guest_last_name)
    VALUES($1,'AI3-P-1',$2,$3,$4,'2026-12-01','2026-12-03',1,240,'EUR','pending','Ada','Lovelace')`, [bookingS, subS, hotelA, rateA]);
  await db.query(`INSERT INTO booking_nights(booking_id,stay_date,inventory_id,rooms,net_price,markup_type,markup_value,sell_price,currency) VALUES
    ($1,'2026-12-01',$2,1,100,'percent',20,120,'EUR'),($1,'2026-12-02',$3,1,100,'percent',20,120,'EUR')`, [bookingS, inv1, inv2]);
  await db.query("UPDATE bookings SET status='approved' WHERE id=$1", [bookingS]);
  const { registerAssistantActionHandlers } = await actions();
  registerAssistantActionHandlers();
});

test("S1-174g an approved assistant price change posts a compensating ledger entry, so the receivable equals the new total", async () => {
  const { proposeAssistantAction, decideAssistantAction } = await actions();
  assert.equal(await receivable(), 240);
  const { approvalId } = await proposeAssistantAction(db, proposePrice(200) as any);
  assert.equal(await total(), 240, "a proposal must not touch the price");
  const res = await decideAssistantAction(db, { approvalId, userId: userS1, tenantId: subS, role: "sub_agency", decision: "approve" });
  assert.equal(res?.state, "approved");
  assert.equal(await total(), 200);
  const entries = await adjustEntries();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].book_owner_id, dmcA);
  const lines = (await db.query(
    `SELECT l.party_kind, l.party_agency_id, l.debit::float AS debit, l.credit::float AS credit
       FROM ledger_lines l WHERE l.entry_id=$1 ORDER BY l.party_kind`, [entries[0].id])).rows;
  assert.deepEqual(lines.map((l: any) => [l.party_kind, l.party_agency_id, l.debit, l.credit]),
    [["dmc", dmcA, 40, 0], ["sub", subS, 0, 40]]);
  assert.equal(await receivable(), 200, "the ledger receivable follows the new price");
  const operator = await db.query("SELECT count(*) AS n FROM ledger_entries WHERE booking_id=$1 AND book_owner_id IS NULL", [bookingS]);
  assert.equal(Number(operator.rows[0].n), 0, "a DMC's own sale posts nothing in the operator book");
  assert.equal(await auditCount(), 1);
});

test("S1-174h approving twice posts one entry and writes one audit row", async () => {
  const { proposeAssistantAction, decideAssistantAction } = await actions();
  const { approvalId } = await proposeAssistantAction(db, proposePrice(200) as any);
  const input = { approvalId, userId: userS1, tenantId: subS, role: "sub_agency", decision: "approve" as const };
  assert.equal((await decideAssistantAction(db, input))?.state, "approved");
  assert.equal((await decideAssistantAction(db, input))?.state, "approved");
  assert.equal((await adjustEntries()).length, 1);
  assert.equal(await auditCount(), 1);
  assert.equal(await receivable(), 200);
});

test("S1-174i rejecting an assistant price change writes neither the total nor the ledger", async () => {
  const { proposeAssistantAction, decideAssistantAction } = await actions();
  const { approvalId } = await proposeAssistantAction(db, proposePrice(200) as any);
  const res = await decideAssistantAction(db, { approvalId, userId: userS1, tenantId: subS, role: "sub_agency", decision: "reject" });
  assert.equal(res?.state, "rejected");
  assert.equal(await total(), 240);
  assert.equal((await adjustEntries()).length, 0);
  assert.equal(await receivable(), 240);
  assert.equal(await auditCount(), 0);
});

test("S1-174j another tenant or another user cannot approve a price change (404)", async () => {
  const { proposeAssistantAction, decideAssistantAction } = await actions();
  const { approvalId } = await proposeAssistantAction(db, proposePrice(200) as any);
  assert.equal(await decideAssistantAction(db, { approvalId, userId: userB1, tenantId: dmcB, role: "system_admin", decision: "approve" }), null);
  assert.equal(await decideAssistantAction(db, { approvalId, userId: userS2, tenantId: subS, role: "sub_agency", decision: "approve" }), null);
  assert.equal(await total(), 240);
  assert.equal((await adjustEntries()).length, 0);
  assert.equal(await auditCount(), 0);
  assert.equal((await db.query("SELECT state FROM approval_queue WHERE id=$1", [approvalId])).rows[0].state, "pending");
});

test("S1-174k a ledger failure rolls the price back and reopens the approval", async () => {
  const { proposeAssistantAction, decideAssistantAction } = await actions();
  const { approvalId } = await proposeAssistantAction(db, proposePrice(200) as any);
  await db.query(`CREATE FUNCTION ai3_ledger_down() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'ledger unavailable'; END $$`);
  await db.query(`CREATE TRIGGER ai3_ledger_down BEFORE INSERT ON ledger_entries FOR EACH ROW
    WHEN (NEW.kind = 'booking_price_adjust') EXECUTE FUNCTION ai3_ledger_down()`);
  try {
    await assert.rejects(
      () => decideAssistantAction(db, { approvalId, userId: userS1, tenantId: subS, role: "sub_agency", decision: "approve" }),
      /ledger unavailable/);
  } finally {
    await db.query("DROP TRIGGER IF EXISTS ai3_ledger_down ON ledger_entries");
    await db.query("DROP FUNCTION IF EXISTS ai3_ledger_down()");
  }
  assert.equal(await total(), 240, "the price write is rolled back with the failed entry");
  assert.equal((await adjustEntries()).length, 0);
  assert.equal(await auditCount(), 0);
  const queue = (await db.query("SELECT state, result FROM approval_queue WHERE id=$1", [approvalId])).rows[0];
  assert.equal(queue.state, "pending", "the item reopens so the next approval retries it");
  assert.match(queue.result, /^FAILED: ledger unavailable/);
});

test("S1-174l migration 197 keeps the ledger kinds added earlier (ai_cost, booking_cancel_penalty)", async () => {
  const def = (await db.query(
    `SELECT pg_get_constraintdef(oid) AS d FROM pg_constraint
      WHERE conname='ledger_entries_kind_check' AND conrelid='ledger_entries'::regclass`)).rows[0]?.d ?? "";
  for (const kind of ["booking", "reversal", "ai_cost", "booking_cancel_penalty", "booking_price_adjust"]) {
    assert.match(def, new RegExp(`'${kind}'`), `kind ${kind} must stay allowed`);
  }
});

test("S1-174m a second price change adjusts from the posted adjust lines, not from the original sale (sub branch)", async () => {
  const { proposeAssistantAction, decideAssistantAction } = await actions();
  const approve = async (value: number) => {
    const { approvalId } = await proposeAssistantAction(db, proposePrice(value) as any);
    const res = await decideAssistantAction(db, { approvalId, userId: userS1, tenantId: subS, role: "sub_agency", decision: "approve" });
    assert.equal(res?.state, "approved");
  };
  assert.equal(await receivable(), 240);
  await approve(100);
  assert.equal(await total(), 100);
  await approve(120);
  assert.equal(await total(), 120, "the second approval applies the second price");
  const entries = await adjustEntries();
  assert.deepEqual(entries.map(e => e.book_owner_id), [dmcA, dmcA], "one entry per price change, both in the DMC book");
  const amounts = [];
  for (const entry of entries) {
    const line = (await db.query(
      `SELECT (l.debit - l.credit)::float AS n FROM ledger_lines l
        WHERE l.entry_id=$1 AND l.party_kind='sub' AND l.party_agency_id=$2`, [entry.id, subS])).rows[0];
    amounts.push(Number(line.n));
  }
  assert.deepEqual(amounts, [-140, 20], "the second change moves the receivable by 120-100 only");
  assert.equal(await receivable(), 120, "the receivable equals the newest total, not 100 + (120-100) twice");
});

test("S1-174m the second price change also adjusts from the posted lines in the operator book (marketplace branch)", async () => {
  const { proposeAssistantAction, decideAssistantAction } = await actions();
  // A marketplace sale by DMC B: the operator book carries the buyer DMC's receivable to the seller DMC.
  await db.query(`INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,guest_first_name,guest_last_name)
    VALUES($1,'AI3-P-2',$2,$3,$4,'2026-12-01','2026-12-03',1,240,'EUR','pending','Grace','Hopper')`, [bookingQ, dmcB, hotelA, rateA]);
  await db.query(`INSERT INTO booking_nights(booking_id,stay_date,inventory_id,rooms,net_price,markup_type,markup_value,sell_price,currency,marketplace_buyer_cost,marketplace_platform_margin) VALUES
    ($1,'2026-12-01',$2,1,100,'percent',20,120,'EUR',110,10),($1,'2026-12-02',$3,1,100,'percent',20,120,'EUR',110,10)`, [bookingQ, inv1, inv2]);
  await db.query("UPDATE bookings SET status='approved' WHERE id=$1", [bookingQ]);
  assert.equal(await dmcBalance(), 220, "the operator book posts the marketplace buyer cost");
  assert.equal(await total(bookingQ), 240);
  const approveQ = async (value: number) => {
    const { approvalId } = await proposeAssistantAction(db, proposePrice(value, { bookingId: bookingQ, tenantId: dmcB, actorId: userB1 }) as any);
    const res = await decideAssistantAction(db, { approvalId, userId: userB1, tenantId: dmcB, role: "master_agency", decision: "approve" });
    assert.equal(res?.state, "approved");
  };
  await approveQ(100);
  await approveQ(120);
  assert.equal(await total(bookingQ), 120);
  assert.equal((await adjustEntries(bookingQ)).length, 2, "both changes posted their entry in the operator book");
  assert.equal(await dmcBalance(), 120, "the marketplace receivable follows the newest price, without double counting");
});

test("S1-174n a price change after a zero price still posts its ledger entry (sub branch)", async () => {
  const { proposeAssistantAction, decideAssistantAction } = await actions();
  const approve = async (value: number) => {
    const { approvalId } = await proposeAssistantAction(db, proposePrice(value) as any);
    const res = await decideAssistantAction(db, { approvalId, userId: userS1, tenantId: subS, role: "sub_agency", decision: "approve" });
    assert.equal(res?.state, "approved");
  };
  assert.equal(await receivable(), 240);
  await approve(100);
  assert.equal(await receivable(), 100);
  await approve(0);
  assert.equal(await total(), 0);
  assert.equal(await receivable(), 0, "a zero price drives the receivable to zero, not away from the ledger");
  await approve(80);
  assert.equal(await total(), 80);
  assert.equal((await adjustEntries()).length, 3, "the change after a zero price still posts its entry");
  assert.equal(await receivable(), 80, "the receivable equals the newest total after it passed through zero");
});

test("S1-174n a price change after a zero price still posts in the operator book (marketplace branch)", async () => {
  const { proposeAssistantAction, decideAssistantAction } = await actions();
  await db.query(`INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,guest_first_name,guest_last_name)
    VALUES($1,'AI3-P-3',$2,$3,$4,'2026-12-01','2026-12-03',1,240,'EUR','pending','Alan','Turing')`, [bookingQ, dmcB, hotelA, rateA]);
  await db.query(`INSERT INTO booking_nights(booking_id,stay_date,inventory_id,rooms,net_price,markup_type,markup_value,sell_price,currency,marketplace_buyer_cost,marketplace_platform_margin) VALUES
    ($1,'2026-12-01',$2,1,100,'percent',20,120,'EUR',110,10),($1,'2026-12-02',$3,1,100,'percent',20,120,'EUR',110,10)`, [bookingQ, inv1, inv2]);
  await db.query("UPDATE bookings SET status='approved' WHERE id=$1", [bookingQ]);
  assert.equal(await dmcBalance(), 220);
  const approveQ = async (value: number) => {
    const { approvalId } = await proposeAssistantAction(db, proposePrice(value, { bookingId: bookingQ, tenantId: dmcB, actorId: userB1 }) as any);
    const res = await decideAssistantAction(db, { approvalId, userId: userB1, tenantId: dmcB, role: "master_agency", decision: "approve" });
    assert.equal(res?.state, "approved");
  };
  await approveQ(100);
  assert.equal(await dmcBalance(), 100);
  await approveQ(0);
  assert.equal(await total(bookingQ), 0);
  assert.equal(await dmcBalance(), 0);
  await approveQ(80);
  assert.equal(await total(bookingQ), 80);
  assert.equal((await adjustEntries(bookingQ)).length, 3, "the change after a zero price still posts in the operator book");
  assert.equal(await dmcBalance(), 80, "the marketplace receivable follows the newest total after it passed through zero");
});
