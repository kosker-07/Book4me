// S2 A3a T08: the four operator commands ATLAS may raise for the owner from a direct session.
// Every one is medium risk, so the runtime never runs it: the approval row is the unit of work and the
// owner-command path decides it. Money, credit and ledger actions are deliberately absent.
import type { AgentTool } from "../runtime";
import type { Db } from "../store";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const uuid = (value: unknown): string => {
  if (typeof value !== "string" || !UUID.test(value)) throw new Error("INVALID_UUID");
  return value;
};
const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("INVALID_INPUT");
  return value as Record<string, unknown>;
};
const allowedKeys = (v: Record<string, unknown>, keys: string[]): void => {
  if (Object.keys(v).some(k => !keys.includes(k))) throw new Error("INVALID_INPUT");
};
const scope = (value: unknown): "market" | "distribution" | "both" => {
  if (value === undefined) return "both";
  if (value !== "market" && value !== "distribution" && value !== "both") throw new Error("INVALID_SCOPE");
  return value;
};
const positiveInt = (value: unknown): number => {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) throw new Error("INVALID_INPUT");
  return value;
};

const neverRuns = async (): Promise<string> => { throw new Error("APPROVAL_REQUIRED"); };

const saleTool = (name: "closeDmcForSale" | "openDmcForSale"): AgentTool => ({
  name,
  description: name === "closeDmcForSale"
    ? "Close a DMC for sale in the owner's marketplace (stop its products and BED4BOOK distribution)."
    : "Open a DMC for sale in the owner's marketplace again.",
  risk: "medium",
  input_schema: {
    type: "object",
    properties: {
      agencyId: { type: "string", format: "uuid" },
      scope: { type: "string", enum: ["market", "distribution", "both"] },
    },
    required: ["agencyId"],
    additionalProperties: false,
  },
  validate: input => {
    const v = object(input);
    allowedKeys(v, ["agencyId", "scope"]);
    uuid(v.agencyId); scope(v.scope);
  },
  summarize: input => {
    const v = input as Record<string, unknown>;
    return `${name} ${String(v.agencyId)} (${scope(v.scope)})`;
  },
  run: neverRuns,
});

export function atlasCommandTools(_db: Db): AgentTool[] {
  return [
    saleTool("closeDmcForSale"),
    saleTool("openDmcForSale"),
    {
      name: "setQueryLimits",
      description: "Set a DMC's hourly and daily query limits.",
      risk: "medium",
      input_schema: {
        type: "object",
        properties: {
          agencyId: { type: "string", format: "uuid" },
          limits: {
            type: "object",
            properties: { perHour: { type: "integer", minimum: 1 }, perDay: { type: "integer", minimum: 1 } },
            required: ["perHour", "perDay"],
            additionalProperties: false,
          },
        },
        required: ["agencyId", "limits"],
        additionalProperties: false,
      },
      validate: input => {
        const v = object(input);
        allowedKeys(v, ["agencyId", "limits"]);
        uuid(v.agencyId);
        const limits = object(v.limits);
        allowedKeys(limits, ["perHour", "perDay"]);
        positiveInt(limits.perHour); positiveInt(limits.perDay);
      },
      summarize: input => {
        const v = input as Record<string, any>;
        return `setQueryLimits ${String(v.agencyId)}: ${String(v.limits?.perHour)}/hour and ${String(v.limits?.perDay)}/day`;
      },
      run: neverRuns,
    },
    {
      name: "proposeMarginChange",
      description: "Set the margin percent a DMC's sale row for a rate plan carries.",
      risk: "medium",
      input_schema: {
        type: "object",
        properties: {
          agencyId: { type: "string", format: "uuid" },
          ratePlanId: { type: "string", format: "uuid" },
          percent: { type: "number", minimum: 0, maximum: 1000 },
          reason: { type: "string", maxLength: 500 },
        },
        required: ["agencyId", "ratePlanId", "percent"],
        additionalProperties: false,
      },
      validate: input => {
        const v = object(input);
        allowedKeys(v, ["agencyId", "ratePlanId", "percent", "reason"]);
        uuid(v.agencyId); uuid(v.ratePlanId);
        if (typeof v.percent !== "number" || !Number.isFinite(v.percent) || v.percent < 0 || v.percent > 1000) throw new Error("INVALID_PERCENT");
        if (v.reason !== undefined && (typeof v.reason !== "string" || v.reason.length > 500)) throw new Error("INVALID_INPUT");
      },
      summarize: input => {
        const v = input as Record<string, unknown>;
        return `proposeMarginChange ${String(v.percent)}% on rate plan ${String(v.ratePlanId)}`;
      },
      run: neverRuns,
    },
  ];
}
