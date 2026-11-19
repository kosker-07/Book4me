// S1-053: the effective module map is resolved on every request, so turning a package module off closes
// an already-open session. DB-backed because the guarantee lives in the query, not in the pure predicate.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "f1-session-revocation-secret-at-least-32";
let pool: any, server: Server, base: string;
before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });

test("F1 S1-053 an open session loses a module as soon as the package module is switched off", { skip }, async () => {
  const { hashPassword, issueSession } = await import("../../server/security");
  const pkg = randomUUID(), agency = randomUUID(), user = randomUUID();
  await pool.query("INSERT INTO packages(id,name) VALUES($1,$2)", [pkg, "S1-053 " + pkg]);
  await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'hotel',true)", [pkg]);
  await pool.query("INSERT INTO agencies(id,name,type,contract_services,package_id) VALUES($1,'S1-053 DMC','master','{hotel}', $2)", [agency, pkg]);
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'master_agency',$4)", [user, user + "@f1.local", hashPassword("password-123"), agency]);
  const token = issueSession({ sub: user, role: "master_agency", agencyId: agency, ver: 0 }, process.env.SESSION_SECRET!);
  const get = async () => {
    const res = await fetch(base + "/api/dmc/permissions", { headers: { authorization: "Bearer " + token } });
    return { status: res.status, body: await res.json() as any };
  };
  const open = await get();
  assert.equal(open.status, 200);
  assert.ok(open.body.effective.includes("hotel"), "hotel starts enabled");
  await pool.query("UPDATE package_modules SET enabled=false WHERE package_id=$1 AND module='hotel'", [pkg]);
  const closed = await get();
  assert.equal(closed.status, 200, "same session is still authenticated");
  assert.ok(!closed.body.effective.includes("hotel"), "hotel disappears without a new login");
  assert.equal(closed.body.modules.hotel, false);
});
