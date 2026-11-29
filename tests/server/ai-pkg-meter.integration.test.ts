// S2 A1/A2 (#1198) acceptance tests: per-DMC AI package, usage meter, monthly quota, and the DMC-facing
// usage view. The DMC must never see provider cost or the platform margin, and a spent quota must stop
// the model call without touching booking, voucher or document paths.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { issueSession } from "../../server/security";
import { pgRunStore } from "../../server/ai/store";
import { runAgent } from "../../server/ai/runtime";
import { routedAgentModel } from "../../server/ai/router";
import {
  quotaExceeded, recordAiUsage, usedPct, readAiPackage, listAiUsage, monthlyTokens,
  monthlyQuotaGate, reserveMonthlyQuotaForTenant, releaseMonthlyQuota,
} from "../../server/ai/package";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "ai-pkg-meter-integration-secret-32-chars";

let db: Pool, server: any, base: string;
let admin: string, bo: string, dmc: string, sub: string;
let masterId: string, childId: string, adminId: string;

const req = async (path: string, token: string, method = "GET", body?: unknown) => {
  const r = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", "x-requested-with": "bed4book", authorization: "Bearer " + token },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await r.text();
  return { status: r.status, body: raw ? JSON.parse(raw) : null };
};

const packageBody = {
  enabled: true, package: "standard", allowedAgents: ["4desk", "4scout"],
  monthlyQuota: 1000, maxTier: "standard", price: { amount: 120, currency: "EUR" },
};

before(async () => {
  if (skip) return;
  db = new Pool({ connectionString: url });
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + server.address().port;
});
after(async () => { if (skip) return; await new Promise<void>(r => server.close(() => r())); await db.end(); });

beforeEach(async () => {
  if (skip) return;
  await db.query("TRUNCATE agencies,users,ai_runs,ai_audit,approval_queue,ai_packages,ai_usage_records,ai_quota_alerts,ai_monthly_reservations,audit_logs CASCADE");
  masterId = randomUUID(); childId = randomUUID();
  const ids = { admin: randomUUID(), bo: randomUUID(), dmc: randomUUID(), sub: randomUUID() };
  adminId = ids.admin;
  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'A package DMC','master')", [masterId]);
  await db.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,'A sub-agency','sub',$2)", [childId, masterId]);
  for (const [id, role, agency] of [
    [ids.admin, "system_admin", null], [ids.bo, "back_office", null],
    [ids.dmc, "master_agency", masterId], [ids.sub, "sub_agency", childId]] as const) {
    await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x',$3,$4)",
      [id, id + "@test.local", role, agency]);
  }
  const token = (id: string, role: any, agencyId: string | null) =>
    issueSession({ sub: id, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  admin = token(ids.admin, "system_admin", null); bo = token(ids.bo, "back_office", null);
  dmc = token(ids.dmc, "master_agency", masterId); sub = token(ids.sub, "sub_agency", childId);
  await db.query("INSERT INTO ai_agents(id,name,function_name,model,enabled) VALUES('4desk','4Desk','desk','claude-sonnet-5-5',true) ON CONFLICT (id) DO UPDATE SET enabled=true");
});

/** Polls until the late reply's usage row is stored, so the assertions read committed rows. */
const waitFor = async <T>(check: () => Promise<T | null>, ms = 2000): Promise<T> => {
  const deadline = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > deadline) throw new Error("timed out waiting for the stored row");
    await new Promise(resolve => setTimeout(resolve, 10));
  }
};

const runRow = async (agencyId: string | null, tokensIn: number, tokensOut: number) => {
  const row = (await db.query(
    "INSERT INTO ai_runs(agent_id,tenant_id,trigger,input_tokens,output_tokens) VALUES('4desk',$1,'test',$2,$3) RETURNING id",
    [agencyId, tokensIn, tokensOut])).rows[0];
  return row.id as string;
};

