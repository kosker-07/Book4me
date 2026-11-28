// CRM3 (S1-184): rule CRUD for follow-up / reminder e-mails.
// Scope comes from the caller, never from the body: operator roles manage the platform CRM (owner NULL),
// a DMC manages its own CRM (owner = its agency). A sub-agency has no access. Another tenant's rule is 404.
// S1-011/S1-013: the CRM module matrix is a request guard, not only a menu gate, so a closed module
// answers 403 CRM_NOT_ENABLED on read and write and writes nothing.
import { Router } from "express";
import { pool, withTransaction } from "./db";
import { audit, authenticate, AuthedRequest, httpError, isPlatformWide, Role, roles, uuidParam } from "./http";
import { h } from "./admin-routes";
import { crmAllowed } from "./crm/pipeline";
import { MAX_DAYS, MIN_DAYS, TRIGGERS, Trigger } from "./crm/reminders";
import { UUID_RE } from "./validation";

export const crmRouter = Router();

const access = [authenticate, roles("system_admin", "back_office", "master_agency")] as const;
const RULE_COLUMNS = 'id, trigger, days_before AS "daysBefore", active, created_at';
const scopeOf = (auth: { role: Role; agencyId: string | null }) => isPlatformWide(auth.role) ? null : auth.agencyId;

/**
 * The read scope for the reminder history. A NULL scope means "every book", so only a platform role may
 * hold one; an agency-role session that carries no agency gets a 403, never an unscoped read (#874 review).
 */
export function historyScope(auth: { role: Role; agencyId: string | null }): string | null {
  const owner = scopeOf(auth);
  if (owner === null && !isPlatformWide(auth.role)) throw httpError(403, "CRM_NOT_ENABLED");
  return owner;
}

/** Re-resolves the module on every request (S1-053). Platform roles sit outside a DMC contract. */
const requireCrmModule = async (req: AuthedRequest) => {
  if (isPlatformWide(req.auth!.role)) return;
  if (!(await crmAllowed(req.auth!.agencyId, req.auth!.role, req.auth!.sub)))
    throw httpError(403, "CRM_NOT_ENABLED");
};

const validTrigger = (v: unknown): v is Trigger => typeof v === "string" && (TRIGGERS as readonly string[]).includes(v);
const validDays = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= MIN_DAYS && (v as number) <= MAX_DAYS;

const scopedRule = async (client: { query: (...a: any[]) => Promise<any> }, id: string, owner: string | null) =>
  (await client.query(`SELECT ${RULE_COLUMNS} FROM crm_reminder_rules WHERE id = $1 AND owner_agency_id IS NOT DISTINCT FROM $2`, [id, owner])).rows[0];

crmRouter.get("/api/crm/reminder-rules", ...access, h(async (req, res) => {
  await requireCrmModule(req);
  const owner = scopeOf(req.auth!);
  const rows = (await pool.query(
    `SELECT ${RULE_COLUMNS} FROM crm_reminder_rules WHERE owner_agency_id IS NOT DISTINCT FROM $1 ORDER BY trigger`, [owner])).rows;
  res.json({ items: rows });
}));

crmRouter.post("/api/crm/reminder-rules", ...access, h(async (req, res) => {
  await requireCrmModule(req);
  const body = req.body || {};
  if (!validTrigger(body.trigger) || !validDays(body.daysBefore)
      || Object.keys(body).some(k => k !== "trigger" && k !== "daysBefore"))
    throw httpError(400, "INVALID_REMINDER_RULE");
  const owner = scopeOf(req.auth!);
  const row = await withTransaction(async client => {
    let inserted;
    try {
      inserted = (await client.query(
        `INSERT INTO crm_reminder_rules(owner_agency_id, trigger, days_before, created_by)
         VALUES ($1,$2,$3,$4) RETURNING ${RULE_COLUMNS}`, [owner, body.trigger, body.daysBefore, req.auth!.sub])).rows[0];
    } catch (error: any) {
      if (error?.code === "23505") throw httpError(409, "RULE_EXISTS");
      throw error;
    }
    await audit(client, req.auth!.sub, owner, "crm.reminder_rule.created", "crm_reminder_rule", inserted.id, { after: inserted });
    return inserted;
  });
  res.status(201).json(row);
}));

