// S1-215 (S1.24 search rules): the first search results come back inside the 3-5 second target.
// Measured in CI on the catalogue size the technical roadmap states: 200 hotels, 400 rate plans and
// 24,000 inventory rows (docs/TECHNICAL_ARCHITECTURE_DATA_ROADMAP_TR.md, "Temel performans").
//   S1-215a cold  - the first search after process start (empty memo/caches) answers within 5 s.
//   S1-215b warm  - the same search repeated answers within the 3 s end of the target band.
// Both measurements go through the HTTP API, so the number covers session, eligibility and pricing.
// Timings are printed for the CI log; the limits can be overridden with S1_215_COLD_MS / S1_215_WARM_MS.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const DB_URL = process.env.DATABASE_URL;
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "integration-test-secret-at-least-32-chars";
if (!DB_URL && process.env.CI) throw new Error("DATABASE_URL is required for integration tests in CI.");
const skip = DB_URL ? false : "DATABASE_URL not set; integration tests skipped locally";

const HOTELS = 200, NIGHTS = 60; // 200 hotels x 2 rate plans x 60 nights = 24,000 inventory rows
const COLD_LIMIT_MS = Number(process.env.S1_215_COLD_MS || 5000);
const WARM_LIMIT_MS = Number(process.env.S1_215_WARM_MS || 3000);
const PW = "integration-password-1";

let server: Server, base = "", pool: any, hashPassword: (p: string) => string;
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const IN = day(30), OUT = day(33); // three nights inside the seeded 60-night window
const stay = {
  checkIn: IN, checkOut: OUT, rooms: 1, adults: 2, children: 0, childAges: [],
  roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"]
};

async function search(token: string) {
  const t = performance.now();
  const res = await fetch(`${base}/api/agency/searches`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(stay)
  });
  const ms = performance.now() - t;
  const raw = await res.text();
  let body: any = null;
  try { body = raw ? JSON.parse(raw) : null; } catch { /* non-JSON */ }
  return { status: res.status, body, raw, ms };
}

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword } = await import("../../server/security"));
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings,
    booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups,
    fx_rate_history, proforma_counters CASCADE`);
  const master = "a0000000-0000-4000-8000-000000000001", sub = "a0000000-0000-4000-8000-000000000002";
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'Perf Master','master',NULL),($2,'Perf Sub','sub',$1)", [master, sub]);
  await pool.query("INSERT INTO users(email,password_hash,role,agency_id) VALUES ('s1215@test.local',$1,'sub_agency',$2)", [hashPassword(PW), sub]);
  const started = performance.now();
  await pool.query(`
    WITH h AS (INSERT INTO hotels(owner_agency_id,name,location,status)
               SELECT $1, 'Hotel ' || g, 'City ' || (g % 20), 'active' FROM generate_series(1,$3) g RETURNING id),
         r AS (INSERT INTO rooms(hotel_id,name,max_adults,max_children) SELECT id, 'Double', 2, 2 FROM h RETURNING id, hotel_id),
         p AS (INSERT INTO rate_plans(room_id,board_name,currency)
               SELECT r.id, b, 'EUR' FROM r CROSS JOIN (VALUES ('AI'),('BB')) v(b) RETURNING id, room_id),
         s AS (INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value)
               SELECT $2, r.hotel_id, p.id, 'percent', 10 FROM p JOIN r ON r.id = p.room_id RETURNING rate_plan_id)
    INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment)
    SELECT s.rate_plan_id, current_date + 30 + d, 80 + (random() * 100)::int, 50 FROM s CROSS JOIN generate_series(0,$4 - 1) d`,
    [master, sub, HOTELS, NIGHTS]);
  const rows = (await pool.query("SELECT count(*)::int c FROM inventory_daily")).rows[0].c as number;
  assert.equal(rows, HOTELS * 2 * NIGHTS, "the fixture must hold the catalogue size the specification states");
  console.log(`S1-215 seeded ${HOTELS} hotels / ${HOTELS * 2} rate plans / ${rows} inventory rows in ${(performance.now() - started).toFixed(0)} ms`);

  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => { if (skip) return; server.close(); await pool.end(); });

let token = "";
let cold: Awaited<ReturnType<typeof search>>;
let warm: Awaited<ReturnType<typeof search>>;

test("S1-215a first results arrive cold inside the 5 s limit", { skip }, async () => {
  const login = await fetch(`${base}/api/auth/login`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "s1215@test.local", password: PW })
  });
  token = (await login.json()).token as string;
  assert.ok(token, "login must return a session token");

  cold = await search(token);
  assert.equal(cold.status, 200, cold.raw);
  assert.ok(cold.body.results.length > 0, "the first response must carry results, not only an empty page");
  assert.ok(cold.body.pagination.total >= HOTELS, `the catalogue has ${HOTELS} hotels but the search matched ${cold.body.pagination.total}`);

  console.log(`S1-215a cold first results: ${cold.ms.toFixed(0)} ms of ${COLD_LIMIT_MS} ms (${cold.body.results.length} offers, ${cold.body.pagination.total} total)`);
  assert.ok(cold.ms <= COLD_LIMIT_MS, `cold first results took ${cold.ms.toFixed(0)} ms, over the ${COLD_LIMIT_MS} ms S1.24 target`);
});

test("S1-215b repeated results arrive warm inside the 3 s limit", { skip }, async () => {
  assert.ok(cold, "S1-215a must run first");

  warm = await search(token);
  assert.equal(warm.status, 200, warm.raw);
  assert.equal(warm.body.results.length, cold.body.results.length, "the warm response must repeat the same result set");
  assert.equal(warm.body.pagination.total, cold.body.pagination.total, "the warm response must match the cold total");
  assert.deepEqual(warm.body.results.map((r: any) => r.id ?? r.ratePlanId ?? r.hotelId),
                   cold.body.results.map((r: any) => r.id ?? r.ratePlanId ?? r.hotelId), "the warm response must repeat the same offer order");

  console.log(`S1-215b warm first results: ${warm.ms.toFixed(0)} ms of ${WARM_LIMIT_MS} ms`);
  assert.ok(warm.ms <= WARM_LIMIT_MS, `warm first results took ${warm.ms.toFixed(0)} ms, over the ${WARM_LIMIT_MS} ms S1.24 target`);
});
