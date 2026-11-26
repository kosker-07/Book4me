// S1-190 / S1.21 / S1-011 / S1-013: CRM is reachable for a DMC manager on a real, freshly migrated
// database. The role template is seeded by migrations only - this file never inserts a template row of
// its own, so a missing `('master_agency','crm')` row is exactly the bug (#975) and comes back red.
//
// The template is rebuilt from the migration files in beforeEach because other test files delete and
// re-insert department_permissions rows for their own cases (s1-024-flight-gate does this). Rebuilding
// from the files keeps this test independent of file order while still proving what db:migrate leaves.
//
// CRM stays operator-toggle-gated (TOGGLE_GATED): the template row alone must not open it.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "s1-190-crm-template-secret-at-least-32";
process.env.MAIL_SECRET_KEY ||= randomBytes(32).toString("base64");
process.env.CRM_REMINDER_WORKER = "off";
process.env.REMINDER_WORKER = "off";
process.env.MAIL_WORKER = "off";

const migrationsDir = fileURLToPath(new URL("../../server/migrations/", import.meta.url));

let pool: any, server: Server, base = "";
const PW = "crm-template-password-1";
const ids = { dmc: randomUUID(), sub: randomUUID(), pkg: randomUUID() };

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

/** Applies the department_permissions seed of one migration file, as db:migrate would. */
async function seedTemplateFrom(file: string) {
  const sql = await readFile(migrationsDir + file, "utf8").catch(() => "");
  const insert = sql.match(/INSERT INTO department_permissions[\s\S]*?;/);
  if (insert) await pool.query(insert[0]);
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
  await pool.query(`TRUNCATE agencies, users, packages, package_modules, agency_module_toggles,
    crm_reminder_rules, crm_reminders, audit_logs, idempotency_keys, login_attempts CASCADE`);
  // Fresh migrated template: 073 seeds the role matrix, 155 must add CRM for a DMC manager.
  await pool.query("DELETE FROM department_permissions");
  await seedTemplateFrom("073_permission_engine.sql");
  await seedTemplateFrom("155_department_template_crm.sql");

  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,'S1-190 DMC','master',NULL)", [ids.dmc]);
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,'S1-190 sub','sub',$2)", [ids.sub, ids.dmc]);
  await pool.query("INSERT INTO packages(id,name) VALUES($1,'S1-190 package')", [ids.pkg]);
  await pool.query("UPDATE agencies SET package_id=$1, contract_services='{hotel,crm}' WHERE id=$2", [ids.pkg, ids.dmc]);
  await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'crm',true)", [ids.pkg]);
  await pool.query("INSERT INTO agency_module_toggles(agency_id,module,enabled) VALUES($1,'crm',true)", [ids.dmc]);
  await pool.query(
    `INSERT INTO users(id,email,password_hash,role,agency_id) VALUES
       ($1,'s1-190-dmc@test.local',$3,'master_agency',$4),
       ($2,'s1-190-sub@test.local',$3,'sub_agency',$5)`,
    [randomUUID(), randomUUID(), hashPassword(PW), ids.dmc, ids.sub]);
});

const templateHasCrm = async () =>
  (await pool.query("SELECT 1 FROM department_permissions WHERE role='master_agency' AND module='crm'")).rowCount > 0;

test("S1-190a: a migrated database gives the DMC role template CRM, so a DMC manager reads the CRM API", { skip }, async () => {
  assert.equal(await templateHasCrm(), true,
    "migration 155 must seed ('master_agency','crm'); without it every DMC user gets 403 CRM_NOT_ENABLED");
  const token = await login("s1-190-dmc@test.local");
  const read = await call("GET", "/api/crm/reminder-rules", undefined, token);
  assert.equal(read.status, 200, JSON.stringify(read.body));
});

test("S1-190b: the template row alone does not open CRM - the operator toggle must still be on", { skip }, async () => {
  const token = await login("s1-190-dmc@test.local");
  await pool.query("UPDATE agency_module_toggles SET enabled=false WHERE agency_id=$1 AND module='crm'", [ids.dmc]);
  const read = await call("GET", "/api/crm/reminder-rules", undefined, token);
  assert.equal(read.status, 403, JSON.stringify(read.body));
  assert.equal(read.body.error, "CRM_NOT_ENABLED", "S1-013: CRM stays toggle-gated (TOGGLE_GATED)");
  await pool.query("UPDATE agency_module_toggles SET enabled=true WHERE agency_id=$1 AND module='crm'", [ids.dmc]);
  assert.equal((await call("GET", "/api/crm/reminder-rules", undefined, token)).status, 200,
    "S1-053: the module is re-resolved per request, so reopening the toggle reopens the route");
});

test("S1-190c: a package without the CRM module still closes CRM for its agencies", { skip }, async () => {
  const token = await login("s1-190-dmc@test.local");
  await pool.query("UPDATE package_modules SET enabled=false WHERE package_id=$1 AND module='crm'", [ids.pkg]);
  const read = await call("GET", "/api/crm/reminder-rules", undefined, token);
  assert.equal(read.status, 403, JSON.stringify(read.body));
  assert.equal(read.body.error, "CRM_NOT_ENABLED");
});

test("S1-190d: a sub-agency user gets no CRM even with the template row and every toggle open", { skip }, async () => {
  const token = await login("s1-190-sub@test.local");
  const read = await call("GET", "/api/crm/reminder-rules", undefined, token);
  assert.equal(read.status, 403, JSON.stringify(read.body));
});
