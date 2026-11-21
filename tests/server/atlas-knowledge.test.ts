// 4ATLAS follow-up (#382) — red spec, step 1.
// Knowledge base + feedback log + /api/ai/inbox + 4ATLAS dispatch.
//
// Contracts this spec pins down (implemented in step 2):
//   server/ai/knowledge.ts  OPERATOR_RULES, scopeForTenant, rankKnowledge, knowledgeBlock, loadKnowledge, saveKnowledge
//   server/ai/feedback.ts   recordFeedback, recentFeedback, feedbackBlock
//   server/ai/inbox.ts      getInbox
//   server/ai/dispatch.ts   AGENT_TOPICS, chooseAgent, dispatchQuestion
//   server/migrations/099_ai_knowledge_feedback.sql
// No new package: ranking is pure keyword/tag matching, never an embedding call.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PLATFORM_AGENTS, TOOL_RISKS } from "../../server/ai/agents/registry";
import { DeepSeekClient, AnthropicClient } from "../../server/ai/model";
import type { ModelClient } from "../../server/ai/model";

const id = "11111111-1111-4111-8111-111111111111";
const root = process.cwd();

type Call = { sql: string; params: any[] };
/** Returns rows whose `__sql` marker is contained in the query; unmarked rows are always returned. */
function fakeDb(calls: Call[], rows: any[] = [{}]) {
  return {
    query: async (sql: string, params: any[] = []) => {
      calls.push({ sql, params });
      return { rows: rows.filter(r => r.__sql === undefined || sql.includes(r.__sql)) };
    },
  };
}

const entry = (over: Record<string, any> = {}) => ({
  id: id, scope: "operator", source: "owner_decision", ref: "OD-1",
  title: "Kredi limiti", body: "Kredi kullanımı %90'ı geçince sahibe uyarı gider.",
  tags: ["kredi", "limit"], active: true, ...over,
});

// --- Knowledge base ---------------------------------------------------------------------------------------

test("KB1: migration 099 creates ai_knowledge/ai_feedback and seeds the operator rules with refs", async () => {
  const sql = await readFile(path.join(root, "server/migrations/099_ai_knowledge_feedback.sql"), "utf8");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS ai_knowledge/, "ai_knowledge table is required");
  for (const column of ["scope", "source", "ref", "title", "body", "active"]) {
    assert.match(sql, new RegExp(`\\b${column}\\b`), `ai_knowledge needs ${column}`);
  }
  assert.match(sql, /scope\s+(text|varchar)[^;]*CHECK[^;]*operator/i, "scope is operator|dmc:<id>");
  assert.match(sql, /source[^;]*CHECK[^;]*(spec|owner_decision|note)/i, "source is spec|owner_decision|note");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS ai_feedback/, "ai_feedback table is required");
  assert.match(sql, /INSERT INTO ai_knowledge[\s\S]*'owner_decision'/, "owner decisions must be seeded");

  const { OPERATOR_RULES } = await import("../../server/ai/knowledge") as any;
  assert.ok(Array.isArray(OPERATOR_RULES) && OPERATOR_RULES.length >= 3, "at least three owner rules are seeded");
  for (const rule of OPERATOR_RULES) {
    assert.equal(rule.scope, "operator", "seeded rules are operator scope");
    assert.ok(["spec", "owner_decision", "note"].includes(rule.source), "seeded source is valid");
    assert.ok(rule.ref && rule.title && rule.body, "every seeded rule carries ref/title/body");
    assert.equal(rule.active, true);
  }
});