test("A1-T01 package write: exact shape, operator only, others 404", { skip }, async () => {
  const ok = await req(`/api/operator/ai/dmcs/${masterId}`, admin, "PUT", packageBody);
  assert.equal(ok.status, 200);
  assert.deepEqual(Object.keys(ok.body).sort(), ["agencyId", "allowedAgents", "enabled", "maxTier", "monthlyQuota", "package", "price", "usedPct"].sort());
  assert.equal(ok.body.enabled, true);
  assert.deepEqual(ok.body.allowedAgents, ["4desk", "4scout"]);
  assert.deepEqual(ok.body.price, { amount: 120, currency: "EUR" });

  assert.equal((await req(`/api/operator/ai/dmcs/${masterId}`, bo, "PUT", packageBody)).status, 404);
  assert.equal((await req(`/api/operator/ai/dmcs/${masterId}`, dmc, "PUT", packageBody)).status, 404);
  assert.equal((await req(`/api/operator/ai/dmcs/${masterId}`, admin, "PUT", {})).status, 400);
});

test("A1-T02 invalid settings answer 400 INVALID_AI_SETTING", { skip }, async () => {
  for (const body of [
    { monthlyQuota: -1 },
    { allowedAgents: ["4desk", 7] },
    { maxTier: "platinum" },
    { enabled: "yes" },
  ]) {
    const r = await req(`/api/operator/ai/dmcs/${masterId}`, admin, "PUT", body);
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.equal(r.body.error, "INVALID_AI_SETTING");
  }
});

test("A1-T03 a failed audit write rolls the package change back", { skip }, async () => {
  assert.equal((await req(`/api/operator/ai/dmcs/${masterId}`, admin, "PUT", packageBody)).status, 200);
  await db.query(
    "CREATE OR REPLACE FUNCTION ai_pkg_audit_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'audit down'; END $$");
  await db.query("CREATE TRIGGER ai_pkg_audit_fail BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION ai_pkg_audit_fail()");
  try {
    const failed = await req(`/api/operator/ai/dmcs/${masterId}`, admin, "PUT", { enabled: false, monthlyQuota: 7 });
    assert.equal(failed.status, 500);
  } finally {
    await db.query("DROP TRIGGER IF EXISTS ai_pkg_audit_fail ON audit_logs");
    await db.query("DROP FUNCTION IF EXISTS ai_pkg_audit_fail()");
  }
  // The package write and its audit are one unit: no audit, no change.
  const saved = await readAiPackage(db, masterId);
  assert.equal(saved?.enabled, true);
  assert.equal(saved?.monthlyQuota, 1000);
  // The same write lands once the audit path is healthy again.
  assert.equal((await req(`/api/operator/ai/dmcs/${masterId}`, admin, "PUT", { enabled: false, monthlyQuota: 7 })).status, 200);
  assert.equal((await readAiPackage(db, masterId))?.monthlyQuota, 7);
});

test("A1-AC03 package round-trips through the operator list", { skip }, async () => {
  await req(`/api/operator/ai/dmcs/${masterId}`, admin, "PUT", packageBody);
  const saved = await readAiPackage(db, masterId);
  assert.equal(saved?.package, "standard");
  assert.equal(saved?.monthlyQuota, 1000);
  assert.equal(saved?.maxTier, "standard");
  assert.deepEqual(saved?.allowedAgents, ["4desk", "4scout"]);
  const list = await req("/api/operator/ai/dmcs", admin);
  assert.equal(list.status, 200);
  const row = list.body.items.find((item: any) => item.agencyId === masterId);
  assert.equal(row.enabled, true);
  assert.equal(row.price.amount, 120);
});

test("A1-AC04 a DMC without an AI package loses AI only: 404 on AI, product routes still answer", { skip }, async () => {
  assert.equal((await req("/api/agency/ai/usage", dmc)).status, 404);
  assert.equal((await req("/api/agency/ai/usage", sub)).status, 404);
  // Booking list and hotel search are outside the AI gate and must keep answering for the same DMC.
  const bookings = await req("/api/agency/bookings", sub);
  assert.equal(bookings.status, 200);
  assert.equal((await req("/api/agency/hotels", sub)).status, 200);
});

