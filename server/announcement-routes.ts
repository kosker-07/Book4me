// B2B announcements (S1.2b / S1-019). An operator (Commercial; until #882 lands system_admin/back_office)
// or a DMC announces hotels, campaigns and stop-sales. A DMC may target only its own sub-agencies.
// Receivers read a live, targeted announcement and leave a per-user read receipt.
// S1.1: an audience is enforced exactly — a DMC or sub-agency never sees another tenant's targeting.
import { Router } from "express";
import { pool, withTransaction } from "./db";
import { audit, authenticate, AuthedRequest, httpError, isPlatformWide, uuidParam } from "./http";
import { UUID_RE } from "./validation";
import { enqueueMail, tenantOf } from "./mail/outbox";
import { h } from "./admin-routes";
import type { SessionClaims } from "./security";

export const announcementRouter = Router();

const SENDER_ROLES = new Set(["system_admin", "back_office", "master_agency"]);
const AUDIENCE_TYPES = new Set(["all_dmc", "agency_list", "all_suppliers"]);
const IMPORTANCE = new Set(["normal", "important"]);

// A live announcement is published and not expired or archived. `LIVE` is a single constant so the
// mutation entry M238 can flip the window and the tests must notice.
const LIVE = "a.publish_at <= now() AND (a.expires_at IS NULL OR a.expires_at > now()) AND a.archived_at IS NULL";

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

function langText(value: unknown, field: string, max: number): { tr: string; en: string } {
  if (!value || typeof value !== "object") throw httpError(400, `INVALID_${field}`);
  const raw = value as { tr?: unknown; en?: unknown };
  const tr = typeof raw.tr === "string" ? raw.tr.trim() : "";
  const en = typeof raw.en === "string" ? raw.en.trim() : "";
  if (!tr || !en || tr.length > max || en.length > max) throw httpError(400, `INVALID_${field}`);
  return { tr, en };
}

function parseTime(value: unknown): Date | null {
  if (value === undefined || value === null || value === "") return null;
  const at = new Date(String(value));
  if (Number.isNaN(at.getTime())) throw httpError(400, "INVALID_DATE");
  return at;
}

/** Receiver-visible audience. Exact membership only: a sub-agency does not inherit a DMC-targeted post,
 *  and a supplier-only post never reaches a DMC or sub-agency (S1.1). The operator sees everything. */
function audienceClause(auth: SessionClaims, paramIndex: number): { sql: string; params: unknown[] } {
  if (isPlatformWide(auth.role)) return { sql: "true", params: [] };
  const parts = [
    "a.audience_type = 'all_dmc'",
    `(a.audience_type = 'agency_list' AND $${paramIndex}::uuid = ANY(a.audience_ids))`,
  ];
  if (auth.role === "master_agency")
    parts.push(`(a.audience_type = 'all_suppliers' AND EXISTS (SELECT 1 FROM hotels h WHERE h.owner_agency_id = $${paramIndex}::uuid))`);
  return { sql: `(${parts.join(" OR ")})`, params: [auth.agencyId] };
}

const mapRow = (r: any) => ({
  id: r.id,
  title: { tr: r.title_tr, en: r.title_en },
  body: { tr: r.body_tr, en: r.body_en },
  audienceType: r.audience_type,
  importance: r.importance,
  publishAt: r.publish_at,
  expiresAt: r.expires_at ?? null,
  readAt: r.read_at ?? null,
  createdAt: r.created_at,
});

async function resolveRecipients(client: { query: (sql: string, params?: any[]) => Promise<{ rows: any[] }> },
  audienceType: string, audienceIds: string[]): Promise<string[]> {
  if (audienceType === "agency_list")
    return (await client.query(
      "SELECT DISTINCT email FROM users WHERE active AND agency_id = ANY($1::uuid[])", [audienceIds])).rows.map((r) => r.email);
  if (audienceType === "all_dmc")
    return (await client.query(
      `SELECT DISTINCT u.email FROM users u JOIN agencies a ON a.id = u.agency_id
        WHERE u.active AND a.type IN ('master', 'sub')`)).rows.map((r) => r.email);
  return (await client.query(
    `SELECT DISTINCT u.email FROM users u JOIN hotels h ON h.owner_agency_id = u.agency_id WHERE u.active`)).rows.map((r) => r.email);
}

