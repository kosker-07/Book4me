// AG8 4CARE (Phase 8a+, S1.21): CRM brief agent, slice A.
// Read-only over the DMC's own CRM book; any CRM change is a medium-risk proposal queued in
// approval_queue (runtime.ts), never executed by the model.
import type { Agent, AgentTool, RunResult } from "../runtime";
import { runAgent } from "../runtime";
import type { Db } from "../store";
import { pgRunStore } from "../store";
import type { ModelClient } from "../model";
import { createModelClient } from "../model";
import { careTools, CARE_AGENT_ID, CARE_TOOL_RISKS } from "../tools/care";

export { CARE_AGENT_ID };

export type CareCardState = "on" | "off" | "locked";

const SYSTEM = [
  "You are 4CARE, the CRM brief agent for a BED4BOOK DMC.",
  "Each run you read the DMC's own book: churn-risk accounts, stalled pipeline deals, overdue reminders and support cases near their SLA.",
  "Your brief tools are read-only. You never send mail and never edit or delete a CRM record.",
  "To help an account you may draft a personal reminder or follow-up with draftCrmFollowUp;",
  "that draft is queued for human approval and is only sent after a person approves it. Never claim it was sent.",
  "When a CRM change is needed, propose it with proposeCrmAction. A human (the owner or the DMC admin) decides;",
  "report that the proposal awaits approval and do not retry it.",
  "A DMC sees only its own book. The operator may read every DMC. Never guess data outside your tools.",
  "If uncertain, escalate to a human. Never fabricate data or actions.",
].join("\n");

export function makeCareAgent(
  config: { enabled: boolean; model: string; dailyTokenBudget: number },
  tools: AgentTool[],
): Agent {
  for (const tool of tools) {
    const risk = CARE_TOOL_RISKS[tool.name as keyof typeof CARE_TOOL_RISKS];
    if (!risk || risk !== tool.risk) throw new Error("INVALID_TOOL_RISK");
  }
  return {
    id: CARE_AGENT_ID,
    system: SYSTEM,
    enabled: config.enabled,
    model: config.model,
    dailyTokenBudget: config.dailyTokenBudget,
    tools,
  };
}

/** The AI Center card state. The operator sees the platform agent; a DMC only when its package grants
 *  the `agent` module. A sub-agency never owns an agent, so it always sees the upgrade lock. */
export async function careCardState(db: Db, tenantId: string | null): Promise<CareCardState> {
  const agent = (await db.query("SELECT enabled FROM ai_agents WHERE id=$1", [CARE_AGENT_ID])).rows[0];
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

export async function runCareAgent(
  db: Db,
  tenantId: string | null,
  input: { trigger: string; prompt: string },
  options: { apiKey?: string; model?: ModelClient } = {},
): Promise<RunResult> {
  // The package gate runs before any model call: a locked or switched-off card never spends tokens.
  if (await careCardState(db, tenantId) !== "on")
    return { runId: null, status: "disabled", text: "", approvals: [] };
  const row = (await db.query(
    "SELECT enabled, model, daily_token_budget FROM ai_agents WHERE id=$1", [CARE_AGENT_ID])).rows[0];
  if (!row || row.enabled !== true) return { runId: null, status: "disabled", text: "", approvals: [] };
  const agent = makeCareAgent({
    enabled: true,
    model: String(row.model),
    dailyTokenBudget: Number(row.daily_token_budget),
  }, careTools(db));
  const model: ModelClient = options.model
    ?? (options.apiKey ? createModelClient({ ...process.env, AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: options.apiKey }) : createModelClient());
  return runAgent({ store: pgRunStore(db), model }, agent, { tenantId, trigger: input.trigger, prompt: input.prompt });
}
