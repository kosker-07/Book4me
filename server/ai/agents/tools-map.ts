import type { Db } from "../store";
import type { AgentTool } from "../runtime";
import type { DataClass } from "../router";
import type { PlatformAgentId } from "./registry";
import { platformTools } from "../tools/platform";
import { atlasTools } from "../tools/atlas";
import { yieldTools } from "../tools/yield";

// Operator ATLAS adds its search/fetch tool to the read allowlist. flagBooking is the one K1 mutation tool
// offered directly; the approval path decides it (see server/ai/atlas-policy.ts).
const READ = ["getBooking","listBookings","getAgencySummary","getInboxEmail","listOpenApprovals","getDailyStats",
  "listTodayBookings","listDmcCredit","listCriticalAllotment","getFinanceSummary","findRecord"] as const;
const TOOL_MAP: Record<PlatformAgentId, readonly string[]> = {
  "owner-assistant": [...READ,"flagBooking","exportReport"],
  reservations: [...READ,"changeBookingStatus","flagBooking","draftReply"],
  accounting: [...READ,"requestRefund","draftReply"],
  contracts: [...READ,"draftReply"],
  support: [...READ,"flagBooking","draftReply"],
  pricing: ["getBooking","listBookings","getAgencySummary","getDailyStats"],
  operations: [...READ,"flagBooking","changeBookingStatus"],
  integrations: ["getDailyStats","listOpenApprovals"],
  "4yield": ["listPriceBenchmark","listYieldSuggestions","proposeMarginChange","proposeDiscount"],
};
export function toolsForAgent(id: PlatformAgentId, db: Db): AgentTool[] {
  if (id === "4yield") return yieldTools(db);
  const names = TOOL_MAP[id];
  if (!names) throw new Error("UNKNOWN_AGENT");
  const tools = platformTools(db).filter(tool => names.includes(tool.name));
  return id === "owner-assistant" ? [...tools, ...atlasTools(db)] : tools;
}

/** Tools that expose guest-owned personal data: guest names, contact details and mail bodies. */
const GUEST_READING_TOOLS: readonly string[] = ["getBooking", "listBookings", "getInboxEmail"];

/**
 * The data class a platform agent run must declare (S2-A4-AC03). An agent that can read guest data is
 * guest-personal, every other agent is tenant-commercial. Because a provider not cleared for the class is
 * never called, the owner assistant cannot reach a provider cleared only for tenant-commercial data.
 */
export function dataClassForTools(tools: readonly { name: string }[]): DataClass {
  return tools.some(tool => GUEST_READING_TOOLS.includes(tool.name)) ? "guest-personal" : "tenant-commercial";
}

/** The class of a platform agent from its declared tool names, so the runner needs no second tool list. */
export function dataClassForAgent(id: PlatformAgentId): DataClass {
  const names = TOOL_MAP[id];
  if (!names) throw new Error("UNKNOWN_AGENT");
  return dataClassForTools(names.map(name => ({ name })));
}
