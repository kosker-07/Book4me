// Approval queue. An agent can only queue a medium/high-risk action; a human decides. The action runs exactly
// once, after the last required approval, through a registered handler. One rejection closes the item.
import type { Db } from "./store";

export interface Approval { id: string; agent_id: string; tenant_id: string | null; action: string; payload: any; risk: "medium" | "high"; required_approvals: number; owner_only?: boolean; state: string }
export type ApprovalHandler = (db: Db, approval: Approval, approverId: string) => Promise<string | void>;
const handlers = new Map<string, ApprovalHandler>();
export const registerApprovalHandler = (action: string, handler: ApprovalHandler) => { handlers.set(action, handler); };

export interface Decision { state: "pending" | "approved" | "rejected" | "expired"; approvals: number; required: number;
  claimed?: boolean }
// policyId means an ATLAS policy decided the item, not a human: no vote row is written and the policy is recorded.
// ownerCommand means the owner's own 2FA-verified command decided it: no vote row, decided_actor='owner_command'.
export interface DecideOptions { role?: string; decidedBy?: string; now?: Date; policyId?: string; actionClass?: string; ownerCommand?: boolean }

/** Owner-only actions (money out, loss-making) are decided by the system administrator alone. */
export const OWNER_ROLES = ["system_admin"] as const;
export function approverAllowed(approval: { owner_only?: boolean | null }, role: string | undefined): boolean {
  if (!approval.owner_only) return true;
  return role !== undefined && (OWNER_ROLES as readonly string[]).includes(role);
}

export async function decideApproval(db: Db, id: string, userId: string, decision: "approve" | "reject", when: Date | DecideOptions = new Date()): Promise<Decision | null> {
  const opts: DecideOptions = when instanceof Date ? { now: when } : when;
  const now = opts.now ?? new Date();
  const voter = opts.decidedBy ?? userId;
  const a = (await db.query("SELECT id, agent_id, tenant_id, action, payload, risk, required_approvals, owner_only, state, expires_at FROM approval_queue WHERE id = $1", [id])).rows[0] as (Approval & { expires_at: Date }) | undefined;
  if (!a) return null;
  if (decision === "approve" && !approverAllowed(a, opts.role)) throw new Error("NOT_OWNER");
  const required = a.required_approvals;
  // A policy path never collects votes, so it may only decide a single-approval item.
  if (opts.policyId && required !== 1) throw new Error("POLICY_REQUIRES_SINGLE_APPROVAL");
  const count = async () => Number((await db.query("SELECT count(*) AS n FROM approval_votes WHERE approval_id = $1 AND decision = 'approve'", [id])).rows[0].n);
  // A policy path never votes, so a row finished by a human (or another actor) is not its own claim:
  // the caller must not record an ATLAS action or an undo entry for work it did not apply.
  if (a.state !== "pending") {
    if (opts.policyId) {
      const own = (await db.query("SELECT 1 FROM approval_queue WHERE id = $1 AND decided_by_policy_id = $2", [id, opts.policyId])).rows[0];
      if (!own) return { state: a.state as Decision["state"], approvals: await count(), required, claimed: false };
    }
    return { state: a.state as Decision["state"], approvals: await count(), required };
  }
  if (new Date(a.expires_at) <= now) {
    await db.query("UPDATE approval_queue SET state = 'expired', decided_at = $2 WHERE id = $1 AND state = 'pending'", [id, now]);
    return { state: "expired", approvals: await count(), required };
  }
  const handler = handlers.get(a.action);
  if (decision === "approve" && !handler) throw new Error("NO_HANDLER_FOR_ACTION");
  if (decision === "reject" && opts.policyId) throw new Error("POLICY_CANNOT_REJECT");
  if (!opts.policyId) {
    if (!opts.ownerCommand) {
      await db.query("INSERT INTO approval_votes(approval_id, user_id, decision) VALUES ($1,$2,$3) ON CONFLICT (approval_id, user_id) DO NOTHING", [id, voter, decision]);
    }
  }
  if (decision === "reject") {
    await db.query("UPDATE approval_queue SET state = 'rejected', decided_at = $2 WHERE id = $1 AND state = 'pending'", [id, now]);
    return { state: "rejected", approvals: await count(), required };
  }
  const approvals = opts.policyId || opts.ownerCommand ? 0 : await count();
  if (!opts.policyId && !opts.ownerCommand && approvals < required) return { state: "pending", approvals, required };
  // The claim is one statement: it only succeeds while the item is pending AND nobody has voted to reject, so a
  // rejection that lands concurrently always wins over the last approval.
  const claimed = (await db.query(
    `UPDATE approval_queue SET state = 'approved', decided_at = $2,
        decided_actor = CASE WHEN $5::boolean THEN 'owner_command'
                             WHEN $3::text IS NULL THEN decided_actor ELSE 'atlas' END,
        decided_by_policy_id = COALESCE($3::uuid, decided_by_policy_id),
        action_class = COALESCE($4, action_class)
      WHERE id = $1 AND state = 'pending'
        AND NOT EXISTS (SELECT 1 FROM approval_votes WHERE approval_id = $1 AND decision = 'reject') RETURNING id`,
    [id, now, opts.policyId ?? null, opts.actionClass ?? null, opts.ownerCommand === true])).rows[0];
  if (!claimed) {
    const cur = (await db.query("SELECT state, EXISTS (SELECT 1 FROM approval_votes WHERE approval_id = $1 AND decision = 'reject') AS rejected FROM approval_queue WHERE id = $1", [id])).rows[0];
    if (cur?.state === "pending" && cur.rejected) {
      await db.query("UPDATE approval_queue SET state = 'rejected', decided_at = $2 WHERE id = $1 AND state = 'pending'", [id, now]);
      return { state: "rejected", approvals, required };
    }
    return { state: (cur?.state ?? "approved") as Decision["state"], approvals, required, claimed: false };
  }
  let result: string | void;
  try { result = await handler!(db, a, userId); }
  catch (e) {
    // The action did not happen: reopen the item so the next approval retries it, and keep the reason.
    // A policy decision is cleared too, otherwise the row would still claim an ATLAS action that never ran.
    // Inside a caller's transaction the failure may have aborted it; the original error still wins.
    try {
      await db.query(`UPDATE approval_queue SET state = 'pending', decided_at = NULL,
          decided_actor = NULL, decided_by_policy_id = NULL, action_class = NULL, result = $2
        WHERE id = $1 AND state = 'approved'`,
        [id, ("FAILED: " + String((e as Error)?.message ?? e)).slice(0, 500)]);
    } catch { /* the transaction is unusable; the caller rolls back and the row stays pending */ }
    throw e;
  }
  await db.query("UPDATE approval_queue SET result = $2 WHERE id = $1", [id, typeof result === "string" ? result.slice(0, 500) : null]);
  // Only a policy claim reports the flag, so human callers keep their existing result shape.
  return { state: "approved", approvals, required, ...(opts.policyId ? { claimed: true } : {}) };
}
