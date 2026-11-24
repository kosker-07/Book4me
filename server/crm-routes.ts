// CRM3 (S1-184): rule CRUD for follow-up / reminder e-mails.
// Scope comes from the caller, never from the body: operator roles manage the platform CRM (owner NULL),
// a DMC manages its own CRM (owner = its agency). A sub-agency has no access. Another tenant's rule is 404.
// S1-190 (S1.2): the CRM API is closed whenever the module matrix says so, not just in the menu.
import { NextFunction, Response, Router } from "express";
import { pool, withTransaction } from "./db";
import { audit, authenticate, AuthedRequest, httpError, isPlatformWide, Role, roles, uuidParam } from "./http";
import { h } from "./admin-routes";
import { fromRow, MODULES, PERMISSION_SQL } from "./permissions";
import { MAX_DAYS, MIN_DAYS, TRIGGERS, Trigger } from "./crm/reminders";

export const crmRouter = Router();

/** Contract ∩ package ∩ role template ∩ per-user grant ∩ operator toggle, resolved fresh per request. */
const requireCrm = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const auth = req.auth!;
    if (isPlatformWide(auth.role)) return next();
    const rows = (await pool.query(PERMISSION_SQL, [auth.agencyId, auth.role, auth.sub, MODULES])).rows;
    const crm = rows.find((row: { module: string }) => row.module === "crm");
    if (!crm || !fromRow(crm)) return res.status(403).json({ error: "CRM_NOT_ENABLED" });
    next();
  } catch (error) { next(error); }
};

const access = [authenticate, roles("system_admin", "back_office", "master_agency"), requireCrm] as const;
const RULE_COLUMNS = 'id, trigger, days_before AS "daysBefore", active, created_at';
const scopeOf = (auth: { role: Role; agencyId: string | null }) => isPlatformWide(auth.role) ? null : auth.agencyId;

const validTrigger = (v: unknown): v is Trigger => typeof v === "string" && (TRIGGERS as readonly string[]).includes(v);
const validDays = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= MIN_DAYS && (v as number) <= MAX_DAYS;

const scopedRule = async (client: { query: (...a: any[]) => Promise<any> }, id: string, owner: string | null) =>
  (await client.query(`SELECT ${RULE_COLUMNS} FROM crm_reminder_rules WHERE id = $1 AND owner_agency_id IS NOT DISTINCT FROM $2`, [id, owner])).rows[0];

crmRouter.get("/api/crm/reminder-rules", ...access, h(async (req, res) => {
  const owner = scopeOf(req.auth!);
  const rows = (await pool.query(
    `SELECT ${RULE_COLUMNS} FROM crm_reminder_rules WHERE owner_agency_id IS NOT DISTINCT FROM $1 ORDER BY trigger`, [owner])).rows;
  res.json({ items: rows });
}));

crmRouter.post("/api/crm/reminder-rules", ...access, h(async (req, res) => {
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
