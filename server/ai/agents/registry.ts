// Platform-only agent definitions. All agents start disabled in migration 033.
import type { Agent, AgentTool, Risk } from "../runtime";
import { GUARD_TOOL_RISKS } from "../tools/guard";
import { YIELD_TOOL_RISKS } from "../tools/yield";

export const PLATFORM_AGENTS = [
  { id: "owner-assistant", name: "Owner Assistant", functionName: "owner", mailbox: null },
  { id: "reservations", name: "Reservations Agent", functionName: "reservations", mailbox: "reservations@bed4book.com" },
  { id: "accounting", name: "Accounting Agent", functionName: "accounting", mailbox: "accounting@bed4book.com" },
  { id: "contracts", name: "Contracts Agent", functionName: "contracts", mailbox: "contracts@bed4book.com" },
  { id: "support", name: "Support Agent", functionName: "support", mailbox: "support@bed4book.com" },
  { id: "pricing", name: "Pricing & Profit Agent", functionName: "pricing", mailbox: null },
  { id: "operations", name: "Operations Agent", functionName: "operations", mailbox: null },
  { id: "integrations", name: "Integrations Agent", functionName: "integrations", mailbox: null },
  { id: "4guard", name: "4GUARD — Allotment & Credit Guard", functionName: "operations", mailbox: null },
  { id: "4yield", name: "4YIELD — Price & Margin Suggestions", functionName: "pricing", mailbox: null },
] as const;

export type PlatformAgentId = typeof PLATFORM_AGENTS[number]["id"];
export const TOOL_RISKS = {
  getBooking: "low",
  listBookings: "low",
  getAgencySummary: "low",
  getInboxEmail: "low",
  listOpenApprovals: "low",
  getDailyStats: "low",
  listTodayBookings: "low",
  listDmcCredit: "low",
  listCriticalAllotment: "low",
  getFinanceSummary: "low",
  draftReply: "medium",
  flagBooking: "medium",
  requestRefund: "high",
  changeBookingStatus: "high",
  ...GUARD_TOOL_RISKS,
  ...YIELD_TOOL_RISKS,
} as const satisfies Record<string, Risk>;

const commonPolicy = [
  "You work exclusively for BED4BOOK on platform-owned records (tenant_id IS NULL).",
  "Read BED4BOOK bookings with platform-wide operator scope, including sales involving DMCs. Never access DMC-private mail, mail settings, sub-agency user accounts or credentials.",
  "You cannot change money, prices, margins, cancellations, refunds, contracts, users or permissions without human approval.",
  "Never send a reply autonomously: prepare a draft for human approval.",
  "Contract Excel/PDF parsing belongs to the platform's own code; do not interfere.",
  "Follow owner notification rules. Security mailbox messages go directly to the owner.",
  "If AI is not configured, do not attempt work.",
  "If uncertain, escalate to a human. Never fabricate data or actions.",
].join("\n");

const guardPolicy = [
  "You are the allotment and credit guard for the scope you are given.",
  "Use listGuardBreaches to read the current critical items. A DMC scope covers that DMC and its sub-agencies only; never read another DMC's book.",
  "Propose stop-sale or credit hold only through proposeStopSale and proposeCreditHold. The owner or DMC admin must approve each proposal.",
  "Never alter inventory, limits or bookings directly.",
].join("\n");

const dmcPolicy = [
  "You work only inside the DMC that enabled you, on its own hotels, rate plans, sell prices and margin.",
  "Never read or reveal another DMC's data, supplier cost or another seller's identity.",
  "You cannot change money, prices, margins or inventory without human approval.",
  "If uncertain, escalate to a human. Never fabricate data or actions.",
].join("\n");

const yieldPolicy = [
  "You review sell prices for one DMC against the same hotel's other publications.",
  "Use listPriceBenchmark and listYieldSuggestions. The operator margin is already included in every price.",
  "Suggest a lower markup or a discount only through proposeMarginChange and proposeDiscount. A human must approve each proposal.",
  "Never change a price, markup or inventory row directly.",
].join("\n");

export function agentSystemPrompt(id: PlatformAgentId): string {
  const definition = PLATFORM_AGENTS.find(a => a.id === id);
  if (!definition) throw new Error("UNKNOWN_AGENT");
  const specific = id === "4guard" ? `\n${guardPolicy}` : "";
  if (id === "4yield") return `You are ${definition.name}.\n${dmcPolicy}\n${yieldPolicy}`;
  return `You are ${definition.name}.\n${commonPolicy}${specific}`;
}

export function makePlatformAgent(
  id: PlatformAgentId,
  config: { enabled: boolean; model: string; dailyTokenBudget: number },
  tools: AgentTool[],
): Agent {
  if (!PLATFORM_AGENTS.some(a => a.id === id)) throw new Error("UNKNOWN_AGENT");
  // The owner assistant is read-only by construction: mutation tools are dropped, never offered.
  const allowed = id === "owner-assistant" ? tools.filter(t => t.risk === "low") : tools;
  for (const tool of allowed) {
    if (!(tool.name in TOOL_RISKS) || TOOL_RISKS[tool.name as keyof typeof TOOL_RISKS] !== tool.risk) {
      throw new Error("INVALID_TOOL_RISK");
    }
  }
  return { id, system: agentSystemPrompt(id), enabled: config.enabled, model: config.model, dailyTokenBudget: config.dailyTokenBudget, tools: allowed };
}
