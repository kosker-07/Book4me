// S1-047 / O6 — the DMC → sub-agency onboarding chain (S1.5 step 8).
// The parent DMC runs the same chain for its own child: parent signature, child signature, the four
// documents, then the parent's own admin approval. Until every gate is green the child's panel stays
// CLOSED. A suspended parent closes its children, and another DMC always gets the same 404.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { hashPassword, issueSession } from "../../server/security";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "subagency-onboarding-secret-32-ch";

let db: Pool, server: any, base: string;
let parentId: string, peerId: string;
let parentUserId: string;
let parentToken: string, peerToken: string, adminToken: string;
let subId: string, subEmail: string;
const SUB_PASSWORD = "sub-agency-password-123";

const req = async (path: string, token: string, method = "GET", body?: unknown) => {
  const r = await fetch(base + path, { method, headers: { "content-type": "application/json", "x-requested-with": "bed4book", authorization: "Bearer " + token }, body: body === undefined ? undefined : JSON.stringify(body) });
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
  await db.query("TRUNCATE dmc_onboarding, dmc_contracts, dmc_signatures, dmc_documents, login_attempts, agencies, users, audit_logs CASCADE");
  parentId = randomUUID(); peerId = randomUUID();
  const peerUserId = randomUUID(), adminUserId = randomUUID();
  parentUserId = randomUUID();
  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'Parent DMC','master')", [parentId]);
  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'Peer DMC','master')", [peerId]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'master_agency',$4)",
    [parentUserId, parentUserId + "@test.local", hashPassword("parent-password-123"), parentId]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'master_agency',$4)",
    [peerUserId, peerUserId + "@test.local", hashPassword("peer-password-123"), peerId]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'system_admin',NULL)",
    [adminUserId, adminUserId + "@test.local", hashPassword("admin-password-123")]);
  const secret = process.env.SESSION_SECRET!;
  parentToken = issueSession({ sub: parentUserId, role: "master_agency", agencyId: parentId, ver: 0 }, secret);
  peerToken = issueSession({ sub: peerUserId, role: "master_agency", agencyId: peerId, ver: 0 }, secret);
  adminToken = issueSession({ sub: adminUserId, role: "system_admin", agencyId: null, ver: 0 }, secret);
  subId = ""; subEmail = "sub-" + randomUUID() + "@test.local";
});

/** The parent opens a child through the existing sub-agency route, now with an admin e-mail. */
const createSub = async () => {
  const created = await req("/api/dmc/subagencies", parentToken, "POST", { name: "Child Travel", adminEmail: subEmail });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  subId = created.body.id as string;
  return subId;
};

/** A sub_agency user for the child, created by the parent (existing /api/admin/users route). */
const createSubUser = async (id: string) => {
  const created = await req("/api/admin/users", parentToken, "POST",
    { email: subEmail, password: SUB_PASSWORD, role: "sub_agency", agencyId: id });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  return issueSession({ sub: created.body.id, role: "sub_agency", agencyId: id, ver: 0 }, process.env.SESSION_SECRET!);
};

const onboarding = async (id: string, token = parentToken) => {
  const r = await req("/api/operator/dmcs/" + id, token);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
};

/** The parent signs its side of version 1. */
const parentSign = async (id: string) =>
  req("/api/operator/dmcs/" + id + "/contracts/1/sign", parentToken, "POST", {});

/** The child's admin accepts the same version in a chosen language. */
const subSign = async (version: number, token: string) =>
  req("/api/dmc/contracts/" + version + "/sign", token, "POST", { accept: true, language: "en" });

const DOCUMENT_TYPES = ["signed_contract", "company_info", "tax_certificate", "bank_info"];

/** The parent uploads the four documents into the child's file and approves every slot. */
const completeDocuments = async (id: string) => {
  for (const type of DOCUMENT_TYPES) {
    const uploaded = await req("/api/operator/dmcs/" + id + "/documents", parentToken, "POST", { type, fileRef: type + ".pdf" });
    assert.equal(uploaded.status, 201, JSON.stringify(uploaded.body));
    const approved = await req("/api/operator/dmcs/" + id + "/documents/" + uploaded.body.id + "/approve", parentToken, "POST");
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
  }
};

// --- S1-047a1: created closed ----------------------------------------------------------------

