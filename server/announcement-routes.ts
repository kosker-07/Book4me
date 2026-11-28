// B2B announcements (S1.2b / S1-019). An operator (Commercial; until #882 lands system_admin/back_office)
// or a DMC announces hotels, campaigns and stop-sales. A DMC may target only its own sub-agencies.
// Receivers read a live, targeted announcement and leave a per-user read receipt in their UI language.
// S1.1: an audience is enforced exactly — a sub-agency never inherits a DMC-only post and vice versa.
import { Router } from "express";
import { pool, withTransaction } from "./db";
import { audit, authenticate, AuthedRequest, httpError, isPlatformWide, uuidParam } from "./http";
import { UUID_RE } from "./validation";
import { enqueueMail, tenantOf } from "./mail/outbox";
import { h } from "./admin-routes";
import type { SessionClaims } from "./security";

export const announcementRouter = Router();

const SENDER_ROLES = new Set(["system_admin", "back_office", "master_agency"]);
const AUDIENCE_TYPES = new Set(["all_dmc", "all_sub", "agency_list", "dmc_subs"]);
const IMPORTANCE = new Set(["normal", "important"]);
const LANGS = ["tr", "en", "ar", "ru"] as const;
type Lang = (typeof LANGS)[number];
type Texts = Record<Lang, string>;

// A live announcement is published and not expired or archived. `LIVE` is a single constant so the
// mutation entry M238 can flip the window and the tests must notice.
const LIVE = "a.publish_at <= now() AND (a.expires_at IS NULL OR a.expires_at > now()) AND a.archived_at IS NULL";

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

/** Four-language text. At least one language must be filled; a missing language stays empty. */
function langText(value: unknown, field: string, max: number): Texts {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw httpError(400, `INVALID_${field}`);
  const raw = value as Record<string, unknown>;
  const out = { tr: "", en: "", ar: "", ru: "" } as Texts;
  for (const lang of LANGS) {
    const v = raw[lang];
    if (v === undefined || v === null) continue;
    if (typeof v !== "string") throw httpError(400, `INVALID_${field}`);
    const text = v.trim();
    if (text.length > max) throw httpError(400, `INVALID_${field}`);
    out[lang] = text;
  }
  if (!LANGS.some((lang) => out[lang])) throw httpError(400, `INVALID_${field}`);
  return out;
}

function parseTime(value: unknown): Date | null {
  if (value === undefined || value === null || value === "") return null;
  const at = new Date(String(value));
  if (Number.isNaN(at.getTime())) throw httpError(400, "INVALID_DATE");
  return at;
}

/** The receiver's UI language, falling back to the first filled language (tr, en, ar, ru). */
function pickText(map: Texts, preferred: string | null): { text: string; language: Lang } {
  if (preferred && (LANGS as readonly string[]).includes(preferred) && map[preferred as Lang])
    return { text: map[preferred as Lang], language: preferred as Lang };
  for (const lang of LANGS) if (map[lang]) return { text: map[lang], language: lang };
  return { text: "", language: "tr" };
}

async function viewerLanguage(userId: string): Promise<string | null> {
  const row = (await pool.query("SELECT language FROM users WHERE id = $1", [userId])).rows[0];
  return (row?.language as string | null) ?? null;
}

/** Receiver-visible audience. Exact membership only: `all_dmc` reaches DMC users, `all_sub` sub-agency
 *  users, `agency_list` the named agencies, `dmc_subs` the sub-agencies of one DMC (S1-019, S1.1).
 *  The operator sees everything. */
function audienceClause(auth: SessionClaims, paramIndex: number): { sql: string; params: unknown[] } {
  if (isPlatformWide(auth.role)) return { sql: "true", params: [] };
  const who = `$${paramIndex}::uuid`;
  const parts = [`(a.audience_type = 'agency_list' AND ${who} = ANY(a.audience_ids))`];
  if (auth.role === "master_agency") {
    parts.push("a.audience_type = 'all_dmc'");
  } else {
    parts.push("a.audience_type = 'all_sub'");
    parts.push(`(a.audience_type = 'dmc_subs' AND a.audience_dmc_id = (SELECT parent_agency_id FROM agencies WHERE id = ${who}))`);
  }
  return { sql: `(${parts.join(" OR ")})`, params: [auth.agencyId] };
}

const rowTexts = (r: any) => ({
  title: { tr: r.title_tr ?? "", en: r.title_en ?? "", ar: r.title_ar ?? "", ru: r.title_ru ?? "" } as Texts,
  body: { tr: r.body_tr ?? "", en: r.body_en ?? "", ar: r.body_ar ?? "", ru: r.body_ru ?? "" } as Texts,
});

