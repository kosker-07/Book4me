// One inbox for the AI center, scoped to the caller: the operator sees platform items, a DMC sees its own.
// Critical alerts for a DMC are the credit alerts raised for that agency; platform alerts stay with the operator.
import type { Db } from "./store";

export interface Caller { role: string; tenantId: string | null; userId: string }
export interface Inbox { pendingApprovals: any[]; criticalAlerts: any[]; count: number }

const platformRole = (role: string) => role === "system_admin" || role === "back_office";

export async function getInbox(db: Db, caller: Caller): Promise<Inbox> {
  const operator = platformRole(caller.role);
  const tenantId = operator ? null : caller.tenantId;
  if (!operator && !tenantId) throw new Error("AGENCY_CONTEXT_REQUIRED");

  const approvals = (await db.query(
    `SELECT id, agent_id, tenant_id, action, summary, risk, amount_eur, owner_only, created_at
       FROM approval_queue
      WHERE state = 'pending'
        AND (($1::uuid IS NULL AND tenant_id IS NULL) OR tenant_id = $1::uuid)
      ORDER BY created_at DESC LIMIT 100`,
    [tenantId],
  )).rows;
  const alerts = (await db.query(
    `SELECT id, event_key, kind, function_name, risk, amount_eur, summary, created_at
       FROM owner_notifications
      WHERE kind = 'alert'
        AND ($1::uuid IS NULL OR event_key LIKE 'credit:' || $1::text || ':%')
      ORDER BY created_at DESC LIMIT 100`,
    [tenantId],
  )).rows;

  // Belt and braces: a leaked row cannot cross the caller's boundary even if the SQL predicate drifts.
  const pendingApprovals = approvals.filter(a =>
    tenantId === null ? a.tenant_id === null || a.tenant_id === undefined : a.tenant_id === tenantId);
  const criticalAlerts = alerts.filter(a =>
    tenantId === null ? true : String(a.event_key ?? "").startsWith(`credit:${tenantId}:`));
  return { pendingApprovals, criticalAlerts, count: pendingApprovals.length + criticalAlerts.length };
}