test("S1-047a1 a sub-agency is created CLOSED and cannot reach the panel", { skip }, async () => {
  const id = await createSub();

  const state = await onboarding(id);
  assert.equal(state.panel_open, false);
  assert.equal(state.contract_signed_bed4book, false);
  assert.equal(state.contract_signed_dmc, false);
  assert.equal(Number(state.documents_approved), 0);
  assert.equal(state.admin_approved, false);

  // The platform operator still sees the child and its closed state.
  const asOperator = await onboarding(id, adminToken);
  assert.equal(asOperator.panel_open, false);
  assert.equal(asOperator.admin_email, subEmail);

  const token = await createSubUser(id);
  const panel = await req("/api/agency/bookings", token);
  assert.equal(panel.status, 403);
  assert.deepEqual(panel.body, { error: "DMC_PANEL_CLOSED" });
});

// --- S1-047a2: the parent cannot open the panel before the gates ------------------------------

test("S1-047a2 the parent approval is refused while a gate is missing", { skip }, async () => {
  const id = await createSub();
  const token = await createSubUser(id);

  const refused = await req("/api/operator/dmcs/" + id + "/approve", parentToken, "POST");
  assert.equal(refused.status, 409);
  assert.deepEqual(refused.body, { error: "ONBOARDING_GATES_INCOMPLETE" });
  assert.equal((await onboarding(id)).panel_open, false);
  assert.equal((await req("/api/agency/bookings", token)).status, 403);
});

// --- S1-047a3: the full chain opens the child panel ------------------------------------------

test("S1-047a3 parent signature + child signature + four documents + parent approval open the panel", { skip }, async () => {
  const id = await createSub();
  const token = await createSubUser(id);

  const contract = await req("/api/operator/dmcs/" + id + "/contracts", parentToken, "POST",
    { startsOn: "2026-01-01", endsOn: "2026-12-31", services: ["Hotel", "Transfer"], currencies: ["EUR", "TRY"] });
  assert.equal(contract.status, 201, JSON.stringify(contract.body));
  assert.equal(contract.body.version, 1);

  const signedParent = await parentSign(id);
  assert.equal(signedParent.status, 201, JSON.stringify(signedParent.body));
  assert.equal((await onboarding(id)).contract_signed_bed4book, true);
  assert.equal((await req("/api/agency/bookings", token)).status, 403);

  const signedSub = await subSign(1, token);
  assert.equal(signedSub.status, 201, JSON.stringify(signedSub.body));
  assert.equal((await onboarding(id)).contract_signed_dmc, true);

  await completeDocuments(id);
  assert.equal(Number((await onboarding(id)).documents_approved), 4);
  assert.equal((await req("/api/agency/bookings", token)).status, 403);

  const approved = await req("/api/operator/dmcs/" + id + "/approve", parentToken, "POST");
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  const state = await onboarding(id);
  assert.equal(state.admin_approved, true);
  assert.equal(state.panel_open, true);

  const panel = await req("/api/agency/bookings", token);
  assert.equal(panel.status, 200, JSON.stringify(panel.body));
});

test("S1-047a3b a second signature on either side is refused", { skip }, async () => {
  const id = await createSub();
  const token = await createSubUser(id);
  const contract = await req("/api/operator/dmcs/" + id + "/contracts", parentToken, "POST",
    { startsOn: "2026-01-01", endsOn: "2026-12-31", services: ["Hotel"], currencies: ["EUR"] });
  assert.equal(contract.status, 201);

  assert.equal((await parentSign(id)).status, 201);
  const again = await parentSign(id);
  assert.equal(again.status, 409);
  assert.deepEqual(again.body, { error: "ALREADY_SIGNED" });

  assert.equal((await subSign(1, token)).status, 201);
  const subAgain = await subSign(1, token);
  assert.equal(subAgain.status, 409);
  assert.deepEqual(subAgain.body, { error: "ALREADY_SIGNED" });
});

test("S1-047a3c the child cannot sign before the parent", { skip }, async () => {
  const id = await createSub();
  const token = await createSubUser(id);
  const contract = await req("/api/operator/dmcs/" + id + "/contracts", parentToken, "POST",
    { startsOn: "2026-01-01", endsOn: "2026-12-31", services: ["Hotel"], currencies: ["EUR"] });
  assert.equal(contract.status, 201);

  const early = await subSign(1, token);
  assert.equal(early.status, 409);
  assert.deepEqual(early.body, { error: "BED4BOOK_SIGNATURE_REQUIRED" });
});

// --- S1-047a6: the child uploads its own four documents --------------------------------------

