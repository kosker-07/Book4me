// CRM1 (spec S1.21 §1, issue #378): customer 360 read side + churn-risk alert.
// S1-180 the 360 screen shows turnover / profit / look-to-book / balance / cases consistent
//   with the sources; a DMC sees only its own sub-agencies, another DMC's record is 404.
// S1-181 a churn-risk alert is produced when sales/search volume drops.
// All money leaves this API in minor units (integers / numeric strings): no float rounding.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { VALID_TERMS } from "./fixtures/rate-plan-terms";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");

const password = "crm-360-fixture-password";
// Unique per run: the scratch DB is persistent, and users.email is UNIQUE.
const run = randomUUID().slice(0, 8);
const email = (who: string) => `crm-${who}-${run}@example.test`;

// Named windows used by the churn rule (server/crm-360.ts). Bookings and searches are
// seeded relative to these so the rule never depends on wall-clock drift.
const CURRENT_DAYS = 30;
const MIN_DROP_PERCENT = 50;

let pool: any;
let base: string;
let server: any;
let operatorToken: string, dmcAToken: string, dmcBToken: string;
const ids = { dmcA: randomUUID(), dmcB: randomUUID(), subA1: randomUUID(), subA2: randomUUID(), subB1: randomUUID() };

async function login(email: string) {
  const response = await fetch(base + "/api/auth/login", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(response.status, 200, "login failed for " + email);
  return (await response.json()).token as string;
}

function get(path: string, token: string) {
  return fetch(base + path, { headers: { authorization: "Bearer " + token } });
}

async function json(response: Response) {
  return { status: response.status, body: await response.json().catch(() => null) };
}

function daysAgo(days: number) {
  return new Date(Date.now() - days * 86400000).toISOString();
}

// One booking + its ledger entry for one agency, priced in whole currency units.
async function booking(agencyId: string, total: number, currency: string, status: string, createdAt: string) {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,
       total,currency,status,guest_first_name,guest_last_name,created_at)
     VALUES ($1,$2,$3,$4,$5,'2031-06-01','2031-06-03',1,$6,$7,$8,'Crm','Guest',$9)`,
    [id, "CRM-" + id.slice(0, 8), agencyId, hotel.id, plan.id, total, currency, status, createdAt]);
  return id;
}

async function search(agencyId: string, createdAt: string, booked: string | null) {
  await pool.query(
    `INSERT INTO query_log(id,created_at,actor_kind,agency_id,result_count,booked_booking_id)
     VALUES ($1,$2,'sub_agency',$3,5,$4)`,
    [randomUUID(), createdAt, agencyId, booked]);
}

const hotel = { id: randomUUID() };
const plan = { id: randomUUID() };

before(async () => {
  if (skip) return;
  process.env.SESSION_SECRET ||= "crm-360-fixture-session-secret-0123456789";
  const db = await import("../../server/db");
  const app = (await import("../../server/app")).default;
  const { hashPassword } = await import("../../server/security");
  pool = db.pool;

  const packageId = randomUUID();
  await pool.query("INSERT INTO packages(id,name) VALUES ($1,$2)", [packageId, "CRM 360 " + packageId]);
  await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES ($1,'crm',true)", [packageId]);
  await pool.query(
    `INSERT INTO agencies(id,name,type,contract_services,package_id,credit_limit_eur)
     VALUES ($1,'CRM DMC A','master',ARRAY['crm'],$3,1000),($2,'CRM DMC B','master',ARRAY['crm'],DEFAULT,NULL)`,
    [ids.dmcA, ids.dmcB, packageId]);
  await pool.query(
    `INSERT INTO agencies(id,name,type,parent_agency_id)
     VALUES ($1,'CRM Sub A1','sub',$4),($2,'CRM Sub A2','sub',$4),($3,'CRM Sub B1','sub',$5)`,
    [ids.subA1, ids.subA2, ids.subB1, ids.dmcA, ids.dmcB]);

  const hash = hashPassword(password);
  await pool.query(
    `INSERT INTO users(id,email,password_hash,role,agency_id,language)
     VALUES ($1,$2,$3,'system_admin',NULL,'tr'),($4,$5,$3,'master_agency',$6,'tr'),($7,$8,$3,'master_agency',$9,'tr')`,
    [randomUUID(), email("op"), hash, randomUUID(), email("a"), ids.dmcA,
     randomUUID(), email("b"), ids.dmcB]);

  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'CRM Hotel','Antalya','active')", [hotel.id, ids.dmcA]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,'Standard',2,0)", [randomUUID(), hotel.id]);
  await pool.query(
    "INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3,$4)",
    [plan.id, (await pool.query("SELECT id FROM rooms WHERE hotel_id = $1", [hotel.id])).rows[0].id,
     VALID_TERMS.cancellationPolicy, VALID_TERMS.paymentTerms]);

  // subA1 current period: 2 approved bookings (1000.00 + 500.00 EUR) and 4 searches,
  // one of them converted. Previous period: 4 approved bookings (4 x 1000.00) and 20
  // searches. Sales and search volume both drop by more than MIN_DROP_PERCENT.
  const cur1 = await booking(ids.subA1, 1000, "EUR", "approved", daysAgo(3));
  await booking(ids.subA1, 500, "EUR", "approved", daysAgo(5));
  await booking(ids.subA1, 250, "EUR", "cancelled", daysAgo(7));
  for (let i = 0; i < 4; i++) await search(ids.subA1, daysAgo(2 + i), i === 0 ? cur1 : null);

  const prev1 = await booking(ids.subA1, 1000, "EUR", "approved", daysAgo(CURRENT_DAYS + 4));
  await booking(ids.subA1, 1000, "EUR", "approved", daysAgo(CURRENT_DAYS + 6));
  await booking(ids.subA1, 1000, "EUR", "approved", daysAgo(CURRENT_DAYS + 8));
  await booking(ids.subA1, 1000, "EUR", "approved", daysAgo(CURRENT_DAYS + 10));
  for (let i = 0; i < 20; i++)
    await search(ids.subA1, daysAgo(CURRENT_DAYS + 1 + (i < 11 ? i : CURRENT_DAYS + i - 10)), i === 0 ? prev1 : null);
  // 11 searches land inside the previous window (days CURRENT_DAYS..2*CURRENT_DAYS).
  await search(ids.subA1, daysAgo(CURRENT_DAYS + 30), null);

  // subA2 is healthy: volume flat, so it must never raise an alert.
  await booking(ids.subA2, 1000, "EUR", "approved", daysAgo(4));
  await booking(ids.subA2, 1000, "EUR", "approved", daysAgo(CURRENT_DAYS + 4));
  await search(ids.subA2, daysAgo(5), null);
  await search(ids.subA2, daysAgo(CURRENT_DAYS + 5), null);

  // subB1 belongs to the other DMC and must be invisible to DMC A.
  await booking(ids.subB1, 700, "EUR", "approved", daysAgo(2));

  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  operatorToken = await login(email("op"));
  dmcAToken = await login(email("a"));
  dmcBToken = await login(email("b"));
});

after(async () => {
  await new Promise<void>(resolve => server?.close(() => resolve()));
  await pool?.end();
});

test("S1-180 360 figures equal the source tables and use minor units", { skip }, async () => {
  const { status, body } = await json(await get("/api/crm/customers/" + ids.subA1 + "/360", operatorToken));
  assert.equal(status, 200);
  assert.ok(body, "expected a JSON body");

  // money: numeric strings in minor units, never floats.
  assert.equal(typeof body.turnoverMinor, "string");
  assert.equal(body.turnoverMinor, "150000");      // 1000.00 + 500.00 approved in the window
  assert.equal(body.currency, "EUR");
  assert.equal(body.profitMinor, "150000");        // no cost side seeded
  assert.equal(body.openBalanceMinor, "150000");   // ledger debit 1500.00 - credit 0
  assert.equal(body.creditLimitMinor, "100000");   // agencies.credit_limit_eur 1000
  assert.equal(body.creditUsageMinor, "150000");

  assert.equal(body.bookingCount, 3);
  assert.equal(body.cancelledCount, 1);
  assert.equal(body.cancellationRate, "0.3333");
  assert.equal(body.searchCount, 4);
  assert.equal(body.convertedSearchCount, 1);
  assert.equal(body.lookToBook, "0.2500");         // converted / searches
  assert.equal(body.lostDemandCount, 0);
  assert.equal(body.openCaseCount, 0);
  assert.equal(body.agencyId, ids.subA1);
  assert.equal(body.parentAgencyId, ids.dmcA);
});

test("S1-180 previous-period figures are exposed for the trend", { skip }, async () => {
  const { status, body } = await json(await get("/api/crm/customers/" + ids.subA1 + "/360", operatorToken));
  assert.equal(status, 200);
  assert.equal(body.previous.turnoverMinor, "400000");
  assert.equal(body.previous.searchCount, 11);
  assert.equal(body.turnoverDeltaPercent, "-62.50");
});

test("S1-180 a DMC reads only its own sub-agency", { skip }, async () => {
  const own = await json(await get("/api/crm/customers/" + ids.subA1 + "/360", dmcAToken));
  assert.equal(own.status, 200);
  assert.equal(own.body.agencyId, ids.subA1);
});

test("S1-180 another DMC's customer record is 404", { skip }, async () => {
  const foreign = await json(await get("/api/crm/customers/" + ids.subB1 + "/360", dmcAToken));
  assert.equal(foreign.status, 404);
  assert.equal(foreign.body.error, "CUSTOMER_NOT_FOUND");

  const otherWay = await json(await get("/api/crm/customers/" + ids.subA1 + "/360", dmcBToken));
  assert.equal(otherWay.status, 404);
  assert.equal(otherWay.body.error, "CUSTOMER_NOT_FOUND");
});

test("S1-180 a DMC listing shows only its own sub-agencies", { skip }, async () => {
  const listed = await json(await get("/api/crm/customers", dmcAToken));
  assert.equal(listed.status, 200);
  assert.deepEqual(listed.body.customers.map((c: { agencyId: string }) => c.agencyId).sort(),
    [ids.subA1, ids.subA2].sort());

  const all = await json(await get("/api/crm/customers", operatorToken));
  assert.equal(all.status, 200);
  const allIds: string[] = all.body.customers.map((c: { agencyId: string }) => c.agencyId);
  for (const id of [ids.subA1, ids.subA2, ids.subB1]) assert.ok(allIds.includes(id), `${id} missing`);
  assert.ok(!allIds.includes(ids.dmcB), "a DMC is not a customer");
});

test("S1-181 a sales/search drop raises exactly one churn-risk alert", { skip }, async () => {
  const scan = await post("/api/crm/churn/scan", operatorToken);
  assert.equal(scan.status, 200);
  assert.deepEqual(scan.body.alerted.sort(), [ids.subA1]);

  const rows = await pool.query(
    "SELECT agency_id, reason, window_days, current_turnover_minor, previous_turnover_minor FROM crm_churn_alerts ORDER BY agency_id");
  assert.equal(rows.rows.length, 1);
  assert.equal(rows.rows[0].agency_id, ids.subA1);
  assert.equal(rows.rows[0].reason, "sales_drop");
  assert.equal(Number(rows.rows[0].window_days), CURRENT_DAYS);
  assert.equal(rows.rows[0].current_turnover_minor, "150000");
  assert.equal(rows.rows[0].previous_turnover_minor, "400000");
});

test("S1-181 rerunning the scan for the same window stays idempotent", { skip }, async () => {
  await post("/api/crm/churn/scan", operatorToken);
  const second = await post("/api/crm/churn/scan", operatorToken);
  assert.equal(second.status, 200);
  assert.deepEqual(second.body.alerted, []);
  const rows = await pool.query("SELECT count(*)::int AS n FROM crm_churn_alerts");
  assert.equal(rows.rows[0].n, 1);
});

test("S1-181 the churn thresholds are named constants, not magic numbers", { skip }, async () => {
  const crm = await import("../../server/crm-360");
  assert.equal(crm.CRM_CHURN_WINDOW_DAYS, CURRENT_DAYS);
  assert.equal(crm.CRM_CHURN_MIN_DROP_PERCENT, MIN_DROP_PERCENT);
});

async function post(path: string, token: string) {
  const response = await fetch(base + path, { method: "POST", headers: { authorization: "Bearer " + token } });
  return json(response);
}
