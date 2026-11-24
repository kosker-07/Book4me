// S1-041 — the DMC contract: term, service scope, allowed currencies, extra terms, payment terms,
// versioned (S1.5 step 2). Saving a contract opens nothing: the panel stays closed until the
// signatures, documents and admin approval of O3/O4/O5.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { issueSession } from "../../server/security";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "contract-integration-secret-32-chars";

let db: Pool, server: any, base: string;
let admin: string, dmc: string, packageId: string;

const req = async (path: string, role: string, method = "GET", body?: unknown) => {
  const r = await fetch(base + path, { method, headers: { "content-type": "application/json", "x-requested-with": "bed4book", authorization: "Bearer " + role }, body: body === undefined ? undefined : JSON.stringify(body) });
  const raw = await r.text();
  return { status: r.status, body: raw ? JSON.parse(raw) : null };
};

/** opens a DMC through O1 and returns its id */
const openDmc = async (name: string, email: string) => {
  const r = await req("/api/operator/dmcs", admin, "POST", { name, adminEmail: email, packageId });
  assert.equal(r.status, 201, "precondition: O1 opens the DMC");
  return r.body.id as string;
};

const validContract = {
  startsOn: "2026-01-01",
  endsOn: "2026-12-31",
  services: ["Hotel", "Transfer"],
  currencies: ["EUR", "TRY"],
  extraTerms: "Cancellation 48h",
  paymentTerms: "Net 30"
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
  await db.query("TRUNCATE dmc_contracts, dmc_onboarding, agencies, users, packages CASCADE");
  const adminId = randomUUID(), dmcId = randomUUID();
  packageId = randomUUID();
  await db.query("INSERT INTO packages(id,name) VALUES($1,'Standard')", [packageId]);
  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'Existing DMC','master')", [dmcId]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','system_admin',NULL)", [adminId, adminId + "@test.local"]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','master_agency',$3)", [dmcId, dmcId + "@test.local", dmcId]);
  const secret = process.env.SESSION_SECRET!;
  admin = issueSession({ sub: adminId, role: "system_admin", agencyId: null, ver: 0 }, secret);
  dmc = issueSession({ sub: dmcId, role: "master_agency", agencyId: dmcId, ver: 0 }, secret);
});

test("S1-041a the operator saves a contract and it is stored as v1 with an audit trail, the panel stays closed", { skip }, async () => {
  const agencyId = await openDmc("Contract DMC", "admin@contract.example");

  const saved = await req(`/api/operator/dmcs/${agencyId}/contracts`, admin, "POST", validContract);
  assert.equal(saved.status, 201);
  assert.equal(saved.body.version, 1);
  assert.equal(saved.body.startsOn, "2026-01-01");
  assert.equal(saved.body.endsOn, "2026-12-31");
  assert.deepEqual([...saved.body.services].sort(), ["Hotel", "Transfer"]);
  assert.deepEqual([...saved.body.currencies].sort(), ["EUR", "TRY"]);
  assert.equal(saved.body.extraTerms, "Cancellation 48h");
  assert.equal(saved.body.paymentTerms, "Net 30");

  const row = (await db.query("SELECT * FROM dmc_contracts WHERE agency_id=$1", [agencyId])).rows[0];
  assert.equal(row.version, 1);
  assert.deepEqual(row.services.slice().sort(), ["Hotel", "Transfer"]);

  // S1.5 step 2 is a contract, not an access gate: saving it must not open the panel.
  const onb = (await db.query("SELECT panel_open FROM dmc_onboarding WHERE agency_id=$1", [agencyId])).rows[0];
  assert.equal(onb.panel_open, false, "O2 opens nothing");

  const audit = await db.query("SELECT action, before, after FROM audit_logs WHERE entity_id=$1 ORDER BY id", [saved.body.id]);
  assert.equal(audit.rows.length, 1);
  assert.equal(audit.rows[0].action, "dmc.contract.saved");
  assert.equal(audit.rows[0].before, null);
  assert.equal(audit.rows[0].after.version, 1);
  assert.deepEqual(audit.rows[0].after.services.slice().sort(), ["Hotel", "Transfer"]);
});

test("S1-041b an invalid contract is refused with 400 and nothing is stored", { skip }, async () => {
  const agencyId = await openDmc("Invalid DMC", "admin@invalid.example");
  const path = `/api/operator/dmcs/${agencyId}/contracts`;

  const cases: Array<[string, Record<string, unknown>]> = [
    ["end before start", { ...validContract, startsOn: "2026-12-31", endsOn: "2026-01-01" }],
    ["end equals start", { ...validContract, endsOn: validContract.startsOn }],
    ["scope outside the four services", { ...validContract, services: ["Hotel", "CarRental"] }],
    ["scope with an unknown service only", { ...validContract, services: ["Spa"] }],
    ["empty scope", { ...validContract, services: [] }],
    ["empty currency list", { ...validContract, currencies: [] }],
    ["unknown currency", { ...validContract, currencies: ["XYZ"] }]
  ];
  for (const [label, body] of cases) {
    const r = await req(path, admin, "POST", body);
    assert.equal(r.status, 400, label);
    assert.equal(r.body.error, "INVALID_INPUT", label);
  }

  assert.equal((await db.query("SELECT count(*)::int AS n FROM dmc_contracts WHERE agency_id=$1", [agencyId])).rows[0].n, 0,
    "a refused contract leaves no row behind");
});

