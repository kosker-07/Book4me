// CRM5 (S1-188, S1.21 §S1.21): the scoring core behind a survey answer.
// One accepted answer stores one score and fans out one score event per subject the booking really has, so
// a direct stay writes no supplier row. Events aggregate over a rolling window, and a score at or below the
// threshold raises one alert per subject per UTC day (event_key carries the day, so its UNIQUE index is the
// whole dedupe rule). Supplier and DMC scores are operator-only (the S1-187 rule): a DMC asking for a
// supplier score is 403, another DMC's score is 404, so the existence of another tenant's data is not leaked.
// Scale is 1-5 per issue #381; docs/analysis/CRM5_surveys.md still says 0-10 NPS.
import { Router } from "express";
import { pool, withTransaction } from "../db";
import { audit, authenticate, AuthedRequest, httpError, isPlatformWide, Role, roles } from "../http";
import { h } from "../admin-routes";
import { tenantOf } from "../mail/outbox";
import { UUID_RE } from "../validation";

export interface Db { query: (sql: string, params?: any[]) => Promise<{ rows: any[]; rowCount?: number | null }> }

export const SUBJECT_KINDS = ["hotel", "supplier", "dmc", "agency"] as const;
export type SubjectKind = (typeof SUBJECT_KINDS)[number];

const isKind = (v: unknown): v is SubjectKind => typeof v === "string" && (SUBJECT_KINDS as readonly string[]).includes(v);

/** The thresholds are data, in the one seeded row; the operator can change them without a deploy. */
export async function scoreSettings(db: Db): Promise<{ singleLow: number; windowDays: number; minResponsesPerPeriod: number }> {
  const row = (await db.query("SELECT thresholds FROM crm_score_settings WHERE id = 1")).rows[0]?.thresholds ?? {};
  return {
    singleLow: numOrDefault(row.singleLow, 3),
    windowDays: numOrDefault(row.windowDays, 90),
    minResponsesPerPeriod: numOrDefault(row.minResponsesPerPeriod, 3)
  };
}

/** Parse a possibly-missing setting value, falling back to a default. */
function numOrDefault(v: unknown, fallback: number): number {
  return Number.isFinite(Number(v)) ? Number(v) : fallback;
}

/**
 * The subjects this booking really involves. A subject only exists when the booking has it, so the supplier
 * row appears exactly for a booking with a supplier_bookings row, the DMC subject is the seller DMC that
 * owns the hotel (the performance being rated), and the agency subject is the buyer.
 */
async function subjectsFor(db: Db, bookingId: string): Promise<{ subject_kind: SubjectKind; subject_id: string }[]> {
  return (await db.query(
    `SELECT 'hotel' AS subject_kind, b.hotel_id::text AS subject_id
       FROM bookings b WHERE b.id = $1 AND b.hotel_id IS NOT NULL
     UNION ALL
     SELECT 'agency', b.agency_id::text FROM bookings b WHERE b.id = $1 AND b.agency_id IS NOT NULL
     UNION ALL
     SELECT 'dmc', h.owner_agency_id::text
       FROM bookings b JOIN hotels h ON h.id = b.hotel_id
      WHERE b.id = $1 AND h.owner_agency_id IS NOT NULL
     UNION ALL
     SELECT DISTINCT 'supplier', s.supplier_code FROM supplier_bookings s WHERE s.booking_id = $1
     ORDER BY 1, 2`, [bookingId])).rows;
}

/**
 * One alert per subject per UTC day. event_key carries subject, rule and day, so the UNIQUE index decides
 * the dedupe and a second low answer on the same day updates nothing.
 */
