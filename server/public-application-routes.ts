// S1.25 / Başvuru Paneli §3, §5: the corporate-site application panel posts here without a login.
// A record lands in the operator panel; the operator classifies it and can mark contacted / closed.
//
// The route is public by design, so the guard is input validation plus a per-IP window throttle.
// Only this POST answers the corporate-site origin (CORPORATE_SITE_ORIGIN); no other route gets CORS.

import { Router, type Request, type Response } from "express";
import { pool, withTransaction } from "./db";
import { authenticate, roles, audit, uuidParam } from "./http";
import type { AuthedRequest } from "./http";
import { h } from "./admin-routes";
import { recordOwnerNotification } from "./ai/owner-notify";

export const APPLICATION_WINDOW_MINUTES = 60;
export const APPLICATION_MAX_PER_WINDOW = 5;

const TYPES = new Set(["reservation", "technology", "both"]);
const LANGUAGES = new Set(["tr", "en", "ar", "ru"]);
const STATUSES = new Set(["new", "contacted", "closed"]);
const NEEDS = new Set(["api", "xml_json", "white_label"]);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const text = (v: unknown, max: number) =>
  typeof v === "string" && v.trim().length > 0 ? v.trim().slice(0, max) : null;

const invalid = (res: Response, field: string) => res.status(400).json({ error: "INVALID_INPUT", field });

interface ApplicationDetails { regions: string[]; monthlyVolume: string | null; needs: string[] }

/** Caps the free-text of the public body: at most 10 regions, 3 named needs, short volume text. */
function parseDetails(raw: unknown): ApplicationDetails | { field: string } {
  const details = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const regions: string[] = [];
  if (details.regions !== undefined) {
    if (!Array.isArray(details.regions) || details.regions.length > 10) return { field: "details.regions" };
    for (const entry of details.regions) {
      const region = text(entry, 120);
      if (!region) return { field: "details.regions" };
      if (!regions.includes(region)) regions.push(region);
    }
  }
  const needs: string[] = [];
  if (details.needs !== undefined) {
    if (!Array.isArray(details.needs) || details.needs.length > 3) return { field: "details.needs" };
    for (const entry of details.needs) {
      if (typeof entry !== "string" || !NEEDS.has(entry)) return { field: "details.needs" };
      if (!needs.includes(entry)) needs.push(entry);
    }
  }
  let monthlyVolume: string | null = null;
  if (details.monthlyVolume !== undefined) {
    monthlyVolume = text(details.monthlyVolume, 100);
    if (!monthlyVolume) return { field: "details.monthlyVolume" };
  }
  return { regions, monthlyVolume, needs };
}

const corporateOrigin = () => String(process.env.CORPORATE_SITE_ORIGIN || "").trim();

/** Same-origin only unless CORPORATE_SITE_ORIGIN names the corporate site. */
function applyPublicCors(req: Request, res: Response) {
  const allowed = corporateOrigin();
  const origin = String(req.headers.origin || "");
  if (!allowed || !origin || origin !== allowed) return;
  res.setHeader("Access-Control-Allow-Origin", allowed);
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Max-Age", "600");
  res.setHeader("Vary", "Origin");
}

const mapApplication = (row: any) => ({
  id: row.id, type: row.type, details: row.details, company: row.company, person: row.person,
  email: row.email, phone: row.phone, language: row.language, status: row.status,
  note: row.note, createdAt: row.created_at, updatedAt: row.updated_at
});

export const publicApplicationRouter = Router();

publicApplicationRouter.options("/api/public/applications", (req, res) => {
  applyPublicCors(req, res);
  res.status(204).end();
});

publicApplicationRouter.post("/api/public/applications", h(async (req, res) => {
  applyPublicCors(req, res);
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const recent = (await pool.query(
    `SELECT count(*)::int AS n FROM public_applications
      WHERE ip = $1 AND created_at > now() - make_interval(mins => $2)`,
    [ip, APPLICATION_WINDOW_MINUTES])).rows[0].n;
  if (recent >= APPLICATION_MAX_PER_WINDOW)
    return res.status(429).json({ error: "TOO_MANY_APPLICATIONS" });

  const body = (req.body && typeof req.body === "object" ? req.body : {}) as Record<string, any>;
  const type = String(body.type || "");
  if (!TYPES.has(type)) return invalid(res, "type");

  const contact = (body.contact && typeof body.contact === "object" ? body.contact : {}) as Record<string, unknown>;
  const company = text(contact.company, 200);
  if (!company) return invalid(res, "contact.company");
  const person = text(contact.person, 200);
  if (!person) return invalid(res, "contact.person");
  const email = text(contact.email, 254);
  const phone = text(contact.phone, 40);
  if (!email && !phone) return invalid(res, "contact.email");
  if (email && !EMAIL_RE.test(email)) return invalid(res, "contact.email");

  const language = String(body.language || "tr");
  if (!LANGUAGES.has(language)) return invalid(res, "language");

  const details = parseDetails(body.details);
  if ("field" in details) return invalid(res, details.field);

  const row = (await pool.query(
    `INSERT INTO public_applications(type, details, company, person, email, phone, language, ip)
     VALUES ($1, $2::jsonb, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [type, JSON.stringify(details), company, person, email, phone, language, ip])).rows[0];

  await recordOwnerNotification(pool, "application:" + row.id,
    { kind: "alert", function: "contracts" },
    `New ${type} application from ${company} (${person}, ${language})`)
    .catch((error: any) => console.warn("application notification failed", error?.message));

  res.status(201).json({ id: row.id, received: true });
}));

publicApplicationRouter.get("/api/operator/applications", authenticate, roles("system_admin"), h(async (req, res) => {
  const where: string[] = [];
  const values: unknown[] = [];
  const type = req.query.type === undefined ? "" : String(req.query.type);
  if (type) {
    if (!TYPES.has(type)) return invalid(res, "type");
    values.push(type); where.push(`type = $${values.length}`);
  }
  const status = req.query.status === undefined ? "" : String(req.query.status);
  if (status) {
    if (!STATUSES.has(status)) return invalid(res, "status");
    values.push(status); where.push(`status = $${values.length}`);
  }
  const rows = (await pool.query(
    `SELECT id, type, details, company, person, email, phone, language, status, note, created_at, updated_at
       FROM public_applications
      ${where.length ? "WHERE " + where.join(" AND ") : ""}
      ORDER BY created_at DESC, id DESC
      LIMIT 200`, values)).rows;
  res.json({ items: rows.map(mapApplication), total: rows.length });
}));

publicApplicationRouter.patch("/api/operator/applications/:id", authenticate, roles("system_admin"), h(async (req: AuthedRequest, res) => {
  const id = uuidParam(req);
  const status = String(req.body?.status || "");
  if (!STATUSES.has(status)) return invalid(res, "status");
  const note = req.body?.note === undefined ? null : text(req.body.note, 2000);
  if (req.body?.note !== undefined && !note) return invalid(res, "note");

  const before = (await pool.query("SELECT status FROM public_applications WHERE id = $1", [id])).rows[0];
  if (!before) return res.status(404).json({ error: "NOT_FOUND" });

  await withTransaction(async client => {
    await client.query("UPDATE public_applications SET status = $2, note = $3, updated_at = now() WHERE id = $1",
      [id, status, note]);
    await audit(client, req.auth!.sub, null, "application.status_changed", "public_application", id,
      { before: { status: before.status }, after: { status, note } });
  });

  res.json({ id, status, note });
}));
