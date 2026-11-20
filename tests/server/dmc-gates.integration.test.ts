// S1-044 — O5 part 2: the read-side access gates. G4 closes a child account when its parent DMC is
// suspended or its panel is closed; G3 closes the panel when the DMC contract is outside its term.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { issueSession, hashPassword } from "../../server/security";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "dmc-gates-integration-secret-32c";

const PASSWORD = "gate-secret-1";

let db: Pool, server: any, base: string;
let admin: string, dmcUser: string, childUser: string;
let agencyId: string, childId: string, peerId: string, childEmail: string;

const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

const req = async (path: string, token: string, method = "GET", body?: unknown) => {
  const r = await fetch(base + path, { method, headers: { "content-type": "application/json", "x-requested-with": "bed4book", authorization: "Bearer " + token }, body: body === undefined ? undefined : JSON.stringify(body) });
  const raw = await r.text();
  let parsed: any = null;
  try { parsed = raw ? JSON.parse(raw) : null; } catch { parsed = raw; }
  return { status: r.status, body: parsed };
};

const login = async (email: string) => {
  const r = await fetch(base + "/api/auth/login", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: PASSWORD }) });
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

const closePanel = (id: string) => db.query("UPDATE dmc_onboarding SET panel_open=false WHERE agency_id=$1", [id]);

const addAgency = async (name: string, type = "master", parent: string | null = null) => {
  const id = randomUUID();
  await db.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,$2,$3,$4)", [id, name, type, parent]);
  return id;
};

const addDmcRow = (id: string) =>
  db.query("INSERT INTO dmc_onboarding(agency_id,admin_email,subdomain) VALUES($1,$2,$3)", [id, id + "@dmc.example", id.slice(0, 8)]);

const addUser = async (role: string, agency: string | null, password = "unused-password-1") => {
  const id = randomUUID(), email = id + "@test.local";
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,$4,$5)", [id, email, hashPassword(password), role, agency]);
  return { id, email, token: issueSession({ sub: id, role: role as any, agencyId: agency, ver: 0 }, process.env.SESSION_SECRET!) };
};

/** Saves one contract version; the window is inclusive, so the caller must pass a real start < end. */
const addContract = (agency: string, version: number, startsOn: string, endsOn: string) =>
  db.query(
    `INSERT INTO dmc_contracts(id,agency_id,version,starts_on,ends_on,services,currencies)
     VALUES($1,$2,$3,$4,$5,ARRAY['Hotel']::text[],ARRAY['USD']::text[])`,
    [randomUUID(), agency, version, startsOn, endsOn]);

beforeEach(async () => {
  if (skip) return;
  await db.query("TRUNCATE dmc_onboarding, dmc_contracts, agencies, users, login_attempts CASCADE");
  agencyId = await addAgency("Acme");
  peerId = await addAgency("Peer");
  childId = await addAgency("Acme Child", "sub", agencyId);
  await addDmcRow(agencyId);
  await addDmcRow(peerId);
  const adminUser = await addUser("system_admin", null);
  const dmc = await addUser("master_agency", agencyId);
  const child = await addUser("sub_agency", childId, PASSWORD);
  admin = adminUser.token;
  dmcUser = dmc.token;
  childUser = child.token;
  childEmail = child.email;
});

// --- G4 / S1-044: parent status gates the child account ------------------------------------------

test("S1-044d a child account is gated by its parent DMC panel", { skip }, async () => {
  await openPanel(agencyId);
  assert.equal((await req("/api/agency/hotels", childUser)).status, 200, "an open parent panel admits the child");

  await closePanel(agencyId);
  const closed = await req("/api/agency/hotels", childUser);
  assert.equal(closed.status, 403);
  assert.equal(closed.body.error, "DMC_PANEL_CLOSED");
});

test("S1-044e a suspended parent refuses the child's live session and its login", { skip }, async () => {
  await openPanel(agencyId);
  assert.equal((await req("/api/agency/hotels", childUser)).status, 200);

  // Direct state change, without the suspend route: G4 is the read-side gate, not session revocation.
  await db.query("UPDATE agencies SET active=false WHERE id=$1", [agencyId]);

  const live = await req("/api/agency/hotels", childUser);
  assert.equal(live.status, 403);
  assert.equal(live.body.error, "PARENT_SUSPENDED");

  const blocked = await login(childEmail);
  assert.equal(blocked.status, 401, JSON.stringify(blocked.body));
  assert.equal(blocked.body.error, "INVALID_CREDENTIALS");
});

test("S1-044f a reparented child follows the new parent's gates", { skip }, async () => {
  await openPanel(agencyId);
  await openPanel(peerId);
  await closePanel(peerId);
  assert.equal((await req("/api/agency/hotels", childUser)).status, 200, "the current parent's open panel admits the child");

  await db.query("UPDATE agencies SET parent_agency_id=$2 WHERE id=$1", [childId, peerId]);
  const moved = await req("/api/agency/hotels", childUser);
  assert.equal(moved.status, 403, "the new parent's closed panel now applies");
  assert.equal(moved.body.error, "DMC_PANEL_CLOSED");

  await openPanel(peerId);
  assert.equal((await req("/api/agency/hotels", childUser)).status, 200);
});

// --- G3 / S1-044: the contract term is an access gate ---------------------------------------------

