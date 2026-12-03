import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { issueSession } from "../../server/security";
import {
  routeCall, eligibleProviders, parseProviderSettings, listProviders, recordRoute, createRoutedModelClient, routedAgentModel, tierForModel,
  NoProviderError, AllProvidersFailedError, type ProviderRecord,
} from "../../server/ai/router";
import type { ModelClient, ModelReply } from "../../server/ai/model";
import { pgRunStore } from "../../server/ai/store";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "ai-router-integration-secret-32-characters";

let db: Pool, server: any, base: string, admin: string;

const deepseek: ProviderRecord = { id: "deepseek", model: "deepseek-chat", tier: 1, costRank: 1, sortOrder: 1, enabled: true, dataClasses: ["public", "tenant-commercial"] };
const anthropic: ProviderRecord = { id: "anthropic", model: "claude-sonnet-5-5", tier: 2, costRank: 2, sortOrder: 2, enabled: true, dataClasses: ["public", "tenant-commercial"] };
const ok = (model: string): ModelReply => ({ content: [{ type: "text", text: "ok" }], stopReason: "end_turn", inputTokens: 7, outputTokens: 3, model });
const client = (fn: () => Promise<ModelReply>): ModelClient => ({ complete: fn });
const request = { model: "agent-row", system: "s", messages: [{ role: "user" as const, content: "hi" }], tools: [], maxTokens: 16 };

const call = async (path: string, token: string, method = "GET", body?: unknown) => {
  const r = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", "x-requested-with": "bed4book", authorization: "Bearer " + token },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await r.text();
  return { status: r.status, body: raw ? JSON.parse(raw) : null };
};

/** Polls until a late reply has been written, so the assertions read the stored row and not the in-memory object. */
const waitFor = async <T>(check: () => Promise<T | null>, ms = 2000): Promise<T> => {
  const deadline = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > deadline) throw new Error("timed out waiting for the stored row");
    await new Promise(resolve => setTimeout(resolve, 10));
  }
};

before(async () => {
  if (skip) return;
  db = new Pool({ connectionString: url });
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + server.address().port;
});
after(async () => {
  if (skip) return;
  await new Promise<void>(resolve => server.close(() => resolve()));
  await db.end();
});
beforeEach(async () => {
  if (skip) return;
  await db.query("TRUNCATE agencies,users,ai_runs,ai_audit,approval_queue,approval_votes CASCADE");
  await db.query("TRUNCATE ai_providers CASCADE");
  await db.query(`INSERT INTO ai_providers(id,model,tier,cost_rank,sort_order,enabled,data_classes) VALUES
    ('deepseek','deepseek-chat',1,1,1,true,'{public,tenant-commercial,guest-personal}'),
    ('anthropic','claude-sonnet-5-5',2,2,2,true,'{public,tenant-commercial,guest-personal}')`);
  const uid = randomUUID();
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','system_admin',NULL)", [uid, uid + "@test.local"]);
  admin = issueSession({ sub: uid, role: "system_admin", agencyId: null, ver: 0 }, process.env.SESSION_SECRET!);
});

// --- S2 A4 acceptance -----------------------------------------------------------------------------------

test("S2-A4-AC01 router uses only enabled paid providers, cheapest first", async () => {
  const order: string[] = [];
  const result = await routeCall(request, {
    providers: [anthropic, deepseek],
    maxTier: 2,
    clientFor: p => client(async () => { order.push(p.id); return ok(p.model); }),
  });
  assert.equal(result.provider, "deepseek", "the cheaper provider is tried first and wins when it answers");
  assert.deepEqual(order, ["deepseek"]);
  assert.deepEqual(eligibleProviders([anthropic, deepseek], 2).map(p => p.id), ["deepseek", "anthropic"]);

  // A disabled cheapest provider is skipped; escalation is not quietly to an unconfigured provider.
  const disabledCheap = await routeCall(request, {
    providers: [{ ...deepseek, enabled: false }, anthropic],
    maxTier: 2,
    clientFor: p => client(async () => ok(p.model)),
  });
  assert.equal(disabledCheap.provider, "anthropic");
});

test("S2-A4-AC01b free / BYOK providers are refused from the operator list", () => {
  for (const id of ["openai", "ollama", "free", "bed4book-free", ""]) {
    assert.equal(parseProviderSettings([{ id, enabled: true, order: 1, costRank: 1 }]).error, "INVALID_AI_SETTING", id + " must not fit");
  }
  // No key-shaped field is accepted; there is no key column.
  assert.equal(parseProviderSettings([{ id: "deepseek", enabled: true, order: 1, costRank: 1, apiKey: "sk-x" }]).error, "INVALID_AI_SETTING");
  assert.ok(parseProviderSettings([{ id: "deepseek", enabled: true, order: 1, costRank: 1 }]).value);
});

