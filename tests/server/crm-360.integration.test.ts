// CRM1 coverage (S1-180, S1-181; spec S1.21 §1): the customer 360 rollup and the loss-risk alert.
// S1-180: turnover, profit, booking count, cancellation rate, search count, look-to-book, lost demand,
//   open balance, credit usage, open cases and last interaction, consistent with the source tables.
//   A DMC sees only its own sub-agencies and itself; another DMC's account answers 404.
// S1-181: an alert when sales (counted bookings + turnover) or searches drop against the previous window.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "crm-360-secret-at-least-32-chars-ok";

let pool: any, server: Server, base = "";
const PW = "crm-360-password-1";
const ids = {
  dmcA: randomUUID(), dmcB: randomUUID(), subA1: randomUUID(), subA2: randomUUID(), subB1: randomUUID(),
  hotel: randomUUID(), room: randomUUID(), plan: randomUUID(), pkgCrm: randomUUID()
};

async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await res.text();
  let json: any = null;
  try { json = JSON.parse(raw); } catch { json = raw; }
  return { status: res.status, body: json };
}

const login = async (email: string) => {
  const r = await call("POST", "/api/auth/login", { email, password: PW });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return (r.body as { token: string }).token as string;
};

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

async function booking(agencyId: string, total: number, status: string, at: string) {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO bookings(id, booking_no, agency_id, hotel_id, rate_plan_id, check_in, check_out,
                          room_count, total, currency, status, guest_first_name, guest_last_name, created_at)
     VALUES($1,$2,$3,$4,$5,'2027-01-10','2027-01-12',1,$6,'EUR',$7,'Ada','Yilmaz',$8)`,
    [id, "CRM-" + id.slice(0, 8), agencyId, ids.hotel, ids.plan, total, status, at]);
  return id;
}

async function search(agencyId: string, at: string, opts: { booked?: boolean; zero?: boolean } = {}) {
  await pool.query(
    `INSERT INTO query_log(id, created_at, actor_kind, agency_id, result_count, zero_result, booked_booking_id)
     VALUES($1,$2,'sub_agency',$3,$4,$5,$6)`,
    [randomUUID(), at, agencyId, opts.zero ? 0 : 3, !!opts.zero, opts.booked ? randomUUID() : null]);
}

async function ledger(agencyId: string, debit: number, credit: number, at: string,
                      opts: { book?: string; currency?: string } = {}) {
  // Double entry: the customer line plus the platform counter line, in one statement so the
  // deferred balanced-entry trigger sees the complete entry.
  await pool.query(
    `WITH e AS (
       INSERT INTO ledger_entries(book_owner_id, kind, currency, description, posted_at)
       VALUES($1,'booking',$6,'CRM 360 coverage',$3) RETURNING id)
     INSERT INTO ledger_lines(entry_id, party_kind, party_agency_id, debit, credit)
     SELECT id,'sub',$2::uuid,$4::numeric,$5::numeric FROM e
     UNION ALL SELECT id,'platform_revenue',NULL::uuid,$5::numeric,$4::numeric FROM e`,
    [opts.book ?? ids.dmcA, agencyId, at, debit, credit, opts.currency ?? "EUR"]);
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
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, bookings, booking_status_history,
    query_log, ledger_entries, ledger_lines, audit_logs, login_attempts,
    packages, package_modules, agency_module_toggles CASCADE`);
  for (const [id, name, type, parent] of [
    [ids.dmcA, "CRM 360 DMC A", "master", null],
    [ids.dmcB, "CRM 360 DMC B", "master", null],
    [ids.subA1, "CRM 360 Sub A1", "sub", ids.dmcA],
    [ids.subA2, "CRM 360 Sub A2", "sub", ids.dmcA],
    [ids.subB1, "CRM 360 Sub B1", "sub", ids.dmcB]
  ] as const) await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,$2,$3,$4)", [id, name, type, parent]);
  await pool.query("UPDATE agencies SET credit_limit_eur=2000 WHERE id=$1", [ids.subA1]);
  // CRM is a package module: both DMCs hold it so the read routes answer; one test turns it off.
  await pool.query("INSERT INTO packages(id,name) VALUES($1,'CRM 360 package')", [ids.pkgCrm]);
  await pool.query("UPDATE agencies SET package_id=$1, contract_services='{hotel,crm}' WHERE id = ANY($2::uuid[])",
    [ids.pkgCrm, [ids.dmcA, ids.dmcB]]);
  await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'crm',true)", [ids.pkgCrm]);
  await pool.query("INSERT INTO agency_module_toggles(agency_id,module,enabled) VALUES($1,'crm',true),($2,'crm',true)",
    [ids.dmcA, ids.dmcB]);
  await pool.query("INSERT INTO department_permissions(role,module) VALUES('master_agency','crm') ON CONFLICT DO NOTHING");
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location) VALUES($1,$2,'CRM 360 Hotel','Antalya')", [ids.hotel, ids.dmcA]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES($1,$2,'Standard')", [ids.room, ids.hotel]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency) VALUES($1,$2,'BB','EUR')", [ids.plan, ids.room]);
  const hash = hashPassword(PW);
  await pool.query(
    `INSERT INTO users(id,email,password_hash,role,agency_id) VALUES
       ($1,'crm360-a@test.local',$4,'master_agency',$5),
       ($2,'crm360-b@test.local',$4,'master_agency',$6),
       ($3,'crm360-operator@test.local',$4,'system_admin',NULL)`,
    [randomUUID(), randomUUID(), randomUUID(), hash, ids.dmcA, ids.dmcB]);

  // S1-180 fixture for subA1: 1000 + 500 approved EUR, one cancelled; 12 searches (2 booked, 1 empty);
  // 600.00 still owed on the ledger.
  await booking(ids.subA1, 1000, "approved", daysAgo(10));
  await booking(ids.subA1, 500, "approved", daysAgo(45));
  await booking(ids.subA1, 300, "cancelled", daysAgo(5));
  for (let i = 0; i < 8; i++) await search(ids.subA1, daysAgo(40 + i));
  await search(ids.subA1, daysAgo(3), { booked: true });
  await search(ids.subA1, daysAgo(4), { booked: true });
  await search(ids.subA1, daysAgo(5));
  await search(ids.subA1, daysAgo(6), { zero: true });
  await ledger(ids.subA1, 1000, 0, daysAgo(10));
  await ledger(ids.subA1, 0, 400, daysAgo(2));
});

