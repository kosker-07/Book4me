import test from "node:test";
import assert from "node:assert/strict";
import { platformTools } from "../../server/ai/tools/platform";
import { TOOL_RISKS, makePlatformAgent } from "../../server/ai/agents/registry";
import { atlasActionClass } from "../../server/ai/atlas-policy";
import { runAgent } from "../../server/ai/runtime";
import type { AgentTool, RunStore } from "../../server/ai/runtime";
import type { ModelClient } from "../../server/ai/model";

const id = "11111111-1111-4111-8111-111111111111";
const ctx = { tenantId: null, agentId: "owner-assistant", runId: id };

type Call = { sql: string; params: any[] };
function fakeDb(calls: Call[], rows: any[] = [{}]) {
  return { query: async (sql: string, params: any[] = []) => { calls.push({ sql, params }); return { rows: rows.filter(r => r.__sql === undefined || sql.includes(r.__sql)) }; } };
}
const emptyDb = (calls: Call[] = []) => fakeDb(calls, []);

const readTools = ["listTodayBookings", "listDmcCredit", "listCriticalAllotment", "getFinanceSummary"];

test("MA1-A: the owner's read tools exist, are low risk, and refuse a DMC tenant scope", async () => {
  const calls: Call[] = [];
  const tools = platformTools(emptyDb(calls));
  for (const name of readTools) {
    const tool = tools.find(t => t.name === name);
    assert.ok(tool, `missing read tool ${name}`);
    assert.equal(tool!.risk, "low", `${name} must be read-only`);
    assert.equal(TOOL_RISKS[name as keyof typeof TOOL_RISKS], "low");
    await assert.rejects(tool!.run({}, { ...ctx, tenantId: id }), /PLATFORM_ONLY/);
  }
  // The owner assistant gets all of them, plus only the policy-decided K1-K3 actions.
  const owner = makePlatformAgent("owner-assistant", { enabled: true, model: "m", dailyTokenBudget: 1 }, tools);
  assert.ok(owner.tools.every(t => t.risk === "low" || atlasActionClass(t.name) !== null));
  for (const name of readTools) assert.ok(owner.tools.some(t => t.name === name));
});

test("MA1-B: today's bookings, credit per DMC, critical allotment and finance summary read real columns", async () => {
  const calls: Call[] = [];
  const tools = platformTools(fakeDb(calls));
  const run = async (name: string, input: any) => {
    calls.length = 0;
    const out = JSON.parse(await tools.find(t => t.name === name)!.run(input, ctx));
    return { out, sql: calls.map(c => c.sql).join("\n") };
  };

  const today = await run("listTodayBookings", {});
  assert.match(today.sql, /FROM bookings/);
  assert.match(today.sql, /CURRENT_DATE|now\(\)/);
  assert.ok(Array.isArray(today.out.bookings), "today's bookings must be returned as rows");

  const credit = await run("listDmcCredit", {});
  assert.match(credit.sql, /credit_limit_eur/);
  assert.match(credit.sql, /parent_agency_id/);
  assert.ok(Array.isArray(credit.out.agencies));

  const allot = await run("listCriticalAllotment", { threshold: 3 });
  assert.match(allot.sql, /inventory_daily/);
  assert.match(allot.sql, /allotment/);
  assert.match(allot.sql, /reserved/);
  assert.ok(Array.isArray(allot.out.ratePlans));

  const fin = await run("getFinanceSummary", {});
  assert.match(fin.sql, /bookings/);
  assert.match(fin.sql, /ledger_entries/);
  assert.match(fin.sql, /ai_cost/);
  assert.equal(typeof fin.out.revenueEur, "string");
  assert.equal(typeof fin.out.aiCostEur, "string");
});

