// O1 (S1-040): operator opens a DMC. Server-only in this slice — no UI.
//
// S1.5 step 1: the operator supplies company name, admin e-mail and package. The standard address is
// <slug>.bed4book.com. Creating the account does NOT grant panel access.
// S1.5 step 5: the panel stays CLOSED until two signatures, four approved documents and the operator
// admin approval. This slice creates the DMC and its admin user in the closed state; O2..O5 fill the gates.
// O2 (S1-041): the contract — term, service scope, allowed currencies, extra terms, payment terms —
// stored as immutable versions. Saving a contract opens nothing.

import { Router } from "express";
import { randomUUID } from "node:crypto";
import { pool, withTransaction } from "./db";
import { authenticate, roles, httpError, audit, uuidParam, type AuthedRequest } from "./http";
import { h, rowJson } from "./admin-routes";
import { hashPassword } from "./security";
import { UUID_RE } from "./validation";
import { loadFreshRates } from "./fx";

export const onboardingRouter = Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;
const RESERVED_SUBDOMAINS = new Set(["app", "www", "api", "admin", "static", "mail", "cdn"]);

const trimmed = (v: unknown, max: number) => (typeof v === "string" && v.trim().length > 0 && v.trim().length <= max ? v.trim() : null);

/** derived from the company name: "Acme Travel GmbH" -> "acme-travel-gmbh" */
const slugify = (name: string) =>
  name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 63).replace(/-+$/g, "");

/** A child of the caller's DMC: an alt acente whose parent is the caller (S1-047). */
const isOwnChild = async (parentId: string, id: string) =>
  (await pool.query("SELECT 1 FROM agencies WHERE id=$1 AND type='sub' AND parent_agency_id=$2", [id, parentId])).rowCount === 1;

/**
 * The platform operator reaches every DMC; a DMC reaches only itself (when allowed) and its own
 * children. A peer gets the same 404 as an unknown id, so it cannot probe for existing children.
 */
async function requireVisibleDmc(req: AuthedRequest, id: string, allowSelf: boolean) {
  if (req.auth!.role === "system_admin") return;
  if (allowSelf && id === req.auth!.agencyId) return;
  if (!(await isOwnChild(req.auth!.agencyId!, id))) throw httpError(404, "NOT_FOUND");
}

/** The parent DMC is the approver of its children, never of itself (S1-047). */
async function requireApprover(req: AuthedRequest, id: string) {
  if (req.auth!.role === "system_admin") return;
  if (id === req.auth!.agencyId) throw httpError(403, "FORBIDDEN");
  await requireVisibleDmc(req, id, false);
}

/** A DMC acting for a child only: its own file is 403, a peer or an unknown id is the same 404. */
async function requireOwnChild(req: AuthedRequest, id: string) {
  if (req.auth!.role === "system_admin") return;
  if (id === req.auth!.agencyId) throw httpError(403, "FORBIDDEN");
  if (!(await isOwnChild(req.auth!.agencyId!, id))) throw httpError(404, "NOT_FOUND");
}

// Operator only: creating a DMC is the platform operator's action (S1.5 step 1, S1-040).
onboardingRouter.post("/api/operator/dmcs", authenticate, roles("system_admin"), h(async (req, res) => {
  const b = req.body || {};
  const name = trimmed(b.name, 200);
  const adminEmail = trimmed(b.adminEmail, 254);
  const packageId = b.packageId;

  const fields: Record<string, string> = {};
  if (!name) fields.name = "REQUIRED";
  if (!adminEmail || !EMAIL_RE.test(adminEmail)) fields.adminEmail = "REQUIRED_VALID_EMAIL";
  if (typeof packageId !== "string" || !UUID_RE.test(packageId)) fields.packageId = "REQUIRED";
  // An explicit subdomain may be supplied; otherwise it is derived from the name.
  const requested = b.subdomain === undefined ? null : trimmed(b.subdomain, 63);
  if (b.subdomain !== undefined && (!requested || !SLUG_RE.test(requested) || RESERVED_SUBDOMAINS.has(requested)))
    fields.subdomain = "INVALID_SUBDOMAIN";
  if (Object.keys(fields).length) throw httpError(400, "INVALID_INPUT", { fields });

  const agencyId = randomUUID();
  const userId = randomUUID();
  const result = await withTransaction(async client => {
    const pkg = await client.query("SELECT id FROM packages WHERE id=$1", [packageId]);
    if (!pkg.rows[0]) throw httpError(400, "INVALID_PACKAGE");

    const subdomain = requested ?? slugify(name!);
    if (!subdomain || !SLUG_RE.test(subdomain) || RESERVED_SUBDOMAINS.has(subdomain))
      throw httpError(400, "INVALID_SUBDOMAIN", { fields: { subdomain: "INVALID_SUBDOMAIN" } });

    const dupEmail = await client.query("SELECT 1 FROM users WHERE lower(email)=lower($1)", [adminEmail]);
    if (dupEmail.rowCount) throw httpError(409, "EMAIL_ALREADY_EXISTS");
    const dupDomain = await client.query("SELECT 1 FROM dmc_onboarding WHERE subdomain=$1", [subdomain]);
    if (dupDomain.rowCount) throw httpError(409, "SUBDOMAIN_TAKEN");

    await client.query("INSERT INTO agencies(id,name,type,package_id) VALUES($1,$2,'master',$3)", [agencyId, name, packageId]);
    // The admin account is created with a random password: the operator never invents or sees one,
    // and the first sign-in must go through the password reset chain (F5).
    await client.query(
      "INSERT INTO users(id,email,password_hash,role,agency_id,force_password_change) VALUES($1,$2,$3,'master_agency',$4,true)",
      [userId, adminEmail!.toLowerCase(), hashPassword(randomUUID() + randomUUID()), agencyId]);
    // Closed by default: every gate false, panel_open false.
    await client.query("INSERT INTO dmc_onboarding(agency_id,admin_email,subdomain) VALUES($1,$2,$3)",
      [agencyId, adminEmail!.toLowerCase(), subdomain]);

    await audit(client, req.auth!.sub, agencyId, "dmc.opened", "agency", agencyId,
      { targetAgencyId: agencyId, after: await rowJson(client, "agencies", agencyId) });
    await audit(client, req.auth!.sub, agencyId, "user.created", "user", userId,
      { targetAgencyId: agencyId, after: await rowJson(client, "users", userId) });
    return { subdomain };
  });

  res.status(201).json({
    id: agencyId,
    name,
    adminEmail: adminEmail!.toLowerCase(),
    adminUserId: userId,
    packageId,
    subdomain: result.subdomain,
    address: result.subdomain + ".bed4book.com",
    panelOpen: false
  });
}));