test("S1-041c only the operator (or the target's parent DMC) writes a contract; a peer DMC and an anonymous caller are refused", { skip }, async () => {
  const agencyId = await openDmc("Guarded DMC", "admin@guarded.example");

  // A DMC user and a foreign actor are refused. A peer DMC gets the same 404 as an unknown id (S1-047:
  // only the platform operator or the target DMC's parent may write).
  const byDmc = await req(`/api/operator/dmcs/${agencyId}/contracts`, dmc, "POST", validContract);
  assert.equal(byDmc.status, 404);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM dmc_contracts")).rows[0].n, 0);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM audit_logs WHERE action='dmc.contract.saved'")).rows[0].n, 0,
    "a refused write leaves no audit row");

  // An anonymous caller is refused too, and an unknown DMC is the same 404 as a malformed id.
  assert.equal((await req(`/api/operator/dmcs/${agencyId}/contracts`, "", "POST", validContract)).status, 401);
  assert.equal((await req(`/api/operator/dmcs/${randomUUID()}/contracts`, admin, "POST", validContract)).status, 404);
});

test("S1-041d saving again creates v2 and v1 stays readable, so a signature can reference a version", { skip }, async () => {
  const agencyId = await openDmc("Versioned DMC", "admin@versioned.example");
  const path = `/api/operator/dmcs/${agencyId}/contracts`;

  const v1 = await req(path, admin, "POST", validContract);
  assert.equal(v1.status, 201);
  assert.equal(v1.body.version, 1);

  const v2 = await req(path, admin, "POST", { ...validContract, services: ["Hotel", "Transfer", "Tour"], currencies: ["EUR"] });
  assert.equal(v2.status, 201);
  assert.equal(v2.body.version, 2);
  assert.notEqual(v2.body.id, v1.body.id, "each version is its own immutable row");

  const v1again = await req(`/api/operator/dmcs/${agencyId}/contracts/1`, admin);
  assert.equal(v1again.status, 200);
  assert.deepEqual([...v1again.body.currencies].sort(), ["EUR", "TRY"], "v1 keeps its own terms");

  const list = await req(`/api/operator/dmcs/${agencyId}/contracts`, admin);
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.map((c: any) => c.version), [2, 1]);

  const audit = await db.query("SELECT action, before, after FROM audit_logs WHERE action='dmc.contract.saved' ORDER BY id");
  assert.equal(audit.rows.length, 2);
  assert.equal(audit.rows[1].before.version, 1, "the second save records what it replaced");
  assert.equal(audit.rows[1].after.version, 2);
});

// S1-062: the contract the DMC reads must state the credit chain it signs (operator -> DMC, DMC -> its own
// sub-agencies) and must keep the wording of the version that was signed. A blanket "no credit" clause
// contradicts S1.4 and must not be what the panel shows.
test("S1-062b credit-chain payment terms round-trip verbatim and v1 keeps its own terms after v2", { skip }, async () => {
  const agencyId = await openDmc("Credit-chain DMC", "admin@creditchain.example");
  const path = `/api/operator/dmcs/${agencyId}/contracts`;
  const chain = [
    "BED4BOOK grants this DMC credit of EUR 5000.00, 30 days net.",
    "The DMC may extend credit to its own sub-agencies up to EUR 2000.00 each; the DMC carries that risk.",
    "BED4BOOK does not grant credit to sub-agencies."
  ].join(" ");

  const v1 = await req(path, admin, "POST", { ...validContract, paymentTerms: chain });
  assert.equal(v1.status, 201);
  assert.equal(v1.body.paymentTerms, chain, "the operator's wording is stored verbatim");

  // What the DMC reads before signing is the same wording, not a summary.
  const officerId = (await db.query("SELECT id FROM users WHERE agency_id=$1 AND role='master_agency'", [agencyId])).rows[0].id;
  await db.query("UPDATE users SET force_password_change=false WHERE id=$1", [officerId]);
  const officer = await issueSession({ sub: officerId, role: "master_agency", agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  const dmcRead = await req("/api/dmc/contracts/current", officer);
  assert.equal(dmcRead.status, 200);
  assert.equal(dmcRead.body.contract.version, 1);
  assert.equal(dmcRead.body.contract.paymentTerms, chain);

  const v2terms = "BED4BOOK grants this DMC credit of EUR 8000.00, 45 days net. Sub-agency credit is at the DMC's discretion.";
  const v2 = await req(path, admin, "POST", { ...validContract, paymentTerms: v2terms });
  assert.equal(v2.status, 201);
  assert.equal(v2.body.version, 2);

  const v1again = await req(`/api/operator/dmcs/${agencyId}/contracts/1`, admin);
  assert.equal(v1again.body.paymentTerms, chain, "v1 keeps the terms that were signed, v2 cannot rewrite them");
  assert.equal((await req("/api/dmc/contracts/current", officer)).body.contract.paymentTerms, v2terms, "the DMC reads the current version");
});
