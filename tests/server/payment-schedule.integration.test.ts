import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "payment-schedule-integration-secret-at-least-32";

let pool: any, server: Server, base: string;
let hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;

async function get(p: string, token: string) {
  const r = await fetch(base + p, { headers: { authorization: "Bearer " + token } });
  return { status: r.status, body: (r.headers.get("content-type") ?? "").includes("json") ? await r.json() as any : null };
}

async function post(p: string, token: string, body: unknown) {
  const r = await fetch(base + p, { method: "POST", headers: { "content-type": "application/json", "x-requested-with": "bed4book", authorization: "Bearer " + token }, body: JSON.stringify(body) });
  const raw = await r.text();
  return { status: r.status, body: raw ? JSON.parse(raw) as any : null };
}

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword, issueSession } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0); base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });
beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE ledger_lines, ledger_entries, agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings, booking_status_history,
    booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups, fx_rate_history, proforma_counters CASCADE`);
});

/** A owns hotelA, B owns hotelB, C is unrelated, subA belongs to A. */
async function world() {
  const id = () => randomUUID();
  const a = id(), b = id(), c = id(), subA = id(), subB = id();
  for (const [agencyId, name, type, parent] of [[a, "Alpha DMC", "master", null], [b, "Bravo DMC", "master", null],
    [c, "Charlie DMC", "master", null], [subA, "Alpha Sub", "sub", a], [subB, "Bravo Sub", "sub", b]])
    await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,$2,$3,$4)", [agencyId, name, type, parent]);
  const t: Record<string, string> = {};
  for (const [key, role, agencyId] of [["admin", "system_admin", null], ["masterA", "master_agency", a], ["masterB", "master_agency", b],
    ["masterC", "master_agency", c], ["subA", "sub_agency", subA], ["subB", "sub_agency", subB]] as const) {
    const uid = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [uid, `ps-${key}@test.local`, hashPassword("integration-password-1"), role, agencyId]);
    t[key] = issueSession({ sub: uid, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  }
  const hotel = async (owner: string, name: string) => {
    const h = id(), r = id(), p = id();
    await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,$3,'Antalya','active')", [h, owner, name]);
    await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Double')", [r, h]);
    await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency) VALUES ($1,$2,'BB','EUR')", [p, r]);
    return { h, p };
  };
  const hotelA = await hotel(a, "Alpha Hotel"), hotelB = await hotel(b, "Bravo Hotel");
  return { a, b, c, subA, subB, t, hotelA, hotelB };
}

/** Insert a booking for `seller`'s hotel, then flip it to `status`. Booking nights freeze the
 *  operator's net owed to the seller; an operator-book marketplace entry posts on approval. */
async function booking(w: Awaited<ReturnType<typeof world>>, opts: {
hotelId: string; ratePlanId: string; buyer: string; checkOut: string; net: number; rooms: number;
  margin?: number; buyerCost?: number; status?: string; total?: number;
}) {
  const bookingId = randomUUID(), stayDate = "2027-03-09";
  const checkIn = "2027-03-08";
  await pool.query(`INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,guest_first_name,guest_last_name)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'EUR',$10,'Test','Guest')`,
    [bookingId, "PS-" + bookingId.slice(0, 8), opts.buyer, opts.hotelId, opts.ratePlanId, checkIn, opts.checkOut, opts.rooms, opts.total ?? 0, opts.status ?? "pending"]);
  await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,$3,9) ON CONFLICT (rate_plan_id,stay_date) DO NOTHING", [opts.ratePlanId, stayDate, opts.net]);
  const inv = (await pool.query("SELECT id FROM inventory_daily WHERE rate_plan_id=$1 AND stay_date=$2", [opts.ratePlanId, stayDate])).rows[0].id;
  await pool.query(`INSERT INTO booking_nights(booking_id,stay_date,inventory_id,rooms,net_price,markup_type,markup_value,sell_price,currency,
      marketplace_platform_margin_percent,marketplace_platform_margin,marketplace_buyer_cost)
    VALUES ($1,$2,$3,$4,$5,'percent',0,$6,'EUR',10,$7,$8)`,
    [bookingId, stayDate, inv, opts.rooms, opts.net, opts.net + 10, opts.margin ?? 0, opts.buyerCost ?? null]);
  if ((opts.status ?? "pending") !== "pending") await pool.query("UPDATE bookings SET status=$2 WHERE id=$1", [bookingId, opts.status]);
  return bookingId;
}

/** Signs a contract version for the given sides, with the system admin as the signer. */
async function signContract(contractId: string, agencyId: string, sides: ("bed4book" | "dmc")[] = ["bed4book", "dmc"]) {
  const userId = (await pool.query("SELECT id FROM users WHERE email = 'ps-admin@test.local'")).rows[0].id;
  for (const side of sides)
    await pool.query(`INSERT INTO dmc_signatures(id, agency_id, contract_id, side, signer_user_id, language, accepted)
      VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, true)`, [agencyId, contractId, side, userId, side === "dmc" ? "en" : null]);
}

/** The net the operator book credits the seller for one booking — the amount the operator owes. */
async function sellerCredit(bookingId: string, seller: string) {
  const r = (await pool.query(
    `SELECT round(sum(l.credit), 2)::text AS amount
       FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id
      WHERE e.booking_id = $1 AND e.book_owner_id IS NULL AND l.party_agency_id = $2 AND l.credit > 0`, [bookingId, seller])).rows[0];
  return r?.amount ?? null;
}

test("M221/S1-102: each approved booking shows its operator net owed and the default due date; cancelled/pending absent", { skip }, async () => {
  const w = await world();
  // Alpha owns the hotel (net 100 x 2 rooms = 200); the buyer is a marketplace sub of Bravo.
  const approved = await booking(w, { hotelId: w.hotelA.h, ratePlanId: w.hotelA.p, buyer: w.subB,
    checkOut: "2027-03-10", net: 100, rooms: 2, margin: 10, buyerCost: 110 });
  await pool.query("UPDATE bookings SET status='approved' WHERE id=$1", [approved]);
  const cancelled = await booking(w, { hotelId: w.hotelA.h, ratePlanId: w.hotelA.p, buyer: w.subB,
    checkOut: "2027-03-10", net: 999, rooms: 1, status: "cancelled" });
  const pending = await booking(w, { hotelId: w.hotelA.h, ratePlanId: w.hotelA.p, buyer: w.subB,
    checkOut: "2027-03-10", net: 500, rooms: 1, status: "pending" });

  const res = await get("/api/finance/payment-schedule", w.t.admin!);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.items.length, 1, "only the approved booking is listed");
  const item = res.body.items[0];
  assert.equal(item.checkOut, "2027-03-10");
  assert.equal(item.dueDate, "2027-03-26", "default: first Friday on/after check-out +14 days");
  assert.equal(item.dmcId, w.a);
  assert.equal(item.dmcName, "Alpha DMC");
  assert.equal(item.currency, "EUR");
  assert.equal(item.amount, "200.00", "net owed to the seller DMC, minor-unit exact");
  assert.equal(item.amount, await sellerCredit(approved, w.a), "amount equals the ledger's seller credit for that booking");
  assert.ok(!JSON.stringify(res.body).includes(String(cancelled)) && !JSON.stringify(res.body).includes(String(pending)));
});

test("M221: ?from&to filters on the computed due date and rejects an inverted range", { skip }, async () => {
  const w = await world();
  await booking(w, { hotelId: w.hotelA.h, ratePlanId: w.hotelA.p, buyer: w.subB,
    checkOut: "2027-03-10", net: 100, rooms: 1, margin: 10, buyerCost: 110, status: "approved" });
  await booking(w, { hotelId: w.hotelA.h, ratePlanId: w.hotelA.p, buyer: w.subB,
    checkOut: "2027-04-09", net: 100, rooms: 1, margin: 10, buyerCost: 110, status: "approved" });
  const all = (await get("/api/finance/payment-schedule", w.t.admin!)).body.items;
  assert.equal(all.length, 2);
  assert.deepEqual(all.map((x: any) => x.dueDate).sort(), ["2027-03-26", "2027-04-23"]);
  const filtered = await get("/api/finance/payment-schedule?from=2027-03-26&to=2027-03-26", w.t.admin!);
  assert.equal(filtered.status, 200);
  assert.deepEqual(filtered.body.items.map((x: any) => x.checkOut), ["2027-03-10"]);
  const inverted = await get("/api/finance/payment-schedule?from=2027-04-01&to=2027-03-01", w.t.admin!);
  assert.equal(inverted.status, 400);
  assert.equal(inverted.body.error, "INVALID_DATE_RANGE");
  const laterOnly = await get("/api/finance/payment-schedule?from=2027-04-01", w.t.admin!);
  assert.equal(laterOnly.status, 200);
  assert.deepEqual(laterOnly.body.items.map((x: any) => x.checkOut), ["2027-04-09"],
    "a from past the earlier booking's due date still returns the later one");
});

test("M221: the range is applied in SQL, so the 5000-row limit cannot hide later bookings", { skip }, async () => {
  const w = await world();
  await pool.query(`INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,guest_first_name,guest_last_name)
    SELECT gen_random_uuid(), 'PS-BULK-' || i, $1, $2, $3, DATE '2026-12-01' + (i % 5), DATE '2027-01-01' + (i % 5), 1, 0, 'EUR', 'approved', 'Bulk', 'Guest'
      FROM generate_series(1, 5005) AS i`, [w.subB, w.hotelA.h, w.hotelA.p]);
  await booking(w, { hotelId: w.hotelA.h, ratePlanId: w.hotelA.p, buyer: w.subB,
    checkOut: "2027-06-11", net: 100, rooms: 1, margin: 10, buyerCost: 110, status: "approved" });
  const capped = await get("/api/finance/payment-schedule", w.t.admin!);
  assert.equal(capped.body.items.length, 5000, "the unfiltered list keeps its 5000-row cap");
  const filtered = await get("/api/finance/payment-schedule?from=2027-06-01", w.t.admin!);
  assert.equal(filtered.status, 200);
  assert.deepEqual(filtered.body.items.map((x: any) => x.checkOut), ["2027-06-11"]);
});

test("M222: a DMC sees only its own payables; another DMC's book 404s like the ledger; sub-agency 403; operator sees both", { skip }, async () => {
  const w = await world();
  await booking(w, { hotelId: w.hotelA.h, ratePlanId: w.hotelA.p, buyer: w.subB,
    checkOut: "2027-03-10", net: 100, rooms: 1, margin: 10, buyerCost: 110, status: "approved" });
  await booking(w, { hotelId: w.hotelB.h, ratePlanId: w.hotelB.p, buyer: w.subA,
    checkOut: "2027-03-12", net: 50, rooms: 1, margin: 5, buyerCost: 55, status: "approved" });

  const admin = await get("/api/finance/payment-schedule", w.t.admin!);
  assert.equal(admin.status, 200);
  assert.deepEqual(admin.body.items.map((x: any) => x.dmcId).sort(), [w.a, w.b].sort(), "operator sees both sellers");

  const aOwn = await get("/api/finance/payment-schedule", w.t.masterA!);
  assert.equal(aOwn.status, 200);
  assert.deepEqual(aOwn.body.items.map((x: any) => x.dmcId), [w.a], "a DMC sees only payables owed to it");
  assert.ok(!JSON.stringify(aOwn.body).includes("Bravo"));

  const bOwn = await get("/api/finance/payment-schedule?book=operator", w.t.masterB!);
  assert.deepEqual(bOwn.body.items.map((x: any) => x.dmcId), [w.b], "?book=operator still scopes a DMC to itself");

  const adminB = await get(`/api/finance/payment-schedule?book=${w.b}`, w.t.admin!);
  assert.deepEqual(adminB.body.items.map((x: any) => x.dmcId), [w.b], "operator can narrow to one seller");

  const foreign = await get(`/api/finance/payment-schedule?book=${w.b}`, w.t.masterA!);
  const missing = await get(`/api/finance/payment-schedule?book=${randomUUID()}`, w.t.masterA!);
  assert.deepEqual([foreign.status, foreign.body], [missing.status, missing.body]);
  assert.equal(foreign.status, 404);

  assert.equal((await get("/api/finance/payment-schedule", w.t.subA!)).status, 403);
  assert.equal((await get("/api/finance/payment-schedule", w.t.masterC!)).body.items.length, 0);
});

test("M224/S1-102: a signed contract version in force on check-out sets the payout offset and weekday", { skip }, async () => {
  const w = await world();
  // v1 covers early 2027 with no override (the default rule); v2 starts on 2027-04-01 with offset 30, Monday.
  const contractId = () => randomUUID();
  const v1 = contractId(), v2 = contractId();
  await pool.query(`INSERT INTO dmc_contracts(id, agency_id, version, starts_on, ends_on, services, currencies, payout_offset_days, payout_weekday)
    VALUES ($1,$2,1,'2026-01-01','2027-04-01',ARRAY['Hotel'],ARRAY['EUR'],NULL,NULL),
           ($3,$2,2,'2027-04-01','2028-01-01',ARRAY['Hotel'],ARRAY['EUR'],30,1)`, [v1, w.a, v2]);
  await signContract(v2, w.a);
  await booking(w, { hotelId: w.hotelA.h, ratePlanId: w.hotelA.p, buyer: w.subB,
    checkOut: "2027-03-10", net: 100, rooms: 1, margin: 10, buyerCost: 110, status: "approved" });
  await booking(w, { hotelId: w.hotelA.h, ratePlanId: w.hotelA.p, buyer: w.subB,
    checkOut: "2027-04-09", net: 100, rooms: 1, margin: 10, buyerCost: 110, status: "approved" });

  const items = (await get("/api/finance/payment-schedule", w.t.admin!)).body.items;
  const due = new Map(items.map((x: any) => [x.checkOut, x.dueDate]));
  assert.equal(due.get("2027-03-10"), "2027-03-26", "check-out inside v1 keeps the default Friday +14 rule");
  assert.equal(due.get("2027-04-09"), "2027-05-10", "check-out inside v2 uses offset 30 and the first Monday");

  // The range filter must reach a due date that the default-rule SQL bounds would exclude.
  const filtered = await get("/api/finance/payment-schedule?from=2027-05-10&to=2027-05-10", w.t.admin!);
  assert.equal(filtered.status, 200);
  assert.deepEqual(filtered.body.items.map((x: any) => x.checkOut), ["2027-04-09"]);
});

test("M224/S1-102: an unsigned contract version in force is ignored; the rule needs both signatures", { skip }, async () => {
  const w = await world();
  const contractId = () => randomUUID();
  const v1 = contractId(), v2 = contractId();
  await pool.query(`INSERT INTO dmc_contracts(id, agency_id, version, starts_on, ends_on, services, currencies, payout_offset_days, payout_weekday)
    VALUES ($1,$2,1,'2026-01-01','2027-04-01',ARRAY['Hotel'],ARRAY['EUR'],NULL,NULL),
           ($3,$2,2,'2027-04-01','2028-01-01',ARRAY['Hotel'],ARRAY['EUR'],30,1)`, [v1, w.a, v2]);
  await booking(w, { hotelId: w.hotelA.h, ratePlanId: w.hotelA.p, buyer: w.subB,
    checkOut: "2027-04-09", net: 100, rooms: 1, margin: 10, buyerCost: 110, status: "approved" });
  const due = async () => (await get("/api/finance/payment-schedule", w.t.admin!)).body.items[0].dueDate;

  assert.equal(await due(), "2027-04-23", "v2 is in force on check-out but unsigned, so the default rule applies");
  await signContract(v2, w.a, ["bed4book"]);
  assert.equal(await due(), "2027-04-23", "one side alone does not turn the payout rule on");
  await signContract(v2, w.a, ["dmc"]);
  assert.equal(await due(), "2027-05-10", "both signatures turn the v2 rule on");
});

test("M224/S1-102: a contract with only one payout field is refused with 400 INVALID_CONTRACT", { skip }, async () => {
  const w = await world();
  await pool.query("INSERT INTO dmc_onboarding(agency_id, admin_email, subdomain) VALUES ($1,$2,$3)",
    [w.a, "alpha@pay.example", "alpha-paysched"]);
  const path = `/api/operator/dmcs/${w.a}/contracts`;
  const base = { startsOn: "2026-01-01", endsOn: "2026-12-31", services: ["Hotel"], currencies: ["EUR"] };

  const offsetOnly = await post(path, w.t.admin!, { ...base, payoutOffsetDays: 30 });
  assert.equal(offsetOnly.status, 400, JSON.stringify(offsetOnly.body));
  assert.equal(offsetOnly.body.error, "INVALID_CONTRACT");
  const weekdayOnly = await post(path, w.t.admin!, { ...base, payoutWeekday: 1 });
  assert.equal(weekdayOnly.status, 400, JSON.stringify(weekdayOnly.body));
  assert.equal(weekdayOnly.body.error, "INVALID_CONTRACT");

  const saved = await post(path, w.t.admin!, { ...base, payoutOffsetDays: 30, payoutWeekday: 1 });
  assert.equal(saved.status, 201, JSON.stringify(saved.body));
  assert.equal(saved.body.payoutOffsetDays, 30);
  assert.equal(saved.body.payoutWeekday, 1);
  assert.equal((await post(path, w.t.admin!, { ...base, payoutOffsetDays: 181, payoutWeekday: 1 })).status, 400);
  assert.equal((await post(path, w.t.admin!, { ...base, payoutOffsetDays: 30, payoutWeekday: 8 })).status, 400);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM dmc_contracts WHERE agency_id=$1", [w.a])).rows[0].n, 1,
    "rejected contracts store nothing");
});
