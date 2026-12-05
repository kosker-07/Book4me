// S1-380 (#1581, S1.36 item 7): discounts apply in the contract's order and combination rule, and the
// quoted total is the booked total.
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

const M1 = "e3800000-0000-4000-8000-000000000000";
const AG = "e3800000-0000-4000-8000-000000000001";
const HOTEL = "e3800000-0000-4000-8000-000000000002";
const ROOM = "e3800000-0000-4000-8000-000000000003";
const RP = "e3800000-0000-4000-8000-000000000004";
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const CHECK_IN = day(60), CHECK_OUT = day(62);
const STAY = { checkIn: CHECK_IN, checkOut: CHECK_OUT, rooms: 1, adults: 2, children: 0, childAges: [], roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"] };
const GUEST = { firstName: "Ali", lastName: "Veli", adults: 2, children: 0, childAges: [], email: "ali@example.com", phone: "+90 555 111 22 33", nationality: "TR" };

let server: Server, base = "", pool: any, token = "", dmc = "";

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
  await pool.query("INSERT INTO agencies(id,name,type) VALUES ($1,'S380 Master','master'),($2,'S380 Sub','sub')", [M1, AG]);
  await pool.query("INSERT INTO users(email,password_hash,role,agency_id) VALUES ('s380@test.local',$1,'sub_agency',$2)", [pw, AG]);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'S380 Hotel','Antalya','active')", [HOTEL, M1]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,'Double',3,0)", [ROOM, HOTEL]);
  await pool.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms)
    VALUES ($1,$2,'AI','EUR',$3::jsonb,$4::jsonb)`,
    [RP, ROOM, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  for (const d of [CHECK_IN, day(61)])
    await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,5)", [RP, d]);
  await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES ($1,$2,$3,'percent',10)", [AG, HOTEL, RP]);
  const login = await call("POST", "/api/auth/login", { email: "s380@test.local", password: "spo-booking-password-1" });
  assert.equal(login.status, 200, login.raw);
  token = login.body.token;
  await pool.query("INSERT INTO users(email,password_hash,role,agency_id) VALUES ('s380-dmc@test.local',$1,'master_agency',$2)", [pw, M1]);
  dmc = (await call("POST", "/api/auth/login", { email: "s380-dmc@test.local", password: "spo-booking-password-1" })).body.token;
});

after(async () => {
  if (skip) return;
  server.close();
  await pool.end();
});

beforeEach(async () => {
  if (skip) return;
  await pool.query("DELETE FROM bookings");
  await pool.query("DELETE FROM special_offers WHERE cascades_on IS NOT NULL");
  await pool.query("DELETE FROM special_offers");
  await pool.query("UPDATE inventory_daily SET reserved = 0");
});

type Extra = { pct?: number; amount?: number; combineGroup?: string; applyOrder?: number; cascadesOn?: string; type?: string; minNights?: number };
const offerBody = (extra: Extra) => ({ type: "discount", minNights: 1, stayFrom: CHECK_IN, stayTo: day(61), saleFrom: day(-1), saleTo: day(1), active: true, ...extra });
const create = (extra: Extra) => call("POST", `/api/admin/hotels/${HOTEL}/special-offers`, offerBody(extra), dmc);
async function add(extra: Extra): Promise<string> {
  const r = await create(extra);
  assert.equal(r.status, 201, r.raw);
  return r.body.id;
}
/** Net 100 per night, +10 % markup, two nights. Searches, books and returns the per-night and total price. */
async function sold(night: string, total: string) {
  const s = await search();
  assert.equal(s.status, 200, s.raw);
  const hit = s.body.results.find((r: any) => r.hotel.id === HOTEL);
  assert.ok(hit, s.raw);
  assert.deepEqual(hit.nights.map((n: any) => n.price), [night, night]);
  assert.equal(hit.total, total);
  const b = await book(hit.quoteId);
  assert.equal(b.status, 201, b.raw);
  assert.equal(b.body.total, total);
}

test("S1-380a Rixos: EB first, then only the best of long stay / honeymoon, deducted one by one", { skip }, async () => {
  await add({ type: "early_booking", pct: 20, combineGroup: "eb", applyOrder: 1 });
  await add({ type: "long_stay", pct: 10, combineGroup: "other", applyOrder: 2 });
  await add({ type: "honeymoon", pct: 5, combineGroup: "other", applyOrder: 2 });
  // 100 → 80 (EB) → 72 (long stay only) → 79.20 with markup; never 100 − 35 %.
  await sold("79.20", "158.40");
});

test("S1-380b Sejour: percent before amount within one step", { skip }, async () => {
  await add({ amount: 5, combineGroup: "amount", applyOrder: 1 });
  await add({ pct: 10, combineGroup: "percent", applyOrder: 1 });
  // 100 → 90 → 85 → 93.50 with markup (amount first would give 94.05).
  await sold("93.50", "187.00");
});

test("S1-380b Sejour: Turbo Bonus cascades on EB and is not given without it", { skip }, async () => {
  const eb = await add({ type: "early_booking", pct: 20, applyOrder: 1 });
  await add({ pct: 4, applyOrder: 2, cascadesOn: eb });
  // 100 → 80 → 76.80 → 84.48 with markup.
  await sold("84.48", "168.96");
  await pool.query("DELETE FROM bookings");
  await pool.query("UPDATE special_offers SET active=false WHERE id=$1", [eb]);
  await sold("110.00", "220.00");
});

test("S1-380 offers without a combination rule keep the single best one", { skip }, async () => {
  await add({ pct: 10 });
  await add({ pct: 15 });
  await sold("93.50", "187.00");
});

test("S1-380 the booked offer stack is stored and a changed stack refuses book and submit", { skip }, async () => {
  const eb = await add({ type: "early_booking", pct: 20, combineGroup: "eb", applyOrder: 1 });
  const longStay = await add({ type: "long_stay", pct: 10, combineGroup: "other", applyOrder: 2 });
  const quote = async () => (await search()).body.results.find((r: any) => r.hotel.id === HOTEL).quoteId;
  const changed = (r: Awaited<ReturnType<typeof call>>) => {
    assert.equal(r.status, 409, r.raw);
    assert.deepEqual([r.body.error, r.body.reason], ["PRICE_CHANGED", "SPECIAL_OFFER_CHANGED"], r.raw);
  };
  const quoteId = await quote();
  const kept = await draft(await quote());
  assert.equal(kept.status, 201, kept.raw);
  const snap = (await pool.query("SELECT special_offer_stack FROM booking_price_snapshots WHERE booking_id=$1", [kept.body.id])).rows[0];
  assert.deepEqual(snap.special_offer_stack, [{ id: eb, pct: 20, order: 1 }, { id: longStay, pct: 10, order: 2 }]);
  await pool.query("UPDATE special_offers SET active=false WHERE id=$1", [longStay]);
  changed(await book(quoteId));
  changed(await call("POST", `/api/agency/bookings/${kept.body.id}/submit`, {}, token));
});

test("S1-380 a combine group cannot mix percent and amount offers", { skip }, async () => {
  const refused = (r: Awaited<ReturnType<typeof call>>) => {
    assert.equal(r.status, 400, r.raw);
    assert.equal(r.body.error, "INVALID_SPECIAL_OFFER", r.raw);
  };
  await add({ pct: 10, combineGroup: "mix" });
  refused(await create({ amount: 5, combineGroup: "mix" }));
  await add({ pct: 10 });
  refused(await create({ amount: 5 }));
  const other = await add({ amount: 5, combineGroup: "money" });
  refused(await call("PATCH", `/api/admin/special-offers/${other}`, { combineGroup: "mix" }, dmc));
});

test("S1-380 an offer of one contract does not discount another contract on the same room", { skip }, async () => {
  const offer = await add({ pct: 20 });
  const own = (await pool.query("SELECT contract_id FROM contract_rate_plans WHERE rate_plan_id=$1", [RP])).rows[0].contract_id;
  await pool.query("UPDATE special_offers SET contract_id=$2 WHERE id=$1", [offer, own]);
  await sold("88.00", "176.00");
  await pool.query("DELETE FROM bookings");
  const second = (await pool.query(`INSERT INTO hotel_contracts(hotel_id,code,name,currency,seller_legal_name,status)
    SELECT hotel_id,'S380-B','Second',currency,seller_legal_name,'active' FROM hotel_contracts WHERE id=$1 RETURNING id`, [own])).rows[0].id;
  await pool.query("UPDATE contract_rate_plans SET contract_id=$2 WHERE rate_plan_id=$1", [RP, second]);
  try {
    await sold("110.00", "220.00");
  } finally {
    await pool.query("UPDATE contract_rate_plans SET contract_id=$2 WHERE rate_plan_id=$1", [RP, own]);
  }
});

test("S1-380 the offer rule is validated: one of percent or amount, a base offer of the same hotel", { skip }, async () => {
  for (const bad of [{ pct: 10, amount: 5 }, {}, { amount: 0 }, { amount: 1.005 }, { pct: 5, applyOrder: -1 },
    { pct: 5, combineGroup: "" }, { pct: 5, cascadesOn: randomUUID() }]) {
    const r = await create(bad);
    assert.equal(r.status, 400, JSON.stringify(bad) + r.raw);
  }
  const eb = await add({ pct: 20 });
  const turbo = await add({ pct: 4, cascadesOn: eb });
  assert.equal((await call("PATCH", `/api/admin/special-offers/${eb}`, { cascadesOn: turbo }, dmc)).status, 400, "no cycle");
  const removed = await call("DELETE", `/api/admin/special-offers/${eb}`, undefined, dmc);
  assert.equal(removed.status, 409, removed.raw);
  const switched = await call("PATCH", `/api/admin/special-offers/${turbo}`, { pct: null, amount: 3 }, dmc);
  assert.equal(switched.status, 200, switched.raw);
  assert.equal(switched.body.amount, 3);
});
