// J20 / S1.8 / S1-072: the interface language is stored on the user profile (user profile → browser → English).
// S1-072a auth required · S1-072b persisted per user, survives a new session, audited · S1-072c only TR/EN/AR/RU
// S1-072d a user changes only their own language (no cross-user / cross-tenant write). Mutation: M80.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "s1-072-user-language-secret-at-least-32";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (c: any, s: string) => string;

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword, issueSession } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });

async function makeUser() {
  const agency = randomUUID(), user = randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type) VALUES($1,$2,'master')", [agency, "S1-072 DMC " + agency]);
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'master_agency',$4)",
    [user, user + "@s1-072.local", hashPassword("s1-072-password-1"), agency]);
  const token = () => issueSession({ sub: user, role: "master_agency", agencyId: agency, ver: 0 }, process.env.SESSION_SECRET!);
  return { agency, user, token };
}
async function call(method: string, path: string, token?: string, body?: unknown) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) headers.authorization = "Bearer " + token;
  const r = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) as any };
}
const stored = async (id: string) => (await pool.query("SELECT language FROM users WHERE id=$1", [id])).rows[0].language;

test("S1-072a language endpoints require a signed-in user", { skip }, async () => {
  assert.equal((await call("PATCH", "/api/me/language", undefined, { language: "tr" })).status, 401);
  assert.equal((await call("GET", "/api/me")).status, 401);
});

test("S1-072b the chosen language is stored on the profile, survives a new session and is audited", { skip }, async () => {
  const u = await makeUser();
  const fresh = await call("GET", "/api/me", u.token());
  assert.equal(fresh.status, 200);
  assert.equal(fresh.body.language, null, "no profile choice yet → client falls back to browser language, then English");
  const saved = await call("PATCH", "/api/me/language", u.token(), { language: "ar" });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body, { language: "ar" });
  assert.equal(await stored(u.user), "ar");
  const otherDevice = await call("GET", "/api/me", u.token());
  assert.equal(otherDevice.body.language, "ar", "a new session (another device) reads the profile choice");
  const log = await pool.query("SELECT actor_id, entity_type, entity_id FROM audit_logs WHERE action='user.language.updated' AND entity_id=$1", [u.user]);
  assert.equal(log.rowCount, 1);
  assert.equal(log.rows[0].actor_id, u.user);
  assert.equal(log.rows[0].entity_type, "user");
});

test("S1-072c only TR/EN/AR/RU are accepted; anything else is 400 and changes nothing", { skip }, async () => {
  const u = await makeUser();
  assert.equal((await call("PATCH", "/api/me/language", u.token(), { language: "ru" })).status, 200);
  for (const bad of [{ language: "fr" }, { language: "TR" }, { language: "tr-TR" }, { language: "" }, { language: 3 }, {}]) {
    const r = await call("PATCH", "/api/me/language", u.token(), bad);
    assert.equal(r.status, 400, JSON.stringify(bad));
    assert.equal(r.body.error, "INVALID_LANGUAGE");
  }
  assert.equal(await stored(u.user), "ru", "rejected values leave the stored choice as it was");
  await assert.rejects(pool.query("UPDATE users SET language='fr' WHERE id=$1", [u.user]), /users_language_supported/);
});

test("S1-072d a user changes only their own language, never another user's or another tenant's", { skip }, async () => {
  const a = await makeUser(), b = await makeUser();
  assert.equal((await call("PATCH", "/api/me/language", b.token(), { language: "tr" })).status, 200);
  const r = await call("PATCH", "/api/me/language", a.token(), { language: "en", userId: b.user });
  assert.equal(r.status, 200);
  assert.equal(await stored(a.user), "en");
  assert.equal(await stored(b.user), "tr", "a body userId is ignored; the other tenant's user keeps their choice");
});
