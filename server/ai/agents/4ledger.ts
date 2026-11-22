// AG4 4LEDGER: finance agent over the double-entry ledger (050) and the booking book.
// Read-only tools; the only action is a collection reminder that leaves as a medium-risk approval
// proposal, never an e-mail. The operator book (book_owner_id NULL) and each DMC book stay separate.
import type { Agent, AgentTool, RunResult } from "../runtime";
import { runAgent } from "../runtime";
import type { Db } from "../store";
import { pgRunStore } from "../store";
import type { ModelClient } from "../model";
import { createModelClient } from "../model";
import { ledgerTools, LEDGER_AGENT_ID, LEDGER_TOOL_RISKS } from "../tools/ledger";

export { LEDGER_AGENT_ID };

export type LedgerCardState = "on" | "off" | "locked";

/** The AI Center card state. The operator sees the platform agent; a DMC only when its package grants
 *  the `agent` module. A sub-agency never owns an agent, so it always sees the upgrade lock. */
export async function ledgerCardState(db: Db, tenantId: string | null): Promise<LedgerCardState> {
  const agent = (await db.query("SELECT enabled FROM ai_agents WHERE id=$1", [LEDGER_AGENT_ID])).rows[0];
  if (!agent) return "locked";
  const enabled: LedgerCardState = agent.enabled === true ? "on" : "off";
  if (tenantId === null) return enabled;
  const agency = (await db.query("SELECT type, package_id FROM agencies WHERE id=$1", [tenantId])).rows[0];
  if (!agency || agency.type !== "master" || !agency.package_id) return "locked";
  const module = (await db.query(
    "SELECT enabled FROM package_modules WHERE package_id=$1 AND module='agent'", [agency.package_id])).rows[0];
  if (!module || module.enabled !== true) return "locked";
  return enabled;
}

const SYSTEM = [
  "You are 4LEDGER, the finance agent for a BED4BOOK DMC or the platform operator.",
  "You work over the double-entry ledger and the booking book. The operator book (the platform) settles",
  "only with DMCs; each DMC's own book carries its sub-agencies. Never mix one book into another.",
  "You answer questions about overdue DMC balances aged by the rate plan's due days, approved bookings",
  "that should have a ledger entry but have none, and CONFIRMED supplier bookings with no payable journal.",
  "Your tools are read-only. Never claim that you posted an entry, sent a reminder or changed money.",
  "When a collection reminder is needed, propose it with proposeCollectionReminder. A human (the owner",
  "or the DMC admin) decides; report that the proposal awaits approval and do not retry it.",
  "You only see the book of the tenant that enabled you. Never guess data outside your tools.",
  "If uncertain, escalate to a human. Never fabricate data or actions.",
].join("\n");

export function makeLedgerAgent(
  config: { enabled: boolean; model: string; dailyTokenBudget: number },
  tools: AgentTool[],
): Agent {
  for (const tool of tools) {
    const risk = LEDGER_TOOL_RISKS[tool.name as keyof typeof LEDGER_TOOL_RISKS];
    if (!risk || risk !== tool.risk) throw new Error("INVALID_TOOL_RISK");
  }
  return { id: LEDGER_AGENT_ID, system: SYSTEM, enabled: config.enabled, model: config.model, dailyTokenBudget: config.dailyTokenBudget, tools };
}

export async function runLedgerAgent(
  db: Db,
  tenantId: string | null,
  input: { trigger: string; prompt: string },
  options: { apiKey?: string; model?: ModelClient } = {},
): Promise<RunResult> {
  // The package gate runs before any model call: a locked or switched-off card never spends tokens.
  if (await ledgerCardState(db, tenantId) !== "on")
    return { runId: null, status: "disabled", text: "", approvals: [] };
  const row = (await db.query(
    "SELECT enabled, model, daily_token_budget FROM ai_agents WHERE id=$1", [LEDGER_AGENT_ID])).rows[0];
  if (!row || row.enabled !== true) return { runId: null, status: "disabled", text: "", approvals: [] };
  const agent = makeLedgerAgent({
    enabled: true,
    model: String(row.model),
    dailyTokenBudget: Number(row.daily_token_budget),
  }, ledgerTools(db));
  const model: ModelClient = options.model
    ?? (options.apiKey ? createModelClient({ ...process.env, AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: options.apiKey }) : createModelClient());
  return runAgent({ store: pgRunStore(db), model }, agent, { tenantId, trigger: input.trigger, prompt: input.prompt });
}
