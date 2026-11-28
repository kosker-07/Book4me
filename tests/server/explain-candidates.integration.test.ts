// J13d: the EXPLAIN diagnostic of infra/scripts/explain-candidates.ts must plan the product's own query.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { VALID_TERMS } from "./fixtures/rate-plan-terms";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");

const CHECK_IN = "2031-05-01";
const NIGHT2 = "2031-05-02";
const CHECK_OUT = "2031-05-03";

let pool: any;
let explainCandidates: (db: any, agencyId: string, checkIn: string, checkOut: string, rooms: number) => Promise<string[]>;
let loadCandidates: (db: any, agencyId: string, checkIn: string, checkOut: string, rooms: number) => Promise<unknown[]>;
let LOAD_CANDIDATES_SQL: string;
let LOAD_CANDIDATES_STATEMENT: string;

before(async () => {
  ({ explainCandidates } = await import("../../infra/scripts/explain-candidates"));
  ({ loadCandidates, LOAD_CANDIDATES_SQL, LOAD_CANDIDATES_STATEMENT } = await import("../../server/app"));
  if (skip) return;
  ({ pool } = await import("../../server/db"));
});

after(async () => { if (!skip) await pool.end(); });

beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings,
    booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups, fx_rate_history, proforma_counters CASCADE`);
});

async function seedPublishedPlan() {
  const [master, sub, hotel, room, plan] = Array.from({ length: 5 }, () => randomUUID());
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'J13d Master','master',NULL),($2,'J13d Sub','sub',$1)", [master, sub]);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'J13d Hotel','Antalya','active')", [hotel, master]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,'Double',2,0)", [room, hotel]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'AI','EUR',$3::jsonb,$4::jsonb)",
    [plan, room, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,5),($1,$3,100,5)", [plan, CHECK_IN, NIGHT2]);
  await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES ($1,$2,$3,'percent',10)", [sub, hotel, plan]);
  return { sub, hotel, plan };
}

test("J13d-T1 explainCandidates returns the ANALYZE plan of the published candidate query", { skip }, async () => {
  const { sub } = await seedPublishedPlan();
  const lines = await explainCandidates(pool, sub, CHECK_IN, CHECK_OUT, 1);
  assert.ok(Array.isArray(lines), "plan lines are an array");
  assert.ok(lines.length > 0, "plan is non-empty");
  assert.match(lines.join("\n"), /Execution Time/);
});

test("J13d-T2 loadCandidates runs exactly LOAD_CANDIDATES_SQL, so the diagnostic can never drift from the product query", async () => {
  const calls: { sql: string; params: unknown; name?: string }[] = [];
  const fake = { query: async (config: any, params?: unknown) => {
    if (typeof config === "string") calls.push({ sql: config, params });
    else calls.push({ sql: config.text, params: config.values, name: config.name });
    return { rows: [] };
  } };
  const rows = await loadCandidates(fake as any, randomUUID(), CHECK_IN, CHECK_OUT, 1);
  assert.deepEqual(rows, []);
  assert.equal(calls.length, 1);
  assert.equal(typeof LOAD_CANDIDATES_SQL, "string");
  assert.equal(calls[0]!.sql, LOAD_CANDIDATES_SQL);
  assert.equal(calls[0]!.name, LOAD_CANDIDATES_STATEMENT, "the product query must run as the named prepared statement");
  assert.equal((calls[0]!.params as unknown[]).length, 5, "params stay (agency, check-in, check-out, rooms, nights)");

});
