// CRM2 (S1.21 §2, S1-182/S1-183): the DMC sales pipeline.
//
// An opportunity lives in one DMC book and points at one account: a sub-agency of that DMC or the DMC
// itself. Stages move forward only — lead → meeting → offer → agreement → active_customer — or to lost
// with a reason from a fixed list. Moving a stage restarts stage_since.
//
// An item that stays in one stage longer than the operator-set duration is flagged in the list view and
// escalated by a job: first to its owner, then to the owner's manager. The job takes an injected clock
// and never escalates the same opportunity and level twice.
//
// Every write appends one audit row. A DMC sees only its own book; another DMC's row answers 404.
import { Router } from "express";
import type { PoolClient } from "pg";
import { pool, withTransaction } from "../db";
import { audit, authenticate, AuthedRequest, httpError, isPlatformWide, roles, uuidParam } from "../http";
import { h } from "../admin-routes";
import { fromRow, PERMISSION_SQL } from "../permissions";
import { CURRENCIES } from "../reference";
import { UUID_RE } from "../validation";
import { exportFilters, exportFormat, exportRowCap, exportRows } from "../export";

export const crmRouter = Router();

const readAccess = [authenticate, roles("master_agency", "system_admin", "back_office")] as const;

const CRM_EXPORT_COLUMNS = ["id", "agencyId", "accountAgencyId", "name", "stage", "ownerId", "nextStep", "stageSince", "lostReason", "lostNote", "stageDays", "stalled"];
const dmcAccess = [authenticate, roles("master_agency")] as const;
const operatorAccess = [authenticate, roles("system_admin", "back_office")] as const;

export const STAGES = ["lead", "meeting", "offer", "agreement", "active_customer", "lost"] as const;
export type Stage = (typeof STAGES)[number];
export const LOST_REASONS = ["price", "no_product", "competitor", "no_answer", "other"] as const;
/** Stages a stalled item is escalated from; a won or lost item is finished. */
const OPEN_STAGES = ["lead", "meeting", "offer", "agreement"] as const;
/** The only forward move from each stage. `lost` is reachable from every open stage. */
export const NEXT_STAGE: Record<string, string | null> = {
  lead: "meeting", meeting: "offer", offer: "agreement", agreement: "active_customer",
  active_customer: null, lost: null
};
export const DEFAULT_STALL_DAYS = 14;
const DAY_MS = 86_400_000;

const isStage = (v: unknown): v is Stage => typeof v === "string" && (STAGES as readonly string[]).includes(v);
const isLostReason = (v: unknown): boolean => typeof v === "string" && (LOST_REASONS as readonly string[]).includes(v);
/** S1-182: a deal amount fits the currency's precision and is never negative. NULL means "not known yet". */
/** Maximum value for 2-decimal currencies: numeric(14,2) = 999_999_999_999.99 */
/** Maximum value for 3-decimal currencies: numeric(15,3) = 9_999_999_999_999.999 */
const MAX_VALUE_2_DEC = 999_999_999_999.99;
const MAX_VALUE_3_DEC = 9_999_999_999_999.999;

/** Validates that a value has no more decimal places than the currency allows. */
function hasValidDecimals(value: number, currency: string | null): boolean {
  if (currency === null || currency === undefined) return true; // validated elsewhere
  const minorUnits = CURRENCIES[currency]?.minorUnits ?? 2;
  const factor = Math.pow(10, minorUnits);
  // Check if value has more decimal places than allowed by multiplying and checking for remainder
  const scaled = value * factor;
  return Number.isInteger(Math.round(scaled * 1e10) / 1e10); // handle floating point precision
}

/** Returns the max value allowed for a given currency based on its minor units. */
function maxValueForCurrency(currency: string | null): number {
  if (currency === null || currency === undefined) return MAX_VALUE_2_DEC;
  const minorUnits = CURRENCIES[currency]?.minorUnits ?? 2;
  return minorUnits === 3 ? MAX_VALUE_3_DEC : MAX_VALUE_2_DEC;
}

/** Validates a value against currency-specific precision rules. */
const isValue = (v: unknown, currency?: string | null): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= maxValueForCurrency(currency ?? null) && hasValidDecimals(v, currency ?? null);

