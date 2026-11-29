// S1-044 / S1-046 — O5 part 1: the operator admin approval that opens the DMC panel, and a dedicated
// one-click suspension with a reason and its own audit trail.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { issueSession, hashPassword } from "../../server/security";
import { grantAllDepartments } from "./fixtures/operator-departments";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "admin-gate-integration-secret-32c";

let db: Pool, server: any, base: string;
let admin: string, backOffice: string, masterUser: string;
let agencyId: string, peerId: string;

const req = async (path: string, role: string, method = "GET", body?: unknown) => {
  const r = await fetch(base + path, { method, headers: { "content-type": "application/json", "x-requested-with": "bed4book", authorization: "Bearer " + role }, body: body === undefined ? undefined : JSON.stringify(body) });
  const raw = await r.text();
  let parsed: any = null;
  try { parsed = raw ? JSON.parse(raw) : null; } catch { parsed = raw; }
  return { status: r.status, body: parsed };
};

before(async () => {
  if (skip) return;
  db = new Pool({ connectionString: url });
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + server.address().port;
});
after(async () => { if (skip) return; await new Promise<void>(r => server.close(() => r())); await db.end(); });

beforeEach(async () => {
  if (skip) return;
  await db.query("TRUNCATE dmc_onboarding, agencies, users, login_attempts CASCADE");
  const adminId = randomUUID(), backOfficeId = randomUUID(), dmcUserId = randomUUID();
  agencyId = randomUUID();
  peerId = randomUUID();
  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'Acme','master')", [agencyId]);
  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'Peer','master')", [peerId]);
  await db.query("INSERT INTO dmc_onboarding(agency_id,admin_email,subdomain) VALUES($1,'a@acme.example','acme')", [agencyId]);
  await db.query("INSERT INTO dmc_onboarding(agency_id,admin_email,subdomain) VALUES($1,'a@peer.example','peer')", [peerId]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','system_admin',NULL)", [adminId, adminId + "@test.local"]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','back_office',NULL)", [backOfficeId, backOfficeId + "@test.local"]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','master_agency',$3)", [dmcUserId, dmcUserId + "@test.local", agencyId]);
  await grantAllDepartments(db);
  const secret = process.env.SESSION_SECRET!;
  admin = issueSession({ sub: adminId, role: "system_admin", agencyId: null, ver: 0 }, secret);
  backOffice = issueSession({ sub: backOfficeId, role: "back_office", agencyId: null, ver: 0 }, secret);
  masterUser = issueSession({ sub: dmcUserId, role: "master_agency", agencyId, ver: 0 }, secret);
});

/** Fills every gate except the operator approval, so the approve route has something to approve. */
const completeGates = async (agency = agencyId, documents = 4) => {
  await db.query("UPDATE dmc_onboarding SET contract_signed_bed4book=true, contract_signed_dmc=true, documents_approved=$2 WHERE agency_id=$1", [agency, documents]);
};

const onboardingRow = async (agency = agencyId) =>
  (await db.query("SELECT * FROM dmc_onboarding WHERE agency_id=$1", [agency])).rows[0];

const decisions = async (agency = agencyId) =>
  (await db.query("SELECT action, after FROM audit_logs WHERE entity_id=$1 AND action LIKE 'dmc_onboarding.%' ORDER BY id", [agency])).rows;

const agencyAudit = async (agency = agencyId, action?: string) => {
  const r = await db.query(
    `SELECT action, before, after FROM audit_logs
      WHERE target_agency_id=$1 AND action LIKE 'agency.%' ${action ? "AND action=$2" : ""} ORDER BY id`,
    action ? [agency, action] : [agency]);
  return r.rows;
};

// --- G1 / S1-044 -----------------------------------------------------------------------------------

test("S1-044a the operator approval is the last gate and opens the panel", { skip }, async () => {
  await completeGates();
  assert.equal((await req("/api/dmc/subagencies", masterUser)).body.error, "DMC_PANEL_CLOSED");

  const approved = await req(`/api/operator/dmcs/${agencyId}/approve`, admin, "POST");
  assert.equal(approved.status, 200);

  const row = await onboardingRow();
  assert.equal(row.admin_approved, true);
  assert.equal(row.panel_open, true);

  // The DMC user reaches its panel through the session it already held.
  assert.equal((await req("/api/dmc/subagencies", masterUser)).status, 200);

  const rows = await decisions();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].action, "dmc_onboarding.admin_approved");
  assert.deepEqual(rows[0].after, {
    contract_signed_bed4book: true, contract_signed_dmc: true,
    documents_approved: 4, admin_approved: true, panel_open: true,
  });
});

