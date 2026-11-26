// S1.6 / S1-050 / S1-051 / S1-053 (S1.3): the operator sets a DMC's package and the services in its
// contract from the UI. Until this route existed, `agencies.contract_services` stayed '{}' for every
// onboarded DMC, so the resolver in permissions.ts closed every module and the operator could not open
// one. The plan route writes both halves of the matrix in one transaction; the resolver stays the only
// reader, so a service removed here closes an already-open session on its next request (S1-053).
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "agency-plan-secret-at-least-32-bytes";
process.env.MAIL_SECRET_KEY ||= randomBytes(32).toString("base64");
process.env.CRM_REMINDER_WORKER = "off";
process.env.REMINDER_WORKER = "off";
process.env.MAIL_WORKER = "off";

let pool: any, server: Server, base = "";
const PW = "agency-plan-password-1";
const ids = {
  dmcA: randomUUID(), dmcB: randomUUID(), subA: randomUUID(),
  pkgA: randomUUID(), pkgB: randomUUID()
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

const plan = (token: string, body: unknown, agencyId = ids.dmcA) =>
  call("PUT", `/api/admin/agencies/${agencyId}/plan`, body, token);

const permissions = async (token: string) => {
  const r = await call("GET", "/api/dmc/permissions", undefined, token);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body as { modules: Record<string, boolean>; effective: string[] };
};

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
  await pool.query(`TRUNCATE agencies, users, packages, package_modules, agency_module_toggles,
    department_permissions, audit_logs, idempotency_keys, login_attempts CASCADE`);
  await pool.query(
    `INSERT INTO agencies(id,name,type,parent_agency_id) VALUES
       ($1,'Plan DMC A','master',NULL), ($2,'Plan DMC B','master',NULL), ($3,'Plan sub A','sub',$1)`,
    [ids.dmcA, ids.dmcB, ids.subA]);
  await pool.query("INSERT INTO packages(id,name) VALUES ($1,'Plan package A'), ($2,'Plan package B')",
    [ids.pkgA, ids.pkgB]);
  // Package B grants nothing: an onboarded DMC starts with every module closed.
  for (const module of ["hotel", "transfer", "flight", "finance"])
    await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,$2,true)", [ids.pkgA, module]);
  await pool.query("UPDATE agencies SET package_id=$1, contract_services='{}' WHERE id=$2", [ids.pkgB, ids.dmcA]);
  await pool.query(`INSERT INTO department_permissions(role,module)
                    SELECT 'master_agency', m FROM unnest(ARRAY['hotel','transfer','flight','finance']) m`);
  await pool.query(
    `INSERT INTO users(id,email,password_hash,role,agency_id) VALUES
       ($1,'plan-operator@test.local',$5,'system_admin',NULL),
       ($2,'plan-backoffice@test.local',$5,'back_office',NULL),
       ($3,'plan-admin-a@test.local',$5,'master_agency',$6),
       ($4,'plan-admin-b@test.local',$5,'master_agency',$7)`,
    [randomUUID(), randomUUID(), randomUUID(), randomUUID(), hashPassword(PW), ids.dmcA, ids.dmcB]);
});