const mapRow = (r: any, language: string | null) => {
  const { title, body } = rowTexts(r);
  const t = pickText(title, language);
  const b = pickText(body, language);
  return {
    id: r.id,
    title,
    body,
    titleText: t.text,
    bodyText: b.text,
    language: t.language,
    audienceType: r.audience_type,
    audienceIds: r.audience_ids ?? [],
    audienceDmcId: r.audience_dmc_id ?? null,
    importance: r.importance,
    publishAt: r.publish_at,
    expiresAt: r.expires_at ?? null,
    readAt: r.read_at ?? null,
    createdAt: r.created_at,
  };
};

async function resolveRecipients(client: { query: (sql: string, params?: any[]) => Promise<{ rows: any[] }> },
  audienceType: string, audienceIds: string[], audienceDmcId: string | null): Promise<{ email: string; language: string | null }[]> {
  if (audienceType === "agency_list")
    return (await client.query(
      `SELECT DISTINCT ON (u.email) u.email, u.language FROM users u
        WHERE u.active AND u.agency_id = ANY($1::uuid[]) ORDER BY u.email`, [audienceIds])).rows;
  if (audienceType === "all_dmc")
    return (await client.query(
      `SELECT DISTINCT ON (u.email) u.email, u.language FROM users u JOIN agencies a ON a.id = u.agency_id
        WHERE u.active AND a.type = 'master' ORDER BY u.email`)).rows;
  if (audienceType === "all_sub")
    return (await client.query(
      `SELECT DISTINCT ON (u.email) u.email, u.language FROM users u JOIN agencies a ON a.id = u.agency_id
        WHERE u.active AND a.type = 'sub' ORDER BY u.email`)).rows;
  return (await client.query(
    `SELECT DISTINCT ON (u.email) u.email, u.language FROM users u JOIN agencies a ON a.id = u.agency_id
      WHERE u.active AND a.type = 'sub' AND a.parent_agency_id = $1::uuid ORDER BY u.email`, [audienceDmcId])).rows;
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

  // An explicit window must not expire before (or when) it starts.
  if (publishAt && expiresAt && expiresAt <= publishAt) throw httpError(400, "INVALID_WINDOW");
  // The e-mail copy is sent at create time, so it cannot be scheduled for a later publish.
  if (emailCopy && publishAt && publishAt.getTime() > Date.now())
    throw httpError(400, "EMAIL_COPY_NEEDS_IMMEDIATE_PUBLISH");

  let audienceIds: string[] = [];
  let audienceDmcId: string | null = null;
  if (audienceType === "agency_list") {
    const raw = req.body?.audienceIds;
    if (!Array.isArray(raw) || raw.length === 0) throw httpError(400, "AUDIENCE_REQUIRED");
    audienceIds = [...new Set(raw.map(String))];
    if (!audienceIds.every((id) => UUID_RE.test(id))) throw httpError(400, "INVALID_AUDIENCE_ID");
  } else if (audienceType === "dmc_subs") {
    const raw = req.body?.audienceDmcId;
    if (raw === undefined || raw === null || raw === "") throw httpError(400, "AUDIENCE_REQUIRED");
    if (!UUID_RE.test(String(raw))) throw httpError(400, "INVALID_AUDIENCE_ID");
    audienceDmcId = String(raw);
  }

  if (!isPlatformWide(auth.role)) {
    // A DMC announces only to its own sub-agencies; the platform-wide audiences stay with the operator.
    if (auth.role !== "master_agency") throw httpError(403, "FORBIDDEN");
    if (audienceType === "dmc_subs") {
      if (audienceDmcId !== auth.agencyId) throw httpError(403, "AUDIENCE_OUTSIDE_SCOPE");
    } else if (audienceType === "agency_list") {
      const own = (await pool.query(
        "SELECT count(*)::int AS n FROM agencies WHERE parent_agency_id = $1 AND id = ANY($2::uuid[])",
        [auth.agencyId, audienceIds])).rows[0].n;
      if (own !== audienceIds.length) throw httpError(403, "AUDIENCE_OUTSIDE_SCOPE");
    } else throw httpError(403, "FORBIDDEN");
  }

  // A platform-wide sender may target only an existing master agency's sub-agencies.
  if (isPlatformWide(auth.role) && audienceType === "dmc_subs") {
    const master = (await pool.query(
      "SELECT 1 FROM agencies WHERE id = $1 AND type = 'master'", [audienceDmcId])).rowCount;
    if (!master) throw httpError(400, "INVALID_AUDIENCE_ID");
  }

  const id = await withTransaction(async (client) => {
    const created = (await client.query(
      `INSERT INTO announcements(sender_agency_id, sender_user_id,
         title_tr, title_en, title_ar, title_ru, body_tr, body_en, body_ar, body_ru,
         audience_type, audience_ids, audience_dmc_id, importance, publish_at, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::uuid[],$13,$14,$15,$16) RETURNING id`,
      [auth.agencyId, auth.sub, title.tr, title.en, title.ar, title.ru, body.tr, body.en, body.ar, body.ru,
        audienceType, audienceIds, audienceDmcId, importance, publishAt ?? new Date(), expiresAt])).rows[0];

    await audit(client, auth.sub, auth.agencyId, "announcement.created", "announcement", created.id, {
      after: { audienceType, audienceIds, audienceDmcId, importance, publishAt, expiresAt },
    });

    if (emailCopy) {
      // A DMC sends with its own (tenant) settings; the operator keeps the platform sender.
      const tenantId = auth.agencyId ? await tenantOf(client, auth.agencyId) : null;
      for (const to of await resolveRecipients(client, audienceType, audienceIds, audienceDmcId)) {
        const mailTitle = pickText(title, to.language);
        const mailBody = pickText(body, to.language);
        await enqueueMail(client, {
          tenantId, kind: "announcement", to: to.email,
          mail: { subject: mailTitle.text, html: `<p>${escapeHtml(mailBody.text)}</p>`, text: mailBody.text },
          idempotencyKey: `announcement:${created.id}:${to.email}`,
        });
      }
    }
    return created.id as string;
  });

  res.status(201).json({ id });
}));

