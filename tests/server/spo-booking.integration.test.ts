// S1 SPO i..n — the same offer must reach search, book and the price snapshot, and a change between
// quote and booking (or between draft and submit) must raise 409 PRICE_CHANGED.
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const DB_URL = process.env.DATABASE_URL;
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "spo-booking-test-secret-at-least-32-chars";
if (!DB_URL && process.env.CI) throw new Error("DATABASE_URL is required for integration tests in CI.");
const skip = DB_URL ? false : "DATABASE_URL not set; integration tests skipped locally";

const M1 = "e0000000-0000-4000-8000-000000000000";
const AG = "e0000000-0000-4000-8000-000000000001";
const HOTEL = "e0000000-0000-4000-8000-000000000002";
const ROOM = "e0000000-0000-4000-8000-000000000003";
const RP = "e0000000-0000-4000-8000-000000000004";
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const CHECK_IN = day(60), CHECK_OUT = day(62);
const STAY = { checkIn: CHECK_IN, checkOut: CHECK_OUT, rooms: 1, adults: 2, children: 0, childAges: [], roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"] };
const GUEST = { firstName: "Ali", lastName: "Veli", adults: 2, children: 0, childAges: [], email: "ali@example.com", phone: "+90 555 111 22 33", nationality: "TR" };

let server: Server, base = "", pool: any, token = "", offerId = "";

async function call(method: string, path: string, body?: unknown, tok?: string, headers: Record<string, string> = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(tok ? { authorization: `Bearer ${tok}` } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await res.text();
  let json: any = null;
  try { json = raw ? JSON.parse(raw) : null; } catch { /* non-JSON */ }
  return { status: res.status, body: json, raw };
}

const search = () => call("POST", "/api/agency/searches", STAY, token);
const book = (quoteId: string, key = randomUUID(), extra: Record<string, unknown> = {}) =>
  call("POST", "/api/agency/bookings", { quoteId, guest: GUEST, operationNote: "SPO test", otherGuests: [{ firstName: "Ayşe", lastName: "Veli", type: "adult", nationality: "TR" }], ...extra }, token, { "Idempotency-Key": key });
const draft = (quoteId: string, key = randomUUID()) => book(quoteId, key, { draft: true });

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  const { hashPassword } = await import("../../server/security");
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const pw = hashPassword("spo-booking-password-1");
  await pool.query("TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings, booking_nights, booking_status_history, audit_logs, idempotency_keys, fx_rates, login_attempts, special_offers, special_offer_rooms, proforma_counters, query_log CASCADE");
  await pool.query("INSERT INTO agencies(id,name,type) VALUES ($1,'SPO Master','master'),($2,'SPO Sub','sub')", [M1, AG]);
  await pool.query("INSERT INTO users(email,password_hash,role,agency_id) VALUES ('spo@test.local',$1,'sub_agency',$2)", [pw, AG]);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'SPO Hotel','Antalya','active')", [HOTEL, M1]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,'Double',3,0)", [ROOM, HOTEL]);
  await pool.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms)
    VALUES ($1,$2,'AI','EUR',$3::jsonb,$4::jsonb)`,
    [RP, ROOM, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  for (const d of [CHECK_IN, day(61)])
    await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,5)", [RP, d]);
  await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES ($1,$2,$3,'percent',10)", [AG, HOTEL, RP]);
  const login = await call("POST", "/api/auth/login", { email: "spo@test.local", password: "spo-booking-password-1" });
  assert.equal(login.status, 200, login.raw);
  token = login.body.token;
});

after(async () => {
  if (skip) return;
  server.close();
  await pool.end();
});

beforeEach(async () => {
  if (skip) return;
  await pool.query("DELETE FROM bookings");
  await pool.query("DELETE FROM special_offers");
  offerId = randomUUID();
  // 10 % on both stay nights, on sale now/today, on every room of the hotel.
  await pool.query(`INSERT INTO special_offers(id,hotel_id,type,pct,min_nights,stay_from,stay_to,sale_from,sale_to,active)
    VALUES ($1,$2,'early_booking',10,2,$3,$4,$5,$6,true)`, [offerId, HOTEL, CHECK_IN, day(61), day(-1), day(1)]);
});

test("S1 SPO i — search shows the discounted sell price and the offer", { skip }, async () => {
  const s = await search();
  assert.equal(s.status, 200, s.raw);
  const hit = s.body.results.find((r: any) => r.hotel.id === HOTEL);
  assert.ok(hit, s.raw);
  // net 100 → offer net 90 → +10 % markup = 99 per night, two nights.
  assert.equal(hit.nights[0].price, "99.00");
  assert.equal(hit.nights[1].price, "99.00");
  assert.equal(hit.total, "198.00");
  assert.deepEqual(hit.specialOffer, [{ id: offerId, type: "early_booking", pct: 10 }]);
});

test("S1 SPO j — the booked total equals the quoted total", { skip }, async () => {
  const s = await search();
  const hit = s.body.results.find((r: any) => r.hotel.id === HOTEL);
  assert.ok(hit, s.raw);
  const b = await book(hit.quoteId);
  assert.equal(b.status, 201, b.raw);
  assert.equal(b.body.total, hit.total);
  assert.equal(b.body.total, "198.00");
});

test("S1 SPO k — the price snapshot stores the offer id and pct", { skip }, async () => {
  const s = await search();
  const hit = s.body.results.find((r: any) => r.hotel.id === HOTEL);
  const b = await book(hit.quoteId);
  assert.equal(b.status, 201, b.raw);
  const row = (await pool.query("SELECT special_offer_id, special_offer_pct FROM booking_price_snapshots WHERE booking_id=$1", [b.body.id])).rows[0];
  assert.equal(row.special_offer_id, offerId);
  assert.equal(Number(row.special_offer_pct), 10);
});

test("S1 SPO l — an offer deactivated after the quote raises 409 PRICE_CHANGED", { skip }, async () => {
  const s = await search();
  const hit = s.body.results.find((r: any) => r.hotel.id === HOTEL);
  await pool.query("UPDATE special_offers SET active=false WHERE id=$1", [offerId]);
  const b = await book(hit.quoteId);
  assert.equal(b.status, 409, b.raw);
  assert.equal(b.body.error, "PRICE_CHANGED");
});

test("S1 SPO m — a different best offer at draft submit raises 409 SPECIAL_OFFER_CHANGED and reserves no nights", { skip }, async () => {
  const s = await search();
  const hit = s.body.results.find((r: any) => r.hotel.id === HOTEL);
  const d = await draft(hit.quoteId);
  assert.equal(d.status, 201, d.raw);
  assert.equal(d.body.status, "draft");
  const replacement = randomUUID();
  await pool.query("UPDATE special_offers SET active=false WHERE id=$1", [offerId]);
  await pool.query(`INSERT INTO special_offers(id,hotel_id,type,pct,min_nights,stay_from,stay_to,sale_from,sale_to,active)
    VALUES ($1,$2,'early_booking',10,2,$3,$4,$5,$6,true)`, [replacement, HOTEL, CHECK_IN, day(61), day(-1), day(1)]);
  const submitted = await call("POST", `/api/agency/bookings/${d.body.id}/submit`, {}, token);
  assert.equal(submitted.status, 409, submitted.raw);
  assert.equal(submitted.body.error, "PRICE_CHANGED");
  assert.equal(submitted.body.reason, "SPECIAL_OFFER_CHANGED");
  const row = (await pool.query("SELECT status FROM bookings WHERE id=$1", [d.body.id])).rows[0];
  assert.equal(row.status, "draft");
  const nights = (await pool.query("SELECT count(*)::int AS c FROM booking_nights WHERE booking_id=$1", [d.body.id])).rows[0];
  assert.equal(nights.c, 0);
});

test("S1 SPO n — a draft with an active offer stores quoted_total equal to the quote total", { skip }, async () => {
  const s = await search();
  const hit = s.body.results.find((r: any) => r.hotel.id === HOTEL);
  assert.equal(hit.total, "198.00");
  const d = await draft(hit.quoteId);
  assert.equal(d.status, 201, d.raw);
  assert.equal(d.body.status, "draft");
  const row = (await pool.query("SELECT quoted_total::text AS quoted_total FROM bookings WHERE id=$1", [d.body.id])).rows[0];
  assert.equal(row.quoted_total, hit.total);
});
