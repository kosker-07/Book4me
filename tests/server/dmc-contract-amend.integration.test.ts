// S1-045 — after approval the contract scope, currencies and term are amended without a new signature.
// The amendment changes the version that is already signed in place, so both signatures stay valid and
// the panel stays open (S1.5 rule 6). A DMC that is not approved yet has no such path: it creates a new
// version and must sign it again (S1-042c).
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { issueSession } from "../../server/security";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "contract-amend-integration-secret-32";

let db: Pool, server: any, base: string;
let admin: string, operatorOfOther: string, dmcId: string, adminUserId: string, contractId: string;

const req = async (path: string, token: string, method = "GET", body?: unknown) => {
  const r = await fetch(base + path, { method, headers: { "content-type": "application/json", "x-requested-with": "bed4book", authorization: "Bearer " + token }, body: body === undefined ? undefined : JSON.stringify(body) });
  const raw = await r.text();
  const json = (r.headers.get("content-type") || "").includes("application/json");
  return { status: r.status, body: json && raw ? JSON.parse(raw) : null };
};

const contract = (over: Record<string, unknown> = {}) => ({
  startsOn: "2026-01-01", endsOn: "2026-12-31",
  services: ["Hotel", "Transfer"], currencies: ["EUR"], ...over
});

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
  await db.query("TRUNCATE dmc_onboarding, dmc_contracts, dmc_signatures, transfer_contracts, audit_logs, agencies, users CASCADE");
  dmcId = randomUUID();
  adminUserId = randomUUID();
  const otherOperatorId = randomUUID();
  await db.query("INSERT INTO agencies(id,name,type,contract_services) VALUES($1,'Reviewed DMC','master','{hotel,transfer}')", [dmcId]);
  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'Other DMC','master')", [otherOperatorId]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','system_admin',NULL)", [adminUserId, adminUserId + "@test.local"]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','master_agency',$3)", [dmcId, dmcId + "@test.local", dmcId]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','master_agency',$3)", [otherOperatorId, otherOperatorId + "@test.local", otherOperatorId]);
  await db.query("INSERT INTO dmc_onboarding(agency_id,admin_email,subdomain,contract_signed_bed4book,contract_signed_dmc,documents_approved,admin_approved,panel_open) VALUES($1,'a@dmc.example','reviewed-dmc',true,true,4,true,true)", [dmcId]);
  contractId = randomUUID();
  await db.query(
    "INSERT INTO dmc_contracts(id,agency_id,version,starts_on,ends_on,services,currencies) VALUES($1,$2,1,'2026-01-01','2026-12-31','{Hotel,Transfer}','{EUR}')", [contractId, dmcId]);
  await db.query("INSERT INTO dmc_signatures(id,agency_id,contract_id,side,signer_user_id,accepted) VALUES($1,$2,$3,'bed4book',$4,true)", [randomUUID(), dmcId, contractId, adminUserId]);
  await db.query("INSERT INTO dmc_signatures(id,agency_id,contract_id,side,signer_user_id,accepted) VALUES($1,$2,$3,'dmc',$4,true)", [randomUUID(), dmcId, contractId, dmcId]);
  const secret = process.env.SESSION_SECRET!;
  admin = issueSession({ sub: adminUserId, role: "system_admin", agencyId: null, ver: 0 }, secret);
  operatorOfOther = issueSession({ sub: otherOperatorId, role: "master_agency", agencyId: otherOperatorId, ver: 0 }, secret);
});

