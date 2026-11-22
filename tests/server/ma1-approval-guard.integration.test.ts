// MA1 (#480): S1-206 / S1-207 tests first.
// S1-206: every AI agent action path that releases stock or moves money may only create a PROPOSAL.
// S1-207: the chat channel and the e-mail channel share one conversation record and both write
// audit entries that carry actor, channel and agent.
//
// Contract the implementation must provide:
//   server/ai/conversations.ts exports recordConversationTurn(db, {
//     agentId, tenantId, actor, channel: "chat" | "email", runId, text }) -> Promise<string>
//   It returns the conversation id. Two calls with the same (agentId, tenantId, actor) and different
//   channels return the SAME id, and each call writes one ai_audit row whose detail holds
//   { actor, channel, agent }.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
let pool: any;
let runId: string;
const tag = randomUUID().slice(0, 8);
const id = randomUUID();
const stubDb = { query: async () => ({ rows: [] }) } as any;

// Every path that would release live inventory or move money if it ran unguarded.
const SENSITIVE: Record<string, string[]> = {
  reservations: ["draftReply", "flagBooking", "changeBookingStatus"],
  accounting: ["draftReply", "requestRefund"],
  support: ["draftReply", "flagBooking"],
  operations: ["flagBooking", "changeBookingStatus"],
  "4desk": ["proposeFollowUp"],
  "4scout": ["proposeSearchAction"],
  "4yield": ["proposeMarginChange", "proposeDiscount"],
};

const PROPOSALS: Record<string, { name: string; input: Record<string, unknown> }> = {
  "4desk": { name: "proposeFollowUp", input: { booking_id: id, action: "call_guest" } },
  "4scout": { name: "proposeSearchAction", input: { action: "request_allotment", region_id: "MA1-region", check_in: "2026-12-01", reason: "demand" } },
  "4yield": { name: "proposeMarginChange", input: { ratePlanId: id, percent: 5, reason: "demand" } },
};

const fakeStore = (queued: any[], audit: any[]) => ({
  tokensUsedToday: async () => 0,
  startRun: async () => id,
  addUsage: async () => {},
  finishRun: async () => {},
  audit: async (entry: any) => { audit.push(entry); },
  enqueueApproval: async (a: any) => { queued.push(a); return id; },
});

const fakeModel = (name: string, input: Record<string, unknown>) => {
  let calls = 0;
  return {
    complete: async () => ++calls === 1
      ? { content: [{ type: "tool_use", id, name, input }], stopReason: "tool_use", inputTokens: 1, outputTokens: 1 }
      : { content: [{ type: "text", text: "queued" }], stopReason: "end_turn", inputTokens: 1, outputTokens: 1 },
  } as any;
};

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  await pool.query("DELETE FROM ai_conversations WHERE actor = $1", [`ma1-${tag}`]).catch(() => {});
  // ai_audit.run_id is a real foreign key, so the turn needs a run row.
  runId = (await pool.query("INSERT INTO ai_runs(agent_id, trigger, status, finished_at) VALUES ('owner-assistant','test','done',now()) RETURNING id")).rows[0].id;
});

after(async () => {
  if (!pool) return;
  await pool.query("DELETE FROM ai_conversations WHERE actor = $1", [`ma1-${tag}`]).catch(() => {});
});

test("S1-206a: every money or live-release action is non-low risk in every agent tool map", async () => {
  const { toolsForAgent } = await import("../../server/ai/agents/tools-map");
  const { deskTools } = await import("../../server/ai/tools/desk");
  const { scoutTools } = await import("../../server/ai/tools/scout");
  const all = (agent: string) => agent === "4desk" ? deskTools(stubDb) : agent === "4scout" ? scoutTools(stubDb) : toolsForAgent(agent as any, stubDb);
  for (const [agent, names] of Object.entries(SENSITIVE)) {
    const tools = all(agent);
    for (const name of names) {
      const tool = tools.find(t => t.name === name);
      assert.ok(tool, `${agent} must expose ${name}`);
      assert.notEqual(tool!.risk, "low", `${agent}.${name} must need a human approval`);
    }
  }
});

test("S1-206b: a proposal tool never executes; the runtime queues it instead", async () => {
  const { runAgent } = await import("../../server/ai/runtime");
  const { toolsForAgent } = await import("../../server/ai/agents/tools-map");
  const { deskTools } = await import("../../server/ai/tools/desk");
  const { scoutTools } = await import("../../server/ai/tools/scout");
  const all = (agent: string) => agent === "4desk" ? deskTools(stubDb) : agent === "4scout" ? scoutTools(stubDb) : toolsForAgent(agent as any, stubDb);
  for (const [agentId, spec] of Object.entries(PROPOSALS)) {
    const tool = all(agentId).find(t => t.name === spec.name)!;
    const queued: any[] = [], audit: any[] = [];
    const agent = { id: agentId, model: "m", system: "s", enabled: true, dailyTokenBudget: 1_000_000, tools: [tool] };
    const result = await runAgent({ store: fakeStore(queued, audit) as any, model: fakeModel(spec.name, spec.input) },
      agent as any, { tenantId: null, trigger: "test", prompt: "go" });
    assert.equal(result.status, "done");
    assert.equal(queued.length, 1, `${agentId}.${spec.name} must create exactly one approval`);
    assert.ok(queued[0].risk === "medium" || queued[0].risk === "high");
    assert.equal(audit.some(e => e.action === "tool.ran"), false, `${spec.name} must not run before approval`);
    await assert.rejects(tool.run(spec.input as any, { tenantId: null, runId: id, agentId } as any), /APPROVAL_REQUIRED|AGENT_LOCKED/,
      `${spec.name} must refuse a direct caller`);
  }
});

test("S1-207a: chat and e-mail turns share one conversation record", { skip }, async () => {
  const { recordConversationTurn } = await import("../../server/ai/conversations");
  const actor = `ma1-${tag}`;
  const chatId = await recordConversationTurn(pool, {
    agentId: "owner-assistant", tenantId: null, actor, channel: "chat", runId, text: "how is today?",
  });
  const mailId = await recordConversationTurn(pool, {
    agentId: "owner-assistant", tenantId: null, actor, channel: "email", runId, text: "booking question",
  });
  assert.equal(mailId, chatId, "both channels write to the same conversation");
  const row = (await pool.query("SELECT id, agent_id, actor FROM ai_conversations WHERE id = $1", [chatId])).rows[0];
  assert.equal(row.actor, actor);
  assert.equal(row.agent_id, "owner-assistant");
});

test("S1-207b: both channels write audit entries with actor, channel and agent", { skip }, async () => {
  const actor = `ma1-${tag}`;
  const { rows } = await pool.query(
    "SELECT detail FROM ai_audit WHERE action = 'conversation.turn' AND detail->>'actor' = $1 ORDER BY created_at", [actor]);
  const channels = rows.map((r: any) => r.detail.channel).sort();
  assert.deepEqual(channels, ["chat", "email"]);
  for (const r of rows) {
    assert.equal(r.detail.agent, "owner-assistant");
    assert.ok(r.detail.conversationId, "each turn points at its conversation");
  }
});