test("S1-047a6 the child uploads its own four documents and the parent still decides", { skip }, async () => {
  const id = await createSub();
  const token = await createSubUser(id);

  for (const type of DOCUMENT_TYPES) {
    const uploaded = await req("/api/operator/dmcs/" + id + "/documents", token, "POST", { type, fileRef: type + ".pdf" });
    assert.equal(uploaded.status, 201, JSON.stringify(uploaded.body));
    assert.equal(uploaded.body.agencyId, id);
    assert.equal(uploaded.body.type, type);
    assert.equal(uploaded.body.status, "pending");
  }
  assert.equal(Number((await onboarding(id)).documents_approved), 0);

  const docs = (await db.query("SELECT id FROM dmc_documents WHERE agency_id=$1", [id])).rows;
  assert.equal(docs.length, 4);
  for (const doc of docs) {
    const approved = await req("/api/operator/dmcs/" + id + "/documents/" + doc.id + "/approve", parentToken, "POST");
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
  }
  assert.equal(Number((await onboarding(id)).documents_approved), 4);

  // The child never uploads into another file: its parent is the same 404 as a missing id.
  const toParent = await req("/api/operator/dmcs/" + parentId + "/documents", token, "POST", { type: "company_info" });
  assert.equal(toParent.status, 404);
  assert.deepEqual(toParent.body, { error: "NOT_FOUND" });
});

// --- S1-047a4: tenant isolation on every parent-side child route ------------------------------

test("S1-047a4 another DMC gets the same 404 on every child onboarding route", { skip }, async () => {
  const id = await createSub();
  const missing = randomUUID();

  const pairs: Array<[string, string, unknown?]> = [
    ["/api/operator/dmcs/", ""],
    ["/api/operator/dmcs/", "/contracts"],
    ["/api/operator/dmcs/", "/documents"],
    ["/api/operator/dmcs/", "/approve"]
  ];
  for (const [prefix, suffix, body] of pairs) {
    const method = suffix === "" ? "GET" : "POST";
    const foreign = await req(prefix + id + suffix, peerToken, method, body);
    const absent = await req(prefix + missing + suffix, peerToken, method, body);
    assert.equal(foreign.status, 404, prefix + suffix);
    assert.deepEqual(foreign, absent, prefix + suffix);
    assert.deepEqual(foreign.body, { error: "NOT_FOUND" });
  }

  const foreignDoc = await req("/api/operator/dmcs/" + id + "/documents", peerToken, "POST", { type: "company_info" });
  assert.equal(foreignDoc.status, 404);
});

// --- S1-047a5: a suspended parent closes its children ----------------------------------------

test("S1-047a5 suspending the parent revokes the child session and resume does not open its panel", { skip }, async () => {
  const id = await createSub();
  const token = await createSubUser(id);

  const suspended = await req("/api/admin/agencies/" + parentId + "/suspend", adminToken, "POST", { reason: "Contract ended" });
  assert.equal(suspended.status, 200, JSON.stringify(suspended.body));

  const revoked = await req("/api/agency/bookings", token);
  assert.equal(revoked.status, 403);
  assert.deepEqual(revoked.body, { error: "SUSPENDED" });

  const login = await req("/api/auth/login", "", "POST", { email: subEmail, password: SUB_PASSWORD });
  assert.equal(login.status, 403);
  assert.deepEqual(login.body, { error: "SUSPENDED" });

  const resumed = await req("/api/admin/agencies/" + parentId + "/resume", adminToken, "POST");
  assert.equal(resumed.status, 200);

  const subUser = (await db.query("SELECT id, token_version FROM users WHERE email=$1", [subEmail])).rows[0];
  assert.ok(subUser, "the child user survives suspension and resume");
  assert.ok(subUser.token_version > 0, "suspension bumped the child user's token version");
  // Suspension revoked the parent's own sessions too (S1-046 G6), so the parent signs in again.
  const parentVer = (await db.query("SELECT token_version FROM users WHERE id=$1", [parentUserId])).rows[0].token_version;
  parentToken = issueSession({ sub: parentUserId, role: "master_agency", agencyId: parentId, ver: parentVer }, process.env.SESSION_SECRET!);
  const fresh = await req("/api/dmc/subagencies/" + id, parentToken);
  assert.equal(fresh.status, 200);
  const sub = issueSession({ sub: subUser.id, role: "sub_agency", agencyId: id, ver: subUser.token_version }, process.env.SESSION_SECRET!);
  const stillClosed = await req("/api/agency/bookings", sub);
  assert.equal(stillClosed.status, 403);
  assert.deepEqual(stillClosed.body, { error: "DMC_PANEL_CLOSED" });
});
