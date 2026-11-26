// S1-011 / S1-013 (S1.2 lines 40-43): the effective permission is the contract scope ∩ the package
// module ∩ the role template ∩ the per-user permission ∩ the operator per-agency toggle, resolved per
// request. S1-013 adds the isolation clause: opening Flight for one DMC must not open it for another.
// A module that any input closes must be closed by the API too, not only by the menu - so the reminder
// rules (the CRM route pair that still gated on role+tenant alone) are the proof point: closing the
// module closes the read and the write and writes nothing, and one DMC's toggle leaves the other's open.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "s1-011-013-module-gate-secret-at-least-32";
process.env.MAIL_SECRET_KEY ||= randomBytes(32).toString("base64");
process.env.CRM_REMINDER_WORKER = "off";
process.env.REMINDER_WORKER = "off";
process.env.MAIL_WORKER = "off";

let pool: any, server: Server, base = "";
const PW = "module-gate-password-1";
const ids = { dmcA: randomUUID(), dmcB: randomUUID(), pkgA: randomUUID(), pkgB: randomUUID() };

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

const ruleCount = async () =>
  (await pool.query("SELECT count(*)::int AS n FROM crm_reminder_rules")).rows[0].n as number;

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
  for (const [id, name] of [[ids.dmcA, "Gate DMC A"], [ids.dmcB, "Gate DMC B"]] as const)
    await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,$2,'master',NULL)", [id, name]);
  for (const [id, name] of [[ids.pkgA, "Gate package A"], [ids.pkgB, "Gate package B"]] as const)
    await pool.query("INSERT INTO packages(id,name) VALUES($1,$2)", [id, name]);
  for (const [dmc, pkg] of [[ids.dmcA, ids.pkgA], [ids.dmcB, ids.pkgB]] as const) {
    await pool.query("UPDATE agencies SET package_id=$1, contract_services='{hotel,crm}' WHERE id=$2", [pkg, dmc]);
    await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'crm',true)", [pkg]);
    await pool.query("INSERT INTO agency_module_toggles(agency_id,module,enabled) VALUES($1,'crm',true)", [dmc]);
  }
  await pool.query("INSERT INTO department_permissions(role,module) VALUES('master_agency','crm') ON CONFLICT DO NOTHING");
  await pool.query(
    `INSERT INTO users(id,email,password_hash,role,agency_id) VALUES
       ($1,'gate-admin-a@test.local',$4,'master_agency',$5),
       ($2,'gate-admin-b@test.local',$4,'master_agency',$6),
       ($3,'gate-operator@test.local',$4,'system_admin',NULL)`,
    [randomUUID(), randomUUID(), randomUUID(), hashPassword(PW), ids.dmcA, ids.dmcB]);
});

const newRule = (token: string) =>
  call("POST", "/api/crm/reminder-rules", { trigger: "payment_due", daysBefore: 3 }, token);

test("S1-011c: a closed CRM module closes the reminder rules for that DMC, read and write", { skip }, async () => {
  const token = await login("gate-admin-a@test.local");
  assert.equal((await call("GET", "/api/crm/reminder-rules", undefined, token)).status, 200, "open by default");
  await pool.query("UPDATE agency_module_toggles SET enabled=false WHERE agency_id=$1 AND module='crm'", [ids.dmcA]);
  const read = await call("GET", "/api/crm/reminder-rules", undefined, token);
  assert.equal(read.status, 403, JSON.stringify(read.body));
  assert.equal(read.body.error, "CRM_NOT_ENABLED");
  const write = await newRule(token);
  assert.equal(write.status, 403, JSON.stringify(write.body));
  assert.equal(write.body.error, "CRM_NOT_ENABLED");
  assert.equal(await ruleCount(), 0, "a closed module writes no rule and no audit row");
  await pool.query("UPDATE agency_module_toggles SET enabled=true WHERE agency_id=$1 AND module='crm'", [ids.dmcA]);
  assert.equal((await call("GET", "/api/crm/reminder-rules", undefined, token)).status, 200,
    "reopening the toggle reopens the route on the same session (S1-053: nothing is cached)");
  assert.equal((await newRule(token)).status, 201, "and the write works again");
});

test("S1-013c: a module the package switched off is closed for its agencies, including open sessions", { skip }, async () => {
  const token = await login("gate-admin-a@test.local");
  const other = await login("gate-admin-b@test.local");
  await pool.query("UPDATE package_modules SET enabled=false WHERE package_id=$1 AND module='crm'", [ids.pkgA]);
  const read = await call("GET", "/api/crm/reminder-rules", undefined, token);
  assert.equal(read.status, 403, JSON.stringify(read.body));
  assert.equal(read.body.error, "CRM_NOT_ENABLED");
  assert.equal((await newRule(token)).status, 403, "the package closes the write too");
  assert.equal((await call("GET", "/api/crm/reminder-rules", undefined, other)).status, 200,
    "another package keeps its module");
  await pool.query("UPDATE package_modules SET enabled=true WHERE package_id=$1 AND module='crm'", [ids.pkgA]);
  assert.equal((await call("GET", "/api/crm/reminder-rules", undefined, token)).status, 200);
});

test("S1-013c: the operator toggle is per agency - closing CRM for DMC A leaves DMC B open", { skip }, async () => {
  const a = await login("gate-admin-a@test.local");
  const b = await login("gate-admin-b@test.local");
  await pool.query("UPDATE agency_module_toggles SET enabled=false WHERE agency_id=$1 AND module='crm'", [ids.dmcA]);
  assert.equal((await call("GET", "/api/crm/reminder-rules", undefined, a)).status, 403);
  assert.equal((await call("GET", "/api/crm/reminder-rules", undefined, b)).status, 200, "S1-013: DMC B is unaffected");
  assert.equal((await newRule(b)).status, 201, "DMC B still writes its own rule");
  assert.equal(await ruleCount(), 1);
});

test("S1-011c: a contract without CRM closes the module even when package and toggle are open", { skip }, async () => {
  const a = await login("gate-admin-a@test.local");
  await pool.query("UPDATE agencies SET contract_services='{hotel}' WHERE id=$1", [ids.dmcA]);
  const read = await call("GET", "/api/crm/reminder-rules", undefined, a);
  assert.equal(read.status, 403, JSON.stringify(read.body));
  assert.equal(read.body.error, "CRM_NOT_ENABLED");
  assert.equal((await newRule(a)).status, 403);
  assert.equal(await ruleCount(), 0);
});

test("S1-011c: the operator is not inside a DMC contract and keeps the platform rules", { skip }, async () => {
  const operator = await login("gate-operator@test.local");
  assert.equal((await call("GET", "/api/crm/reminder-rules", undefined, operator)).status, 200);
  assert.equal((await newRule(operator)).status, 201, "the platform rule is written");
  const a = await login("gate-admin-a@test.local");
  assert.equal((await call("GET", "/api/crm/reminder-rules", undefined, a)).body.items.length, 0,
    "a DMC never sees the platform rule");
});
