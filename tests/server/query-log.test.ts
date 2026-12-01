// S4.6 / S4-017 — system-wide search query log (LOG1a, migration 093, mutation M95).
// One row per search, no personal data. Recording is best effort: a failing insert never breaks the search.
// Reading is operator-only (GET /api/admin/query-log, system_admin).
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const DB_URL = process.env.DATABASE_URL;
process.env.SESSION_SECRET ||= "query-log-secret-at-least-32-characters";
const skip = DB_URL ? false : "DATABASE_URL not set; integration tests skipped locally";

let server: Server, base = "", pool: any, hashPassword: (p: string) => string;
const PW = "query-log-password-1";
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const D1 = day(40), D2 = day(42);
const GUEST = { firstName: "Ayşe", lastName: "Yılmaz", email: "ayse@example.com", phone: "+90 532 000 11 22", nationality: "TR" };
const OTHER_GUESTS = [{ firstName: "Mehmet", lastName: "Yılmaz", type: "adult" as const, nationality: "TR" }];
const VALID_TERMS = {
  cancellationPolicy: { freeUntilDays: 7, penaltyType: "nights", penaltyValue: 1, noShowPenaltyType: "percent", noShowPenaltyValue: 100 },
  paymentTerms: { dueDaysBeforeCheckIn: 14 }
};

async function call(method: string, path: string, body?: unknown, token?: string, headers: Record<string, string> = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await res.text();
  let json: any = null;
  try { json = JSON.parse(raw); } catch { /* empty */ }
  return { status: res.status, body: json };
}
const login = async (email: string) => {
  const r = await call("POST", "/api/auth/login", { email, password: PW });
  assert.equal(r.status, 200, `login ${email}: ${JSON.stringify(r.body)}`);
  return r.body.token as string;
};

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => { if (skip) return; server.close(); await pool.end(); });

beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE query_log, agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales,
    bookings, booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates,
    fx_rate_history, login_attempts CASCADE`);
  // S1.26: TRUNCATE removed the BED4BOOK owner record migration 153 seeds; restore it.
  await pool.query(`INSERT INTO agencies(name,type,parent_agency_id,active,is_platform_owner)
    SELECT 'BED4BOOK','master',NULL,true,true
    WHERE NOT EXISTS (SELECT 1 FROM agencies WHERE is_platform_owner)`);
  await pool.query("INSERT INTO users(email,password_hash,role) VALUES ('admin@querylog.local',$1,'system_admin')", [hashPassword(PW)]);
});

/** Admin, one DMC and one published sub-agency search target. */
async function setup() {
  const admin = await login("admin@querylog.local");
  const agency = async (name: string, type: string, parentAgencyId?: string, actor = admin) => {
    const r = await call("POST", "/api/admin/agencies", { name, type, ...(parentAgencyId ? { parentAgencyId } : {}) }, actor);
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body.id as string;
  };
  const dmcId = await agency("Query DMC", "master");
  const user = async (email: string, role: string, agencyId: string | null) => {
    const r = await call("POST", "/api/admin/users", { email, password: PW, role, agencyId }, admin);
    assert.equal(r.status, 201, JSON.stringify(r.body));
  };
  await user("dmc@querylog.local", "master_agency", dmcId);
  // S1-257: the DMC opens its own sub-agency; the operator cannot parent one under a DMC.
  const subId = await agency("Query Sub", "sub", undefined, await login("dmc@querylog.local"));
  await user("sub@querylog.local", "sub_agency", subId);
  return { admin, dmcId, subId, dmc: await login("dmc@querylog.local"), sub: await login("sub@querylog.local") };
}

async function publishOneRoom(t: { dmc: string }, subId: string) {
  const hotel = await call("POST", "/api/admin/hotels", { name: "Query Log Hotel", location: "Antalya" }, t.dmc);
  assert.equal(hotel.status, 201, JSON.stringify(hotel.body));
  const activated = await call("PATCH", `/api/admin/hotels/${hotel.body.id}`, { status: "active" }, t.dmc);
  assert.equal(activated.status, 200, JSON.stringify(activated.body));
  const room = await call("POST", `/api/admin/hotels/${hotel.body.id}/rooms`, { name: "Standard", maxAdults: 2, maxChildren: 1 }, t.dmc);
  assert.equal(room.status, 201, JSON.stringify(room.body));
  const plan = await call("POST", `/api/admin/rooms/${room.body.id}/rate-plans`, { boardName: "BB", currency: "EUR", ...VALID_TERMS }, t.dmc);
  assert.equal(plan.status, 201, JSON.stringify(plan.body));
  const calendar = await call("PUT", `/api/admin/rate-plans/${plan.body.id}/calendar`, { dateFrom: D1, dateTo: day(41), price: 100, allotment: 5 }, t.dmc);
  assert.equal(calendar.status, 200, JSON.stringify(calendar.body));
  const pub = await call("POST", "/api/admin/publications", { ratePlanId: plan.body.id, agencyId: subId, markupType: "percent", markupValue: 15 }, t.dmc);
  assert.equal(pub.status, 201, JSON.stringify(pub.body));
  return plan.body.id as string;
}

const SEARCH = {
  checkIn: D1, checkOut: D2, rooms: 1, adults: 2, children: 0, childAges: [],
  roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"]
};
const search = (token: string, body: object = SEARCH) => call("POST", "/api/agency/searches", body, token);

async function waitForLog<T>(fn: () => Promise<T | null>, what = "query_log row", ms = 5000): Promise<T> {
  const deadline = Date.now() + ms;
  for (;;) {
    const value = await fn();
    if (value !== null && value !== undefined) return value;
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await new Promise(r => setTimeout(r, 25));
  }
}
const latestLog = () => waitForLog(async () => (await pool.query("SELECT * FROM query_log ORDER BY created_at DESC, id DESC LIMIT 1")).rows[0] ?? null);

// S4-017-1: one row per search, actor, what, result and price fields, no error.
test("S4-017-1 a search writes one row with actor, stay, result and shown price", { skip }, async () => {
  const t = await setup();
  await publishOneRoom(t, t.subId);
  const res = await search(t.sub);
  assert.equal(res.status, 200, JSON.stringify(res.body));

  const row = await latestLog();
  assert.equal(row.actor_kind, "sub_agency");
  assert.equal(row.agency_id, t.subId);
  assert.equal(String(row.check_in).slice(0, 10), D1);
  assert.equal(String(row.check_out).slice(0, 10), D2);
  assert.equal(row.rooms, 1);
  assert.equal(row.adults, 2);
  assert.equal(row.children, 0);
  assert.deepEqual(row.nationalities, ["TR"]);
  assert.equal(row.result_count, 1);
  assert.equal(row.zero_result, false);
  // (100 + 15%) × 2 nights = 230.00 EUR, the price actually returned to the buyer.
  assert.equal(String(row.min_sell_price), "230.00");
  assert.equal(String(row.max_sell_price), "230.00");
  assert.equal(row.sell_currency, "EUR");
  assert.ok(row.duration_ms >= 0);
  assert.equal(row.error_code, null);
  assert.equal(String(res.body.results[0].total), "230.00");
});

// S4-017-2: no inventory → zero_result, zero count, no shown price.
test("S4-017-2 a zero-result search is flagged and carries no price", { skip }, async () => {
  const t = await setup();
  await publishOneRoom(t, t.subId);
  const empty = { ...SEARCH, checkIn: day(50), checkOut: day(52) };
  const res = await search(t.sub, empty);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.results.length, 0);

  const row = await latestLog();
  assert.equal(row.zero_result, true);
  assert.equal(row.result_count, 0);
  assert.equal(row.min_sell_price, null);
  assert.equal(row.max_sell_price, null);
  assert.equal(row.sell_currency, null);
  assert.equal(row.adults, 2);
});

// S4-017-3: the schema has no personal-data columns; a booked search keeps no guest identity either.
test("S4-017-3 query_log stores no personal data", { skip }, async () => {
  const columns: string[] = (await pool.query(
    "SELECT column_name FROM information_schema.columns WHERE table_name='query_log'")).rows.map((r: any) => r.column_name);
  assert.ok(columns.length > 0, "query_log table must exist");
  const forbidden = columns.filter(c => /guest|e_mail|email|phone|passport|first_name|last_name|location|operation_note|free_text|user_text/i.test(c));
  assert.deepEqual(forbidden, [], `personal-data column(s) present: ${forbidden.join(", ")}`);
  for (const required of ["id", "created_at", "actor_kind", "agency_id", "check_in", "check_out", "rooms", "adults",
    "children", "nationalities", "result_count", "zero_result", "min_sell_price", "max_sell_price", "sell_currency",
    "duration_ms", "error_code", "booked_booking_id"])
    assert.ok(columns.includes(required), `missing column ${required}`);

  const t = await setup();
  await publishOneRoom(t, t.subId);
  const res = await search(t.sub);
  assert.equal(res.status, 200);
  await waitForLog(async () => (await pool.query("SELECT 1 FROM query_log")).rowCount ? true : null);
  const raw = JSON.stringify((await pool.query("SELECT * FROM query_log")).rows);
  for (const personal of ["Ayşe", "Yılmaz", "ayse@example.com", "+90 532 000 11 22"])
    assert.ok(!raw.includes(personal), `personal data leaked into query_log: ${personal}`);
});

// S4-017-4: look-to-book — a booking created from a quote of that search links back.
test("S4-017-4 booking from a quote sets booked_booking_id", { skip }, async () => {
  const t = await setup();
  await publishOneRoom(t, t.subId);
  const found = await search(t.sub);
  assert.equal(found.status, 200, JSON.stringify(found.body));
  const quote = found.body.results[0];
  const booking = await call("POST", "/api/agency/bookings",
    { quoteId: quote.quoteId, guest: { ...GUEST, adults: 2, children: 0, childAges: [] }, otherGuests: OTHER_GUESTS, operationNote: "Late arrival" },
    t.sub, { "Idempotency-Key": "query-log-book-1" });
  assert.equal(booking.status, 201, JSON.stringify(booking.body));

  const linked = await waitForLog(async () => {
    const r = await pool.query("SELECT * FROM query_log WHERE booked_booking_id=$1", [booking.body.id]);
    return r.rows[0] ?? null;
  }, "look-to-book link");
  assert.equal(linked.result_count, 1);
  const raw = JSON.stringify(linked);
  assert.ok(!raw.includes("Ayşe") && !raw.includes(GUEST.email), "guest identity must not move into query_log");
});

// S4-017-5: a failing log insert is swallowed; the search response is unchanged.
test("S4-017-5 an insert failure does not break the search", { skip }, async () => {
  const t = await setup();
  await publishOneRoom(t, t.subId);
  await pool.query("ALTER TABLE query_log RENAME TO query_log_off");
  try {
    const res = await search(t.sub);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.results.length, 1);
    assert.equal(res.body.results[0].total, "230.00");
    await new Promise(r => setTimeout(r, 100)); // let the rejected fire-and-forget insert settle
  } finally {
    await pool.query("ALTER TABLE query_log_off RENAME TO query_log");
  }
});

// S4-017-6: reading is operator-only; DMC and sub-agency are refused.
test("S4-017-6 query-log read is system_admin only", { skip }, async () => {
  const t = await setup();
  await publishOneRoom(t, t.subId);
  assert.equal((await search(t.sub)).status, 200);
  await waitForLog(async () => (await pool.query("SELECT 1 FROM query_log")).rowCount ? true : null);

  for (const token of [t.dmc, t.sub]) {
    const denied = await call("GET", "/api/admin/query-log", undefined, token);
    assert.equal(denied.status, 403, `token must be refused: ${JSON.stringify(denied.body)}`);
  }
  const ok = await call("GET", "/api/admin/query-log", undefined, t.admin);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.items.length, 1);
  assert.equal(ok.body.total, 1);
  assert.equal(ok.body.items[0].actor_kind, "sub_agency");
});

// S4-017-7: filters — date range, actor kind and zero-result.
test("S4-017-7 query-log filters date range, actor kind and zero-result", { skip }, async () => {
  const t = await setup();
  await publishOneRoom(t, t.subId);
  assert.equal((await search(t.sub)).status, 200);
  assert.equal((await search(t.sub, { ...SEARCH, checkIn: day(50), checkOut: day(52) })).status, 200);
  await waitForLog(async () => (await pool.query("SELECT 1 FROM query_log")).rowCount >= 2 ? true : null, "two rows");

  const all = await call("GET", `/api/admin/query-log?from=${day(0)}&to=${day(0)}`, undefined, t.admin);
  assert.equal(all.status, 200, JSON.stringify(all.body));
  assert.equal(all.body.total, 2);

  const zero = await call("GET", "/api/admin/query-log?zeroResult=true", undefined, t.admin);
  assert.equal(zero.status, 200);
  assert.equal(zero.body.total, 1);
  assert.equal(zero.body.items[0].zero_result, true);

  const mine = await call("GET", "/api/admin/query-log?actorKind=sub_agency", undefined, t.admin);
  assert.equal(mine.body.total, 2);
  const operators = await call("GET", "/api/admin/query-log?actorKind=operator", undefined, t.admin);
  assert.equal(operators.body.total, 0);

  const badKind = await call("GET", "/api/admin/query-log?actorKind=guest", undefined, t.admin);
  assert.equal(badKind.status, 400);
  const badDate = await call("GET", "/api/admin/query-log?from=not-a-date", undefined, t.admin);
  assert.equal(badDate.status, 400);
});
