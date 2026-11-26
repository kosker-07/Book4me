// S1-042 — the two signatures (S1.5 step 3): the BED4BOOK officer signs, then the DMC officer reads
// the contract in the language they choose, ticks the acceptance box and signs. Signer, time and the
// accepted contract version are auditable. Neither signature opens the panel: the four documents
// (O4) and the operator admin approval (O5) are still missing.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { issueSession } from "../../server/security";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "signatures-integration-secret-32-chars";

let db: Pool, server: any, base: string;
let admin: string, dmc: string, packageId: string, dmcAdminId: string;

const req = async (path: string, role: string, method = "GET", body?: unknown) => {
  const r = await fetch(base + path, { method, headers: { "content-type": "application/json", "x-requested-with": "bed4book", authorization: "Bearer " + role }, body: body === undefined ? undefined : JSON.stringify(body) });
  const raw = await r.text();
  const isJson = (r.headers.get("content-type") || "").includes("application/json");
  return { status: r.status, body: raw && isJson ? JSON.parse(raw) : null };
};

const contract = {
  startsOn: "2026-01-01", endsOn: "2026-12-31",
  services: ["Hotel", "Transfer"], currencies: ["EUR"], extraTerms: null, paymentTerms: "Net 30"
};

/** opens a DMC (O1) and saves contract v1 (O2); returns {agencyId, contractId} */
const openWithContract = async (name: string, email: string) => {
  const opened = await req("/api/operator/dmcs", admin, "POST", { name, adminEmail: email, packageId });
  assert.equal(opened.status, 201);
  dmcAdminId = opened.body.adminUserId;
  const saved = await req(`/api/operator/dmcs/${opened.body.id}/contracts`, admin, "POST", contract);
  assert.equal(saved.status, 201);
  return { agencyId: opened.body.id as string, contractId: saved.body.id as string };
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
  await db.query("TRUNCATE dmc_signatures, dmc_contracts, dmc_onboarding, agencies, users, packages CASCADE");
  const adminId = randomUUID(), otherAgencyId = randomUUID();
  packageId = randomUUID();
  await db.query("INSERT INTO packages(id,name) VALUES($1,'Standard')", [packageId]);
  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'Other DMC','master')", [otherAgencyId]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','system_admin',NULL)", [adminId, adminId + "@test.local"]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','master_agency',$3)", [otherAgencyId, otherAgencyId + "@test.local", otherAgencyId]);
  const secret = process.env.SESSION_SECRET!;
  admin = issueSession({ sub: adminId, role: "system_admin", agencyId: null, ver: 0 }, secret);
  dmc = issueSession({ sub: otherAgencyId, role: "master_agency", agencyId: otherAgencyId, ver: 0 }, secret);
});

/** the DMC-side session of the DMC that was just opened, with the forced password change cleared */
const dmcSessionOf = async (agencyId: string, userId = dmcAdminId) => {
  await db.query("UPDATE users SET force_password_change=false WHERE id=$1", [userId]);
  return issueSession({ sub: userId, role: "master_agency", agencyId, ver: 0 }, process.env.SESSION_SECRET!);
};

/** a sub-agency user under the given DMC: same tenant chain, but a non-admin agency role */
const subAgencySession = async (parentAgencyId: string, name: string) => {
  const subId = randomUUID();
  await db.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,$2,'sub',$3)", [subId, name, parentAgencyId]);
  const userId = randomUUID();
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','sub_agency',$3)",
    [userId, userId + "@test.local", subId]);
  return issueSession({ sub: userId, role: "sub_agency", agencyId: subId, ver: 0 }, process.env.SESSION_SECRET!);
};