const isCurrency = (v: unknown): v is string =>
  typeof v === "string" && Object.prototype.hasOwnProperty.call(CURRENCIES, v);

type Db = { query: (sql: string, params?: any[]) => Promise<{ rows: any[] }> };

/** Resolves the CRM module for one DMC through the shared permission matrix. */
export async function crmAllowed(agencyId: string | null, role: string, userId: string): Promise<boolean> {
  if (!agencyId) return false;
  const row = (await pool.query(PERMISSION_SQL, [agencyId, role, userId, ["crm"]])).rows[0];
  return row ? fromRow(row) : false;
}

const ITEM_SQL = `SELECT id, agency_id, account_agency_id, name, stage, owner_id, next_step,
                         value, currency, stage_since, lost_reason, lost_note, created_at, updated_at,
                         EXTRACT(EPOCH FROM (now() - stage_since)) / 86400 AS stage_days
                    FROM crm_opportunities`;

/** Reads one opportunity the caller may see; anything else is a 404. */
async function visibleOpportunity(db: Db, req: AuthedRequest, id: string) {
  const row = (await db.query(`${ITEM_SQL} WHERE id = $1`, [id])).rows[0];
  if (!row) throw httpError(404, "NOT_FOUND");
  if (!isPlatformWide(req.auth!.role) && row.agency_id !== req.auth!.agencyId) throw httpError(404, "NOT_FOUND");
  return row;
}

function publicItem(row: any, stallDays: number) {
  const days = Math.floor(Number(row.stage_days));
  const open = (OPEN_STAGES as readonly string[]).includes(row.stage);
  return {
    id: row.id, agencyId: row.agency_id, accountAgencyId: row.account_agency_id, name: row.name,
    stage: row.stage, ownerId: row.owner_id, nextStep: row.next_step, stageSince: row.stage_since,
    value: row.value === null || row.value === undefined ? null : Number(row.value), currency: row.currency,
    lostReason: row.lost_reason, lostNote: row.lost_note,
    stageDays: days, stalled: open && days > stallDays
  };
}

const snapshot = (row: any) => ({
  agencyId: row.agency_id, accountAgencyId: row.account_agency_id, name: row.name, stage: row.stage,
  ownerId: row.owner_id, nextStep: row.next_step,
  value: row.value === null || row.value === undefined ? null : Number(row.value), currency: row.currency,
  lostReason: row.lost_reason, lostNote: row.lost_note,
  stageSince: row.stage_since
});

/** The account's book: its parent DMC for a sub-agency, or itself for a DMC. Null when unknown. */
export async function accountBook(accountAgencyId: string): Promise<{ book: string } | null> {
  const row = (await pool.query("SELECT id, type, parent_agency_id FROM agencies WHERE id = $1", [accountAgencyId])).rows[0];
  if (!row) return null;
  if (row.type === "sub") return row.parent_agency_id ? { book: row.parent_agency_id } : null;
  return { book: row.id };
}

async function stallDaysOf(agencyId: string): Promise<number> {
  const row = (await pool.query("SELECT stall_days FROM crm_settings WHERE agency_id = $1", [agencyId])).rows[0];
  return row ? Number(row.stall_days) : DEFAULT_STALL_DAYS;
}

crmRouter.get("/api/crm/opportunities", ...readAccess, h(async (req, res) => {
  const operator = isPlatformWide(req.auth!.role);
  if (!operator && !(await crmAllowed(req.auth!.agencyId, req.auth!.role, req.auth!.sub)))
    throw httpError(403, "CRM_NOT_ENABLED");
  const settings = new Map((await pool.query("SELECT agency_id, stall_days FROM crm_settings")).rows
    .map((r: any) => [r.agency_id, Number(r.stall_days)]));
  const q = req.query as Record<string, unknown>, format = exportFormat(q);
  const capSql = format ? ` LIMIT ${exportRowCap() + 1}` : "";
  const rows = (await pool.query(operator
    ? `${ITEM_SQL} ORDER BY created_at, id${capSql}`
    : `${ITEM_SQL} WHERE agency_id = $1 ORDER BY created_at, id${capSql}`,
    operator ? [] : [req.auth!.agencyId])).rows;
  const items = rows.map(r => publicItem(r, settings.get(r.agency_id) ?? DEFAULT_STALL_DAYS));
  if (format) return exportRows(req, res, { name: "crm-opportunities", columns: CRM_EXPORT_COLUMNS, rows: items, format, filters: exportFilters(q) });
  res.json({ items });
}));

