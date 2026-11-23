// S1.20 / S1-177 — development request box (talep kutusu).
// An assistant that meets a capability the system lacks records the request (what, why, module) and
// stops there: no code, no action, no task for the developer agent. Only the operator (system
// administrator / back office) decides. Approval means "docs PR required" first (R1); rejection needs
// a reason and the requester is notified. A DMC sees only its own tenant's requests.
import type { Db } from "./store";

export type Holder = { sub: string; role: string; agencyId: string | null };
export type Module = string;

export interface NewRequest { what: string; why: string; module: Module }
export type Decision = "approve" | "reject";

const OPERATOR_ROLES = ["system_admin", "back_office"];
export const isOperator = (role: string | undefined) => role !== undefined && OPERATOR_ROLES.includes(role);
export const MODULE_RE = /^[a-z0-9][a-z0-9_-]{1,39}$/;

const REQUEST_FIELDS = ["what", "why", "module"];

/** Strict body check: exactly the three known keys, trimmed non-empty strings within bounds. */
export function validNewRequest(value: unknown): value is NewRequest {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const b = value as Record<string, unknown>;
  const keys = Object.keys(b);
  if (keys.length !== REQUEST_FIELDS.length || keys.some(k => !REQUEST_FIELDS.includes(k))) return false;
  const { what, why, module } = b as Record<string, unknown>;
  return typeof what === "string" && what.trim().length >= 1 && what.trim().length <= 200
    && typeof why === "string" && why.trim().length >= 1 && why.trim().length <= 1000
    && typeof module === "string" && MODULE_RE.test(module);
}

const view = (row: any) => ({
  id: row.id, module: row.module, what: row.what, why: row.why, state: row.state,
  docs_pr_required: row.docs_pr_required, decision_reason: row.decision_reason,
  requested_by: row.requested_by, tenant_id: row.tenant_id,
  created_at: row.created_at, decided_at: row.decided_at,
});

/** The DMC tenant a request belongs to: the sub-agency's parent, or the agency itself. */
async function tenantOf(db: Db, holder: Holder): Promise<string | null> {
  if (!holder.agencyId) return null;
  const row = (await db.query("SELECT COALESCE(parent_agency_id, id) AS tenant FROM agencies WHERE id=$1", [holder.agencyId])).rows[0];
  return row?.tenant ?? holder.agencyId;
}

/** Operator sees every tenant; everyone else only their own DMC (a sub-agency shares its parent's id). */
const scoped = async (db: Db, holder: Holder) =>
  isOperator(holder.role)
    ? { clause: "", params: [] as unknown[] }
    : { clause: " AND tenant_id=$1", params: [await tenantOf(db, holder)] as unknown[] };

export async function createDevRequest(db: Db, holder: Holder, input: NewRequest) {
  const r = await db.query(
    `INSERT INTO ai_dev_requests(tenant_id, requested_by, module, what, why)
     VALUES($1,$2,$3,$4,$5) RETURNING *`,
    [await tenantOf(db, holder), holder.sub, input.module, input.what.trim(), input.why.trim()]);
  const row = r.rows[0];
  await db.query("INSERT INTO ai_dev_request_events(request_id, kind, actor_id) VALUES($1,'created',$2)", [row.id, holder.sub]);
  return view(row);
}

export async function listDevRequests(db: Db, holder: Holder) {
  const s = await scoped(db, holder);
  const r = await db.query(
    `SELECT * FROM ai_dev_requests WHERE true${s.clause} ORDER BY created_at DESC, id LIMIT 200`, s.params);
  return r.rows.map(view);
}

export async function getDevRequest(db: Db, holder: Holder, id: string) {
  const s = await scoped(db, holder);
  const n = s.params.length + 1;
  const r = await db.query(`SELECT * FROM ai_dev_requests WHERE id=$${n}${s.clause}`, [...s.params, id]);
  return r.rows[0] ? view(r.rows[0]) : null;
}

export type DecisionResult =
  | { ok: true; request: ReturnType<typeof view> }
  | { ok: false; error: "NOT_FOUND" | "ALREADY_DECIDED" };

export async function decideDevRequest(db: Db, holder: Holder, id: string, decision: Decision,
                                      reason: string | null, when: Date = new Date()): Promise<DecisionResult> {
  // Only the operator decides; anyone else must not even learn that the row exists.
  if (!isOperator(holder.role)) return { ok: false, error: "NOT_FOUND" };
  const current = (await db.query("SELECT * FROM ai_dev_requests WHERE id=$1", [id])).rows[0];
  if (!current) return { ok: false, error: "NOT_FOUND" };
  if (current.state !== "pending") return { ok: false, error: "ALREADY_DECIDED" };
  const state = decision === "approve" ? "approved" : "rejected";
  const r = await db.query(
    `UPDATE ai_dev_requests SET state=$2, docs_pr_required=($2='approved'),
       decision_reason=$3, decided_by=$4, decided_at=$5
     WHERE id=$1 AND state='pending' RETURNING *`,
    [id, state, decision === "reject" ? reason : null, holder.sub, when]);
  if (!r.rows[0]) return { ok: false, error: "ALREADY_DECIDED" };
  await db.query("INSERT INTO ai_dev_request_events(request_id, kind, actor_id, body) VALUES($1,'decision',$2,$3)",
    [id, holder.sub, decision === "reject" ? reason : "approved: docs PR required (R1)"]);
  return { ok: true, request: view(r.rows[0]) };
}

/** Operator report: requests per module, per requester, and the total. */
export async function devRequestReport(db: Db, holder: Holder) {
  if (!isOperator(holder.role)) return null;
  const byModule = await db.query(
    "SELECT module, count(*)::int AS count FROM ai_dev_requests GROUP BY module ORDER BY count DESC, module");
  const byRequester = await db.query(
    `SELECT r.requested_by, COALESCE(u.email,'') AS email, count(*)::int AS count
     FROM ai_dev_requests r LEFT JOIN users u ON u.id=r.requested_by
     GROUP BY r.requested_by, u.email ORDER BY count DESC, r.requested_by`);
  const total = (await db.query("SELECT count(*)::int AS n FROM ai_dev_requests")).rows[0].n;
  return { total, by_module: byModule.rows, by_requester: byRequester.rows };
}