test("A2-T02 usage is grouped per agent with tokens and billable, never per-tenant from a sibling", { skip }, async () => {
  await req(`/api/operator/ai/dmcs/${masterId}`, admin, "PUT", packageBody);
  await recordAiUsage(db, { agencyId: masterId, agentId: "4desk", job: "quote", provider: "anthropic", model: "claude-sonnet-5-5", tokensIn: 100, tokensOut: 40, costEur: 0.001, billableEur: 0.02, status: "done", idempotencyKey: "k1" });
  await recordAiUsage(db, { agencyId: masterId, agentId: "4scout", job: "scan", provider: "anthropic", model: "claude-sonnet-5-5", tokensIn: 10, tokensOut: 5, costEur: 0.0001, billableEur: 0.001, status: "done", idempotencyKey: "k2" });
  const rows = await listAiUsage(db, { agencyId: masterId });
  assert.equal(rows.length, 2);
  const desk = rows.find(r => r.agent === "4desk")!;
  assert.equal(desk.runs, 1);
  assert.equal(desk.tokensIn, 100);
  assert.equal(desk.tokensOut, 40);

  const dmcView = await req("/api/agency/ai/usage", dmc);
  assert.equal(dmcView.status, 200);
  assert.equal(dmcView.body.rows.length, 2);
  // A sibling sub-agency with no package sees nothing, not the parent's rows.
  assert.equal((await req("/api/agency/ai/usage", sub)).status, 404);
});

test("A2-T03 a spent quota stops the run before any model call", { skip }, async () => {
  await req(`/api/operator/ai/dmcs/${masterId}`, admin, "PUT", { enabled: true, monthlyQuota: 100, price: { amount: 10 } });
  await recordAiUsage(db, { agencyId: masterId, agentId: "4desk", job: "quote", provider: "anthropic", model: "claude-sonnet-5-5", tokensIn: 80, tokensOut: 20, costEur: null, billableEur: 10, status: "done", idempotencyKey: "spend-all" });
  assert.equal(await quotaExceeded(db, masterId), true);

  let calls = 0;
  const model = { complete: async () => { calls++; throw new Error("provider must not be called"); } };
  const agent = { id: "4desk", model: "claude-sonnet-5-5", system: "", enabled: true, dailyTokenBudget: 100000, tools: [] };
  const result = await runAgent({ store: pgRunStore(db), model, quota: () => quotaExceeded(db, masterId) },
    agent, { tenantId: masterId, trigger: "test", prompt: "hello" });
  assert.equal(calls, 0);
  assert.equal(result.status, "quota_exceeded");
  assert.equal(result.error, "AI_QUOTA_EXCEEDED");
  const stored = (await db.query("SELECT status FROM ai_runs WHERE id = $1", [result.runId])).rows[0];
  assert.equal(stored.status, "quota_exceeded");
});

test("A2-T03b an open quota still lets the agent run", { skip }, async () => {
  await req(`/api/operator/ai/dmcs/${masterId}`, admin, "PUT", { enabled: true, monthlyQuota: 1000 });
  await recordAiUsage(db, { agencyId: masterId, agentId: "4desk", job: "quote", provider: "anthropic", model: "claude-sonnet-5-5", tokensIn: 100, tokensOut: 0, costEur: null, billableEur: null, status: "done", idempotencyKey: "half" });
  let calls = 0;
  const model = { complete: async () => { calls++; return { content: [{ type: "text" as const, text: "hi" }], inputTokens: 5, outputTokens: 1, model: "claude-sonnet-5-5" }; } };
  const agent = { id: "4desk", model: "claude-sonnet-5-5", system: "", enabled: true, dailyTokenBudget: 100000, tools: [] };
  const result = await runAgent({ store: pgRunStore(db), model, quota: () => quotaExceeded(db, masterId) },
    agent, { tenantId: masterId, trigger: "test", prompt: "hello" });
  assert.equal(calls, 1);
  assert.equal(result.status, "done");
});

