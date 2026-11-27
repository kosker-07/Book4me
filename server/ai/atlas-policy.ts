// S2 A3a (V1): the operator ATLAS acts on its own for K1/K2 and for K3 inside the owner's limits.
// The approval row is still the unit of work: this module only decides it as "policy" and lets the one
// deterministic handler in approvals.ts apply it. Credit, money, ledger and loss never map to a class.
import type { Db } from "./store";
import { decideApproval } from "./approvals";
import { recordOwnerNotification } from "./owner-notify";

export const ATLAS_AGENT_ID = "owner-assistant";
export const ATLAS_POLICY_CLASSES = ["K1", "K2", "K3"] as const;
export type AtlasPolicyClass = (typeof ATLAS_POLICY_CLASSES)[number];

const ACTION_CLASSES: Record<string, AtlasPolicyClass> = {
  // K1: operational and stop-sale work with no price effect.
  setStopSale: "K1", removeStopSale: "K1", flagBooking: "K1",
  openCase: "K1", assignCase: "K1", escalateCase: "K1", sendFollowUp: "K1",
  // S4.15 query limits are a quota setting, not a price: K1 (S2 A3a T11).
  setQueryLimits: "K1",
  // K2: allotment and release.
  setAllotment: "K2", setRelease: "K2",
  // K3: price, margin, promotion and plan work inside the owner's limits.
  proposeMarginChange: "K3", proposeDiscount: "K3", setSpo: "K3",
  setPromotion: "K3", setEarlyBooking: "K3", setPricePlan: "K3",
  // Distribution plan work: closing or opening a DMC for sale (S2 A3a T10).
  closeDmcForSale: "K3", openDmcForSale: "K3",
};

// These never become automatic, whatever policy exists. The regex is the second line of defence for
// names that are not in the list yet (a new refund or ledger action cannot slip through by accident).
const NEVER_AUTOMATIC = new Set(["requestRefund", "changeBookingStatus", "draftReply"]);
const MONEY_LOSS = /credit|ledger|refund|payment|pay_|finance|compensat|penalt|invoice|proforma|money|loss|debt/i;

export function atlasActionClass(action: string): AtlasPolicyClass | null {
  if (NEVER_AUTOMATIC.has(action) || MONEY_LOSS.test(action)) return null;
  return ACTION_CLASSES[action] ?? null;
}

export interface AtlasUndoRow {
  id: string; approval_id: string; policy_id: string | null; action: string; tenant_id: string | null;
  payload: any; before_state: any; after_state: any; state: "available" | "undone" | "refused";
}
export interface AtlasUndoSpec {
  capture?: (db: Db, approval: { id: string; action: string; payload: any }) => Promise<unknown>;
  undo: (db: Db, row: AtlasUndoRow) => Promise<void>;
}
const undoHandlers = new Map<string, AtlasUndoSpec>();
export const registerAtlasUndo = (action: string, spec: AtlasUndoSpec): void => { undoHandlers.set(action, spec); };

interface ClientLike { query: Db["query"]; release?: () => void }
// A Pool can open a transaction; a bare query function cannot. Auto-approval, the handler and the undo row
// must land together, so a failed handler leaves the row pending instead of half-applied.
const inTransaction = async <T>(db: Db, work: (tx: Db) => Promise<T>): Promise<T> => {
  const connect = (db as Db & { connect?: () => Promise<ClientLike> }).connect;
  if (typeof connect !== "function") return work(db);
  const client = await connect.call(db);
  const tx: Db = { query: (sql, params) => client.query(sql, params) };
  try {
    await client.query("BEGIN");
    const result = await work(tx);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release?.();
  }
};

const payloadOf = (value: unknown): Record<string, any> =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {};

export interface AutoDecision { auto: boolean; reason: string; undoId?: string }

async function aiAvailable(db: Db, agentId: string): Promise<boolean> {
  const row = (await db.query(
    `SELECT a.enabled, a.daily_token_budget,
       COALESCE((SELECT SUM(r.input_tokens + r.output_tokens) FROM ai_runs r
         WHERE r.agent_id = a.id AND r.started_at >= date_trunc('day', now())), 0) AS used
     FROM ai_agents a WHERE a.id = $1`, [agentId])).rows[0];
  if (!row || row.enabled !== true) return false;
  return Number(row.used) < Number(row.daily_token_budget);
}

