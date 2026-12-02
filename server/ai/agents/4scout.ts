// AG6 (#334): 4SCOUT search analytics agent.
// Read-only analytics for a DMC's own book (and its sub-agencies). Any commercial change is proposed into
// the approval queue and waits for a human. Run configuration comes from PostgreSQL, never from a caller.
import type { ModelClient } from "../model";
import { createModelClient } from "../model";
import { routedAgentModel, assertModelOverrideAllowed } from "../router";
import { raiseNoProviderAlert } from "../alerts";
import type { Agent, AgentTool, RunResult } from "../runtime";
import { runAgent } from "../runtime";
import type { Db } from "../store";
import { pgRunStore } from "../store";
import { scoutTools } from "../tools/scout";

export const SCOUT_AGENT_ID = "4scout";
export type ScoutCardState = "on" | "off" | "locked";

export const SCOUT_SYSTEM_PROMPT = [
  "You are 4SCOUT, BED4BOOK's search analytics agent.",
  "Use only the read-only search tools. Report top searched destinations and hotels, zero-result searches, and lost demand per destination and date.",
  "A DMC's data is scoped to that DMC and its sub-agencies. Never mix one tenant's book into another tenant's answer.",
  "You cannot change prices, allotment, sales or any other commercial record. Propose such a change with proposeSearchAction; a human owner or DMC administrator decides.",
  "Never fabricate data. If a tool returns nothing, say so. If uncertain, ask a human.",
].join("\n");

export function makeScoutAgent(
  config: { enabled: boolean; model: string; dailyTokenBudget: number },
  tools: AgentTool[],
): Agent {
  return {
    id: SCOUT_AGENT_ID,
    system: SCOUT_SYSTEM_PROMPT,
    enabled: config.enabled,
    model: config.model,
    dailyTokenBudget: config.dailyTokenBudget,
    tools,
  };
}

/** AI Center card state: locked when the tenant has no licence, otherwise on/off from the agent row. */
export async function scoutCardState(db: Db, tenantId: string | null): Promise<ScoutCardState> {
  const agent = (await db.query("SELECT enabled FROM ai_agents WHERE id = $1", [SCOUT_AGENT_ID])).rows[0];
  if (!agent) return "locked";
  if (tenantId !== null) {
    const agency = (await db.query(
      `SELECT a.type, a.package_id,
              COALESCE((SELECT pm.enabled FROM package_modules pm
                         WHERE pm.package_id = a.package_id AND pm.module = 'agent'), false) AS agent_enabled
         FROM agencies a WHERE a.id = $1`,
      [tenantId],
    )).rows[0];
    if (!agency || agency.type !== "master" || !agency.package_id || agency.agent_enabled !== true) return "locked";
  }
  return agent.enabled === true ? "on" : "off";
}

export async function runScoutAgent(
  db: Db,
  tenantId: string | null,
  input: { trigger: string; prompt: string },
  options: { apiKey?: string; model?: ModelClient } = {},
): Promise<RunResult> {
  // The override is a test seam; it bypasses the data-class filter, so production must never use it.
  if (options.model || options.apiKey) assertModelOverrideAllowed();
  if (await scoutCardState(db, tenantId) !== "on") return { runId: null, status: "disabled", text: "", approvals: [] };
  const row = (await db.query(
    "SELECT enabled, model, daily_token_budget FROM ai_agents WHERE id = $1", [SCOUT_AGENT_ID],
  )).rows[0];
  if (!row || row.enabled !== true) return { runId: null, status: "disabled", text: "", approvals: [] };
  const agent = makeScoutAgent({
    enabled: true,
    model: String(row.model),
    dailyTokenBudget: Number(row.daily_token_budget),
  }, scoutTools(db));
  const store = pgRunStore(db);
  let runId: string | null = null;
  // Every 4SCOUT agent goes through the one paid router; an explicit key/model stays an override.
  // The agent row's model sets the run's tier cap: a DMC run never escalates above the tier it was configured for.
  // A timed-out provider that answers late is still billed, so meter its tokens on the same run.
  const routed = options.model || options.apiKey ? null : routedAgentModel(db, {
    // S2-A4-AC03: this entry point only ever sends tenant-commercial work to a provider cleared for that class.
    dataClass: "tenant-commercial",
    capModel: String(row.model),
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
      tenantId, trigger: input.trigger, prompt: input.prompt,
    });
  } finally {
    if (routed) await routed.record(runId).catch(() => {});
  }
}