test("A2-T04 a retried meter write is not counted twice", { skip }, async () => {
  const usage = { agencyId: masterId, agentId: "4desk", job: "quote", provider: "anthropic", model: "claude-sonnet-5-5", tokensIn: 10, tokensOut: 2, costEur: 0.001, billableEur: 0.002, status: "done" as const, idempotencyKey: "retry-key" };
  assert.equal((await recordAiUsage(db, usage)).duplicate, false);
  const again = await recordAiUsage(db, usage);
  assert.equal(again.duplicate, true);
  const count = (await db.query("SELECT count(*)::int AS n FROM ai_usage_records WHERE idempotency_key = 'retry-key'")).rows[0].n;
  assert.equal(count, 1);
});

test("A2-T04b a retried call through the real store is counted once", { skip }, async () => {
  const runId = await runRow(masterId, 0, 0);
  const store = pgRunStore(db);
  // The same logical call (same stable callNo) is written twice: a provider reply retried by the caller.
  await store.addUsage(runId, 100, 20, "claude-sonnet-5-5", 1);
  await store.addUsage(runId, 100, 20, "claude-sonnet-5-5", 1);
  const calls = (await db.query(
    "SELECT call_no, tokens_in, tokens_out FROM ai_usage_records WHERE run_id = $1 AND call_no IS NOT NULL ORDER BY call_no",
    [runId])).rows;
  assert.equal(calls.length, 1, "a retried call writes one usage row");
  assert.equal(calls[0].call_no, 1);
  const run = (await db.query("SELECT input_tokens, output_tokens FROM ai_runs WHERE id = $1", [runId])).rows[0];
  assert.equal(Number(run.input_tokens), 100, "the run token total counts the call once");
  assert.equal(Number(run.output_tokens), 20);
  const entries = (await db.query(
    "SELECT count(*)::int AS n FROM ledger_entries WHERE kind = 'ai_cost' AND description LIKE '%' || $1::text || '%'",
    [runId])).rows[0].n;
  assert.equal(entries, 1, "a retried call pays the provider once");
});

test("A2-T04c a router fallback and its late reply take their own call numbers", { skip }, async () => {
  const runId = await runRow(masterId, 0, 0);
  const store = pgRunStore(db);
  let release: ((reply: Response) => void) | null = null;
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  const routed = routedAgentModel(db, {
    timeoutMs: 20,
    env: { DEEPSEEK_API_KEY: "sk-ds-join-test", ANTHROPIC_API_KEY: "sk-an-join-test" },
    // deepseek (tier 1) answers only after its timeout; anthropic (tier 2) is the fallback and answers at once.
    fetchImpl: (async (url: any) => {
      if (String(url).includes("deepseek")) return new Promise<Response>(resolve => { release = resolve; });
      return json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 11, output_tokens: 4 } });
    }) as typeof fetch,
    onLateUsage: a => store.addUsage(runId, a.inputTokens ?? 0, a.outputTokens ?? 0, a.model, a.callNo, a.provider),
  });
  const request = { model: "4desk", system: "s", messages: [{ role: "user" as const, content: "hi" }], tools: [], maxTokens: 16 };
  const reply = await routed.model.complete(request);
  assert.equal(reply.provider, "anthropic");
  assert.equal(reply.callNo, 2, "the fallback is its own call, never a replay of the timed-out attempt");
  await store.addUsage(runId, reply.inputTokens, reply.outputTokens, reply.model, reply.callNo, reply.provider);
  release!(json({ choices: [{ message: { content: "late" } }], usage: { prompt_tokens: 7, completion_tokens: 3 } }));
  // The late deepseek reply keeps the number its attempt was given (1) and is written after call 2 already landed.
  await waitFor(async () => {
    const row = (await db.query(
      "SELECT count(*)::int AS n FROM ai_usage_records WHERE run_id = $1 AND call_no IS NOT NULL", [runId])).rows[0];
    return row.n === 2 ? row : null;
  });
  const rows = (await db.query(
    "SELECT call_no, provider, tokens_in, tokens_out FROM ai_usage_records WHERE run_id = $1 AND call_no IS NOT NULL ORDER BY call_no",
    [runId])).rows;
  assert.deepEqual(rows.map(r => [r.call_no, r.provider]), [[1, "deepseek"], [2, "anthropic"]],
    "each provider call has its own number and its own provider; neither is dropped as a replay");
  assert.deepEqual(rows.map(r => [Number(r.tokens_in), Number(r.tokens_out)]), [[7, 3], [11, 4]]);
  const entries = (await db.query(
    "SELECT count(*)::int AS n FROM ledger_entries WHERE kind = 'ai_cost' AND description LIKE '%' || $1::text || '%'",
    [runId])).rows[0].n;
  assert.equal(entries, 2, "both provider calls are paid once");
  // The next model call continues the numbering: a step-based number would repeat call 2 here.
  const second = await routed.model.complete(request);
  assert.ok(second.callNo! > reply.callNo!, "the next call takes a fresh number");
});