const percentOf = (payload: Record<string, any>): number | null => {
  for (const key of ["percent", "pct", "percentChange", "markupPercent"]) {
    const value = payload[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
  }
  return null;
};

/**
 * A K3 change that lowers the margin below the plan's floor, or sells below net, waits for the owner.
 * Negative changes always count: a "discount" that raises the magnitude in the other direction is a cut.
 */
async function lossRisk(db: Db, action: string, payload: Record<string, any>, pct: number): Promise<boolean> {
  if (pct < 0) return true;
  for (const key of ["minMarginPercent", "marginFloorPercent", "floorPercent"]) {
    const floor = payload[key];
    if (typeof floor === "number" && Number.isFinite(floor) && pct < floor) return true;
  }
  if (action !== "proposeDiscount") return false;
  try {
    const ratePlanId = typeof payload.ratePlanId === "string" ? payload.ratePlanId : null;
    if (!ratePlanId) return false;
    const stayDate = typeof payload.stayDate === "string" ? payload.stayDate : null;
    const net = (await db.query(
      `SELECT price FROM inventory_daily WHERE rate_plan_id=$1${stayDate ? " AND stay_date=$2" : ""}
       ORDER BY stay_date LIMIT 1`, stayDate ? [ratePlanId, stayDate] : [ratePlanId])).rows[0];
    const sale = (await db.query(
      "SELECT markup_type, markup_value FROM agency_hotel_sales WHERE rate_plan_id=$1 AND active LIMIT 1",
      [ratePlanId])).rows[0];
    if (!net || !sale) return false;
    const netPrice = Number(net.price), markup = Number(sale.markup_value);
    const sell = sale.markup_type === "percent" ? netPrice * (1 + markup / 100) : netPrice + markup;
    return sell * (1 - pct / 100) < netPrice;
  } catch {
    return false;
  }
}

async function autoCountToday(db: Db, actionClass: AtlasPolicyClass, now: Date): Promise<number> {
  const n = (await db.query(
    `SELECT count(*) AS n FROM approval_queue
     WHERE action_class = $1 AND decided_by_policy_id IS NOT NULL
       AND decided_at >= date_trunc('day', $2::timestamptz)`, [actionClass, now])).rows[0]?.n ?? 0;
  return Number(n);
}

async function contractActive(db: Db, payload: Record<string, any>, now: Date): Promise<boolean> {
  const date = now.toISOString().slice(0, 10);
  if (typeof payload.ratePlanId === "string") {
    const row = (await db.query(
      `SELECT 1 FROM contract_rate_plans crp JOIN hotel_contracts hc ON hc.id = crp.contract_id
       WHERE crp.rate_plan_id = $1 AND hc.status = 'active'
         AND (hc.valid_from IS NULL OR hc.valid_from <= $2::date)
         AND (hc.valid_to IS NULL OR hc.valid_to >= $2::date) LIMIT 1`, [payload.ratePlanId, date])).rows[0];
    if (row) return true;
  }
  if (typeof payload.contractId === "string") {
    const row = (await db.query(
      `SELECT 1 FROM hotel_contracts hc WHERE hc.id = $1 AND hc.status = 'active'
         AND (hc.valid_from IS NULL OR hc.valid_from <= $2::date)
         AND (hc.valid_to IS NULL OR hc.valid_to >= $2::date) LIMIT 1`, [payload.contractId, date])).rows[0];
    if (row) return true;
  }
  return false;
}

/**
 * Decide one pending approval by owner policy. Returns auto:false (and leaves the row untouched) whenever
 * ATLAS is off, the quota is spent, the class has no policy, or the action is outside its limits.
 */
export async function applyAtlasPolicy(db: Db, approvalId: string, opts: { now?: Date } = {}): Promise<AutoDecision> {
  const now = opts.now ?? new Date();
  try {
    const a = (await db.query(
      `SELECT id, run_id, agent_id, tenant_id, action, payload, risk, required_approvals, owner_only, state
       FROM approval_queue WHERE id = $1`, [approvalId])).rows[0];
    if (!a || a.state !== "pending") return { auto: false, reason: "NOT_PENDING" };
    if (a.agent_id !== ATLAS_AGENT_ID) return { auto: false, reason: "NOT_ATLAS" };
    if (a.tenant_id !== null) return { auto: false, reason: "TENANT_SCOPE" };
    if (a.owner_only === true) return { auto: false, reason: "OWNER_ONLY" };
    if (Number(a.required_approvals) !== 1) return { auto: false, reason: "MULTI_APPROVAL" };
    const actionClass = atlasActionClass(a.action);
    if (!actionClass) return { auto: false, reason: "CLASS_NOT_AUTOMATIC" };

    const policy = (await db.query(
      `SELECT id, enabled, max_pct_change, max_actions_per_day, contract_only
       FROM atlas_policy WHERE tenant_id IS NULL AND action_class = $1`, [actionClass])).rows[0];
    if (!policy || policy.enabled !== true) return { auto: false, reason: "POLICY_OFF" };
    if (!(await aiAvailable(db, a.agent_id))) return { auto: false, reason: "AI_UNAVAILABLE" };

    const payload = payloadOf(a.payload);
    if (actionClass === "K3") {
      const pct = percentOf(payload);
      if (pct !== null && (await lossRisk(db, a.action, payload, pct)))
        return { auto: false, reason: "LOSS_RISK" };
      // A negative change is a cut; compare its magnitude, not its sign, so it cannot slip under the limit.
      if (policy.max_pct_change === null || pct === null || Math.abs(pct) > Number(policy.max_pct_change))
        return { auto: false, reason: "OUT_OF_LIMITS" };
      if (policy.max_actions_per_day === null) return { auto: false, reason: "LIMIT_UNDEFINED" };
      if (policy.contract_only === true && !(await contractActive(db, payload, now)))
        return { auto: false, reason: "NO_ACTIVE_CONTRACT" };
    }

    const cap = policy.max_actions_per_day === null ? null : Number(policy.max_actions_per_day);
    // Count and decide under the policy row lock so two approvals at cap-1 cannot both apply.
    const outcome = await inTransaction(db, async tx => {
      await tx.query("SELECT id FROM atlas_policy WHERE id=$1 FOR UPDATE", [policy.id]);
      if (cap !== null && (await autoCountToday(tx, actionClass, now)) >= cap)
        return { reason: "DAILY_CAP" } as { undoId?: string; reason?: string };
      const undoSpec = undoHandlers.get(a.action);
      const before = undoSpec?.capture ? await undoSpec.capture(tx, a) : {};
      const decision = await decideApproval(tx, approvalId, "policy:" + policy.id, "approve", { policyId: policy.id, actionClass, now });
      if (!decision || decision.state !== "approved") return { reason: "NOT_APPLIED" } as { undoId?: string; reason?: string };
      const after = undoSpec?.capture ? await undoSpec.capture(tx, a) : {};
      const row = (await tx.query(
        `INSERT INTO atlas_undo(approval_id, policy_id, action, tenant_id, payload, before_state, after_state)
         VALUES($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (approval_id) DO NOTHING RETURNING id`,
        [approvalId, policy.id, a.action, a.tenant_id, JSON.stringify(payload), JSON.stringify(before ?? {}), JSON.stringify(after ?? {})])).rows[0];
      const id = row?.id ?? (await tx.query("SELECT id FROM atlas_undo WHERE approval_id=$1", [approvalId])).rows[0]?.id;
      const detail = { approvalId, policyId: policy.id, actionClass, action: a.action, source: "policy", undoId: id };
      await tx.query(
        "INSERT INTO atlas_policy_events(policy_id,event,actor_id,detail) VALUES($1,'auto_approved',NULL,$2)",
        [policy.id, JSON.stringify(detail)]);
      await tx.query(
        "INSERT INTO ai_audit(run_id,agent_id,tenant_id,action,detail) VALUES($1,$2,$3,$4,$5)",
        [a.run_id, a.agent_id, a.tenant_id, "atlas.auto_approved", JSON.stringify(detail)]);
      return { undoId: id as string | undefined } as { undoId?: string; reason?: string };
    });
    if (!outcome.undoId) return { auto: false, reason: outcome.reason ?? "NOT_APPLIED" };
    const undoId = outcome.undoId;

    try {
      await recordOwnerNotification(db, "atlas:auto:" + approvalId,
        { kind: "alert", risk: a.risk }, "ATLAS auto action: " + a.action);
    } catch (error) {
      console.error("ATLAS auto notification failed", error);
    }
    return { auto: true, reason: "POLICY", undoId };
  } catch (error) {
    console.error("ATLAS policy decision failed", error);
    return { auto: false, reason: "ERROR" };
  }
}

/**
 * Decide one pending approval because the owner typed the command in a 2FA-verified session (S2 A3a).
 * The command is its own approval, so the K1/K2/K3 limits, the daily cap and contract-only do not apply.
 * Money, credit, ledger and loss keep the owner's tap: for those this only leaves the record pending.
 */
export async function applyOwnerCommand(db: Db, approvalId: string, opts: { now?: Date } = {}): Promise<AutoDecision> {
  const now = opts.now ?? new Date();
  try {
    const a = (await db.query(
      `SELECT id, run_id, agent_id, tenant_id, action, payload, risk, required_approvals, owner_only, state, command_source
       FROM approval_queue WHERE id = $1`, [approvalId])).rows[0];
    if (!a || a.state !== "pending") return { auto: false, reason: "NOT_PENDING" };
    if (a.command_source !== "owner_command") return { auto: false, reason: "NOT_AN_OWNER_COMMAND" };
    if (a.agent_id !== ATLAS_AGENT_ID) return { auto: false, reason: "NOT_ATLAS" };
    if (a.tenant_id !== null) return { auto: false, reason: "TENANT_SCOPE" };
    if (a.owner_only === true) return { auto: false, reason: "OWNER_TAP_REQUIRED" };
    if (Number(a.required_approvals) !== 1) return { auto: false, reason: "MULTI_APPROVAL" };
    const actionClass = atlasActionClass(a.action);
    if (!actionClass) return { auto: false, reason: "OWNER_TAP_REQUIRED" };
    const payload = payloadOf(a.payload);
    // A price change that pushes the margin below zero stays a money decision even for the owner.
    if (actionClass === "K3") {
      const pct = percentOf(payload);
      if (pct !== null && (await lossRisk(db, a.action, payload, pct))) return { auto: false, reason: "OWNER_TAP_REQUIRED" };
    }

    const outcome = await inTransaction(db, async tx => {
      const undoSpec = undoHandlers.get(a.action);
      const before = undoSpec?.capture ? await undoSpec.capture(tx, a) : {};
      const decision = await decideApproval(tx, approvalId, "owner_command", "approve",
        { ownerCommand: true, actionClass, role: "system_admin", now });
      if (!decision || decision.state !== "approved") return { reason: "NOT_APPLIED" } as { undoId?: string; reason?: string };
      const after = undoSpec?.capture ? await undoSpec.capture(tx, a) : {};
      const row = (await tx.query(
        `INSERT INTO atlas_undo(approval_id, policy_id, action, tenant_id, payload, before_state, after_state, source)
         VALUES($1,NULL,$2,$3,$4,$5,$6,'owner_command')
         ON CONFLICT (approval_id) DO NOTHING RETURNING id`,
        [approvalId, a.action, a.tenant_id, JSON.stringify(payload), JSON.stringify(before ?? {}), JSON.stringify(after ?? {})])).rows[0];
      const id = row?.id ?? (await tx.query("SELECT id FROM atlas_undo WHERE approval_id=$1", [approvalId])).rows[0]?.id;
      const detail = { approvalId, actionClass, action: a.action, source: "owner_command", undoId: id };
      await tx.query(
        "INSERT INTO ai_audit(run_id,agent_id,tenant_id,action,detail) VALUES($1,$2,$3,$4,$5)",
        [a.run_id, a.agent_id, a.tenant_id, "atlas.owner_command", JSON.stringify(detail)]);
      return { undoId: id as string | undefined } as { undoId?: string; reason?: string };
    });
    if (!outcome.undoId) return { auto: false, reason: outcome.reason ?? "NOT_APPLIED" };
    try {
      await recordOwnerNotification(db, "atlas:owner:" + approvalId,
        { kind: "alert", risk: a.risk }, "Applied your command: " + a.action);
    } catch (error) {
      console.error("ATLAS owner command notification failed", error);
    }
    return { auto: true, reason: "OWNER_COMMAND", undoId: outcome.undoId };
  } catch (error) {
    console.error("ATLAS owner command failed", error);
    return { auto: false, reason: "ERROR" };
  }
}

/** The owner may command only from a session that passed 2FA: the target user must have TOTP enabled. */
export async function ownerCommandAttested(db: Db, userId: string | null | undefined): Promise<boolean> {
  if (!userId) return false;
  const u = (await db.query("SELECT totp_enabled FROM users WHERE id = $1 AND active = true", [userId])).rows[0];
  return u?.totp_enabled === true;
}

export interface AtlasPolicyPatch {
  enabled?: boolean; max_pct_change?: number | null; max_actions_per_day?: number | null; contract_only?: boolean;
}

export async function setAtlasPolicy(
  db: Db, actionClass: AtlasPolicyClass, patch: AtlasPolicyPatch, actorId: string | null = null,
): Promise<any> {
  if (!(ATLAS_POLICY_CLASSES as readonly string[]).includes(actionClass)) throw new Error("POLICY_CLASS_NOT_AUTOMATIC");
  for (const key of Object.keys(patch)) {
    if (!["enabled", "max_pct_change", "max_actions_per_day", "contract_only"].includes(key)) throw new Error("INVALID_INPUT");
  }
  if (patch.enabled !== undefined && typeof patch.enabled !== "boolean") throw new Error("INVALID_INPUT");
  if (patch.contract_only !== undefined && typeof patch.contract_only !== "boolean") throw new Error("INVALID_INPUT");
  if (patch.max_pct_change !== undefined && patch.max_pct_change !== null
      && (typeof patch.max_pct_change !== "number" || !Number.isFinite(patch.max_pct_change)
        || patch.max_pct_change <= 0 || patch.max_pct_change > 100)) throw new Error("INVALID_INPUT");
  if (patch.max_actions_per_day !== undefined && patch.max_actions_per_day !== null
      && (!Number.isInteger(patch.max_actions_per_day) || patch.max_actions_per_day < 1)) throw new Error("INVALID_INPUT");

  const before = (await db.query(
    "SELECT * FROM atlas_policy WHERE tenant_id IS NULL AND action_class=$1", [actionClass])).rows[0];
  const next = {
    enabled: patch.enabled ?? before?.enabled ?? (actionClass === "K3" ? false : true),
    max_pct_change: "max_pct_change" in patch ? patch.max_pct_change : before?.max_pct_change ?? null,
    max_actions_per_day: "max_actions_per_day" in patch ? patch.max_actions_per_day : before?.max_actions_per_day ?? null,
    contract_only: patch.contract_only ?? before?.contract_only ?? actionClass === "K3",
  };
  const after = (await db.query(
    `INSERT INTO atlas_policy(tenant_id,action_class,enabled,max_pct_change,max_actions_per_day,contract_only,set_by,set_at)
     VALUES(NULL,$1,$2,$3,$4,$5,$6,now())
     ON CONFLICT (action_class) WHERE tenant_id IS NULL
     DO UPDATE SET enabled=EXCLUDED.enabled, max_pct_change=EXCLUDED.max_pct_change,
       max_actions_per_day=EXCLUDED.max_actions_per_day, contract_only=EXCLUDED.contract_only,
       set_by=EXCLUDED.set_by, set_at=now()
     RETURNING *`,
    [actionClass, next.enabled, next.max_pct_change, next.max_actions_per_day, next.contract_only, actorId])).rows[0];
  await db.query(
    "INSERT INTO atlas_policy_events(policy_id,event,actor_id,detail) VALUES($1,$2,$3,$4)",
    [after.id, before ? "changed" : "set", actorId,
      JSON.stringify({ before: before ?? null, after: { enabled: next.enabled, max_pct_change: next.max_pct_change,
        max_actions_per_day: next.max_actions_per_day, contract_only: next.contract_only } })]);
  return after;
}

export async function emergencyStopAtlas(db: Db, actorId: string | null = null): Promise<{ disabled: number }> {
  const rows = (await db.query(
    "UPDATE atlas_policy SET enabled=false, set_by=$1, set_at=now() WHERE enabled RETURNING id", [actorId])).rows;
  await db.query(
    "INSERT INTO atlas_policy_events(policy_id,event,actor_id,detail) VALUES(NULL,'emergency_stop',$1,$2)",
    [actorId, JSON.stringify({ disabled: rows.length, policyIds: rows.map(r => r.id) })]);
  await db.query(
    "INSERT INTO ai_audit(run_id,agent_id,tenant_id,action,detail) VALUES(NULL,$1,NULL,'atlas.emergency_stop',$2)",
    [ATLAS_AGENT_ID, JSON.stringify({ disabled: rows.length, actorId })]);
  return { disabled: rows.length };
}

async function dependentBookings(db: Db, row: AtlasUndoRow): Promise<string[]> {
  const payload = payloadOf(row.payload);
  const ratePlanId = typeof payload.ratePlanId === "string" ? payload.ratePlanId : null;
  const hotelId = typeof payload.hotelId === "string" ? payload.hotelId : null;
  if (!ratePlanId && !hotelId) return [];
  const createdAt = (await db.query("SELECT created_at FROM approval_queue WHERE id=$1", [row.approval_id])).rows[0]?.created_at;
  if (!createdAt) return [];
  const rows = (await db.query(
    `SELECT b.id FROM bookings b WHERE b.created_at > $1
       AND (($2::uuid IS NOT NULL AND b.rate_plan_id = $2) OR ($3::uuid IS NOT NULL AND b.hotel_id = $3))`,
    [createdAt, ratePlanId, hotelId])).rows;
  return rows.map(r => r.id);
}

export interface UndoResult {
  state: "undone" | "refused" | "not_found" | "available" | "undone_before";
  bookingIds?: string[]; reason?: string;
}

export async function undoAtlasAction(db: Db, undoId: string, actorId: string | null = null): Promise<UndoResult> {
  const row = (await db.query("SELECT * FROM atlas_undo WHERE id=$1", [undoId])).rows[0] as AtlasUndoRow | undefined;
  if (!row) return { state: "not_found" };
  if (row.state !== "available") return { state: row.state };

  const dependencies = await dependentBookings(db, row);
  if (dependencies.length) {
    await db.query("UPDATE atlas_undo SET state='refused', undo_result='DEPENDENT_BOOKINGS' WHERE id=$1 AND state='available'", [undoId]);
    await db.query("INSERT INTO atlas_policy_events(policy_id,event,actor_id,detail) VALUES($1,'undo',$2,$3)",
      [row.policy_id, actorId, JSON.stringify({ undoId, approvalId: row.approval_id, refused: true, bookingIds: dependencies })]);
    return { state: "refused", bookingIds: dependencies, reason: "DEPENDENT_BOOKINGS" };
  }
  const spec = undoHandlers.get(row.action);
  if (!spec) {
    await db.query("UPDATE atlas_undo SET state='refused', undo_result='NO_UNDO_HANDLER' WHERE id=$1 AND state='available'", [undoId]);
    return { state: "refused", reason: "NO_UNDO_HANDLER" };
  }

  await inTransaction(db, async tx => {
    await spec.undo(tx, row);
    await tx.query("UPDATE atlas_undo SET state='undone', undone_at=now(), undone_by=$2 WHERE id=$1 AND state='available'", [undoId, actorId]);
    await tx.query("INSERT INTO atlas_policy_events(policy_id,event,actor_id,detail) VALUES($1,'undo',$2,$3)",
      [row.policy_id, actorId, JSON.stringify({ undoId, approvalId: row.approval_id })]);
    await tx.query("INSERT INTO ai_audit(run_id,agent_id,tenant_id,action,detail) VALUES(NULL,$1,$2,'atlas.undo',$3)",
      [ATLAS_AGENT_ID, row.tenant_id, JSON.stringify({ undoId, approvalId: row.approval_id, action: row.action })]);
  });
  return { state: "undone" };
}