// ---------------------------------------------------------------------------
// O2 (S1-041): the contract. Server-only, operator-write.
//
// S1.5 step 2 fixes the five parts: term, service scope, allowed currencies, extra terms and payment
// terms. Scope is a subset of the four services the spec names. Contracts are versioned because S1-042
// requires a signature to name the version it accepted, so an accepted v1 must stay readable forever.
// ---------------------------------------------------------------------------

const SERVICES = ["Hotel", "Transfer", "Flight", "Tour"] as const;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const contractJson = (r: any) => ({
  id: r.id,
  agencyId: r.agency_id,
  version: r.version,
  startsOn: r.starts_on instanceof Date ? r.starts_on.toISOString().slice(0, 10) : String(r.starts_on),
  endsOn: r.ends_on instanceof Date ? r.ends_on.toISOString().slice(0, 10) : String(r.ends_on),
  services: r.services,
  currencies: r.currencies,
  extraTerms: r.extra_terms,
  paymentTerms: r.payment_terms,
  createdAt: r.created_at
});

/** Validates the five contract parts; returns the normalised values or throws INVALID_INPUT. */
async function readContract(client: { query: (q: string, p?: any[]) => Promise<any> }, b: any) {
  const fields: Record<string, string> = {};
  const startsOn = typeof b.startsOn === "string" && DATE_RE.test(b.startsOn) ? b.startsOn : null;
  const endsOn = typeof b.endsOn === "string" && DATE_RE.test(b.endsOn) ? b.endsOn : null;
  if (!startsOn) fields.startsOn = "REQUIRED_DATE";
  if (!endsOn) fields.endsOn = "REQUIRED_DATE";
  if (startsOn && endsOn && !(startsOn < endsOn)) fields.endsOn = "MUST_BE_AFTER_START";

  const rawServices = Array.isArray(b.services) ? b.services : null;
  const services = rawServices && rawServices.every((s: unknown) => typeof s === "string") ? [...new Set(rawServices as string[])] : null;
  if (!services || services.length === 0) fields.services = "REQUIRED";
  else if (services.some((s: string) => !(SERVICES as readonly string[]).includes(s))) fields.services = "UNKNOWN_SERVICE";

  const rawCurrencies = Array.isArray(b.currencies) ? b.currencies : null;
  const currencies = rawCurrencies && rawCurrencies.every((c: unknown) => typeof c === "string")
    ? [...new Set((rawCurrencies as string[]).map(c => c.toUpperCase()))] : null;
  if (!currencies || currencies.length === 0) fields.currencies = "REQUIRED";
  else {
    const known = await client.query("SELECT code FROM currencies WHERE code = ANY($1)", [currencies]);
    if (known.rowCount !== currencies.length) fields.currencies = "UNKNOWN_CURRENCY";
  }

  const extraTerms = b.extraTerms === undefined || b.extraTerms === null ? null : trimmed(b.extraTerms, 4000);
  if (b.extraTerms !== undefined && b.extraTerms !== null && !extraTerms) fields.extraTerms = "INVALID";
  const paymentTerms = b.paymentTerms === undefined || b.paymentTerms === null ? null : trimmed(b.paymentTerms, 1000);
  if (b.paymentTerms !== undefined && b.paymentTerms !== null && !paymentTerms) fields.paymentTerms = "INVALID";

  if (Object.keys(fields).length) throw httpError(400, "INVALID_INPUT", { fields });
  return { startsOn: startsOn!, endsOn: endsOn!, services: services!, currencies: currencies!, extraTerms, paymentTerms };
}