test("S1-042a the BED4BOOK officer signs v1: signer, time and version are recorded, the panel stays CLOSED", { skip }, async () => {
  const { agencyId, contractId } = await openWithContract("Signing DMC", "admin@signing.example");

  const signed = await req(`/api/operator/dmcs/${agencyId}/contracts/1/sign`, admin, "POST", {});
  assert.equal(signed.status, 201);
  assert.equal(signed.body.side, "bed4book");
  assert.equal(signed.body.contractId, contractId);
  assert.equal(signed.body.version, 1);
  assert.ok(signed.body.signedAt, "time is recorded");
  assert.ok(signed.body.signerUserId, "signer is recorded");

  const row = (await db.query("SELECT * FROM dmc_signatures WHERE agency_id=$1", [agencyId])).rows[0];
  assert.equal(row.side, "bed4book");
  assert.equal(row.contract_id, contractId, "the signature points at the contract version row");
  assert.equal(row.signer_user_id, signed.body.signerUserId);
  assert.ok(row.signed_at instanceof Date);

  // The operator's signature is one of three gates; documents (O4) and admin approval (O5) are missing.
  const onb = (await db.query("SELECT contract_signed_bed4book, contract_signed_dmc, panel_open FROM dmc_onboarding WHERE agency_id=$1", [agencyId])).rows[0];
  assert.equal(onb.contract_signed_bed4book, true, "the operator gate is now satisfied");
  assert.equal(onb.contract_signed_dmc, false);
  assert.equal(onb.panel_open, false, "O3 must not open the panel");

  const session = await dmcSessionOf(agencyId);
  assert.equal((await req("/api/dmc/subagencies", session)).body.error, "DMC_PANEL_CLOSED");

  const audit = await db.query("SELECT action, after FROM audit_logs WHERE action='dmc.contract.signed' ORDER BY id");
  assert.equal(audit.rows.length, 1);
  assert.equal(audit.rows[0].after.side, "bed4book");
  assert.equal(audit.rows[0].after.version, 1);
});

test("S1-042b after the operator, the DMC officer accepts in their chosen language; a missing box is refused", { skip }, async () => {
  const { agencyId, contractId } = await openWithContract("Accepting DMC", "admin@accepting.example");
  const session = await dmcSessionOf(agencyId);
  const path = `/api/dmc/contracts/1/sign`;

  // The DMC cannot accept before the BED4BOOK side has signed the same version.
  const premature = await req(path, session, "POST", { accept: true, language: "tr" });
  assert.equal(premature.status, 409);
  assert.equal(premature.body.error, "BED4BOOK_SIGNATURE_REQUIRED");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM dmc_signatures WHERE side='dmc'")).rows[0].n, 0);

  assert.equal((await req(`/api/operator/dmcs/${agencyId}/contracts/1/sign`, admin, "POST", {})).status, 201);

  // The acceptance box is the signature: absent, false or a language outside the supported set is refused.
  for (const [label, body] of [
    ["missing accept", { language: "tr" }],
    ["accept false", { accept: false, language: "tr" }],
    ["accept as string", { accept: "true", language: "tr" }],
    ["no language", { accept: true }],
    ["unknown language", { accept: true, language: "fr" }]
  ] as Array<[string, Record<string, unknown>]>) {
    const refused = await req(path, session, "POST", body);
    assert.equal(refused.status, 400, label);
    assert.equal(refused.body.error, "INVALID_INPUT", label);
  }
  assert.equal((await db.query("SELECT count(*)::int AS n FROM dmc_signatures WHERE side='dmc'")).rows[0].n, 0,
    "a refused acceptance leaves no signature row");

  const accepted = await req(path, session, "POST", { accept: true, language: "tr" });
  assert.equal(accepted.status, 201);
  assert.equal(accepted.body.side, "dmc");
  assert.equal(accepted.body.language, "tr", "the language the signatory chose to read in");
  assert.equal(accepted.body.accepted, true);
  assert.equal(accepted.body.version, 1);
  assert.equal(accepted.body.contractId, contractId);
  assert.ok(accepted.body.signedAt);

  const onb = (await db.query("SELECT contract_signed_bed4book, contract_signed_dmc, documents_approved, admin_approved, panel_open FROM dmc_onboarding WHERE agency_id=$1", [agencyId])).rows[0];
  assert.equal(onb.contract_signed_bed4book, true);
  assert.equal(onb.contract_signed_dmc, true);
  assert.equal(onb.documents_approved, 0);
  assert.equal(onb.panel_open, false, "both signatures still do not open the panel");

  // One signature per side per version: a second acceptance is refused, and the first is preserved.
  const again = await req(path, session, "POST", { accept: true, language: "en" });
  assert.equal(again.status, 409);
  assert.equal((await db.query("SELECT language FROM dmc_signatures WHERE side='dmc'")).rows[0].language, "tr");
});

