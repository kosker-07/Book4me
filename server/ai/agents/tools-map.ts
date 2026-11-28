import type { Db } from "../store";
import type { AgentTool } from "../runtime";
import type { PlatformAgentId } from "./registry";
import { platformTools } from "../tools/platform";
import { atlasTools } from "../tools/atlas";
import { yieldTools } from "../tools/yield";
import { atlasCommandTools } from "../tools/commands";

// Operator ATLAS adds its search/fetch tool to the read allowlist. flagBooking is the one K1 mutation tool
// offered directly; the approval path decides it (see server/ai/atlas-policy.ts).
const OWNER_ACTIONS = ["closeDmcForSale","openDmcForSale","setQueryLimits","proposeMarginChange"] as const;
// K2 inventory tools: setAllotment and setStopSale stay on the owner-assistant allowlist.
const K2_ACTIONS = ["setAllotment","setStopSale"] as const;
const READ = ["getBooking","listBookings","getAgencySummary","getInboxEmail","listOpenApprovals","getDailyStats",
  "listTodayBookings","listDmcCredit","listCriticalAllotment","getFinanceSummary","findRecord"] as const;
const TOOL_MAP: Record<PlatformAgentId, readonly string[]> = {
  "owner-assistant": [...READ,"flagBooking", ...OWNER_ACTIONS, ...K2_ACTIONS],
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
  if (id !== "owner-assistant") return platformTools(db).filter(tool => names.includes(tool.name));
  const pool = [...platformTools(db), ...atlasTools(db), ...atlasCommandTools(db)];
  return pool.filter(tool => names.includes(tool.name));
}
