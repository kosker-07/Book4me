// S1-060 / S1-064 — § S1.7 brand and domain rules.
//   S1-060: every address handed to a user is on bed4book.com; the standard DMC address is the firm
//           slug (`<slug>.bed4book.com`) and stays unique on a collision. The retired brand must not
//           appear in any user-visible answer.
//   S1-064: one click of suspend closes EVERY address of the DMC — its own and every child's — and a
//           resume re-opens them without bypassing the other gates.
// DNS/TLS/vhost provisioning lives outside this repository (docs/analysis/O5_admin_gate.md, Claude's
// ruling 5 of 2026-11-19). What the app owns is asserted here: no address of a suspended chain
// answers or is listed, and every address string uses the current brand.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { issueSession, hashPassword } from "../../server/security";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "brand-domain-integration-secret-at-least-32";

const PASSWORD = "domain-secret-1";
const RETIRED_BRAND = "book4me-ai.com";

let db: Pool, server: any, base: string;
let admin: string, dmcToken: string, childToken: string;
let dmcId: string, childId: string, childEmail: string, packageId: string;
let dmcUserId: string, childUserId: string;

const req = async (path: string, token: string, method = "GET", body?: unknown) => {
  const r = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", "x-requested-with": "bed4book", authorization: "Bearer " + token },
    body: body === undefined ? undefined : JSON.stringify(body) });
  const raw = await r.text();
  let parsed: any = null;
  try { parsed = raw ? JSON.parse(raw) : null; } catch { parsed = raw; }
  return { status: r.status, body: parsed, raw };
};

const login = async (email: string, password = PASSWORD) => {
  const r = await fetch(base + "/api/auth/login", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }) });
  return { status: r.status, body: await r.json().catch(() => null) };
};

before(async () => {
  if (skip) return;
  db = new Pool({ connectionString: url });
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + server.address().port;
});
after(async () => { if (skip) return; await new Promise<void>(r => server.close(() => r())); await db.end(); });

const openPanel = (id: string) => db.query(
  `UPDATE dmc_onboarding SET contract_signed_bed4book=true, contract_signed_dmc=true,
          documents_approved=4, admin_approved=true, panel_open=true WHERE agency_id=$1`, [id]);

const addUser = async (role: string, agency: string | null, password = "unused-password-1") => {
  const id = randomUUID(), email = id + "@test.local";
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,$4,$5)",
    [id, email, hashPassword(password), role, agency]);
  return { id, email, token: issueSession({ sub: id, role: role as any, agencyId: agency, ver: 0 }, process.env.SESSION_SECRET!) };
};

// A session as login would issue it after the suspend bumped token_version: the revocation alone
// cannot answer for the read-side gate, so the gate must close this token too (S1-046 G4/G6).
const freshToken = async (userId: string) => {
  const row = (await db.query("SELECT role, agency_id, token_version FROM users WHERE id=$1", [userId])).rows[0];
  return issueSession({ sub: userId, role: row.role, agencyId: row.agency_id, ver: row.token_version }, process.env.SESSION_SECRET!);
};

const suspend = (id: string, reason = "unpaid invoice") =>
  req("/api/admin/agencies/" + id + "/suspend", admin, "POST", { reason });
const resume = (id: string) => req("/api/admin/agencies/" + id + "/resume", admin, "POST");

beforeEach(async () => {
  if (skip) return;
  await db.query("TRUNCATE dmc_onboarding, dmc_contracts, agencies, users, login_attempts, packages CASCADE");
  packageId = randomUUID();
  await db.query("INSERT INTO packages(id,name) VALUES($1,'Standard')", [packageId]);
  dmcId = randomUUID(); childId = randomUUID();
  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'Acme Travel','master')", [dmcId]);
  await db.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,'Acme Child','sub',$2)", [childId, dmcId]);
  await db.query("INSERT INTO dmc_onboarding(agency_id,admin_email,subdomain) VALUES($1,$2,'acme-travel')", [dmcId, "dmc@dmc.example"]);
  await db.query("INSERT INTO dmc_onboarding(agency_id,admin_email,subdomain) VALUES($1,$2,'acme-child-1234abcd')", [childId, "child@dmc.example"]);
  const adminUser = await addUser("system_admin", null);
  const dmc = await addUser("master_agency", dmcId);
  const child = await addUser("sub_agency", childId, PASSWORD);
  admin = adminUser.token;
  dmcToken = dmc.token;
  childToken = child.token;
  childEmail = child.email;
  dmcUserId = dmc.id;
  childUserId = child.id;
  await openPanel(dmcId);
  await openPanel(childId);
});

