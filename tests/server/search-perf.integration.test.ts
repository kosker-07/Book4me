import { VALID_TERMS } from "./fixtures/rate-plan-terms";
// SEARCH-PERF guards (task #169, M83). Real PostgreSQL with all migrations applied; DATABASE_URL is required
// (in CI a missing DATABASE_URL is a failure, not a skip).
//   SP-T1  the search response (ids, order, prices, total, hasMore) is pinned, so the optimisation steps
//          cannot change results.
//   SP-T2  evaluateContract runs once per distinct contract per search, not once per candidate row.
//   SP-T3  one users query per authenticated request; force_password_change stays enforced.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { contractEvaluationCount, resetContractEvaluationCount } from "../../server/eligibility";

const DB_URL = process.env.DATABASE_URL;
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "integration-test-secret-at-least-32-chars";
if (!DB_URL && process.env.CI) throw new Error("DATABASE_URL is required for integration tests in CI.");
const skip = DB_URL ? false : "DATABASE_URL not set; integration tests skipped locally";

const id = (p: string, n: number) => `${p}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const M1 = id("a", 1), SA = id("a", 2);
const H1 = id("c", 1), R1 = id("d", 1), R2 = id("d", 2);
const RP1 = id("b", 1), RP2 = id("b", 2), RP3 = id("b", 3), RP4 = id("b", 4), RP5 = id("b", 5);
const C1 = id("e", 1), C2 = id("e", 2), C3 = id("e", 3);

let server: Server, base = "", pool: any, hashPassword: (p: string) => string;
const tok: Record<string, string> = {};
const userQueries: string[] = [];
const day = (o: number) => new Date(Date.now() + o * 86400000).toISOString().slice(0, 10);
const IN = day(20), N2 = day(21), OUT = day(22);
const stay = (nationalities: string[]) => ({
  checkIn: IN, checkOut: OUT, rooms: 1, adults: 2, children: 0, childAges: [],
  roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities
});

async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await res.text();
  let json: any = null;
  try { json = raw ? JSON.parse(raw) : null; } catch { /* non-JSON */ }
  return { status: res.status, body: json, raw };
}
const search = (nationalities: string[], token = tok.a!) => call("POST", "/api/agency/searches", stay(nationalities), token);

/** Runs one authenticated request and returns how many SQL statements read the users table. */
async function usersQueriesDuring<T>(work: () => Promise<T>): Promise<{ result: T; users: number }> {
  userQueries.length = 0;
  const result = await work();
  const users = userQueries.filter(sql => /\bfrom\s+users\b/i.test(sql)).length;
  return { result, users };
}

/** id / order / price / total projection of a search response. Deliberately excludes quoteId (signed per run). */
const signature = (body: any) => JSON.stringify({
  ids: body.results.map((r: any) => [r.hotel.id, r.room.name, r.board]),
  prices: body.results.map((r: any) => r.nights.map((n: any) => n.price)),
  totals: body.results.map((r: any) => r.total),
  currencies: body.results.map((r: any) => r.currency),
  total: body.pagination.total,
  hasMore: body.pagination.hasMore
});

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword } = await import("../../server/security"));
  const realQuery = pool.query.bind(pool);
  pool.query = ((...args: any[]) => {
    const sql = typeof args[0] === "string" ? args[0] : args[0]?.text ?? "";
    userQueries.push(sql);
    return realQuery(...args);
  }) as any;
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => { if (skip) return; server.close(); await pool.end(); });

beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings,
    booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups,
    market_group_members, fx_rate_history, proforma_counters, hotel_contracts, contract_rate_plans, contract_nationality_rules CASCADE`);
  await pool.query("UPDATE currencies SET active = true");
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'Master One','master',NULL),($2,'Sub A','sub',$1)", [M1, SA]);
  const pw = hashPassword("integration-password-1");
  await pool.query("INSERT INTO users(email,password_hash,role,agency_id) VALUES ('a@test.local',$1,'sub_agency',$2)", [pw, SA]);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Hotel One','Antalya','active')", [H1, M1]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$3,'Double',3,2),($2,$3,'Twin',3,2)", [R1, R2, H1]);
  // Five rate plans over three contracts: C1 owns two plans, C2 two, C3 one. Each board/room is its own
  // equivalence class, so every plan wins and the full set is visible in the response.
  await pool.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES
    ($1,$6,'AI','EUR',$8::jsonb,$9::jsonb),($2,$6,'BB','EUR',$8::jsonb,$9::jsonb),($3,$6,'HB','EUR',$8::jsonb,$9::jsonb),
    ($4,$7,'AI','EUR',$8::jsonb,$9::jsonb),($5,$7,'FF','EUR',$8::jsonb,$9::jsonb)`,
    [RP1, RP2, RP3, RP4, RP5, R1, R2, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  await pool.query(`INSERT INTO hotel_contracts(id,hotel_id,code,name,currency,status) VALUES
    ($1,$4,'TR-DE','Turkey and Germany','EUR','active'),
    ($2,$4,'DE','Germany','EUR','active'),
    ($3,$4,'OPEN','Open market','EUR','active')`, [C1, C2, C3, H1]);
  for (const [rp, c] of [[RP1, C1], [RP2, C1], [RP3, C2], [RP4, C2], [RP5, C3]] as const)
    await pool.query("UPDATE contract_rate_plans SET contract_id=$2 WHERE rate_plan_id=$1", [rp, c]);
  await pool.query(`INSERT INTO contract_nationality_rules(contract_id,rule_type,country_code) VALUES
    ($1,'include','TR'),($1,'include','DE'),($2,'include','DE'),($3,'exclude','RU')`, [C1, C2, C3]);
  for (const [rp, net] of [[RP1, 100], [RP2, 110], [RP3, 120], [RP4, 130], [RP5, 90]] as const)
    await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,$4,5),($1,$3,$4,5)", [rp, IN, N2, net]);
  for (const rp of [RP1, RP2, RP3, RP4, RP5])
    await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES ($1,$2,$3,'percent',0)", [SA, H1, rp]);
  const r = await call("POST", "/api/auth/login", { email: "a@test.local", password: "integration-password-1" });
  assert.equal(r.status, 200, r.raw);
  tok.a = r.body.token;
});

// ---------------------------------------------------------------- SP-T1: results must not change
const EXPECTED_DE = JSON.stringify({
  ids: [[H1, "Twin", "FF"], [H1, "Double", "AI"], [H1, "Double", "BB"], [H1, "Double", "HB"], [H1, "Twin", "AI"]],
  prices: [["90.00", "90.00"], ["100.00", "100.00"], ["110.00", "110.00"], ["120.00", "120.00"], ["130.00", "130.00"]],
  totals: ["180.00", "200.00", "220.00", "240.00", "260.00"],
  currencies: ["EUR", "EUR", "EUR", "EUR", "EUR"],
  total: 5,
  hasMore: false
});
const EXPECTED_TR = JSON.stringify({
  ids: [[H1, "Twin", "FF"], [H1, "Double", "AI"], [H1, "Double", "BB"]],
  prices: [["90.00", "90.00"], ["100.00", "100.00"], ["110.00", "110.00"]],
  totals: ["180.00", "200.00", "220.00"],
  currencies: ["EUR", "EUR", "EUR"],
  total: 3,
  hasMore: false
});

test("SP-T1 search results (ids, order, prices, total, hasMore) are unchanged", { skip }, async () => {
  const de = await search(["DE"]);
  assert.equal(de.status, 200, de.raw);
  assert.equal(signature(de.body), EXPECTED_DE);
  const mixed = await search(["TR"]);
  assert.equal(mixed.status, 200, mixed.raw);
  assert.equal(signature(mixed.body), EXPECTED_TR);
});

// ---------------------------------------------------------------- SP-T2: eligibility once per contract
test("SP-T2 evaluateContract runs once per distinct contract per search", { skip }, async () => {
  resetContractEvaluationCount();
  const s = await search(["DE"]);
  assert.equal(s.status, 200, s.raw);
  assert.equal(s.body.pagination.total, 5, "the fixture must exercise all five rows");
  assert.equal(contractEvaluationCount.value, 3, "3 distinct contracts, not 5 candidate rows");
  resetContractEvaluationCount();
  const again = await search(["TR"]);
  assert.equal(again.status, 200, again.raw);
  assert.equal(contractEvaluationCount.value, 3, "a second search must not reuse a previous search's cache");
});

// ---------------------------------------------------------------- SP-T4: one rate plan, several contracts
// A rate plan sold through two contracts yields two candidate rows for the same product. The per-rate-plan
// memos (equivalence key, marketplace percentages) must not turn that into two results, and the cheaper of
// the two deliveries must still win.
test("SP-T4 one rate plan delivered by two contracts still returns a single priced offer", { skip }, async () => {
  const C4 = id("e", 4);
  await pool.query("INSERT INTO hotel_contracts(id,hotel_id,code,name,currency,status) VALUES ($1,$2,'ALL','All markets','EUR','active')", [C4, H1]);
  await pool.query("INSERT INTO contract_rate_plans(contract_id,rate_plan_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [C4, RP5]);
  await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,90,5) ON CONFLICT DO NOTHING", [RP5, IN]);
  const res = await search(["DE"]);
  assert.equal(res.status, 200, res.raw);
  assert.equal(res.body.pagination.total, 5, "a duplicated rate plan must not add a second result");
  assert.equal(signature(res.body), EXPECTED_DE, "prices and order stay identical with duplicated delivery rows");
});

// ---------------------------------------------------------------- SP-T3: one users query per request
test("SP-T3 one users query per authenticated request, force_password_change enforced", { skip }, async () => {
  const normal = await usersQueriesDuring(() => search(["DE"]));
  assert.equal(normal.result.status, 200, normal.result.raw);
  assert.equal(normal.users, 1, "resolveSession and authenticate must share one users round-trip");

  await pool.query("UPDATE users SET force_password_change = true WHERE agency_id = $1", [SA]);
  const forced = await usersQueriesDuring(() => search(["DE"]));
  assert.equal(forced.result.status, 403);
  assert.equal(forced.result.body.error, "PASSWORD_CHANGE_REQUIRED");
  assert.equal(forced.users, 1, "the forced-password check must not add a second users query");
  await pool.query("UPDATE users SET force_password_change = false WHERE agency_id = $1", [SA]);
});
