import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

// SEC-SWEEP-D (S1-002): tenant isolation on the agency, user, mail and integration routes.
// A foreign id (owned by another DMC) and a random id must answer identically; the owner keeps access.
// Platform-only routes are role gates, not tenant cases: they answer 403 to a DMC.
const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "sec-sweep-d-test-secret-at-least-32";
process.env.MAIL_SECRET_KEY ||= randomBytes(32).toString("base64");
process.env.MAIL_WORKER = "off";

let pool: any, server: Server, base: string;
let dmcA = "", dmcB = "", subA = "", subB = "";
let ownUser = "", foreignUser = "", tokenA = "", tokenB = "";

async function call(method: string, path: string, token: string | null, body?: unknown, headers: Record<string, string> = {}) {
  const raw = body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body);
  const res = await fetch(base + path, {
    method,
    headers: { ...(token ? { authorization: "Bearer " + token } : {}), "content-type": "application/json", ...headers },
    body: raw
  });
  const text = await res.text();
  let json: unknown;
  try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, body: json };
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
  await pool.query("TRUNCATE agencies, users CASCADE");
  dmcA = randomUUID(); dmcB = randomUUID(); subA = randomUUID(); subB = randomUUID();
  for (const [id, name, type, parent] of [
    [dmcA, "DMC A", "master", null], [dmcB, "DMC B", "master", null],
    [subA, "Sub A", "sub", dmcA], [subB, "Sub B", "sub", dmcB]
  ]) await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,$2,$3,$4)", [id, name, type, parent]);
  const mk = async (email: string, role: string, agency: string) => {
    const id = randomUUID();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,$4,$5)",
      [id, email, hashPassword("test-password-123"), role, agency]);
    return id;
  };
  const userA = await mk("sweep-a@sec-d.local", "master_agency", dmcA);
  const userB = await mk("sweep-b@sec-d.local", "master_agency", dmcB);
  ownUser = await mk("sweep-a-sub@sec-d.local", "sub_agency", subA);
  foreignUser = await mk("sweep-b-sub@sec-d.local", "sub_agency", subB);
  tokenA = issueSession({ sub: userA, role: "master_agency", agencyId: dmcA, ver: 0 }, process.env.SESSION_SECRET!);
  tokenB = issueSession({ sub: userB, role: "master_agency", agencyId: dmcB, ver: 0 }, process.env.SESSION_SECRET!);
});

const activeFlag = (table: "agencies" | "users", id: string) =>
  pool.query("SELECT active FROM " + table + " WHERE id=$1", [id]).then((r: any) => r.rows[0].active);

const tenantCases = [
  { method: "GET", route: "/api/admin/agencies/:id", foreignId: () => subB, ownId: () => subA },
  { method: "PATCH", route: "/api/admin/agencies/:id", foreignId: () => subB, ownId: () => subA, body: { active: false }, untouched: () => activeFlag("agencies", subB) },
  { method: "GET", route: "/api/admin/users/:id", foreignId: () => foreignUser, ownId: () => ownUser },
  { method: "PATCH", route: "/api/admin/users/:id", foreignId: () => foreignUser, ownId: () => ownUser, body: { active: false }, untouched: () => activeFlag("users", foreignUser) }
];
for (const item of tenantCases) {
  test("S1-002 agencies: " + item.method + " " + item.route, { skip }, async () => {
    const foreign = await call(item.method, item.route.replace(":id", item.foreignId()), tokenA, item.body);
    const absent = await call(item.method, item.route.replace(":id", randomUUID()), tokenA, item.body);
    assert.equal(foreign.status, 404, JSON.stringify({ route: item.route, foreign }));
    assert.deepEqual(foreign, absent, "foreign/missing leak on " + item.route);
    assert.deepEqual(foreign.body, { error: "NOT_FOUND" });
    // Read the row before the owner writes the same value below, so a 404 that still wrote fails here.
    if (item.untouched) assert.equal(await item.untouched(), true, "a refused " + item.method + " must not write " + item.route);
    const own = await call(item.method, item.route.replace(":id", item.ownId()), tokenA, item.body);
    assert.equal(own.status, 200, "A must still read its own resource: " + JSON.stringify(own));
    const owner = await call(item.method, item.route.replace(":id", item.foreignId()), tokenB, item.body);
    assert.equal(owner.status, 200, "B must keep access: " + JSON.stringify(owner));
  });
}

