// S1-350: the profile card needs identity (e-mail, full name) from the server.
// /api/me sends the caller's own e-mail and full name (null when empty), never any secret
// field, and managers can maintain full_name through the admin user routes with the same
// permission and tenant rules as today.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "s1-350-me-profile-integration-secret-32";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;
const PW = "integration-password-1";
async function request(method: string, path: string, token: string, body?: unknown) {
  const r = await fetch(base + path, { method, headers: { authorization: "Bearer " + token, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const type = r.headers.get("content-type") ?? "";
  return { status: r.status, body: type.includes("json") ? await r.json() as any : null };
}
before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword, issueSession } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });
beforeEach(async () => {
  if (skip) return;
  await pool.query("TRUNCATE agencies, users, audit_logs CASCADE");
});

let dmc: string, subAgency: string, foreignDmc: string;
let dmcToken: string, subToken: string, subUserId: string, foreignSubUserId: string;

async function seed() {
  dmc = randomUUID(); subAgency = randomUUID(); foreignDmc = randomUUID();
  for (const [agencyId, name, type, parent] of [
    [dmc, "Profile DMC", "master", null], [subAgency, "Profile Sub", "sub", dmc], [foreignDmc, "Other DMC", "master", null]
  ]) await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,$2,$3,$4)", [agencyId, name, type, parent]);
  const foreignSub = randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,$2,'sub',$3)", [foreignSub, "Other Sub", foreignDmc]);
  dmcToken = issueSession({ sub: await insertUser("master_agency", dmc), role: "master_agency", agencyId: dmc, ver: 0 }, process.env.SESSION_SECRET!);
  subUserId = await insertUser("sub_agency", subAgency, "s1350-sub");
  subToken = issueSession({ sub: subUserId, role: "sub_agency", agencyId: subAgency, ver: 0 }, process.env.SESSION_SECRET!);
  foreignSubUserId = await insertUser("sub_agency", foreignSub, "s1350-foreign");
}

async function insertUser(role: string, agencyId: string | null, prefix = "s1350"): Promise<string> {
  const id = randomUUID();
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)",
    [id, `${prefix}-${randomUUID().slice(0, 8)}@test.local`, hashPassword(PW), role, agencyId]);
  return id;
}

test("S1-350a /api/me returns the caller's own e-mail and name (null when empty)", { skip }, async () => {
  await seed();
  await pool.query("UPDATE users SET full_name = 'Ayşe Yılmaz' WHERE id = $1", [subUserId]);
  const me = await request("GET", "/api/me", subToken);
  assert.equal(me.status, 200);
  assert.equal(me.body.userId, subUserId);
  assert.equal(me.body.email, (await pool.query("SELECT email FROM users WHERE id=$1", [subUserId])).rows[0].email);
  assert.equal(me.body.name, "Ayşe Yılmaz");
  const unnamed = await request("GET", "/api/me", dmcToken);
  assert.equal(unnamed.status, 200);
  assert.equal(unnamed.body.name, null, "no full name stored yet -> null, never an undefined key or empty string");
});

test("S1-350b /api/me never sends a secret field", { skip }, async () => {
  await seed();
  const me = await request("GET", "/api/me", subToken);
  assert.equal(me.status, 200);
  const keys = Object.keys(me.body);
  for (const secret of ["password_hash", "passwordHash", "totp_secret", "totp_enabled", "token_version", "tokenVersion"])
    assert.ok(!keys.includes(secret), `response must not carry ${secret}`);
  assert.deepEqual(keys.filter(k => !["userId", "role", "agencyId", "language", "email", "name"].includes(k)), [], "no unexpected extra fields");
});

test("S1-350c a DMC manager sets fullName for a user of its own agency; a foreign user id answers the same 404 as today", { skip }, async () => {
  await seed();
  const set = await request("PATCH", "/api/admin/users/" + subUserId, dmcToken, { active: true, fullName: "Mehmet Demir" });
  assert.equal(set.status, 200, JSON.stringify(set.body));
  assert.equal((await pool.query("SELECT full_name FROM users WHERE id=$1", [subUserId])).rows[0].full_name, "Mehmet Demir");
  const before = (await pool.query("SELECT count(*)::int AS n FROM audit_logs WHERE entity_id=$1 AND action='user.updated'", [subUserId])).rows[0].n;
  assert.equal(before, 1, "the fullName edit writes a user.updated audit row");
  const foreign = await request("PATCH", "/api/admin/users/" + foreignSubUserId, dmcToken, { active: true, fullName: "No One" });
  assert.equal(foreign.status, 404, JSON.stringify(foreign.body));
  assert.equal((await pool.query("SELECT full_name FROM users WHERE id=$1", [foreignSubUserId])).rows[0].full_name, null, "nothing written for the foreign user");
});

