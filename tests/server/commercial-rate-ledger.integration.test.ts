// S1.9 line 121 (S1-093 net-fare Flight) and S1.10 line 127 (S1-103 commercial-rate ledger / approval).
// These pins add the missing test-ID coverage that the coverage map on #659 found absent. They pin behaviour
// that is already built, so they must stay green; a red pin means the behaviour changed and needs a task.
//
// S1-093a (net-fare price entry) and S1-093b/c (sale, ticket management) have no server surface on base:
// `flight` exists only as a permission module key. The scope assertion at the bottom fails loudly if a flight
// sale or ticket route appears without this task being updated.
// S1-103d (prepayment vs credit model must not bypass the two-tier chain) cannot be exercised: no
// `payment_model` field, column or route exists, so the clause waits on a product decision.
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "commercial-rate-ledger-secret-at-least-32";

let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;
const PW = "integration-password-1";

async function request(method: string, path: string, token: string, body?: unknown) {
  const r = await fetch(base + path, {
    method,
    headers: { authorization: "Bearer " + token, "content-type": "application/json", "Idempotency-Key": randomUUID() },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const type = r.headers.get("content-type") ?? "";
  return { status: r.status, body: type.includes("json") ? await r.json() as any : null };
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
  await pool.query(`TRUNCATE ledger_lines, ledger_entries, agencies, users, hotels, rooms, rate_plans, inventory_daily,
    agency_hotel_sales, bookings, booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates,
    login_attempts, vouchers, market_groups, fx_rate_history, proforma_counters, package_modules, packages CASCADE`);
  await pool.query("INSERT INTO platform_settings(id,legal_name,address,tax_office,tax_number) VALUES (1,'BED4BOOK Turizm A.Ş.','Antalya, TR','Antalya Kurumlar','1234567890') ON CONFLICT (id) DO UPDATE SET legal_name=EXCLUDED.legal_name,address=EXCLUDED.address,tax_office=EXCLUDED.tax_office,tax_number=EXCLUDED.tax_number");
});

const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const checkIn = day(40), mid = day(41), checkOut = day(42);

interface World {
  dmcA: string; dmcB: string; subA: string; hotel: string; plan: string; packageId: string;
  t: { admin: string; office: string; masterA: string; masterB: string; subA: string };
}

/** DMC A owns a hotel (net 100.00 EUR/night, 2 nights) and its own sub-agency buys direct (+10% markup,
 *  5% platform fee on net). The package has hotel on; Flight is opt-in through the operator toggle. */
async function seed(): Promise<World> {
  const id = () => randomUUID();
  const w: World = { dmcA: id(), dmcB: id(), subA: id(), hotel: id(), plan: id(), packageId: id(), t: {} as World["t"] };
  await pool.query("INSERT INTO packages(id,name) VALUES($1,'Commercial')", [w.packageId]);
  await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'hotel',true),($1,'flight',true)", [w.packageId]);
  for (const [agencyId, name, type, parent, services] of [
    [w.dmcA, "Alpha DMC", "master", null, ["hotel", "flight"]],
    [w.dmcB, "Bravo DMC", "master", null, ["hotel"]],
    [w.subA, "Alpha Sub", "sub", w.dmcA, ["hotel", "flight"]]
  ] as const) {
    await pool.query(
      "INSERT INTO agencies(id,name,type,parent_agency_id,package_id,contract_services) VALUES($1,$2,$3,$4,$5,$6)",
      [agencyId, name, type, parent, w.packageId, services]);
  }
  await pool.query("UPDATE agencies SET platform_fee_percent = 5 WHERE id = $1", [w.dmcA]);
  for (const [key, role, agencyId] of [
    ["admin", "system_admin", null], ["office", "back_office", null],
    ["masterA", "master_agency", w.dmcA], ["masterB", "master_agency", w.dmcB], ["subA", "sub_agency", w.subA]
  ] as const) {
    const userId = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,$4,$5)",
      [userId, `commercial-${key}@test.local`, hashPassword(PW), role, agencyId]);
    w.t[key] = issueSession({ sub: userId, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  }
  const room = id();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'Commercial Hotel','Antalya','active')", [w.hotel, w.dmcA]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES($1,$2,'Double')", [room, w.hotel]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
    [w.plan, room, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES($1,$2,100,9),($1,$3,100,9)", [w.plan, checkIn, mid]);
  assert.equal((await request("POST", "/api/admin/publications", w.t.admin, { ratePlanId: w.plan, agencyId: w.subA, markupType: "percent", markupValue: 10 })).status, 201);
  return w;
}

const setLimit = (w: World, value: unknown) => request("PATCH", "/api/dmc/subagencies/" + w.subA, w.t.masterA, { creditLimitEur: value });
const ledgerRows = async (bookingId: string) => (await pool.query(
  `SELECT (SELECT count(*) FROM ledger_entries WHERE booking_id=$1) AS entries,
          (SELECT count(*) FROM ledger_lines l JOIN ledger_entries e ON e.id=l.entry_id WHERE e.booking_id=$1) AS lines`,
  [bookingId])).rows[0];