crmRouter.get("/api/crm/opportunities/:id", ...readAccess, h(async (req, res) => {
  const row = await visibleOpportunity(pool, req, uuidParam(req));
  if (!isPlatformWide(req.auth!.role) && !(await crmAllowed(row.agency_id, req.auth!.role, req.auth!.sub)))
    throw httpError(403, "CRM_NOT_ENABLED");
  res.json(publicItem(row, await stallDaysOf(row.agency_id)));
}));

crmRouter.post("/api/crm/opportunities", ...dmcAccess, h(async (req, res) => {
  const agencyId = req.auth!.agencyId!;
  if (!(await crmAllowed(agencyId, req.auth!.role, req.auth!.sub))) throw httpError(403, "CRM_NOT_ENABLED");
  const b = req.body || {};
  if (typeof b.name !== "string" || !b.name.trim() || b.name.length > 200
      || typeof b.accountAgencyId !== "string" || !UUID_RE.test(b.accountAgencyId)
      || (b.ownerId !== undefined && (typeof b.ownerId !== "string" || !UUID_RE.test(b.ownerId)))
      || (b.nextStep !== undefined && (typeof b.nextStep !== "string" || b.nextStep.length > 500))
      || (b.stage !== undefined && !isStage(b.stage))
      || (b.value !== undefined && b.value !== null && !isValue(b.value, b.currency))
      || (b.currency !== undefined && b.currency !== null && !isCurrency(b.currency)))
    throw httpError(400, "INVALID_OPPORTUNITY");
  // value requires currency, currency without value is allowed (for future use)
  if (b.value !== undefined && b.value !== null && (b.currency === undefined || b.currency === null))
    throw httpError(400, "INVALID_OPPORTUNITY");
  if (b.stage !== undefined && b.stage !== "lead") throw httpError(400, "INVALID_OPPORTUNITY", { reason: "STAGE_MUST_START_AT_LEAD" });

  const account = await accountBook(b.accountAgencyId);
  if (!account || account.book !== agencyId) throw httpError(404, "NOT_FOUND");

  // S1-183: the owner must be a user of the caller's DMC book, so the stall job never escalates to a
  // foreign user (or their manager); default to the caller when omitted so there is someone to escalate to.
  const ownerId = b.ownerId ?? req.auth!.sub;
  if (!(await pool.query("SELECT 1 FROM users WHERE id = $1 AND agency_id = $2", [ownerId, agencyId])).rows[0])
    throw httpError(404, "NOT_FOUND");

  const row = await withTransaction(async client => {
    const inserted = (await client.query(
      `INSERT INTO crm_opportunities(agency_id, account_agency_id, name, stage, owner_id, next_step, value, currency, created_by)
       VALUES ($1,$2,$3,'lead',$4,$5,$6,$7,$8) RETURNING *`,
      [agencyId, b.accountAgencyId, b.name.trim(), ownerId, b.nextStep?.trim() || null,
        b.value ?? null, b.currency ?? null, req.auth!.sub])).rows[0];
    await audit(client as PoolClient, req.auth!.sub, agencyId, "crm.opportunity_created", "crm_opportunity", inserted.id,
      { after: snapshot(inserted) });
    return inserted;
  });
  res.status(201).json(publicItem({ ...row, stage_days: 0 }, await stallDaysOf(agencyId)));
}));

