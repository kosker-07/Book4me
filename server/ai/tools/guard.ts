// 4GUARD tools: one read-only breach list and two proposal tools that wait for a human decision.
import type { AgentTool, Risk, ToolContext } from "../runtime";
import type { Db } from "../store";
import { detectGuardBreaches, guardAvailable } from "../agents/4guard";

export const GUARD_TOOL_RISKS = {
  listGuardBreaches: "low",
  proposeStopSale: "medium",
  proposeCreditHold: "medium",
} as const satisfies Record<string, Risk>;

export type GuardToolName = keyof typeof GUARD_TOOL_RISKS;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("INVALID_INPUT");
  return value as Record<string, unknown>;
};
const text = (value: unknown, max: number, field: string): string => {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw new Error(`INVALID_${field}`);
  return value.trim();
};
const uuid = (value: unknown, field: string): string => {
  if (typeof value !== "string" || !UUID_RE.test(value)) throw new Error(`INVALID_${field}`);
  return value;
};
const date = (value: unknown, field: string): string => {
  if (typeof value !== "string" || !DATE_RE.test(value) || Number.isNaN(Date.parse(value))) throw new Error(`INVALID_${field}`);
  return value;
};
const schema = (properties: Record<string, unknown>, required: string[] = []) =>
  ({ type: "object", properties, required, additionalProperties: false });

const requirePackage = async (db: Db, ctx: ToolContext): Promise<void> => {
  if (ctx.tenantId !== null && !(await guardAvailable(db, ctx.tenantId))) throw new Error("AGENT_LOCKED");
};

/** All tools read or propose only. A proposal is never executed by the agent: it is queued in approval_queue. */
export function guardTools(db: Db): AgentTool[] {
  return [
    {
      name: "listGuardBreaches",
      description: "List allotment and credit breaches in the current scope.",
      input_schema: schema({}),
      risk: GUARD_TOOL_RISKS.listGuardBreaches,
      validate: input => {
        if (Object.keys(object(input)).length) throw new Error("INVALID_INPUT");
      },
      run: async (_input, ctx) => {
        await requirePackage(db, ctx);
        const breaches = await detectGuardBreaches(db, { agencyId: ctx.tenantId });
        return JSON.stringify({ items: breaches }).slice(0, 8000);
      },
    },
    {
      name: "proposeStopSale",
      description: "Propose closing allotment for a rate plan and date range. Requires human approval.",
      input_schema: schema({
        ratePlanId: { type: "string", format: "uuid" },
        from: { type: "string", format: "date" },
        to: { type: "string", format: "date" },
        reason: { type: "string", maxLength: 500 },
      }, ["ratePlanId", "from", "to", "reason"]),
      risk: GUARD_TOOL_RISKS.proposeStopSale,
      validate: input => {
        const v = object(input);
        const allowed = ["ratePlanId", "from", "to", "reason"];
        if (Object.keys(v).some(k => !allowed.includes(k))) throw new Error("INVALID_INPUT");
        uuid(v.ratePlanId, "RATE_PLAN");
        const from = date(v.from, "FROM"), to = date(v.to, "TO");
        if (to < from) throw new Error("INVALID_RANGE");
        text(v.reason, 500, "REASON");
      },
      summarize: input => {
        const v = object(input);
        return `Stop sale ${String(v.from)} to ${String(v.to)} for rate plan ${String(v.ratePlanId)}: ${String(v.reason)}`.slice(0, 500);
      },
      run: async () => { throw new Error("APPROVAL_REQUIRED"); },
    },
    {
      name: "proposeCreditHold",
      description: "Propose a credit hold for a sub-agency. Requires human approval.",
      input_schema: schema({
        agencyId: { type: "string", format: "uuid" },
        reason: { type: "string", maxLength: 500 },
      }, ["agencyId", "reason"]),
      risk: GUARD_TOOL_RISKS.proposeCreditHold,
      validate: input => {
        const v = object(input);
        const allowed = ["agencyId", "reason"];
        if (Object.keys(v).some(k => !allowed.includes(k))) throw new Error("INVALID_INPUT");
        uuid(v.agencyId, "AGENCY");
        text(v.reason, 500, "REASON");
      },
      summarize: input => {
        const v = object(input);
        return `Credit hold for agency ${String(v.agencyId)}: ${String(v.reason)}`.slice(0, 500);
      },
      run: async () => { throw new Error("APPROVAL_REQUIRED"); },
    },
  ];
}
