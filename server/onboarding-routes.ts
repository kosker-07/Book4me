// O1 (S1-040): operator opens a DMC. Server-only in this slice — no UI.
//
// S1.5 step 1: the operator supplies company name, admin e-mail and package. The standard address is
// <slug>.bed4book.com. Creating the account does NOT grant panel access.
// S1.5 step 5: the panel stays CLOSED until two signatures, four approved documents and the operator
// admin approval. This slice creates the DMC and its admin user in the closed state; O2..O5 fill the gates.

import { Router } from "express";
import { randomUUID } from "node:crypto";
import { pool, withTransaction } from "./db";
import { authenticate, roles, httpError, audit } from "./http";
import { h, rowJson } from "./admin-routes";
import { hashPassword } from "./security";
import { UUID_RE } from "./validation";

export const onboardingRouter = Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;
const RESERVED_SUBDOMAINS = new Set(["app", "www", "api", "admin", "static", "mail", "cdn"]);

const trimmed = (v: unknown, max: number) => (typeof v === "string" && v.trim().length > 0 && v.trim().length <= max ? v.trim() : null);

/** derived from the company name: "Acme Travel GmbH" -> "acme-travel-gmbh" */
const slugify = (name: string) =>
  name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 63).replace(/-+$/g, "");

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

onboardingRouter.get("/api/operator/dmcs/:id", authenticate, roles("system_admin"), h(async (req, res) => {
  if (!UUID_RE.test(String(req.params.id))) throw httpError(404, "NOT_FOUND");
  const r = await pool.query(
    `SELECT a.id, a.name, a.package_id, o.admin_email, o.subdomain,
            o.contract_signed_bed4book, o.contract_signed_dmc, o.documents_approved, o.admin_approved, o.panel_open
       FROM agencies a JOIN dmc_onboarding o ON o.agency_id = a.id WHERE a.id=$1`, [req.params.id]);
  if (!r.rows[0]) throw httpError(404, "NOT_FOUND");
  const row = r.rows[0];
  res.json({ ...row, address: row.subdomain + ".bed4book.com" });
}));
