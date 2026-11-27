// S1-190 (S1.2 / S1.3): a module that is off for the caller's tenant must be closed in the menu AND on
// its API. The menu side is covered by f1-permissions / f2-package-matrix; this file pins the API side on
// the one built HTTP surface that has a module matrix today: the CRM reminder rules (server/crm-routes.ts).
// Whichever input closes CRM (contract, package, role template, operator per-agency toggle) every verb
// must answer 403 CRM_NOT_ENABLED. Tenant isolation comes first: DMC A's rule is never visible to DMC B.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "s1-190-module-gating-secret-at-least-32";
process.env.MAIL_SECRET_KEY ||= randomBytes(32).toString("base64");
process.env.MAIL_WORKER = "off";
process.env.CRM_REMINDER_WORKER = "off";

let pool: any, server: Server, base: string;
let hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;

interface User { id: string; token: string }

async function request(method: string, path: string, token: string, body?: unknown) {
  const res = await fetch(base + path, {
    method,
    headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await res.text();
  return { status: res.status, body: (res.headers.get("content-type") ?? "").includes("json") ? JSON.parse(raw) : raw };
}

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword, issueSession } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip && server) { server.close(); await pool.end(); } });

beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE crm_reminders, crm_reminder_rules, audit_logs,
    agency_module_toggles, package_modules, agencies, users, packages CASCADE`);
});

interface World { pkgA: string; pkgB: string; dmcA: string; dmcB: string; subA: string; aAdmin: User; bAdmin: User; aAgent: User; admin: User }

/** Two DMCs in their own packages, both CRM-open, plus a sub-agency of DMC A and a platform operator. */
async function world(): Promise<World> {
  const id = () => randomUUID();
  const pkgA = id(), pkgB = id(), dmcA = id(), dmcB = id(), subA = id();
  await pool.query("INSERT INTO packages(id,name) VALUES($1,'S1-190 A'),($2,'S1-190 B')", [pkgA, pkgB]);
  await pool.query(
    "INSERT INTO agencies(id,name,type,package_id,contract_services) VALUES($1,'S1-190 DMC A','master',$2,$3),($4,'S1-190 DMC B','master',$5,$3)",
    [dmcA, pkgA, ["hotel", "crm"], dmcB, pkgB]);
  await pool.query(
    "INSERT INTO agencies(id,name,type,parent_agency_id,package_id,contract_services) VALUES($1,'S1-190 Sub A','sub',$2,$3,$4)",
    [subA, dmcA, pkgA, ["hotel", "crm"]]);
  await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'crm',true),($2,'crm',true)", [pkgA, pkgB]);
  await pool.query("INSERT INTO agency_module_toggles(agency_id,module,enabled) VALUES($1,'crm',true),($2,'crm',true)", [dmcA, dmcB]);
  await pool.query("INSERT INTO department_permissions(role,module) VALUES('master_agency','crm') ON CONFLICT DO NOTHING");
  const mkUser = async (role: string, agencyId: string | null, email: string): Promise<User> => {
    const uid = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,$4,$5)",
      [uid, email, hashPassword("integration-password-1"), role, agencyId]);
    return { id: uid, token: issueSession({ sub: uid, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!) };
  };
  return {
    pkgA, pkgB, dmcA, dmcB, subA,
    aAdmin: await mkUser("master_agency", dmcA, "s1-190-a@tests.local"),
    bAdmin: await mkUser("master_agency", dmcB, "s1-190-b@tests.local"),
    aAgent: await mkUser("sub_agency", subA, "s1-190-sub-a@tests.local"),
    admin: await mkUser("system_admin", null, "s1-190-operator@tests.local")
  };
}

const createRule = (token: string) => request("POST", "/api/crm/reminder-rules", token, { trigger: "payment_due", daysBefore: 7 });
const ruleCount = async () => (await pool.query("SELECT count(*)::int AS n FROM crm_reminder_rules")).rows[0].n;

test("S1-190 tenant isolation: DMC A's reminder rule is invisible and immutable to DMC B", { skip }, async () => {
  const w = await world();
  const created = await createRule(w.aAdmin.token);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const aList = await request("GET", "/api/crm/reminder-rules", w.aAdmin.token);
  assert.deepEqual(aList.body.items.map((r: any) => r.id), [created.body.id]);
  const bList = await request("GET", "/api/crm/reminder-rules", w.bAdmin.token);
  assert.deepEqual(bList.body.items, [], "DMC B must never see DMC A's rule");
  assert.equal((await request("PUT", `/api/crm/reminder-rules/${created.body.id}`, w.bAdmin.token, { daysBefore: 2 })).status, 404);
  assert.equal((await request("DELETE", `/api/crm/reminder-rules/${created.body.id}`, w.bAdmin.token)).status, 404);
  assert.equal((await request("GET", "/api/crm/reminder-rules", w.aAdmin.token)).body.items.length, 1, "DMC B changed nothing");
});

test("S1-190 API: closing the operator toggle closes the CRM reminder API for that DMC", { skip }, async () => {
  const w = await world();
  const created = await createRule(w.aAdmin.token);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  await pool.query("UPDATE agency_module_toggles SET enabled=false WHERE agency_id=$1 AND module='crm'", [w.dmcA]);
  const before = await ruleCount();
  const list = await request("GET", "/api/crm/reminder-rules", w.aAdmin.token);
  assert.equal(list.status, 403, JSON.stringify(list.body));
  assert.equal(list.body.error, "CRM_NOT_ENABLED");
  assert.equal((await createRule(w.aAdmin.token)).status, 403);
  assert.equal((await request("PUT", `/api/crm/reminder-rules/${created.body.id}`, w.aAdmin.token, { daysBefore: 2 })).status, 403);
  assert.equal((await request("DELETE", `/api/crm/reminder-rules/${created.body.id}`, w.aAdmin.token)).status, 403);
  assert.equal(await ruleCount(), before, "a closed module writes nothing");
});

test("S1-190 API: a package with CRM switched off closes the CRM reminder API for every agency in it", { skip }, async () => {
  const w = await world();
  await pool.query("UPDATE package_modules SET enabled=false WHERE package_id=$1 AND module='crm'", [w.pkgA]);
  const list = await request("GET", "/api/crm/reminder-rules", w.aAdmin.token);
  assert.equal(list.status, 403, JSON.stringify(list.body));
  assert.equal(list.body.error, "CRM_NOT_ENABLED");
  assert.equal((await createRule(w.aAdmin.token)).status, 403);
  assert.equal((await request("GET", "/api/crm/reminder-rules", w.bAdmin.token)).status, 200, "DMC B's own package is untouched");
});

test("S1-190 API: a contract without the CRM service closes the CRM reminder API for that DMC", { skip }, async () => {
  const w = await world();
  await pool.query("UPDATE agencies SET contract_services=ARRAY['hotel'] WHERE id=$1", [w.dmcA]);
  const list = await request("GET", "/api/crm/reminder-rules", w.aAdmin.token);
  assert.equal(list.status, 403, JSON.stringify(list.body));
  assert.equal(list.body.error, "CRM_NOT_ENABLED");
  assert.equal((await createRule(w.aAdmin.token)).status, 403);
});

test("S1-190 API: the module matrix never widens a platform operator's CRM access away", { skip }, async () => {
  const w = await world();
  await pool.query("UPDATE agency_module_toggles SET enabled=false WHERE module='crm'");
  await pool.query("UPDATE package_modules SET enabled=false WHERE module='crm'");
  assert.equal((await request("GET", "/api/crm/reminder-rules", w.admin.token)).status, 200);
  assert.equal((await createRule(w.admin.token)).status, 201, "operator rules are platform rules");
});

test("S1-190 GAP 3: a sub-agency user has no module feed today (current behaviour, decision pending)", { skip }, async () => {
  const w = await world();
  assert.equal((await request("GET", "/api/dmc/permissions", w.aAdmin.token)).status, 200, "the DMC feed exists");
  assert.equal((await request("GET", "/api/dmc/permissions", w.aAgent.token)).status, 403,
    "GET /api/dmc/permissions is master_agency only, so a sub-agency menu cannot be gated from the server");
});
