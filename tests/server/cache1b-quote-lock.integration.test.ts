// CACHE1b (annex S4.7) — quote price and FX lock, against real PostgreSQL with all migrations.
//   S4-022a a cached/quoted price still matching live inventory books at the quoted price.
//   S4-022b a live price rise since the quote is refused (409 PRICE_CHANGED) and re-prices only after a new search.
//   S4-023a an FX rate move inside quote validity does not change the booking price: the quote's rates stay frozen.
//   S4-023b an expired quote is refused (409 QUOTE_EXPIRED); a fresh quote re-prices at the new rate.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { VALID_TERMS } from "./fixtures/rate-plan-terms";

const DB_URL = process.env.DATABASE_URL;
const SECRET = process.env.SESSION_SECRET = process.env.SESSION_SECRET || "integration-test-secret-at-least-32-chars";
if (!DB_URL && process.env.CI) throw new Error("DATABASE_URL is required for integration tests in CI.");
const skip = DB_URL ? false : "DATABASE_URL not set; integration tests skipped locally";

const PW = "cache1b-integration-password";
const MASTER = "a0000000-0000-4000-8000-00000000c1b1";
const SUB = "a0000000-0000-4000-8000-00000000c1b2";
const HOTEL = "c0000000-0000-4000-8000-00000000c1b1";
const ROOM = "c1000000-0000-4000-8000-00000000c1b1";
const PLAN = "b0000000-0000-4000-8000-00000000c1b1"; // EUR net 100 per night, 10% sub-agency markup
const SUB_EMAIL = "cache1b-sub@test.local";

const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const IN = day(30), OUT = day(33);
const stay = (extra: object = {}) => ({
  checkIn: IN, checkOut: OUT, rooms: 1, adults: 2, children: 0, childAges: [],
  roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"], ...extra
});
const GUEST = { firstName: "Ali", lastName: "Veli", adults: 2, children: 0, childAges: [], email: "ali@example.com", phone: "+90 555 111 22 33", nationality: "TR" };

let server: Server, base = "", pool: any, hashPassword: (p: string) => string;
let invalidateFreshRatesCache: () => void, signQuote: any, verifyQuote: any, QUOTE_TTL_SECONDS: number;
let subToken = "";

async function call(method: string, path: string, body?: unknown, token?: string, headers: Record<string, string> = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await res.text();
  let json: any = null; try { json = raw ? JSON.parse(raw) : null; } catch { /* non-JSON */ }
  return { status: res.status, body: json, raw };
}

const search = (extra: object = {}) => call("POST", "/api/agency/searches", stay(extra), subToken);
const OTHER = [{ firstName: "Ayse", lastName: "Veli", type: "adult", nationality: "TR" }];
const book = (quoteId: string) => call("POST", "/api/agency/bookings",
  { quoteId, guest: GUEST, otherGuests: OTHER, operationNote: "CACHE1b check" }, subToken, { "Idempotency-Key": randomUUID() });
const onlyOffer = (r: any) => {
  assert.equal(r.status, 200, r.raw);
  assert.equal(r.body.results.length, 1, `expected one offer, got: ${r.raw}`);
  return r.body.results[0];
};
const bookings = () => pool.query("SELECT count(*)::int AS n FROM bookings");