test("S1-042d concurrent contract saves get distinct consecutive versions — no spurious 409, no 500, no duplicate version", { skip }, async () => {
  const opened = await req("/api/operator/dmcs", admin, "POST", { name: "Racing DMC", adminEmail: "admin@racing.example", packageId });
  assert.equal(opened.status, 201);
  const agencyId = opened.body.id as string;

  // A held, uncommitted v1 forces every parallel save to line up on the same "next version" at the
  // same instant: each computes MAX(version)+1 from the same snapshot, and the unique index makes
  // them serialize. Without a robust retry the losers re-collide and one gives up with a 409. The
  // decoy is committed mid-flight so the saves resume on a partially advanced version chain.
  const decoy = await db.connect();
  try {
    await decoy.query("BEGIN");
    await decoy.query(
      `INSERT INTO dmc_contracts(id, agency_id, version, starts_on, ends_on, services, currencies)
       VALUES($1,$2,1,'2026-01-01','2026-12-31',ARRAY['Hotel']::text[],ARRAY['EUR']::text[])`, [randomUUID(), agencyId]);

    const N = 6;
    const pending = Promise.all(Array.from({ length: N }, (_, i) =>
      req(`/api/operator/dmcs/${agencyId}/contracts`, admin, "POST", { ...contract, currencies: i % 2 ? ["EUR"] : ["EUR", "TRY"] })));
    await new Promise(r => setTimeout(r, 400));
    await decoy.query("COMMIT");
    const results = await pending;

    assert.deepEqual(results.map(r => r.status), Array(N).fill(201),
      "every save succeeds, no spurious 409: " + JSON.stringify(results.map(r => [r.status, r.body])));
    const saved = results.map(r => r.body.version).sort((a, b) => a - b);
    assert.deepEqual(saved, [2, 3, 4, 5, 6, 7], "the decoy takes v1; the saves take v2..v7, each used once");
    const rows = (await db.query("SELECT version FROM dmc_contracts WHERE agency_id=$1 ORDER BY version", [agencyId])).rows;
    assert.deepEqual(rows.map((r: any) => r.version), [1, 2, 3, 4, 5, 6, 7]);
  } finally { decoy.release(); }
});

test("S1-042e the signing exemption is narrow: a closed DMC reaches only the acceptance endpoint", { skip }, async () => {
  const { agencyId } = await openWithContract("Narrow DMC", "admin@narrow.example");
  assert.equal((await req(`/api/operator/dmcs/${agencyId}/contracts/1/sign`, admin, "POST", {})).status, 201);
  const session = await dmcSessionOf(agencyId);

  // The acceptance endpoint is reachable while closed ...
  const sign = await req("/api/dmc/contracts/1/sign", session, "POST", { accept: true, language: "en" });
  assert.equal(sign.status, 201);

  // ... but every other DMC endpoint is still gated, and the panel is still closed after signing.
  for (const p of ["/api/dmc/subagencies", "/api/dmc/subagencies/x", "/api/dmc/contracts/1/sign/extra"]) {
    const r = await req(p, session, "GET");
    assert.ok(r.status === 403 || r.status === 404, p + " stayed gated");
  }
  assert.equal((await req("/api/me", session)).body.error, "DMC_PANEL_CLOSED");
  // A path under the same prefix that is not the signing endpoint gets no exemption: the gate (or the
  // absence of a route) answers, never a 2xx.
  const nearMiss = await req("/api/dmc/contracts/1/other", session);
  assert.ok(nearMiss.status === 403 || nearMiss.status === 404, "near miss not exempted: " + nearMiss.status);
  assert.equal((await db.query("SELECT panel_open FROM dmc_onboarding WHERE agency_id=$1", [agencyId])).rows[0].panel_open, false);
});