// --- S1-060: brand and domain ---------------------------------------------------------------------

test("S1-060a every address the API hands out is on bed4book.com and the retired brand is absent", { skip }, async () => {
  const opened = await req("/api/operator/dmcs", admin, "POST",
    { name: "Acme Travel Gmbh", adminEmail: "new@dmc.example", packageId });
  assert.equal(opened.status, 201, JSON.stringify(opened.body));
  assert.equal(opened.body.subdomain, "acme-travel-gmbh");
  assert.equal(opened.body.address, "acme-travel-gmbh.bed4book.com");

  const read = await req("/api/operator/dmcs/" + opened.body.id, admin);
  assert.equal(read.status, 200);
  assert.equal(read.body.address, "acme-travel-gmbh.bed4book.com");

  for (const r of [opened, read])
    assert.ok(!r.raw.includes(RETIRED_BRAND), "the retired brand must not reach the user: " + r.raw);
});

test("S1-060b the address is derived from the firm name and a collision keeps it unique", { skip }, async () => {
  const derived = await req("/api/operator/dmcs", admin, "POST",
    { name: "  Bright Star Tourism  ", adminEmail: "bright@dmc.example", packageId });
  assert.equal(derived.status, 201, JSON.stringify(derived.body));
  assert.equal(derived.body.subdomain, "bright-star-tourism");
  assert.match(derived.body.address, /^[a-z0-9][a-z0-9-]*\.bed4book\.com$/);

  // A taken address is refused, never silently shared; the operator then supplies a unique slug.
  const clash = await req("/api/operator/dmcs", admin, "POST",
    { name: "Acme Travel", adminEmail: "clash@dmc.example", packageId });
  assert.equal(clash.status, 409, JSON.stringify(clash.body));
  assert.equal(clash.body.error, "SUBDOMAIN_TAKEN");
  const unique = await req("/api/operator/dmcs", admin, "POST",
    { name: "Acme Travel", adminEmail: "clash@dmc.example", packageId, subdomain: "acme-travel-2" });
  assert.equal(unique.status, 201, JSON.stringify(unique.body));
  assert.equal(unique.body.address, "acme-travel-2.bed4book.com");
  assert.equal((await db.query("SELECT count(DISTINCT subdomain)::int AS n FROM dmc_onboarding")).rows[0].n,
    (await db.query("SELECT count(*)::int AS n FROM dmc_onboarding")).rows[0].n,
    "every stored address is unique");

  // Platform names stay reserved so a DMC can never claim the operator's own address.
  for (const taken of ["www", "app", "api", "admin"]) {
    const refused = await req("/api/operator/dmcs", admin, "POST",
      { name: "Want " + taken, adminEmail: taken + "@dmc.example", packageId, subdomain: taken });
    assert.equal(refused.status, 400, taken + " must be reserved");
    assert.equal(refused.body.fields.subdomain, "INVALID_SUBDOMAIN");
  }
});

test("S1-060c a child address is derived from its name, unique, and on bed4book.com", { skip }, async () => {
  const created = await req("/api/dmc/subagencies", dmcToken, "POST",
    { name: "Acme Second", adminEmail: "second@dmc.example" });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.match(created.body.subdomain, /^acme-second-[0-9a-f]{8}$/);
  assert.equal(created.body.address, created.body.subdomain + ".bed4book.com");
  assert.ok(!created.raw.includes(RETIRED_BRAND));
  assert.equal(created.body.panel_open, false, "a fresh address starts closed");

  // Two children with the same name still get two distinct addresses.
  const twin = await req("/api/dmc/subagencies", dmcToken, "POST",
    { name: "Acme Second", adminEmail: "twin@dmc.example" });
  assert.equal(twin.status, 201);
  assert.notEqual(twin.body.subdomain, created.body.subdomain);
  assert.notEqual(twin.body.address, created.body.address);

  // A child without an admin e-mail gets no address at all, so nothing unbranded is exposed.
  const plain = await req("/api/dmc/subagencies", dmcToken, "POST", { name: "No Mail" });
  assert.equal(plain.status, 201);
  assert.equal(plain.body.subdomain, null);
  assert.equal(plain.body.address, null);
});

// --- S1-064: suspend closes every address of the chain ---------------------------------------------