test("KB2: operator prompt carries the matching rules with refs, and ranking is pure keyword/tag matching", async () => {
  const { rankKnowledge, knowledgeBlock, loadKnowledge } = await import("../../server/ai/knowledge") as any;
  const entries = [
    entry({ ref: "OD-1", title: "Kredi limiti", body: "Kredi kullanımı %90'ı geçince uyarı.", tags: ["kredi"] }),
    entry({ ref: "OD-2", title: "Kontenjan", body: "Kontenjan 3'ün altına düşünce uyarı.", tags: ["kontenjan"] }),
    entry({ ref: "OD-3", title: "Para çıkışı", body: "Para çıkışı onay ister.", tags: ["onay"] }),
  ];
  const ranked = rankKnowledge(entries, "kredi limiti", { scope: "operator", limit: 2 });
  assert.equal(ranked[0].ref, "OD-1", "the credit rule ranks first for a credit question");
  assert.equal(typeof (ranked as any).then, "undefined", "ranking is synchronous: no embedding/network call");
  assert.equal(rankKnowledge(entries, "bilinmeyen konu", { scope: "operator" }).length, 0);

  const block = knowledgeBlock(ranked, 500);
  assert.match(block, /\[OD-1\]/, "knowledge is cited by ref");
  assert.match(block, /Kredi kullanımı/, "the rule body reaches the prompt");
  assert.ok(block.length <= 500, "the block is size-capped");

  const calls: Call[] = [];
  const db = fakeDb(calls, entries.map(e => ({ __sql: "FROM ai_knowledge", ...e })));
  const prompt = await loadKnowledge(db, { tenantId: null, query: "kredi", maxChars: 400 });
  assert.match(prompt, /\[OD-1\]/);
  assert.ok(prompt.length <= 400);
  const q = calls.find(c => /FROM ai_knowledge/.test(c.sql));
  assert.ok(q, "knowledge is read from ai_knowledge");
  assert.match(q!.sql, /active/);
  assert.deepEqual(q!.params, ["operator"], "an operator agent reads the operator scope only");
});

test("KB3: a DMC agent never reads the operator scope or another DMC's entries", async () => {
  const { loadKnowledge, rankKnowledge, scopeForTenant } = await import("../../server/ai/knowledge") as any;
  assert.equal(scopeForTenant(null), "operator");
  assert.equal(scopeForTenant("A"), "dmc:A");

  const entries = [
    entry({ ref: "OD-9", scope: "operator", body: "OPERATOR SECRET RULE" }),
    entry({ ref: "DA-1", scope: "dmc:A", body: "DMC A kuralı" }),
    entry({ ref: "DB-1", scope: "dmc:B", body: "DMC B kuralı" }),
  ];
  const ranked = rankKnowledge(entries, "kural", { scope: "dmc:A", limit: 10 });
  assert.deepEqual(ranked.map((r: any) => r.ref), ["DA-1"], "only the caller's DMC entries are ranked");

  const calls: Call[] = [];
  const db = fakeDb(calls, entries.map(e => ({ __sql: "FROM ai_knowledge", ...e })));
  const prompt = await loadKnowledge(db, { tenantId: "A", query: "kural", maxChars: 1000 });
  assert.match(prompt, /DMC A kuralı/);
  assert.ok(!prompt.includes("OPERATOR SECRET RULE"), "operator rules never reach a DMC prompt");
  assert.ok(!prompt.includes("DMC B kuralı"), "another DMC's rules never reach a DMC prompt");
  const q = calls.find(c => /FROM ai_knowledge/.test(c.sql))!;
  assert.deepEqual(q.params, ["dmc:A"], "the SQL scope is the caller's DMC, not operator");
});

test("KB4: knowledge edits are audited and a caller cannot write outside their scope", async () => {
  const { saveKnowledge } = await import("../../server/ai/knowledge") as any;
  const calls: Call[] = [];
  const db = fakeDb(calls, [{ __sql: "INSERT INTO ai_knowledge", id, scope: "dmc:A" }]);
  const saved = await saveKnowledge(db, {
    scope: "dmc:A", source: "note", ref: "N-1", title: "Not", body: "Yerel not", active: true,
  }, { userId: id, role: "master_agency", tenantId: "A" });
  assert.equal(saved.scope, "dmc:A");
  assert.ok(calls.some(c => /INSERT INTO ai_audit/.test(c.sql)), "every knowledge edit is audited");
  assert.match(calls.find(c => /INSERT INTO ai_audit/.test(c.sql))!.params.join(" "), /knowledge/i);

  await assert.rejects(
    saveKnowledge(fakeDb([]), { scope: "operator", source: "note", ref: "N-2", title: "x", body: "y", active: true },
      { userId: id, role: "master_agency", tenantId: "A" }),
    /SCOPE_FORBIDDEN/,
    "a DMC caller cannot write an operator rule",
  );
});

