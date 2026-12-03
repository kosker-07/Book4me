// #1291 ASSIST-TENANT-1: the personal assistant for a DMC admin (master_agency) and a sub_agency.
// It answers inside the caller's own book, only while the DMC AI module is on, and stops at the
// per-tenant daily token quota. V1 is read-only: every tool is low risk (S1.20, S2 A3a).
import type { Agent, RunResult, RunStore } from "../runtime";
import { runAgent } from "../runtime";
import type { Db } from "../store";
import { pgRunStore as pgRunStoreBase } from "../store";
import type { ModelClient } from "../model";
import { createModelClient } from "../model";
import { routedAgentModel, assertModelOverrideAllowed } from "../router";
import { raiseNoProviderAlert } from "../alerts";
import { fromRow, PERMISSION_SQL } from "../../permissions";
import { tenantTools, TENANT_TOOL_RISKS } from "../tools/tenant-assistant";
import { dataClassForTools } from "./tools-map";

export type TenantGate = "on" | "off" | "locked";

/** Config (enabled, model, budget) is read from the platform agent row; the tools are tenant-scoped. */
const AGENT_ID = "owner-assistant";

const SYSTEM = [
  "You are ATLAS, the personal assistant of one BED4BOOK DMC and its sub-agencies.",
  "You may only read the book of the agency that owns you: its bookings, its hotels and products,",
  "its ledger, its sub-agencies and its CRM records. Never read or reveal another tenant's data,",
  "and never reveal BED4BOOK supplier cost, net price or margin.",
  "Your tools are read-only. When the user asks for a change, reply with the screen link instead of acting.",
  "If a request needs a feature you do not have, use requestDevelopment.",
  "If uncertain, say so and escalate to a human. Never fabricate data.",
].join("\n");

interface AgencyRow { type: string; parent_agency_id: string | null; package_id: string | null }

const agencyRow = async (db: Db, agencyId: string): Promise<AgencyRow | undefined> =>
  (await db.query("SELECT type, parent_agency_id, package_id FROM agencies WHERE id=$1", [agencyId])).rows[0];

/** The AI module belongs to the DMC; a sub-agency uses its parent's module but keeps its own book. */
export async function tenantModuleOwner(db: Db, tenantId: string): Promise<string | null> {
  const agency = await agencyRow(db, tenantId);
  if (!agency) return null;
  if (agency.type === "master") return tenantId;
  if (agency.type === "sub" && agency.parent_agency_id) return String(agency.parent_agency_id);
  return null;
}

export async function tenantAssistantGate(db: Db, tenantId: string, role?: string, userId?: string | null): Promise<TenantGate> {
  const agency = await agencyRow(db, tenantId);
  if (!agency) return "locked";
  const effective = role ?? (agency.type === "master" ? "master_agency" : agency.type === "sub" ? "sub_agency" : null);
  if (effective !== "master_agency" && effective !== "sub_agency") return "locked";
  const owner = await tenantModuleOwner(db, tenantId);
  if (!owner) return "locked";
  const agent = (await db.query("SELECT enabled FROM ai_agents WHERE id=$1", [AGENT_ID])).rows[0];
  if (!agent || agent.enabled !== true) return "off";
  // The module belongs to the DMC: contract, package and operator toggle come from the owner; the role
  // template and the caller's own override come from this request. The shared resolver keeps the AND
  // semantics, so a toggle cannot open a module the package lacks and a denial always wins (F1, S1.6).
  const permission = (await db.query(PERMISSION_SQL, [owner, effective, userId ?? null, ["agent"]])).rows[0];
  return permission && fromRow(permission) ? "on" : "off";
}

/** Today's tokens for the tenant and its direct sub-agencies (the DMC quota is shared). */
export async function tenantTokensUsedToday(db: Db, tenantId: string): Promise<number> {
  const row = (await db.query(
    `SELECT COALESCE(SUM(input_tokens + output_tokens), 0) AS n FROM ai_runs
     WHERE (tenant_id=$1 OR tenant_id IN (SELECT id FROM agencies WHERE parent_agency_id=$1))
       AND started_at >= date_trunc('day', now())`, [tenantId])).rows[0];
  return Number(row?.n ?? 0);
}