test("A2-T05 a failed provider call is metered as failed with unknown tokens left null", { skip }, async () => {
  const runId = await runRow(masterId, 0, 0);
  const store = pgRunStore(db);
  await store.finishRun(runId, "failed", "AI_PROVIDER_500");
  await store.finishRun(runId, "failed", "AI_PROVIDER_500");
  const rows = (await db.query("SELECT status, tokens_in, tokens_out FROM ai_usage_records WHERE agency_id = $1", [masterId])).rows;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, "failed");
  assert.equal(rows[0].tokens_in, null);
  assert.equal(rows[0].tokens_out, null);
});

test("A2-T06 a reported zero is kept as zero, an unreported count stays null", { skip }, async () => {
  const runId = await runRow(masterId, 0, 0);
  await pgRunStore(db).addUsage(runId, 0, 0, "claude-sonnet-5-5", 1);
  const known = (await db.query("SELECT tokens_in, tokens_out FROM ai_usage_records WHERE idempotency_key LIKE 'run:' || $1::text || ':call:%'", [runId])).rows[0];
  assert.equal(known.tokens_in, "0");
  assert.equal(known.tokens_out, "0");

  const failedRun = await runRow(masterId, 0, 0);
  await pgRunStore(db).finishRun(failedRun, "failed", "AI_PROVIDER_TIMEOUT");
  const unknown = (await db.query("SELECT tokens_in FROM ai_usage_records WHERE idempotency_key = 'run:' || $1::text || ':result'", [failedRun])).rows[0];
  assert.equal(unknown.tokens_in, null);
});

test("A2-T06b a provider report of zero tokens on a failed run stays zero", { skip }, async () => {
  const runId = await runRow(masterId, 0, 0);
  await pgRunStore(db).addUsage(runId, 0, 0, "claude-sonnet-5-5", 1);
  await pgRunStore(db).finishRun(runId, "failed", "AI_STREAM_CUT");
  const rows = (await db.query("SELECT tokens_in, call_no FROM ai_usage_records WHERE run_id = $1 ORDER BY id", [runId])).rows;
  // The call row is the report and keeps the known zero; the result row is a marker and does not repeat it.
  assert.deepEqual(rows.map(r => r.tokens_in), ["0", null]);
  assert.equal(rows[0].call_no, 1);
  assert.equal(rows[1].call_no, null);
});

test("A2-T07 a platform run meters its call under the platform owner", { skip }, async () => {
  const ownerId = (await db.query(
    `INSERT INTO agencies(name,type,parent_agency_id,active,is_platform_owner)
     SELECT 'BED4BOOK','master',NULL,true,true WHERE NOT EXISTS (SELECT 1 FROM agencies WHERE is_platform_owner)
     RETURNING id`)).rows[0].id;
  // A platform (ATLAS) run has no tenant: the platform owner pays for it, so its meter must see the call.
  const runId = await runRow(null, 0, 0);
  await pgRunStore(db).addUsage(runId, 40, 10, "claude-sonnet-5-5", 1);
  const call = (await db.query("SELECT agency_id, tokens_in, tokens_out FROM ai_usage_records WHERE run_id = $1 AND call_no IS NOT NULL", [runId])).rows[0];
  assert.equal(call.agency_id, ownerId);
  assert.equal(await monthlyTokens(db, ownerId), 50);
});