test("AP-1: the operator sets a package and services, and exactly those modules open", { skip }, async () => {
  const token = await login("plan-operator@test.local");
  const admin = await login("plan-admin-a@test.local");
  assert.deepEqual((await permissions(admin)).effective, [], "an onboarded DMC starts closed");

  const r = await plan(token, { packageId: ids.pkgA, contractServices: ["hotel", "transfer"] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body, { id: ids.dmcA, packageId: ids.pkgA, contractServices: ["hotel", "transfer"] });

  const after = await permissions(admin);
  assert.deepEqual(after.effective, ["hotel", "transfer"], JSON.stringify(after.modules));
  assert.equal(after.modules.flight, false, "a toggle-gated module stays closed without its row");
  assert.equal(after.modules.finance, false, "a module outside the contract stays closed");

  const fetched = await call("GET", `/api/admin/agencies/${ids.dmcA}`, undefined, token);
  assert.equal(fetched.status, 200);
  assert.equal(fetched.body.package_id, ids.pkgA);
  assert.deepEqual(fetched.body.contract_services, ["hotel", "transfer"]);
});

test("AP-2: removing a service closes the module for an open session (S1-053)", { skip }, async () => {
  const token = await login("plan-operator@test.local");
  assert.equal((await plan(token, { packageId: ids.pkgA, contractServices: ["hotel", "transfer"] })).status, 200);
  const admin = await login("plan-admin-a@test.local");
  assert.deepEqual((await permissions(admin)).effective, ["hotel", "transfer"]);

  assert.equal((await plan(token, { contractServices: ["transfer"] })).status, 200);
  const after = await permissions(admin);
  assert.deepEqual(after.effective, ["transfer"], "the same session sees the module close");
  assert.equal(after.modules.hotel, false);

  assert.equal((await plan(token, { contractServices: ["transfer", "hotel"] })).status, 200);
  assert.deepEqual((await permissions(admin)).effective, ["hotel", "transfer"], "and reopen");
  assert.equal((await permissions(admin)).modules.flight, false, "package alone never opens a module");
});

test("AP-3: roles, target type and unknown ids fail closed", { skip }, async () => {
  const operator = await login("plan-operator@test.local");
  const backOffice = await login("plan-backoffice@test.local");
  const dmcAdmin = await login("plan-admin-a@test.local");

  assert.equal((await plan(dmcAdmin, { contractServices: ["hotel"] })).status, 403,
    "a DMC may not widen its own scope");
  assert.equal((await plan(operator, { contractServices: ["hotel"] }, ids.subA)).status, 400,
    "only a master agency has a plan");
  assert.equal((await plan(operator, { contractServices: ["hotel"] }, ids.subA)).body.error, "INVALID_AGENCY");

  const unknown = await plan(operator, { contractServices: ["hotel"] }, randomUUID());
  assert.equal(unknown.status, 404);
  assert.equal(unknown.body.error, "NOT_FOUND");
  const foreign = await plan(operator, { contractServices: ["hotel"] }, ids.dmcB);
  assert.equal(foreign.status, 200, "the operator may plan any master agency");

  assert.equal((await plan(operator, { packageId: randomUUID() })).status, 404, "unknown package");
  assert.equal((await plan(operator, { contractServices: ["spaceship"] })).body.error, "INVALID_MODULES");
  assert.equal((await plan(operator, {})).status, 400, "at least one field is required");

  assert.equal((await plan(backOffice, { contractServices: ["hotel"] })).status, 200,
    "back_office may plan, like the modules route");
});

test("AP-4: Flight stays closed without its per-agency toggle row (S1-013)", { skip }, async () => {
  const token = await login("plan-operator@test.local");
  assert.equal((await plan(token, { packageId: ids.pkgA, contractServices: ["flight"] })).status, 200);
  const admin = await login("plan-admin-a@test.local");
  assert.equal((await permissions(admin)).modules.flight, false,
    "package and contract are not enough for a toggle-gated module");
  await pool.query("INSERT INTO agency_module_toggles(agency_id,module,enabled) VALUES($1,'flight',true)", [ids.dmcA]);
  assert.equal((await permissions(admin)).modules.flight, true, "the operator toggle opens it");
});

test("AP-6: a concurrent package edit and service edit both survive", { skip }, async () => {
  const token = await login("plan-operator@test.local");
  // Hold the agency row so both PUTs read it before either can write (AP-6, CLAUDE 03:28Z). The route
  // runs SERIALIZABLE, so the writer that commits second gets 40001 -> 409 PLAN_CHANGED and retries with
  // only its own field; no edit is lost and no row lock is taken in server code.
  const holder = await pool.connect();
  let pending: Promise<{ status: number; body: any }>[];
  try {
    await holder.query("BEGIN");
    await holder.query("SELECT id FROM agencies WHERE id = $1 FOR UPDATE", [ids.dmcA]);
    pending = [
      plan(token, { packageId: ids.pkgA }),
      plan(token, { contractServices: ["hotel", "transfer"] })
    ];
    for (let i = 0; i < 100; i++) {
      const waiting = (await pool.query(
        `SELECT count(*)::int AS n FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'`)).rows[0].n;
      if (waiting >= 2) break;
      await new Promise(resolve => setTimeout(resolve, 50));
      if (i === 99) assert.fail("the two plan writes never reached the locked row");
    }
    await holder.query("COMMIT");
  } catch (error) {
    // A failed poll must not return a client with an open transaction to the pool: the next test's
    // TRUNCATE would run inside this snapshot and its inserts would be invisible.
    await holder.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    holder.release();
  }

  const results = await Promise.all(pending);
  const statuses = results.map(r => r.status).sort();
  assert.deepEqual(statuses, [200, 409], JSON.stringify(results.map(r => [r.status, r.body])));
  assert.equal(results.find(r => r.status === 409)!.body.error, "PLAN_CHANGED",
    "the losing writer is told to re-read, not silently overwritten");

  // The losing operator re-sends only its own field, which is what the UI does on 409.
  const lost = results[0].status === 409 ? 0 : 1;
  const retry = await plan(token, lost === 0 ? { packageId: ids.pkgA } : { contractServices: ["hotel", "transfer"] });
  assert.equal(retry.status, 200, JSON.stringify(retry.body));

  const fetched = await call("GET", `/api/admin/agencies/${ids.dmcA}`, undefined, token);
  assert.equal(fetched.status, 200);
  assert.equal(fetched.body.package_id, ids.pkgA, "the package edit is not lost");
  assert.deepEqual(fetched.body.contract_services, ["hotel", "transfer"], "the service edit is not lost");

  const audits = (await pool.query(
    `SELECT before, after FROM audit_logs WHERE action='agency.plan_updated' AND entity_id=$1 ORDER BY id`, [ids.dmcA])).rows;
  assert.equal(audits.length, 2, "one audit row per committed write, none for the aborted one");
  assert.deepEqual(audits[1].before, audits[0].after, "the second audit's before is the first write, not a stale read");
  assert.equal(audits[1].after.packageId, ids.pkgA);
  assert.deepEqual(audits[1].after.contractServices, ["hotel", "transfer"]);
});

test("AP-7: contract services are the four commercial services only (S1.5 step 2)", { skip }, async () => {
  const token = await login("plan-operator@test.local");
  for (const module of ["finance", "reservations", "reports", "agent", "crm"]) {
    const rejected = await plan(token, { contractServices: [module] });
    assert.equal(rejected.status, 400, `${module} is not a contract service`);
    assert.equal(rejected.body.error, "INVALID_MODULES");
  }
  const all = await plan(token, { contractServices: ["hotel", "transfer", "flight", "tour"] });
  assert.equal(all.status, 200, "Hotel / Transfer / Flight / Tour is the full scope");
  const fetched = await call("GET", `/api/admin/agencies/${ids.dmcA}`, undefined, token);
  assert.deepEqual(fetched.body.contract_services.sort(), ["flight", "hotel", "tour", "transfer"]);
});

test("AP-5: the change is audited with before and after", { skip }, async () => {
  const token = await login("plan-operator@test.local");
  assert.equal((await plan(token, { packageId: ids.pkgA, contractServices: ["hotel", "transfer"] })).status, 200);
  const rows = (await pool.query(
    `SELECT actor_id, agency_id, target_agency_id, before, after FROM audit_logs
      WHERE action='agency.plan_updated' AND entity_type='agency' AND entity_id=$1`, [ids.dmcA])).rows;
  assert.equal(rows.length, 1, "exactly one audit row");
  const row = rows[0];
  assert.equal(row.agency_id, ids.dmcA);
  assert.equal(row.target_agency_id, ids.dmcA);
  assert.equal(row.before.packageId, ids.pkgB);
  assert.deepEqual(row.before.contractServices, []);
  assert.equal(row.after.packageId, ids.pkgA);
  assert.deepEqual(row.after.contractServices, ["hotel", "transfer"]);

  assert.equal((await plan(token, { contractServices: ["hotel"] })).status, 200);
  const second = (await pool.query(
    `SELECT before, after FROM audit_logs WHERE action='agency.plan_updated' AND entity_id=$1
      ORDER BY id DESC LIMIT 1`, [ids.dmcA])).rows[0];
  assert.deepEqual(second.before.contractServices, ["hotel", "transfer"]);
  assert.deepEqual(second.after.contractServices, ["hotel"]);
  assert.equal(second.after.packageId, ids.pkgA, "an omitted package keeps its value");
});