// --- Feedback log -----------------------------------------------------------------------------------------

test("KB5: approve and reject are logged automatically; edits through the same log; last N same-kind examples feed the prompt", async () => {
  const { recordFeedback, recentFeedback, feedbackBlock } = await import("../../server/ai/feedback") as any;
  const { decideApproval, registerApprovalHandler } = await import("../../server/ai/approvals") as any;
  registerApprovalHandler("kb5Action", async () => "ok");

  const approvalRow = {
    __sql: "FROM approval_queue", id, agent_id: "support", tenant_id: null, action: "kb5Action",
    payload: { reply: "draft" }, risk: "medium", required_approvals: 1, owner_only: false,
    state: "pending", expires_at: new Date(Date.now() + 3600_000).toISOString(),
  };
  const voteRow = { __sql: "approval_votes", n: 1 };

  const approveCalls: Call[] = [];
  await decideApproval(fakeDb(approveCalls, [approvalRow, voteRow]), id, id, "approve", { decidedBy: id });
  const approved = approveCalls.find(c => /INSERT INTO ai_feedback/.test(c.sql));
  assert.ok(approved, "an approval writes an ai_feedback row");
  assert.ok(approved!.params.includes("approve"), "the decision is approve");
  assert.ok(approved!.params.includes("support"), "the agent is recorded");

  const rejectRow = { ...approvalRow, state: "pending" };
  const rejectCalls: Call[] = [];
  await decideApproval(fakeDb(rejectCalls, [rejectRow, { __sql: "approval_votes", n: 0 }]), id, id, "reject", { decidedBy: id });
  const rejected = rejectCalls.find(c => /INSERT INTO ai_feedback/.test(c.sql));
  assert.ok(rejected, "a rejection writes an ai_feedback row");
  assert.ok(rejected!.params.includes("reject"));

  const editCalls: Call[] = [];
  await recordFeedback(fakeDb(editCalls), {
    agentId: "support", action: "draftReply", decision: "edit",
    before: "Merhaba", after: "Merhaba, sayın misafirimiz", note: "tone", decidedBy: id,
  });
  const edited = editCalls.find(c => /INSERT INTO ai_feedback/.test(c.sql));
  assert.ok(edited, "an edit writes an ai_feedback row");
  assert.ok(edited!.params.includes("edit"));

  const readCalls: Call[] = [];
  const rows = [
    { __sql: "FROM ai_feedback", decision: "approve", before: "a", after: null, note: null },
    { __sql: "FROM ai_feedback", decision: "approve", before: "b", after: null, note: null },
  ];
  const recent = await recentFeedback(fakeDb(readCalls, rows), { agentId: "support", decision: "approve", limit: 2 });
  assert.equal(recent.length, 2, "the last N same-kind decisions are returned");
  assert.match(readCalls[0].sql, /ORDER BY created_at DESC/, "newest feedback first");
  assert.deepEqual(readCalls[0].params.slice(-1), [2], "the limit is passed to SQL");

  const examples = feedbackBlock(recent, 300);
  assert.match(examples, /approved/);
  assert.ok(examples.length <= 300);
});

// --- Inbox ------------------------------------------------------------------------------------------------