async function raiseLowScoreAlert(db: Db, e: { subject_kind: SubjectKind; subject_id: string; score: number },
                                  now: Date): Promise<boolean> {
  const { singleLow } = await scoreSettings(db);
  if (e.score > singleLow) return false;
  const periodKey = now.toISOString().slice(0, 10);
  const inserted = (await db.query(
    `INSERT INTO crm_score_alerts(subject_kind, subject_id, rule, score, responses, period_key, event_key)
     VALUES ($1,$2,'single_low',$3,1,$4::date,$5)
     ON CONFLICT (event_key) DO NOTHING RETURNING id`,
    [e.subject_kind, e.subject_id, e.score, periodKey,
     `${e.subject_kind}:${e.subject_id}:single_low:${periodKey}`])).rows[0];
  return !!inserted;
}

/**
 * The persistence rule: a subject whose current UTC month holds at least `minResponsesPerPeriod` answers
 * and whose mean sits at or below the single-low threshold gets one `persistent_low` alert for that month.
 * event_key carries the month, so re-evaluating the month on every answer inserts nothing twice.
 * An advisory lock on (subject_kind, subject_id) ensures parallel answers for the same subject cannot
 * both count their responses and miss the alert.
 */
async function raisePersistentAlert(db: Db, subject: { subject_kind: SubjectKind; subject_id: string },
                                    now: Date): Promise<boolean> {
  const { singleLow, minResponsesPerPeriod } = await scoreSettings(db);
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  // Advisory lock ensures serial evaluation per subject; hashtext produces a 32-bit int from the text.
  await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`${subject.subject_kind}:${subject.subject_id}`]);
  const row = (await db.query(
    `SELECT count(*)::int AS responses, avg(score)::float8 AS average
       FROM crm_score_events
      WHERE subject_kind = $1 AND subject_id = $2 AND occurred_at >= $3 AND occurred_at < $4`,
    [subject.subject_kind, subject.subject_id, from, to])).rows[0];
  if (row.responses < minResponsesPerPeriod || row.average > singleLow) return false;
  const periodKey = from.toISOString().slice(0, 10);
  const inserted = (await db.query(
    `INSERT INTO crm_score_alerts(subject_kind, subject_id, rule, score, responses, period_key, event_key)
     VALUES ($1,$2,'persistent_low',$3,$4,$5::date,$6)
     ON CONFLICT (event_key) DO NOTHING RETURNING id`,
    [subject.subject_kind, subject.subject_id, Number(row.average).toFixed(2), row.responses, periodKey,
     `${subject.subject_kind}:${subject.subject_id}:persistent_low:${periodKey}`])).rows[0];
  return !!inserted;
}

/**
 * Stores one answer for an invitation and its score events. A second answer for the same invitation is not
 * stored and changes nothing, because the UNIQUE on invitation_id swallows it (the caller reports the 409).
 */
export async function recordResponse(db: Db, invitation: { id: string; booking_id: string },
                                     input: { score: number; comment?: string | null; commentConsent?: boolean },
                                     now: Date = new Date()): Promise<boolean> {
  const stored = (await db.query(
    `INSERT INTO survey_responses(invitation_id, score, comment, comment_consent)
     VALUES ($1,$2,$3,$4) ON CONFLICT (invitation_id) DO NOTHING RETURNING id`,
    [invitation.id, input.score, input.comment ?? null, input.commentConsent ?? false])).rows[0];
  if (!stored) return false;
  const subjects = await subjectsFor(db, invitation.booking_id);
  for (const s of subjects)
    await db.query(
      `INSERT INTO crm_score_events(response_id, subject_kind, subject_id, score, occurred_at)
       VALUES ($1,$2,$3,$4,$5) ON CONFLICT (response_id, subject_kind, subject_id) DO NOTHING`,
      [stored.id, s.subject_kind, s.subject_id, input.score, now]);
  for (const s of subjects) {
    await raiseLowScoreAlert(db, { ...s, score: input.score }, now);
    await raisePersistentAlert(db, s, now);
  }
  return true;
}