test("S1-180a/b: turnover and profit match the approved EUR bookings", { skip }, async () => {
  const token = await login("crm360-a@test.local");
  const r = await call("GET", `/api/crm/customers/${ids.subA1}/360`, undefined, token);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.turnoverMinor, "150000");
  assert.equal("profitMinor" in r.body, false, "base has no cost side: profit must not be invented");
  assert.equal("profitBasis" in r.body, false);
  assert.equal(r.body.bookingCount, 3);
  assert.equal(r.body.cancelledCount, 1);
  assert.equal(r.body.cancellationRate, "0.3333");
  assert.equal(r.body.foreignTurnoverCount, 0);
});

test("S1-180c: look-to-book and lost demand come from query_log", { skip }, async () => {
  const token = await login("crm360-a@test.local");
  const r = await call("GET", `/api/crm/customers/${ids.subA1}/360`, undefined, token);
  assert.equal(r.status, 200);
  assert.equal(r.body.searchCount, 12);
  assert.equal(r.body.convertedSearchCount, 2);
  assert.equal(r.body.lookToBook, "0.1667");
  assert.equal(r.body.lostDemandCount, 1);
});

test("S1-180d: open balance and credit usage come from the ledger", { skip }, async () => {
  const token = await login("crm360-a@test.local");
  const r = await call("GET", `/api/crm/customers/${ids.subA1}/360`, undefined, token);
  assert.equal(r.status, 200);
  assert.equal(r.body.openBalanceMinor, "60000");
  assert.equal(r.body.creditUsageMinor, "60000");
  assert.equal(r.body.creditLimitMinor, "200000");
});

test("S1-180e: case and satisfaction slots are present and empty on base", { skip }, async () => {
  const token = await login("crm360-a@test.local");
  const r = await call("GET", `/api/crm/customers/${ids.subA1}/360`, undefined, token);
  assert.equal(r.status, 200);
  assert.equal(r.body.openCaseCount, 0);
  assert.equal(r.body.satisfactionScore, null);
  assert.ok(r.body.lastInteractionAt, "last interaction is the newest booking or search");
});