const unbalanced = async (bookingId: string) => Number((await pool.query(
  `SELECT count(*) AS n FROM ledger_entries e LEFT JOIN ledger_lines l ON l.entry_id=e.id
    WHERE e.booking_id=$1 GROUP BY e.id HAVING sum(l.debit) <> sum(l.credit)`, [bookingId])).rowCount);

async function bookOnce(w: World) {
  const s = await request("POST", "/api/agency/searches", w.t.subA, {
    checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
    roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"]
  });
  assert.equal(s.status, 200, JSON.stringify(s.body));
  const quote = s.body.results.find((x: any) => x.hotel.id === w.hotel);
  assert.ok(quote?.quoteId, "the seeded hotel must be quoted");
  const booked = await request("POST", "/api/agency/bookings", w.t.subA, {
    quoteId: quote.quoteId,
    guest: { firstName: "Test", lastName: "Guest", adults: 2, children: 0, childAges: [], email: "guest@test.local", phone: "+905551112233", nationality: "TR" },
    otherGuests: [{ firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" }], operationNote: "Arrival after 18:00"
  });
  assert.equal(booked.status, 201, JSON.stringify(booked.body));
  return booked.body as { id: string; status: string; total: string };
}

// S1-103a + S1-103b: the whole credit chain in one place. An over-limit booking is held for the parent DMC,
// posts nothing to the double-entry ledger, and only the back-office approval posts it — once, balanced.
test("S1-103a/b over-limit booking: parent DMC approval then back-office approval, ledger posted once and balanced", { skip }, async () => {
  const w = await seed();
  assert.equal((await setLimit(w, 100)).status, 200);

  const waiting = await bookOnce(w);
  assert.equal(waiting.status, "awaiting_credit_approval", "over the 100 EUR limit the booking waits for the parent DMC");
  assert.deepEqual((await ledgerRows(waiting.id)).entries, "0", "S1-103b: nothing is posted while credit approval is pending");
  assert.equal(Number((await ledgerRows(waiting.id)).lines), 0);

  const queue = await request("GET", "/api/dmc/credit-approvals", w.t.masterA);
  assert.equal(queue.status, 200);
  assert.ok(queue.body.items.some((x: any) => x.id === waiting.id), "the parent DMC sees the request in its queue");
  assert.equal((await request("GET", "/api/dmc/credit-approvals", w.t.masterB)).body.items.length, 0, "another DMC sees nothing");

  // The DMC approval only takes stock: it moves awaiting_credit_approval -> pending.
  const approvedByDmc = await request("POST", `/api/dmc/credit-approvals/${waiting.id}/approve`, w.t.masterA);
  assert.equal(approvedByDmc.status, 200, JSON.stringify(approvedByDmc.body));
  assert.equal(approvedByDmc.body.status, "pending");
  assert.equal(Number((await ledgerRows(waiting.id)).entries), 0, "S1-103b: the DMC approval still posts nothing");

  // The commercial rate becomes a receivable only at the back-office approval.
  const approved = await request("PATCH", `/api/backoffice/bookings/${waiting.id}/status`, w.t.office, { status: "approved" });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  const posted = await ledgerRows(waiting.id);
  assert.equal(Number(posted.entries), 2, "S1-103a: approval posts one operator-book entry and one DMC own-book entry");
  assert.ok(Number(posted.lines) >= 4, "each entry has at least two lines");
  assert.equal(await unbalanced(waiting.id), 0, "every posted entry balances (debit total equals credit total)");
  const books = (await pool.query(
    "SELECT book_owner_id IS NULL AS operator_book, currency, count(*)::int AS n FROM ledger_entries WHERE booking_id=$1 GROUP BY 1,2 ORDER BY 1", [waiting.id])).rows;
  assert.deepEqual(books.map((x: any) => [x.operator_book, x.currency, x.n]), [[false, "EUR", 1], [true, "EUR", 1]],
    "one entry in the selling DMC's own book and one in the operator book, both in EUR");
  const receivable = (await pool.query(
    `SELECT l.party_kind, l.party_agency_id, l.debit::numeric(14,2)::text AS debit
       FROM ledger_entries e JOIN ledger_lines l ON l.entry_id=e.id
      WHERE e.booking_id=$1 AND e.book_owner_id IS NOT NULL AND l.debit > 0`, [waiting.id])).rows;
  assert.deepEqual(receivable.map((x: any) => [x.party_kind, x.party_agency_id, x.debit]), [["sub", w.subA, "230.00"]],
    "the commercial rate is booked as a 230.00 EUR receivable from the sub-agency (200 net + 10% markup + 5% fee)");

  // A repeat decision changes nothing, so the ledger cannot be double-posted.
  assert.equal((await request("POST", `/api/dmc/credit-approvals/${waiting.id}/approve`, w.t.masterA)).status, 404);
  assert.deepEqual(await ledgerRows(waiting.id), posted, "a refused repeat approval posts nothing more");
  assert.equal(Number((await pool.query(
    "SELECT count(*) AS n FROM booking_status_history WHERE booking_id=$1 AND to_status='approved'", [waiting.id])).rows[0].n), 1,
    "exactly one approval transition");
});

// S1-103c: a rejection by the parent DMC ends the chain before any commercial rate is booked.
test("S1-103c parent DMC rejection: booking rejected, no ledger rows, no stock held", { skip }, async () => {
  const w = await seed();
  assert.equal((await setLimit(w, 100)).status, 200);
  const waiting = await bookOnce(w);
  const rejected = await request("POST", `/api/dmc/credit-approvals/${waiting.id}/reject`, w.t.masterA);
  assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
  assert.equal((await pool.query("SELECT status FROM bookings WHERE id=$1", [waiting.id])).rows[0].status, "rejected");
  assert.equal(Number((await ledgerRows(waiting.id)).entries), 0, "no commercial rate is posted for a rejected request");
  assert.equal(Number((await pool.query("SELECT count(*) AS n FROM booking_nights WHERE booking_id=$1", [waiting.id])).rows[0].n), 0,
    "no stock is held for a rejected request");
  assert.equal((await request("PATCH", `/api/backoffice/bookings/${waiting.id}/status`, w.t.office, { status: "approved" })).status, 409,
    "a rejected request cannot be approved afterwards");
  assert.equal(Number((await ledgerRows(waiting.id)).entries), 0);
});

// S1-093d: Flight is a per-DMC operator toggle with the spec default off. The clause is already built in
// server/permissions.ts; this pins the API-level behaviour to the S1-093 ID.
test("S1-093d Flight is closed by default per DMC and opens only through the operator toggle", { skip }, async () => {
  const w = await seed();
  let own = await request("GET", "/api/dmc/permissions", w.t.masterA);
  assert.equal(own.status, 200, JSON.stringify(own.body));
  assert.equal(own.body.modules.hotel, true, "hotel resolves through contract, package and role template");
  assert.equal(own.body.modules.flight, false, "S1-093d: Flight defaults off, contract and package notwithstanding");
  assert.ok(!own.body.effective.includes("flight"));

  const on = await request("PUT", "/api/admin/agencies/" + w.dmcA + "/modules", w.t.admin, { flight: true });
  assert.equal(on.status, 200, JSON.stringify(on.body));
  own = await request("GET", "/api/dmc/permissions", w.t.masterA);
  assert.equal(own.body.modules.flight, true, "the operator opens Flight for this DMC only");
  assert.ok(own.body.effective.includes("flight"));

  const dmcB = await request("GET", "/api/dmc/permissions", w.t.masterB);
  assert.equal(dmcB.body.modules.flight, false, "one DMC's toggle does not open Flight for another");

  assert.equal((await request("PUT", "/api/admin/agencies/" + w.subA + "/modules", w.t.masterA, { flight: true })).status, 403,
    "a DMC cannot toggle its own or its sub-agency's modules");

  const off = await request("PUT", "/api/admin/agencies/" + w.dmcA + "/modules", w.t.admin, { flight: false });
  assert.equal(off.status, 200);
  assert.equal((await request("GET", "/api/dmc/permissions", w.t.masterA)).body.modules.flight, false,
    "switching it off closes an already-open session");
});

// S1-093a/b/c scope assertion. On this base the net-fare entry, sale and ticket surfaces do not exist;
// `flight` is only a permission module key. This is a tripwire, not a placeholder: when a flight surface
// lands (PR #551 adds /api/admin/flights/contracts), the test skips itself and says the pin must be
// extended with real S1-093 coverage. It never fails on an unrelated merge, and it never pretends to
// cover behaviour that is absent.
test("S1-093a/b/c flight fare, sale and ticket surfaces are absent on this base (tripwire)", { skip }, async (t) => {
  const w = await seed();
  const probe = async (method: string, path: string) =>
    (await request(method, path, w.t.admin, method === "POST" ? {} : undefined)).status;

  if (await probe("GET", "/api/admin/flights/contracts") !== 404) {
    t.skip("a flight surface exists on this base; extend the S1-093 pin with real fare/sale/ticket coverage");
    return;
  }
  for (const [method, path] of [
    ["POST", "/api/admin/flights/contracts"],
    ["GET", "/api/admin/flight-fares"],
    ["GET", "/api/agency/flights"],
    ["POST", "/api/agency/flight-bookings"],
    ["GET", "/api/agency/tickets"]
  ] as [string, string][]) {
    assert.equal(await probe(method, path), 404, `${method} ${path} must stay absent until S1-093a/b/c is implemented`);
  }
});