/** Mean, count and low count over the rolling window; `responses: 0` means this subject has no score yet. */
export async function scoreSummary(db: Db, kind: SubjectKind, subjectId: string, now: Date = new Date()) {
  const { singleLow, windowDays } = await scoreSettings(db);
  const row = (await db.query(
    `SELECT count(*)::int AS responses, round(avg(score), 2)::text AS average,
            count(*) FILTER (WHERE score <= $4)::int AS "lowResponses"
       FROM crm_score_events
      WHERE subject_kind = $1 AND subject_id = $2
        AND occurred_at >= $3::timestamptz - ($5::int * interval '1 day')`,
    [kind, subjectId, now, singleLow, windowDays])).rows[0];
  return {
    subjectKind: kind, subjectId, windowDays,
    responses: row.responses, average: row.average === null ? null : Number(row.average),
    lowResponses: row.lowResponses
  };
}

/**
 * S1-187 rule: supplier, DMC and agency scores never leave the operator (403, so the caller learns the subject
 * is operator-only). A DMC reads the hotel score of a hotel it owns and nothing else (404, so another tenant's
 * hotel is not even confirmed to exist).
 */
async function assertCanRead(db: Db, auth: { role: Role; agencyId: string | null }, kind: SubjectKind, subjectId: string) {
  if (isPlatformWide(auth.role)) return;
  if (kind === "supplier") throw httpError(403, "OPERATOR_ONLY");
  if (kind === "dmc" || kind === "agency") throw httpError(403, "OPERATOR_ONLY");
  if (!auth.agencyId) throw httpError(403, "OPERATOR_ONLY");
  const tenant = await tenantOf(db, auth.agencyId);
  const owned = (await db.query("SELECT 1 FROM hotels WHERE id = $1 AND owner_agency_id = $2", [subjectId, tenant])).rows[0];
  if (!owned) throw httpError(404, "SCORE_NOT_FOUND");
}

const validSubject = (kind: unknown, id: unknown): kind is SubjectKind =>
  isKind(kind) && typeof id === "string" &&
  (kind === "supplier" ? /^[A-Za-z0-9_-]{1,32}$/.test(id) : UUID_RE.test(id));

export const scoresRouter = Router();
const scoresAccess = [authenticate, roles("system_admin", "back_office", "master_agency")] as const;

/** Guest / buyer answer link. The invitation token is the only credential, and one answer is final. */
scoresRouter.post("/s/:token/responses", h(async (req: AuthedRequest, res) => {
  const token = String(req.params.token ?? "");
  if (!UUID_RE.test(token)) throw httpError(400, "INVALID_SURVEY_TOKEN");
  const body = req.body || {};
  if (!Number.isInteger(body.score) || body.score < 1 || body.score > 5
      || (body.comment !== undefined && body.comment !== null && typeof body.comment !== "string")
      || (body.commentConsent !== undefined && typeof body.commentConsent !== "boolean"))
    throw httpError(400, "INVALID_SURVEY_RESPONSE");
  const invitation = (await pool.query(
    "SELECT id, booking_id, expires_at FROM survey_invitations WHERE token = $1", [token])).rows[0];
  if (!invitation) throw httpError(404, "SURVEY_NOT_FOUND");
  const expiresAt = invitation.expires_at === null || invitation.expires_at === undefined
    ? null : String(invitation.expires_at).slice(0, 10);
  if (expiresAt !== null && new Date().toISOString().slice(0, 10) > expiresAt)
    throw httpError(410, "SURVEY_EXPIRED");
  const stored = await withTransaction(client => recordResponse(client as unknown as Db, invitation, body));
  if (!stored) throw httpError(409, "SURVEY_ALREADY_ANSWERED");
  res.status(201).json({ ok: true });
}));