crmRouter.put("/api/crm/reminder-rules/:id", ...access, h(async (req, res) => {
  await requireCrmModule(req);
  const id = uuidParam(req, "NOT_FOUND");
  const body = req.body || {};
  if (Object.keys(body).some(k => !["trigger", "daysBefore", "active"].includes(k))
      || (body.trigger !== undefined && !validTrigger(body.trigger))
      || (body.daysBefore !== undefined && !validDays(body.daysBefore))
      || (body.active !== undefined && typeof body.active !== "boolean"))
    throw httpError(400, "INVALID_REMINDER_RULE");
  const owner = scopeOf(req.auth!);
  const updated = await withTransaction(async client => {
    const before = await scopedRule(client, id, owner);
    if (!before) throw httpError(404, "NOT_FOUND");
    const next = { trigger: body.trigger ?? before.trigger, daysBefore: body.daysBefore ?? before.daysBefore, active: body.active ?? before.active };
    let row;
    try {
      row = (await client.query(
        `UPDATE crm_reminder_rules SET trigger = $2, days_before = $3, active = $4, updated_at = now()
          WHERE id = $1 AND owner_agency_id IS NOT DISTINCT FROM $5 RETURNING ${RULE_COLUMNS}`,
        [id, next.trigger, next.daysBefore, next.active, owner])).rows[0];
    } catch (error: any) {
      if (error?.code === "23505") throw httpError(409, "RULE_EXISTS");
      throw error;
    }
    await audit(client, req.auth!.sub, owner, "crm.reminder_rule.updated", "crm_reminder_rule", id, { before, after: row });
    return row;
  });
  res.json(updated);
}));

crmRouter.delete("/api/crm/reminder-rules/:id", ...access, h(async (req, res) => {
  await requireCrmModule(req);
  const id = uuidParam(req, "NOT_FOUND");
  const owner = scopeOf(req.auth!);
  await withTransaction(async client => {
    const before = await scopedRule(client, id, owner);
    if (!before) throw httpError(404, "NOT_FOUND");
    await client.query("DELETE FROM crm_reminder_rules WHERE id = $1 AND owner_agency_id IS NOT DISTINCT FROM $2", [id, owner]);
    await audit(client, req.auth!.sub, owner, "crm.reminder_rule.deleted", "crm_reminder_rule", id, { before });
  });
  res.status(204).end();
}));

// S1-184 (B6): the reminder history. A DMC reads the scheduled / sent / skipped rows of its own CRM, the
// operator reads every scope including platform rows. Scope is imposed in SQL before pagination, so a
// ?rule= filter can never widen it. Reading history writes nothing.
const HISTORY_COLUMNS = `id, rule_id AS "ruleId", owner_agency_id AS "ownerAgencyId", subject_type AS "subjectType",
                         subject_id AS "subjectId", recipient_agency_id AS "recipientAgencyId",
                         period_key AS "periodKey", send_on AS "sendOn",
                         state, skip_reason AS "skipReason", sent_at AS "sentAt", created_at AS "createdAt"`;

crmRouter.get("/api/crm/reminders", ...access, h(async (req, res) => {
  await requireCrmModule(req);
  const q = req.query;
  const limit = q.limit === undefined ? 50 : Number(q.limit), offset = q.offset === undefined ? 0 : Number(q.offset);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(offset) || offset < 0 || offset > 1_000_000)
    throw httpError(400, "INVALID_PAGINATION");
  const ruleId = q.rule === undefined ? null : typeof q.rule === "string" && UUID_RE.test(q.rule) ? q.rule : null;
  if (q.rule !== undefined && ruleId === null) throw httpError(400, "INVALID_RULE_ID");
  // The operator scope is NULL, which means "every book": no owner predicate at all, so platform rows are
  // in. historyScope hands that NULL only to a platform role; an unscoped agency session is a 403 (#874).
  const owner = historyScope(req.auth!);
  const scopes: string[] = [];
  const args: unknown[] = [];
  if (owner) { args.push(owner); scopes.push(`owner_agency_id = $${args.length}`); }
  if (ruleId) { args.push(ruleId); scopes.push(`rule_id = $${args.length}`); }
  const where = scopes.length ? `WHERE ${scopes.join(" AND ")}` : "";
  const [items, total] = await Promise.all([
    pool.query(`SELECT ${HISTORY_COLUMNS} FROM crm_reminders ${where}
                  ORDER BY send_on DESC, created_at DESC, id DESC LIMIT $${args.length + 1}::int OFFSET $${args.length + 2}::int`,
      [...args, limit, offset]),
    pool.query(`SELECT count(*)::int AS count FROM crm_reminders ${where}`, args)
  ]);
  res.json({ items: items.rows, total: total.rows[0]?.count ?? 0, limit, offset });
}));