test("KB6: GET /api/ai/inbox shape is { pendingApprovals[], criticalAlerts[], count } scoped to the caller", async () => {
  const { getInbox } = await import("../../server/ai/inbox") as any;
  const rows = [
    { __sql: "FROM approval_queue", id: "ap-operator", tenant_id: null, agent_id: "support", action: "draftReply", summary: "Owner draft", risk: "medium", owner_only: false },
    { __sql: "FROM approval_queue", id: "ap-dmc-a", tenant_id: "A", agent_id: "support", action: "draftReply", summary: "A draft", risk: "medium", owner_only: false },
    { __sql: "FROM owner_notifications", id: "n-credit-a", event_key: "credit:A:2026-11-21", summary: "Kredi kritik" },
  ];

  const operatorCalls: Call[] = [];
  const operator = await getInbox(fakeDb(operatorCalls, rows), { role: "system_admin", tenantId: null, userId: id });
  assert.deepEqual(Object.keys(operator).sort(), ["count", "criticalAlerts", "pendingApprovals"]);
  assert.deepEqual(operator.pendingApprovals.map((r: any) => r.id), ["ap-operator"], "the operator sees platform approvals only");
  assert.equal(operator.criticalAlerts.length, 1);
  assert.equal(operator.count, operator.pendingApprovals.length + operator.criticalAlerts.length);
  assert.ok(operatorCalls.some(c => /tenant_id IS NULL|tenant_id\s*=\s*\$1/.test(c.sql)));

  const dmcCalls: Call[] = [];
  const dmc = await getInbox(fakeDb(dmcCalls, rows), { role: "master_agency", tenantId: "A", userId: id });
  assert.deepEqual(dmc.pendingApprovals.map((r: any) => r.id), ["ap-dmc-a"], "a DMC sees its own approvals only");
  assert.deepEqual(dmc.criticalAlerts.map((r: any) => r.id), ["n-credit-a"], "a DMC sees its own credit alert only");
  assert.ok(dmcCalls.some(c => c.params.includes("A")), "the DMC tenant id is a query parameter");
  assert.ok(!dmcCalls.some(c => c.params.includes("ap-operator")), "no platform row id is used as a filter");
});

// --- 4ATLAS dispatch --------------------------------------------------------------------------------------

function captureModel(replies: any[], seen: any[] = []): ModelClient {
  let i = 0;
  return {
    complete: async (req: any) => {
      seen.push(req);
      const reply = replies[Math.min(i++, replies.length - 1)];
      return { content: reply.content, stopReason: "end_turn", inputTokens: 10, outputTokens: 5 };
    },
  };
}

const agentRow = (agent: string, enabled = true) => ({
  __sql: "FROM ai_agents", id: agent, enabled, model: "fake-model", daily_token_budget: 200000,
});

test("KB7: dispatch routes a covered topic to the agent, offers it read tools only, and names the agent in the answer", async () => {
  const { AGENT_TOPICS, chooseAgent, dispatchQuestion } = await import("../../server/ai/dispatch") as any;
  const topics = AGENT_TOPICS as Record<string, readonly string[]>;
  for (const agent of PLATFORM_AGENTS) assert.ok(topics[agent.id]?.length, `no topics for ${agent.id}`);
  assert.equal(chooseAgent("Bugünkü rezervasyonları göster"), "reservations");
  assert.equal(chooseAgent("DMC kredi limiti ne kadar dolu?"), "accounting");
  assert.equal(chooseAgent("Hava durumu nasıl?"), null);

  const seen: any[] = [];
  const model = captureModel([
    { content: [{ type: "tool_use", id: "t1", name: "listTodayBookings", input: {} }] },
    { content: [{ type: "text", text: "Bugün 3 rezervasyon var." }] },
  ], seen);
  const calls: Call[] = [];
  const db = fakeDb(calls, [agentRow("reservations"), { __sql: "INSERT INTO ai_runs", id }, { __sql: "FROM bookings", id }]);
  const result = await dispatchQuestion(db, "Bugünkü rezervasyonları göster", { model });
  assert.equal(result.covered, true);
  assert.equal(result.agent, "reservations");
  assert.equal(result.status, "done");
  assert.match(result.answer, /Reservations Agent/, "the answer names the agent");
  assert.match(result.answer, /3 rezervasyon/);

  assert.ok(seen.length >= 2, "the runtime took at least one tool turn");
  assert.match(seen[0].system, /You are Reservations Agent\./, "the agent's own prompt is used");
  const offered = seen[0].tools.map((t: any) => t.name);
  assert.ok(offered.length > 0);
  for (const name of offered) assert.equal(TOOL_RISKS[name as keyof typeof TOOL_RISKS], "low", `${name} must be read-only in dispatch`);
  assert.ok(!offered.includes("requestRefund") && !offered.includes("changeBookingStatus"), "mutation tools are never offered");
  assert.ok(calls.some(c => /INSERT INTO ai_runs/.test(c.sql)), "the dispatch is an audited run");
});

