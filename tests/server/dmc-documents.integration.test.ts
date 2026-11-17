// S1-043 — the four DMC documents (S1.5 step 4): each is approved or rejected separately, a rejection
// needs a reason, and a rejected document can be re-uploaded. O4 never opens the panel.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { issueSession } from "../../server/security";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "documents-integration-secret-32ch";

const TYPES = ["signed_contract", "company_info", "tax_certificate", "bank_info"];

let db: Pool, server: any, base: string;
let admin: string, dmc: string, agencyId: string, otherAgencyId: string;

const req = async (path: string, role: string, method = "GET", body?: unknown) => {
  const r = await fetch(base + path, { method, headers: { "content-type": "application/json", "x-requested-with": "bed4book", authorization: "Bearer " + role }, body: body === undefined ? undefined : JSON.stringify(body) });
  const raw = await r.text();
  return { status: r.status, body: raw ? JSON.parse(raw) : null };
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
  await db.query("TRUNCATE dmc_documents, dmc_onboarding, agencies, users CASCADE");
  const adminId = randomUUID();
  agencyId = randomUUID();
  otherAgencyId = randomUUID();
  const dmcId = randomUUID(), otherId = randomUUID();
  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'Acme','master')", [agencyId]);
  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'Other','master')", [otherAgencyId]);
  await db.query("INSERT INTO dmc_onboarding(agency_id,admin_email,subdomain) VALUES($1,'a@acme.example','acme')", [agencyId]);
  await db.query("INSERT INTO dmc_onboarding(agency_id,admin_email,subdomain) VALUES($1,'a@other.example','other')", [otherAgencyId]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','system_admin',NULL)", [adminId, adminId + "@test.local"]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','master_agency',$3)", [dmcId, dmcId + "@test.local", agencyId]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','master_agency',$3)", [otherId, otherId + "@test.local", otherAgencyId]);
  const secret = process.env.SESSION_SECRET!;
  admin = issueSession({ sub: adminId, role: "system_admin", agencyId: null, ver: 0 }, secret);
  dmc = issueSession({ sub: dmcId, role: "master_agency", agencyId, ver: 0 }, secret);
});

const upload = (type: unknown, role = admin, agency = agencyId) =>
  req(`/api/operator/dmcs/${agency}/documents`, role, "POST", { type });
const decide = (docId: string, action: "approve" | "reject", body: unknown = {}, role = admin) =>
  req(`/api/operator/dmcs/${agencyId}/documents/${docId}/${action}`, role, "POST", body);

test("S1-043a the four document types are uploaded as pending; an unknown type is refused", { skip }, async () => {
  for (const type of TYPES) {
    const r = await upload(type);
    assert.equal(r.status, 201, `upload ${type}`);
    assert.equal(r.body.type, type);
    assert.equal(r.body.status, "pending");
    assert.equal(r.body.reason, null);
  }

  const rows = (await db.query("SELECT type,status,reason FROM dmc_documents WHERE agency_id=$1 ORDER BY type", [agencyId])).rows;
  assert.equal(rows.length, 4);
  assert.deepEqual(rows.map(r => r.type).sort(), [...TYPES].sort());
  assert.ok(rows.every(r => r.status === "pending" && r.reason === null));

  // An unknown type is refused and changes nothing.
  const bad = await upload("passport");
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error, "INVALID_INPUT");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM dmc_documents WHERE agency_id=$1", [agencyId])).rows[0].n, 4);

  // Uploading never approves anything and never opens the panel.
  const gate = (await db.query("SELECT documents_approved,panel_open FROM dmc_onboarding WHERE agency_id=$1", [agencyId])).rows[0];
  assert.equal(gate.documents_approved, 0);
  assert.equal(gate.panel_open, false);
});

test("S1-043b a rejection needs a reason and touches only that document", { skip }, async () => {
  const ids: Record<string, string> = {};
  for (const type of TYPES) ids[type] = (await upload(type)).body.id;

  const noReason = await decide(ids.company_info, "reject", {});
  assert.equal(noReason.status, 400);
  const blank = await decide(ids.company_info, "reject", { reason: "   " });
  assert.equal(blank.status, 400);
  assert.equal((await db.query("SELECT status FROM dmc_documents WHERE id=$1", [ids.company_info])).rows[0].status, "pending");

  const rejected = await decide(ids.company_info, "reject", { reason: "Tax number does not match" });
  assert.equal(rejected.status, 200);
  assert.equal(rejected.body.status, "rejected");
  assert.equal(rejected.body.reason, "Tax number does not match");

  // Only that document changed; the other three are still pending and nothing is counted.
  const rows = (await db.query("SELECT type,status FROM dmc_documents WHERE agency_id=$1 ORDER BY type", [agencyId])).rows;
  assert.equal(rows.filter(r => r.status === "rejected").length, 1);
  assert.equal(rows.filter(r => r.status === "pending").length, 3);
  assert.equal((await db.query("SELECT documents_approved FROM dmc_onboarding WHERE agency_id=$1", [agencyId])).rows[0].documents_approved, 0);

  const audit = await db.query("SELECT action,entity_id FROM audit_logs WHERE entity_id = ANY($1) AND action LIKE 'dmc.document%' ORDER BY id", [[...Object.values(ids)]]);
  assert.deepEqual(audit.rows.map(r => r.action), ["dmc.document.rejected"]);
  assert.equal(audit.rows[0].entity_id, ids.company_info);

  // Approval of a pending document is recorded; four approvals fill the gate but still do not open the panel.
  for (const type of ["signed_contract", "tax_certificate", "bank_info"]) {
    assert.equal((await decide(ids[type], "approve")).body.status, "approved");
  }
  assert.equal((await decide(ids.company_info, "approve")).status, 200);
  const gate = (await db.query("SELECT documents_approved,panel_open FROM dmc_onboarding WHERE agency_id=$1", [agencyId])).rows[0];
  assert.equal(gate.documents_approved, 4);
  assert.equal(gate.panel_open, false, "O4 must never open the panel");
});

test("S1-043c a rejected document can be re-uploaded; the panel stays closed; only the operator decides", { skip }, async () => {
  const id = (await upload("tax_certificate")).body.id;
  await decide(id, "reject", { reason: "Unreadable scan" });

  // The DMC re-uploads its own document: back to pending, reason cleared, still the same four slots.
  const again = await upload("tax_certificate", dmc);
  assert.equal(again.status, 201);
  assert.equal(again.body.id, id);
  assert.equal(again.body.status, "pending");
  assert.equal(again.body.reason, null);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM dmc_documents WHERE agency_id=$1", [agencyId])).rows[0].n, 1);

  const gate = (await db.query("SELECT documents_approved,panel_open FROM dmc_onboarding WHERE agency_id=$1", [agencyId])).rows[0];
  assert.equal(gate.documents_approved, 0);
  assert.equal(gate.panel_open, false);

  // A DMC cannot approve or reject its own or anyone else's document.
  assert.equal((await decide(id, "approve", {}, dmc)).status, 403);
  assert.equal((await decide(id, "reject", { reason: "x" }, dmc)).status, 403);
  assert.equal((await db.query("SELECT status FROM dmc_documents WHERE id=$1", [id])).rows[0].status, "pending");

  // A DMC cannot upload into another DMC's onboarding file.
  assert.equal((await upload("company_info", dmc, otherAgencyId)).status, 403);
});
