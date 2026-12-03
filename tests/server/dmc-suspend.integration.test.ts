// S1-046 / S1-064 — a suspended DMC closes everything: clear SUSPENDED answers on login and API,
// its tenant domains answer the suspended page, outgoing mail from its settings stops, resume restores.
// This spec is RED first (step 1): the contract below is not implemented on the base branch.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import http from "node:http";
import { Pool } from "pg";
import { issueSession, hashPassword } from "../../server/security";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "dmc-suspend-integration-secret-32c";
process.env.MAIL_SECRET_KEY = randomBytes(32).toString("base64");
process.env.MAIL_WORKER = "off";

const PASSWORD = "suspended-dmc-secret-1";

let db: Pool, server: any, base: string, enqueueMail: any, processOutbox: any;
let admin: string, dmc: string, sub: string;
let dmcId: string, subId: string, dmcEmail: string, subEmail: string;

const call = async (path: string, token: string | null, method = "GET", body?: unknown, headers: Record<string, string> = {}) => {
  const r = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", "x-requested-with": "bed4book", ...(token ? { authorization: "Bearer " + token } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await r.text();
  let parsed: any = null;
  try { parsed = raw ? JSON.parse(raw) : null; } catch { parsed = raw; }
  return { status: r.status, type: r.headers.get("content-type") || "", body: parsed, raw };
};