announcementRouter.post("/api/announcements", authenticate, h(async (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (!SENDER_ROLES.has(auth.role)) throw httpError(403, "FORBIDDEN");

  const title = langText(req.body?.title, "TITLE", 200);
  const body = langText(req.body?.body, "BODY", 4000);
  const audienceType = String(req.body?.audienceType ?? "all_dmc");
  if (!AUDIENCE_TYPES.has(audienceType)) throw httpError(400, "INVALID_AUDIENCE_TYPE");
  const importance = String(req.body?.importance ?? "normal");
  if (!IMPORTANCE.has(importance)) throw httpError(400, "INVALID_IMPORTANCE");
  const publishAt = parseTime(req.body?.publishAt);
  const expiresAt = parseTime(req.body?.expiresAt);
  const emailCopy = req.body?.emailCopy === true;

  let audienceIds: string[] = [];
  if (audienceType === "agency_list") {
    const raw = req.body?.audienceIds;
    if (!Array.isArray(raw) || raw.length === 0) throw httpError(400, "AUDIENCE_REQUIRED");
    audienceIds = [...new Set(raw.map(String))];
    if (!audienceIds.every((id) => UUID_RE.test(id))) throw httpError(400, "INVALID_AUDIENCE_ID");
  }

  if (!isPlatformWide(auth.role)) {
    // A DMC announces only to its own sub-agencies; the platform-wide audience stays with the operator.
    if (auth.role !== "master_agency" || audienceType !== "agency_list") throw httpError(403, "FORBIDDEN");
    const own = (await pool.query(
      "SELECT count(*)::int AS n FROM agencies WHERE parent_agency_id = $1 AND id = ANY($2::uuid[])",
      [auth.agencyId, audienceIds])).rows[0].n;
    if (own !== audienceIds.length) throw httpError(403, "AUDIENCE_OUTSIDE_SCOPE");
  }

  const id = await withTransaction(async (client) => {
    const created = (await client.query(
      `INSERT INTO announcements(sender_agency_id, sender_user_id, title_tr, title_en, body_tr, body_en,
         audience_type, audience_ids, importance, publish_at, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::uuid[],$9,$10,$11) RETURNING id`,
      [auth.agencyId, auth.sub, title.tr, title.en, body.tr, body.en, audienceType, audienceIds, importance,
        publishAt ?? new Date(), expiresAt])).rows[0];

    await audit(client, auth.sub, auth.agencyId, "announcement.created", "announcement", created.id, {
      after: { audienceType, audienceIds, importance, publishAt, expiresAt },
    });

    if (emailCopy) {
      // A DMC sends with its own (tenant) settings; the operator keeps the platform sender.
      const tenantId = auth.agencyId ? await tenantOf(client, auth.agencyId) : null;
      for (const to of await resolveRecipients(client, audienceType, audienceIds)) {
        await enqueueMail(client, {
          tenantId, kind: "announcement", to,
          mail: { subject: title.tr, html: `<p>${escapeHtml(body.tr)}</p>`, text: body.tr },
          idempotencyKey: `announcement:${created.id}:${to}`,
        });
      }
    }
    return created.id as string;
  });

  res.status(201).json({ id });
}));

announcementRouter.get("/api/announcements", authenticate, h(async (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const vis = audienceClause(auth, 2);
  const rows = (await pool.query(
    `SELECT a.id, a.title_tr, a.title_en, a.body_tr, a.body_en, a.audience_type, a.importance,
            a.publish_at, a.expires_at, a.created_at, ar.read_at
       FROM announcements a
       LEFT JOIN announcement_reads ar ON ar.announcement_id = a.id AND ar.user_id = $1
      WHERE ${LIVE} AND ${vis.sql}
      ORDER BY a.publish_at DESC, a.created_at DESC`,
    [auth.sub, ...vis.params])).rows;
  res.json({ items: rows.map(mapRow) });
}));

// Sender's own list. Must precede /:id so "sent" is not read as an announcement id.
announcementRouter.get("/api/announcements/sent", authenticate, h(async (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const where = isPlatformWide(auth.role) ? "true" : "a.sender_agency_id = $1::uuid";
  const params = isPlatformWide(auth.role) ? [] : [auth.agencyId];
  const rows = (await pool.query(
    `SELECT a.id, a.title_tr, a.title_en, a.body_tr, a.body_en, a.audience_type, a.importance,
            a.publish_at, a.expires_at, a.created_at, NULL AS read_at
       FROM announcements a WHERE ${where} ORDER BY a.created_at DESC`, params)).rows;
  res.json({ items: rows.map(mapRow) });
}));

announcementRouter.get("/api/announcements/:id", authenticate, h(async (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const id = uuidParam(req, "ANNOUNCEMENT_NOT_FOUND");
  const vis = audienceClause(auth, 2);
  const platformWide = isPlatformWide(auth.role);
  const canRead = platformWide
    ? "true"
    : `(a.sender_agency_id = $2::uuid OR (${vis.sql} AND ${LIVE}))`;
  const params = platformWide ? [auth.sub, id] : [auth.sub, auth.agencyId, id];
  const idParam = platformWide ? 2 : 3;
  const row = (await pool.query(
    `SELECT a.id, a.title_tr, a.title_en, a.body_tr, a.body_en, a.audience_type, a.importance,
            a.publish_at, a.expires_at, a.created_at, ar.read_at
       FROM announcements a
       LEFT JOIN announcement_reads ar ON ar.announcement_id = a.id AND ar.user_id = $1
      WHERE a.id = $${idParam} AND ${canRead}`,
    params)).rows[0];
  if (!row) throw httpError(404, "ANNOUNCEMENT_NOT_FOUND");
  res.json(mapRow(row));
}));

announcementRouter.post("/api/announcements/:id/read", authenticate, h(async (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const id = uuidParam(req, "ANNOUNCEMENT_NOT_FOUND");
  const vis = audienceClause(auth, 1);
  const params = [...vis.params, id];
  const idParam = params.length;
  const visible = (await pool.query(
    `SELECT 1 FROM announcements a WHERE a.id = $${idParam} AND ${LIVE} AND ${vis.sql}`,
    params)).rowCount;
  if (!visible) throw httpError(404, "ANNOUNCEMENT_NOT_FOUND");
  await pool.query(
    "INSERT INTO announcement_reads(announcement_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [id, auth.sub]);
  res.status(204).end();
}));

announcementRouter.post("/api/announcements/:id/archive", authenticate, h(async (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const id = uuidParam(req, "ANNOUNCEMENT_NOT_FOUND");
  const result = isPlatformWide(auth.role)
    ? await pool.query("UPDATE announcements SET archived_at = now() WHERE id = $1 AND archived_at IS NULL RETURNING id", [id])
    : await pool.query("UPDATE announcements SET archived_at = now() WHERE id = $1 AND sender_agency_id = $2::uuid AND archived_at IS NULL RETURNING id", [id, auth.agencyId]);
  if (!result.rowCount) throw httpError(404, "ANNOUNCEMENT_NOT_FOUND");
  await audit(pool, auth.sub, auth.agencyId, "announcement.archived", "announcement", id, {});
  res.status(204).end();
}));