test("S1-044b a missing gate is refused with 409 and changes nothing", { skip }, async () => {
  await completeGates(agencyId, 2);

  const refused = await req(`/api/operator/dmcs/${agencyId}/approve`, admin, "POST");
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error, "ONBOARDING_GATES_INCOMPLETE");

  const row = await onboardingRow();
  assert.equal(row.admin_approved, false);
  assert.equal(row.panel_open, false);
  assert.equal((await req("/api/dmc/subagencies", masterUser)).body.error, "DMC_PANEL_CLOSED");

  // A refusal is a decision too: it leaves one audit row recording the state it refused.
  const rows = await decisions();
  assert.equal(rows.length, 1);
  assert.match(rows[0].action, /^dmc_onboarding\./);
});

test("S1-044c only the platform operator approves, and another tenant looks like a missing DMC", { skip }, async () => {
  await completeGates();
  assert.equal((await req(`/api/operator/dmcs/${agencyId}/approve`, masterUser, "POST")).status, 403);
  // A back_office account is not the operator's final approval signature.
  assert.equal((await req(`/api/operator/dmcs/${agencyId}/approve`, backOffice, "POST")).status, 403);
  assert.equal((await onboardingRow()).admin_approved, false);

  const unknown = await req(`/api/operator/dmcs/${randomUUID()}/approve`, admin, "POST");
  assert.equal(unknown.status, 404);
  assert.equal(unknown.body.error, "NOT_FOUND");
  // Same answer for a DMC that exists but has no onboarding row.
  await db.query("DELETE FROM dmc_onboarding WHERE agency_id=$1", [peerId]);
  const noOnboarding = await req(`/api/operator/dmcs/${peerId}/approve`, admin, "POST");
  assert.equal(noOnboarding.status, 404);
  assert.equal(noOnboarding.body.error, "NOT_FOUND");
});

// --- G5 / S1-046 -----------------------------------------------------------------------------------

test("S1-046a a DMC is suspended with a reason and resumed without touching the panel gate", { skip }, async () => {
  await completeGates();
  await db.query("UPDATE dmc_onboarding SET admin_approved=true, panel_open=true WHERE agency_id=$1", [agencyId]);

  const suspended = await req(`/api/admin/agencies/${agencyId}/suspend`, backOffice, "POST", { reason: "unpaid invoice" });
  assert.equal(suspended.status, 200, JSON.stringify(suspended.body));

  const down = (await db.query("SELECT active, suspension_reason, suspended_at FROM agencies WHERE id=$1", [agencyId])).rows[0];
  assert.equal(down.active, false);
  assert.equal(down.suspension_reason, "unpaid invoice");
  assert.ok(down.suspended_at instanceof Date);
  assert.equal((await onboardingRow()).panel_open, true, "suspend must not rewire the panel gate");

  const suspendedRows = await agencyAudit(agencyId, "agency.suspended");
  assert.equal(suspendedRows.length, 1);
  assert.equal(suspendedRows[0].after.reason, "unpaid invoice");
  assert.equal(suspendedRows[0].before.active, true);

  const resumed = await req(`/api/admin/agencies/${agencyId}/resume`, backOffice, "POST");
  assert.equal(resumed.status, 200);

  const up = (await db.query("SELECT active, suspension_reason, suspended_at FROM agencies WHERE id=$1", [agencyId])).rows[0];
  assert.equal(up.active, true);
  assert.equal(up.suspension_reason, null);
  assert.equal(up.suspended_at, null);
  assert.equal((await agencyAudit(agencyId, "agency.resumed")).length, 1);
});

test("S1-046a resume re-opens the DMC but leaves a closed panel closed", { skip }, async () => {
  await completeGates(agencyId, 3);
  assert.equal((await req(`/api/admin/agencies/${agencyId}/suspend`, admin, "POST", { reason: "documents" })).status, 200);
  assert.equal((await req(`/api/admin/agencies/${agencyId}/resume`, admin, "POST")).status, 200);

  assert.equal((await onboardingRow()).panel_open, false);
  assert.equal((await db.query("SELECT active FROM agencies WHERE id=$1", [agencyId])).rows[0].active, true);
});