test("S1-045a an approved contract is amended in place: no new version, signatures and panel untouched, audited", { skip }, async () => {
  const r = await req(`/api/operator/dmcs/${dmcId}/contract`, admin, "PATCH", contract({ endsOn: "2027-06-30", services: ["Hotel", "Transfer", "Tour"], currencies: ["EUR", "USD"] }));
  assert.equal(r.status, 200);
  assert.equal(r.body.id, contractId);
  assert.equal(r.body.version, 1);
  assert.equal(r.body.endsOn, "2027-06-30");
  assert.deepEqual(r.body.services, ["Hotel", "Transfer", "Tour"]);
  assert.deepEqual(r.body.currencies, ["EUR", "USD"]);

  const versions = await db.query("SELECT version FROM dmc_contracts WHERE agency_id=$1 ORDER BY version", [dmcId]);
  assert.deepEqual(versions.rows.map(v => v.version), [1], "an amendment never appends a version");

  const signatures = await db.query("SELECT side FROM dmc_signatures WHERE contract_id=$1 ORDER BY side", [contractId]);
  assert.deepEqual(signatures.rows.map(s => s.side), ["bed4book", "dmc"], "both signatures stay on the amended contract");

  const onboarding = (await db.query("SELECT * FROM dmc_onboarding WHERE agency_id=$1", [dmcId])).rows[0];
  assert.equal(onboarding.contract_signed_bed4book, true);
  assert.equal(onboarding.contract_signed_dmc, true);
  assert.equal(onboarding.panel_open, true, "an amendment must not close the panel");

  const audit = (await db.query("SELECT action, before, after FROM audit_logs WHERE entity_id=$1 AND action='dmc.contract.amended'", [contractId])).rows;
  assert.equal(audit.length, 1);
  assert.deepEqual(audit[0].before.services, ["Hotel", "Transfer"]);
  assert.deepEqual(audit[0].after.services, ["Hotel", "Transfer", "Tour"]);
  assert.equal(audit[0].after.endsOn, "2027-06-30");
});

test("S1-045b narrowing the scope is effective at once and closes the dropped service", { skip }, async () => {
  assert.equal((await req(`/api/operator/dmcs/${dmcId}/contract`, admin, "PATCH", contract({ services: ["Hotel"] }))).status, 200);

  const contractRow = (await db.query("SELECT services FROM dmc_contracts WHERE id=$1", [contractId])).rows[0];
  assert.deepEqual(contractRow.services, ["Hotel"], "the signed version carries the narrowed scope");
  const agency = (await db.query("SELECT contract_services FROM agencies WHERE id=$1", [dmcId])).rows[0];
  assert.deepEqual(agency.contract_services, ["hotel"], "the contracted services follow the amendment");

  // The transfer contract route lives on the transfer-operations branch (#943); pin its refusal when present.
  const probe = await req(`/api/admin/transfers/contracts?ownerAgencyId=${dmcId}`, admin, "POST", { code: "TR-A" });
  if (probe.status === 404 && probe.body === null) {
    console.log("S1-045b: /api/admin/transfers/contracts is not on this branch — extend the pin when #943 merges");
    return;
  }
  assert.equal(probe.status, 403);
  assert.equal(probe.body.error, "TRANSFER_SCOPE_MISSING");
});

test("S1-045c a DMC that is not approved has no amendment path; a new version still needs both signatures", { skip }, async () => {
  await db.query("UPDATE dmc_onboarding SET admin_approved=false, panel_open=false WHERE agency_id=$1", [dmcId]);
  const refused = await req(`/api/operator/dmcs/${dmcId}/contract`, admin, "PATCH", contract({ endsOn: "2027-06-30" }));
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error, "CONTRACT_NOT_APPROVED");

  const unchanged = (await db.query("SELECT ends_on FROM dmc_contracts WHERE id=$1", [contractId])).rows[0];
  assert.equal(String(unchanged.ends_on).slice(0, 10), "2026-12-31");

  const saved = await req(`/api/operator/dmcs/${dmcId}/contracts`, admin, "POST", contract({ endsOn: "2027-06-30" }));
  assert.equal(saved.status, 201);
  assert.equal(saved.body.version, 2);
  const gates = (await db.query("SELECT contract_signed_bed4book, contract_signed_dmc FROM dmc_onboarding WHERE agency_id=$1", [dmcId])).rows[0];
  assert.equal(gates.contract_signed_bed4book, false, "v2 starts unsigned (S1-042c)");
  assert.equal(gates.contract_signed_dmc, false);
});

test("S1-045 only an approver amends: a peer DMC is refused", { skip }, async () => {
  const r = await req(`/api/operator/dmcs/${dmcId}/contract`, operatorOfOther, "PATCH", contract());
  assert.equal(r.status, 404);
  assert.equal(r.body.error, "NOT_FOUND");
});
