// F2 (S1.6, S1-012, S1-013, S1-014, S1-053): package x module matrix and operator per-agency toggles.
// The matrix is set per package by the operator; a module switched off for the package closes access for
// every agency in it, including open sessions, because the resolver reads it on each request.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "f2-package-matrix-tests-secret-at-least-32";

let pool: any, server: Server, base: string;
let adminToken: string, dmcToken: string, packageId: string, dmcAgencyId: string, subAgencyId: string;

async function request(method: string, path: string, token: string, body?: unknown) {
  const res = await fetch(base + path, {
    method, headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  return { status: res.status, body: (await res.json()) as any };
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
  const admin = randomUUID();
  await pool.query("INSERT INTO users(id,email,password_hash,role) VALUES($1,$2,$3,'system_admin')",
    [admin, "platform@tests.local", hashPassword("password-123")]);
  adminToken = issueSession({ sub: admin, role: "system_admin", agencyId: null, ver: 0 }, process.env.SESSION_SECRET!);

  packageId = randomUUID();
  await pool.query("INSERT INTO packages(id,name) VALUES($1,'Matrix')", [packageId]);
  dmcAgencyId = randomUUID();
  subAgencyId = randomUUID();
  await pool.query(
    "INSERT INTO agencies(id,name,type,package_id,contract_services) VALUES($1,'DMC Matrix','master',$2,$3)",
    [dmcAgencyId, packageId, ["hotel", "transfer"]]);
  await pool.query(
    "INSERT INTO agencies(id,name,type,parent_agency_id,package_id,contract_services) VALUES($1,'Sub Matrix','sub',$2,$3,$4)",
    [subAgencyId, dmcAgencyId, packageId, ["hotel", "transfer"]]);
  const userId = randomUUID();
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'master_agency',$4)",
    [userId, "dmc-matrix@tests.local", hashPassword("password-123"), dmcAgencyId]);
  dmcToken = issueSession({ sub: userId, role: "master_agency", agencyId: dmcAgencyId, ver: 0 }, process.env.SESSION_SECRET!);
});

test("F2 package matrix: operator sets a module off and the nested agency loses it", { skip }, async () => {
  await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'hotel',true),($1,'transfer',true)", [packageId]);
  let own = await request("GET", "/api/dmc/permissions", dmcToken);
  assert.equal(own.status, 200);
  assert.equal(own.body.modules.hotel, true, "hotel is in the contract, the package and the role template");

  const put = await request("PUT", "/api/admin/packages/" + packageId + "/modules", adminToken, { hotel: false });
  assert.equal(put.status, 200);

  own = await request("GET", "/api/dmc/permissions", dmcToken);
  assert.equal(own.body.modules.hotel, false, "the package switch closes the module for an already-open session");
  assert.equal(own.body.effective.includes("hotel"), false);
});

test("F2 package matrix: the matrix is operator-only and validates module names", { skip }, async () => {
  const asDmc = await request("PUT", "/api/admin/packages/" + packageId + "/modules", dmcToken, { hotel: false });
  assert.equal(asDmc.status, 403);

  const badModule = await request("PUT", "/api/admin/packages/" + packageId + "/modules", adminToken, { nonsense: false });
  assert.equal(badModule.status, 400);
  assert.deepEqual(badModule.body, { error: "INVALID_MODULES" });

  const badValue = await request("PUT", "/api/admin/packages/" + packageId + "/modules", adminToken, { hotel: "yes" });
  assert.equal(badValue.status, 400);

  const unknown = await request("PUT", "/api/admin/packages/" + randomUUID() + "/modules", adminToken, { hotel: false });
  assert.equal(unknown.status, 404);
});

test("F2 per-agency toggle: Flight stays off by default and opens only when the operator enables it", { skip }, async () => {
  await pool.query(
    "INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'hotel',true),($1,'flight',true)", [packageId]);
  await pool.query("UPDATE agencies SET contract_services = $2 WHERE id = $1", [dmcAgencyId, ["hotel", "flight"]]);

  let res = await request("GET", "/api/dmc/permissions", dmcToken);
  assert.equal(res.body.modules.flight, false, "S1-013: Flight defaults to off without a toggle row");

  const on = await request("PUT", "/api/admin/agencies/" + dmcAgencyId + "/modules", adminToken, { flight: true });
  assert.equal(on.status, 200);
  res = await request("GET", "/api/dmc/permissions", dmcToken);
  assert.equal(res.body.modules.flight, true);

  const off = await request("PUT", "/api/admin/agencies/" + dmcAgencyId + "/modules", adminToken, { flight: false });
  assert.equal(off.status, 200);
  res = await request("GET", "/api/dmc/permissions", dmcToken);
  assert.equal(res.body.modules.flight, false, "switching it off closes an open session");
});

test("F2 per-agency toggle: a master agency cannot toggle any agency's modules, including its own and its subs", { skip }, async () => {
  const foreign = randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type) VALUES($1,'Other DMC','master')", [foreign]);
  for (const target of [foreign, dmcAgencyId, subAgencyId]) {
    const res = await request("PUT", "/api/admin/agencies/" + target + "/modules", dmcToken, { flight: true });
    assert.equal(res.status, 403, "S1.3/S1.6: only the operator opens a module, target " + target);
    assert.deepEqual(res.body, { error: "FORBIDDEN" });
  }
});
