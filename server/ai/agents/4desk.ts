// AG3 4DESK: reservations follow-up agent. Read-only over the booking book; any follow-up is a
// medium-risk proposal queued in approval_queue (runtime.ts), never executed by the model.
import type { Agent, AgentTool, RunResult } from "../runtime";
import { runAgent } from "../runtime";
import type { Db } from "../store";
import { pgRunStore } from "../store";
import type { ModelClient } from "../model";
import { createModelClient } from "../model";
import { routedAgentModel, assertModelOverrideAllowed } from "../router";
import { raiseNoProviderAlert } from "../alerts";
import { deskTools, DESK_AGENT_ID, DESK_TOOL_RISKS } from "../tools/desk";

export { DESK_AGENT_ID };

export type DeskCardState = "on" | "off" | "locked";

/** 09:00 Europe/Istanbul is 06:00 UTC (TRT stays UTC+3 all year). */
export function deskDailySchedule(now: Date): { cron: string; timezone: string; nextRunAt: string } {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 6, 0, 0, 0));
  if (next.getTime() <= now.getTime()) next.setUTCDate(next.getUTCDate() + 1);
  return { cron: "0 9 * * *", timezone: "Europe/Istanbul", nextRunAt: next.toISOString() };
}

/** The AI Center card state. The operator sees the platform agent; a DMC only when its package grants
 *  the `agent` module. A sub-agency never owns an agent, so it always sees the upgrade lock. */
export async function deskCardState(db: Db, tenantId: string | null): Promise<DeskCardState> {
  const agent = (await db.query("SELECT enabled FROM ai_agents WHERE id=$1", [DESK_AGENT_ID])).rows[0];
  const enabled: DeskCardState = agent?.enabled === true ? "on" : "off";
  if (tenantId === null) return enabled;
  const agency = (await db.query("SELECT type, package_id FROM agencies WHERE id=$1", [tenantId])).rows[0];
  if (!agency || agency.type !== "master" || !agency.package_id) return "locked";
  const module = (await db.query(
    "SELECT enabled FROM package_modules WHERE package_id=$1 AND module='agent'", [agency.package_id])).rows[0];
  if (!module || module.enabled !== true) return "locked";
  return enabled;
}

const SYSTEM = [
  "You are 4DESK, the reservations follow-up agent for a BED4BOOK DMC.",
  "You answer questions about bookings that need a human: stale pending bookings, credit approvals that wait,",
  "unknown supplier or cancel state, missing guest names before check-in, and unconfirmed check-ins inside 48 hours.",
  "Your tools are read-only. Never claim that you changed, cancelled, refunded or confirmed a booking.",
  "When a follow-up is needed, propose it with proposeFollowUp. A human (the owner or the DMC admin) decides;",
  "report that the proposal awaits approval and do not retry it.",
  "You only see the book of the agency that owns the hotel. Never guess data outside your tools.",
  "If uncertain, escalate to a human. Never fabricate data or actions.",
].join("\n");

export function makeDeskAgent(
  config: { enabled: boolean; model: string; dailyTokenBudget: number },
  tools: AgentTool[],
): Agent {
  for (const tool of tools) {
    const risk = DESK_TOOL_RISKS[tool.name as keyof typeof DESK_TOOL_RISKS];
    if (!risk || risk !== tool.risk) throw new Error("INVALID_TOOL_RISK");
  }
  return { id: DESK_AGENT_ID, system: SYSTEM, enabled: config.enabled, model: config.model, dailyTokenBudget: config.dailyTokenBudget, tools };
}

export async function runDeskAgent(
  db: Db,
  tenantId: string | null,
  input: { trigger: string; prompt: string },
  options: { apiKey?: string; model?: ModelClient } = {},
): Promise<RunResult> {
  // The override is a test seam; it bypasses the data-class filter, so production must never use it.
  if (options.model || options.apiKey) assertModelOverrideAllowed();
  // The package gate runs before any model call: a locked or switched-off card never spends tokens.
  if (await deskCardState(db, tenantId) !== "on")
    return { runId: null, status: "disabled", text: "", approvals: [] };
  const row = (await db.query(
    "SELECT enabled, model, daily_token_budget FROM ai_agents WHERE id=$1", [DESK_AGENT_ID])).rows[0];
  if (!row) return { runId: null, status: "disabled", text: "", approvals: [] };
  const agent = makeDeskAgent({
    enabled: row.enabled === true,
    model: String(row.model),
    dailyTokenBudget: Number(row.daily_token_budget),
  }, deskTools(db));
  const store = pgRunStore(db);
  let runId: string | null = null;
  // Every 4DESK agent goes through the one paid router; an explicit key/model stays an override.
  // The agent row's model sets the run's tier cap: a DMC run never escalates above the tier it was configured for.
  // A timed-out provider that answers late is still billed, so meter its tokens on the same run.
  const routed = options.model || options.apiKey ? null : routedAgentModel(db, {
    // S2-A4-AC03: this entry point only ever sends guest messages to a provider cleared for that class.
    dataClass: "guest-personal",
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
    return await runAgent({ store: trackingStore, model, onNoProvider: () => raiseNoProviderAlert(db) }, agent, { tenantId, trigger: input.trigger, prompt: input.prompt });
  } finally {
    if (routed) await routed.record(runId).catch(() => {});
  }
}
