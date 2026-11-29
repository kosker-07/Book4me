// S1-024 (S1.2 line 64): Flight is visible and working only when the operator enabled it for the agency
// AND the contract, the package and the role scope all allow it. The resolver reads every input on each
// request, so no session carries a stale answer (S1-053).
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "s1-024-flight-gate-tests-secret-at-least-32";

let pool: any, server: Server, base: string;
let adminToken: string, dmcToken: string, subToken: string;
let packageId: string, dmcAgencyId: string, subAgencyId: string, otherAgencyId: string;

async function request(method: string, path: string, token: string, body?: unknown) {
  const res = await fetch(base + path, {
    method, headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  return { status: res.status, body: (await res.json()) as any };
}

/** Flight is open end to end: contract, package, role template and operator toggle all allow it. */
async function openEverything(agencyId: string) {
  await pool.query("UPDATE agencies SET contract_services = $2 WHERE id = $1", [agencyId, ["hotel", "flight"]]);
  await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'hotel',true),($1,'flight',true) ON CONFLICT (package_id,module) DO UPDATE SET enabled = true", [packageId]);
  await pool.query("INSERT INTO department_permissions(role,module) VALUES('master_agency','hotel'),('master_agency','flight') ON CONFLICT DO NOTHING");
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
  const { hashPassword, issueSession } = await import("../../server/security");
  await pool.query("TRUNCATE agencies, users, packages CASCADE");
  await pool.query("DELETE FROM department_permissions WHERE role IN ('master_agency','sub_agency')");

  const admin = randomUUID();
  await pool.query("INSERT INTO users(id,email,password_hash,role) VALUES($1,$2,$3,'system_admin')",
    [admin, "platform@tests.local", hashPassword("password-123")]);
  adminToken = issueSession({ sub: admin, role: "system_admin", agencyId: null, ver: 0 }, process.env.SESSION_SECRET!);

  packageId = randomUUID();
  await pool.query("INSERT INTO packages(id,name) VALUES($1,'Flight Gate')", [packageId]);
  dmcAgencyId = randomUUID();
  subAgencyId = randomUUID();
  otherAgencyId = randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type,package_id,contract_services) VALUES($1,'DMC Flight','master',$2,$3)",
    [dmcAgencyId, packageId, ["hotel"]]);
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id,package_id,contract_services) VALUES($1,'Sub Flight','sub',$2,$3,$4)",
    [subAgencyId, dmcAgencyId, packageId, ["hotel"]]);
  await pool.query("INSERT INTO agencies(id,name,type,package_id,contract_services) VALUES($1,'Other DMC','master',$2,$3)",
    [otherAgencyId, packageId, ["hotel"]]);

  const dmcUser = randomUUID();
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'master_agency',$4)",
    [dmcUser, "dmc-flight@tests.local", hashPassword("password-123"), dmcAgencyId]);
  dmcToken = issueSession({ sub: dmcUser, role: "master_agency", agencyId: dmcAgencyId, ver: 0 }, process.env.SESSION_SECRET!);

  const subUser = randomUUID();
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'sub_agency',$4)",
    [subUser, "sub-flight@tests.local", hashPassword("password-123"), subAgencyId]);
  subToken = issueSession({ sub: subUser, role: "sub_agency", agencyId: subAgencyId, ver: 0 }, process.env.SESSION_SECRET!);
});

test("S1-024a operator switch off closes Flight even when everything else allows it", { skip }, async () => {
  await openEverything(dmcAgencyId);
  let res = await request("GET", "/api/dmc/permissions", dmcToken);
  assert.equal(res.status, 200);
  assert.equal(res.body.modules.flight, false, "no operator toggle row means Flight stays closed");
  assert.equal(res.body.effective.includes("flight"), false, "so the Flight menu entry is not shown");

  const on = await request("PUT", "/api/admin/agencies/" + dmcAgencyId + "/modules", adminToken, { flight: true });
  assert.equal(on.status, 200);
  res = await request("GET", "/api/dmc/permissions", dmcToken);
  assert.equal(res.body.modules.flight, true);

  const off = await request("PUT", "/api/admin/agencies/" + dmcAgencyId + "/modules", adminToken, { flight: false });
  assert.equal(off.status, 200);
  res = await request("GET", "/api/dmc/permissions", dmcToken);
  assert.equal(res.body.modules.flight, false, "switching it off closes an already-open session");
});