async function tenantQuota(db: Db, agencyId: string): Promise<number | null> {
  const row = (await db.query("SELECT ai_daily_token_quota FROM agencies WHERE id=$1", [agencyId])).rows[0];
  const value = row?.ai_daily_token_quota;
  return value === null || value === undefined ? null : Number(value);
}

interface ClientLike { query: Db["query"]; release?: () => void }
const connectable = (db: Db): (() => Promise<ClientLike>) | null =>
  typeof (db as Db & { connect?: unknown }).connect === "function"
    ? () => (db as unknown as { connect: () => Promise<ClientLike> }).connect()
    : null;

export interface QuotaClaim { reservationId: string | null; budget: number; quota: number | null }

/**
 * Claims this run's share of the DMC daily allowance before any model call. The no-op UPDATE takes the
 * quota owner's row lock, so two claims never read the same remaining allowance; the usage reads run as
 * separate statements after the lock is granted, so they see a claim committed while this one waited
 * (the same shape as claimPolicy). `FOR UPDATE` is forbidden repo-wide, so the lock is a no-op write.
 * Finished runs are counted by their real tokens; a running run is counted by its open reservation, so
 * the allowance is never counted twice and never handed out twice.
 */
export async function reserveTenantQuota(db: Db, tenantId: string, requested: number): Promise<QuotaClaim> {
  const owner = (await tenantModuleOwner(db, tenantId)) ?? tenantId;
  const quota = await tenantQuota(db, owner);
  if (quota === null) return { reservationId: null, budget: requested, quota };
  const claim = async (q: Db["query"]): Promise<QuotaClaim> => {
    const locked = await q("UPDATE agencies SET ai_daily_token_quota = ai_daily_token_quota WHERE id = $1 RETURNING id", [owner]);
    if (locked.rows.length === 0) return { reservationId: null, budget: 0, quota };
    const used = (await q(
      `SELECT COALESCE(SUM(r.input_tokens + r.output_tokens), 0) AS n FROM ai_runs r
       WHERE (r.tenant_id=$1 OR r.tenant_id IN (SELECT id FROM agencies WHERE parent_agency_id=$1))
         AND r.started_at >= date_trunc('day', now()) AND r.status <> 'running'`, [owner])).rows[0];
    const reserved = (await q(
      `SELECT COALESCE(SUM(budget), 0) AS n FROM ai_quota_reservations
       WHERE quota_owner_id=$1 AND state='reserved' AND created_at >= date_trunc('day', now())`, [owner])).rows[0];
    const remaining = Math.max(0, quota - Number(used?.n ?? 0) - Number(reserved?.n ?? 0));
    const budget = Math.max(0, Math.min(requested, remaining));
    if (budget <= 0) return { reservationId: null, budget: 0, quota };
    const id = (await q(
      "INSERT INTO ai_quota_reservations(quota_owner_id, tenant_id, budget) VALUES ($1,$2,$3) RETURNING id",
      [owner, tenantId, budget])).rows[0].id;
    return { reservationId: id, budget, quota };
  };
  const connect = connectable(db);
  if (!connect) return claim(db.query);
  const client = await connect();
  const clientQuery: Db["query"] = (sql, params) => client.query(sql, params);
  try {
    await client.query("BEGIN");
    const result = await claim(clientQuery);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release?.(); }
}

/** Gives the unused part of a reservation back. The run's real tokens are in ai_runs by now. */
export async function releaseTenantQuota(db: Db, reservationId: string | null): Promise<void> {
  if (!reservationId) return;
  await db.query(
    "UPDATE ai_quota_reservations SET state='released', released_at=now() WHERE id=$1 AND state='reserved'",
    [reservationId]);
}

function makeTenantAgent(config: { enabled: boolean; model: string; dailyTokenBudget: number }, tools = [] as ReturnType<typeof tenantTools>): Agent {
  for (const tool of tools) {
    if (TENANT_TOOL_RISKS[tool.name as keyof typeof TENANT_TOOL_RISKS] !== tool.risk) throw new Error("INVALID_TOOL_RISK");
  }
  return { id: AGENT_ID, system: SYSTEM, enabled: config.enabled, model: config.model, dailyTokenBudget: config.dailyTokenBudget, tools };
}


/**
 * The run budget is this run's own claim, not the platform-wide spend of the agent id: `runAgent`
 * counts `tokensUsedToday(agent.id)` across every tenant, which would stop a tenant run at once when
 * the platform owner assistant already spent its daily budget. The wrapper keeps the cap on the claim.
 */