test("A2-T08 a failed run after two calls counts the calls only, never the run total twice", { skip }, async () => {
  const runId = await runRow(masterId, 0, 0);
  const store = pgRunStore(db);
  await store.addUsage(runId, 100, 20, "claude-sonnet-5-5", 1);
  await store.addUsage(runId, 50, 10, "deepseek-chat", 2);
  await store.finishRun(runId, "failed", "AI_PROVIDER_500");
  const rows = (await db.query("SELECT tokens_in, tokens_out, model, provider, call_no FROM ai_usage_records WHERE run_id = $1 ORDER BY id", [runId])).rows;
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.slice(0, 2).map(r => [Number(r.tokens_in), Number(r.tokens_out)]), [[100, 20], [50, 10]]);
  assert.deepEqual(rows.slice(0, 2).map(r => r.call_no), [1, 2]);
  // The result row is a marker: no tokens (the call rows hold them) and the last model the run actually called.
  assert.equal(rows[2].tokens_in, null);
  assert.equal(rows[2].tokens_out, null);
  assert.equal(rows[2].model, "deepseek-chat");
  assert.equal(rows[2].provider, "deepseek");
  const total = (await db.query("SELECT SUM(tokens_in + tokens_out)::int AS n FROM ai_usage_records WHERE run_id = $1", [runId])).rows[0].n;
  assert.equal(total, 180);
});

test("A2-T09 five parallel runs with room for one call reserve the month once, one provider call", { skip }, async () => {
  // Room for exactly one call: who gets it is decided by the reservation, not by five runs reading the
  // same remaining allowance. The metered call is 6 tokens, so the month still has 94 after it.
  await req(`/api/operator/ai/dmcs/${masterId}`, admin, "PUT", { enabled: true, monthlyQuota: 100 });
  let calls = 0, attempts = 0;
  let openGate: () => void = () => {};
  const allAttempted = new Promise<void>(r => { openGate = r; });
  // Hold the one granted provider call until all five runs have asked for the month, so the race is real.
  const gate = {
    reserve: async (tenantId: string | null, runId: string, callNo: number) => {
      const hold = await reserveMonthlyQuotaForTenant(db, tenantId, runId, callNo);
      if (++attempts === 5) openGate();
      return hold;
    },
    release: (runId: string) => releaseMonthlyQuota(db, runId),
  };
  const model = { complete: async () => {
    calls++;
    await allAttempted;
    return { content: [{ type: "text" as const, text: "ok" }], inputTokens: 5, outputTokens: 1, model: "claude-sonnet-5-5" };
  } };
  const agent = { id: "4desk", model: "claude-sonnet-5-5", system: "", enabled: true, dailyTokenBudget: 100000, tools: [] };
  const results = await Promise.all(Array.from({ length: 5 }, () =>
    runAgent({ store: pgRunStore(db), model, quota: () => quotaExceeded(db, masterId), quotaReservations: gate },
      agent, { tenantId: masterId, trigger: "test", prompt: "hello" })));
  assert.equal(calls, 1, "only the run that holds the reservation reaches the provider");
  assert.equal(results.filter(r => r.status === "done").length, 1);
  assert.equal(results.filter(r => r.status === "quota_exceeded").length, 4);
  const rows = (await db.query("SELECT state, budget, spent FROM ai_monthly_reservations WHERE agency_id = $1", [masterId])).rows;
  assert.equal(rows.length, 1, "the stopped runs reserve nothing");
  assert.equal(rows[0].state, "released", "a settled call gives the rest of its hold back");
  assert.equal(Number(rows[0].spent), 6);
});