test("S1-064a suspend closes the DMC's own address for its live session and its login", { skip }, async () => {
  assert.equal((await req("/api/dmc/subagencies", dmcToken)).status, 200, "the address works before the suspend");

  const done = await suspend(dmcId);
  assert.equal(done.status, 200, JSON.stringify(done.body));
  assert.equal(done.body.active, false);

  // S1-046: the suspension check runs before the token-version check, so the closed address answers
  // SUSPENDED (403) rather than a generic SESSION_REVOKED. The user must learn why the session ended.
  const own = await req("/api/dmc/subagencies", dmcToken);
  assert.equal(own.status, 403, "the closed address must not serve data, got " + own.status);
  assert.equal(own.body.error, "SUSPENDED");

  // Even a session minted at the CURRENT token version is refused: the closure comes from the inactive
  // agency itself, not only from the revocation the suspend performs.
  const fresh = await req("/api/dmc/subagencies", await freshToken(dmcUserId));
  assert.equal(fresh.status, 403, JSON.stringify(fresh.body));
  assert.equal(fresh.body.error, "SUSPENDED");

  const dmcEmail = (await db.query("SELECT email FROM users WHERE agency_id=$1 LIMIT 1", [dmcId])).rows[0].email;
  const relogin = await login(dmcEmail, "unused-password-1");
  assert.equal(relogin.status, 403, "the closed address must not accept a new sign-in");
  assert.equal(relogin.body.error, "SUSPENDED");
});

test("S1-064b one suspend closes every child address of the DMC", { skip }, async () => {
  assert.equal((await req("/api/agency/hotels", childToken)).status, 200);

  // A second child, opened BEFORE the suspend, with its own gates satisfied: the rule is per chain,
  // not per address, so it closes with the rest.
  const second = await req("/api/dmc/subagencies", dmcToken, "POST",
    { name: "Acme Third", adminEmail: "third@dmc.example" });
  assert.equal(second.status, 201, JSON.stringify(second.body));
  await openPanel(second.body.id);
  const secondUser = await addUser("sub_agency", second.body.id, PASSWORD);

  await suspend(dmcId);

  // S1-046 unified the suspend code: the live child session and a fresh one both answer SUSPENDED.
  assert.equal((await req("/api/agency/hotels", childToken)).status, 403, "the suspend revokes the child's live session");
  const gated = await req("/api/agency/hotels", await freshToken(childUserId));
  assert.equal(gated.status, 403, JSON.stringify(gated.body));
  assert.equal(gated.body.error, "SUSPENDED", "a freshly signed-in child of a suspended DMC is still closed");
  assert.equal((await login(childEmail)).status, 403, "a child of a suspended DMC cannot sign in");

  const late = await req("/api/agency/hotels", secondUser.token);
  assert.equal(late.status, 403, JSON.stringify(late.body));
  assert.equal((await req("/api/agency/hotels", await freshToken(secondUser.id))).body.error,
    "SUSPENDED", "a child address never outlives its suspended parent");
  assert.equal((await login(secondUser.email)).status, 403);
});

test("S1-064c resume re-opens the addresses but not a closed panel", { skip }, async () => {
  await suspend(dmcId);
  await db.query("UPDATE dmc_onboarding SET panel_open=false WHERE agency_id=$1", [childId]);

  const back = await resume(dmcId);
  assert.equal(back.status, 200);
  assert.equal(back.body.active, true);
  assert.equal(back.body.suspension_reason, null);

  // Sessions minted after the resume: only the remaining gates decide, so the chain is usable again.
  const dmcFresh = await freshToken(dmcUserId);
  assert.equal((await req("/api/dmc/subagencies", dmcFresh)).status, 200, "the DMC's own address answers again");
  const child = await req("/api/agency/hotels", await freshToken(childUserId));
  assert.equal(child.status, 403, "a resume must not open a panel that was closed");
  assert.equal(child.body.error, "DMC_PANEL_CLOSED");

  await openPanel(childId);
  assert.equal((await req("/api/agency/hotels", await freshToken(childUserId))).status, 200,
    "the child works once its own gates are open");
});

test("S1-064d a suspended chain is closed on every address surface the app owns", { skip }, async () => {
  await suspend(dmcId);

  // The DMC can no longer manage its own address list.
  const list = await req("/api/dmc/subagencies", dmcToken);
  assert.ok(list.status === 401 || list.status === 403, "a suspended DMC cannot manage its addresses, got " + list.status);

  // The operator can still see the record to run the platform, and it is still marked closed.
  const view = await req("/api/operator/dmcs/" + dmcId, admin);
  assert.equal(view.status, 200);
  assert.equal(view.body.subdomain, "acme-travel");

  const row = (await db.query("SELECT active, suspension_reason FROM agencies WHERE id=$1", [dmcId])).rows[0];
  assert.equal(row.active, false);
  assert.equal(row.suspension_reason, "unpaid invoice");
});