test("S1-042c a new contract version needs its own signatures; old ones stay on v1 and a non-operator cannot sign for BED4BOOK", { skip }, async () => {
  const { agencyId, contractId } = await openWithContract("Versioned Signing", "admin@vsigning.example");
  assert.equal((await req(`/api/operator/dmcs/${agencyId}/contracts/1/sign`, admin, "POST", {})).status, 201);
  const session = await dmcSessionOf(agencyId);
  assert.equal((await req(`/api/dmc/contracts/1/sign`, session, "POST", { accept: true, language: "ar" })).status, 201);

  // Only the platform operator, or the target's parent DMC, signs the BED4BOOK side (S1.5 step 3, S1-047).
  const byDmc = await req(`/api/operator/dmcs/${agencyId}/contracts/1/sign`, session, "POST", {});
  assert.equal(byDmc.status, 403);
  const foreign = await req(`/api/operator/dmcs/${agencyId}/contracts/1/sign`, dmc, "POST", {});
  assert.equal(foreign.status, 404, "a peer DMC cannot see the DMC it targets");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM dmc_signatures WHERE side='bed4book'")).rows[0].n, 1,
    "a refused signature adds nothing");

  // v2 is a different contract: v1's signatures must not move onto it.
  const v2 = await req(`/api/operator/dmcs/${agencyId}/contracts`, admin, "POST", { ...contract, currencies: ["EUR", "TRY"] });
  assert.equal(v2.status, 201);
  assert.equal(v2.body.version, 2);

  // Saving v2 alone must drop the gates: v1 was signed by both sides, v2 by nobody (S1-042c).
  const gatesAfterSave = (await db.query(
    "SELECT contract_signed_bed4book, contract_signed_dmc, panel_open FROM dmc_onboarding WHERE agency_id=$1", [agencyId])).rows[0];
  assert.equal(gatesAfterSave.contract_signed_bed4book, false, "an unsigned v2 must not inherit v1's BED4BOOK signature");
  assert.equal(gatesAfterSave.contract_signed_dmc, false, "an unsigned v2 must not inherit v1's DMC signature");
  assert.equal(gatesAfterSave.panel_open, false);

  const signatureList = await req(`/api/operator/dmcs/${agencyId}/signatures`, admin);
  assert.equal(signatureList.status, 200);
  assert.equal(signatureList.body.length, 2);
  for (const s of signatureList.body) {
    assert.equal(s.contractId, contractId, "every existing signature still points at v1");
    assert.equal(s.version, 1);
  }

  // v2 has no signatures of its own, and the panel gate reflects the signed version, not "any version".
  assert.equal((await req(`/api/operator/dmcs/${agencyId}/contracts/2/sign`, admin, "POST", {})).status, 201);
  const onb = (await db.query("SELECT contract_signed_dmc, panel_open FROM dmc_onboarding WHERE agency_id=$1", [agencyId])).rows[0];
  assert.equal(onb.contract_signed_dmc, false, "signing v2 does not carry v1's DMC signature forward");
  assert.equal(onb.panel_open, false);

  const afterV2 = await req(`/api/operator/dmcs/${agencyId}/signatures`, admin);
  assert.equal(afterV2.body.filter((s: any) => s.version === 1).length, 2, "v1 keeps both signatures");
  assert.equal(afterV2.body.filter((s: any) => s.version === 2).length, 1);
});

test("S1-042f a signature that collides with a concurrently committed one is 409 ALREADY_SIGNED, never 500", { skip }, async () => {
  const { agencyId, contractId } = await openWithContract("Double Sign DMC", "admin@doublesign.example");
  const path = `/api/operator/dmcs/${agencyId}/contracts/1/sign`;

  // A real double-click: five requests at once. Exactly one wins.
  const N = 5;
  const results = await Promise.all(Array.from({ length: N }, () => req(path, admin, "POST", {})));
  const created = results.filter(r => r.status === 201);
  const conflicts = results.filter(r => r.status === 409);
  assert.equal(created.length, 1, "exactly one signature wins: " + JSON.stringify(results.map(r => [r.status, r.body])));
  assert.equal(conflicts.length, N - 1);
  for (const c of conflicts) assert.equal(c.body.error, "ALREADY_SIGNED", "losers say ALREADY_SIGNED, not INVALID_REQUEST");
  assert.equal(results.filter(r => r.status >= 500).length, 0, "never a 500");

  // The race where the loser's existence check runs BEFORE the winner commits — this is the case the
  // row lock cannot cover and the unique constraint must, so pin it deterministically: another
  // transaction holds the winning row open, invisible to the route's SELECT until it commits.
  await db.query("DELETE FROM dmc_signatures WHERE contract_id=$1", [contractId]);
  await db.query("DELETE FROM dmc_signatures WHERE agency_id=$1", [agencyId]);
  const other = await db.connect();
  try {
    await other.query("BEGIN");
    await other.query(
      "INSERT INTO dmc_signatures(id, agency_id, contract_id, side, signer_user_id, accepted) VALUES($1,$2,$3,'bed4book',$4,true)",
      [randomUUID(), agencyId, contractId, dmcAdminId]);
    // The request blocks on the row lock then sees the committed row; when the lock is released the
    // insert would collide. Either way it must never be a 500.
    const blocked = req(path, admin, "POST", {});
    await new Promise(r => setTimeout(r, 300));
    await other.query("COMMIT");
    const raced = await blocked;
    assert.ok(raced.status === 409 || raced.status === 201, "race resolves without a 500: " + JSON.stringify(raced));
    if (raced.status === 409) assert.equal(raced.body.error, "ALREADY_SIGNED");
  } finally { other.release(); }

  const rows = (await db.query("SELECT count(*)::int AS n FROM dmc_signatures WHERE contract_id=$1 AND side='bed4book'", [contractId])).rows[0].n;
  assert.equal(rows, 1, "the unique constraint held: still exactly one bed4book signature");
});

