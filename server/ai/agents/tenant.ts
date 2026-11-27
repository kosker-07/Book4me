// #1291 ASSIST-TENANT-1: the personal assistant for a DMC admin (master_agency) and a sub_agency.
// It answers inside the caller's own book, only while the DMC AI module is on, and stops at the
// per-tenant daily token quota. V1 is read-only: every tool is low risk (S1.20, S2 A3a).
import type { Agent, RunResult } from "../runtime";
import { runAgent } from "../runtime";
import type { Db } from "../store";
import { pgRunStore } from "../store";
import type { ModelClient } from "../model";
import { createModelClient } from "../model";
import { fromRow, PERMISSION_SQL } from "../../permissions";
import { tenantTools, TENANT_TOOL_RISKS } from "../tools/tenant-assistant";

export type TenantGate = "on" | "off" | "locked";

/** Config (enabled, model, budget) is read from the platform agent row; the tools are tenant-scoped. */
const AGENT_ID = "owner-assistant";

const SYSTEM = [
  "You are ATLAS, the personal assistant of one BED4BOOK DMC and its sub-agencies.",
  "You may only read the book of the agency that owns you: its bookings, its hotels and products,",
  "its ledger, its sub-agencies and its CRM records. Never read or reveal another tenant's data,",
  "and never reveal BED4BOOK supplier cost, net price or margin.",
  "Your tools are read-only. When the user asks for a change, reply with the screen link instead of acting.",
  "If a request needs a feature you do not have, use requestDevelopment.",
  "If uncertain, say so and escalate to a human. Never fabricate data.",
].join("\n");

interface AgencyRow { type: string; parent_agency_id: string | null; package_id: string | null }

const agencyRow = async (db: Db, agencyId: string): Promise<AgencyRow | undefined> =>
  (await db.query("SELECT type, parent_agency_id, package_id FROM agencies WHERE id=$1", [agencyId])).rows[0];

/** The AI module belongs to the DMC; a sub-agency uses its parent's module but keeps its own book. */
export async function tenantModuleOwner(db: Db, tenantId: string): Promise<string | null> {
  const agency = await agencyRow(db, tenantId);
  if (!agency) return null;
  if (agency.type === "master") return tenantId;
  if (agency.type === "sub" && agency.parent_agency_id) return String(agency.parent_agency_id);
  return null;
}

export async function tenantAssistantGate(db: Db, tenantId: string, role?: string, userId?: string | null): Promise<TenantGate> {
  const agency = await agencyRow(db, tenantId);
  if (!agency) return "locked";
  const effective = role ?? (agency.type === "master" ? "master_agency" : agency.type === "sub" ? "sub_agency" : null);
  if (effective !== "master_agency" && effective !== "sub_agency") return "locked";
  const owner = await tenantModuleOwner(db, tenantId);
  if (!owner) return "locked";
  const agent = (await db.query("SELECT enabled FROM ai_agents WHERE id=$1", [AGENT_ID])).rows[0];
  if (!agent || agent.enabled !== true) return "off";
  // The module belongs to the DMC: contract, package and operator toggle come from the owner; the role
  // template and the caller's own override come from this request. The shared resolver keeps the AND
  // semantics, so a toggle cannot open a module the package lacks and a denial always wins (F1, S1.6).
  const permission = (await db.query(PERMISSION_SQL, [owner, effective, userId ?? null, ["agent"]])).rows[0];
  return permission && fromRow(permission) ? "on" : "off";
}

/** Today's tokens for the tenant and its direct sub-agencies (the DMC quota is shared). */
export async function tenantTokensUsedToday(db: Db, tenantId: string): Promise<number> {
  const row = (await db.query(
    `SELECT COALESCE(SUM(input_tokens + output_tokens), 0) AS n FROM ai_runs
     WHERE (tenant_id=$1 OR tenant_id IN (SELECT id FROM agencies WHERE parent_agency_id=$1))
       AND started_at >= date_trunc('day', now())`, [tenantId])).rows[0];
  return Number(row?.n ?? 0);
}

async function tenantQuota(db: Db, agencyId: string): Promise<number | null> {
  const row = (await db.query("SELECT ai_daily_token_quota FROM agencies WHERE id=$1", [agencyId])).rows[0];
  const value = row?.ai_daily_token_quota;
  return value === null || value === undefined ? null : Number(value);
}

function makeTenantAgent(config: { enabled: boolean; model: string; dailyTokenBudget: number }, tools = [] as ReturnType<typeof tenantTools>): Agent {
  for (const tool of tools) {
    if (TENANT_TOOL_RISKS[tool.name as keyof typeof TENANT_TOOL_RISKS] !== tool.risk) throw new Error("INVALID_TOOL_RISK");
  }
  return { id: AGENT_ID, system: SYSTEM, enabled: config.enabled, model: config.model, dailyTokenBudget: config.dailyTokenBudget, tools };
}

export async function runTenantAssistant(
  db: Db,
  tenantId: string,
  input: { trigger: string; prompt: string },
  options: { apiKey?: string; model?: ModelClient } = {},
): Promise<RunResult> {
  // The module and quota gates run before any model call: a locked card or a spent quota never costs tokens.
  if (await tenantAssistantGate(db, tenantId) !== "on")
    return { runId: null, status: "disabled", text: "", approvals: [] };
  const row = (await db.query("SELECT enabled, model, daily_token_budget FROM ai_agents WHERE id=$1", [AGENT_ID])).rows[0];
  if (!row || row.enabled !== true) return { runId: null, status: "disabled", text: "", approvals: [] };
  const quotaOwner = (await tenantModuleOwner(db, tenantId)) ?? tenantId;
  const quota = await tenantQuota(db, quotaOwner);
  const used = await tenantTokensUsedToday(db, quotaOwner);
  if (quota !== null && used >= quota)
    return { runId: null, status: "budget_exceeded", text: "", approvals: [] };
  const daily = Number(row.daily_token_budget);
  // One run may not spend past the DMC's daily quota: cap the run budget at what is left today.
  const runBudget = quota === null ? daily : Math.max(0, Math.min(daily, quota - used));
  const agent = makeTenantAgent({
    enabled: true,
    model: String(row.model),
    dailyTokenBudget: runBudget,
  }, tenantTools(db));
  const model: ModelClient = options.model
    ?? createModelClient({ ...process.env, ...(options.apiKey ? { ANTHROPIC_API_KEY: options.apiKey } : {}) });
  return runAgent({ store: pgRunStore(db), model }, agent, { tenantId, trigger: input.trigger, prompt: input.prompt });
}
