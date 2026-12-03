// INV-CAL-API-1 (#1542) / S1-021v: two combinable offers stack to the same price in normal search, flex
// date options and booking, while a single offer still echoes as a single object. Runs against real
// PostgreSQL via HTTP API, like hotel-inventory-verification.integration.test.ts.
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const DB_URL = process.env.DATABASE_URL;
delete process.env.TRUST_PROXY;
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "two-combinable-offers-secret-at-least-32-chars";
if (!DB_URL && process.env.CI) throw new Error("DATABASE_URL is required for integration tests in CI.");
const skip = DB_URL ? false : "DATABASE_URL not set; integration tests skipped locally";

let server: Server, base = "", pool: any, hashPassword: (p: string) => string;
const PW = "two-offers-password-1";
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const today = () => new Date().toISOString().slice(0, 10);

async function call(method: string, path: string, body?: unknown, token?: string, extraHeaders?: Record<string, string>) {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...(extraHeaders ?? {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const buf = Buffer.from(await res.arrayBuffer());
  let json: any = null;
  try { json = JSON.parse(buf.toString("utf8")); } catch { /* binary or empty */ }
  return { status: res.status, body: json };
}
const login = async (email: string) => { const r = await call("POST", "/api/auth/login", { email, password: PW }); assert.equal(r.status, 200, `login ${email}: ${JSON.stringify(r.body)}`); return r.body.token as string; };

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  // CHANGED on purpose: the pre-insert used randomUUID() as agency_id, which violates the
  // users_role_matches_agency_type CHECK trigger (no such agency exists). world() creates
  // users with valid agency references per test, so this redundant broken insert is removed.
  const pw = hashPassword(PW);
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });
beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings,
    booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, special_offers CASCADE`);
  await pool.query("UPDATE currencies SET active = true WHERE code = 'EUR'");
});

async function world() {
  const dmc = randomUUID(), sub = randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'Two Offers DMC','master',NULL),($2,'Two Offers Sub','sub',$1)", [dmc, sub]);
  const mk = async (email: string, role: string, agencyId: string | null) => {
    const uid = randomUUID();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [uid, email, hashPassword(PW), role, agencyId]);
    return login(email);
  };
  const dmcToken = await mk("two-offers-dmc@test.local", "master_agency", dmc);
  const subToken = await mk("two-offers-sub@test.local", "sub_agency", sub);
  const hotel = randomUUID(), room = randomUUID(), plan = randomUUID();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'TWO OFFERS HOTEL','Antalya','active')", [hotel, dmc]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,'TWO OFFERS ROOM',3,2)", [room, hotel]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
    [plan, room, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES ($1,$2,$3,'percent',0)", [sub, hotel, plan]);
  return { dmcToken, subToken, hotel, room, plan };
}

const fillNights = async (plan: string, dates: string[], price = "100") => {
  for (const d of dates)
    await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment,min_stay,release_days) VALUES ($1,$2,$3,5,1,0)", [plan, d, price]);
};

const stayBody = (checkIn: string, checkOut: string, extra: Record<string, unknown> = {}) => ({
  checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [], roomOccupancies: [{ adults: 2, children: 0, childAges: [] }],
  nationalities: ["TR"], ...extra
});
const GUEST = { firstName: "Ali", lastName: "Veli", adults: 2, children: 0, childAges: [], email: "ali@example.com", phone: "+90 555 111 22 33", nationality: "TR" };
const book = (quoteId: string, token: string, key = randomUUID(), extra: Record<string, unknown> = {}) =>
  call("POST", "/api/agency/bookings", { quoteId, guest: GUEST, operationNote: "two combinable offers", otherGuests: [{ firstName: "Ayşe", lastName: "Veli", type: "adult", nationality: "TR" }], ...extra }, token, { "Idempotency-Key": key });
const draft = (quoteId: string, token: string, key = randomUUID()) => book(quoteId, token, key, { draft: true });

// Two amount-based combinable offers on the same hotel/stay window.
const combinable = (amount: number, type = "early_booking") => (D1: string, D2: string) => ({
  type, minNights: 1, stayFrom: D1, stayTo: D2, saleFrom: today(), saleTo: D2, active: true, roomIds: [], amount, combinable: true
});
const createOffer = (token: string, hotel: string, body: Record<string, unknown>) => call("POST", `/api/admin/hotels/${hotel}/special-offers`, body, token);

// ================================================================ S1-021v-a two combinable offers stack in search, echoed as an array
test("S1-021v-a two combinable offers stack in the search price and echo as an array", async () => {
  const { dmcToken, subToken, hotel, plan } = await world();
  const D1 = day(40), D2 = day(44);
  await fillNights(plan, [D1, day(41), day(42), day(43), D2]);
  const a = await createOffer(dmcToken, hotel, { ...combinable(10)(D1, D2) });
  assert.equal(a.status, 201, JSON.stringify(a.body));
  const b = await createOffer(dmcToken, hotel, { ...combinable(5, "discount")(D1, D2) });
  assert.equal(b.status, 201, JSON.stringify(b.body));

  const search = await call("POST", "/api/agency/searches", stayBody(D1, D2), subToken);
  assert.equal(search.status, 200, JSON.stringify(search.body));
  const results = search.body.results as any[];
  assert.equal(results.length, 1, JSON.stringify(search.body));
  const hit = results[0];
  // 4 nights x (100 - 10 - 5) = 340
  assert.equal(hit.total, "340.00", JSON.stringify(hit));
  assert.deepEqual(hit.nights.map((n: any) => n.price), ["85.00", "85.00", "85.00", "85.00"]);
  assert.ok(Array.isArray(hit.specialOffer), "two combinable offers echo as an array");
  assert.deepEqual(hit.specialOffer.map((o: any) => o.id).sort(), [a.body.id, b.body.id].sort());
  assert.deepEqual(hit.specialOffer.map((o: any) => o.type).sort(), ["discount", "early_booking"]);
});

// ================================================================ S1-021v-b flex date options price the same stacked total
test("S1-021v-b flex date options price the stacked total like a normal search of the same dates", async () => {
  const { dmcToken, subToken, hotel, plan } = await world();
  const D1 = day(40), D2 = day(44);
  await fillNights(plan, [day(39), D1, day(41), day(42), day(43), D2]);
  await createOffer(dmcToken, hotel, { ...combinable(10)(D1, D2) });
  await createOffer(dmcToken, hotel, { ...combinable(5, "discount")(D1, D2) });

  const search = await call("POST", "/api/agency/searches", stayBody(D1, D2), subToken);
  assert.equal(search.status, 200, JSON.stringify(search.body));
  assert.equal(search.body.results[0].total, "340.00");

  const flex = await call("POST", "/api/agency/searches", stayBody(D1, D2, { flexDays: 1 }), subToken);
  assert.equal(flex.status, 200, JSON.stringify(flex.body));
  assert.equal(flex.body.dateOptions.length, 3, JSON.stringify(flex.body));
  const byDate = new Map(flex.body.dateOptions.map((o: any) => [o.checkIn, o]));
  assert.equal(Number(byDate.get(D1)!.minTotal), 340, "the requested shift keeps the stacked price");
  for (const option of flex.body.dateOptions) {
    const normal = await call("POST", "/api/agency/searches", stayBody(option.checkIn, option.checkOut), subToken);
    assert.equal(normal.status, 200);
    const normalMin = Math.min(...normal.body.results.map((r: any) => Number(r.total)));
    assert.equal(Number(option.minTotal), normalMin, `flex ${option.checkIn} matches a normal search of the same dates`);
  }
});

// ================================================================ S1-021v-c booking total equals the quoted total with two combinable offers
test("S1-021v-c booking and draft submit match the quote with two combinable offers", async () => {
  const { dmcToken, subToken, hotel, plan } = await world();
  const D1 = day(40), D2 = day(44);
  await fillNights(plan, [D1, day(41), day(42), day(43), D2]);
  await createOffer(dmcToken, hotel, { ...combinable(10)(D1, D2) });
  await createOffer(dmcToken, hotel, { ...combinable(5, "discount")(D1, D2) });

  const search = await call("POST", "/api/agency/searches", stayBody(D1, D2), subToken);
  assert.equal(search.status, 200, JSON.stringify(search.body));
  const hit = search.body.results[0];
  assert.equal(hit.total, "340.00");

  const b = await book(hit.quoteId, subToken);
  assert.equal(b.status, 201, JSON.stringify(b));
  assert.equal(b.body.total, hit.total);
  assert.equal(b.body.total, "340.00", "booked total equals the quoted stacked total");

  const d = await draft(hit.quoteId, subToken);
  assert.equal(d.status, 201, JSON.stringify(d));
  assert.equal(d.body.status, "draft");
  const submitted = await call("POST", `/api/agency/bookings/${d.body.id}/submit`, {}, subToken);
  assert.equal(submitted.status, 200, JSON.stringify(submitted), "draft submit re-prices the same stacked offer set");
});

// ================================================================ S1-021v-d a single offer still echoes as a single object
test("S1-021v-d a single offer still echoes as a single object", async () => {
  const { dmcToken, subToken, hotel, plan } = await world();
  const D1 = day(40), D2 = day(44);
  await fillNights(plan, [D1, day(41), day(42), day(43), D2]);
  const one = await createOffer(dmcToken, hotel, { ...combinable(10)(D1, D2) });
  assert.equal(one.status, 201, JSON.stringify(one.body));

  const search = await call("POST", "/api/agency/searches", stayBody(D1, D2), subToken);
  assert.equal(search.status, 200, JSON.stringify(search.body));
  const hit = search.body.results[0];
  // single offer: one object, unchanged shape (amount echoed in minor units: 10 EUR = 1000)
  assert.deepEqual(hit.specialOffer, { id: one.body.id, type: "early_booking", amount: 1000 });
  assert.equal(hit.total, "360.00", "one combinable offer: 4 x (100 - 10)");
});