function scopeStoreToRun(store: RunStore, db: Db): RunStore {
  let runId: string | null = null;
  return {
    ...store,
    async startRun(agentId, tenantId, trigger) {
      runId = await store.startRun(agentId, tenantId, trigger);
      return runId;
    },
    async tokensUsedToday() {
      if (!runId) return 0;
      const row = (await db.query("SELECT COALESCE(SUM(input_tokens + output_tokens), 0) AS n FROM ai_runs WHERE id=$1", [runId])).rows[0];
      return Number(row?.n ?? 0);
    },
  };
}

export async function runTenantAssistant(
  db: Db,
  tenantId: string,
  input: { trigger: string; prompt: string },
  options: { apiKey?: string; model?: ModelClient } = {},
): Promise<RunResult> {
  // The override is a test seam; it bypasses the data-class filter, so production must never use it.
  if (options.model || options.apiKey) assertModelOverrideAllowed();
  // The module and quota gates run before any model call: a locked card or a spent quota never costs tokens.
  if (await tenantAssistantGate(db, tenantId) !== "on")
    return { runId: null, status: "disabled", text: "", approvals: [] };
  const row = (await db.query("SELECT enabled, model, daily_token_budget FROM ai_agents WHERE id=$1", [AGENT_ID])).rows[0];
  if (!row || row.enabled !== true) return { runId: null, status: "disabled", text: "", approvals: [] };
  const daily = Number(row.daily_token_budget);
  // One run may not spend past the DMC's daily quota, and two parallel runs may not share the same
  // remaining allowance: the claim is taken before the run starts and released when it ends.
  const claim = await reserveTenantQuota(db, tenantId, daily);
  if (claim.quota !== null && claim.budget <= 0)
    return { runId: null, status: "budget_exceeded", text: "", approvals: [] };
  const tools = tenantTools(db);
  const agent = makeTenantAgent({
    enabled: true,
    model: String(row.model),
    dailyTokenBudget: claim.budget,
  }, tools);
  // Capture the run id at creation so a timed-out provider's late reply is still metered on this run,
  // even when a later attempt fails or the run falls back to the next provider.
  let runId: string | null = null;
  const rawStore = pgRunStoreBase(db);
  const trackedStore: RunStore = {
    ...rawStore,
    startRun: async (agentId, tenantIdArg, trigger) => (runId = await rawStore.startRun(agentId, tenantIdArg, trigger)),
  };
  // Local factory keeps the M375 scoped-store call shape while layering the run-id tracker underneath it.
  const pgRunStore = (_db: Db): RunStore => trackedStore;
  // Every tenant run goes through the one paid router so a provider not cleared for its data class is
  // never reached (S2-A4-AC03). The class comes from the tenant tool set, like a platform agent's.
  const routed = options.model || options.apiKey ? null : routedAgentModel(db, {
    dataClass: dataClassForTools(tools),
    onLateUsage: attempt => runId
      ? rawStore.addUsage(runId, attempt.inputTokens ?? 0, attempt.outputTokens ?? 0, attempt.model, attempt.provider)
      : Promise.resolve(),
  });
  const model: ModelClient = options.model
    ?? (options.apiKey ? createModelClient({ ...process.env, AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: options.apiKey }) : routed!.model);
  // The scoped store keeps the budget on this run's own claim; the run id comes back with the result
  // so the route and its escalation trail are stored on the same run, even if the run later fails.
  const runScoped = async (): Promise<RunResult> => {
    return await runAgent({ store: scopeStoreToRun(pgRunStore(db), db), model }, agent, { tenantId, trigger: input.trigger, prompt: input.prompt });
  };
  let result: RunResult | undefined;
  try {
    result = await runScoped();
  } finally {
    // The run's real tokens are committed in ai_runs by now; release the rest so the next run can use it.
    await releaseTenantQuota(db, claim.reservationId).catch(() => {});
    if (routed) await routed.record(result?.runId ?? null).catch(() => {});
  }
  // No eligible provider is a queue condition, not a failure: alert the operator once per day, like platform agents.
  if (result?.status === "queued_no_provider") await raiseNoProviderAlert(db).catch(() => {});
  return result!;
}