onboardingRouter.post("/api/operator/dmcs/:id/contracts", authenticate, roles("system_admin", "master_agency"), h(async (req, res) => {
  const agencyId = uuidParam(req);
  await requireApprover(req, agencyId);

  const saved = await retryOnVersionConflict(() => withTransaction(async client => {
    const dmc = await client.query("SELECT 1 FROM dmc_onboarding WHERE agency_id=$1", [agencyId]);
    if (!dmc.rowCount) throw httpError(404, "NOT_FOUND");

    const contract = await readContract(client, req.body || {});

    const prev = await client.query("SELECT * FROM dmc_contracts WHERE agency_id=$1 ORDER BY version DESC LIMIT 1", [agencyId]);
    const version = (prev.rows[0]?.version ?? 0) + 1;

    const id = randomUUID();
    await client.query(
      `INSERT INTO dmc_contracts(id, agency_id, version, starts_on, ends_on, services, currencies, extra_terms, payment_terms, created_by)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [id, agencyId, version, contract.startsOn, contract.endsOn, contract.services, contract.currencies,
       contract.extraTerms, contract.paymentTerms, req.auth!.sub]);
    const row = (await client.query("SELECT * FROM dmc_contracts WHERE id=$1", [id])).rows[0];
    const after = contractJson(row);
    await syncSignatureGates(client, agencyId); // new version starts unsigned: gates follow the latest version (S1-042c)

    await audit(client, req.auth!.sub, agencyId, "dmc.contract.saved", "dmc_contract", id,
      { targetAgencyId: agencyId, before: prev.rows[0] ? contractJson(prev.rows[0]) : null, after });
    return after;
  }));

  res.status(201).json(saved);
}));

// S1.5 rule 6 (S1-045): once the contract is approved, scope, currencies and term are amended on the
// version that is already signed, so neither signature is invalidated and the panel stays open. Before
// approval there is no such path: the operator saves a new version and both sides sign it again (S1-042c).
onboardingRouter.patch("/api/operator/dmcs/:id/contract", authenticate, roles("system_admin", "master_agency"), h(async (req, res) => {
  const agencyId = uuidParam(req);
  await requireApprover(req, agencyId);

  const amended = await retryOnVersionConflict(() => withTransaction(async client => {
    const onboarding = (await client.query(
      `SELECT contract_signed_bed4book, contract_signed_dmc, documents_approved, admin_approved
         FROM dmc_onboarding WHERE agency_id=$1`, [agencyId])).rows[0];
    if (!onboarding) throw httpError(404, "NOT_FOUND");
    const approved = onboarding.admin_approved && onboarding.contract_signed_bed4book
      && onboarding.contract_signed_dmc && Number(onboarding.documents_approved) === 4;
    if (!approved) throw httpError(409, "CONTRACT_NOT_APPROVED");

    const prev = (await client.query("SELECT * FROM dmc_contracts WHERE agency_id=$1 ORDER BY version DESC LIMIT 1", [agencyId])).rows[0];
    if (!prev) throw httpError(409, "CONTRACT_NOT_APPROVED");
    const contract = await readContract(client, req.body || {});

    await client.query(
      `UPDATE dmc_contracts SET starts_on=$2, ends_on=$3, services=$4, currencies=$5, extra_terms=$6, payment_terms=$7
        WHERE id=$1`,
      [prev.id, contract.startsOn, contract.endsOn, contract.services, contract.currencies,
       contract.extraTerms, contract.paymentTerms]);
    // The amendment is effective at once: the agency's contracted services follow the signed version,
    // so a dropped module fails closed on the very next request.
    await client.query("UPDATE agencies SET contract_services=$2 WHERE id=$1",
      [agencyId, contract.services.map((s: string) => s.toLowerCase())]);
    const row = (await client.query("SELECT * FROM dmc_contracts WHERE id=$1", [prev.id])).rows[0];
    const after = contractJson(row);
    await syncSignatureGates(client, agencyId); // the signatures are still on this version: gates stay as they were
    await audit(client, req.auth!.sub, agencyId, "dmc.contract.amended", "dmc_contract", prev.id,
      { targetAgencyId: agencyId, before: contractJson(prev), after });
    return after;
  }));

  res.json(amended);
}));

onboardingRouter.get("/api/operator/dmcs/:id/contracts", authenticate, roles("system_admin"), h(async (req, res) => {
  if (!UUID_RE.test(String(req.params.id))) throw httpError(404, "NOT_FOUND");
  const dmc = await pool.query("SELECT 1 FROM dmc_onboarding WHERE agency_id=$1", [req.params.id]);
  if (!dmc.rowCount) throw httpError(404, "NOT_FOUND");
  const r = await pool.query("SELECT * FROM dmc_contracts WHERE agency_id=$1 ORDER BY version DESC", [req.params.id]);
  res.json(r.rows.map(contractJson));
}));

onboardingRouter.get("/api/operator/dmcs/:id/contracts/:version", authenticate, roles("system_admin"), h(async (req, res) => {
  if (!UUID_RE.test(String(req.params.id))) throw httpError(404, "NOT_FOUND");
  const version = Number(req.params.version);
  if (!Number.isInteger(version) || version < 1) throw httpError(404, "NOT_FOUND");
  const r = await pool.query("SELECT * FROM dmc_contracts WHERE agency_id=$1 AND version=$2", [req.params.id, version]);
  if (!r.rows[0]) throw httpError(404, "NOT_FOUND");
  res.json(contractJson(r.rows[0]));
}));

// ---------------------------------------------------------------------------
// O3 (S1-042): the two signatures of S1.5 step 3.
//
// The BED4BOOK officer signs first; the DMC officer then reads the contract in a language of their
// choosing, ticks the acceptance box and signs. Signer, time and the accepted contract version are
// auditable — the version is the dmc_contracts row the signature points at, so it cannot drift.
// A signature opens nothing: the documents (O4) and the admin approval (O5) are still missing.
// ---------------------------------------------------------------------------

const LANGS = ["en", "tr", "ar", "ru"] as const;

const signatureJson = (r: any) => ({
  id: r.id,
  agencyId: r.agency_id,
  contractId: r.contract_id,
  version: r.version === undefined ? undefined : r.version,
  side: r.side,
  signerUserId: r.signer_user_id,
  language: r.language,
  accepted: r.accepted,
  signedAt: r.signed_at
});

// Concurrent saves both compute "next version" from the same rows and one loses on
// dmc_contracts_version_unique. The codebase resolves this optimistically rather than by locking rows
// (tests/server/rules.test.ts forbids them), so re-run the transaction: the loser now sees the
// winner's version and takes the next one. Retrying in lockstep makes the losers collide again, so
// each wait is jittered; a burst of N saves may need up to N-1 retries, hence the headroom. Only the
// unique-version race is retried — every other 409 (e.g. ALREADY_SIGNED) still surfaces at once.
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

async function retryOnVersionConflict<T>(work: () => Promise<T>, attempts = 16): Promise<T> {
  for (let i = 1; ; i++) {
    try { return await work(); }
    catch (error: any) {
      const versionRace = error?.code === "23505" && /dmc_contracts_version_unique/.test(String(error?.constraint));
      if (!versionRace || i >= attempts) throw error;
      await sleep(Math.random() * Math.min(40, 4 * i));
    }
  }
}

/**
 * If a concurrent transaction slips a duplicate signature past the existence check, the unique
 * (contract_id, side) constraint raises 23505 — report that as ALREADY_SIGNED, not a bare 409.
 */
async function signTransaction<T>(work: () => Promise<T>): Promise<T> {
  try { return await work(); }
  catch (error: any) {
    if (error?.code === "23505" && /dmc_signatures_one_per_side/.test(String(error?.constraint))) {
      throw httpError(409, "ALREADY_SIGNED");
    }
    throw error;
  }
}

/** Resolves <agencyId, version> to the contract row, or 404 — a foreign or absent version is the same answer. */
async function contractOfVersion(client: { query: (q: string, p?: any[]) => Promise<any> }, agencyId: string, version: number) {
  const r = await client.query("SELECT * FROM dmc_contracts WHERE agency_id=$1 AND version=$2", [agencyId, version]);
  if (!r.rows[0]) throw httpError(404, "NOT_FOUND");
  return r.rows[0];
}

/**
 * Mirrors which gates the CURRENT contract version has satisfied. A new version starts with neither
 * signature, so a v1 acceptance never carries over to v2 (S1-042c).
 */
async function syncSignatureGates(client: { query: (q: string, p?: any[]) => Promise<any> }, agencyId: string) {
  await client.query(
    `UPDATE dmc_onboarding SET
       contract_signed_bed4book = EXISTS (
         SELECT 1 FROM dmc_signatures s JOIN dmc_contracts c ON c.id = s.contract_id
          WHERE c.agency_id = $1 AND c.version = (SELECT max(version) FROM dmc_contracts WHERE agency_id = $1)
            AND s.side = 'bed4book'),
       contract_signed_dmc = EXISTS (
         SELECT 1 FROM dmc_signatures s JOIN dmc_contracts c ON c.id = s.contract_id
          WHERE c.agency_id = $1 AND c.version = (SELECT max(version) FROM dmc_contracts WHERE agency_id = $1)
            AND s.side = 'dmc')
     WHERE agency_id = $1`, [agencyId]);
}

// The BED4BOOK side of the chain is the platform operator, or the parent DMC signing for its own
// child (S1-047). A DMC can never sign its own or a peer's BED4BOOK side.
onboardingRouter.post("/api/operator/dmcs/:id/contracts/:version/sign", authenticate, roles("system_admin", "master_agency"), h(async (req, res) => {
  const agencyId = uuidParam(req);
  await requireOwnChild(req, agencyId);
  const version = Number(req.params.version);
  if (!Number.isInteger(version) || version < 1) throw httpError(404, "NOT_FOUND");

  const signed = await signTransaction(() => withTransaction(async client => {
    const dmc = await client.query("SELECT 1 FROM dmc_onboarding WHERE agency_id=$1", [agencyId]);
    if (!dmc.rowCount) throw httpError(404, "NOT_FOUND");
    const contract = await contractOfVersion(client, agencyId, version);

    const existing = await client.query("SELECT 1 FROM dmc_signatures WHERE contract_id=$1 AND side='bed4book'", [contract.id]);
    if (existing.rowCount) throw httpError(409, "ALREADY_SIGNED");

    const id = randomUUID();
    await client.query(
      "INSERT INTO dmc_signatures(id, agency_id, contract_id, side, signer_user_id, accepted) VALUES($1,$2,$3,'bed4book',$4,true)",
      [id, agencyId, contract.id, req.auth!.sub]);
    await syncSignatureGates(client, agencyId);

    const row = (await client.query("SELECT * FROM dmc_signatures WHERE id=$1", [id])).rows[0];
    const payload = { ...signatureJson(row), version: contract.version };
    await audit(client, req.auth!.sub, agencyId, "dmc.contract.signed", "dmc_signature", id,
      { targetAgencyId: agencyId, after: payload });
    return payload;
  }));

  res.status(201).json(signed);
}));

// DMC side: the signatory reads the contract in the language they choose and ticks the box. Only the
// DMC's own admin — or, for a child, its sub-agency admin (S1-047) — may accept, and only after
// BED4BOOK has signed the same version.
onboardingRouter.post("/api/dmc/contracts/:version/sign", authenticate, roles("master_agency", "sub_agency"), h(async (req, res) => {
  const agencyId = req.auth!.agencyId;
  if (!agencyId) throw httpError(403, "AGENCY_CONTEXT_REQUIRED");
  const version = Number(req.params.version);
  if (!Number.isInteger(version) || version < 1) throw httpError(404, "NOT_FOUND");

  const b = req.body || {};
  const fields: Record<string, string> = {};
  if (b.accept !== true) fields.accept = "REQUIRED";
  const language = typeof b.language === "string" ? b.language : null;
  if (!language || !(LANGS as readonly string[]).includes(language)) fields.language = "REQUIRED_ONE_OF_en_tr_ar_ru";
  if (Object.keys(fields).length) throw httpError(400, "INVALID_INPUT", { fields });

  const signed = await signTransaction(() => withTransaction(async client => {
    const dmc = await client.query("SELECT 1 FROM dmc_onboarding WHERE agency_id=$1", [agencyId]);
    if (!dmc.rowCount) throw httpError(404, "NOT_FOUND");
    const contract = await contractOfVersion(client, agencyId, version);

    const bed4book = await client.query("SELECT 1 FROM dmc_signatures WHERE contract_id=$1 AND side='bed4book'", [contract.id]);
    if (!bed4book.rowCount) throw httpError(409, "BED4BOOK_SIGNATURE_REQUIRED");
    const existing = await client.query("SELECT 1 FROM dmc_signatures WHERE contract_id=$1 AND side='dmc'", [contract.id]);
    if (existing.rowCount) throw httpError(409, "ALREADY_SIGNED");

    const id = randomUUID();
    await client.query(
      "INSERT INTO dmc_signatures(id, agency_id, contract_id, side, signer_user_id, language, accepted) VALUES($1,$2,$3,'dmc',$4,$5,true)",
      [id, agencyId, contract.id, req.auth!.sub, language]);
    await syncSignatureGates(client, agencyId);

    const row = (await client.query("SELECT * FROM dmc_signatures WHERE id=$1", [id])).rows[0];
    const payload = { ...signatureJson(row), version: contract.version };
    await audit(client, req.auth!.sub, agencyId, "dmc.contract.signed", "dmc_signature", id,
      { targetAgencyId: agencyId, after: payload });
    return payload;
  }));

  res.status(201).json(signed);
}));

// S1.5 step 3 / S1-042g,h: the officer must be able to READ what they sign, in a language of their
// choosing, while the panel is still closed. Scoped to the caller's own agency (never a param) and
// read-only: reading opens nothing. A new version starts with both slots empty.
onboardingRouter.get("/api/dmc/contracts/current", authenticate, roles("master_agency"), h(async (req, res) => {
  const agencyId = req.auth!.agencyId;
  if (!agencyId) throw httpError(403, "AGENCY_CONTEXT_REQUIRED");
  const dmc = await pool.query("SELECT 1 FROM dmc_onboarding WHERE agency_id=$1", [agencyId]);
  if (!dmc.rowCount) throw httpError(404, "NOT_FOUND");

  const contractRow = (await pool.query(
    "SELECT * FROM dmc_contracts WHERE agency_id=$1 ORDER BY version DESC LIMIT 1", [agencyId])).rows[0] || null;
  const signatures: { bed4book: Record<string, unknown> | null; dmc: Record<string, unknown> | null } =
    { bed4book: null, dmc: null };
  if (contractRow) {
    const rows = (await pool.query("SELECT * FROM dmc_signatures WHERE contract_id=$1", [contractRow.id])).rows;
    for (const row of rows) {
      const slot: "bed4book" | "dmc" | null = row.side === "bed4book" || row.side === "dmc" ? row.side : null;
      if (slot) signatures[slot] = { ...signatureJson(row), version: contractRow.version };
    }
  }
  res.json({ contract: contractRow ? contractJson(contractRow) : null, signatures, languages: [...LANGS] });
}));

onboardingRouter.get("/api/operator/dmcs/:id/signatures", authenticate, roles("system_admin"), h(async (req, res) => {
  if (!UUID_RE.test(String(req.params.id))) throw httpError(404, "NOT_FOUND");
  const dmc = await pool.query("SELECT 1 FROM dmc_onboarding WHERE agency_id=$1", [req.params.id]);
  if (!dmc.rowCount) throw httpError(404, "NOT_FOUND");
  const r = await pool.query(
    `SELECT s.*, c.version FROM dmc_signatures s JOIN dmc_contracts c ON c.id = s.contract_id
      WHERE s.agency_id=$1 ORDER BY c.version, s.side`, [req.params.id]);
  res.json(r.rows.map(signatureJson));
}));

onboardingRouter.get("/api/operator/dmcs/:id", authenticate, roles("system_admin", "master_agency"), h(async (req, res) => {
  const id = uuidParam(req);
  await requireVisibleDmc(req, id, true);
  const r = await pool.query(
    `SELECT a.id, a.name, a.package_id, o.admin_email, o.subdomain,
            o.contract_signed_bed4book, o.contract_signed_dmc, o.documents_approved, o.admin_approved, o.panel_open
       FROM agencies a JOIN dmc_onboarding o ON o.agency_id = a.id WHERE a.id=$1`, [id]);
  if (!r.rows[0]) throw httpError(404, "NOT_FOUND");
  const row = r.rows[0];
  res.json({ ...row, address: row.subdomain + ".bed4book.com" });
}));

// ---------------------------------------------------------------------------
// O4 (S1-043): the four DMC documents of S1.5 step 4.
//
// "DMC, sözleşmesini imzaladıktan sonra imzalı sözleşme, şirket bilgileri, vergi levhası ve banka
// bilgisi belgelerini yükler. Operatör her belgeyi ayrı ayrı onaylar veya gerekçesiyle reddeder."
// Each slot is decided on its own, a rejection needs a reason, and a rejected slot is refilled by a
// re-upload instead of gaining a fifth row. Approving never opens the panel; it only fills
// dmc_onboarding.documents_approved (0..4), which O5 still gates.

const DOCUMENT_TYPES = ["signed_contract", "company_info", "tax_certificate", "bank_info"] as const;

const documentJson = (r: any) => ({
  id: r.id,
  agencyId: r.agency_id,
  type: r.type,
  status: r.status,
  reason: r.reason,
  fileRef: r.file_ref,
  uploadedBy: r.uploaded_by,
  decidedBy: r.decided_by,
  decidedAt: r.decided_at,
  createdAt: r.created_at,
  updatedAt: r.updated_at
});

/** documents_approved is the count of approved slots. panel_open is never touched here (O5 owns it). */
async function syncDocumentGate(client: { query: (q: string, p?: any[]) => Promise<any> }, agencyId: string) {
  await client.query(
    `UPDATE dmc_onboarding SET documents_approved = (
       SELECT count(*)::smallint FROM dmc_documents WHERE agency_id = $1 AND status = 'approved')
     WHERE agency_id = $1`, [agencyId]);
}

// The DMC uploads into its own onboarding file; the parent DMC uploads into its child's file (S1-047);
// the child uploads into its own file; the operator uploads on any DMC's behalf. Any other DMC gets
// the same 404 as an unknown id.
onboardingRouter.post("/api/operator/dmcs/:id/documents", authenticate, roles("system_admin", "master_agency", "sub_agency"), h(async (req, res) => {
  const agencyId = uuidParam(req);
  await requireVisibleDmc(req, agencyId, true);

  const type = req.body?.type;
  if (typeof type !== "string" || !DOCUMENT_TYPES.includes(type as any))
    throw httpError(400, "INVALID_INPUT", { fields: { type: "INVALID" } });
  const fileRef = trimmed(req.body?.fileRef, 500);

  const saved = await withTransaction(async client => {
    const dmc = await client.query("SELECT 1 FROM dmc_onboarding WHERE agency_id=$1", [agencyId]);
    if (!dmc.rowCount) throw httpError(404, "NOT_FOUND");

    // One slot per type: a re-upload of a rejected document returns that slot to pending and clears the reason.
    const r = await client.query(
      `INSERT INTO dmc_documents(id, agency_id, type, file_ref, uploaded_by)
       VALUES($1,$2,$3,$4,$5)
       ON CONFLICT (agency_id, type) DO UPDATE SET
         status = 'pending', reason = NULL, file_ref = EXCLUDED.file_ref,
         uploaded_by = EXCLUDED.uploaded_by, decided_by = NULL, decided_at = NULL, updated_at = now()
       RETURNING *`, [randomUUID(), agencyId, type, fileRef, req.auth!.sub]);
    await syncDocumentGate(client, agencyId);
    return documentJson(r.rows[0]);
  });

  res.status(201).json(saved);
}));

// Only the operator, or the parent DMC for its own child (S1-047), decides. A DMC never decides its
// own documents, and a peer is refused before any document is read.
const decideDocument = (action: "approve" | "reject") => h(async (req, res) => {
  const agencyId = String(req.params.id), docId = String(req.params.docId);
  if (!UUID_RE.test(agencyId) || !UUID_RE.test(docId)) throw httpError(404, "NOT_FOUND");
  await requireOwnChild(req, agencyId);

  const reason = action === "reject" ? trimmed(req.body?.reason, 1000) : null;
  if (action === "reject" && !reason) throw httpError(400, "INVALID_INPUT", { fields: { reason: "REQUIRED" } });

  const saved = await withTransaction(async client => {
    const before = await client.query("SELECT status FROM dmc_documents WHERE id=$1 AND agency_id=$2", [docId, agencyId]);
    if (!before.rowCount) throw httpError(404, "NOT_FOUND");

    const status = action === "approve" ? "approved" : "rejected";
    const r = await client.query(
      `UPDATE dmc_documents SET status=$3, reason=$4, decided_by=$5, decided_at=now(), updated_at=now()
        WHERE id=$1 AND agency_id=$2 RETURNING *`, [docId, agencyId, status, reason, req.auth!.sub]);
    await syncDocumentGate(client, agencyId);

    // A rejection is the only decision that is audited (S1-043b); approvals stay in the row itself.
    if (action === "reject")
      await audit(client, req.auth!.sub, agencyId, "dmc.document.rejected", "dmc_document", docId,
        { targetAgencyId: agencyId, before: { status: before.rows[0].status }, after: { status, reason } });
    return documentJson(r.rows[0]);
  });

  res.json(saved);
});

onboardingRouter.post("/api/operator/dmcs/:id/documents/:docId/approve", authenticate, roles("system_admin", "master_agency"), decideDocument("approve"));
onboardingRouter.post("/api/operator/dmcs/:id/documents/:docId/reject", authenticate, roles("system_admin", "master_agency"), decideDocument("reject"));

// O5 (S1-044): the admin approval is the last gate. This route is the ONLY writer of
// `admin_approved` and `panel_open`; the panel opens only when the two signatures and the four approved
// documents are already in place, so approving never substitutes for a missing gate. The approver is
// the platform operator, or the parent DMC for its own child (S1-047) — never the DMC itself.

const gateSnapshot = (row: any) => ({
  contract_signed_bed4book: row.contract_signed_bed4book,
  contract_signed_dmc: row.contract_signed_dmc,
  documents_approved: Number(row.documents_approved),
  admin_approved: row.admin_approved,
  panel_open: row.panel_open
});

onboardingRouter.post("/api/operator/dmcs/:id/approve", authenticate, roles("system_admin", "master_agency"), h(async (req, res) => {
  const id = uuidParam(req);
  await requireApprover(req, id);
  const decision = await withTransaction(async client => {
    const row = (await client.query(
      "SELECT * FROM dmc_onboarding WHERE agency_id=$1", [id])).rows[0];
    if (!row) throw httpError(404, "NOT_FOUND");

    const before = gateSnapshot(row);
    const gatesComplete = row.contract_signed_bed4book && row.contract_signed_dmc
      && Number(row.documents_approved) === 4;
    // The refusal is a decision too: it is audited in its own committed transaction so the record
    // survives the 409 the caller receives.
    if (!gatesComplete) {
      await audit(client, req.auth!.sub, id, "dmc_onboarding.approval_refused", "agency", id,
        { targetAgencyId: id, before, after: before });
      return { approved: false };
    }

    // One UPDATE so `dmc_onboarding_panel_open_gate` is satisfied by the end of the statement.
    const updated = (await client.query(
      `UPDATE dmc_onboarding SET admin_approved=true, panel_open=true WHERE agency_id=$1 RETURNING *`, [id])).rows[0];
    const after = gateSnapshot(updated);
    await audit(client, req.auth!.sub, id, "dmc_onboarding.admin_approved", "agency", id,
      { targetAgencyId: id, before, after });
    return { approved: true, ...after, agencyId: id };
  });

  if (!decision.approved) throw httpError(409, "ONBOARDING_GATES_INCOMPLETE");
  res.json(decision);
}));

// Read-only view of the four slots for the operator onboarding screen (U5a, S1-043r).
// Types without a row are simply absent; the UI renders them as not uploaded.
onboardingRouter.get("/api/operator/dmcs/:id/documents", authenticate, roles("system_admin"), h(async (req, res) => {
  const agencyId = String(req.params.id);
  if (!UUID_RE.test(agencyId)) throw httpError(404, "NOT_FOUND");
  const dmc = await pool.query("SELECT 1 FROM dmc_onboarding WHERE agency_id=$1", [agencyId]);
  if (!dmc.rowCount) throw httpError(404, "NOT_FOUND");

  const r = await pool.query("SELECT * FROM dmc_documents WHERE agency_id=$1", [agencyId]);
  const slot = (type: string) => DOCUMENT_TYPES.indexOf(type as any);
  res.json(r.rows.map(documentJson).sort((a, b) => slot(a.type) - slot(b.type)));
}));

// ---------------------------------------------------------------------------
// C2b (S1-030): the operator sets the DMC credit line — limit, currency and payment due days.
//
// S1.4 level 1: "Operator -> DMC: the operator sets the DMC credit limit, available balance, currency and
// payment due date." credit_limit_eur stays the sub-agency column; a DMC (master agency) has its own
// credit_limit / credit_currency / payment_due_days (migration 083).
//
// The available balance is DERIVED, never stored: available = credit_limit - exposure, where exposure is
// the open snapshot value of the DMC and its sub-agencies (same rows creditExceeded counts), converted
// from EUR into the credit currency with the current FX rate. A NULL limit means no limit, so no available.

const CREDIT_AMOUNT_RE = /^\d{1,12}(?:\.\d{1,2})?$/;
const CREDIT_KEYS = ["creditLimit", "currency", "paymentDueDays"] as const;

interface CreditChanges { creditLimit?: string | null; currency?: string; paymentDueDays?: number | null }

/** Strict body check: every field is optional, an unknown key or a bad value is one INVALID_CREDIT. */
function parseCreditChanges(body: any): CreditChanges {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw httpError(400, "INVALID_CREDIT");
  const keys = Object.keys(body);
  if (!keys.length || keys.some(k => !(CREDIT_KEYS as readonly string[]).includes(k))) throw httpError(400, "INVALID_CREDIT");
  const has = (k: string) => Object.prototype.hasOwnProperty.call(body, k);
  const changes: CreditChanges = {};
  if (has("creditLimit")) {
    const v = body.creditLimit;
    if (v === null) changes.creditLimit = null;
    else if ((typeof v === "string" || typeof v === "number") && CREDIT_AMOUNT_RE.test(String(v))) changes.creditLimit = String(v);
    else throw httpError(400, "INVALID_CREDIT");
  }
  if (has("currency")) {
    const v = body.currency;
    if (typeof v !== "string" || !/^[A-Z]{3}$/.test(v)) throw httpError(400, "INVALID_CREDIT");
    changes.currency = v;
  }
  if (has("paymentDueDays")) {
    const v = body.paymentDueDays;
    if (v === null) changes.paymentDueDays = null;
    // 3650 is the stored upper bound; anything larger is refused here so the integer cast never 500s.
    else if (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 3650) changes.paymentDueDays = v;
    else throw httpError(400, "INVALID_CREDIT");
  }
  return changes;
}

/** EUR exposure of the DMC itself plus its sub-agencies: the rows creditExceeded sums, frozen in the snapshot. */
async function openExposureEur(db: { query: (...a: any[]) => Promise<any> }, agencyId: string): Promise<number> {
  const r = await db.query(
    `SELECT coalesce(sum(s.payment_amount * s.payment_eur_per_unit), 0)::text AS eur
       FROM bookings b
       JOIN booking_price_snapshots s ON s.booking_id = b.id
       JOIN agencies a ON a.id = b.agency_id
      WHERE (b.agency_id = $1 OR a.parent_agency_id = $1)
        AND b.status IN ('pending', 'approved')`, [agencyId]);
  return Number(r.rows[0]?.eur ?? 0);
}

const money = (v: number) => v.toFixed(2);
const agencyCreditRow = (id: string) =>
  `SELECT credit_limit::text AS credit_limit, credit_currency::text AS credit_currency, payment_due_days
     FROM agencies WHERE id=$1 AND type='master'`;

/** One shape for GET and PATCH. Amounts are 2-dp strings in the credit currency; available is null without a limit. */
async function creditView(db: { query: (...a: any[]) => Promise<any> }, agencyId: string, row: any) {
  const currency = String(row.credit_currency).trim();
  let eurPerUnit = 1;
  if (currency !== "EUR") {
    const rate = (await loadFreshRates(db)).get(currency);
    // A limit in a currency we cannot price today cannot be reported honestly; refuse instead of guessing.
    if (!rate) throw httpError(409, "FX_RATE_UNAVAILABLE");
    eurPerUnit = Number(rate.eurPerUnit);
  }
  const exposure = money((await openExposureEur(db, agencyId)) / eurPerUnit);
  return {
    creditLimit: row.credit_limit === null ? null : String(row.credit_limit),
    currency,
    paymentDueDays: row.payment_due_days === null ? null : Number(row.payment_due_days),
    exposure,
    available: row.credit_limit === null ? null : money(Number(row.credit_limit) - Number(exposure))
  };
}

onboardingRouter.get("/api/operator/dmcs/:id/credit", authenticate, roles("system_admin"), h(async (req, res) => {
  const id = String(req.params.id);
  // A bad UUID, an unknown id and a sub-agency id are one answer: NOT_FOUND, never a tenant leak.
  if (!UUID_RE.test(id)) throw httpError(404, "NOT_FOUND");
  const row = (await pool.query(agencyCreditRow(id), [id])).rows[0];
  if (!row) throw httpError(404, "NOT_FOUND");
  res.json(await creditView(pool, id, row));
}));

onboardingRouter.patch("/api/operator/dmcs/:id/credit", authenticate, roles("system_admin"), h(async (req, res) => {
  const id = String(req.params.id);
  if (!UUID_RE.test(id)) throw httpError(404, "NOT_FOUND");
  const changes = parseCreditChanges(req.body);
  const hasLimit = changes.creditLimit !== undefined, hasDue = changes.paymentDueDays !== undefined;

  const view = await withTransaction(async client => {
    const before = (await client.query(agencyCreditRow(id), [id])).rows[0];
    if (!before) throw httpError(404, "NOT_FOUND");
    if (changes.currency !== undefined) {
      const known = await client.query("SELECT 1 FROM currencies WHERE code=$1 AND active", [changes.currency]);
      if (!known.rowCount) throw httpError(400, "INVALID_CREDIT");
      // The stored limit is denominated in the old currency; switching currency must restate it.
      if (before.credit_limit !== null && changes.creditLimit === undefined) throw httpError(400, "INVALID_CREDIT");
    }

    const after = (await client.query(
      `UPDATE agencies SET
         credit_limit = CASE WHEN $2::boolean THEN $3::numeric ELSE credit_limit END,
         credit_currency = COALESCE($4, credit_currency),
         payment_due_days = CASE WHEN $5::boolean THEN $6::integer ELSE payment_due_days END
       WHERE id=$1
       RETURNING credit_limit::text AS credit_limit, credit_currency::text AS credit_currency, payment_due_days`,
      [id, hasLimit, changes.creditLimit ?? null, changes.currency ?? null, hasDue, changes.paymentDueDays ?? null])).rows[0];

    // Built inside the transaction: a currency without a usable FX rate rolls the whole PATCH back.
    const view = await creditView(client, id, after);
    await audit(client, req.auth!.sub, id, "dmc.credit_updated", "agency", id, {
      targetAgencyId: id,
      before: { creditLimit: before.credit_limit === null ? null : String(before.credit_limit),
                currency: String(before.credit_currency).trim(),
                paymentDueDays: before.payment_due_days === null ? null : Number(before.payment_due_days) },
      after: { creditLimit: view.creditLimit, currency: view.currency, paymentDueDays: view.paymentDueDays }
    });
    return view;
  });

  res.json(view);
}));
