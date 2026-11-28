import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runAgent } from "../../server/ai/runtime";
import type { Agent, AgentTool, RunStore } from "../../server/ai/runtime";
import type { ModelClient, ModelReply } from "../../server/ai/model";
import { toolsForAgent } from "../../server/ai/agents/tools-map";

const bookingId = "11111111-1111-4111-8111-111111111111";
const toolCtx = { tenantId: null, agentId: "accounting", runId: bookingId };

function memory(usedToday = 0) {
  const log: string[] = [], queued: any[] = []; let status = "", tokens = 0;
  const store: RunStore = {
    tokensUsedToday: async () => usedToday + tokens, startRun: async () => "run-1",
    addUsage: async (_r, i, o) => { tokens += i + o; }, finishRun: async (_r, s) => { status = s; },
    audit: async e => { log.push(e.action); }, enqueueApproval: async a => { queued.push(a); return "ap-" + queued.length; }
  };
  return { store, log, queued, get status() { return status; } };
}
const scripted = (replies: ModelReply[]): ModelClient & { calls: any[] } => {
  const calls: any[] = [];
  return { calls, complete: async req => { calls.push(JSON.parse(JSON.stringify(req))); const r = replies.shift(); if (!r) throw new Error("no reply"); return r; } };
};
const say = (text: string): ModelReply => ({ content: [{ type: "text", text }], stopReason: "end_turn", inputTokens: 10, outputTokens: 10 });
const use = (...calls: string[]): ModelReply => ({
  content: calls.map(name => ({ type: "tool_use" as const, id: "tu_" + name, name, input: {} })),
  stopReason: "tool_use", inputTokens: 10, outputTokens: 10
});
const tool = (name: string, risk: AgentTool["risk"], ran: string[], over: Partial<AgentTool> = {}): AgentTool => ({
  name, description: name, input_schema: { type: "object" }, risk,
  run: async () => { ran.push(name); return "ok"; }, ...over
});
const agent = (tools: AgentTool[]): Agent => ({ id: "accounting", model: "m", system: "s", enabled: true, dailyTokenBudget: 1000, tools });

test("S1-204a a loss-making action is queued owner-only and the model is told it loses the owner money", async () => {
  const ran: string[] = [], m = memory();
  const model = scripted([use("requestRefund"), say("Owner onayı bekleniyor")]);
  const refund = tool("requestRefund", "high", ran, {
    amountEur: () => 900,
    ownerOnly: () => true,
    summarize: () => "Refund 900 EUR"
  });
  const r = await runAgent({ store: m.store, model }, agent([refund]), { tenantId: null, trigger: "test", prompt: "refund 900" });
  assert.equal(r.status, "done");
  assert.deepEqual(ran, [], "a loss-making action is never executed by the agent");
  assert.equal(m.queued.length, 1);
  assert.equal(m.queued[0].ownerOnly, true, "the approval is owner-only");
  const result = String(model.calls[1].messages.at(-1).content[0].content);
  assert.match(result, /QUEUED_FOR_HUMAN_APPROVAL/);
  assert.match(result, /WARNING/i, "the model must receive a warning to relay to the owner");
  assert.match(result, /loss/i, "the warning must name the loss");
  assert.match(result, /owner/i, "the warning must say only the owner may approve");
});

test("S1-204a a mutating action that is not owner-only gets no loss warning", async () => {
  const ran: string[] = [], m = memory();
  const model = scripted([use("flagBooking"), say("kuyrukta")]);
  const flag = tool("flagBooking", "medium", ran, { ownerOnly: () => false });
  await runAgent({ store: m.store, model }, agent([flag]), { tenantId: null, trigger: "test", prompt: "flag" });
  const result = String(model.calls[1].messages.at(-1).content[0].content);
  assert.match(result, /QUEUED_FOR_HUMAN_APPROVAL/);
  assert.doesNotMatch(result, /loss/i);
});

test("S1-206a a go-live and a financial action are queued, never executed without approval", async () => {
  const ran: string[] = [], m = memory();
  const model = scripted([use("goLive", "requestRefund"), say("Onay gerekiyor")]);
  const goLive = tool("goLive", "high", ran);
  const refund = tool("requestRefund", "high", ran, { amountEur: () => 500, summarize: () => "Refund 500 EUR" });
  const r = await runAgent({ store: m.store, model }, agent([goLive, refund]), { tenantId: null, trigger: "test", prompt: "publish and refund" });
  assert.equal(r.status, "done");
  assert.deepEqual(ran, [], "neither the go-live nor the money-out action may run");
  assert.deepEqual(r.approvals, ["ap-1", "ap-2"]);
  const results = model.calls[1].messages.at(-1).content as any[];
  assert.equal(results.length, 2);
  for (const block of results) {
    assert.match(String(block.content), /QUEUED_FOR_HUMAN_APPROVAL/, "the agent is told the action waits for approval");
    assert.doesNotMatch(String(block.content), /^ok$/, "no tool result is a successful execution");
  }
});

test("S1-206b the financial and booking-status tools refuse direct execution without approval", async () => {
  const db = { query: async () => ({ rows: [] }) } as any;
  const refund = toolsForAgent("accounting", db).find(t => t.name === "requestRefund");
  assert.ok(refund, "accounting has the refund tool");
  await assert.rejects(refund!.run({ bookingId, amount: 10, currency: "EUR", reason: "test" }, toolCtx), /APPROVAL_REQUIRED/);
  const status = toolsForAgent("operations", db).find(t => t.name === "changeBookingStatus");
  assert.ok(status, "operations can request a booking status change");
  await assert.rejects(status!.run({ bookingId, status: "cancelled", reason: "test" }, toolCtx), /APPROVAL_REQUIRED/);
});

test("S1-205c the critical threshold sweep is scheduled by the API worker", async () => {
  const alerts: any = await import("../../server/ai/alerts");
  assert.equal(typeof alerts.startCriticalThresholdWorker, "function", "the sweep needs a worker entry point");
  const app = readFileSync(new URL("../../server/app.ts", import.meta.url), "utf8");
  const startup = app.slice(app.indexOf("app.listen("));
  assert.match(startup, /startCriticalThresholdWorker\(\)/, "the API start-up must start the sweep");

  const realSetInterval = globalThis.setInterval;
  let timers = 0;
  globalThis.setInterval = ((..._args: Parameters<typeof setInterval>) => { timers++; return { unref() {} } as any; }) as typeof setInterval;
  const prev = process.env.AI_WORKER;
  process.env.AI_WORKER = "off";
  try {
    alerts.startCriticalThresholdWorker(1000);
    assert.equal(timers, 0, "AI_WORKER=off keeps the sweep off");
  } finally {
    globalThis.setInterval = realSetInterval;
    if (prev === undefined) delete process.env.AI_WORKER; else process.env.AI_WORKER = prev;
  }
});