announcementRouter.get("/api/announcements", authenticate, h(async (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const language = await viewerLanguage(auth.sub);
  const vis = audienceClause(auth, 2);
  const rows = (await pool.query(
    `SELECT a.id, a.title_tr, a.title_en, a.title_ar, a.title_ru, a.body_tr, a.body_en, a.body_ar, a.body_ru,
            a.audience_type, a.audience_ids, a.audience_dmc_id, a.importance,
            a.publish_at, a.expires_at, a.created_at, ar.read_at
       FROM announcements a
       LEFT JOIN announcement_reads ar ON ar.announcement_id = a.id AND ar.user_id = $1
      WHERE ${LIVE} AND ${vis.sql}
      ORDER BY a.publish_at DESC, a.created_at DESC`,
    [auth.sub, ...vis.params])).rows;
  res.json({ items: rows.map((r) => mapRow(r, language)) });
}));

// Sender's own list. Must precede /:id so "sent" is not read as an announcement id.
announcementRouter.get("/api/announcements/sent", authenticate, h(async (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const language = await viewerLanguage(auth.sub);
  const where = isPlatformWide(auth.role) ? "true" : "a.sender_agency_id = $1::uuid";
  const params = isPlatformWide(auth.role) ? [] : [auth.agencyId];
  const rows = (await pool.query(
    `SELECT a.id, a.title_tr, a.title_en, a.title_ar, a.title_ru, a.body_tr, a.body_en, a.body_ar, a.body_ru,
            a.audience_type, a.audience_ids, a.audience_dmc_id, a.importance,
            a.publish_at, a.expires_at, a.created_at, NULL AS read_at
       FROM announcements a WHERE ${where} ORDER BY a.created_at DESC`, params)).rows;
  res.json({ items: rows.map((r) => mapRow(r, language)) });
}));

announcementRouter.get("/api/announcements/:id", authenticate, h(async (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const id = uuidParam(req, "ANNOUNCEMENT_NOT_FOUND");
  const language = await viewerLanguage(auth.sub);
  const vis = audienceClause(auth, 2);
  const platformWide = isPlatformWide(auth.role);
  const canRead = platformWide
    ? "true"
    : `(a.sender_agency_id = $2::uuid OR (${vis.sql} AND ${LIVE}))`;
  const params = platformWide ? [auth.sub, id] : [auth.sub, auth.agencyId, id];
  const idParam = platformWide ? 2 : 3;
  const row = (await pool.query(
    `SELECT a.id, a.title_tr, a.title_en, a.title_ar, a.title_ru, a.body_tr, a.body_en, a.body_ar, a.body_ru,
            a.audience_type, a.audience_ids, a.audience_dmc_id, a.importance,
            a.publish_at, a.expires_at, a.created_at, ar.read_at
       FROM announcements a
       LEFT JOIN announcement_reads ar ON ar.announcement_id = a.id AND ar.user_id = $1
      WHERE a.id = $${idParam} AND ${canRead}`,
    params)).rows[0];
  if (!row) throw httpError(404, "ANNOUNCEMENT_NOT_FOUND");
  res.json(mapRow(row, language));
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