// S1-042g: the DMC officer must be able to READ the contract they are about to sign, in a language of
// their choosing, while the panel is still closed. Read-only: it opens nothing.
test("S1-042g a closed-panel DMC reads its own latest contract and both signature slots", { skip }, async () => {
  const { agencyId, contractId } = await openWithContract("Reading DMC", "admin@reading.example");
  const session = await dmcSessionOf(agencyId);

  // v1 is saved; the BED4BOOK side has already signed it.
  assert.equal((await req(`/api/operator/dmcs/${agencyId}/contracts/1/sign`, admin, "POST", {})).status, 201);

  const current = await req("/api/dmc/contracts/current", session);
  assert.equal(current.status, 200);
  assert.equal(current.body.contract.id, contractId, "the latest version");
  assert.equal(current.body.contract.version, 1);
  assert.equal(current.body.contract.agencyId, agencyId, "own agency only");
  assert.deepEqual(current.body.contract.services, ["Hotel", "Transfer"]);
  assert.deepEqual(current.body.contract.currencies, ["EUR"]);
  assert.equal(current.body.signatures.bed4book.side, "bed4book");
  assert.equal(current.body.signatures.bed4book.contractId, contractId);
  assert.equal(current.body.signatures.bed4book.version, 1);
  assert.equal(current.body.signatures.dmc, null, "the DMC has not signed yet");
  assert.deepEqual(current.body.languages, ["en", "tr", "ar", "ru"], "every supported reading language");

  // Reading is a gate of onboarding, not the opening: the panel stays closed.
  assert.equal((await db.query("SELECT panel_open FROM dmc_onboarding WHERE agency_id=$1", [agencyId])).rows[0].panel_open, false);

  // A new version is what the DMC must sign next, so both slots start empty even though v1 was signed.
  const v2 = await req(`/api/operator/dmcs/${agencyId}/contracts`, admin, "POST", { ...contract, currencies: ["EUR", "TRY"] });
  assert.equal(v2.status, 201);
  assert.equal(v2.body.version, 2);
  const afterV2 = await req("/api/dmc/contracts/current", session);
  assert.equal(afterV2.status, 200);
  assert.equal(afterV2.body.contract.id, v2.body.id);
  assert.equal(afterV2.body.contract.version, 2);
  assert.equal(afterV2.body.signatures.bed4book, null, "v1's signature does not carry over");
  assert.equal(afterV2.body.signatures.dmc, null);
  assert.deepEqual(afterV2.body.languages, ["en", "tr", "ar", "ru"]);
});