test("S1-046b suspend needs a reason and is limited to the platform operators", { skip }, async () => {
  const noReason = await req(`/api/admin/agencies/${agencyId}/suspend`, backOffice, "POST", {});
  assert.equal(noReason.status, 400);
  assert.equal(noReason.body.error, "SUSPENSION_REASON_REQUIRED");
  assert.equal((await db.query("SELECT active FROM agencies WHERE id=$1", [agencyId])).rows[0].active, true);

  const blank = await req(`/api/admin/agencies/${agencyId}/suspend`, backOffice, "POST", { reason: "   " });
  assert.equal(blank.status, 400);
  assert.equal(blank.body.error, "SUSPENSION_REASON_REQUIRED");

  const long = await req(`/api/admin/agencies/${agencyId}/suspend`, backOffice, "POST", { reason: "x".repeat(501) });
  assert.equal(long.status, 400);
  assert.equal(long.body.error, "SUSPENSION_REASON_REQUIRED");

  // A DMC must not suspend itself or a peer, and a sub-agency never suspends.
  assert.equal((await req(`/api/admin/agencies/${agencyId}/suspend`, masterUser, "POST", { reason: "self" })).status, 403);
  assert.equal((await req(`/api/admin/agencies/${peerId}/suspend`, masterUser, "POST", { reason: "peer" })).status, 403);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM agencies WHERE NOT active")).rows[0].n, 0);

  const unknown = await req(`/api/admin/agencies/${randomUUID()}/suspend`, backOffice, "POST", { reason: "nope" });
  assert.equal(unknown.status, 404);
  assert.equal(unknown.body.error, "NOT_FOUND");

  // Resume on an agency that is not suspended changes nothing and audits nothing.
  assert.equal((await req(`/api/admin/agencies/${agencyId}/resume`, backOffice, "POST")).status, 200);
  assert.equal((await agencyAudit(agencyId, "agency.resumed")).length, 0);
});

// --- G6 / S1-046 -----------------------------------------------------------------------------------

const PASSWORD = "child-session-secret-1";

/** A sub-agency of `parent` with one active sub_agency user; returns the ids and a token at ver 0. */
const addSub = async (parent: string) => {
  const subId = randomUUID(), userId = randomUUID(), email = userId + "@test.local";
  await db.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,'Sub','sub',$2)", [subId, parent]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'sub_agency',$4)",
    [userId, email, hashPassword(PASSWORD), subId]);
  return { subId, userId, email, token: issueSession({ sub: userId, role: "sub_agency", agencyId: subId, ver: 0 }, process.env.SESSION_SECRET!) };
};

const login = async (email: string) => {
  const r = await fetch(base + "/api/auth/login", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: PASSWORD }) });
  return { status: r.status, body: await r.json().catch(() => null) };
};

const hotels = (token: string) => req("/api/agency/hotels", token);

test("S1-046c suspending a DMC revokes the sessions of its own and its child users", { skip }, async () => {
  // S1-044 G4: the child needs an open parent panel.
  await completeGates();
  await db.query("UPDATE dmc_onboarding SET admin_approved=true, panel_open=true WHERE agency_id=$1", [agencyId]);
  const child = await addSub(agencyId);
  assert.equal((await hotels(child.token)).status, 200, "the child token works before the suspend");
  assert.equal((await login(child.email)).status, 200);

  assert.equal((await req(`/api/admin/agencies/${agencyId}/suspend`, backOffice, "POST", { reason: "fraud review" })).status, 200);

  const stale = await hotels(child.token);
  assert.equal(stale.status, 401);
  assert.equal(stale.body.error, "SESSION_REVOKED");
  const own = await hotels(masterUser);
  assert.equal(own.status, 401);
  assert.equal(own.body.error, "SESSION_REVOKED", "users of the DMC itself are revoked too");

  assert.equal((await db.query("SELECT token_version FROM users WHERE id=$1", [child.userId])).rows[0].token_version, 1);

  const blocked = await login(child.email);
  assert.equal(blocked.status, 401, JSON.stringify(blocked.body));
  assert.equal(blocked.body.error, "INVALID_CREDENTIALS");

  assert.equal((await req(`/api/admin/agencies/${agencyId}/resume`, backOffice, "POST")).status, 200);
  const back = await login(child.email);
  assert.equal(back.status, 200, JSON.stringify(back.body));
  assert.equal((await hotels(back.body.token)).status, 200);
});

test("S1-046d a sub-agency reparented away keeps its sessions through a suspend", { skip }, async () => {
  // S1-044 G4: the child needs an open parent panel.
  await db.query(`UPDATE dmc_onboarding SET contract_signed_bed4book=true, contract_signed_dmc=true,
          documents_approved=4, admin_approved=true, panel_open=true WHERE agency_id=$1`, [peerId]);
  const moved = await addSub(peerId);
  assert.equal((await req(`/api/admin/agencies/${agencyId}/suspend`, backOffice, "POST", { reason: "fraud review" })).status, 200);

  assert.equal((await db.query("SELECT token_version FROM users WHERE id=$1", [moved.userId])).rows[0].token_version, 0);
  assert.equal((await hotels(moved.token)).status, 200);
  assert.equal((await login(moved.email)).status, 200);
});
