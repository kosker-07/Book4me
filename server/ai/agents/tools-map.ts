import type { Db } from "../store";
import type { AgentTool } from "../runtime";
import type { PlatformAgentId } from "./registry";
import { platformTools } from "../tools/platform";
import { atlasTools } from "../tools/atlas";
import { yieldTools } from "../tools/yield";
import { userTools } from "../tools/user";
import { filterToolsForUser, type AssistantScope } from "../assistant-scope";

// Operator ATLAS adds its search/fetch tool to the read allowlist. flagBooking is the one K1 mutation tool
// offered directly; the approval path decides it (see server/ai/atlas-policy.ts).
const READ = ["getBooking","listBookings","getAgencySummary","getInboxEmail","listOpenApprovals","getDailyStats",
  "listTodayBookings","listDmcCredit","listCriticalAllotment","getFinanceSummary","findRecord"] as const;
const TOOL_MAP: Record<PlatformAgentId, readonly string[]> = {
  "owner-assistant": [...READ,"flagBooking"],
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

/** S1.20/AI1: the tools a user's own assistant may use — only modules the user holds, only the
 *  risk levels the assistant scope allows, and tenant tools bound to the user's own agency. */
export function toolsForUser(
  db: Db,
  input: { modules: readonly string[]; scope: AssistantScope; tenantId: string | null },
): AgentTool[] {
  const base = input.tenantId === null ? platformTools(db) : userTools(db);
  return filterToolsForUser(base, { modules: input.modules, scope: input.scope });
}
