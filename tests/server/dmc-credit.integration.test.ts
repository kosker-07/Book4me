import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "dmc-credit-integration-secret-at-least-32";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;
const PW = "integration-password-1";
async function request(method: string, path: string, token: string, body?: unknown, headers: Record<string, string> = {}) {
  const r = await fetch(base + path, { method, headers: { authorization: "Bearer " + token, "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const type = r.headers.get("content-type") ?? "";
  return { status: r.status, body: type.includes("json") ? await r.json() as any : null, raw: type.includes("json") ? null : Buffer.from(await r.arrayBuffer()) };
}
before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword, issueSession } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });
beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE ledger_lines, ledger_entries, agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings,
    booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups, fx_rate_history, proforma_counters CASCADE`);
  // J24: proforma issuance requires a complete BED4BOOK issuer identity.
  await pool.query("INSERT INTO platform_settings(id,legal_name,address,tax_office,tax_number) VALUES (1,'BED4BOOK Turizm A.Ş.','Antalya, TR','Antalya Kurumlar','1234567890') ON CONFLICT (id) DO UPDATE SET legal_name=EXCLUDED.legal_name,address=EXCLUDED.address,tax_office=EXCLUDED.tax_office,tax_number=EXCLUDED.tax_number");
});

const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const checkIn = day(40), mid = day(41), checkOut = day(42);

interface World {
  dmc: { a: string; b: string }; sub: { a: string; b: string }; plan: string; hotel: string; contract: string;
  t: { admin: string; office: string; masterA: string; masterB: string; subA: string; subB: string };
}

/** DMC A owns the hotel (net 100.00 EUR/night, 2 nights). DMC B buys it through a rule. Sub A is A's own sub-agency. */
async function seed(): Promise<World> {
  const id = () => randomUUID();
  const w: World = { dmc: { a: id(), b: id() }, sub: { a: id(), b: id() }, plan: id(), hotel: id(), contract: id(), t: {} as World["t"] };
  for (const [agencyId, name, type, parent] of [
    [w.dmc.a, "Seller DMC Alpha", "master", null], [w.dmc.b, "Buyer DMC Bravo", "master", null],
    [w.sub.a, "Alpha Sub", "sub", w.dmc.a], [w.sub.b, "Bravo Sub", "sub", w.dmc.b]
  ]) await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,$2,$3,$4)", [agencyId, name, type, parent]);
  await pool.query("UPDATE agencies SET marketplace_markup_percent = 20 WHERE id = $1", [w.dmc.b]);
  await pool.query("UPDATE agencies SET platform_fee_percent = 5 WHERE id = $1", [w.dmc.a]);
  const users: [keyof World["t"], string, string | null][] = [
    ["admin", "system_admin", null], ["office", "back_office", null], ["masterA", "master_agency", w.dmc.a], ["masterB", "master_agency", w.dmc.b],
    ["subA", "sub_agency", w.sub.a], ["subB", "sub_agency", w.sub.b]
  ];
  for (const [key, role, agencyId] of users) {
    const userId = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [userId, `credit-${key}@test.local`, hashPassword(PW), role, agencyId]);
    w.t[key] = issueSession({ sub: userId, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  }
  const room = id();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Chain Hotel','Antalya','active')", [w.hotel, w.dmc.a]);
  await pool.query("INSERT INTO hotel_contracts(id,hotel_id,code,name,currency,seller_legal_name,status) VALUES($1,$2,'C2B-EXP','C2B exposure','EUR','Alpha Turizm A.Ş.','active')",
    [w.contract, w.hotel]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Double')", [room, w.hotel]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
    [w.plan, room, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,9),($1,$3,100,9)", [w.plan, checkIn, mid]);
  return w;
}

const reserved = async (w: World) => Number((await pool.query("SELECT coalesce(sum(reserved),0) AS n FROM inventory_daily WHERE rate_plan_id=$1", [w.plan])).rows[0].n);
async function openDirect(w: World) {
  const r = await request("POST", "/api/admin/publications", w.t.admin, { ratePlanId: w.plan, agencyId: w.sub.a, markupType: "percent", markupValue: 10 });
  assert.equal(r.status, 201, JSON.stringify(r.body));
}
const setLimit = (w: World, value: unknown) => request("PATCH", "/api/dmc/subagencies/" + w.sub.a, w.t.masterA, { creditLimitEur: value });
async function bookOnce(w: World) {
  const r = await request("POST", "/api/agency/searches", w.t.subA, {
    checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
    roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"]
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const quote = r.body.results.find((x: any) => x.hotel.id === w.hotel);
  assert.ok(quote?.quoteId);
  assert.equal(Number(quote.total), 230, "200 net + 10% sub markup + 5% seller-DMC platform fee on net");
  const booked = await book(w.t.subA, quote.quoteId);
  assert.equal(booked.status, 201, JSON.stringify(booked.body));
  return booked.body;
}
const book = (token: string, quoteId: string) => request("POST", "/api/agency/bookings", token, {
  quoteId,
  guest: { firstName: "Test", lastName: "Guest", adults: 2, children: 0, childAges: [], email: "guest@test.local", phone: "+905551112233", nationality: "TR" },
  otherGuests: [{ firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" }], operationNote: "Arrival after 18:00"
}, { "Idempotency-Key": randomUUID() });

test("C1 over the credit limit: booking waits for DMC approval and holds no stock; under the limit it is pending", { skip }, async () => {
  const w = await seed();
  await openDirect(w);
  assert.equal((await setLimit(w, 100)).status, 200);
  const waiting = await bookOnce(w);
  assert.equal(waiting.status, "awaiting_credit_approval");
  assert.equal(await reserved(w), 0, "no stock while awaiting approval");
  assert.equal(Number((await pool.query("SELECT count(*) AS n FROM booking_nights WHERE booking_id=$1", [waiting.id])).rows[0].n), 0);
  const proforma = await request("GET", `/api/agency/bookings/${waiting.id}/proforma`, w.t.subA);
  assert.equal(proforma.status, 409, "no proforma before approval");
  const sellerList = await request("GET", "/api/backoffice/bookings", w.t.masterA);
  assert.ok(!sellerList.body.items.some((x: any) => x.id === waiting.id), "seller DMC list hides bookings without stock");
  assert.equal((await request("PATCH", `/api/backoffice/bookings/${waiting.id}/status`, w.t.masterA, { status: "approved" })).status, 404, "hidden from the seller DMC: same answer as a missing booking");

  assert.equal((await setLimit(w, 1000)).status, 200);
  const ok = await bookOnce(w);
  assert.equal(ok.status, "pending");
  assert.equal(await reserved(w), 2, "one room, two nights");
  assert.equal((await setLimit(w, null)).status, 200);
  assert.equal((await bookOnce(w)).status, "pending", "no limit configured means no approval step");
});

test("C2 exposure counts open bookings: the second booking crosses the limit", { skip }, async () => {
  const w = await seed();
  await openDirect(w);
  assert.equal((await setLimit(w, 300)).status, 200);
  assert.equal((await bookOnce(w)).status, "pending");
  assert.equal((await bookOnce(w)).status, "awaiting_credit_approval");
  assert.equal(await reserved(w), 2, "only the first booking holds stock");
});

test("C3 approval takes stock after re-validation; rejection takes none", { skip }, async () => {
  const w = await seed();
  await openDirect(w);
  assert.equal((await setLimit(w, 100)).status, 200);
  const first = await bookOnce(w), second = await bookOnce(w);
  const listed = await request("GET", "/api/dmc/credit-approvals", w.t.masterA);
  assert.equal(listed.status, 200);
  assert.deepEqual(listed.body.items.map((x: any) => x.id).sort(), [first.id, second.id].sort());
  const approved = await request("POST", `/api/dmc/credit-approvals/${first.id}/approve`, w.t.masterA);
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.equal(approved.body.status, "pending");
  assert.equal(await reserved(w), 2);
  assert.equal(Number((await pool.query("SELECT count(*) AS n FROM booking_nights WHERE booking_id=$1", [first.id])).rows[0].n), 2);
  assert.equal((await request("POST", `/api/dmc/credit-approvals/${first.id}/approve`, w.t.masterA)).status, 404, "already decided");
  const rejected = await request("POST", `/api/dmc/credit-approvals/${second.id}/reject`, w.t.masterA);
  assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
  assert.equal(await reserved(w), 2, "rejection holds and releases nothing");
  assert.equal((await pool.query("SELECT status FROM bookings WHERE id=$1", [second.id])).rows[0].status, "rejected");
  assert.equal((await request("GET", "/api/dmc/credit-approvals", w.t.masterA)).body.items.length, 0);
});

test("C4 another DMC cannot see or decide the booking and gets the same answer as for a missing one", { skip }, async () => {
  const w = await seed();
  await openDirect(w);
  assert.equal((await setLimit(w, 100)).status, 200);
  const waiting = await bookOnce(w);
  assert.equal((await request("GET", "/api/dmc/credit-approvals", w.t.masterB)).body.items.length, 0);
  const missing = randomUUID();
  for (const action of ["approve", "reject"]) {
    const foreign = await request("POST", `/api/dmc/credit-approvals/${waiting.id}/${action}`, w.t.masterB);
    const none = await request("POST", `/api/dmc/credit-approvals/${missing}/${action}`, w.t.masterB);
    assert.equal(foreign.status, 404);
    assert.deepEqual([foreign.status, foreign.body], [none.status, none.body]);
    assert.equal((await request("POST", `/api/dmc/credit-approvals/${waiting.id}/${action}`, w.t.subA)).status, 403);
  }
  assert.equal((await pool.query("SELECT status FROM bookings WHERE id=$1", [waiting.id])).rows[0].status, "awaiting_credit_approval");
});

test("C5 credit limit editing: validation, clearing, DMC-scoped", { skip }, async () => {
  const w = await seed();
  assert.equal((await setLimit(w, "abc")).status, 400);
  assert.equal((await setLimit(w, -5)).status, 400);
  assert.equal((await setLimit(w, "250.50")).status, 200);
  assert.equal((await pool.query("SELECT credit_limit_eur::text AS v FROM agencies WHERE id=$1", [w.sub.a])).rows[0].v, "250.50");
  const listed = await request("GET", "/api/dmc/subagencies", w.t.masterA);
  assert.equal(listed.body.items.find((x: any) => x.id === w.sub.a).credit_limit_eur, "250.50");
  assert.equal((await setLimit(w, null)).status, 200);
  assert.equal((await pool.query("SELECT credit_limit_eur FROM agencies WHERE id=$1", [w.sub.a])).rows[0].credit_limit_eur, null);
  const foreign = await request("PATCH", "/api/dmc/subagencies/" + w.sub.a, w.t.masterB, { creditLimitEur: 1 });
  const none = await request("PATCH", "/api/dmc/subagencies/" + randomUUID(), w.t.masterB, { creditLimitEur: 1 });
  assert.deepEqual([foreign.status, foreign.body], [none.status, none.body]);
  assert.equal((await request("PATCH", "/api/dmc/subagencies/" + w.sub.a, w.t.subA, { creditLimitEur: 1 })).status, 403);
  assert.equal((await request("PATCH", "/api/dmc/subagencies/" + w.sub.a, w.t.masterA, { name: "x" })).status, 400);
});

// S1.4 | S1-033, S1-034: the ledger only ever sees an approved booking. Nothing is posted while a booking waits for
// credit approval or after a credit rejection; approval posts once and a repeat decision is refused.
const ledgerRows = async (bookingId: string) => (await pool.query(
  `SELECT (SELECT count(*) FROM ledger_entries WHERE booking_id=$1) AS entries,
          (SELECT count(*) FROM ledger_lines l JOIN ledger_entries e ON e.id=l.entry_id WHERE e.booking_id=$1) AS lines`,
  [bookingId])).rows[0];

test("S1-033a a booking awaiting credit approval has no ledger rows", { skip }, async () => {
  const w = await seed();
  await openDirect(w);
  assert.equal((await setLimit(w, 100)).status, 200);
  const waiting = await bookOnce(w);
  assert.equal(waiting.status, "awaiting_credit_approval");
  const rows = await ledgerRows(waiting.id);
  assert.equal(Number(rows.entries), 0, "no ledger entry before approval");
  assert.equal(Number(rows.lines), 0, "no ledger line before approval");
});

test("S1-034a a rejected credit request leaves no ledger rows", { skip }, async () => {
  const w = await seed();
  await openDirect(w);
  assert.equal((await setLimit(w, 100)).status, 200);
  const waiting = await bookOnce(w);
  const rejected = await request("POST", `/api/dmc/credit-approvals/${waiting.id}/reject`, w.t.masterA);
  assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
  assert.equal((await pool.query("SELECT status FROM bookings WHERE id=$1", [waiting.id])).rows[0].status, "rejected");
  const rows = await ledgerRows(waiting.id);
  assert.equal(Number(rows.entries), 0, "rejection posts nothing");
  assert.equal(Number(rows.lines), 0, "rejection posts nothing");
});

test("S1-034b approving the booking posts the ledger once; a refused repeat approval posts nothing more", { skip }, async () => {
  const w = await seed();
  await openDirect(w);
  assert.equal((await setLimit(w, 100)).status, 200);
  const waiting = await bookOnce(w);
  assert.equal((await request("POST", `/api/dmc/credit-approvals/${waiting.id}/approve`, w.t.masterA)).status, 200);
  assert.equal(Number((await ledgerRows(waiting.id)).entries), 0, "credit approval takes stock but does not approve the booking");
  const approved = await request("PATCH", `/api/backoffice/bookings/${waiting.id}/status`, w.t.admin, { status: "approved" });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  const posted = await ledgerRows(waiting.id);
  assert.ok(Number(posted.entries) >= 1, "approval posts at least one ledger entry");
  assert.ok(Number(posted.lines) >= 2, "every posted entry has at least two balanced lines");
  assert.equal((await request("POST", `/api/dmc/credit-approvals/${waiting.id}/approve`, w.t.masterA)).status, 404, "already decided");
  assert.deepEqual(await ledgerRows(waiting.id), posted, "a refused repeat approval posts nothing");
});

test("S1-034c two parallel approvals: one wins, one is refused, exactly one transition and audit row", { skip }, async () => {
  const w = await seed();
  await openDirect(w);
  assert.equal((await setLimit(w, 100)).status, 200);
  const waiting = await bookOnce(w);
  const results = await Promise.all([
    request("POST", `/api/dmc/credit-approvals/${waiting.id}/approve`, w.t.masterA),
    request("POST", `/api/dmc/credit-approvals/${waiting.id}/approve`, w.t.masterA)
  ]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 404], JSON.stringify(results));
  assert.equal((await pool.query(
    "SELECT count(*) AS n FROM booking_status_history WHERE booking_id=$1 AND to_status='pending'", [waiting.id])).rows[0].n, "1",
    "exactly one approval transition");
  assert.equal((await pool.query(
    "SELECT count(*) AS n FROM audit_logs WHERE entity_type='booking' AND entity_id=$1 AND action='booking.credit_approved'", [waiting.id])).rows[0].n, "1",
    "exactly one approval audit row");
  assert.equal(Number((await ledgerRows(waiting.id)).entries), 0, "credit approval posts no ledger entry");
  assert.equal((await pool.query("SELECT status FROM bookings WHERE id=$1", [waiting.id])).rows[0].status, "pending");
});

// S1.4 level 1 (S1-030): the operator sets the DMC's own credit line — limit, currency and payment due days.
// Available balance is derived from exposure, never stored. The sub-agency credit_limit_eur is a separate
// column and must stay untouched by every one of these routes.
const creditPath = (id: string) => `/api/operator/dmcs/${id}/credit`;
const readCredit = (token: string, id: string) => request("GET", creditPath(id), token);
const writeCredit = (token: string, id: string, body: unknown) => request("PATCH", creditPath(id), token, body);

/** Open exposure is read from the immutably frozen payment snapshot, exactly like creditExceeded does. */
async function openBooking(w: World, agencyId: string, amount: string, status: "pending" | "approved" | "rejected" | "cancelled") {
  const bookingId = randomUUID();
  await pool.query(
    `INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,quoted_total,currency,status,guest_first_name,guest_last_name)
     VALUES($1,$2,$3,$4,$5,$6,$7,1,$8,$8,'EUR',$9,'Exposure','Guest')`,
    [bookingId, "C2B-" + bookingId.slice(0, 8), agencyId, w.hotel, w.plan, checkIn, checkOut, amount, status]);
  await pool.query(
    `INSERT INTO booking_price_snapshots(booking_id,contract_id,contract_code,contract_name,seller_legal_name,rate_plan_id,nationalities,eligibility,
        contract_currency,contract_minor_units,total,eur_per_unit,payment_currency,payment_minor_units,payment_eur_per_unit,payment_amount)
     VALUES($1,$2,'C2B-EXP','C2B exposure','Alpha Turizm A.Ş.',$3,'{TR}'::char(2)[],'{}'::jsonb,'EUR',2,$4,1,'EUR',2,1,$4)`,
    [bookingId, w.contract, w.plan, amount]);
  return bookingId;
}

/** Regression guard: the DMC-level routes must never write the sub-agency credit column. */
async function subLimitUnchanged(w: World, expected: string | null = null) {
  assert.equal((await pool.query("SELECT credit_limit_eur FROM agencies WHERE id=$1", [w.sub.a])).rows[0].credit_limit_eur, expected);
}

test("S1-030a operator sets the DMC credit line: limit, currency and due days", { skip }, async () => {
  const w = await seed();
  const created = await writeCredit(w.t.admin, w.dmc.a, { creditLimit: "1000.00", currency: "EUR", paymentDueDays: 30 });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  const expected = { creditLimit: "1000.00", currency: "EUR", paymentDueDays: 30, exposure: "0.00", available: "1000.00" };
  assert.deepEqual(created.body, expected);
  const read = await readCredit(w.t.admin, w.dmc.a);
  assert.equal(read.status, 200, JSON.stringify(read.body));
  assert.deepEqual(read.body, expected);
  const audits = (await pool.query(
    "SELECT before, after FROM audit_logs WHERE entity_type='agency' AND entity_id=$1 AND action='dmc.credit_updated'", [w.dmc.a])).rows;
  assert.equal(audits.length, 1, "one operator audit row");
  assert.equal(audits[0].after.creditLimit, "1000.00");
  await subLimitUnchanged(w);
});

test("S1-030b exposure is the open snapshot value of the DMC and its sub-agencies, converted to the credit currency", { skip }, async () => {
  const w = await seed();
  assert.equal((await writeCredit(w.t.admin, w.dmc.a, { creditLimit: "1000.00", currency: "EUR", paymentDueDays: 30 })).status, 200);
  await openBooking(w, w.sub.a, "250.00", "pending");
  await openBooking(w, w.sub.a, "300.00", "rejected");
  await openBooking(w, w.sub.a, "40.00", "cancelled");
  const eur = await readCredit(w.t.admin, w.dmc.a);
  assert.equal(eur.status, 200, JSON.stringify(eur.body));
  assert.equal(eur.body.exposure, "250.00");
  assert.equal(eur.body.available, "750.00");

  // The same EUR exposure priced in another credit currency: 250 EUR / 1.25 = 200.00 USD.
  await pool.query("INSERT INTO fx_rates(currency,eur_per_unit,source,valid_at) VALUES('USD',1.25,'test',now())");
  // A currency change restates the amount, so the stored limit must travel with it (S1-030h/i).
  assert.equal((await writeCredit(w.t.admin, w.dmc.a, { creditLimit: "1000.00", currency: "USD" })).status, 200);
  const usd = await readCredit(w.t.admin, w.dmc.a);
  assert.deepEqual(usd.body, { creditLimit: "1000.00", currency: "USD", paymentDueDays: 30, exposure: "200.00", available: "800.00" });
  await subLimitUnchanged(w);
});

test("S1-030c invalid credit input is refused and changes nothing", { skip }, async () => {
  const w = await seed();
  assert.equal((await writeCredit(w.t.admin, w.dmc.a, { creditLimit: "1000.00" })).status, 200);
  for (const body of [{ creditLimit: "-5.00" }, { creditLimit: "10.123" }, { creditLimit: "abc" },
                      { currency: "XYZ" }, { currency: "usd" }, { paymentDueDays: -1 }, { paymentDueDays: 1.5 }]) {
    const bad = await writeCredit(w.t.admin, w.dmc.a, body);
    assert.equal(bad.status, 400, JSON.stringify({ body, response: bad.body }));
    assert.deepEqual(bad.body, { error: "INVALID_CREDIT" });
  }
  assert.deepEqual((await readCredit(w.t.admin, w.dmc.a)).body,
    { creditLimit: "1000.00", currency: "EUR", paymentDueDays: null, exposure: "0.00", available: "1000.00" });
  assert.equal((await pool.query(
    "SELECT count(*) AS n FROM audit_logs WHERE entity_type='agency' AND entity_id=$1 AND action='dmc.credit_updated'", [w.dmc.a])).rows[0].n, "1",
    "refused writes add no audit row");
  await subLimitUnchanged(w);
});

test("S1-030d only the system operator reads or writes the credit line", { skip }, async () => {
  const w = await seed();
  assert.equal((await writeCredit(w.t.admin, w.dmc.a, { creditLimit: "1000.00" })).status, 200);
  for (const token of [w.t.masterA, w.t.subA]) {
    assert.deepEqual(await readCredit(token, w.dmc.a), { status: 403, body: { error: "FORBIDDEN" }, raw: null });
    assert.deepEqual(await writeCredit(token, w.dmc.a, { creditLimit: "1.00" }), { status: 403, body: { error: "FORBIDDEN" }, raw: null });
  }
  const anonymous = await fetch(base + creditPath(w.dmc.a));
  assert.equal(anonymous.status, 401);
  assert.equal((await readCredit(w.t.admin, w.dmc.a)).body.creditLimit, "1000.00", "no change");
  await subLimitUnchanged(w);
});

test("S1-030e a non-UUID, an unknown and a sub-agency id all give the same 404", { skip }, async () => {
  const w = await seed();
  const missing = await readCredit(w.t.admin, randomUUID());
  assert.equal(missing.status, 404);
  assert.deepEqual(missing.body, { error: "NOT_FOUND" });
  for (const id of ["not-a-uuid", w.sub.a]) {
    assert.deepEqual(await readCredit(w.t.admin, id), missing, "GET leak on " + id);
    assert.deepEqual(await writeCredit(w.t.admin, id, { creditLimit: "1.00" }), missing, "PATCH leak on " + id);
  }
  await subLimitUnchanged(w);
});

test("S1-030f a null limit clears the credit line and leaves the sub-agency limit alone", { skip }, async () => {
  const w = await seed();
  assert.equal((await writeCredit(w.t.admin, w.dmc.a, { creditLimit: "1000.00", paymentDueDays: 30 })).status, 200);
  await openBooking(w, w.sub.a, "250.00", "pending");
  assert.equal((await writeCredit(w.t.admin, w.dmc.a, { creditLimit: null })).status, 200);
  const cleared = (await readCredit(w.t.admin, w.dmc.a)).body;
  assert.deepEqual(cleared, { creditLimit: null, currency: "EUR", paymentDueDays: 30, exposure: "250.00", available: null });
  await subLimitUnchanged(w);
});

test("S1-030g due days beyond the integer range are refused, not a server error", { skip }, async () => {
  const w = await seed();
  assert.equal((await writeCredit(w.t.admin, w.dmc.a, { creditLimit: "1000.00", paymentDueDays: 30 })).status, 200);
  const bad = await writeCredit(w.t.admin, w.dmc.a, { paymentDueDays: 2147483648 });
  assert.equal(bad.status, 400, JSON.stringify(bad.body));
  assert.deepEqual(bad.body, { error: "INVALID_CREDIT" });
  assert.deepEqual((await readCredit(w.t.admin, w.dmc.a)).body,
    { creditLimit: "1000.00", currency: "EUR", paymentDueDays: 30, exposure: "0.00", available: "1000.00" });
  assert.equal((await pool.query(
    "SELECT count(*) AS n FROM audit_logs WHERE entity_type='agency' AND entity_id=$1 AND action='dmc.credit_updated'", [w.dmc.a])).rows[0].n, "1",
    "the refused write added no audit row");
  await subLimitUnchanged(w);
});

test("S1-030h a currency-only change with a stored limit is refused and writes no audit row", { skip }, async () => {
  const w = await seed();
  assert.equal((await writeCredit(w.t.admin, w.dmc.a, { creditLimit: "1000.00", currency: "EUR", paymentDueDays: 30 })).status, 200);
  await pool.query("INSERT INTO fx_rates(currency,eur_per_unit,source,valid_at) VALUES('USD',1.25,'test',now())");
  const before = (await readCredit(w.t.admin, w.dmc.a)).body;
  const bad = await writeCredit(w.t.admin, w.dmc.a, { currency: "USD" });
  assert.equal(bad.status, 400, JSON.stringify(bad.body));
  assert.deepEqual(bad.body, { error: "INVALID_CREDIT" });
  assert.deepEqual((await readCredit(w.t.admin, w.dmc.a)).body, before, "the row is unchanged");
  assert.equal((await pool.query(
    "SELECT count(*) AS n FROM audit_logs WHERE entity_type='agency' AND entity_id=$1 AND action='dmc.credit_updated'", [w.dmc.a])).rows[0].n, "1",
    "only the initial set wrote an audit row");
  await subLimitUnchanged(w);
});

test("S1-030i a currency change that restates the limit is accepted", { skip }, async () => {
  const w = await seed();
  assert.equal((await writeCredit(w.t.admin, w.dmc.a, { creditLimit: "1000.00", currency: "EUR", paymentDueDays: 30 })).status, 200);
  await pool.query("INSERT INTO fx_rates(currency,eur_per_unit,source,valid_at) VALUES('USD',1.25,'test',now())");
  const ok = await writeCredit(w.t.admin, w.dmc.a, { currency: "USD", creditLimit: "1000.00" });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.deepEqual(ok.body, { creditLimit: "1000.00", currency: "USD", paymentDueDays: 30, exposure: "0.00", available: "1000.00" });
  assert.equal((await pool.query(
    "SELECT count(*) AS n FROM audit_logs WHERE entity_type='agency' AND entity_id=$1 AND action='dmc.credit_updated'", [w.dmc.a])).rows[0].n, "2",
    "the accepted change wrote its own audit row");
  await subLimitUnchanged(w);
});