/** Cross-tenant list: operator only. A DMC gets its own numbers from the subject form below. */
scoresRouter.get("/api/crm/scores", ...scoresAccess, h(async (req: AuthedRequest, res) => {
  const kind = typeof req.query.subjectKind === "string" ? req.query.subjectKind : "";
  const subjectId = typeof req.query.subjectId === "string" ? req.query.subjectId : "";

  if (!kind && !subjectId) {
    if (!isPlatformWide(req.auth!.role)) throw httpError(403, "OPERATOR_ONLY");
    const rows = (await pool.query(
      `SELECT subject_kind, subject_id, count(*)::int AS responses, round(avg(score), 2)::text AS average
         FROM crm_score_events GROUP BY 1, 2 ORDER BY 1, 2`)).rows;
    res.json({ items: rows.map(r => ({
      subjectKind: r.subject_kind, subjectId: r.subject_id,
      responses: r.responses, average: r.average === null ? null : Number(r.average)
    })) });
    return;
  }

  if (!validSubject(kind, subjectId)) throw httpError(400, "INVALID_SCORE_SUBJECT");
  await assertCanRead(pool as unknown as Db, { role: req.auth!.role, agencyId: req.auth!.agencyId ?? null }, kind, subjectId);
  const summary = await scoreSummary(pool as unknown as Db, kind, subjectId);
  if (!summary.responses) throw httpError(404, "SCORE_NOT_FOUND");
  res.json(summary);
}));

/** The stored alert's columns in the API shape. numeric arrives from pg as a string. */
const publicAlert = (r: any) => ({
  id: r.id, subjectKind: r.subject_kind, subjectId: r.subject_id, rule: r.rule,
  score: Number(r.score), responses: r.responses,
  periodKey: r.period_key === null || r.period_key === undefined ? null : String(r.period_key).slice(0, 10),
  state: r.state, createdAt: r.created_at, ackBy: r.ack_by, ackAt: r.ack_at
});

const ALERT_STATES = ["open", "ack", "dismissed"] as const;

/** An integer query parameter inside [min, max]; anything else is a 400, so the page size cannot grow past 100. */
const intQuery = (value: unknown, fallback: number, min: number, max: number) => {
  if (value === undefined || value === "") return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw httpError(400, "INVALID_ALERT_QUERY");
  return n;
};

/**
 * S1-188: the operator sees every low-score alert, newest first, filtered by state and subject and paged
 * (limit <= 100). Alerts are cross-tenant, so this is the operator-only read side of `crm_score_alerts`;
 * a DMC gets the S1-187 answer (403), never a tenant-filtered list.
 */
scoresRouter.get("/api/crm/score-alerts", ...scoresAccess, h(async (req: AuthedRequest, res) => {
  if (!isPlatformWide(req.auth!.role)) throw httpError(403, "OPERATOR_ONLY");
  const state = req.query.state === undefined ? null : String(req.query.state);
  if (state !== null && !(ALERT_STATES as readonly string[]).includes(state)) throw httpError(400, "INVALID_ALERT_QUERY");
  const kind = req.query.subjectKind === undefined ? null : String(req.query.subjectKind);
  if (kind !== null && !isKind(kind)) throw httpError(400, "INVALID_ALERT_QUERY");
  const limit = intQuery(req.query.limit, 50, 1, 100);
  const offset = intQuery(req.query.offset, 0, 0, Number.MAX_SAFE_INTEGER);

  const where: string[] = [], params: unknown[] = [];
  if (state !== null) { params.push(state); where.push(`state = $${params.length}`); }
  if (kind !== null) { params.push(kind); where.push(`subject_kind = $${params.length}`); }
  params.push(limit); const lim = params.length;
  params.push(offset); const off = params.length;
  const rows = (await pool.query(
    `SELECT * FROM crm_score_alerts ${where.length ? "WHERE " + where.join(" AND ") : ""}
      ORDER BY created_at DESC, id DESC LIMIT $${lim} OFFSET $${off}`, params)).rows;
  res.json({ items: rows.map(publicAlert), limit, offset });
}));

/**
 * S1-188: an operator acknowledges an open alert. The state predicate sits in the UPDATE, so two racing
 * acks cannot both win; the caller that loses reads 409 and cannot overwrite the first ack's identity.
 */
