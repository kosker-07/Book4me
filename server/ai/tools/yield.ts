import type { AgentTool, ToolContext } from "../runtime";
import type { Db } from "../store";
import { YIELD_LIMITS, benchmarkHotelPrices, suggestYieldChanges, yieldAvailable } from "../agents/4yield";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const uuid = (value: unknown): string => {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) throw new Error("INVALID_UUID");
  return value;
};
const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("INVALID_INPUT");
  return value as Record<string, unknown>;
};
const date = (value: unknown): string | undefined => {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !DATE.test(value) || Number.isNaN(Date.parse(value))) throw new Error("INVALID_DATE");
  return value;
};
const percent = (value: unknown, min = 0.01, max = 100): number => {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) throw new Error("INVALID_PERCENT");
  return value;
};
const reason = (value: unknown): string => {
  if (typeof value !== "string" || !value.trim() || value.length > 500) throw new Error("INVALID_INPUT");
  return value.trim();
};
const allowedKeys = (v: Record<string, unknown>, keys: string[]): void => {
  if (Object.keys(v).some(k => !keys.includes(k))) throw new Error("INVALID_INPUT");
};
const json = (value: unknown): string => JSON.stringify(value).slice(0, 8000);

async function lock(db: Db, ctx: ToolContext): Promise<void> {
  // 4YIELD belongs to a DMC; a platform-scope run must never see every publication through these tools.
  if (ctx.tenantId === null || !(await yieldAvailable(db, ctx.tenantId))) throw new Error("AGENT_LOCKED");
}

/** A proposal tool is medium risk: the runtime queues it and never calls run(). */
const proposal = (db: Db, name: string, description: string, min: number, max: number): AgentTool => ({
  name, description, risk: "medium",
  input_schema: {
    type: "object",
    properties: {
      ratePlanId: { type: "string", format: "uuid" },
      stayDate: { type: "string", format: "date" },
      percent: { type: "number", minimum: min, maximum: max },
      reason: { type: "string", maxLength: 500 },
    },
    required: ["ratePlanId", "percent", "reason"],
    additionalProperties: false,
  },
  validate: input => {
    const v = object(input);
    allowedKeys(v, ["ratePlanId", "stayDate", "percent", "reason"]);
    uuid(v.ratePlanId); date(v.stayDate); percent(v.percent, min, max); reason(v.reason);
  },
  summarize: input => {
    const v = input as Record<string, unknown>;
    return `${name} ${String(v.percent)}% on rate plan ${String(v.ratePlanId)}${v.stayDate ? ` from ${String(v.stayDate)}` : ""}`;
  },
  run: async (input, ctx) => {
    await lock(db, ctx);
    // Reaching run() means something tried to execute the proposal directly; only the approval queue applies it.
    const v = object(input);
    throw new Error(`APPROVAL_REQUIRED:${name}:${String(v.ratePlanId)}`);
  },
});

export const YIELD_TOOL_RISKS = {
  listPriceBenchmark: "low",
  listYieldSuggestions: "low",
  proposeMarginChange: "medium",
  proposeDiscount: "medium",
} as const;

export function yieldTools(db: Db): AgentTool[] {
  return [
    {
      name: "listPriceBenchmark",
      description: "List the same-hotel rank, own sell price and best sell price for each rate plan and stay date. A DMC sees only its own position; the operator sees every publication.",
      risk: "low",
      input_schema: {
        type: "object",
        properties: {
          hotelId: { type: "string", format: "uuid" },
          from: { type: "string", format: "date" },
          to: { type: "string", format: "date" },
        },
        additionalProperties: false,
      },
      validate: input => {
        const v = object(input);
        allowedKeys(v, ["hotelId", "from", "to"]);
        if (v.hotelId !== undefined) uuid(v.hotelId);
        date(v.from); date(v.to);
      },
      run: async (input, ctx) => {
        await lock(db, ctx);
        const v = object(input);
        const benchmarks = await benchmarkHotelPrices(db, { agencyId: ctx.tenantId }, {
          hotelId: v.hotelId === undefined ? undefined : String(v.hotelId),
          from: date(v.from), to: date(v.to),
        });
        return json({ horizonDays: YIELD_LIMITS.horizonDays, benchmarks });
      },
    },
    {
      name: "listYieldSuggestions",
      description: "List discount suggestions for the DMC's own publications, each with the matching markup target. Every change must go through an approval.",
      risk: "low",
      input_schema: { type: "object", properties: {}, additionalProperties: false },
      validate: input => allowedKeys(object(input), []),
      run: async (_input, ctx) => {
        await lock(db, ctx);
        return json({ suggestions: await suggestYieldChanges(db, { agencyId: ctx.tenantId }) });
      },
    },
    proposal(db, "proposeMarginChange", "Propose a new markup percentage for one of the DMC's rate plans. A human must approve it.", 0, 1000),
    proposal(db, "proposeDiscount", "Propose a discount against the same-hotel best price. A human must approve it.", 0.01, 100),
  ];
}