test("S1-350d a 121-character fullName is rejected with 400 and nothing is written", { skip }, async () => {
  await seed();
  const long = "x".repeat(121);
  const set = await request("PATCH", "/api/admin/users/" + subUserId, dmcToken, { active: true, fullName: long });
  assert.equal(set.status, 400);
  assert.equal(set.body.error, "INVALID_FULL_NAME");
  assert.equal((await pool.query("SELECT full_name FROM users WHERE id=$1", [subUserId])).rows[0].full_name, null, "row unchanged");
  const create = await request("POST", "/api/admin/users", dmcToken, {
    email: "s1350-new@test.local", password: "another-long-password-2", role: "sub_agency", agencyId: subAgency, fullName: long
  });
  assert.equal(create.status, 400);
  assert.equal(create.body.error, "INVALID_FULL_NAME");
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM users WHERE email='s1350-new@test.local'")).rows[0].n, 0, "no user created");
  for (const bad of [42, { name: "x" }, ["x"]]) {
    const nonString = await request("PATCH", "/api/admin/users/" + subUserId, dmcToken, { active: true, fullName: bad });
    assert.equal(nonString.status, 400, JSON.stringify(nonString.body) + " for " + JSON.stringify(bad));
    assert.equal(nonString.body.error, "INVALID_FULL_NAME");
    assert.equal((await pool.query("SELECT full_name FROM users WHERE id=$1", [subUserId])).rows[0].full_name, null, "non-string value writes nothing");
  }
  const nullClears = await request("PATCH", "/api/admin/users/" + subUserId, dmcToken, { active: true, fullName: null });
  assert.equal(nullClears.status, 200, JSON.stringify(nullClears.body));
  assert.equal((await pool.query("SELECT full_name FROM users WHERE id=$1", [subUserId])).rows[0].full_name, null, "null clears the name");
});

test("S1-350e fullName is trimmed and an empty string is stored as null", { skip }, async () => {
  await seed();
  const set = await request("PATCH", "/api/admin/users/" + subUserId, dmcToken, { active: true, fullName: "  Zeynep Kaya  " });
  assert.equal(set.status, 200, JSON.stringify(set.body));
  assert.equal((await pool.query("SELECT full_name FROM users WHERE id=$1", [subUserId])).rows[0].full_name, "Zeynep Kaya");
  const cleared = await request("PATCH", "/api/admin/users/" + subUserId, dmcToken, { active: true, fullName: "   " });
  assert.equal(cleared.status, 200, JSON.stringify(cleared.body));
  assert.equal((await pool.query("SELECT full_name FROM users WHERE id=$1", [subUserId])).rows[0].full_name, null, "blank clears the name");
});

test("S1-350f the admin user list and single-user read include fullName", { skip }, async () => {
  await seed();
  await pool.query("UPDATE users SET full_name = 'Ayşe Yılmaz' WHERE id = $1", [subUserId]);
  const one = await request("GET", "/api/admin/users/" + subUserId, dmcToken);
  assert.equal(one.status, 200);
  assert.equal(one.body.fullName, "Ayşe Yılmaz");
  assert.equal(one.body.agency_id, subAgency, "base's agency_id key stays");
  assert.ok(!("full_name" in one.body), "no snake_case full_name key");
  const list = await request("GET", "/api/admin/users", dmcToken);
  assert.equal(list.status, 200);
  const row = list.body.items.find((u: any) => u.id === subUserId);
  assert.ok(row, "own-agency user is listed");
  assert.equal(row.fullName, "Ayşe Yılmaz");
});

