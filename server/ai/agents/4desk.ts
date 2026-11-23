// AG3 4DESK: reservations follow-up agent. Read-only over the booking book; any follow-up is a
// medium-risk proposal queued in approval_queue (runtime.ts), never executed by the model.
import type { Agent, AgentTool, RunResult } from "../runtime";
import { runAgent } from "../runtime";
import type { Db } from "../store";
import { pgRunStore } from "../store";
import type { ModelClient } from "../model";
import { createModelClient } from "../model";
import { attentionRows, deskTools, DESK_AGENT_ID, DESK_TOOL_RISKS } from "../tools/desk";
import { recordOwnerNotification } from "../owner-notify";
import { pool } from "../../db";

export { DESK_AGENT_ID };

export type DeskCardState = "on" | "off" | "locked";

/** 09:00 Europe/Istanbul is 06:00 UTC (TRT stays UTC+3 all year). */
export function deskDailySchedule(now: Date): { cron: string; timezone: string; nextRunAt: string } {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 6, 0, 0, 0));
  if (next.getTime() <= now.getTime()) next.setUTCDate(next.getUTCDate() + 1);
  return { cron: "0 9 * * *", timezone: "Europe/Istanbul", nextRunAt: next.toISOString() };
}

export interface DeskDailyList {
  day: string;
  scope: string;
  eventKey: string;
  created: boolean;
  total: number;
  byReason: Record<string, number>;
  bookingIds: string[];
}

const istanbulDay = (d: Date): string => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(d);
  const part = (name: string) => parts.find(p => p.type === name)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
};

/** Read-only daily sweep. It builds the list of problem bookings for one scope and writes exactly one
 *  panel alert per scope per Istanbul day. The event key makes a second sweep a no-op. */
export async function runDeskDailyList(
  db: Db,
  options: { now?: Date; tenantId?: string | null } = {},
): Promise<DeskDailyList> {
  const now = options.now ?? new Date();
  const tenantId = options.tenantId ?? null;
  const day = istanbulDay(now);
  const scope = tenantId ?? "platform";
  const eventKey = tenantId ? `desk:${tenantId}:${day}` : `desk:platform:${day}`;

  const rows = await attentionRows(db, tenantId, now.toISOString());
  const byReason: Record<string, number> = {};
  for (const row of rows) {
    for (const reason of (row.reasons ?? []) as string[]) byReason[reason] = (byReason[reason] ?? 0) + 1;
  }
  const classes = Object.keys(byReason).sort();
  const summary = classes.length
    ? `4DESK: ${rows.length} booking(s) need follow-up — ` + classes.map(c => `${c} ${byReason[c]}`).join(", ")
    : "4DESK: no booking needs follow-up today";
  const { stored } = await recordOwnerNotification(
    db, eventKey, { kind: "alert", function: "reservations" }, summary, now);

  return {
    day, scope, eventKey, created: stored, total: rows.length, byReason,
    bookingIds: rows.map(r => String(r.booking_id)),
  };
}

let deskTimer: NodeJS.Timeout | null = null;
let lastDeskDay = "";
/** Runs the platform sweep once per Istanbul day after 09:00 (06:00 UTC). A DMC list is produced on
 *  demand from its own scope; the panel alert is the operator's daily list. */
export function startDeskDailyWorker(intervalMs = 60_000, db: Db = pool): void {
  if (deskTimer || process.env.AI_WORKER === "off") return;
  deskTimer = setInterval(() => {
    const now = new Date();
    const day = istanbulDay(now);
    if (lastDeskDay === day || now.getUTCHours() < 6) return;
    void runDeskDailyList(db, { now }).then(() => { lastDeskDay = day; })
      .catch(error => console.error("desk daily list", error));
  }, intervalMs);
  deskTimer.unref();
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
  const model: ModelClient = options.model
    ?? (options.apiKey ? createModelClient({ ...process.env, AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: options.apiKey }) : createModelClient());
  return runAgent({ store: pgRunStore(db), model }, agent, { tenantId, trigger: input.trigger, prompt: input.prompt });
}