test("S1-042g the contract read stays reachable when the contract is out of term, like signing", { skip }, async () => {
  const opened = await req("/api/operator/dmcs", admin, "POST", { name: "Expired DMC", adminEmail: "admin@expired.example", packageId });
  assert.equal(opened.status, 201);
  const agencyId = opened.body.id as string;
  // The only contract window is in the past, so the session reports contractOutOfTerm.
  const past = await req(`/api/operator/dmcs/${agencyId}/contracts`, admin, "POST",
    { startsOn: "2020-01-01", endsOn: "2020-12-31", services: ["Hotel"], currencies: ["EUR"], extraTerms: null, paymentTerms: null });
  assert.equal(past.status, 201);
  const session = await dmcSessionOf(agencyId, opened.body.adminUserId);

  const current = await req("/api/dmc/contracts/current", session);
  assert.equal(current.status, 200, "the reader must reach the contract while out of term");
  assert.equal(current.body.contract.version, 1);
  assert.equal(current.body.signatures.bed4book, null);
  assert.equal(current.body.signatures.dmc, null);

  // Everything else is still refused for an out-of-term DMC.
  const gated = await req("/api/dmc/subagencies", session);
  assert.equal(gated.status, 403);
  assert.equal(gated.body.error, "DMC_CONTRACT_OUT_OF_TERM");
});

// S1-042h: the read is tenant-scoped and never widens access. A DMC sees only its own contract; another
// tenant, a sub-agency user, a non-admin user and an anonymous caller get no data.
test("S1-042h the contract read is tenant-scoped and never leaks another DMC's contract", { skip }, async () => {
  const victim = await openWithContract("Victim DMC", "admin@victim.example");
  const victimSession = await dmcSessionOf(victim.agencyId);
  assert.equal((await req(`/api/operator/dmcs/${victim.agencyId}/contracts/1/sign`, admin, "POST", {})).status, 201);

  // Another DMC's admin reads its OWN contract, never the victim's.
  const other = await openWithContract("Other DMC", "admin@otherdmc.example");
  const otherSession = await dmcSessionOf(other.agencyId);
  assert.equal((await req(`/api/operator/dmcs/${other.agencyId}/contracts/1/sign`, admin, "POST", {})).status, 201);
  const otherRead = await req("/api/dmc/contracts/current", otherSession);
  assert.equal(otherRead.status, 200);
  assert.equal(otherRead.body.contract.agencyId, other.agencyId);
  assert.notEqual(otherRead.body.contract.agencyId, victim.agencyId, "never the other tenant's contract");
  assert.equal(otherRead.body.signatures.bed4book.contractId, other.contractId);
  assert.notEqual(otherRead.body.signatures.bed4book.contractId, victim.contractId);

  // A DMC admin whose agency has no onboarding row gets no contract at all.
  const noOnboarding = await req("/api/dmc/contracts/current", dmc);
  assert.equal(noOnboarding.status, 404);
  assert.equal(noOnboarding.body.error, "NOT_FOUND");

  // A sub-agency user under the victim DMC is a non-admin tenant user: refused before any data is read.
  const subUnderVictim = await subAgencySession(victim.agencyId, "Victim Child");
  const subRead = await req("/api/dmc/contracts/current", subUnderVictim);
  assert.ok(subRead.status === 401 || subRead.status === 403, "sub-agency refused: " + subRead.status);
  assert.equal(subRead.body?.contract, undefined);

  // A non-admin user of another DMC is refused the same way.
  const subOther = await subAgencySession(other.agencyId, "Other Child");
  const nonAdminRead = await req("/api/dmc/contracts/current", subOther);
  assert.ok(nonAdminRead.status === 401 || nonAdminRead.status === 403, "non-admin DMC user refused: " + nonAdminRead.status);
  assert.equal(nonAdminRead.body?.contract, undefined);

  // No token at all.
  const anonymous = await fetch(base + "/api/dmc/contracts/current");
  assert.equal(anonymous.status, 401);

  // The read exemption is narrow: the victim admin still cannot reach any other DMC endpoint while closed.
  const victimRead = await req("/api/dmc/contracts/current", victimSession);
  assert.equal(victimRead.status, 200);
  assert.equal(victimRead.body.contract.agencyId, victim.agencyId);
  const panelClosed = await req("/api/dmc/subagencies", victimSession);
  assert.equal(panelClosed.status, 403);
  assert.equal(panelClosed.body.error, "DMC_PANEL_CLOSED");
  const notTheRead = await req("/api/dmc/contracts/1", victimSession);
  assert.ok(notTheRead.status === 403 || notTheRead.status === 404, "/api/dmc/contracts/1 is not exempted: " + notTheRead.status);
  assert.equal(notTheRead.body?.contract, undefined);
});