test("S1-180f: a DMC sees only its own sub-agencies and itself; another DMC is 404", { skip }, async () => {
  const a = await login("crm360-a@test.local");
  const b = await login("crm360-b@test.local");
  const op = await login("crm360-operator@test.local");
  assert.equal((await call("GET", `/api/crm/customers/${ids.subA1}/360`, undefined, a)).status, 200);
  assert.equal((await call("GET", `/api/crm/customers/${ids.dmcA}/360`, undefined, a)).status, 200);
  assert.equal((await call("GET", `/api/crm/customers/${ids.subB1}/360`, undefined, a)).status, 404);
  assert.equal((await call("GET", `/api/crm/customers/${ids.subA1}/360`, undefined, b)).status, 404);
  assert.equal((await call("GET", `/api/crm/customers/${ids.subB1}/360`, undefined, op)).status, 200);
  assert.equal((await call("GET", `/api/crm/customers/${randomUUID()}/360`, undefined, op)).status, 404);
  const list = await call("GET", "/api/crm/customers", undefined, a);
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.customers.map((c: any) => c.agencyId).sort(),
    [ids.dmcA, ids.subA1, ids.subA2].sort());
});

test("S1-181a: a sales drop against the previous window raises an alert", { skip }, async () => {
  await booking(ids.subA2, 500, "approved", daysAgo(5));
  await booking(ids.subA2, 1000, "approved", daysAgo(40));
  const token = await login("crm360-a@test.local");
  const r = await call("GET", `/api/crm/customers/${ids.subA2}/risk`, undefined, token);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.sales.current.turnoverMinor, "50000");
  assert.equal(r.body.sales.previous.turnoverMinor, "100000");
  assert.equal(r.body.sales.dropPercent, 50);
  assert.equal(r.body.sales.alert, true);
  assert.equal(r.body.searches.alert, false);
  assert.deepEqual(r.body.reasons, ["sales_drop"]);
});

test("S1-181b: a search drop against the previous window raises an alert", { skip }, async () => {
  for (let i = 0; i < 10; i++) await search(ids.subA2, daysAgo(40 + i));
  await search(ids.subA2, daysAgo(5));
  await search(ids.subA2, daysAgo(6));
  const token = await login("crm360-a@test.local");
  const r = await call("GET", `/api/crm/customers/${ids.subA2}/risk`, undefined, token);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.searches.current, 2);
  assert.equal(r.body.searches.previous, 10);
  assert.equal(r.body.searches.dropPercent, 80);
  assert.equal(r.body.searches.alert, true);
  assert.equal(r.body.sales.alert, false);
  assert.deepEqual(r.body.reasons, ["search_drop"]);
});

test("S1-181c: stable sales and searches produce no alert", { skip }, async () => {
  await booking(ids.subA2, 500, "approved", daysAgo(5));
  await booking(ids.subA2, 500, "approved", daysAgo(40));
  for (let i = 0; i < 2; i++) await search(ids.subA2, daysAgo(5 + i));
  for (let i = 0; i < 2; i++) await search(ids.subA2, daysAgo(40 + i));
  const token = await login("crm360-a@test.local");
  const r = await call("GET", `/api/crm/customers/${ids.subA2}/risk`, undefined, token);
  assert.equal(r.status, 200);
  assert.equal(r.body.alert, false);
  assert.deepEqual(r.body.reasons, []);
});

test("S1-180g: a DMC whose CRM module is off cannot read the CRM screens", { skip }, async () => {
  await pool.query("UPDATE agency_module_toggles SET enabled=false WHERE agency_id=$1 AND module='crm'", [ids.dmcA]);
  const token = await login("crm360-a@test.local");
  for (const path of ["/api/crm/customers", `/api/crm/customers/${ids.subA1}/360`, `/api/crm/customers/${ids.subA1}/risk`]) {
    const r = await call("GET", path, undefined, token);
    assert.equal(r.status, 403, `${path} answered ${r.status}`);
    assert.equal(r.body.error, "CRM_NOT_ENABLED", `${path} answered ${JSON.stringify(r.body)}`);
  }
  // The operator is not gated by a DMC module toggle.
  const op = await login("crm360-operator@test.local");
  assert.equal((await call("GET", `/api/crm/customers/${ids.subA1}/360`, undefined, op)).status, 200);
  // Switching it back on reopens the same session (S1-053 re-resolves on every request).
  await pool.query("UPDATE agency_module_toggles SET enabled=true WHERE agency_id=$1 AND module='crm'", [ids.dmcA]);
  assert.equal((await call("GET", `/api/crm/customers/${ids.subA1}/360`, undefined, token)).status, 200);
});

