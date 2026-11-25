// S1-045 — post-approval amendment (S1.5 step 6): once a DMC is open, the operator may change the
// service scope, the allowed currencies and the term without asking for a second signature, the change
// lands in the operator audit, and the panel stays open.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { issueSession } from "../../server/security";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "contract-update-integration-secret";

let db: Pool, server: any, base: string;
let admin: string, peer: string;
let agencyId: string, peerId: string, packageId: string;

const req = async (path: string, token: string | null, method = "GET", body?: unknown) => {
  const headers: Record<string, string> = { "content-type": "application/json", "x-requested-with": "bed4book" };
  if (token) headers.authorization = "Bearer " + token;
  const r = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const raw = await r.text();
  let parsed: any = null;
  try { parsed = raw ? JSON.parse(raw) : null; } catch { parsed = raw; }
  return { status: r.status, body: parsed };
};

const DOC_TYPES = ["signed_contract", "company_info", "tax_certificate", "bank_info"];

const v1 = {
  startsOn: "2026-01-01",
  endsOn: "2026-12-31",
  services: ["Hotel", "Transfer"],
  currencies: ["EUR", "TRY"],
  extraTerms: "Cancellation 48h",
  paymentTerms: "Net 30"
};

/** The DMC admin user the O1 route created, signed in: the signatory of its own contract. */
const dmcSessionOf = async (agencyId: string) => {
  const row = (await db.query("SELECT id FROM users WHERE agency_id=$1 AND role='master_agency' ORDER BY id LIMIT 1", [agencyId])).rows[0];
  assert.ok(row, "precondition: the DMC has an admin user");
  await db.query("UPDATE users SET force_password_change=false WHERE id=$1", [row.id]);
  return issueSession({ sub: row.id, role: "master_agency", agencyId, ver: 0 }, process.env.SESSION_SECRET!);
};

/** Opens a DMC and takes it through O1…O5 until the panel is open; returns its id and its session. */
const openApprovedDmc = async (name: string, email: string) => {
  const opened = await req("/api/operator/dmcs", admin, "POST", { name, adminEmail: email, packageId });
  assert.equal(opened.status, 201, "precondition: O1 opens the DMC");
  const id = opened.body.id as string;
  const dmc = await dmcSessionOf(id);

  assert.equal((await req(`/api/operator/dmcs/${id}/contracts`, admin, "POST", v1)).status, 201, "precondition: contract v1");
  assert.equal((await req(`/api/operator/dmcs/${id}/contracts/1/sign`, admin, "POST", {})).status, 201, "precondition: operator signature");
  assert.equal((await req("/api/dmc/contracts/1/sign", dmc, "POST", { accept: true, language: "tr" })).status, 201, "precondition: DMC signature");

  for (const type of DOC_TYPES) {
    const up = await req(`/api/operator/dmcs/${id}/documents`, admin, "POST", { type });
    assert.equal(up.status, 201, `precondition: upload ${type}`);
    assert.equal((await req(`/api/operator/dmcs/${id}/documents/${up.body.id}/approve`, admin, "POST")).status, 200,
      `precondition: approve ${type}`);
  }
  assert.equal((await req(`/api/operator/dmcs/${id}/approve`, admin, "POST")).status, 200, "precondition: admin approval");
  return { id, dmc };
};

const gates = async (id: string) =>
  (await db.query(
    `SELECT contract_signed_bed4book, contract_signed_dmc, documents_approved, admin_approved, panel_open
       FROM dmc_onboarding WHERE agency_id=$1`, [id])).rows[0];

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
  await db.query("TRUNCATE dmc_contracts, dmc_onboarding, dmc_signatures, dmc_documents, audit_logs, agencies, users, packages CASCADE");
  packageId = randomUUID();
  agencyId = randomUUID();
  peerId = randomUUID();
  await db.query("INSERT INTO packages(id,name) VALUES($1,'Standard')", [packageId]);
  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'Acme','master')", [agencyId]);
  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'Peer','master')", [peerId]);
  const adminId = randomUUID(), peerUserId = randomUUID();
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id,force_password_change) VALUES($1,$2,'x','system_admin',NULL,false)", [adminId, adminId + "@test.local"]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id,force_password_change) VALUES($1,$2,'x','master_agency',$3,false)", [peerUserId, peerUserId + "@test.local", peerId]);
  const secret = process.env.SESSION_SECRET!;
  admin = issueSession({ sub: adminId, role: "system_admin", agencyId: null, ver: 0 }, secret);
  peer = issueSession({ sub: peerUserId, role: "master_agency", agencyId: peerId, ver: 0 }, secret);
});