test("S1-350g a name-only PATCH keeps the session and audits user.updated; an active change still revokes", { skip }, async () => {
  await seed();
  const meBefore = await request("GET", "/api/me", subToken);
  assert.equal(meBefore.status, 200, JSON.stringify(meBefore.body));
  const set = await request("PATCH", "/api/admin/users/" + subUserId, dmcToken, { active: true, fullName: "Mehmet Demir" });
  assert.equal(set.status, 200, JSON.stringify(set.body));
  const meAfter = await request("GET", "/api/me", subToken);
  assert.equal(meAfter.status, 200, "the existing token still answers after a name-only edit");
  assert.equal(meAfter.body.name, "Mehmet Demir");
  const auditRow = (await pool.query("SELECT action FROM audit_logs WHERE entity_id=$1 ORDER BY id DESC LIMIT 1", [subUserId])).rows[0];
  assert.equal(auditRow.action, "user.updated", "a name-only edit is audited as user.updated");
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM audit_logs WHERE entity_id=$1 AND action IN ('user.activated','user.deactivated')", [subUserId])).rows[0].n, 0,
    "no activation/deactivation audit row for a name-only edit");
  const tokenVersion = (await pool.query("SELECT token_version FROM users WHERE id=$1", [subUserId])).rows[0].token_version;
  const deactivate = await request("PATCH", "/api/admin/users/" + subUserId, dmcToken, { active: false, fullName: "Mehmet Demir" });
  assert.equal(deactivate.status, 200, JSON.stringify(deactivate.body));
  assert.equal((await pool.query("SELECT token_version FROM users WHERE id=$1", [subUserId])).rows[0].token_version, tokenVersion + 1,
    "an active change still bumps token_version");
  const revoked = await request("GET", "/api/me", subToken);
  assert.ok([401, 403].includes(revoked.status), "the old token is revoked after an active change");
});

// The name edit and a concurrent status change must never overwrite each other. The racer holds the
// row lock with a no-op UPDATE of its own, so the route's UPDATE blocks on it; while it is blocked
// the racer commits its status change. The route then re-evaluates its own predicate on the new row
// version and must refuse instead of resurrecting the status it read earlier. No explicit row lock
// is used anywhere: tests/server/rules.test.ts forbids FOR UPDATE in server code.
async function raceNameEditAgainstStatus(startActive: boolean, newActive: boolean) {
  await seed();
  await pool.query("UPDATE users SET active = $1 WHERE id = $2", [startActive, subUserId]);
  const tokenBefore = (await pool.query("SELECT token_version FROM users WHERE id = $1", [subUserId])).rows[0].token_version;
  const racer = await pool.connect();
  await racer.query("BEGIN");
  await racer.query("UPDATE users SET full_name = 'Race Name' WHERE id = $1", [subUserId]);
  const patch = request("PATCH", "/api/admin/users/" + subUserId, dmcToken, { active: startActive, fullName: "Mehmet Demir" });
  for (let i = 0; i < 100; i++) {
    const waiting = (await pool.query("SELECT 1 FROM pg_locks l JOIN pg_class c ON c.oid = l.relation WHERE c.relname = 'users' AND NOT l.granted LIMIT 1")).rowCount;
    if (waiting) break;
    await new Promise(r => setTimeout(r, 50));
  }
  await racer.query("UPDATE users SET active = $1 WHERE id = $2", [newActive, subUserId]);
  await racer.query("COMMIT");
  racer.release();
  const set = await patch;
  assert.equal(set.status, 409, JSON.stringify(set.body));
  assert.equal(set.body.error, "CONCURRENT_UPDATE");
  const after = (await pool.query("SELECT full_name, active, token_version FROM users WHERE id = $1", [subUserId])).rows[0];
  assert.equal(after.active, newActive, `the concurrent ${newActive ? "activation" : "deactivation"} survives the name-only edit`);
  assert.equal(after.full_name, "Race Name", "the refused edit writes no name");
  assert.equal(after.token_version, tokenBefore, "no token_version bump, the session is untouched");
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM audit_logs WHERE entity_id=$1 AND action IN ('user.updated','user.activated','user.deactivated')", [subUserId])).rows[0].n, 0,
    "a refused concurrent edit writes no audit row");
}

test("S1-350k a concurrent deactivation is not undone by a name-only edit: the edit answers 409 CONCURRENT_UPDATE and each write keeps its own field", { skip }, async () => {
  await raceNameEditAgainstStatus(true, false);
});

test("S1-350k2 the mirror race (name edit racing an activation) also answers 409 CONCURRENT_UPDATE", { skip }, async () => {
  await raceNameEditAgainstStatus(false, true);
});
