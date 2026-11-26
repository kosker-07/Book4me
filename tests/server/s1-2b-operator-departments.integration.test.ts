// S1.2b (test IDs S1-014, S1-016, S1-017, S1-018): operator department membership, department
// permission templates and per-user overrides. Effective permission is
//   (department template ∪ per-user grants) − per-user revocations
// and a revocation always wins. Owner / system_admin keeps full access. Every change is audited.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "s1-2b-operator-departments-secret-32";
process.env.MAIL_SECRET_KEY ||= randomBytes(32).toString("base64");
process.env.CRM_REMINDER_WORKER = "off";
process.env.REMINDER_WORKER = "off";
process.env.MAIL_WORKER = "off";

let pool: any, server: Server, base = "";
const PW = "operator-department-password-1";
const ids = { finance: randomUUID(), reservations: randomUUID(), owner: randomUUID(), admin: randomUUID() };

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

const member = (userId: string, department: string) =>
  pool.query("INSERT INTO operator_department_members(user_id, department) VALUES($1,$2)", [userId, department]);
const override = (userId: string, department: string, module: string, action: string, allowed: boolean) =>
  pool.query("INSERT INTO operator_permission_overrides(user_id, department, module, action, allowed) VALUES($1,$2,$3,$4,$5)",
    [userId, department, module, action, allowed]);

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
  await pool.query(`TRUNCATE operator_department_members, operator_permission_overrides, audit_logs,
    idempotency_keys, login_attempts, users CASCADE`);
  await pool.query("UPDATE operator_departments SET allowed = true");
  const hash = hashPassword(PW);
  await pool.query(
    `INSERT INTO users(id,email,password_hash,role,agency_id) VALUES
       ($1,'dept-finance@test.local',$4,'back_office',NULL),
       ($2,'dept-reservations@test.local',$4,'back_office',NULL),
       ($3,'dept-owner@test.local',$4,'system_admin',NULL),
       ($5,'dept-admin@test.local',$4,'system_admin',NULL)`,
    [ids.finance, ids.reservations, ids.owner, hash, ids.admin]);
});

test("S1-014: a Finance-only operator gets Finance, is refused Reservations/Commercial, and /api/me lists one department", { skip }, async () => {
  await member(ids.finance, "finance");
  const token = await login("dept-finance@test.local");

  const me = await call("GET", "/api/me", undefined, token);
  assert.equal(me.status, 200, JSON.stringify(me.body));
  assert.deepEqual(me.body.departments, ["finance"], "only the assigned department is exposed to the UI");
  assert.deepEqual(me.body.modules, ["finance"]);

  assert.equal((await call("GET", "/api/finance/balances", undefined, token)).status, 200, "Finance API is open");
  const reservations = await call("GET", "/api/backoffice/bookings", undefined, token);
  assert.equal(reservations.status, 403, JSON.stringify(reservations.body));
  assert.equal(reservations.body.error, "DEPARTMENT_FORBIDDEN");
  const commercial = await call("GET", "/api/admin/agencies", undefined, token);
  assert.equal(commercial.status, 403, JSON.stringify(commercial.body));
  assert.equal(commercial.body.error, "DEPARTMENT_FORBIDDEN");

  const owner = await login("dept-owner@test.local");
  const ownerMe = await call("GET", "/api/me", undefined, owner);
  assert.ok(ownerMe.body.departments.includes("finance") && ownerMe.body.departments.includes("commercial"),
    "owner sees every department");
  assert.equal((await call("GET", "/api/backoffice/bookings", undefined, owner)).status, 200, "owner keeps full access");
  assert.equal((await call("GET", "/api/admin/agencies", undefined, owner)).status, 200, "owner keeps full access");
});

test("S1-016: template + per-user override resolve together and a revocation always wins", { skip }, async () => {
  const { loadOperatorAccess, canOperator } = await import("../../server/operator-departments");
  await member(ids.finance, "finance");
  await override(ids.finance, "finance", "finance", "view", false);
  const access = await loadOperatorAccess(ids.finance);
  assert.equal(canOperator(access, "finance", "finance", "view"), false, "a revocation wins over the template");
  assert.equal(canOperator(access, "finance", "finance", "export"), true, "other actions in the template stay");

  await pool.query("DELETE FROM operator_permission_overrides WHERE user_id=$1", [ids.finance]);
  await override(ids.finance, "finance", "finance", "export", true);
  const extended = await loadOperatorAccess(ids.finance);
  assert.equal(canOperator(extended, "finance", "finance", "export"), true, "an explicit grant extends the template");
  assert.equal(canOperator(extended, "reservations", "reservations", "view"), false, "a grant cannot leave the assigned department");

  const token = await login("dept-finance@test.local");
  await override(ids.finance, "finance", "finance", "view", false);
  const denied = await call("GET", "/api/finance/balances", undefined, token);
  assert.equal(denied.status, 403, JSON.stringify(denied.body));
  assert.equal(denied.body.error, "DEPARTMENT_FORBIDDEN", "the API reads the override on every request");
});

test("S1-017: membership, template and override changes are audited with before/after", { skip }, async () => {
  const token = await login("dept-admin@test.local");

  const setMembers = await call("PUT", `/api/admin/operator/users/${ids.finance}/departments`,
    { departments: ["finance", "reservations"] }, token);
  assert.equal(setMembers.status, 200, JSON.stringify(setMembers.body));
  assert.deepEqual(setMembers.body.departments, ["finance", "reservations"]);

  const setOverride = await call("PUT", `/api/admin/operator/users/${ids.finance}/overrides`,
    { overrides: [{ department: "finance", module: "finance", action: "export", allowed: false }] }, token);
  assert.equal(setOverride.status, 200, JSON.stringify(setOverride.body));

  const setTemplate = await call("PUT", "/api/admin/operator/departments/finance",
    { permissions: [{ module: "finance", action: "export", allowed: false }] }, token);
  assert.equal(setTemplate.status, 200, JSON.stringify(setTemplate.body));

  const rows = (await pool.query(
    "SELECT action, before, after FROM audit_logs WHERE entity_type='operator_permission' ORDER BY created_at, id")).rows;
  const actions = rows.map((r: any) => r.action);
  for (const expected of ["operator.departments_updated", "operator.overrides_updated", "operator.template_updated"])
    assert.ok(actions.includes(expected), `missing audit action ${expected}: ${actions.join(",")}`);
  for (const row of rows) {
    assert.ok(row.before !== null || row.after !== null, "each change carries the before/after payload");
  }
});

test("S1-018: an unauthorised department is refused and an authorised one keeps the S1.1 404 equivalence", { skip }, async () => {
  await member(ids.finance, "finance");
  await member(ids.reservations, "reservations");
  const finance = await login("dept-finance@test.local");
  const reservations = await login("dept-reservations@test.local");

  const foreign = await call("GET", `/api/backoffice/bookings/${randomUUID()}`, undefined, reservations);
  assert.equal(foreign.status, 404, "a foreign/missing record answers like a missing one");

  const unauthorised = await call("GET", "/api/finance/ledger", undefined, reservations);
  assert.equal(unauthorised.status, 403, JSON.stringify(unauthorised.body));
  assert.equal(unauthorised.body.error, "DEPARTMENT_FORBIDDEN");

  const notAdmin = await call("GET", "/api/admin/operator/departments", undefined, finance);
  assert.equal(notAdmin.status, 403, "only a system_admin may read the templates");
});
