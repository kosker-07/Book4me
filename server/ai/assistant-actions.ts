// S1-174 / AI3: an assistant may propose a record change, never make it. The proposal waits in the
// approval queue (server/ai/approvals.ts) and runs once, after the user approves it. A loss-making
// proposal (owner_only) is decided by the operator alone; the DMC admin who proposed gets NOT_OWNER.
import type { Db } from "./store";
import { decideApproval, registerApprovalHandler, type Approval, type Decision } from "./approvals";
import { scopeAllowsRisk, type AssistantScope } from "./assistant-scope";
import { transition } from "../booking-transition";
import type { PoolClient } from "pg";

export type AssistantActionKind = "booking_status" | "booking_price";
const KINDS: readonly AssistantActionKind[] = ["booking_status", "booking_price"];
const ACTIONS = KINDS.map(kind => `assistant:${kind}`);

export interface ProposeInput {
  actorId: string; tenantId: string | null; scope: AssistantScope;
  kind: AssistantActionKind; bookingId: string; value: string | number;
  lossMaking?: boolean; reason?: string;
}
export interface DecideInput { approvalId: string; userId: string; tenantId: string | null; role?: string; decision: "approve" | "reject" }

const auditAssistant = async (db: Db, approval: Approval, kind: AssistantActionKind, approverId: string, extra: Record<string, unknown>) => {
  await db.query(
    `INSERT INTO audit_logs(actor_id, agency_id, action, entity_type, entity_id, after, target_agency_id)
     VALUES ($1,$2,$3,'booking',$4,$5::jsonb,$2)`,
    [approverId, approval.tenant_id, `assistant:${kind}`, approval.payload.bookingId,
      JSON.stringify({ via: "assistant", on_behalf_of: approval.payload.actorId, ...extra })]);
};

const applyStatus = async (db: Db, approval: Approval, approverId: string) => {
  const tenantId = approval.tenant_id;
  if (!tenantId) throw new Error("NOT_FOUND");
  const from = await transition(db as unknown as PoolClient, {
    bookingId: approval.payload.bookingId, to: String(approval.payload.value),
    from: ["pending", "approved", "confirmed"], scopeSql: "b.agency_id = $4", scopeParams: [tenantId],
    actorId: approverId, note: `assistant approval ${approval.id}`,
  });
  if (!from) throw new Error("NOT_FOUND");
  await auditAssistant(db, approval, "booking_status", approverId, { from, status: approval.payload.value });
  return `status ${from} -> ${approval.payload.value}`;
};

const PRICE = /^\d{1,12}(\.\d{1,2})?$/;

/** Normalises an assistant price to the exact decimal the ledger uses; null = not a valid amount. */
export const priceValue = (value: unknown): string | null => {
  if (typeof value === "number") return Number.isFinite(value) && value >= 0 && PRICE.test(value.toFixed(2)) ? value.toFixed(2) : null;
  return typeof value === "string" && PRICE.test(value) ? value : null;
};

const applyPrice = async (db: Db, approval: Approval, approverId: string) => {
  const tenantId = approval.tenant_id;
  const total = priceValue(approval.payload.value);
  if (!tenantId || total === null) throw new Error("INVALID_PRICE");
  // The database writes the price and its compensating ledger entry in one statement: a concurrent price
  // change aborts with PRICE_CHANGED and a ledger failure rolls the write back (migration 129).
  const row = (await db.query("SELECT assistant_apply_price_change($1,$2,$3::numeric) AS before_total",
    [approval.payload.bookingId, tenantId, total])).rows[0];
  const before = Number(row.before_total);
  await auditAssistant(db, approval, "booking_price", approverId, { from: before, total: Number(total) });
  return `total ${before} -> ${Number(total)}`;
};

const apply = (db: Db, approval: Approval, approverId: string) =>
  approval.payload.kind === "booking_status" ? applyStatus(db, approval, approverId) : applyPrice(db, approval, approverId);

let registered = false;
export function registerAssistantActionHandlers() {
  if (registered) return;
  registered = true;
  for (const action of [...ACTIONS, "proposeBookingChange"]) registerApprovalHandler(action, apply);
}

/** Queue a record change. Nothing is written to bookings until a human approves the item. */
export async function proposeAssistantAction(db: Db, input: ProposeInput): Promise<{ approvalId: string }> {
  if (!scopeAllowsRisk(input.scope, "high")) throw new Error("SCOPE_FORBIDDEN");
  if (!KINDS.includes(input.kind)) throw new Error("INVALID_KIND");
  if (input.kind === "booking_price" && priceValue(input.value) === null) throw new Error("INVALID_PRICE");
  if (!input.actorId) throw new Error("ACTOR_REQUIRED");
  if (!input.tenantId) throw new Error("TENANT_REQUIRED");
  const booking = (await db.query("SELECT id FROM bookings WHERE id = $1 AND agency_id = $2", [input.bookingId, input.tenantId])).rows[0];
  if (!booking) throw new Error("NOT_FOUND");
  const summary = `assistant proposes ${input.kind} ${String(input.value)} on booking ${input.bookingId}${input.reason ? `: ${input.reason}` : ""}`;
  const row = (await db.query(
    `INSERT INTO approval_queue(agent_id, tenant_id, action, payload, summary, risk, owner_only)
     VALUES ('user-assistant',$1,$2,$3::jsonb,$4,'high',$5) RETURNING id`,
    [input.tenantId, `assistant:${input.kind}`,
      JSON.stringify({ actorId: input.actorId, kind: input.kind, bookingId: input.bookingId, value: input.value, reason: input.reason ?? null }),
      summary.slice(0, 500), Boolean(input.lossMaking)])).rows[0];
  return { approvalId: row.id };
}

/** Decide a proposal. null = not this tenant, or not the user who proposed it: the route answers 404. */
export async function decideAssistantAction(db: Db, input: DecideInput): Promise<{ state: Decision["state"] } | null> {
  const a = (await db.query(
    `SELECT id, agent_id, tenant_id, action, payload, risk, required_approvals, owner_only, state
       FROM approval_queue WHERE id = $1 AND action = ANY($2)`, [input.approvalId, ACTIONS])).rows[0] as Approval | undefined;
  if (!a) return null;
  if (a.tenant_id !== input.tenantId) return null;
  if (input.userId !== a.payload?.actorId && input.role !== "system_admin") return null;
  const res = await decideApproval(db, a.id, input.userId, input.decision, { role: input.role, decidedBy: input.userId });
  return res ? { state: res.state } : null;
}