const amended = { ...v1, services: ["Hotel"], currencies: ["USD"], endsOn: "2027-06-30" };

test("S1-045a an approved DMC contract is amended without a second signature and the panel stays open", { skip }, async () => {
  const { id, dmc } = await openApprovedDmc("Acme Ops", "ops@acme.example");
  const before = await gates(id);
  assert.equal(before.panel_open, true, "precondition: the panel is open after approval");

  const patch = await req(`/api/operator/dmcs/${id}/contracts`, admin, "PATCH", amended);
  assert.equal(patch.status, 200);
  assert.equal(patch.body.version, 2, "the amendment is a new version");
  assert.deepEqual([...patch.body.services].sort(), ["Hotel"]);
  assert.deepEqual([...patch.body.currencies].sort(), ["USD"]);
  assert.equal(patch.body.endsOn, "2027-06-30");

  // v1 is untouched, so the version the DMC accepted still reads as accepted.
  const versions = await req(`/api/operator/dmcs/${id}/contracts`, admin);
  assert.equal(versions.body.length, 2);
  const one = versions.body.find((c: any) => c.version === 1);
  assert.deepEqual([...one.services].sort(), ["Hotel", "Transfer"]);
  assert.equal(one.endsOn, "2026-12-31");

  // No second signature: both gate flags and the open panel survive the amendment.
  const after = await gates(id);
  assert.equal(after.contract_signed_bed4book, true, "the operator signature is not revoked");
  assert.equal(after.contract_signed_dmc, true, "the DMC signature is not revoked");
  assert.equal(after.panel_open, true, "the panel stays open (S1.5 acceptance: no re-signature)");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM dmc_signatures WHERE agency_id=$1", [id])).rows[0].n, 2,
    "no extra signature rows were invented");

  // The DMC sees the amended contract.
  const seen = await req("/api/dmc/contracts/current", dmc);
  assert.equal(seen.status, 200);
  assert.equal(seen.body.contract.version, 2);
  assert.equal(seen.body.contract.endsOn, "2027-06-30");
});

test("S1-045b the amendment is recorded in the operator audit with before and after", { skip }, async () => {
  const { id } = await openApprovedDmc("Acme Audit", "audit@acme.example");
  assert.equal((await req(`/api/operator/dmcs/${id}/contracts`, admin, "PATCH", amended)).status, 200);

  const rows = (await db.query(
    "SELECT action, before, after FROM audit_logs WHERE target_agency_id=$1 AND action='dmc.contract.updated'", [id])).rows;
  assert.equal(rows.length, 1, "one audit row for the amendment");
  assert.equal(rows[0].before.version, 1);
  assert.deepEqual([...rows[0].before.services].sort(), ["Hotel", "Transfer"]);
  assert.equal(rows[0].before.endsOn, "2026-12-31");
  assert.equal(rows[0].after.version, 2);
  assert.deepEqual([...rows[0].after.services].sort(), ["Hotel"]);
  assert.equal(rows[0].after.endsOn, "2027-06-30");
});

test("S1-045c only the approving operator amends an approved DMC, and only after approval", { skip }, async () => {
  const { id, dmc } = await openApprovedDmc("Acme Guards", "guards@acme.example");

  assert.equal((await req(`/api/operator/dmcs/${id}/contracts`, dmc, "PATCH", amended)).status, 403,
    "the DMC cannot amend its own contract");
  assert.equal((await req(`/api/operator/dmcs/${id}/contracts`, peer, "PATCH", amended)).status, 404,
    "a peer DMC is the same 404 as an unknown id");
  assert.equal((await req(`/api/operator/dmcs/${id}/contracts`, null, "PATCH", amended)).status, 401,
    "an anonymous caller is refused");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM dmc_contracts WHERE agency_id=$1", [id])).rows[0].n, 1,
    "a refused amendment creates no version");

  // Before approval the panel path is the plain POST: an amendment of an unapproved DMC is refused.
  const fresh = await req("/api/operator/dmcs", admin, "POST", { name: "Fresh", adminEmail: "fresh@acme.example", packageId });
  const freshId = fresh.body.id as string;
  assert.equal((await req(`/api/operator/dmcs/${freshId}/contracts`, admin, "POST", v1)).status, 201);
  const early = await req(`/api/operator/dmcs/${freshId}/contracts`, admin, "PATCH", amended);
  assert.equal(early.status, 409);
  assert.equal(early.body.error, "CONTRACT_NOT_APPROVED");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM dmc_contracts WHERE agency_id=$1", [freshId])).rows[0].n, 1,
    "the refused early amendment is not stored");
});
