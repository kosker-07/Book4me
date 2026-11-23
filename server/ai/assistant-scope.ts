// S1.20 / AI1: the assistant never exceeds the asking user's permission, and its own scope is a
// subset of that permission. Pure and fail-closed: an unknown tool, module or risk is "no".
import type { Risk } from "./runtime";
import type { Module } from "../permissions";

export const ASSISTANT_SCOPES = ["read", "read_draft", "read_action"] as const;
export type AssistantScope = (typeof ASSISTANT_SCOPES)[number];

const RANK: Record<AssistantScope, number> = { read: 0, read_draft: 1, read_action: 2 };

/** The assistant may narrow the user's scope, never widen it (S1-171). */
export function narrowScope(granted: AssistantScope, requested: AssistantScope): AssistantScope {
  return RANK[requested] <= RANK[granted] ? requested : granted;
}

/** read = analyse only; read_draft = may prepare a draft; read_action = may offer an approved action. */
export function scopeAllowsRisk(scope: AssistantScope, risk: Risk): boolean {
  if (scope === "read") return risk === "low";
  if (scope === "read_draft") return risk !== "high";
  return true;
}

/** The screen/module each assistant tool belongs to. A tool absent here is never offered. */
export const TOOL_MODULES: Readonly<Record<string, readonly Module[]>> = {
  getBooking: ["reservations"],
  listBookings: ["reservations"],
  listTodayBookings: ["reservations"],
  changeBookingStatus: ["reservations"],
  proposeBookingChange: ["reservations"],
  flagBooking: ["reservations"],
  getAgencySummary: ["crm"],
  getFinanceSummary: ["finance"],
  listDmcCredit: ["finance"],
  listCriticalAllotment: ["finance"],
  getDailyStats: ["reports"],
  getInboxEmail: ["agent"],
  listOpenApprovals: ["agent"],
  draftReply: ["agent"],
  listPriceBenchmark: ["reports"],
  listYieldSuggestions: ["reports"],
  proposeMarginChange: ["finance"],
  proposeDiscount: ["finance"],
};

/** Keep only tools whose module the user holds and whose risk the assistant scope allows. */
export function filterToolsForUser<T extends { name: string; risk: Risk }>(
  tools: readonly T[],
  input: { modules: readonly string[]; scope: AssistantScope },
): T[] {
  return tools.filter(tool => {
    const modules = TOOL_MODULES[tool.name];
    if (!modules) return false;
    if (!modules.some(m => input.modules.includes(m))) return false;
    return scopeAllowsRisk(input.scope, tool.risk);
  });
}
