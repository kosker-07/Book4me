// Integration: GO-LIVE gate §6 — 100 concurrent booking attempts against FIVE units.
// Proves the app guard (not only the DB CHECK) rejects the losers and that the
// sell price snapshot is identical for every winner.
// Requirement: DATABASE_URL on a THROWAWAY database (truncates every table).
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { VALID_TERMS } from "./fixtures/rate-plan-terms";

const DB_URL = process.env.DATABASE_URL;
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "integration-test-secret-at-least-32-chars";
if (!DB_URL && process.env.CI) throw new Error("DATABASE_URL is required for integration tests in CI.");
const skip = DB_URL ? false : "DATABASE_URL not set; integration tests skipped locally";

const id = (prefix: string, n: number) => `${prefix}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const MA = id("a", 1), MB = id("a", 2), SA = id("a", 3), SB = id("a", 4);
const H1 = id("c", 1), R1 = id("d", 1), RP1 = id("b", 1);

// Gate wording: exactly five units, exactly one hundred simultaneous attempts.
const ALLOTMENT = 5;
const ATTEMPTS = 100;
const NIGHTS = 2;
const NET = 100;              // inventory price per night
const MARKUP = 10;            // both buyers sell with 10 % markup
const SELL_PER_NIGHT = "110.00";
const SELL_TOTAL = "220.00";

let server: Server, base = "", pool: any;
const tok: Record<string, string> = {};
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const CHECK_IN = day(50), CHECK_OUT = day(52);
const STAY = { checkIn: CHECK_IN, checkOut: CHECK_OUT, rooms: 1, adults: 1, children: 0, childAges: [], roomOccupancies: [{ adults: 1, children: 0, childAges: [] }], nationalities: ["TR"] };
const GUEST = { firstName: "Ali", lastName: "Veli", adults: 1, children: 0, childAges: [], email: "ali@example.com", phone: "+90 555 111 22 33", nationality: "TR" };

async function call(method: string, path: string, body?: unknown, token?: string, headers: Record<string, string> = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await res.text();
  let payload: any = null;
  if (text) {
    try { payload = JSON.parse(text); } catch { payload = null; }
  }
  return { status: res.status, body: payload, raw: text };
}

const search = (token: string) => call("POST", "/api/agency/searches", STAY, token);
const book = (token: string, quoteId: string) =>
  call("POST", "/api/agency/bookings", { quoteId, guest: GUEST, otherGuests: [], operationNote: "oversell-100x5" }, token, { "Idempotency-Key": randomUUID() });

async function quoteFor(token: string) {
  const s = await search(token);
  assert.equal(s.status, 200, s.raw);
  const hit = s.body.results.find((r: any) => r.hotel.id === H1);
  assert.ok(hit, "expected the shared hotel in the search results");
  return hit.quoteId as string;
}

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  const { hashPassword } = await import("../../server/security");
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings,
    booking_status_history, booking_nights, booking_price_snapshots, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups,
    fx_rate_history, proforma_counters CASCADE`);
  await pool.query(`INSERT INTO agencies(id,name,type,parent_agency_id) VALUES
    ($1,'DMC A','master',NULL),($2,'DMC B','master',NULL),($3,'Buyer A','sub',$1),($4,'Buyer B','sub',$2)`, [MA, MB, SA, SB]);
  const pw = hashPassword("integration-password-1");
  for (const [name, agency] of [["a", SA], ["b", SB]] as const)
    await pool.query("INSERT INTO users(email,password_hash,role,agency_id) VALUES ($1,$2,'sub_agency',$3)", [`${name}@test.local`, pw, agency]);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Contended Hotel','Antalya','active')", [H1, MA]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,'Double',2,2)", [R1, H1]);
  await pool.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms)
    VALUES ($1,$2,'AI','EUR',$3::jsonb,$4::jsonb)`,
    [RP1, R1, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  for (const d of [CHECK_IN, day(51)])
    await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,$3,$4)", [RP1, d, NET, ALLOTMENT]);
  for (const agency of [SA, SB])
    await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES ($1,$2,$3,'percent',$4)", [agency, H1, RP1, MARKUP]);
  for (const name of ["a", "b"]) {
    const r = await call("POST", "/api/auth/login", { email: `${name}@test.local`, password: "integration-password-1" });
    assert.equal(r.status, 200, `login ${name}: ${r.raw}`);
    tok[name] = r.body.token;
  }
});

after(async () => {
  if (skip) return;
  server?.close();
  await pool?.end();
});

beforeEach(async () => {
  if (skip) return;
  await pool.query("TRUNCATE bookings, booking_status_history, booking_nights, booking_price_snapshots, audit_logs, idempotency_keys, vouchers CASCADE");
  await pool.query("UPDATE inventory_daily SET reserved=0 WHERE rate_plan_id=$1", [RP1]);
});

test("G3 100 concurrent bookings against 5 units: exactly 5 win, no oversell, one price", { skip }, async () => {
  const quotes = await Promise.all([quoteFor(tok.a!), quoteFor(tok.b!)]);

  // 100 genuinely concurrent requests, each with its own idempotency key so no request
  // can be counted twice. Alternate buyers so neither tenant goes first.
  const requests = Array.from({ length: ATTEMPTS }, (_, i) => book(i % 2 ? tok.a! : tok.b!, i % 2 ? quotes[0] : quotes[1]));
  const results = await Promise.all(requests);
  const statuses = results.map(r => r.status);

  const created = results.filter(r => r.status === 201);
  assert.equal(created.length, ALLOTMENT, `exactly ${ALLOTMENT} bookings should succeed, got ${created.length} (${statuses.join(",")})`);

  // The app guard, not the DB CHECK, must reject the rest with 409 + the domain error.
  const losers = results.filter(r => r.status !== 201);
  assert.deepEqual(losers.map(r => `${r.status}:${r.body?.error ?? r.raw}`), Array(ATTEMPTS - ALLOTMENT).fill("409:ALLOTMENT_UNAVAILABLE"),
    `every loser must be 409 ALLOTMENT_UNAVAILABLE, got ${losers.map(r => `${r.status}:${r.body?.error ?? r.raw}`).join(",")}`);
  assert.equal(results.filter(r => r.status >= 500).length, 0, "concurrency must never surface as a 500");
  assert.equal(results.filter(r => r.status === 201 && !r.body?.id).length, 0, "every winner must return a booking id");

  // Final committed state: every night carries exactly the allotment, and no
  // inventory_daily row exceeds its own allotment.
  const reserved = (await pool.query("SELECT reserved FROM inventory_daily WHERE rate_plan_id=$1 ORDER BY stay_date", [RP1]))
    .rows.map((r: any) => r.reserved as number);
  assert.deepEqual(reserved, Array(NIGHTS).fill(ALLOTMENT), `reserved per night must equal ${ALLOTMENT}, got ${reserved.join(",")}`);
  const oversold = await pool.query(
    "SELECT rate_plan_id, stay_date FROM inventory_daily WHERE rate_plan_id=$1 AND reserved > allotment", [RP1]);
  assert.equal(oversold.rowCount, 0, "no inventory_daily row may exceed its allotment");

  // Committed rows match the winners exactly: 5 bookings, 2 nights each, no duplicates.
  const bookings = await pool.query("SELECT id, booking_no, agency_id, total::text AS total, quoted_total::text AS quoted_total, currency FROM bookings");
  assert.equal(bookings.rowCount, ALLOTMENT);
  assert.equal(new Set(bookings.rows.map((r: any) => r.booking_no)).size, ALLOTMENT, "booking numbers must be unique");
  assert.equal(new Set(bookings.rows.map((r: any) => r.id)).size, ALLOTMENT, "booking ids must be unique");
  assert.equal((await pool.query("SELECT count(*)::int AS c FROM booking_nights")).rows[0].c, ALLOTMENT * NIGHTS);
  assert.equal((await pool.query("SELECT count(*)::int AS c FROM booking_price_snapshots")).rows[0].c, ALLOTMENT);

  // Stable price snapshot: every winner sells at the quoted 110.00/night, 220.00 total,
  // regardless of how the race interleaved.
  assert.deepEqual([...new Set(bookings.rows.map((r: any) => r.total))], [SELL_TOTAL]);
  assert.deepEqual([...new Set(bookings.rows.map((r: any) => r.quoted_total))], [SELL_TOTAL]);
  assert.deepEqual([...new Set(bookings.rows.map((r: any) => r.currency))], ["EUR"]);
  assert.deepEqual([...new Set(created.map(r => r.body.total))], [SELL_TOTAL]);
  const nights = (await pool.query("SELECT DISTINCT sell_price::text AS p FROM booking_nights ORDER BY 1")).rows.map((r: any) => r.p);
  assert.deepEqual(nights, [SELL_PER_NIGHT]);

  // Both tenants share the five units; no winner may belong to a third agency.
  const perAgency = (await pool.query("SELECT agency_id, count(*)::int AS c FROM bookings GROUP BY agency_id")).rows;
  assert.equal(perAgency.reduce((n: number, r: any) => n + r.c, 0), ALLOTMENT);
  assert.ok(perAgency.every((r: any) => [SA, SB].includes(r.agency_id)), "every booking belongs to one of the two competing buyers");
});