const login = async (email: string, password = PASSWORD) => {
  const r = await fetch(base + "/api/auth/login", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return { status: r.status, body: await r.json().catch(() => null) };
};

const openPanel = async (id: string) =>
  db.query(`UPDATE dmc_onboarding SET contract_signed_bed4book=true, contract_signed_dmc=true,
      documents_approved=4, admin_approved=true, panel_open=true WHERE agency_id=$1`, [id]);

const suspend = (reason = "unpaid invoice") => call(`/api/admin/agencies/${dmcId}/suspend`, admin, "POST", { reason });
const resume = () => call(`/api/admin/agencies/${dmcId}/resume`, admin, "POST");
// fetch/undici overwrites the Host header, so drive the tenant-host cases over raw http.
const page = (host: string, path = "/app/") => new Promise<any>((resolve, reject) => {
  const u = new URL(base + path);
  const req = http.request({ host: u.hostname, port: Number(u.port), path, method: "GET", headers: { host } }, (res) => {
    let raw = ""; res.setEncoding("utf8");
    res.on("data", (d) => { raw += d; });
    res.on("end", () => resolve({ status: res.statusCode, type: String(res.headers["content-type"] || ""), body: raw, raw }));
  });
  req.on("error", reject); req.end();
});
const mail = { subject: "s", html: "<p>h</p>", text: "t" };

before(async () => {
  if (skip) return;
  db = new Pool({ connectionString: url });
  ({ enqueueMail, processOutbox } = await import("../../server/mail/outbox"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + server.address().port;
});
after(async () => { if (skip) return; await new Promise<void>(r => server.close(() => r())); await db.end(); });

beforeEach(async () => {
  if (skip) return;
  await db.query("TRUNCATE audit_logs, dmc_onboarding, tenant_mail_settings, email_outbox, login_attempts, agencies, users CASCADE");
  dmcId = randomUUID(); subId = randomUUID();
  dmcEmail = dmcId + "@test.local"; subEmail = subId + "@test.local";
  const adminId = randomUUID();
  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'Acme','master')", [dmcId]);
  await db.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,'Acme Child','sub',$2)", [subId, dmcId]);
  await db.query("INSERT INTO dmc_onboarding(agency_id,admin_email,subdomain) VALUES($1,'a@acme.example','acme')", [dmcId]);
  await db.query("INSERT INTO dmc_onboarding(agency_id,admin_email,subdomain) VALUES($1,'c@acme.example','acme-child')", [subId]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','system_admin',NULL)", [adminId, adminId + "@test.local"]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'master_agency',$4)", [randomUUID(), dmcEmail, hashPassword(PASSWORD), dmcId]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'sub_agency',$4)", [randomUUID(), subEmail, hashPassword(PASSWORD), subId]);
  // A sub-agency login is gated by an open parent panel (S1-044 G4); its own panel is opened too so the
  // child host resolves past the panel gate.
  await openPanel(dmcId);
  await openPanel(subId);
  admin = issueSession({ sub: adminId, role: "system_admin", agencyId: null, ver: 0 }, process.env.SESSION_SECRET!);
  dmc = "";
  sub = "";
});

test("S1-046e a suspended DMC answers 403 SUSPENDED on login, for its own and its sub-agencies' users", { skip }, async () => {
  assert.equal((await login(dmcEmail)).status, 200);
  assert.equal((await login(subEmail)).status, 200);

  assert.equal((await suspend()).status, 200);

  const own = await login(dmcEmail);
  assert.equal(own.status, 403, JSON.stringify(own.body));
  assert.equal(own.body.error, "SUSPENDED");
  const child = await login(subEmail);
  assert.equal(child.status, 403, JSON.stringify(child.body));
  assert.equal(child.body.error, "SUSPENDED");

  assert.equal((await resume()).status, 200);
  assert.equal((await login(dmcEmail)).status, 200);
  assert.equal((await login(subEmail)).status, 200);
});

test("S1-046f a live session gets 403 SUSPENDED on API calls while the DMC is suspended", { skip }, async () => {
  // Tokens issued before the suspension: the middleware must report the suspension, not a generic 401.
  const dmcLogin = await login(dmcEmail), subLogin = await login(subEmail);
  assert.equal((await call("/api/me", dmcLogin.body.token)).status, 200);
  assert.equal((await call("/api/me", subLogin.body.token)).status, 200);

  assert.equal((await suspend()).status, 200);

  for (const [label, token] of [["dmc", dmcLogin.body.token], ["sub", subLogin.body.token]] as const) {
    const blocked = await call("/api/me", token);
    assert.equal(blocked.status, 403, label + ": " + JSON.stringify(blocked.body));
    assert.equal(blocked.body.error, "SUSPENDED", label);
  }

  assert.equal((await resume()).status, 200);
  assert.equal((await login(dmcEmail)).status, 200);
});

test("S1-064a the DMC's own domains answer the suspended page while the DMC is suspended", { skip }, async () => {
  // Before the suspension the tenant host resolves to the normal panel.
  const normal = await page("acme.bed4book.com");
  assert.notEqual(normal.status, 503);
  assert.ok(!String(normal.raw).toLowerCase().includes("suspended"));

  assert.equal((await suspend()).status, 200);

  for (const host of ["acme.bed4book.com", "www.acme.bed4book.com", "acme.bed4book.com:443"]) {
    const res = await page(host);
    assert.equal(res.status, 503, host + ": " + res.status);
    assert.match(res.type, /text\/html/, host);
    assert.match(String(res.raw).toLowerCase(), /suspended/, host + ": " + res.raw);
    // Project rule: no inline style attributes; the page ships its look in a <style> block.
    assert.ok(!/style\s*=/i.test(res.raw), host + ": inline style attribute in suspended page: " + res.raw);
    assert.match(res.raw, /<style>/i, host + ": no <style> block: " + res.raw);
    assert.match(res.raw, /class="box"/, host + ": no box class: " + res.raw);
    assert.match(res.raw, /This BED4BOOK account is suspended/, host);
  }

  // S1-046: the child agency's host is closed by its parent's suspension, even though the child itself
  // stays active.
  const child = await page("acme-child.bed4book.com");
  assert.equal(child.status, 503, "child host: " + child.status);
  assert.match(String(child.raw).toLowerCase(), /suspended/, "child host: " + child.raw);

  // Another DMC's host is unaffected.
  assert.notEqual((await page("other.bed4book.com")).status, 503);

  assert.equal((await resume()).status, 200);
  for (const host of ["acme.bed4book.com", "acme-child.bed4book.com"]) {
    const back = await page(host);
    assert.notEqual(back.status, 503, host + " after resume: " + back.status);
  }
});

test("S1-046h a child session can still log out and change its password while its parent is inactive", { skip }, async () => {
  const subLogin = await login(subEmail), subSecond = await login(subEmail);
  // A plain deactivation leaves the child's token_version alone, so the live child session is trapped by
  // the parent gate unless the two exit routes are exempt (S1-044 G4). The suspend route itself revokes
  // every child session, so this state is reached by deactivation, not by suspension.
  await db.query("UPDATE agencies SET active=false WHERE id=$1", [dmcId]);
  assert.equal((await call("/api/me", subLogin.body.token)).body.error, "SUSPENDED");

  const changed = await call("/api/auth/change-password", subLogin.body.token, "POST",
    { currentPassword: PASSWORD, newPassword: PASSWORD + "-new" });
  assert.equal(changed.status, 200, JSON.stringify(changed.body));
  // The password change still revokes every other session of that user; the parent gate keeps answering
  // SUSPENDED on application routes, so the revocation only shows on the exempt exit routes.
  assert.equal((await call("/api/me", subSecond.body.token)).body.error, "SUSPENDED");

  // A fresh session with the new password can also sign out while the parent stays inactive.
  await db.query("UPDATE agencies SET active=true WHERE id=$1", [dmcId]);
  const fresh = await login(subEmail, PASSWORD + "-new");
  assert.equal(fresh.status, 200, JSON.stringify(fresh.body));
  await db.query("UPDATE agencies SET active=false WHERE id=$1", [dmcId]);
  const out = await call("/api/auth/logout", fresh.body.token, "POST", {});
  assert.equal(out.status, 200, JSON.stringify(out.body));
  assert.equal(out.body.ok, true);

  await db.query("UPDATE agencies SET active=true WHERE id=$1", [dmcId]);
  assert.equal((await login(subEmail, PASSWORD)).status, 401);
  assert.equal((await login(subEmail, PASSWORD + "-new")).status, 200);
});

test("S1-064b outgoing mail from a suspended DMC stops and resumes with the DMC", { skip }, async () => {
  const settings = await call("/api/mail/settings", (await login(dmcEmail)).body.token, "PUT", {
    apiKey: "re_dmc_secret_key", fromAddress: "res@acme.example", fromName: "Acme", verifiedDomain: "acme.example", active: true,
  });
  assert.equal(settings.status, 200, JSON.stringify(settings.body));
  let sent = 0;
  const deps = { db, providerFor: () => ({ send: async () => { sent++; return { id: "provider-" + sent }; } }) };

  const before = await enqueueMail(db, { tenantId: dmcId, kind: "booking", to: "g@x.co", mail });
  assert.equal(before.status, "queued");

  assert.equal((await suspend()).status, 200);

  const blocked = await enqueueMail(db, { tenantId: dmcId, kind: "booking", to: "g@x.co", mail });
  assert.equal(blocked.status, "failed");
  assert.equal((await db.query("SELECT last_error FROM email_outbox WHERE id=$1", [blocked.id])).rows[0].last_error, "TENANT_SUSPENDED");

  // Mail queued before the suspension waits; the worker does not deliver it while the DMC is suspended.
  assert.equal((await processOutbox(deps, 10)).sent, 0);
  assert.equal(sent, 0);
  assert.equal((await db.query("SELECT status FROM email_outbox WHERE id=$1", [before.id])).rows[0].status, "queued");

  assert.equal((await resume()).status, 200);
  const after = await enqueueMail(db, { tenantId: dmcId, kind: "booking", to: "g@x.co", mail });
  assert.equal(after.status, "queued");
  // next_attempt_at comes from the database clock, so a tick taken a few microseconds after the insert
  // can see the new row as not yet due. Allow one second of clock skew so the tick covers both rows.
  const tick = new Date(Date.now() + 1000);
  assert.equal((await processOutbox({ ...deps, now: () => tick }, 10)).sent, 2);
  assert.equal(sent, 2);
});

test("S1-046g suspend and resume are operator-only and leave one audit row each", { skip }, async () => {
  assert.equal((await suspend()).status, 200);
  assert.equal((await resume()).status, 200);
  const actions = (await db.query("SELECT action, before, after FROM audit_logs WHERE target_agency_id=$1 AND action LIKE 'agency.%' ORDER BY id", [dmcId])).rows;
  assert.deepEqual(actions.map(r => r.action), ["agency.suspended", "agency.resumed"]);
  assert.equal(actions[0].after.reason, "unpaid invoice");
  assert.equal(actions[0].before.active, true);
  assert.equal(actions[1].after.active, true);

  const selfLogin = await login(dmcEmail);
  assert.equal((await call(`/api/admin/agencies/${dmcId}/suspend`, selfLogin.body.token, "POST", { reason: "self" })).status, 403);
});