// The mail inbox read is scoped by tenant_id (sub-agencies read their DMC's mail), so another DMC's
// message must be indistinguishable from an unknown id.
test("S1-002 agencies: GET /api/mail/inbox/:id", { skip }, async () => {
  const inboxB = (await pool.query(
    "INSERT INTO email_inbox(tenant_id, provider_email_id, to_address, from_address, subject) VALUES($1,$2,$3,$4,$5) RETURNING id",
    [dmcB, "em_sweep_d", "res@bco.com", "sender@example.com", "B only"])).rows[0].id as string;
  const foreign = await call("GET", "/api/mail/inbox/" + inboxB, tokenA);
  const absent = await call("GET", "/api/mail/inbox/" + randomUUID(), tokenA);
  assert.equal(foreign.status, 404, JSON.stringify(foreign));
  assert.deepEqual(foreign, absent, "foreign/missing leak on GET /api/mail/inbox/:id");
  assert.deepEqual(foreign.body, { error: "NOT_FOUND" });
  assert.equal((await call("GET", "/api/mail/inbox/" + inboxB, tokenB)).status, 200);
});

// No token reaches this webhook, so "foreign" is another tenant's key used without its secret:
// unknown key and B's key must answer alike, and only B's own signed request is accepted.
test("S1-002 agencies: POST /api/webhooks/mail/inbound/:tenantKey", { skip }, async () => {
  const configure = async (token: string, from: string) => {
    const secret = "whsec_" + randomBytes(24).toString("base64");
    const res = await call("PUT", "/api/mail/settings", token, {
      apiKey: "re_sweep_d_key", fromAddress: from, fromName: "Sweep D", verifiedDomain: "bco.com",
      inboundWebhookSecret: secret, active: true
    });
    assert.equal(res.status, 200, JSON.stringify(res));
    return secret;
  };
  const secretA = await configure(tokenA, "a@bco.com");
  const secretB = await configure(tokenB, "b@bco.com");
  const urlB = (await call("GET", "/api/mail/settings", tokenB)).body.inboundUrl as string;

  const sign = (secret: string, body: string) => {
    const id = "msg_" + randomUUID(), ts = String(Math.floor(Date.now() / 1000));
    const signature = "v1," + createHmac("sha256", Buffer.from(secret.slice(6), "base64"))
      .update(id + "." + ts + "." + body).digest("base64");
    return { "svix-id": id, "svix-timestamp": ts, "svix-signature": signature };
  };
  // A real event, so a request that somehow passed its signature would still reach the tenant-scoped store.
  const body = JSON.stringify({
    type: "email.received",
    data: { email_id: "email_sweep_d_foreign", from: "stranger@example.com", to: ["b@bco.com"], subject: "sweep" }
  });
  // A's own secret against B's key, and against a key that exists nowhere, must answer alike.
  const foreign = await call("POST", urlB, null, body, sign(secretA, body));
  const absent = await call("POST", "/api/webhooks/mail/inbound/unknown-sweep-d-key", null, body, sign(secretA, body));
  assert.equal(foreign.status, 401, JSON.stringify(foreign));
  assert.deepEqual(foreign, absent, "foreign/missing leak on POST /api/webhooks/mail/inbound/:tenantKey");
  assert.deepEqual(foreign.body, { error: "INVALID_SIGNATURE" });

  const owner = await call("POST", urlB, null, body, sign(secretB, body));
  assert.equal(owner.status, 200, JSON.stringify(owner));
});

// Platform-only routes: a DMC is refused by the role gate before any id is read, so no 404 comparison.
for (const route of ["/api/admin/agencies/:id/suspend", "/api/admin/agencies/:id/resume"]) {
  test("S1-002 agencies: POST " + route, { skip }, async () => {
    const res = await call("POST", route.replace(":id", subB), tokenA, { reason: "sweep" });
    assert.equal(res.status, 403, JSON.stringify(res));
    assert.deepEqual(res.body, { error: "FORBIDDEN" });
    // Refusal must not change the target: a sub-agency of another DMC stays active.
    const row = (await pool.query("SELECT active FROM agencies WHERE id=$1", [subB])).rows[0];
    assert.equal(row.active, true);
  });
}

test("S1-002 agencies: PATCH /api/integrations/:id", { skip }, async () => {
  const res = await call("PATCH", "/api/integrations/" + randomUUID(), tokenA, { status: "disabled" });
  assert.equal(res.status, 403, JSON.stringify(res));
  assert.deepEqual(res.body, { error: "FORBIDDEN" });
});
