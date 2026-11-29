import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import { grantAllDepartments } from "./fixtures/operator-departments";

// S1-002 (SEC-SWEEP part B): booking, voucher, proforma and credit-approval routes.
const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "sweep-b-tenant-test-secret-at-least-32";
let pool: any, server: Server, base = "";
const ids = { a: randomUUID(), b: randomUUID(), a1: randomUUID(), hotel: randomUUID(), room: randomUUID(),
  plan: randomUUID(), booking: randomUUID(), otherBooking: randomUUID() };
const tokens: Record<string, string> = {};
const date = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
async function call(method: string, path: string, token: string, body?: unknown) {
  const response = await fetch(base + path, { method,
    headers: { authorization: "Bearer " + token, "content-type": "application/json",
      ...(path === "/api/agency/bookings" ? { "Idempotency-Key": randomUUID() } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body) });
  const raw = await response.text();
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { parsed = raw; }
  return { status: response.status, body: parsed };
}
before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });
beforeEach(async () => {
  if (skip) return;
  const { hashPassword } = await import("../../server/security");
  await pool.query("TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings, booking_reminders CASCADE");
  for (const [id, name, type, parent] of [
    [ids.a, "DMC A", "master", null], [ids.b, "DMC B", "master", null], [ids.a1, "Sub A1", "sub", ids.a]
  ]) await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,$2,$3,$4)", [id, name, type, parent]);
  for (const [name, agency, role] of [
    ["a", ids.a, "master_agency"], ["b", ids.b, "master_agency"], ["a1", ids.a1, "sub_agency"],
    ["operator", null, "back_office"], ["admin", null, "system_admin"]
  ]) {
    const email = name + "@sweepb.local";
    await pool.query("INSERT INTO users(email,password_hash,role,agency_id) VALUES($1,$2,$3,$4)",
      [email, hashPassword("sweepb-password-123"), role, agency]);
    const login = await call("POST", "/api/auth/login", "", { email, password: "sweepb-password-123" });
    assert.equal(login.status, 200, JSON.stringify(login));
    tokens[name] = (login.body as { token: string }).token;
  }
  await grantAllDepartments(pool);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'SweepB Hotel','Antalya','active')", [ids.hotel, ids.a]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES($1,$2,'Standard',2,0)", [ids.room, ids.hotel]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES($1,$2,'AI','EUR',$3::jsonb,$4::jsonb)",
    [ids.plan, ids.room, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  for (const n of [30, 31]) await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES($1,$2,100,5)", [ids.plan, date(n)]);
  await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES($1,$2,$3,'percent',10)", [ids.a1, ids.hotel, ids.plan]);
  // A booked quote, so the price snapshot the proforma needs exists (same path as the real booking form).
  const search = await call("POST", "/api/agency/searches", tokens.a1, {
    checkIn: date(30), checkOut: date(32), rooms: 1, adults: 2, children: 0, childAges: [],
    roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"] });
  assert.equal(search.status, 200, JSON.stringify(search));
  const quotes = (search.body as { results: { quoteId: string }[] }).results;
  assert.ok(quotes.length > 0, "owner quote exists");
  const book = await call("POST", "/api/agency/bookings", tokens.a1, {
    quoteId: quotes[0].quoteId,
    guest: { firstName: "Sweep", lastName: "Guest", adults: 2, children: 0, childAges: [], email: "sweep@example.com",
      phone: "+90 555 111 22 33", nationality: "TR" },
    operationNote: "S1-002 fixture booking",
    otherGuests: [{ firstName: "Other", lastName: "Guest", type: "adult" as const, nationality: "TR" }] });
  assert.equal(book.status, 201, JSON.stringify(book));
  ids.booking = (book.body as { id: string }).id;
  await pool.query(
    `INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,guest_first_name,guest_last_name)
     VALUES($1,'SWEEPB-2',$2,$3,$4,$5,$6,1,220,'EUR','pending','Other','Guest')`,
    [ids.otherBooking, ids.b, ids.hotel, ids.plan, date(30), date(32)]);
  await pool.query(`INSERT INTO platform_settings(id, legal_name, address, tax_office, tax_number)
    VALUES (1, 'Test Issuer', 'Antalya, TR', 'Antalya', '1234567890')
    ON CONFLICT (id) DO UPDATE SET legal_name = EXCLUDED.legal_name, address = EXCLUDED.address,
      tax_office = EXCLUDED.tax_office, tax_number = EXCLUDED.tax_number`);
});

const url = (path: string, id: string) => path.replace(":id", id);
/** foreign = owner B's id with A's token; absent = a random id; foreign must equal absent. */
async function tenant404(method: string, path: string, token: string, body?: unknown) {
  const foreign = await call(method, url(path, ids.booking), token, body);
  const absent = await call(method, url(path, randomUUID()), token, body);
  assert.equal(foreign.status, 404, JSON.stringify(foreign));
  assert.deepEqual(foreign, absent, "foreign and missing must be indistinguishable");
  return foreign;
}

test("S1-002 bookings: GET /r/:token", { skip }, async () => {
  const tokenA = "sweepbReadTokenAAAAAAAAAAA", tokenB = "sweepbReadTokenBBBBBBBBBBB";
  for (const [bookingId, token] of [[ids.booking, tokenA], [ids.otherBooking, tokenB]] as const)
    await pool.query("INSERT INTO booking_reminders(booking_id,kind,due_date,send_on,state,read_token) VALUES($1,'payment_due',$2,$2,'sent',$3)",
      [bookingId, date(5), token]);
  const read = await fetch(`${base}/r/${tokenA}`);
  assert.equal(read.status, 200);
  assert.match(await read.text(), /Thank you/);
  const rows = (await pool.query("SELECT booking_id, read_at FROM booking_reminders ORDER BY booking_id")).rows;
  assert.ok(rows.find(r => r.booking_id === ids.booking).read_at, "A reminder marked read");
  assert.equal(rows.find(r => r.booking_id === ids.otherBooking).read_at, null, "B reminder untouched");
  const unknown = await fetch(`${base}/r/${randomUUID().replace(/-/g, "")}AAAAAAAA`);
  const malformed = await fetch(`${base}/r/short`);
  assert.equal(unknown.status, 404);
  assert.equal(malformed.status, 404);
  assert.equal(await unknown.text(), await malformed.text(), "unknown and malformed tokens are indistinguishable");
});

test("S1-002 bookings: PATCH /api/backoffice/bookings/:id/status", { skip }, async () => {
  await tenant404("PATCH", "/api/backoffice/bookings/:id/status", tokens.b, { status: "approved" });
  const own = await call("PATCH", `/api/backoffice/bookings/${ids.booking}/status`, tokens.a, { status: "approved" });
  assert.equal(own.status, 200, JSON.stringify(own));
  assert.equal((own.body as { status: string }).status, "approved");
});

test("S1-002 bookings: PATCH /api/backoffice/bookings/:id/note", { skip }, async () => {
  await tenant404("PATCH", "/api/backoffice/bookings/:id/note", tokens.b, { note: "foreign" });
  const own = await call("PATCH", `/api/backoffice/bookings/${ids.booking}/note`, tokens.operator, { note: "ok" });
  assert.equal(own.status, 200, JSON.stringify(own));
});

test("S1-002 bookings: GET /api/backoffice/hotels/:id/rooms", { skip }, async () => {
  const foreign = await call("GET", `/api/backoffice/hotels/${ids.hotel}/rooms`, tokens.b);
  const absent = await call("GET", `/api/backoffice/hotels/${randomUUID()}/rooms`, tokens.b);
  assert.equal(foreign.status, 404, JSON.stringify(foreign));
  assert.deepEqual(foreign, absent);
  const owner = await call("GET", `/api/backoffice/hotels/${ids.hotel}/rooms`, tokens.a);
  assert.equal(owner.status, 200, JSON.stringify(owner));
  assert.equal((owner.body as { items: unknown[] }).items.length, 1);
  const platform = await call("GET", `/api/backoffice/hotels/${ids.hotel}/rooms`, tokens.operator);
  assert.equal(platform.status, 200, JSON.stringify(platform));
});

test("S1-002 bookings: GET /api/backoffice/bookings/:id/voucher", { skip }, async () => {
  const foreign = await call("GET", `/api/backoffice/bookings/${ids.booking}/voucher`, tokens.b);
  const absent = await call("GET", `/api/backoffice/bookings/${randomUUID()}/voucher`, tokens.b);
  assert.equal(foreign.status, 404, JSON.stringify(foreign));
  assert.deepEqual(foreign, absent);
  assert.doesNotMatch(String(foreign.body), /%PDF/);
  const approved = await call("PATCH", `/api/backoffice/bookings/${ids.booking}/status`, tokens.a, { status: "approved" });
  assert.equal(approved.status, 200, JSON.stringify(approved));
  const owner = await call("GET", `/api/backoffice/bookings/${ids.booking}/voucher`, tokens.a);
  assert.equal(owner.status, 200, JSON.stringify(owner).slice(0, 200));
  assert.match(String(owner.body), /^%PDF/);
});

test("S1-002 bookings: GET /api/backoffice/bookings/:id/proforma", { skip }, async () => {
  const foreign = await call("GET", `/api/backoffice/bookings/${ids.booking}/proforma`, tokens.b);
  const absent = await call("GET", `/api/backoffice/bookings/${randomUUID()}/proforma`, tokens.b);
  assert.equal(foreign.status, 404, JSON.stringify(foreign));
  assert.deepEqual(foreign, absent);
  assert.doesNotMatch(String(foreign.body), /%PDF/);
  const owner = await call("GET", `/api/backoffice/bookings/${ids.booking}/proforma`, tokens.a);
  assert.ok([200, 201].includes(owner.status), JSON.stringify(owner).slice(0, 300));
  assert.match(String(owner.body), /^%PDF/);
});

test("S1-002 bookings: GET /api/backoffice/bookings/:id/proformas", { skip }, async () => {
  await tenant404("GET", "/api/backoffice/bookings/:id/proformas", tokens.b);
  const issued = await call("GET", `/api/backoffice/bookings/${ids.booking}/proforma`, tokens.a);
  assert.ok([200, 201].includes(issued.status));
  const owner = await call("GET", `/api/backoffice/bookings/${ids.booking}/proformas`, tokens.a);
  assert.equal(owner.status, 200, JSON.stringify(owner));
  assert.equal((owner.body as { items: unknown[] }).items.length, 1);
  assert.deepEqual((await call("GET", `/api/backoffice/bookings/${ids.booking}/proformas`, tokens.b)).status, 404);
});

test("S1-002 bookings: POST /api/backoffice/bookings/:id/proforma/reissue", { skip }, async () => {
  const roleGate = await call("POST", `/api/backoffice/bookings/${ids.booking}/proforma/reissue`, tokens.a, { reason: "test" });
  assert.equal(roleGate.status, 403);
  const absent = await call("POST", `/api/backoffice/bookings/${randomUUID()}/proforma/reissue`, tokens.operator, { reason: "test" });
  assert.equal(absent.status, 404, JSON.stringify(absent));
  const first = await call("GET", `/api/backoffice/bookings/${ids.booking}/proforma`, tokens.a);
  assert.ok([200, 201].includes(first.status));
  const reissued = await call("POST", `/api/backoffice/bookings/${ids.booking}/proforma/reissue`, tokens.operator, { reason: "test" });
  assert.ok([200, 201].includes(reissued.status), JSON.stringify(reissued).slice(0, 300));
});

test("S1-002 bookings: POST /api/backoffice/bookings/:id/interventions", { skip }, async () => {
  const foreign = await call("POST", `/api/backoffice/bookings/${ids.booking}/interventions`, tokens.b, { action: "penalty_waiver" });
  const absent = await call("POST", `/api/backoffice/bookings/${randomUUID()}/interventions`, tokens.b, { action: "penalty_waiver" });
  assert.equal(foreign.status, 404, JSON.stringify(foreign));
  assert.deepEqual(foreign, absent);
  const agency = await call("POST", `/api/backoffice/bookings/${ids.booking}/interventions`, tokens.a, { action: "penalty_waiver" });
  assert.equal(agency.status, 403, "DMC never waives a penalty");
  const operatorId = (await pool.query("SELECT id FROM users WHERE email = 'operator@sweepb.local'")).rows[0].id;
  await pool.query("INSERT INTO user_intervention_permissions(user_id,action,granted) VALUES($1,'penalty_waiver',true)", [operatorId]);
  const operator = await call("POST", `/api/backoffice/bookings/${ids.booking}/interventions`, tokens.operator, { action: "penalty_waiver" });
  assert.equal(operator.status, 200, JSON.stringify(operator));
});