test("MA1-C: a loss-making action is proposed, never executed, and is queued for the owner only", async () => {
  const ran: string[] = [], queued: any[] = [];
  const store: RunStore = {
    tokensUsedToday: async () => 0, startRun: async () => id,
    addUsage: async () => {}, finishRun: async () => {}, audit: async () => {},
    enqueueApproval: async a => { queued.push(a); return id; },
  };
  let calls = 0;
  const model: ModelClient = { complete: async () => ++calls === 1
    ? { content: [{ type: "tool_use", id, name: "requestRefund", input: { bookingId: id, amount: 900 } }], stopReason: "tool_use", inputTokens: 1, outputTokens: 1 }
    : { content: [{ type: "text", text: "Queued for owner" }], stopReason: "end_turn", inputTokens: 1, outputTokens: 1 } };
  const refund: AgentTool = {
    name: "requestRefund", description: "refund", input_schema: { type: "object" }, risk: "high",
    amountEur: (i: any) => i.amount, summarize: (i: any) => `Refund ${i.amount} EUR`,
    ownerOnly: async () => true,
    run: async () => { ran.push("refund"); return "executed"; },
  };
  const before = await runAgent({ store, model }, makePlatformAgent("accounting", { enabled: true, model: "m", dailyTokenBudget: 1000 }, [refund]), { tenantId: null, trigger: "test", prompt: "refund" });
  assert.equal(before.status, "done");
  assert.deepEqual(ran, [], "loss-making action must never run before approval");
  assert.equal(queued.length, 1);
  assert.equal(queued[0].ownerOnly, true, "loss-making approval is owner-only");

  const { approverAllowed, decideApproval } = await import("../../server/ai/approvals");
  assert.equal(approverAllowed({ owner_only: true }, "system_admin"), true);
  assert.equal(approverAllowed({ owner_only: true }, "back_office"), false);
  assert.equal(approverAllowed({ owner_only: false }, "back_office"), true);
  const db = fakeDb([], [{ __sql: "FROM approval_queue", id, owner_only: true }]);
  await assert.rejects(decideApproval(db, id, id, "approve", { role: "back_office", decidedBy: id }), /NOT_OWNER/);
});

test("MA1-D: credit or allotment under threshold raises one panel alert and one e-mail", async () => {
  const prev = process.env.OWNER_EMAIL;
  process.env.OWNER_EMAIL = "owner@bed4book.com";
  try {
    const calls: Call[] = [];
    const db = fakeDb(calls, [{ __sql: "FROM agencies", agency_id: id, name: "DMC A", credit_limit_eur: "1000", open_eur: "980", used_ratio: "0.98" }]);
    const { checkCriticalThresholds } = await import("../../server/ai/alerts");
    const first = await checkCriticalThresholds(db, { now: new Date("2026-11-20T09:00:00Z"), creditRatio: 0.9, allotmentMin: 3 });
    assert.ok(first.alerts.length > 0, "a 98% credit usage must raise an alert");
    const sql = calls.map(c => c.sql).join("\n");
    assert.match(sql, /INSERT INTO owner_notifications/, "panel alert must be stored");
    assert.match(sql, /kind/, "panel alert kind is required");
    assert.match(sql, /INSERT INTO email_outbox/, "the alert must also send the owner e-mail");
    assert.match(calls.map(c => c.params.join(",")).join("\n"), /owner@bed4book\.com/);

    calls.length = 0;
    const second = await checkCriticalThresholds(db, { now: new Date("2026-11-20T09:30:00Z"), creditRatio: 0.9, allotmentMin: 3 });
    assert.equal(second.alerts.length, 0, "the same breach must not alert twice in a day");
  } finally { if (prev === undefined) delete process.env.OWNER_EMAIL; else process.env.OWNER_EMAIL = prev; }
});

test("MA1-E: every model call books tokens plus EUR cost on the operator-only expense line", async () => {
  const calls: Call[] = [];
  const db = fakeDb(calls, [{ __sql: "INSERT INTO ledger_entries", id: "e1" }, { __sql: "RETURNING id", id: "run-1" }]);
  const { pgRunStore } = await import("../../server/ai/store");
  const { aiCostEur } = await import("../../server/ai/cost");
  await pgRunStore(db as any).addUsage("run-1", 1200, 400);

  const cost = aiCostEur("claude-sonnet-5-5", 1200, 400);
  assert.ok(cost > 0, "EURO cost must be computed from tokens");
  assert.ok(aiCostEur("claude-sonnet-5-5", 0, 1000) > aiCostEur("claude-sonnet-5-5", 1000, 0), "output tokens cost more than input");
  assert.ok(aiCostEur("some-unknown-model", 1000, 1000) > 0, "unknown model falls back to a default price");

  const entry = calls.find(c => /INSERT INTO ledger_entries/.test(c.sql));
  assert.ok(entry, "cost must be booked as a ledger entry on the operator book");
  assert.match(entry!.sql, /book_owner_id/);
  assert.ok(entry!.params.includes(null), "operator book is book_owner_id NULL");
  assert.ok(entry!.params.includes("ai_cost"), "the entry kind must be ai_cost");

  const lines = calls.filter(c => /INSERT INTO ledger_lines/.test(c.sql));
  assert.ok(lines.length >= 2, "a ledger entry needs balanced lines");
  const booked = lines.flatMap(l => l.params.map(Number)).filter(n => Number.isFinite(n));
  assert.ok(booked.some(n => Math.abs(n - cost) < 1e-6), "the booked amount must equal the model cost");

  const { listAiCosts } = await import("../../server/ai/cost");
  await assert.rejects(listAiCosts(db, { tenantId: id }), /OPERATOR_ONLY/);
  calls.length = 0;
  await listAiCosts(db, { tenantId: null, from: "2026-11-01", to: "2026-11-30" });
  const read = calls.map(c => c.sql).join("\n");
  assert.match(read, /kind\s*=\s*'ai_cost'/);
  assert.match(read, /book_owner_id IS NULL/);
});