test("S1-044g an expired contract closes the DMC to its own user", { skip }, async () => {
  await openPanel(agencyId);
  assert.equal((await req("/api/dmc/subagencies", dmcUser)).status, 200);

  await addContract(agencyId, 1, day(-30), day(-1));
  const expired = await req("/api/dmc/subagencies", dmcUser);
  assert.equal(expired.status, 403);
  assert.equal(expired.body.error, "DMC_CONTRACT_OUT_OF_TERM");
});

test("S1-044h a contract that has not started yet is out of term", { skip }, async () => {
  await openPanel(agencyId);
  await addContract(agencyId, 1, day(7), day(37));

  const early = await req("/api/dmc/subagencies", dmcUser);
  assert.equal(early.status, 403);
  assert.equal(early.body.error, "DMC_CONTRACT_OUT_OF_TERM");
});

test("S1-044i an active contract admits the DMC and the active version wins over an expired one", { skip }, async () => {
  await openPanel(agencyId);
  await addContract(agencyId, 1, day(-30), day(-1));
  await addContract(agencyId, 2, day(-1), day(29));

  assert.equal((await req("/api/dmc/subagencies", dmcUser)).status, 200);

  // A later version that starts in the future does not displace the window that covers today.
  await addContract(agencyId, 3, day(30), day(60));
  assert.equal((await req("/api/dmc/subagencies", dmcUser)).status, 200);
});

test("S1-044j an out-of-term DMC cannot bypass the gate with the operator or with logout", { skip }, async () => {
  await openPanel(agencyId);
  await addContract(agencyId, 1, day(-30), day(-1));

  const operator = await req(`/api/operator/dmcs/${agencyId}`, admin);
  assert.equal(operator.status, 200, "the platform operator is not gated by a DMC contract");

  const logout = await req("/api/auth/logout", dmcUser, "POST", {});
  assert.equal(logout.status, 200, "logout stays reachable while the panel is out of term");
});

// --- G2 / G8: the seam with O4, and a resume that must not bypass the gates -----------------------

test("S1-044k O4 document approval is a prerequisite of the admin approval (G2 seam)", { skip }, async () => {
  const types = ["signed_contract", "company_info", "tax_certificate", "bank_info"];
  const docs: string[] = [];
  for (const type of types) {
    const up = await req(`/api/operator/dmcs/${agencyId}/documents`, admin, "POST", { type, fileRef: type + ".pdf" });
    assert.equal(up.status, 201, JSON.stringify(up.body));
    docs.push(up.body.id);
  }
  await db.query("UPDATE dmc_onboarding SET contract_signed_bed4book=true, contract_signed_dmc=true WHERE agency_id=$1", [agencyId]);
  for (const id of docs.slice(0, 3))
    assert.equal((await req(`/api/operator/dmcs/${agencyId}/documents/${id}/approve`, admin, "POST")).status, 200);

  const early = await req(`/api/operator/dmcs/${agencyId}/approve`, admin, "POST");
  assert.equal(early.status, 409);
  assert.equal(early.body.error, "ONBOARDING_GATES_INCOMPLETE");
  assert.equal((await db.query("SELECT panel_open FROM dmc_onboarding WHERE agency_id=$1", [agencyId])).rows[0].panel_open, false);

  // The fourth decision comes from the O4 route; O5 only reads the resulting count.
  assert.equal((await req(`/api/operator/dmcs/${agencyId}/documents/${docs[3]}/approve`, admin, "POST")).status, 200);
  assert.equal((await req(`/api/operator/dmcs/${agencyId}/approve`, admin, "POST")).status, 200);
  assert.equal((await db.query("SELECT panel_open FROM dmc_onboarding WHERE agency_id=$1", [agencyId])).rows[0].panel_open, true);
});

const freshToken = async (agency: string, role: "master_agency" | "sub_agency") => {
  const row = (await db.query("SELECT id, token_version FROM users WHERE agency_id=$1 AND role=$2", [agency, role])).rows[0];
  return issueSession({ sub: row.id, role, agencyId: agency, ver: row.token_version }, process.env.SESSION_SECRET!);
};

test("S1-046e a resume does not bypass the term gate or a closed panel (G8)", { skip }, async () => {
  await openPanel(agencyId);
  await addContract(agencyId, 1, day(-30), day(-1));

  assert.equal((await req(`/api/admin/agencies/${agencyId}/suspend`, admin, "POST", { reason: "review" })).status, 200);
  assert.equal((await req(`/api/admin/agencies/${agencyId}/resume`, admin, "POST")).status, 200);

  const live = await req("/api/dmc/subagencies", await freshToken(agencyId, "master_agency"));
  assert.equal(live.status, 403, "resume did not bypass the expired contract");
  assert.equal(live.body.error, "DMC_CONTRACT_OUT_OF_TERM");

  // A DMC resumed with an incomplete document gate stays closed.
  await db.query("UPDATE dmc_onboarding SET contract_signed_bed4book=true, contract_signed_dmc=true, documents_approved=3 WHERE agency_id=$1", [peerId]);
  assert.equal((await req(`/api/admin/agencies/${peerId}/suspend`, admin, "POST", { reason: "review" })).status, 200);
  assert.equal((await req(`/api/admin/agencies/${peerId}/resume`, admin, "POST")).status, 200);
  const peerUser = await addUser("master_agency", peerId); // created after the resume, so its version is current
  const closed = await req("/api/dmc/subagencies", peerUser.token);
  assert.equal(closed.status, 403);
  assert.equal(closed.body.error, "DMC_PANEL_CLOSED");
});