crmRouter.patch("/api/crm/opportunities/:id", ...dmcAccess, h(async (req, res) => {
  const current = await visibleOpportunity(pool, req, uuidParam(req));
  const agencyId = current.agency_id;
  if (!(await crmAllowed(agencyId, req.auth!.role, req.auth!.sub))) throw httpError(403, "CRM_NOT_ENABLED");
  const b = req.body || {};
  if (b.stage !== undefined && !isStage(b.stage)) throw httpError(400, "INVALID_OPPORTUNITY");
  if (b.nextStep !== undefined && (typeof b.nextStep !== "string" || b.nextStep.length > 500))
    throw httpError(400, "INVALID_OPPORTUNITY");
  if (b.lostReason !== undefined && !isLostReason(b.lostReason)) throw httpError(400, "INVALID_OPPORTUNITY");
  if (b.lostNote !== undefined && (typeof b.lostNote !== "string" || b.lostNote.length > 2000))
    throw httpError(400, "INVALID_OPPORTUNITY");
  // Validate value against the resulting currency (which may come from body or current row)
  const resultingCurrency = b.currency !== undefined ? b.currency : current.currency;
  if (b.value !== undefined && b.value !== null && !isValue(b.value, resultingCurrency)) throw httpError(400, "INVALID_OPPORTUNITY");
  if (b.currency !== undefined && b.currency !== null && !isCurrency(b.currency))
    throw httpError(400, "INVALID_OPPORTUNITY");
  // value requires currency (both on create and patch)
  const resultingValue = b.value !== undefined ? b.value : current.value;
  if (resultingValue !== null && resultingValue !== undefined && (resultingCurrency === null || resultingCurrency === undefined))
    throw httpError(400, "INVALID_OPPORTUNITY");
  // A lost reason/note only means something with stage:"lost"; without it the row would not change.
  if ((b.lostReason !== undefined || b.lostNote !== undefined) && b.stage !== "lost")
    throw httpError(400, "INVALID_OPPORTUNITY");
  // An empty body, or one that only repeats the current stage, would just bump updated_at and write a no-op audit row.
  if (b.stage === undefined && b.nextStep === undefined && b.value === undefined && b.currency === undefined)
    throw httpError(400, "INVALID_OPPORTUNITY");
  if (b.stage !== undefined && b.stage === current.stage && b.nextStep === undefined
      && b.value === undefined && b.currency === undefined)
    throw httpError(400, "INVALID_OPPORTUNITY");

  const stageChanged = b.stage !== undefined && b.stage !== current.stage;
  if (stageChanged && b.stage === "lost") {
    // lost is reachable only from an open stage; a won deal and a lost deal are both terminal.
    if (!(OPEN_STAGES as readonly string[]).includes(current.stage)) throw httpError(400, "INVALID_TRANSITION");
    if (b.lostReason === undefined) throw httpError(400, "LOST_REASON_REQUIRED");
    if (b.lostReason === "other" && !(typeof b.lostNote === "string" && b.lostNote.trim()))
      throw httpError(400, "LOST_NOTE_REQUIRED");
  } else if (stageChanged && NEXT_STAGE[current.stage] !== b.stage) throw httpError(400, "INVALID_TRANSITION");

  const row = await withTransaction(async client => {
    const sets: string[] = [], values: unknown[] = [];
    const push = (col: string, value: unknown) => { values.push(value); sets.push(`${col} = $${values.length}`); };
    if (b.nextStep !== undefined) push("next_step", b.nextStep.trim() || null);
    if (b.value !== undefined) push("value", b.value);
    if (b.currency !== undefined) push("currency", b.currency);
    if (stageChanged) {
      push("stage", b.stage);
      sets.push("stage_since = now()");
      if (b.stage === "lost") { push("lost_reason", b.lostReason); push("lost_note", b.lostNote?.trim() || null); }
    }
    sets.push("updated_at = now()");
    values.push(current.id);
    // Guard a stage move against the stage this request validated: a concurrent update must not let a
    // stale request (e.g. "lost" from "agreement") overwrite a newer terminal stage.
    const guard = stageChanged ? ` AND stage = $${values.length + 1}` : "";
    const updated = (await client.query(
      `UPDATE crm_opportunities SET ${sets.join(", ")} WHERE id = $${values.length}${guard} RETURNING *`,
      stageChanged ? [...values, current.stage] : values)).rows[0];
    if (!updated) throw httpError(stageChanged ? 409 : 404, stageChanged ? "STAGE_CHANGED" : "NOT_FOUND");
    await audit(client as PoolClient, req.auth!.sub, agencyId, "crm.opportunity_updated", "crm_opportunity", updated.id,
      { before: snapshot(current), after: snapshot(updated) });
    return updated;
  });
  res.json(publicItem({ ...row, stage_days: (Date.now() - new Date(row.stage_since).getTime()) / DAY_MS },
    await stallDaysOf(agencyId)));
}));