test("MA1-F: model id comes from AI_MODEL and keeps a safe default", async () => {
  const { resolveModelId, DEFAULT_MODEL } = await import("../../server/ai/model");
  assert.equal(DEFAULT_MODEL, "claude-sonnet-5-5");
  assert.equal(resolveModelId({ AI_MODEL: "claude-test-1" }), "claude-test-1");
  assert.equal(resolveModelId({}), DEFAULT_MODEL);
  assert.equal(resolveModelId({ AI_MODEL: "   " }), DEFAULT_MODEL);
  const prev = process.env.AI_MODEL;
  process.env.AI_MODEL = "claude-env-2";
  try { assert.equal(resolveModelId(), "claude-env-2"); } finally { if (prev === undefined) delete process.env.AI_MODEL; else process.env.AI_MODEL = prev; }
});

test("MA1-G: the runtime prices every call with the model that was called, not the Claude default", async () => {
  const booked: { input: number; output: number; model?: string }[] = [];
  const store: RunStore = {
    tokensUsedToday: async () => 0, startRun: async () => id,
    addUsage: async (_runId, input, output, model) => { booked.push({ input, output, model }); },
    finishRun: async () => {}, audit: async () => {}, enqueueApproval: async () => id,
  };
  const model: ModelClient = { complete: async () => ({ content: [{ type: "text", text: "ok" }], stopReason: "end_turn", inputTokens: 7, outputTokens: 3 }) };
  await runAgent({ store, model }, makePlatformAgent("owner-assistant", { enabled: true, model: "deepseek-chat", dailyTokenBudget: 1000 }, []), { tenantId: null, trigger: "test", prompt: "hi" });
  assert.equal(booked.length, 1);
  assert.equal(booked[0].model, "deepseek-chat", "addUsage must receive the model the runtime actually called");
  assert.equal(booked[0].input, 7);
  assert.equal(booked[0].output, 3);
});

