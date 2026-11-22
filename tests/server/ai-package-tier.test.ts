// AIC2 (S1-218, S1-219): a DMC is billed the package fee only, and a run never exceeds the model tier the
// DMC allows. Contract for the implementation:
//   server/ai/tier.ts            modelTier(model), assertModelTier(model, maxTier), ModelTierExceededError
//   server/ai/package-invoice.ts buildDmcAiInvoice({ packageFeeEur, packageName? })
//   runtime.Agent.maxModelTier   optional per-tenant cap; absent/null means no cap
// A tier over the cap fails closed: no model call, the run ends failed with AI_MODEL_TIER_EXCEEDED.
import test from "node:test";
import assert from "node:assert/strict";
import type { ModelClient, ModelReply } from "../../server/ai/model";
import type { Agent, RunStore } from "../../server/ai/runtime";

const CAP = 2; // anthropic haiku=1, sonnet=2, opus=3

function memory(usedToday = 0) {
  const log: { action: string; detail: any }[] = [];
  let status = "", error: string | undefined, tokens = 0;
  const store: RunStore = {
    tokensUsedToday: async () => usedToday + tokens,
    startRun: async () => "run-1",
    addUsage: async (_r, i, o) => { tokens += i + o; },
    finishRun: async (_r, s, e) => { status = s; error = e; },
    audit: async e => { log.push({ action: e.action, detail: e.detail }); },
    enqueueApproval: async () => "ap-1",
  };
  return { store, log, get status() { return status; }, get error() { return error; } };
}

function scripted(replies: ModelReply[]): ModelClient & { calls: any[] } {
  const calls: any[] = [];
  return {
    calls,
    complete: async req => {
      calls.push(JSON.parse(JSON.stringify(req)));
      const reply = replies.shift();
      if (!reply) throw new Error("no scripted reply");
      return reply;
    },
  };
}

const say = (text = "ok"): ModelReply => ({
  content: [{ type: "text", text }], stopReason: "end_turn", inputTokens: 5, outputTokens: 5,
});

const agent = (over: Partial<Agent> & { maxModelTier?: number | null } = {}): Agent =>
  ({ id: "ops", model: "claude-sonnet-5-5", system: "s", enabled: true, dailyTokenBudget: 1000, tools: [], ...over });

test("S1-219a: model tiers are ordered and an allowed model runs on the model the agent names", async () => {
  const { modelTier } = await import("../../server/ai/tier");
  assert.ok(modelTier("claude-haiku-5") < modelTier("claude-sonnet-5-5"));
  assert.ok(modelTier("claude-sonnet-5-5") < modelTier("claude-opus-5"));
  assert.ok(modelTier("deepseek-chat") <= modelTier("claude-sonnet-5-5"));

  const { runAgent } = await import("../../server/ai/runtime");
  const m = memory(), model = scripted([say("hello")]);
  const result = await runAgent({ store: m.store, model }, agent({ maxModelTier: CAP }), { tenantId: "dmc-a", trigger: "test", prompt: "go" });
  assert.equal(result.status, "done");
  assert.equal(model.calls.length, 1);
  assert.equal(model.calls[0].model, "claude-sonnet-5-5", "the requested model is used, never swapped");
});

test("S1-219b: a model above the cap fails closed with no model call and the failure is recorded", async () => {
  const { runAgent } = await import("../../server/ai/runtime");
  const m = memory(), model = scripted([say("must not run")]);
  const result = await runAgent({ store: m.store, model }, agent({ model: "claude-opus-5", maxModelTier: CAP }),
    { tenantId: "dmc-a", trigger: "test", prompt: "go" });
  assert.equal(result.status, "failed");
  assert.equal(model.calls.length, 0, "no model call when the tier is over the cap");
  assert.equal(m.status, "failed");
  assert.match(String(m.error), /AI_MODEL_TIER_EXCEEDED/);
  assert.ok(m.log.some(e => e.action === "run.failed" && /AI_MODEL_TIER_EXCEEDED/.test(JSON.stringify(e.detail))),
    "the tier rejection is audited");
});

test("S1-219c: a model at the cap is allowed and no silent downgrade happens (haiku stays haiku)", async () => {
  const { runAgent } = await import("../../server/ai/runtime");
  const low = memory(), lowModel = scripted([say("hi")]);
  assert.equal((await runAgent({ store: low.store, model: lowModel }, agent({ model: "claude-haiku-5", maxModelTier: 1 }),
    { tenantId: "dmc-a", trigger: "test", prompt: "go" })).status, "done");
  assert.equal(lowModel.calls[0].model, "claude-haiku-5");

  const high = memory(), highModel = scripted([]);
  assert.equal((await runAgent({ store: high.store, model: highModel }, agent({ model: "claude-opus-5", maxModelTier: 1 }),
    { tenantId: "dmc-a", trigger: "test", prompt: "go" })).status, "failed");
  assert.equal(highModel.calls.length, 0, "the runtime does not fall back to a cheaper model");
});

test("S1-219d: an unknown model id cannot slip under a configured cap", async () => {
  const { assertModelTier } = await import("../../server/ai/tier");
  assert.throws(() => assertModelTier("mystery-model-9", CAP), /AI_MODEL_TIER_EXCEEDED/);
  assert.doesNotThrow(() => assertModelTier("mystery-model-9", null), "no cap configured means no tier gate");
});

test("S1-218a: a DMC AI invoice carries the package fee only, never usage, cost, model price or margin", async () => {
  const { buildDmcAiInvoice } = await import("../../server/ai/package-invoice");
  const invoice = buildDmcAiInvoice({ packageFeeEur: 149.5, packageName: "AI Pro" });
  assert.equal(invoice.currency, "EUR");
  assert.equal(invoice.lines.length, 1);
  assert.deepEqual(invoice.lines[0].kind, "package_fee");
  assert.equal(invoice.lines[0].amountEur, 149.5);
  assert.equal(invoice.totalEur, "149.50");
  assert.deepEqual(Object.keys(invoice).sort(), ["currency", "lines", "totalEur"]);
  assert.doesNotMatch(JSON.stringify(invoice), /cost|margin|token|model|usage|price/i);

  assert.throws(() => buildDmcAiInvoice({ packageFeeEur: -1 }), /INVALID_PACKAGE_FEE/);
  assert.throws(() => buildDmcAiInvoice({ packageFeeEur: Number.NaN }), /INVALID_PACKAGE_FEE/);
});