test("S1-180h: the open balance is EUR only and comes from the customer's own book", { skip }, async () => {
  await ledger(ids.subA1, 100, 0, daysAgo(1));                                    // EUR, own book: counted
  await ledger(ids.subA1, 700, 0, daysAgo(1), { book: ids.dmcB });                 // EUR, other book: ignored
  await ledger(ids.subA1, 900, 0, daysAgo(1), { currency: "USD" });                // USD, own book: counted only
  const token = await login("crm360-a@test.local");
  const r = await call("GET", `/api/crm/customers/${ids.subA1}/360`, undefined, token);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.openBalanceMinor, "70000", "600.00 from the fixture plus 100.00 in EUR, never the USD or the other book");
  assert.equal(r.body.foreignOpenBalanceCount, 1);
  // The platform operator resolves the same book: the sub-agency's parent, not both sides of the chain.
  const op = await login("crm360-operator@test.local");
  const o = await call("GET", `/api/crm/customers/${ids.subA1}/360`, undefined, op);
  assert.equal(o.body.openBalanceMinor, "70000");
});

test("S1-180i: a non-UUID customer id is a 404 on /risk, not a 500", { skip }, async () => {
  const token = await login("crm360-a@test.local");
  for (const path of ["/api/crm/customers/not-a-uuid/risk", "/api/crm/customers/not-a-uuid/360"]) {
    const r = await call("GET", path, undefined, token);
    assert.equal(r.status, 404, `${path} answered ${r.status}`);
    assert.equal(r.body.error, "CUSTOMER_NOT_FOUND");
  }
});

test("S1-180j: a DMC token with no agencyId fails closed", { skip }, async () => {
  // A bad row that a later data migration or a manual edit can still produce; the CHECK constraint
  // added in 002 forbids it today, so the fixture removes the constraint for its own lifetime only.
  await pool.query("ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_agency_scope");
  try {
    const { hashPassword } = await import("../../server/security");
    await pool.query(
      "INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,'crm360-orphan@test.local',$2,'master_agency',NULL)",
      [randomUUID(), hashPassword(PW)]);
    const token = await login("crm360-orphan@test.local");
    const list = await call("GET", "/api/crm/customers", undefined, token);
    assert.equal(list.status, 403, JSON.stringify(list.body));
    assert.equal(list.body.error, "CRM_SCOPE_REQUIRED");
    for (const path of [`/api/crm/customers/${ids.subA1}/360`, `/api/crm/customers/${ids.subB1}/risk`]) {
      const r = await call("GET", path, undefined, token);
      assert.equal(r.status, 403, `${path} answered ${r.status}`);
      assert.equal(r.body.error, "CRM_SCOPE_REQUIRED", `${path} answered ${JSON.stringify(r.body)}`);
    }
  } finally {
    // audit_logs is append-only, so the orphan row is made constraint-valid instead of deleted;
    // the next case's TRUNCATE users CASCADE removes it.
    await pool.query("UPDATE users SET role='back_office' WHERE email='crm360-orphan@test.local'");
    await pool.query(`ALTER TABLE users ADD CONSTRAINT users_role_agency_scope CHECK (
      (role IN ('system_admin', 'back_office') AND agency_id IS NULL) OR
      (role IN ('master_agency', 'sub_agency') AND agency_id IS NOT NULL))`);
  }
});

test("S1-181d: a drop from a tiny previous search window does not raise an alert", { skip }, async () => {
  await search(ids.subA2, daysAgo(40));
  const token = await login("crm360-a@test.local");
  const r = await call("GET", `/api/crm/customers/${ids.subA2}/risk`, undefined, token);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.searches.previous, 1);
  assert.equal(r.body.searches.dropPercent, 100);
  assert.equal(r.body.searches.alert, false, "one previous search is noise");
  assert.equal(r.body.minPreviousSearches, 5);
  assert.deepEqual(r.body.reasons, []);
});