test("MA1-H: on DeepSeek without AI_MODEL the cost is the DeepSeek price, not the Claude Sonnet price", async () => {
  const saved = { AI_MODEL: process.env.AI_MODEL, AI_PROVIDER: process.env.AI_PROVIDER, DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY, ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY };
  delete process.env.AI_MODEL;
  delete process.env.ANTHROPIC_API_KEY;
  process.env.AI_PROVIDER = "deepseek";
  process.env.DEEPSEEK_API_KEY = "sk-test";
  try {
    const calls: Call[] = [];
    const db = fakeDb(calls, [{ __sql: "INSERT INTO ledger_entries", id: "e1" }]);
    const { pgRunStore } = await import("../../server/ai/store");
    const { aiCostEur } = await import("../../server/ai/cost");
    // The agent row may still name a Claude model while the operator runs on DeepSeek: the provider decides the price.
    await pgRunStore(db as any).addUsage("run-1", 1_000_000, 0, "claude-sonnet-5-5");
    const debit = calls.filter(c => /INSERT INTO ledger_lines/.test(c.sql)).map(c => Number(c.params[1])).find(n => n > 0);
    assert.ok(debit !== undefined, "the cost must be booked");
    assert.ok(Math.abs(debit! - aiCostEur("deepseek-chat", 1_000_000, 0)) < 1e-9, "a DeepSeek run bills the DeepSeek price");
    assert.ok(Math.abs(debit! - 0.25) < 1e-9, `expected 0.25 EUR per million input tokens, got ${debit}`);
    calls.length = 0;
    await pgRunStore(db as any).addUsage("run-1", 0, 1_000_000, "deepseek-reasoner");
    const out = calls.filter(c => /INSERT INTO ledger_lines/.test(c.sql)).map(c => Number(c.params[1])).find(n => n > 0);
    assert.ok(Math.abs(out! - 2.2) < 1e-9, "a deepseek-reasoner run bills the reasoner price");
  } finally {
    for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
});

test("MA1-K: an ai_cost entry debits expense and credits ai_provider_payable, never platform revenue", async () => {
  const calls: Call[] = [];
  const db = fakeDb(calls, [{ __sql: "INSERT INTO ledger_entries", id: "e1" }]);
  const { pgRunStore } = await import("../../server/ai/store");
  await pgRunStore(db as any).addUsage("run-1", 1200, 400, "claude-sonnet-5-5");

  const lines = calls.filter(c => /INSERT INTO ledger_lines/.test(c.sql));
  assert.equal(lines.length, 2, "the cost entry has exactly two lines and balances");
  const debit = lines.find(l => /'expense'/.test(l.sql));
  const credit = lines.find(l => /ai_provider_payable/.test(l.sql));
  assert.ok(debit, "AI spend is an expense on the operator book");
  assert.ok(credit, "the offset is owed to the AI provider, not earned revenue");
  assert.equal(Number(debit!.params[1]), Number(credit!.params[1]), "the entry balances");
  assert.match(credit!.sql, /'ai_provider_payable', NULL/, "ai_provider_payable is a platform-level kind: no agency id");
  assert.match(debit!.sql, /'expense', NULL/, "expense is a platform-level kind: no agency id");

  const revenue = calls.filter(c => c.params.some(p => p === "platform_revenue") || /platform_revenue/.test(c.sql));
  assert.equal(revenue.length, 0, "an ai_cost entry must leave the platform_revenue balance unchanged");
});

test("MA1-L: migration 091 admits ai_provider_payable as a platform-level kind and keeps platform_revenue", async () => {
  const { readFileSync } = await import("node:fs");
  const sql = readFileSync("server/migrations/091_ai_cost_line.sql", "utf8");
  const kindCheck = sql.match(/party_kind IN \(([^)]*)\)/);
  assert.ok(kindCheck, "091 must set the party_kind check");
  for (const kind of ["dmc", "sub", "platform_revenue", "expense", "ai_provider_payable"]) {
    assert.ok(kindCheck![1].includes(`'${kind}'`), `091 keeps the ${kind} party kind`);
  }
  const scope = sql.match(/party_kind IN \(([^)]*)\) THEN party_agency_id IS NULL/);
  assert.ok(scope, "091 must scope platform-level kinds to a NULL agency");
  assert.ok(scope![1].includes("'ai_provider_payable'"), "ai_provider_payable lines carry no agency id");
  assert.match(sql, /ai_cost[^\n]*(credit|credits)[^\n]*ai_provider_payable/i, "the header states the credit side");
  assert.match(sql, /never[^\n]*platform_revenue/i, "the header forbids platform revenue for an ai_cost entry");
});