test("S2-A4-AC02 escalates to the next provider on error and on timeout", async () => {
  const byError = await routeCall(request, {
    providers: [deepseek, anthropic],
    maxTier: 2,
    clientFor: p => p.id === "deepseek"
      ? client(async () => { throw new Error("AI_PROVIDER_500"); })
      : client(async () => ok(p.model)),
  });
  assert.equal(byError.provider, "anthropic", "a provider error escalates to the next eligible provider");
  assert.equal(byError.attempts[0].ok, false);
  assert.equal(byError.attempts[0].error, "AI_PROVIDER_500");
  assert.equal(byError.attempts[1].escalated, true);

  const byTimeout = await routeCall(request, {
    providers: [deepseek, anthropic],
    maxTier: 2,
    timeoutMs: 25,
    clientFor: p => p.id === "deepseek"
      ? client(() => new Promise<ModelReply>(() => { /* never answers */ }))
      : client(async () => ok(p.model)),
  });
  assert.equal(byTimeout.provider, "anthropic");
  assert.equal(byTimeout.attempts[0].error, "AI_TIMEOUT");

  // A low-confidence answer (failed quality check) escalates too.
  const byQuality = await routeCall(request, {
    providers: [deepseek, anthropic],
    maxTier: 2,
    accept: reply => reply.model === "claude-sonnet-5-5",
    clientFor: p => client(async () => ok(p.model)),
  });
  assert.equal(byQuality.provider, "anthropic");
  assert.equal(byQuality.attempts[0].error, "AI_LOW_CONFIDENCE");
});

test("S2-A4-AC02b the DMC max tier is never exceeded", async () => {
  const tried: string[] = [];
  await assert.rejects(
    routeCall(request, {
      providers: [deepseek, anthropic],
      maxTier: 1,
      clientFor: p => client(async () => { tried.push(p.id); throw new Error("AI_PROVIDER_500"); }),
    }),
    AllProvidersFailedError,
  );
  assert.deepEqual(tried, ["deepseek"], "a cap of tier 1 must not escalate to the tier-2 provider");

  // A task type may start higher, but still under the cap.
  const higherStart = await routeCall(request, {
    providers: [deepseek, anthropic],
    maxTier: 2,
    startTier: 2,
    clientFor: p => client(async () => ok(p.model)),
  });
  assert.equal(higherStart.provider, "anthropic");

  // Fail closed: no eligible provider inside the cap is an explicit error, never a silent free fallback.
  await assert.rejects(
    routeCall(request, { providers: [anthropic], maxTier: 1, clientFor: p => client(async () => ok(p.model)) }),
    NoProviderError,
  );
});

test("S2-A4-AC02c a timed-out provider call is cancelled before the fallback starts", async () => {
  const signals: Record<string, AbortSignal | undefined> = {};
  const result = await routeCall(request, {
    providers: [deepseek, anthropic],
    maxTier: 2,
    timeoutMs: 25,
    clientFor: p => p.id === "deepseek"
      ? {
        complete: (req: any) => {
          signals[p.id] = req.signal;
          // The provider honours the abort signal, so a cancelled call never bills a reply.
          return new Promise<ModelReply>((_, reject) => {
            req.signal?.addEventListener("abort", () => reject(new Error("AI_ABORTED")));
          });
        },
      }
      : client(async () => ok(p.model)),
  });
  assert.equal(result.provider, "anthropic");
  assert.equal(result.attempts[0].error, "AI_TIMEOUT");
  assert.equal(result.attempts[0].timedOut, true);
  assert.equal(signals.deepseek?.aborted, true, "the timed-out request is aborted, not left running");
});