async function moveUsdRate(eurPerUnit: string) {
  await pool.query("UPDATE fx_rates SET eur_per_unit = $1, valid_at = now() WHERE currency = 'USD'", [eurPerUnit]);
  invalidateFreshRatesCache();
}

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword } = await import("../../server/security"));
  ({ invalidateFreshRatesCache } = await import("../../server/fx"));
  ({ signQuote, verifyQuote, QUOTE_TTL_SECONDS } = await import("../../server/quotes"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => { if (skip) return; server.close(); await pool.end(); });

beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings,
    booking_status_history, booking_guests, booking_nights, booking_price_snapshots, audit_logs, idempotency_keys,
    fx_rates, fx_rate_history, login_attempts CASCADE`);
  // FX2 (migration 115) may not be on this branch yet; clear manual pins only when the table exists.
  await pool.query(`DO $$ BEGIN
    IF to_regclass('public.fx_rate_overrides') IS NOT NULL THEN TRUNCATE fx_rate_overrides CASCADE; END IF;
  END $$`);
  await pool.query("UPDATE currencies SET active = true WHERE code = 'USD'");
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'CACHE1b Master','master',NULL),($2,'CACHE1b Sub','sub',$1)", [MASTER, SUB]);
  await pool.query("INSERT INTO users(email,password_hash,role,agency_id) VALUES ($1,$2,'sub_agency',$3)", [SUB_EMAIL, hashPassword(PW), SUB]);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'CACHE1b Hotel','Antalya','active')", [HOTEL, MASTER]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,'Double',2,2)", [ROOM, HOTEL]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
    [PLAN, ROOM, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES ($1,$2,$3,'percent',10)", [SUB, HOTEL, PLAN]);
  await pool.query(`INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment)
                    SELECT $1, $2::date + g, 100, 10 FROM generate_series(0, 2) g`, [PLAN, IN]);
  // 1 USD = 1.10 EUR: 300 EUR net + 10% = 330 EUR -> 300.00 USD payment.
  await pool.query("INSERT INTO fx_rates(currency,eur_per_unit,source,valid_at) VALUES ('USD',1.10,'test',now())");
  invalidateFreshRatesCache();
  const login = await call("POST", "/api/auth/login", { email: SUB_EMAIL, password: PW });
  assert.equal(login.status, 200, login.raw);
  subToken = login.body.token;
});

test("S4-022a the quoted price still matches live inventory and books at the quoted price", { skip }, async () => {
  const offer = onlyOffer(await search({ paymentCurrency: "USD" }));
  assert.deepEqual([offer.total, offer.payment.total], ["330.00", "300.00"]);

  const r = await book(offer.quoteId);
  assert.equal(r.status, 201, r.raw);
  assert.deepEqual([r.body.total, r.body.currency, r.body.payment.total], ["330.00", "EUR", "300.00"]);

  const snap = (await pool.query(
    "SELECT total::text AS total, contract_currency, payment_amount::text AS payment_amount FROM booking_price_snapshots WHERE booking_id = $1",
    [r.body.id])).rows;
  assert.deepEqual(snap, [{ total: "330.00", contract_currency: "EUR", payment_amount: "300.00" }]);
});

test("S4-022b a live price rise since the quote is refused and re-prices only after a new search", { skip }, async () => {
  const offer = onlyOffer(await search({ paymentCurrency: "USD" }));
  await pool.query("UPDATE inventory_daily SET price = 120 WHERE rate_plan_id = $1", [PLAN]);

  const refused = await book(offer.quoteId);
  assert.equal(refused.status, 409, refused.raw);
  assert.equal(refused.body.error, "PRICE_CHANGED");
  assert.equal((await bookings()).rows[0].n, 0, "no booking may be created without price confirmation");

  const reprice = onlyOffer(await search({ paymentCurrency: "USD" }));
  assert.deepEqual([reprice.total, reprice.payment.total], ["396.00", "360.00"]);
  assert.equal((await book(reprice.quoteId)).status, 201);
});

test("S4-023a a rate move inside quote validity keeps the quoted rate and price", { skip }, async () => {
  const offer = onlyOffer(await search({ paymentCurrency: "USD" }));
  const quoted = verifyQuote(offer.quoteId, SECRET);
  assert.equal(quoted.ok, true);
  const quotedFxId = quoted.quote.paymentFxRateId;

  await moveUsdRate("1.20");
  const fresh = onlyOffer(await search({ paymentCurrency: "USD" }));
  assert.equal(fresh.payment.total, "275.00", "a fresh search must use the new automatic rate");

  const r = await book(offer.quoteId);
  assert.equal(r.status, 201, r.raw);
  assert.equal(r.body.payment.total, "300.00", "the booking must use the quoted rate, not the new one");

  const snap = (await pool.query(
    `SELECT payment_eur_per_unit::text AS rate, payment_fx_rate_history_id::int AS fx_id, payment_amount::text AS amount
       FROM booking_price_snapshots WHERE booking_id = $1`, [r.body.id])).rows[0];
  assert.deepEqual(snap, { rate: "1.10000000", fx_id: quotedFxId, amount: "300.00" });
});

test("S4-023b an expired quote is refused and a fresh quote re-prices at the new rate", { skip }, async () => {
  const offer = onlyOffer(await search({ paymentCurrency: "USD" }));
  const checked = verifyQuote(offer.quoteId, SECRET);
  assert.equal(checked.ok, true);
  const { v, exp, ...payload } = checked.quote;
  const expired = signQuote(payload, SECRET, Date.now() - (QUOTE_TTL_SECONDS + 60) * 1000);

  await moveUsdRate("1.20");
  const refused = await book(expired);
  assert.equal(refused.status, 409, refused.raw);
  assert.equal(refused.body.error, "QUOTE_EXPIRED");
  assert.equal((await bookings()).rows[0].n, 0);

  const reprice = onlyOffer(await search({ paymentCurrency: "USD" }));
  assert.equal(reprice.payment.total, "275.00");
});
