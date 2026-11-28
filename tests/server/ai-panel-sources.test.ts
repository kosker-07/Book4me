// S1-194 (#654): a panel answer must link the records it actually read. The link is built from the tool
// result, never from the model's prose, so the assistant cannot invent one.
// S1-196 is UI-only (covered by tests/e2e/ai-center-grid.e2e.mjs, Codex-L lane).
// S1-197 privacy is covered by tests/server/ai5-assistant-isolation.integration.test.ts on open PR #522.
import test from "node:test";
import assert from "node:assert/strict";
import { runAgent } from "../../server/ai/runtime";
import type { Agent, AgentTool, RunStore } from "../../server/ai/runtime";
import type { ModelClient, ModelReply } from "../../server/ai/model";

const BOOKING = "11111111-1111-4111-8111-111111111111";
const HREF = "/?page=booking-detail&id=" + BOOKING;

// The contract step 3 implements: a tool may say which records its output came from.
type SourceTool = AgentTool & { sources?: (input: any, output: string) => Array<{ type: string; id: string }> };

function memory(): RunStore {
  return {
    tokensUsedToday: async () => 0,
    startRun: async () => "run-1",
    addUsage: async () => {},
    finishRun: async () => {},
    audit: async () => {},
    enqueueApproval: async a => "ap-" + a.action,
  };
}
const scripted = (replies: ModelReply[]): ModelClient => ({
  complete: async () => replies.shift() ?? { content: [{ type: "text", text: "" }], stopReason: "end_turn", inputTokens: 1, outputTokens: 1 },
});
const say = (text: string): ModelReply => ({ content: [{ type: "text", text }], stopReason: "end_turn", inputTokens: 1, outputTokens: 1 });
const use = (name: string, input: any): ModelReply => ({ content: [{ type: "tool_use", id: "tu_" + name, name, input }], stopReason: "tool_use", inputTokens: 1, outputTokens: 1 });
const agent = (tools: AgentTool[]): Agent => ({ id: "owner-assistant", model: "m", system: "s", enabled: true, dailyTokenBudget: 1000, tools });

const getBooking: SourceTool = {
  name: "getBooking",
  description: "getBooking",
  input_schema: { type: "object" },
  risk: "low",
  run: async (_input, ctx) => (ctx.runId === "run-1" ? JSON.stringify({ id: BOOKING }) : ""),
  sources: (_input, output) => (output.includes("NOT_FOUND") ? [] : [{ type: "booking", id: BOOKING }]),
};

test("S1-194a: an answer that read a booking carries the booking's source link", async () => {
  const r = await runAgent({ store: memory(), model: scripted([use("getBooking", { bookingId: BOOKING }), say("The booking is confirmed.")]) },
    agent([getBooking as AgentTool]), { tenantId: null, trigger: "owner_question", prompt: "How is this booking?" });
  assert.equal(r.status, "done");
  assert.deepEqual((r as any).sources, [{ type: "booking", id: BOOKING, href: HREF }]);
});

test("S1-194b: a run that read no record returns no sources", async () => {
  const r = await runAgent({ store: memory(), model: scripted([say("I have no record for that.")]) },
    agent([getBooking as AgentTool]), { tenantId: null, trigger: "owner_question", prompt: "Anything?" });
  assert.deepEqual((r as any).sources, []);
});

test("S1-194c: a record the tool did not find is not a source", async () => {
  const missing: SourceTool = { ...getBooking, run: async () => JSON.stringify({ error: "NOT_FOUND" }) };
  const r = await runAgent({ store: memory(), model: scripted([use("getBooking", { bookingId: BOOKING }), say("Not found.")]) },
    agent([missing as AgentTool]), { tenantId: null, trigger: "owner_question", prompt: "Where is it?" });
  assert.deepEqual((r as any).sources, [], "a failed read must not yield a link");
});

test("S1-194d: a link written in the model's prose never becomes a source", async () => {
  const r = await runAgent({ store: memory(), model: scripted([use("getBooking", { bookingId: BOOKING }), say("See https://evil.example/booking")]) },
    agent([getBooking as AgentTool]), { tenantId: null, trigger: "owner_question", prompt: "Show it" });
  assert.deepEqual((r as any).sources, [{ type: "booking", id: BOOKING, href: HREF }], "only the read record is a source");
});