test("S2-A4-AC02e a provider that answers after its timeout is billed to the run", { skip }, async () => {
  const run = (await db.query("INSERT INTO ai_runs(agent_id, trigger) VALUES ('support','late-usage-test') RETURNING id")).rows[0];
  const store = pgRunStore(db);
  let release: ((reply: Response) => void) | null = null;
  const routed = routedAgentModel(db, {
    timeoutMs: 20,
    env: { DEEPSEEK_API_KEY: "sk-ds-router-test", ANTHROPIC_API_KEY: "sk-an-router-test" },
    fetchImpl: (async (url: any) => {
      // Ignores the abort signal and answers late, as a provider that already billed the call would.
      if (String(url).includes("deepseek")) return new Promise<Response>(resolve => { release = resolve; });
      return new Response(JSON.stringify({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 2, output_tokens: 1 } }), { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch,
    onLateUsage: a => store.addUsage(run.id, a.inputTokens ?? 0, a.outputTokens ?? 0, a.model, a.provider),
  });
  await routed.record(run.id);
  const reply = await routed.model.complete(request);
  assert.equal(reply.provider, "anthropic");
  release!(new Response(JSON.stringify({ choices: [{ message: { content: "late" } }], usage: { prompt_tokens: 7, completion_tokens: 3 } }), { status: 200, headers: { "content-type": "application/json" } }));

  // The late reply lands after the attempt was stored; the run row itself must now carry its usage.
  const row = await waitFor(async () => {
    const r = (await db.query("SELECT input_tokens, output_tokens, attempts FROM ai_runs WHERE id=$1", [run.id])).rows[0];
    // Tokens are written before the trail re-write, so wait for both or the read races the second update.
    const late = Array.isArray(r.attempts) && r.attempts[0]?.lateReply === true;
    return Number(r.input_tokens) > 0 && late ? r : null;
  });
  assert.equal(Number(row.input_tokens), 7, "the aborted call's input tokens are billed to the run");
  assert.equal(Number(row.output_tokens), 3, "the aborted call's output tokens are billed too");
  assert.equal(row.attempts[0].lateReply, true, "the stored attempt marks the late reply");
  assert.equal(row.attempts[0].inputTokens, 7);
  assert.equal(row.attempts[0].outputTokens, 3);

  const cost = (await db.query(
    `SELECT e.description, l.debit::text AS cost FROM ledger_entries e
       JOIN ledger_lines l ON l.entry_id = e.id
      WHERE e.kind = 'ai_cost' AND l.debit > 0
      ORDER BY e.posted_at DESC LIMIT 1`)).rows[0];
  assert.match(String(cost.description), /deepseek-chat/, "the late usage is costed on the provider that billed it");
  assert.ok(Number(cost.cost) > 0, "the ledger keeps the cost of the timed-out call");
});

test("S2-A4-AC02f the DMC cap follows the model the agent row names", async () => {
  assert.equal(tierForModel([deepseek, anthropic], "deepseek-chat"), 1);
  assert.equal(tierForModel([deepseek, anthropic], "claude-sonnet-5-5"), 2);
  assert.equal(tierForModel([deepseek, anthropic], "not-a-catalogue-model"), undefined);
  assert.equal(tierForModel([{ ...deepseek, enabled: false }, anthropic], "deepseek-chat"), undefined, "a disabled provider grants no cap");

  // A DMC run configured for the cheap model never escalates onto the expensive one.
  const tried: string[] = [];
  const capped = await routeCall(request, {
    providers: [deepseek, anthropic],
    maxTier: tierForModel([deepseek, anthropic], "deepseek-chat")!,
    clientFor: p => client(async () => { tried.push(p.id); throw new Error("AI_PROVIDER_500"); }),
  }).catch(e => e);
  assert.ok(capped instanceof AllProvidersFailedError);
  assert.deepEqual(tried.slice(-1), ["deepseek"]);
});

// --- S2 A4-05: the escalation trail lives on the run -----------------------------------------------------

test("S2-A4-T05 escalation steps are recorded in ai_runs", { skip }, async () => {
  const run = (await db.query("INSERT INTO ai_runs(agent_id, trigger) VALUES ('support','router-test') RETURNING id")).rows[0];
  const result = await routeCall(request, {
    providers: await listProviders(db),
    maxTier: 2,
    clientFor: p => p.id === "deepseek"
      ? client(async () => { throw new Error("AI_PROVIDER_429"); })
      : client(async () => ok(p.model)),
  });
  await recordRoute(db, run.id, result);
  const row = (await db.query("SELECT provider, attempts FROM ai_runs WHERE id=$1", [run.id])).rows[0];
  assert.equal(row.provider, "anthropic");
  assert.equal(row.attempts.length, 2);
  assert.deepEqual(row.attempts.map((a: any) => a.provider), ["deepseek", "anthropic"]);
  assert.equal(row.attempts[1].escalated, true);
});

// --- Operator route (contract #1200) ---------------------------------------------------------------------

test("S2-A4-T08 operator list enables/orders providers and refuses free/BYOK with 400", { skip }, async () => {
  const before = await call("/api/operator/ai/providers", admin);
  assert.equal(before.status, 200);
  assert.deepEqual(before.body.map((p: any) => p.id).sort(), ["anthropic", "deepseek"]);
  assert.deepEqual(Object.keys(before.body[0]).sort(), ["costRank", "dataClasses", "enabled", "id", "order"], "no key field is exposed");

  const bad = await call("/api/operator/ai/providers", admin, "PUT", [{ id: "openai", enabled: true, order: 1, costRank: 1 }]);
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error, "INVALID_AI_SETTING");

  const saved = await call("/api/operator/ai/providers", admin, "PUT", [
    { id: "anthropic", enabled: false, order: 2, costRank: 2 },
    { id: "deepseek", enabled: true, order: 1, costRank: 1 },
  ]);
  assert.equal(saved.status, 200);
  const rows = await listProviders(db);
  assert.equal(rows.find(p => p.id === "anthropic")!.enabled, false);
  assert.equal(rows.find(p => p.id === "deepseek")!.enabled, true);
});

test("S2-A4-AC01c a platform agent runs through the shared router and records the route", { skip }, async () => {
  // Another suite may leave the agent disabled or a platform cap set; this test owns its preconditions.
  await db.query("UPDATE ai_agents SET enabled=true, daily_token_budget=200000 WHERE id='support'");
  await db.query("UPDATE platform_settings SET ai_daily_token_ceiling=NULL, ai_daily_eur_cap=NULL WHERE id=1");
  await db.query("UPDATE ai_providers SET enabled=false WHERE id='anthropic'");
  const calls: { url: string; body: any }[] = [];
  const realFetch = globalThis.fetch;
  const saved = { key: process.env.DEEPSEEK_API_KEY, provider: process.env.AI_PROVIDER, model: process.env.AI_MODEL };
  process.env.DEEPSEEK_API_KEY = "sk-deepseek-router-test";
  delete process.env.AI_PROVIDER;
  delete process.env.AI_MODEL;
  globalThis.fetch = (async (url: any, init: any) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body ?? "{}")) });
    return new Response(JSON.stringify({ choices: [{ message: { content: "routed ok" } }] }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  try {
    const { runPlatformAgent } = await import("../../server/ai/agents/runner");
    const result = await runPlatformAgent(db, "support", { trigger: "router-test", prompt: "Review today" });
    assert.equal(result.status, "done", String(result.error));
    assert.equal(calls.length, 1, "the agent must make exactly one model call");
    assert.equal(calls[0].url, "https://api.deepseek.com/chat/completions", "the enabled cheaper provider is used");
    assert.equal(calls[0].body.model, "deepseek-chat");
    const run = (await db.query("SELECT provider, attempts FROM ai_runs WHERE id=$1", [result.runId])).rows[0];
    assert.equal(run.provider, "deepseek", "the chosen provider is recorded on the run");
    assert.deepEqual(run.attempts.map((a: any) => a.provider), ["deepseek"], "the escalation trail is recorded");
  } finally {
    globalThis.fetch = realFetch;
    if (saved.key === undefined) delete process.env.DEEPSEEK_API_KEY; else process.env.DEEPSEEK_API_KEY = saved.key;
    if (saved.provider === undefined) delete process.env.AI_PROVIDER; else process.env.AI_PROVIDER = saved.provider;
    if (saved.model === undefined) delete process.env.AI_MODEL; else process.env.AI_MODEL = saved.model;
  }
});

// --- Review fixes @3ab13cbc: metering by the answering provider, full trail, hook safety ---------------

test("S2-A4-AC02d a throwing metering hook does not escalate to a second paid provider", async () => {
  const result = await routeCall(request, {
    providers: [deepseek, anthropic],
    maxTier: 2,
    onAttempt: () => { throw new Error("METERING_DOWN"); },
    clientFor: p => client(async () => ok(p.model)),
  });
  assert.equal(result.provider, "deepseek", "the paid reply stands even when the metering hook fails");
  assert.equal(result.attempts.length, 1, "the failed hook must not be recorded as a second attempt");
});

test("S2-A4-T05b an escalated reply is priced on the provider that answered", { skip }, async () => {
  const reply = await createRoutedModelClient(db, {
    env: { DEEPSEEK_API_KEY: "sk-ds-router-test", ANTHROPIC_API_KEY: "sk-an-router-test" },
    fetchImpl: (async (url: any) => {
      if (String(url).includes("deepseek")) return new Response("down", { status: 500 });
      return new Response(JSON.stringify({
        content: [{ type: "text", text: "ok" }], stop_reason: "end_turn",
        usage: { input_tokens: 1_000_000, output_tokens: 1_000_000 },
      }), { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch,
  }).complete(request);
  assert.equal(reply.provider, "anthropic", "the reply names the provider that answered");
  assert.equal(reply.model, "claude-sonnet-5-5");

  const run = (await db.query("INSERT INTO ai_runs(agent_id, trigger) VALUES ('support','pricing-test') RETURNING id")).rows[0];
  await pgRunStore(db).addUsage(run.id, reply.inputTokens, reply.outputTokens, reply.model, reply.provider);
  const entry = (await db.query(
    `SELECT e.description, l.debit::text AS cost FROM ledger_entries e
       JOIN ledger_lines l ON l.entry_id = e.id
      WHERE e.kind = 'ai_cost' AND l.debit > 0
      ORDER BY e.posted_at DESC LIMIT 1`)).rows[0];
  assert.match(String(entry.description), /claude-sonnet-5-5/, "the cost row names the model that answered");
  assert.equal(Number(entry.cost), 18, "1M in + 1M out on the Anthropic price is 18 EUR, never the DeepSeek price");
});

test("S2-A4-T05c every model call appends to the run escalation trail", { skip }, async () => {
  let deepseekCalls = 0;
  const routed = routedAgentModel(db, {
    env: { DEEPSEEK_API_KEY: "sk-ds-router-test", ANTHROPIC_API_KEY: "sk-an-router-test" },
    fetchImpl: (async (url: any) => {
      if (String(url).includes("deepseek")) {
        deepseekCalls++;
        if (deepseekCalls === 1) return new Response("boom", { status: 500 });
        return new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response(JSON.stringify({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 2, output_tokens: 1 } }), { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch,
  });
  await routed.model.complete(request);
  await routed.model.complete(request);
  const run = (await db.query("INSERT INTO ai_runs(agent_id, trigger) VALUES ('support','attempts-test') RETURNING id")).rows[0];
  await routed.record(run.id);
  const row = (await db.query("SELECT provider, attempts FROM ai_runs WHERE id=$1", [run.id])).rows[0];
  assert.equal(row.provider, "deepseek", "the last call wins for the provider");
  assert.deepEqual(row.attempts.map((a: any) => a.provider), ["deepseek", "anthropic", "deepseek"], "the second call's attempt is kept");
  assert.equal(row.attempts.length, 3, "the trail is the sum of all calls, not only the last one");
});

test("S2-A4-T05d a run that dies after its model calls still stores its route", { skip }, async () => {
  // Another suite may leave the agent disabled or a platform cap set; this test owns its preconditions.
  await db.query("UPDATE ai_agents SET enabled=true, daily_token_budget=200000 WHERE id='support'");
  await db.query("UPDATE platform_settings SET ai_daily_token_ceiling=NULL, ai_daily_eur_cap=NULL WHERE id=1");
  await db.query("UPDATE ai_providers SET enabled=false WHERE id='anthropic'");
  const realFetch = globalThis.fetch;
  const saved = { key: process.env.DEEPSEEK_API_KEY, provider: process.env.AI_PROVIDER, model: process.env.AI_MODEL };
  process.env.DEEPSEEK_API_KEY = "sk-deepseek-router-test";
  delete process.env.AI_PROVIDER;
  delete process.env.AI_MODEL;
  globalThis.fetch = (async () => new Response(
    JSON.stringify({ choices: [{ message: { content: "routed ok" } }] }),
    { status: 200, headers: { "content-type": "application/json" } },
  )) as typeof fetch;
  // Only the terminal status write fails, after the model call and its metering have landed.
  const flaky = {
    query: async (sql: string, params?: any[]) => {
      if (/UPDATE ai_runs SET status/.test(sql)) throw new Error("DB_WRITE_FAILED");
      return db.query(sql, params);
    },
    connect: () => db.connect(),
  };
  try {
    const { runPlatformAgent } = await import("../../server/ai/agents/runner");
    await assert.rejects(
      () => runPlatformAgent(flaky as any, "support", { trigger: "router-fail", prompt: "Review today" }),
      /DB_WRITE_FAILED/,
    );
    const run = (await db.query(
      "SELECT provider, attempts FROM ai_runs WHERE trigger='router-fail' ORDER BY started_at DESC LIMIT 1",
    )).rows[0];
    assert.equal(run.provider, "deepseek", "the route survives the failed run");
    assert.deepEqual(run.attempts.map((a: any) => a.provider), ["deepseek"], "the escalation trail survives too");
  } finally {
    globalThis.fetch = realFetch;
    if (saved.key === undefined) delete process.env.DEEPSEEK_API_KEY; else process.env.DEEPSEEK_API_KEY = saved.key;
    if (saved.provider === undefined) delete process.env.AI_PROVIDER; else process.env.AI_PROVIDER = saved.provider;
    if (saved.model === undefined) delete process.env.AI_MODEL; else process.env.AI_MODEL = saved.model;
  }
});

test("S2-A4-T05e a run where every provider fails still stores the attempt trail", { skip }, async () => {
  const routed = routedAgentModel(db, {
    env: { DEEPSEEK_API_KEY: "sk-ds-router-test", ANTHROPIC_API_KEY: "sk-an-router-test" },
    fetchImpl: (async () => new Response("down", { status: 500 })) as typeof fetch,
  });
  await assert.rejects(() => routed.model.complete(request), AllProvidersFailedError);
  const run = (await db.query("INSERT INTO ai_runs(agent_id, trigger) VALUES ('support','all-fail-test') RETURNING id")).rows[0];
  await routed.record(run.id);
  const row = (await db.query("SELECT provider, attempts FROM ai_runs WHERE id=$1", [run.id])).rows[0];
  assert.equal(row.provider, null, "no provider answered, so the run names none");
  assert.deepEqual(row.attempts.map((a: any) => a.provider), ["deepseek", "anthropic"], "every failed attempt is kept");
  assert.equal(row.attempts.every((a: any) => a.ok === false), true, "the trail records the failures");
});

// --- #1381 S2-A4-AC04: no eligible provider queues the job and tells the owner, never a silent fallback -----

test("S2-A4-T06 no eligible provider queues the run and alerts the owner", { skip }, async () => {
  await db.query("UPDATE ai_agents SET enabled=true, daily_token_budget=200000 WHERE id='support'");
  await db.query("UPDATE platform_settings SET ai_daily_token_ceiling=NULL, ai_daily_eur_cap=NULL WHERE id=1");
  // Every provider is disabled: the router has no eligible candidate at all. Remember the catalogue so the
  // next test file does not inherit a disabled catalogue.
  const catalogue = (await db.query("SELECT id, enabled FROM ai_providers")).rows as { id: string; enabled: boolean }[];
  await db.query("UPDATE ai_providers SET enabled=false");
  // The in-process day guard may already hold the key; the database row is what the owner sees.
  await db.query("TRUNCATE owner_notifications, email_outbox CASCADE");
  const realFetch = globalThis.fetch;
  const saved = { key: process.env.DEEPSEEK_API_KEY, provider: process.env.AI_PROVIDER, model: process.env.AI_MODEL };
  process.env.DEEPSEEK_API_KEY = "sk-deepseek-router-test";
  delete process.env.AI_PROVIDER;
  delete process.env.AI_MODEL;
  let calls = 0;
  globalThis.fetch = (async () => { calls++; return new Response("must not be called", { status: 500 }); }) as typeof fetch;
  try {
    const { runPlatformAgent } = await import("../../server/ai/agents/runner");
    const first = await runPlatformAgent(db, "support", { trigger: "no-provider", prompt: "Review today" });
    const second = await runPlatformAgent(db, "support", { trigger: "no-provider", prompt: "Review today" });
    assert.equal(calls, 0, "no provider is called and no silent fallback runs");
    assert.equal(first.status, "queued_no_provider", "the job is queued, not failed");
    assert.equal(first.error, "AI_NO_PROVIDER", "the reason is explicit");
    assert.equal(second.status, "queued_no_provider");
    const runs = (await db.query("SELECT status FROM ai_runs WHERE trigger='no-provider'")).rows;
    assert.equal(runs.length, 2);
    assert.equal(runs.every((r: any) => r.status === "queued_no_provider"), true, "both runs wait in the queue");
    const alerts = (await db.query(
      "SELECT event_key, summary FROM owner_notifications WHERE kind='alert' AND event_key LIKE 'ai-no-provider:%'",
    )).rows;
    assert.equal(alerts.length, 1, "the operator is alerted once per day, not once per run");
    assert.match(String(alerts[0].summary), /kuyruğa alındı/, "the alert names the queue");
  } finally {
    for (const row of catalogue) await db.query("UPDATE ai_providers SET enabled=$2 WHERE id=$1", [row.id, row.enabled]);
    globalThis.fetch = realFetch;
    if (saved.key === undefined) delete process.env.DEEPSEEK_API_KEY; else process.env.DEEPSEEK_API_KEY = saved.key;
    if (saved.provider === undefined) delete process.env.AI_PROVIDER; else process.env.AI_PROVIDER = saved.provider;
    if (saved.model === undefined) delete process.env.AI_MODEL; else process.env.AI_MODEL = saved.model;
  }
});

// --- #1382 S2-A4-AC03: a request never reaches a provider not cleared for its data class ---------------

test("S2-A4-T05g guest-personal request never reaches a provider not cleared for guest-personal data", async () => {
  // deepseek is cheaper but cleared only for public/tenant-commercial; anthropic is cleared for guest-personal.
  const uncleared: ProviderRecord = { ...deepseek, dataClasses: ["public", "tenant-commercial"] };
  const cleared: ProviderRecord = { ...anthropic, dataClasses: ["public", "tenant-commercial", "guest-personal"] };
  const tried: string[] = [];
  const result = await routeCall(request, {
    providers: [uncleared, cleared],
    maxTier: 3,
    dataClass: "guest-personal",
    clientFor: p => client(async () => { tried.push(p.id); return ok(p.model); }),
  });
  assert.deepEqual(tried, ["anthropic"], "the cheaper uncleared provider is never called");
  assert.equal(result.provider, "anthropic");
  assert.deepEqual(result.attempts.map(a => a.provider), ["anthropic"]);

  // The class filter is what skips it; the same cheap provider still serves tenant-commercial.
  assert.deepEqual(eligibleProviders([uncleared, cleared], 3, 1, "guest-personal").map(p => p.id), ["anthropic"]);
  assert.deepEqual(eligibleProviders([uncleared, cleared], 3, 1, "tenant-commercial").map(p => p.id), ["deepseek", "anthropic"]);

  // The operator list accepts a cleared class and refuses an unknown one.
  assert.deepEqual(parseProviderSettings([{ id: "anthropic", enabled: true, order: 1, costRank: 1, dataClasses: ["guest-personal"] }]).value?.[0].dataClasses, ["guest-personal"]);
  assert.equal(parseProviderSettings([{ id: "deepseek", enabled: true, order: 1, costRank: 1, dataClasses: ["bogus"] }]).error, "INVALID_AI_SETTING");
});

test("S2-A4-T05h no provider cleared for the class queues the run, never falls back to an uncleared one", async () => {
  const onlyCommercial: ProviderRecord[] = [
    { ...deepseek, dataClasses: ["public", "tenant-commercial"] },
    { ...anthropic, dataClasses: ["public", "tenant-commercial"] },
  ];
  let calls = 0;
  const error = await routeCall(request, {
    providers: onlyCommercial,
    maxTier: 3,
    dataClass: "guest-personal",
    clientFor: () => client(async () => { calls++; return ok("never"); }),
  }).catch(e => e);
  assert.ok(error instanceof NoProviderError, "the AC04 queue path, not a fallback to an uncleared provider");
  assert.equal(calls, 0, "no uncleared provider is ever called");
});

test("S2-A4-T05i the owner assistant declares guest-personal and never reaches a tenant-commercial-only provider", { skip }, async () => {
  // S2-A4-AC03: the owner assistant can read guest bookings and mail, so its run must be guest-personal.
  const saved = (await db.query("SELECT enabled, daily_token_budget FROM ai_agents WHERE id='owner-assistant'")).rows[0];
  await db.query("UPDATE ai_agents SET enabled=true, daily_token_budget=200000 WHERE id='owner-assistant'");
  await db.query("UPDATE platform_settings SET ai_daily_token_ceiling=NULL, ai_daily_eur_cap=NULL WHERE id=1");
  // Only tenant-commercial clearance: the guest-reading owner assistant must never reach these.
  await db.query("UPDATE ai_providers SET data_classes='{public,tenant-commercial}'");
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => { calls++; return new Response("must not be called", { status: 500 }); }) as typeof fetch;
  try {
    const { runPlatformAgent } = await import("../../server/ai/agents/runner");
    const { dataClassForTools } = await import("../../server/ai/agents/tools-map");
    assert.equal(dataClassForTools([{ name: "listOpenApprovals" }]), "tenant-commercial");
    assert.equal(dataClassForTools([{ name: "listOpenApprovals" }, { name: "getBooking" }]), "guest-personal");
    const result = await runPlatformAgent(db, "owner-assistant", { trigger: "guest-class", prompt: "Summarise my inbox" });
    assert.equal(calls, 0, "a provider cleared only for tenant-commercial is never called for a guest-reading agent");
    assert.equal(result.status, "queued_no_provider", "the guest-personal run waits for a cleared provider instead of sending guest data");
    assert.equal(result.error, "AI_NO_PROVIDER");
  } finally {
    globalThis.fetch = realFetch;
    await db.query("UPDATE ai_agents SET enabled=$1, daily_token_budget=$2 WHERE id='owner-assistant'", [saved.enabled, saved.daily_token_budget]);
  }
});

test("S2-A4-T05j the deliberate key/model override is refused outside a test environment", { skip }, async () => {
  const saved = { ci: process.env.CI, nodeEnv: process.env.NODE_ENV };
  delete process.env.CI;
  delete process.env.NODE_ENV;
  try {
    const { assertModelOverrideAllowed } = await import("../../server/ai/router");
    assert.throws(() => assertModelOverrideAllowed(), /AI_OVERRIDE_TEST_ONLY/);
    const { runPlatformAgent } = await import("../../server/ai/agents/runner");
    await assert.rejects(
      () => runPlatformAgent(db, "support", { trigger: "override", prompt: "x" }, { apiKey: "sk-test" }),
      /AI_OVERRIDE_TEST_ONLY/,
    );
  } finally {
    if (saved.ci === undefined) delete process.env.CI; else process.env.CI = saved.ci;
    if (saved.nodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = saved.nodeEnv;
  }
});

// --- #1656 AI-ROUTER-2c: the tenant assistant goes through the paid router too (S2-A4-AC03) -----------

async function seedAssistantTenant(label: string): Promise<string> {
  const pkg = randomUUID();
  const dmc = randomUUID();
  await db.query("INSERT INTO packages(id,name) VALUES($1,$2)", [pkg, "DMC AI " + label]);
  await db.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'agent',true)", [pkg]);
  await db.query("INSERT INTO department_permissions(role,module) VALUES('master_agency','agent'),('sub_agency','agent') ON CONFLICT DO NOTHING");
  await db.query(
    "INSERT INTO agencies(id,name,type,parent_agency_id,package_id,contract_services) VALUES($1,$2,'master',NULL,$3,'{hotel,reservations,agent}')",
    [dmc, "DMC " + label, pkg]);
  return dmc;
}

test("S2-A4-AC03d a tenant run reaches no provider cleared only for public data and queues with AI_NO_PROVIDER", { skip }, async () => {
  const saved = (await db.query("SELECT enabled, daily_token_budget, model FROM ai_agents WHERE id='owner-assistant'")).rows[0];
  await db.query("UPDATE ai_agents SET enabled=true, daily_token_budget=200000, model='claude-sonnet-5-5' WHERE id='owner-assistant'");
  const tenant = await seedAssistantTenant("ac03d");
  // The tenant tool set is tenant-commercial; a public-only catalogue must never serve it.
  await db.query("UPDATE ai_providers SET data_classes='{public}'");
  // The in-process day guard may already hold today's key from an earlier case; a tomorrow-dated probe
  // rotates it so this run's alert is the one written, then the table is emptied for the assertion.
  const { raiseNoProviderAlert } = await import("../../server/ai/alerts");
  await raiseNoProviderAlert(db, { now: new Date(Date.now() + 86400000) });
  await db.query("TRUNCATE owner_notifications, email_outbox CASCADE");
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => { calls++; return new Response("must not be called", { status: 500 }); }) as typeof fetch;
  try {
    const { runTenantAssistant } = await import("../../server/ai/agents/tenant");
    const result = await runTenantAssistant(db, tenant, { trigger: "tenant-class", prompt: "Bugünkü rezervasyonlarım" });
    assert.equal(calls, 0, "a provider cleared only for public data is never called for a tenant-commercial run");
    assert.equal(result.status, "queued_no_provider", "the run waits for a cleared provider instead of sending tenant data");
    assert.equal(result.error, "AI_NO_PROVIDER");
    const alerts = (await db.query(
      "SELECT event_key FROM owner_notifications WHERE kind='alert' AND event_key LIKE 'ai-no-provider:%'",
    )).rows;
    assert.equal(alerts.length, 1, "the operator is alerted when no cleared provider exists");
  } finally {
    globalThis.fetch = realFetch;
    await db.query("UPDATE ai_agents SET enabled=$1, daily_token_budget=$2, model=$3 WHERE id='owner-assistant'", [saved.enabled, saved.daily_token_budget, saved.model]);
  }
});

test("S2-A4-AC03e a tenant run uses the provider cleared for tenant-commercial and meters its tokens on the run", { skip }, async () => {
  const saved = (await db.query("SELECT enabled, daily_token_budget, model FROM ai_agents WHERE id='owner-assistant'")).rows[0];
  await db.query("UPDATE ai_agents SET enabled=true, daily_token_budget=200000, model='claude-sonnet-5-5' WHERE id='owner-assistant'");
  const tenant = await seedAssistantTenant("ac03e");
  await db.query("UPDATE ai_providers SET data_classes='{public}' WHERE id='deepseek'");
  await db.query("UPDATE ai_providers SET data_classes='{public,tenant-commercial}' WHERE id='anthropic'");
  const realFetch = globalThis.fetch;
  const savedEnv = { provider: process.env.AI_PROVIDER, model: process.env.AI_MODEL, key: process.env.ANTHROPIC_API_KEY, ds: process.env.DEEPSEEK_API_KEY };
  process.env.ANTHROPIC_API_KEY = "sk-an-ac03e";
  process.env.DEEPSEEK_API_KEY = "sk-ds-ac03e";
  delete process.env.AI_PROVIDER;
  delete process.env.AI_MODEL;
  const urls: string[] = [];
  globalThis.fetch = (async (url: any) => {
    urls.push(String(url));
    return new Response(JSON.stringify({
      content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 7, output_tokens: 3 },
    }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  try {
    const { runTenantAssistant } = await import("../../server/ai/agents/tenant");
    const result = await runTenantAssistant(db, tenant, { trigger: "tenant-class", prompt: "Bugünkü rezervasyonlarım" });
    assert.equal(result.status, "done", String(result.error));
    assert.equal(urls.length, 1, "the tenant run makes exactly one routed model call");
    assert.match(urls[0], /api\.anthropic\.com/, "only the provider cleared for tenant-commercial is called");
    const run = (await db.query("SELECT provider, attempts, input_tokens, output_tokens FROM ai_runs WHERE id=$1", [result.runId])).rows[0];
    assert.equal(run.provider, "anthropic", "the chosen provider is recorded on the tenant run");
    assert.deepEqual(run.attempts.map((a: any) => a.provider), ["anthropic"], "the escalation trail is recorded");
    assert.equal(Number(run.input_tokens), 7, "input tokens are metered on the run");
    assert.equal(Number(run.output_tokens), 3, "output tokens are metered on the run");
  } finally {
    globalThis.fetch = realFetch;
    if (savedEnv.provider === undefined) delete process.env.AI_PROVIDER; else process.env.AI_PROVIDER = savedEnv.provider;
    if (savedEnv.model === undefined) delete process.env.AI_MODEL; else process.env.AI_MODEL = savedEnv.model;
    if (savedEnv.key === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = savedEnv.key;
    if (savedEnv.ds === undefined) delete process.env.DEEPSEEK_API_KEY; else process.env.DEEPSEEK_API_KEY = savedEnv.ds;
    await db.query("UPDATE ai_agents SET enabled=$1, daily_token_budget=$2, model=$3 WHERE id='owner-assistant'", [saved.enabled, saved.daily_token_budget, saved.model]);
  }
});

test("S2-A4-AC03g a tenant run meters a timed-out provider's late reply on the same run", { skip }, async () => {
  const saved = (await db.query("SELECT enabled, daily_token_budget, model FROM ai_agents WHERE id='owner-assistant'")).rows[0];
  await db.query("UPDATE ai_agents SET enabled=true, daily_token_budget=200000, model='claude-sonnet-5-5' WHERE id='owner-assistant'");
  const tenant = await seedAssistantTenant("ac03g");
  const savedProviders = (await db.query("SELECT id, data_classes FROM ai_providers")).rows;
  // Both providers are cleared so the cheap one is attempted first and times out; the cap still lets it escalate.
  await db.query("UPDATE ai_providers SET data_classes='{public,tenant-commercial}' WHERE id IN ('deepseek','anthropic')");
  const realFetch = globalThis.fetch;
  const realSetTimeout = globalThis.setTimeout;
  const savedEnv = { provider: process.env.AI_PROVIDER, model: process.env.AI_MODEL, key: process.env.ANTHROPIC_API_KEY, ds: process.env.DEEPSEEK_API_KEY };
  process.env.ANTHROPIC_API_KEY = "sk-an-ac03g";
  process.env.DEEPSEEK_API_KEY = "sk-ds-ac03g";
  delete process.env.AI_PROVIDER;
  delete process.env.AI_MODEL;
  let release: ((reply: Response) => void) | null = null;
  globalThis.fetch = (async (url: any) => {
    // Deepseek ignores the abort signal and answers late, as a provider that already billed the call would.
    if (String(url).includes("deepseek")) return new Promise<Response>(resolve => { release = resolve; });
    return new Response(JSON.stringify({
      content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 2, output_tokens: 1 },
    }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  // Only the router's 60s timeout is shortened here so the test does not wait a minute for the abort.
  globalThis.setTimeout = ((fn: any, ms?: number, ...args: any[]) => realSetTimeout(fn, ms === 60_000 ? 20 : ms, ...args)) as typeof setTimeout;
  try {
    const { runTenantAssistant } = await import("../../server/ai/agents/tenant");
    const result = await runTenantAssistant(db, tenant, { trigger: "tenant-late", prompt: "Bugünkü rezervasyonlarım" });
    assert.equal(result.status, "done", String(result.error));
    assert.ok(result.runId, "the tenant run has a run id");
    assert.ok(release, "the cheap provider was attempted first");
    release!(new Response(JSON.stringify({
      choices: [{ message: { content: "late" } }], usage: { prompt_tokens: 7, completion_tokens: 3 },
    }), { status: 200, headers: { "content-type": "application/json" } }));

    // The late reply lands after the timeout; its usage must be metered on the same tenant run.
    const row = await waitFor(async () => {
      const r = (await db.query("SELECT input_tokens, output_tokens, attempts FROM ai_runs WHERE id=$1", [result.runId])).rows[0];
      const late = Array.isArray(r.attempts) && r.attempts[0]?.lateReply === true;
      return Number(r.input_tokens) >= 9 && late ? r : null;
    });
    assert.equal(row.attempts[0].provider, "deepseek", "the timed-out attempt is the cheap provider");
    assert.equal(row.attempts[0].lateReply, true, "the stored attempt marks the late reply");
    assert.equal(Number(row.input_tokens), 9, "the late input tokens are added to the successful call's usage");
    assert.equal(Number(row.output_tokens), 4, "the late output tokens are added too");
  } finally {
    globalThis.fetch = realFetch;
    globalThis.setTimeout = realSetTimeout;
    if (savedEnv.provider === undefined) delete process.env.AI_PROVIDER; else process.env.AI_PROVIDER = savedEnv.provider;
    if (savedEnv.model === undefined) delete process.env.AI_MODEL; else process.env.AI_MODEL = savedEnv.model;
    if (savedEnv.key === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = savedEnv.key;
    if (savedEnv.ds === undefined) delete process.env.DEEPSEEK_API_KEY; else process.env.DEEPSEEK_API_KEY = savedEnv.ds;
    for (const p of savedProviders) await db.query("UPDATE ai_providers SET data_classes=$2 WHERE id=$1", [p.id, p.data_classes]);
    await db.query("UPDATE ai_agents SET enabled=$1, daily_token_budget=$2, model=$3 WHERE id='owner-assistant'", [saved.enabled, saved.daily_token_budget, saved.model]);
  }
});

test("S2-A4-AC03f an empty dataClasses list is refused with 400", { skip }, async () => {
  assert.equal(parseProviderSettings([{ id: "anthropic", enabled: true, order: 1, costRank: 1, dataClasses: [] }]).error, "INVALID_AI_SETTING");
  const bad = await call("/api/operator/ai/providers", admin, "PUT", [
    { id: "anthropic", enabled: true, order: 1, costRank: 1, dataClasses: [] },
  ]);
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error, "INVALID_AI_SETTING");
});
