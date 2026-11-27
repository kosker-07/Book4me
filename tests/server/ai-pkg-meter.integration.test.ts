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
import {
  quotaExceeded, recordAiUsage, usedPct, readAiPackage, listAiUsage,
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
  await db.query("TRUNCATE agencies,users,ai_runs,ai_audit,approval_queue,ai_packages,ai_usage_records,ai_quota_alerts,audit_logs CASCADE");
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
  await pgRunStore(db).addUsage(runId, 0, 0, "claude-sonnet-5-5");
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
  await pgRunStore(db).addUsage(runId, 0, 0, "claude-sonnet-5-5");
  await pgRunStore(db).finishRun(runId, "failed", "AI_STREAM_CUT");
  const rows = (await db.query("SELECT tokens_in FROM ai_usage_records WHERE agency_id = $1 ORDER BY id", [masterId])).rows;
  // The call row reports a known zero; the result row repeats the same known zero, not null.
  assert.deepEqual(rows.map(r => r.tokens_in), ["0", "0"]);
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