scoresRouter.post("/api/crm/score-alerts/:id/ack", ...scoresAccess, h(async (req: AuthedRequest, res) => {
  if (!isPlatformWide(req.auth!.role)) throw httpError(403, "OPERATOR_ONLY");
  const id = String(req.params.id ?? "");
  if (!UUID_RE.test(id)) throw httpError(404, "ALERT_NOT_FOUND");
  const updated = await withTransaction(async client => {
    const row = (await client.query(
      `UPDATE crm_score_alerts SET state = 'ack', ack_by = $2, ack_at = now()
        WHERE id = $1 AND state = 'open' RETURNING *`, [id, req.auth!.sub])).rows[0];
    if (!row) {
      const current = (await client.query("SELECT state FROM crm_score_alerts WHERE id = $1", [id])).rows[0];
      if (!current) throw httpError(404, "ALERT_NOT_FOUND");
      throw httpError(409, "ALERT_NOT_OPEN");
    }
    await audit(client, req.auth!.sub, null, "crm.score_alert_acknowledged", "crm_score_alert", id,
      { before: { state: "open" }, after: { state: "ack" } });
    return row;
  });
  res.json(publicAlert(updated));
}));

/** The three thresholds and their closed ranges. Anything outside is a 400, so a typo cannot disable alerts. */
const SETTING_RANGES = { singleLow: [1, 5], windowDays: [7, 365], minResponsesPerPeriod: [1, 100] } as const;
type SettingKey = keyof typeof SETTING_RANGES;

/** S1-188 §7: the operator reads the live thresholds. */
scoresRouter.get("/api/crm/score-settings", authenticate, roles("system_admin"), h(async (_req: AuthedRequest, res) => {
  res.json(await scoreSettings(pool as unknown as Db));
}));

/**
 * S1-188 §7: the system administrator changes the thresholds. A provided value is range-checked, an omitted
 * one keeps its current value, and the change is audited with before/after so the old threshold is recoverable.
 * The current row is read inside an advisory-locked transaction so two concurrent partial updates cannot
 * overwrite each other: each transaction reads the latest stored value, merges its own change, and writes.
 */
scoresRouter.put("/api/crm/score-settings", authenticate, roles("system_admin"), h(async (req: AuthedRequest, res) => {
  const body = req.body || {};
  const keys = (Object.keys(SETTING_RANGES) as SettingKey[]).filter(k => body[k] !== undefined);
  if (!keys.length) throw httpError(400, "INVALID_SCORE_SETTINGS");
  for (const key of keys) {
    const [min, max] = SETTING_RANGES[key];
    if (!Number.isInteger(body[key]) || body[key] < min || body[key] > max) throw httpError(400, "INVALID_SCORE_SETTINGS");
  }
  const { current, next } = await withTransaction(async client => {
    // Advisory lock serializes concurrent updates so no request works off a stale snapshot.
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["crm_score_settings"]);
    const row = (await client.query("SELECT thresholds FROM crm_score_settings WHERE id = 1")).rows[0];
    const cur = {
      singleLow: numOrDefault(row?.thresholds?.singleLow, 3),
      windowDays: numOrDefault(row?.thresholds?.windowDays, 90),
      minResponsesPerPeriod: numOrDefault(row?.thresholds?.minResponsesPerPeriod, 3)
    };
    const nxt = { ...cur, ...Object.fromEntries(keys.map(k => [k, body[k]])) };
    await client.query("UPDATE crm_score_settings SET thresholds = $1::jsonb, updated_at = now() WHERE id = 1",
      [JSON.stringify(nxt)]);
    await audit(client, req.auth!.sub, null, "crm.score_settings_updated", "crm_score_settings", "1",
      { before: cur, after: nxt });
    return { current: cur, next: nxt };
  });
  res.json(next);
}));