test("A2-T10 a failed run releases its reservation so the next run can spend the month", { skip }, async () => {
  await req(`/api/operator/ai/dmcs/${masterId}`, admin, "PUT", { enabled: true, monthlyQuota: 100 });
  const agent = { id: "4desk", model: "claude-sonnet-5-5", system: "", enabled: true, dailyTokenBudget: 100000, tools: [] };
  const boom = { complete: async () => { throw new Error("AI_PROVIDER_500"); } };
  const failed = await runAgent({ store: pgRunStore(db), model: boom, quota: () => quotaExceeded(db, masterId), quotaReservations: monthlyQuotaGate(db) },
    agent, { tenantId: masterId, trigger: "test", prompt: "hello" });
  assert.equal(failed.status, "failed");
  const afterFail = (await db.query("SELECT state, spent FROM ai_monthly_reservations WHERE agency_id = $1", [masterId])).rows;
  assert.equal(afterFail.length, 1);
  assert.equal(afterFail[0].state, "released", "a crashed call does not keep the month reserved");
  assert.equal(afterFail[0].spent, null, "a failed call has no measured spend, so its hold is not shown as used");

  let calls = 0;
  const model = { complete: async () => {
    calls++;
    return { content: [{ type: "text" as const, text: "ok" }], inputTokens: 5, outputTokens: 1, model: "claude-sonnet-5-5" };
  } };
  const ok = await runAgent({ store: pgRunStore(db), model, quota: () => quotaExceeded(db, masterId), quotaReservations: monthlyQuotaGate(db) },
    agent, { tenantId: masterId, trigger: "test", prompt: "hello" });
  assert.equal(calls, 1);
  assert.equal(ok.status, "done");
  const held = (await db.query("SELECT budget, state FROM ai_monthly_reservations WHERE agency_id = $1 ORDER BY created_at, id", [masterId])).rows;
  assert.equal(held.length, 2);
  assert.equal(Number(held[1].budget), 100, "the released hold gives the whole month back");
});

test("A2-AC06 80 % and 100 % alerts fire once per month, never twice", { skip }, async () => {
  await req(`/api/operator/ai/dmcs/${masterId}`, admin, "PUT", { enabled: true, monthlyQuota: 100 });
  await recordAiUsage(db, { agencyId: masterId, agentId: "4desk", job: "quote", provider: "anthropic", model: "claude-sonnet-5-5", tokensIn: 80, tokensOut: 0, costEur: null, billableEur: null, status: "done", idempotencyKey: "eighty" });
  assert.equal(await usedPct(db, masterId), 80);
  await quotaExceeded(db, masterId);
  await quotaExceeded(db, masterId);
  let alerts = (await db.query("SELECT threshold FROM ai_quota_alerts WHERE agency_id = $1 ORDER BY threshold", [masterId])).rows.map(r => r.threshold);
  assert.deepEqual(alerts, [80]);

  await recordAiUsage(db, { agencyId: masterId, agentId: "4desk", job: "quote", provider: "anthropic", model: "claude-sonnet-5-5", tokensIn: 20, tokensOut: 0, costEur: null, billableEur: null, status: "done", idempotencyKey: "hundred" });
  await quotaExceeded(db, masterId);
  await quotaExceeded(db, masterId);
  alerts = (await db.query("SELECT threshold FROM ai_quota_alerts WHERE agency_id = $1 ORDER BY threshold", [masterId])).rows.map(r => r.threshold);
  assert.deepEqual(alerts, [80, 100]);
  assert.equal(await usedPct(db, masterId), 100);
});

test("A1-AC05 the DMC view carries quota, usage and billable but no provider cost or margin", { skip }, async () => {
  await req(`/api/operator/ai/dmcs/${masterId}`, admin, "PUT", packageBody);
  await recordAiUsage(db, { agencyId: masterId, agentId: "4desk", job: "quote", provider: "anthropic", model: "claude-sonnet-5-5", tokensIn: 100, tokensOut: 40, costEur: 0.0009, billableEur: 0.02, status: "done", idempotencyKey: "view" });
  const view = await req("/api/agency/ai/usage", dmc);
  assert.equal(view.status, 200);
  assert.deepEqual(Object.keys(view.body).sort(), ["billable", "currency", "quota", "rows", "usedPct"].sort());
  assert.equal(view.body.quota, 1000);
  assert.equal(view.body.currency, "EUR");
  assert.equal(view.body.billable, 0.02);
  const flat = JSON.stringify(view.body);
  for (const hidden of ["costEur", "cost_eur", "margin", "included", "provider"]) {
    assert.equal(flat.includes(hidden), false, hidden + " must not reach the DMC");
  }
  // The operator view does carry the provider cost, for the operator's own books.
  const operatorView = await req(`/api/operator/ai/usage?agencyId=${masterId}`, admin);
  assert.equal(operatorView.status, 200);
  assert.ok(operatorView.body.rows[0].costEur > 0);
});