test("S1-024a sub-agency accounts never get the Flight menu, even when the parent DMC has it", { skip }, async () => {
  await openEverything(dmcAgencyId);
  await pool.query("UPDATE agencies SET contract_services = $2 WHERE id = $1", [subAgencyId, ["hotel", "flight"]]);
  await request("PUT", "/api/admin/agencies/" + dmcAgencyId + "/modules", adminToken, { flight: true });

  const res = await request("GET", "/api/dmc/permissions", subToken);
  assert.equal(res.status, 403, "a sub-agency account is outside the Flight role scope");
  assert.equal(res.body.modules, undefined, "so no module map, and no Flight menu, reaches it");
});

test("S1-024b switch on but contract, package or role out of scope keeps Flight closed", { skip }, async () => {
  await openEverything(dmcAgencyId);
  await request("PUT", "/api/admin/agencies/" + dmcAgencyId + "/modules", adminToken, { flight: true });

  await pool.query("UPDATE agencies SET contract_services = $2 WHERE id = $1", [dmcAgencyId, ["hotel"]]);
  let res = await request("GET", "/api/dmc/permissions", dmcToken);
  assert.equal(res.body.modules.flight, false, "Flight is not in the signed contract");

  await pool.query("UPDATE agencies SET contract_services = $2 WHERE id = $1", [dmcAgencyId, ["hotel", "flight"]]);
  await pool.query("UPDATE package_modules SET enabled = false WHERE package_id = $1 AND module = 'flight'", [packageId]);
  res = await request("GET", "/api/dmc/permissions", dmcToken);
  assert.equal(res.body.modules.flight, false, "the package does not include Flight");

  await pool.query("UPDATE package_modules SET enabled = true WHERE package_id = $1 AND module = 'flight'", [packageId]);
  await pool.query("DELETE FROM department_permissions WHERE role = 'master_agency' AND module = 'flight'");
  res = await request("GET", "/api/dmc/permissions", dmcToken);
  assert.equal(res.body.modules.flight, false, "the role template does not allow Flight");
});

test("S1-024c Flight opens only when all four conditions are met", { skip }, async () => {
  await openEverything(dmcAgencyId);
  await request("PUT", "/api/admin/agencies/" + dmcAgencyId + "/modules", adminToken, { flight: true });

  const res = await request("GET", "/api/dmc/permissions", dmcToken);
  assert.equal(res.status, 200);
  assert.equal(res.body.modules.flight, true, "contract and package and role and operator toggle all allow it");
  assert.equal(res.body.effective.includes("flight"), true, "the Flight menu entry is shown");
  assert.equal(res.body.modules.hotel, true, "the other modules keep their own answer");
});

test("S1-024d the operator switch is per agency: another tenant never borrows it", { skip }, async () => {
  await openEverything(dmcAgencyId);
  await openEverything(otherAgencyId);
  const on = await request("PUT", "/api/admin/agencies/" + otherAgencyId + "/modules", adminToken, { flight: true });
  assert.equal(on.status, 200);

  const res = await request("GET", "/api/dmc/permissions", dmcToken);
  assert.equal(res.body.modules.flight, false, "the other DMC's switch does not open this DMC");

  const own = await request("PUT", "/api/admin/agencies/" + dmcAgencyId + "/modules", adminToken, { flight: true });
  assert.equal(own.status, 200);
  const after = await request("GET", "/api/dmc/permissions", dmcToken);
  assert.equal(after.body.modules.flight, true, "its own switch does");
});
