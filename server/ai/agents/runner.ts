import type { Db } from "../store";
import { pgRunStore } from "../store";
import { runAgent } from "../runtime";
import type { RunResult } from "../runtime";
import type { ModelClient } from "../model";
import { createModelClient } from "../model";
import { routedAgentModel, assertModelOverrideAllowed } from "../router";
import { raiseNoProviderAlert } from "../alerts";
import { makePlatformAgent, PLATFORM_AGENTS } from "./registry";
import type { PlatformAgentId } from "./registry";
import { toolsForAgent, dataClassForAgent } from "./tools-map";
import { checkPlatformBudget } from "../budget";

/** Configuration always comes from PostgreSQL, not user-supplied agent settings. */
export async function loadAgent(db: Db, id: PlatformAgentId) {
  if (!PLATFORM_AGENTS.some(agent => agent.id === id)) throw new Error("UNKNOWN_AGENT");
  const row = (await db.query(
    "SELECT id, enabled, model, daily_token_budget FROM ai_agents WHERE id=$1", [id]
  )).rows[0];
  if (!row) throw new Error("UNKNOWN_AGENT");
  return makePlatformAgent(id, {
    enabled: row.enabled === true,
    model: String(row.model),
    dailyTokenBudget: Number(row.daily_token_budget),
  }, toolsForAgent(id, db));
}

/** Missing API credentials are recorded as failed runs; they never crash the HTTP server. */
export async function runPlatformAgent(
  db: Db,
  id: PlatformAgentId,
  input: { trigger: string; prompt: string; actor?: { sub: string; role: string; agencyId: string | null } },
  options: { apiKey?: string; model?: ModelClient } = {},
): Promise<RunResult> {
  // The override is a test seam; it bypasses the data-class filter, so production must never use it.
  if (options.model || options.apiKey) assertModelOverrideAllowed();
  const agent = await loadAgent(db, id);
  if (!agent.enabled) return { runId: null, status: "disabled", text: "", approvals: [] };
  // The platform caps gate every run before any model call; per-agent budgets are checked inside runAgent.
  const budget = await checkPlatformBudget(db);
  if (budget.halted) {
    const store = pgRunStore(db);
    const runId = await store.startRun(id, null, input.trigger);
    await store.finishRun(runId, "platform_budget_exceeded", budget.reason ?? undefined);
    return { runId, status: "platform_budget_exceeded", text: "", approvals: [] };
  }
  const store = pgRunStore(db);
  let runId: string | null = null;
  // Every platform agent goes through the one paid router; an explicit key/model stays an override.
  // A timed-out provider that answers late is still billed, so meter its tokens on the same run.
  const routed = options.model || options.apiKey ? null : routedAgentModel(db, {
    // S2-A4-AC03: derive the class from the agent's tool set. Any guest-reading tool makes this run
    // guest-personal; an agent without one only sends tenant-commercial work.
    dataClass: dataClassForAgent(id),
    onLateUsage: attempt => runId
      ? store.addUsage(runId, attempt.inputTokens ?? 0, attempt.outputTokens ?? 0, attempt.model, attempt.provider)
      : Promise.resolve(),
  });
  const model: ModelClient = options.model
    ?? (options.apiKey ? createModelClient({ ...process.env, AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: options.apiKey }) : routed!.model);
  // Capture the run id at creation: a run that dies once its model calls are metered still keeps its route.
  const trackingStore = { ...store, startRun: async (agentId: string, tenantId: string | null, trigger: string) => (runId = await store.startRun(agentId, tenantId, trigger)) };
  try {
    return await runAgent({ store: trackingStore, model, onNoProvider: () => raiseNoProviderAlert(db) }, agent, {
      tenantId: null, trigger: input.trigger, prompt: input.prompt, ...(input.actor ? { actor: input.actor } : {}),
    });
  } finally {
    if (routed) await routed.record(runId).catch(() => {});
  }
}