crmRouter.put("/api/admin/crm/settings/:id", ...operatorAccess, h(async (req, res) => {
  const agencyId = uuidParam(req);
  const stallDays = req.body?.stallDays;
  if (!Number.isInteger(stallDays) || stallDays < 1 || stallDays > 365) throw httpError(400, "INVALID_STALL_DAYS");
  const out = await withTransaction(async client => {
    if (!(await client.query("SELECT 1 FROM agencies WHERE id = $1", [agencyId])).rows[0]) throw httpError(404, "NOT_FOUND");
    const row = (await client.query(
      `INSERT INTO crm_settings(agency_id, stall_days, updated_by) VALUES ($1,$2,$3)
         ON CONFLICT (agency_id) DO UPDATE SET stall_days = EXCLUDED.stall_days, updated_by = EXCLUDED.updated_by, updated_at = now()
       RETURNING stall_days`, [agencyId, stallDays, req.auth!.sub])).rows[0];
    await audit(client as PoolClient, req.auth!.sub, null, "crm.settings_updated", "agency", agencyId,
      { targetAgencyId: agencyId, after: { stallDays } });
    return row;
  });
  res.json({ agencyId, stallDays: Number(out.stall_days) });
}));

export interface StallEscalation { opportunityId: string; level: "owner" | "manager"; userId: string }

/** S1-183: escalates every stalled opportunity one step: to its owner first, then to the owner's manager. */
export async function escalateStalledOpportunities(db: Db, now: Date = new Date()): Promise<StallEscalation[]> {
  const rows = (await db.query(
    `SELECT o.id, o.owner_id, u.manager_id, COALESCE(s.stall_days, $3) AS stall_days,
            EXTRACT(EPOCH FROM ($1::timestamptz - o.stage_since)) / 86400 AS stage_days,
            e_owner.escalated_at AS owner_at,
            (e_manager.id IS NOT NULL) AS manager_done
       FROM crm_opportunities o
       LEFT JOIN crm_settings s ON s.agency_id = o.agency_id
       LEFT JOIN users u ON u.id = o.owner_id
       LEFT JOIN crm_stall_escalations e_owner ON e_owner.opportunity_id = o.id AND e_owner.level = 'owner'
       LEFT JOIN crm_stall_escalations e_manager ON e_manager.opportunity_id = o.id AND e_manager.level = 'manager'
      WHERE o.stage = ANY ($2::text[])
      ORDER BY o.id`, [now, [...OPEN_STAGES], DEFAULT_STALL_DAYS])).rows;

  const out: StallEscalation[] = [];
  for (const r of rows) {
    const stallDays = Number(r.stall_days);
    if (Number(r.stage_days) <= stallDays || !r.owner_id) continue;
    if (!r.owner_at) {
      const ins = await db.query(
        `INSERT INTO crm_stall_escalations(opportunity_id, level, user_id, escalated_at) VALUES ($1,'owner',$2,$3)
         ON CONFLICT (opportunity_id, level) DO NOTHING RETURNING id`, [r.id, r.owner_id, now]);
      if (ins.rows.length) out.push({ opportunityId: r.id, level: "owner", userId: r.owner_id });
      continue;
    }
    if (r.manager_done || !r.manager_id) continue;
    if (now.getTime() - new Date(r.owner_at).getTime() < stallDays * DAY_MS) continue;
    const ins = await db.query(
      `INSERT INTO crm_stall_escalations(opportunity_id, level, user_id, escalated_at) VALUES ($1,'manager',$2,$3)
       ON CONFLICT (opportunity_id, level) DO NOTHING RETURNING id`, [r.id, r.manager_id, now]);
    if (ins.rows.length) out.push({ opportunityId: r.id, level: "manager", userId: r.manager_id });
  }
  return out;
}

let timer: NodeJS.Timeout | null = null;
export function startCrmStallWorker(db: Db, intervalMs = 60 * 60_000) {
  if (timer || process.env.CRM_STALL_WORKER === "off") return;
  const tick = () => { escalateStalledOpportunities(db).catch(e => console.error("crm stall worker", e?.message || e)); };
  timer = setInterval(tick, intervalMs);
  timer.unref();
}