test("KB8: uncovered topic answers with no model call, disabled agent reports disabled, model failure fails for the right reason", async () => {
  const { dispatchQuestion } = await import("../../server/ai/dispatch") as any;
  let called = 0;
  const model: ModelClient = { complete: async () => { called++; return { content: [{ type: "text", text: "x" }], stopReason: "end_turn", inputTokens: 1, outputTokens: 1 }; } };

  const uncovered = await dispatchQuestion(fakeDb([]), "Hava durumu nasıl?", { model });
  assert.equal(uncovered.covered, false);
  assert.equal(uncovered.status, "uncovered");
  assert.equal(uncovered.answer, "");
  assert.equal(called, 0, "an uncovered topic never calls the model");

  const disabled = await dispatchQuestion(fakeDb([], [agentRow("reservations", false)]), "Bugünkü rezervasyonlar", { model });
  assert.equal(disabled.covered, true);
  assert.equal(disabled.agent, "reservations");
  assert.equal(disabled.status, "disabled");
  assert.equal(called, 0, "a disabled agent never calls the model");

  const broken: ModelClient = { complete: async () => { throw new Error("AI_NOT_CONFIGURED"); } };
  const failed = await dispatchQuestion(fakeDb([], [agentRow("reservations"), { __sql: "INSERT INTO ai_runs", id }]), "Bugünkü rezervasyonlar", { model: broken });
  assert.equal(failed.status, "failed");
  assert.match(String(failed.error), /AI_NOT_CONFIGURED/, "the provider failure is carried, not swallowed");
});

test("KB9: dispatch behaves the same on DeepSeek and Anthropic", async () => {
  const { dispatchQuestion } = await import("../../server/ai/dispatch") as any;
  const anthropicReply = (text: string) => ({ content: [{ type: "text", text }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 5 } });
  const deepseekReply = (text: string) => ({ choices: [{ finish_reason: "stop", message: { role: "assistant", content: text } }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
  const fetchFor = (reply: () => any) => (async () => ({ ok: true, status: 200, json: async () => reply() })) as unknown as typeof fetch;

  const anthropic = new AnthropicClient("sk-ant-test", fetchFor(() => anthropicReply("Yarın 2 rezervasyon var.")));
  const deepseek = new DeepSeekClient({ apiKey: "sk-deepseek-test", fetchImpl: fetchFor(() => deepseekReply("Yarın 2 rezervasyon var.")) });

  const a = await dispatchQuestion(fakeDb([], [agentRow("reservations"), { __sql: "INSERT INTO ai_runs", id }]), "Yarınki rezervasyonlar", { model: anthropic });
  const d = await dispatchQuestion(fakeDb([], [agentRow("reservations"), { __sql: "INSERT INTO ai_runs", id }]), "Yarınki rezervasyonlar", { model: deepseek });
  assert.equal(a.agent, "reservations");
  assert.equal(d.agent, "reservations");
  assert.equal(a.status, "done");
  assert.equal(d.status, "done");
  assert.match(a.answer, /Reservations Agent/);
  assert.match(d.answer, /Reservations Agent/);
  assert.equal(a.answer.replace(/\s+/g, " "), d.answer.replace(/\s+/g, " "), "provider changes nothing the user sees");
});

test("KB10: no new package is added for knowledge, feedback, inbox or dispatch", async () => {
  const pkg = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
  assert.deepEqual(Object.keys(pkg.dependencies).sort(), ["express", "pdfkit", "pg"]);
  for (const file of ["knowledge.ts", "feedback.ts", "inbox.ts", "dispatch.ts"]) {
    const source = await readFile(path.join(root, "server/ai", file), "utf8");
    const bareImports = [...source.matchAll(/from\s+"([^"]+)"/g)].map(m => m[1]).filter(s => !s.startsWith("."));
    assert.deepEqual(bareImports, [], `${file} must not import a package`);
  }
});