test("MA1-I: the AI cost migration is reserved as 091 (088 belongs to Hotelbeds #309)", async () => {
  const { existsSync, readFileSync } = await import("node:fs");
  assert.equal(existsSync("server/migrations/088_ai_cost_line.sql"), false, "088 is reserved for #309 Hotelbeds");
  const sql = readFileSync("server/migrations/091_ai_cost_line.sql", "utf8");
  assert.match(sql, /091/, "the file name number belongs in the header");
  assert.match(sql, /088[^\n]*(reserved|Hotelbeds|#309)/i, "the header must write the reservation");
  assert.match(sql, /ai_cost/);
});

test("MA1-J: M93 guards the owner-only approval check", async () => {
  const { readFileSync } = await import("node:fs");
  const m93 = (await import("../../infra/mutations/M93.mjs")).default;
  assert.equal(m93.id, "M93");
  assert.ok(m93.edits.some(([file]: string[]) => file === "server/ai/approvals.ts"), "M93 must edit the owner-only check");
  const source = readFileSync("server/ai/approvals.ts", "utf8");
  for (const [, find, replace] of m93.edits) {
    assert.ok(source.includes(find), "every M93 find string must still match approvals.ts");
    assert.notEqual(find, replace);
  }
  const baseline = JSON.parse(readFileSync("tests/ci/ci3-baseline.json", "utf8"));
  assert.ok(baseline.some((m: { id: string }) => m.id === "M93"), "M93 must be frozen in the CI-3 baseline");
});

test("S1-204 only the owner may approve a money-out action: a back-office approver is refused and writes no vote", async () => {
  const { approverAllowed, decideApproval } = await import("../../server/ai/approvals");
  assert.equal(approverAllowed({ owner_only: true }, "system_admin"), true);
  assert.equal(approverAllowed({ owner_only: true }, "back_office"), false, "a back-office approver must not pass an owner-only check");
  assert.equal(approverAllowed({ owner_only: true }, undefined), false, "a missing role is not the owner");
  assert.equal(approverAllowed({ owner_only: false }, "back_office"), true, "shared approvals stay open to the back office");

  const calls: Call[] = [];
  const approval = {
    id, agent_id: "owner-assistant", tenant_id: null, action: "margin.change", payload: {},
    risk: "high", required_approvals: 1, owner_only: true, state: "pending",
    expires_at: new Date(Date.now() + 3_600_000),
  };
  const db = fakeDb(calls, [approval]);
  await assert.rejects(
    () => decideApproval(db, id, "back-office-user", "approve", { role: "back_office" }),
    /NOT_OWNER/,
    "a back-office approver must not approve an owner-only action",
  );
  assert.equal(calls.filter(c => /INSERT INTO approval_votes/.test(c.sql)).length, 0, "a refused vote writes nothing");
});

test("MA1-T21: the back office cannot reject an owner-only item either — no vote, the row stays pending", async () => {
  const { decideApproval } = await import("../../server/ai/approvals");
  const calls: Call[] = [];
  const approval = {
    id, agent_id: "owner-assistant", tenant_id: null, action: "payout.execute", payload: {},
    risk: "high", required_approvals: 1, owner_only: true, state: "pending",
    expires_at: new Date(Date.now() + 3_600_000),
  };
  const db = fakeDb(calls, [{ ...approval, __sql: "FROM approval_queue" }, { __sql: "count(*)", n: 0 }]);
  await assert.rejects(
    () => decideApproval(db, id, "back-office-user", "reject", { role: "back_office" }),
    /NOT_OWNER/,
    "a back-office approver must not reject an owner-only action",
  );
  assert.equal(calls.filter(c => /INSERT INTO approval_votes/.test(c.sql)).length, 0, "a refused rejection writes no vote");
  assert.equal(calls.filter(c => /UPDATE approval_queue SET state = 'rejected'/.test(c.sql)).length, 0, "an owner-only item stays pending after a refused rejection");
});

test("MA1-T22: the owner (system_admin) can still reject an owner-only item", async () => {
  const { decideApproval } = await import("../../server/ai/approvals");
  const calls: Call[] = [];
  const approval = {
    id, agent_id: "owner-assistant", tenant_id: null, action: "payout.execute", payload: {},
    risk: "high", required_approvals: 1, owner_only: true, state: "pending",
    expires_at: new Date(Date.now() + 3_600_000),
  };
  const db = fakeDb(calls, [{ ...approval, __sql: "FROM approval_queue" }, { __sql: "count(*)", n: 0 }]);
  const result = await decideApproval(db, id, "owner-user", "reject", { role: "system_admin" });
  assert.equal(result?.state, "rejected", "the owner's rejection must close the item");
  const votes = calls.filter(c => /INSERT INTO approval_votes/.test(c.sql));
  assert.equal(votes.length, 1, "the owner's rejection writes exactly one vote");
  assert.ok(votes[0].params.includes("reject"), "the vote records the rejection");
  assert.ok(calls.some(c => /UPDATE approval_queue SET state = 'rejected'/.test(c.sql)), "the row becomes rejected");
});

test("MA1-T23: a policy decision cannot bypass the owner-only guard on the row it reads", async () => {
  const { decideApproval } = await import("../../server/ai/approvals");
  const calls: Call[] = [];
  const approval = {
    id, agent_id: "owner-assistant", tenant_id: null, action: "payout.execute", payload: {},
    risk: "high", required_approvals: 1, owner_only: true, state: "pending",
    expires_at: new Date(Date.now() + 3_600_000),
  };
  const db = fakeDb(calls, [{ ...approval, __sql: "FROM approval_queue" }, { __sql: "count(*)", n: 0 }]);
  await assert.rejects(
    () => decideApproval(db, id, "policy:test-policy", "approve", { policyId: "22222222-2222-4222-8222-222222222222" }),
    /NOT_OWNER/,
    "a policy decision must not auto-approve an owner-only row even when no role is supplied",
  );
  assert.equal(calls.filter(c => /INSERT INTO approval_votes/.test(c.sql)).length, 0, "a refused policy decision writes no vote");
  assert.equal(calls.filter(c => /UPDATE approval_queue SET state = 'approved'/.test(c.sql)).length, 0, "an owner-only item stays pending after a refused policy decision");
});
