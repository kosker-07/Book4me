// AG6 4SCOUT (Phase 8a+): search analytics agent.
// Step 1 of #334 is tests first. These tests drive the read-only analytics tools, DMC tenant
// scope, package gating and the proposal-through-approval rule. Implementation lands in step 2.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;

let pool: any;
const tag = randomUUID().slice(0, 8);
let dmc: string, sub: string, otherDmc: string, operatorless: string;
let pkg: string, hotel1: string, hotel2: string, hotel3: string;
// The lane database keeps telemetry from other suites, so the operator-wide assertion is a delta.
let operatorBaseline: { searches: number; zero_results: number };
const regions = { a: `SC-A-${tag}`, b: `SC-B-${tag}`, other: `SC-OTHER-${tag}`, old: `SC-OLD-${tag}` };
const checkIn = "2026-12-01";

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  const base = (await pool.query(
    `SELECT COUNT(*)::int AS searches, COUNT(*) FILTER (WHERE zero_result)::int AS zero_results
       FROM query_log WHERE created_at >= now() - INTERVAL '1 week'`
  )).rows[0];
  operatorBaseline = { searches: Number(base.searches), zero_results: Number(base.zero_results) };
  dmc = randomUUID();
  sub = randomUUID();
  otherDmc = randomUUID();
  operatorless = randomUUID();
  pkg = randomUUID();
  hotel1 = randomUUID();
  hotel2 = randomUUID();
  hotel3 = randomUUID();
  await pool.query("INSERT INTO packages(id,name) VALUES($1,$2)", [pkg, `Scout package ${tag}`]);
  await pool.query(
    `INSERT INTO agencies(id,name,type,parent_agency_id,package_id) VALUES
       ($1,$5,'master',NULL,$6),($2,$7,'sub',$1,$6),($3,$8,'master',NULL,NULL),($4,$9,'master',NULL,NULL)`,
    [dmc, sub, otherDmc, operatorless,
      `Scout DMC ${tag}`, pkg, `Scout sub ${tag}`, `Scout other DMC ${tag}`, `Scout operatorless ${tag}`]
  );
  await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'agent',true)", [pkg]);
  await pool.query(
    "INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$4,$5,'Test','active'),($2,$4,$6,'Test','active'),($3,$7,$8,'Test','active')",
    [hotel1, hotel2, hotel3, dmc, `Scout Hotel 1 ${tag}`, `Scout Hotel 2 ${tag}`, otherDmc, `Scout Hotel 3 ${tag}`]
  );
  // The agent row is normally seeded by the AG6 migration. Tests create it explicitly so
  // step 1 can run before the seed exists.
  await pool.query(
    `INSERT INTO ai_agents(id,name,function_name,model,enabled,daily_token_budget)
     VALUES('4scout','4SCOUT','scout','test-model',true,200000)
     ON CONFLICT (id) DO UPDATE SET enabled=true`
  );
  const now = new Date();
  const at = (hoursAgo: number) => new Date(now.getTime() - hoursAgo * 3_600_000);
  // DMC + sub-agency searches.
  await search({ agency: dmc, region: regions.a, hotel: hotel1, booked: true, hoursAgo: 1 });
  await search({ agency: dmc, region: regions.a, hotel: hotel1, zero: true, hoursAgo: 2 });
  await search({ agency: dmc, region: regions.b, hotel: hotel2, booked: true, hoursAgo: 24 });
  await search({ agency: dmc, region: regions.a, hotel: hotel1, hoursAgo: 48 });
  await search({ agency: sub, region: regions.a, zero: true, hoursAgo: 24 });
  // Another DMC's searches must never appear in the first DMC's book.
  await search({ agency: otherDmc, region: regions.other, hotel: hotel3, hoursAgo: 1 });
  await search({ agency: otherDmc, region: regions.other, hotel: hotel3, zero: true, hoursAgo: 2 });
  await search({ agency: otherDmc, region: regions.other, hotel: hotel3, hoursAgo: 3 });
  // Outside the weekly window.
  await search({ agency: dmc, region: regions.old, hotel: hotel1, booked: true, hoursAgo: 24 * 30 });
});

after(async () => {
  if (skip) return;
  await pool.query("DELETE FROM query_log WHERE region_id LIKE $1", [`SC-%-${tag}`]);
  await pool.query("DELETE FROM hotels WHERE name LIKE $1", [`Scout Hotel % ${tag}`]);
  await pool.query("DELETE FROM agencies WHERE id = ANY($1)", [[dmc, sub, otherDmc, operatorless]]);
  await pool.query("DELETE FROM package_modules WHERE package_id=$1", [pkg]);
  await pool.query("DELETE FROM packages WHERE id=$1", [pkg]);
  await pool.end();
});

async function search(o: {
  agency: string; region: string; hotel?: string; zero?: boolean; booked?: boolean; hoursAgo: number;
}) {
  await pool.query(
    `INSERT INTO query_log(id,actor_kind,agency_id,region_id,hotel_id,check_in,check_out,result_count,
       zero_result,booked_booking_id,created_at)
     VALUES($1,'dmc',$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [randomUUID(), o.agency, o.region, o.hotel ?? null, checkIn, checkIn,
      o.zero ? 0 : 5, Boolean(o.zero), o.booked ? randomUUID() : null,
      new Date(Date.now() - o.hoursAgo * 3_600_000)]
  );
}

async function load() {
  const toolsMod = await import("../../server/ai/tools/scout");
  const agentMod = await import("../../server/ai/agents/4scout");
  return { ...toolsMod, ...agentMod };
}

const ctx = (tenantId: string | null) => ({ tenantId, runId: randomUUID(), agentId: "4scout" });
const call = async (tools: any[], name: string, input: unknown, tenantId: string | null) => {
  const tool = tools.find(t => t.name === name);
  assert.ok(tool, `${name} tool is missing`);
  return JSON.parse(await tool.run(input, ctx(tenantId)));
};
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

test("SC1: top searched destinations and hotels come from the query log", { skip }, async () => {
  const { scoutTools } = await load();
  const tools = scoutTools(pool);
  const destinations = await call(tools, "topSearchedDestinations", { from: daysAgo(7), to: daysAgo(0) }, dmc);
  assert.equal(destinations[0].region_id, regions.a);
  assert.equal(Number(destinations[0].searches), 4);
  assert.equal(Number(destinations[0].zero_results), 2);
  assert.ok(destinations.some((r: any) => r.region_id === regions.b));
  assert.ok(!destinations.some((r: any) => r.region_id === regions.other), "another DMC must not appear");
  assert.ok(!destinations.some((r: any) => r.region_id === regions.old), "outside the window must not appear");

  const hotels = await call(tools, "topSearchedHotels", { from: daysAgo(7), to: daysAgo(0) }, dmc);
  assert.equal(hotels[0].hotel_id, hotel1);
  assert.equal(hotels[0].hotel_name, `Scout Hotel 1 ${tag}`);
  assert.equal(Number(hotels[0].searches), 3);
  assert.equal(Number(hotels[0].zero_results), 1);
  assert.ok(!hotels.some((r: any) => r.hotel_id === hotel3), "another DMC's hotel must not appear");
});

test("SC2: zero-result searches and lost demand are scoped to the DMC and its sub-agencies", { skip }, async () => {
  const { scoutTools } = await load();
  const tools = scoutTools(pool);

  const zero = await call(tools, "zeroResultSearches", { from: daysAgo(7), to: daysAgo(0) }, dmc);
  assert.equal(zero.reduce((n: number, r: any) => n + Number(r.searches ?? r.zero_results ?? 0), 0), 2);
  assert.ok(!zero.some((r: any) => r.region_id === regions.other), "another DMC's zero results must not appear");

  const lost = await call(tools, "lostDemand", { from: daysAgo(7), to: daysAgo(0) }, dmc);
  const row = lost.find((r: any) => r.region_id === regions.a && r.check_in === checkIn);
  assert.ok(row, "lost demand for the DMC destination is missing");
  assert.equal(Number(row.searches), 3);
  assert.ok(!lost.some((r: any) => r.region_id === regions.other), "another DMC's lost demand must not appear");
});

test("SC3: weekly summary counts searches, zero results, bookings and lost demand", { skip }, async () => {
  const { scoutTools } = await load();
  const tools = scoutTools(pool);
  const sum = (rows: any[], key: string) => rows.reduce((n: number, r: any) => n + Number(r[key] ?? 0), 0);

  const own = await call(tools, "weeklySearchSummary", { weeks: 1 }, dmc);
  assert.equal(sum(own, "searches"), 5);
  assert.equal(sum(own, "zero_results"), 2);
  assert.equal(sum(own, "booked"), 2);
  assert.equal(sum(own, "lost"), 3);

  const everything = await call(tools, "weeklySearchSummary", { weeks: 1 }, null);
  assert.equal(sum(everything, "searches") - operatorBaseline.searches, 8, "operator sees every DMC");
  assert.equal(sum(everything, "zero_results") - operatorBaseline.zero_results, 3);
});

test("SC4: a DMC agent sees only its own book through the mocked model loop", { skip }, async () => {
  const { scoutTools, makeScoutAgent, SCOUT_AGENT_ID } = await load();
  const { runAgent } = await import("../../server/ai/runtime");
  const prompts: any[] = [];
  const model = {
    complete: async (req: any) => {
      prompts.push(structuredClone(req));
      if (prompts.length === 1) return {
        content: [{ type: "tool_use", id: "sc-1", name: "topSearchedDestinations", input: { from: daysAgo(7), to: daysAgo(0) } }],
        stopReason: "tool_use", inputTokens: 1, outputTokens: 1,
      };
      return { content: [{ type: "text", text: "Search summary ready" }], stopReason: "end_turn", inputTokens: 1, outputTokens: 1 };
    },
  };
  const store = {
    tokensUsedToday: async () => 0, startRun: async () => randomUUID(),
    addUsage: async () => {}, finishRun: async () => {}, audit: async () => {},
    enqueueApproval: async () => { throw new Error("SC4 must not queue an approval"); },
  };
  const agent = makeScoutAgent({ enabled: true, model: "test-model", dailyTokenBudget: 200000 }, scoutTools(pool));
  assert.equal(agent.id, SCOUT_AGENT_ID);
  const result = await runAgent({ store, model }, agent, { tenantId: dmc, trigger: "test", prompt: "Where do my users search?" });
  assert.equal(result.status, "done");
  const toolResult = JSON.stringify(prompts[1]);
  assert.ok(toolResult.includes(regions.a), "the DMC's own destination must reach the model");
  assert.ok(!toolResult.includes(regions.other), "another DMC's destination must not reach the model");
});

test("SC5: DMC package gate hides and locks the agent; a package member gets on/off", { skip }, async () => {
  const { scoutCardState, runScoutAgent } = await load();
  assert.equal(await scoutCardState(pool, null), "on", "operator sees the agent as on");
  assert.equal(await scoutCardState(pool, dmc), "on", "DMC with the agent package sees on");
  assert.equal(await scoutCardState(pool, sub), "locked", "a sub-agency does not own the agent");
  assert.equal(await scoutCardState(pool, operatorless), "locked", "a DMC without the agent package is locked");
  assert.equal(await scoutCardState(pool, randomUUID()), "locked", "unknown tenant is locked");

  await pool.query("UPDATE package_modules SET enabled=false WHERE package_id=$1 AND module='agent'", [pkg]);
  try {
    assert.equal(await scoutCardState(pool, dmc), "locked", "package agent module off means locked");
    let modelCalls = 0;
    const result = await runScoutAgent(pool, dmc, { trigger: "test", prompt: "search report" }, {
      model: { complete: async () => { modelCalls++; throw new Error("LOCKED_AGENT_RAN"); } },
    });
    assert.equal(result.status, "disabled");
    assert.equal(modelCalls, 0, "a locked agent must not call the model");
  } finally {
    await pool.query("UPDATE package_modules SET enabled=true WHERE package_id=$1 AND module='agent'", [pkg]);
  }
});

test("SC6: a change is proposed into approvals, never executed directly", { skip }, async () => {
  const { scoutTools, makeScoutAgent } = await load();
  const { runAgent } = await import("../../server/ai/runtime");
  const queued: any[] = [];
  const model = {
    complete: async () => queued.length === 0
      ? { content: [{ type: "tool_use", id: "sc-2", name: "proposeSearchAction",
          input: { action: "request_allotment", region_id: regions.a, check_in: checkIn, reason: "Lost demand" } }],
          stopReason: "tool_use", inputTokens: 1, outputTokens: 1 }
      : { content: [{ type: "text", text: "Proposal awaits approval" }], stopReason: "end_turn", inputTokens: 1, outputTokens: 1 },
  };
  const store = {
    tokensUsedToday: async () => 0, startRun: async () => randomUUID(),
    addUsage: async () => {}, finishRun: async () => {}, audit: async () => {},
    enqueueApproval: async (a: any) => { queued.push(a); return "approval-1"; },
  };
  const tools = scoutTools(pool);
  const proposal = tools.find(t => t.name === "proposeSearchAction");
  assert.ok(proposal, "proposeSearchAction tool is missing");
  assert.equal(proposal.risk, "medium", "a change must not be low risk");
  await assert.rejects(proposal.run({ action: "request_allotment", region_id: regions.a, check_in: checkIn, reason: "Lost demand" }, ctx(dmc)),
    /APPROVAL_REQUIRED/, "the proposal tool must never execute a change");

  const agent = makeScoutAgent({ enabled: true, model: "test-model", dailyTokenBudget: 200000 }, tools);
  for (const tenantId of [dmc, null]) {
    queued.length = 0;
    const pending = { ...model };
    const result = await runAgent({ store, model: pending }, agent, { tenantId, trigger: "test", prompt: "Fix lost demand" });
    assert.equal(result.status, "done");
    assert.equal(queued.length, 1, "exactly one proposal must wait for a human");
    assert.equal(queued[0].action, "proposeSearchAction");
    assert.equal(queued[0].risk, "medium");
    assert.equal(queued[0].tenantId, tenantId, "DMC proposals belong to the DMC; operator proposals to the owner");
    assert.deepEqual(queued[0].payload.action, "request_allotment");
  }
});

test("SC7: every analytics tool is read-only", { skip }, async () => {
  const { scoutTools } = await load();
  const tools = scoutTools(pool);
  for (const name of ["topSearchedDestinations", "topSearchedHotels", "zeroResultSearches", "lostDemand", "weeklySearchSummary"]) {
    const tool = tools.find(t => t.name === name);
    assert.ok(tool, `${name} tool is missing`);
    assert.equal(tool.risk, "low", `${name} must be read-only`);
  }
});

// SC8-SC10 (#401): 4SCOUT must build its model client like runner.ts — createModelClient, provider-aware.
// The runs are made through a fake DB so no ai_runs / ai_audit rows land in the real database:
// ai_audit is append-only and a real run would leak rows that block the fixture cleanup.
type ProviderCall = { url: string; auth: string | undefined; body: any };

function providerFetch(reply: unknown, calls: ProviderCall[]): typeof fetch {
  return (async (url: any, init: any) => {
    calls.push({ url: String(url), auth: init?.headers?.authorization ?? init?.headers?.["x-api-key"], body: JSON.parse(init.body) });
    return { ok: true, status: 200, json: async () => reply } as any;
  }) as unknown as typeof fetch;
}

const deepseekReply = () => ({
  choices: [{ finish_reason: "stop", message: { role: "assistant", content: "Search report ready" } }],
  usage: { prompt_tokens: 10, completion_tokens: 5 },
});
const anthropicReply = () => ({ content: [{ type: "text", text: "Search report ready" }], usage: { input_tokens: 10, output_tokens: 5 } });

async function withEnv(env: Record<string, string | undefined>, fn: () => Promise<unknown>) {
  const saved = { ...process.env };
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try { return await fn(); } finally {
    for (const key of Object.keys(env)) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

async function withFetch(fake: typeof fetch, fn: () => Promise<unknown>) {
  const saved = globalThis.fetch;
  globalThis.fetch = fake;
  try { return await fn(); } finally { globalThis.fetch = saved; }
}

// A recording fake DB: every query gets the agent/agency row shape it needs, and run-finishing
// UPDATEs against ai_runs are captured so no real ai_runs / ai_audit rows are written
// (ai_audit is append-only, so leaked rows would break the fixture cleanup).
function fakeScoutDb(agentModel = "test-model") {
  const finishes: { status: string; error: string | null }[] = [];
  const agentRow = { enabled: true, model: agentModel, daily_token_budget: 200000 };
  const agencyRow = { type: "master", package_id: "pkg", agent_enabled: true };
  const db = {
    async query(sql: string, params: any[]) {
      if (/UPDATE ai_runs SET status/i.test(sql)) {
        finishes.push({ status: String(params[1]), error: params[2] ?? null });
        return { rows: [] };
      }
      if (/FROM ai_agents/i.test(sql)) return { rows: [agentRow] };
      if (/FROM agencies/i.test(sql)) return { rows: [agencyRow] };
      // INSERT ... RETURNING id (ai_runs, ledger_entries) and the token-count SELECT both
      // read rows[0]; one id-shaped row satisfies them without touching a real table.
      return { rows: [{ id: randomUUID(), n: 0 }] };
    },
  };
  return { db: db as any, finishes };
}

test("SC8: with AI_PROVIDER=deepseek and only DEEPSEEK_API_KEY, a 4SCOUT run reaches the DeepSeek client", { skip }, async () => {
  const { runScoutAgent } = await load();
  const { db } = fakeScoutDb();

  const calls: ProviderCall[] = [];
  const result = await withEnv(
    { AI_PROVIDER: "deepseek", DEEPSEEK_API_KEY: "sk-deepseek-test-SECRET", ANTHROPIC_API_KEY: undefined, AI_MODEL: undefined },
    () => withFetch(providerFetch(deepseekReply(), calls),
      () => runScoutAgent(db, dmc, { trigger: "test", prompt: "Weekly search report" })),
  );

  assert.notEqual(result.status, "disabled", "the agent must run, not come back disabled");
  assert.equal(result.status, "done", `run must finish done, got ${result.status}`);
  assert.ok(/search report/i.test(result.text), "the model's answer must come back");
  assert.equal(calls.length, 1, "exactly one provider call must happen");
  assert.equal(calls[0].url, "https://api.deepseek.com/chat/completions", "the DeepSeek endpoint must be hit");
  assert.equal(calls[0].auth, "Bearer sk-deepseek-test-SECRET", "the DeepSeek key must be used");
  // #567: a model id from another provider family never reaches the wire; the DeepSeek default does.
  assert.equal(calls[0].body.model, "deepseek-chat", "a foreign agent-row model id is sanitized to the DeepSeek default");
});

test("SC8b: a DeepSeek-family agent-row model id is sent unchanged", { skip }, async () => {
  const { runScoutAgent } = await load();
  const { db } = fakeScoutDb("deepseek-reasoner");

  const calls: ProviderCall[] = [];
  const result = await withEnv(
    { AI_PROVIDER: "deepseek", DEEPSEEK_API_KEY: "sk-deepseek-test-SECRET", ANTHROPIC_API_KEY: undefined, AI_MODEL: undefined },
    () => withFetch(providerFetch(deepseekReply(), calls),
      () => runScoutAgent(db, dmc, { trigger: "test", prompt: "Weekly search report" })),
  );

  assert.equal(result.status, "done");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.model, "deepseek-reasoner", "a same-family model id must pass through");
});

test("SC9: options.apiKey still pins the Anthropic key and options.model still wins (existing behaviour)", { skip }, async () => {
  const { runScoutAgent } = await load();

  await withEnv({ AI_PROVIDER: undefined, ANTHROPIC_API_KEY: undefined, DEEPSEEK_API_KEY: "sk-deepseek-test-SECRET", AI_MODEL: undefined }, async () => {
    // options.apiKey must keep working exactly as before: it pins the Anthropic key.
    const calls: ProviderCall[] = [];
    const { db: pinDb, finishes: pinFinishes } = fakeScoutDb();
    const r = await withFetch(providerFetch(anthropicReply(), calls),
      () => runScoutAgent(pinDb, dmc, { trigger: "test", prompt: "Weekly search report" }, { apiKey: "sk-ant-test-SECRET" }));
    assert.equal(pinFinishes.at(-1)?.status, "done", "the pinned-key run must finish done");
    assert.equal(r.status, "done");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://api.anthropic.com/v1/messages", "options.apiKey means the Anthropic client");
    assert.equal(calls[0].auth, "sk-ant-test-SECRET");

    // options.model still short-circuits provider selection entirely.
    let modelCalls = 0;
    const { db: modelDb, finishes: modelFinishes } = fakeScoutDb();
    const r2 = await runScoutAgent(modelDb, dmc, { trigger: "test", prompt: "Weekly search report" }, {
      model: { complete: async () => { modelCalls++; throw new Error("SC9_MOCK_RAN"); } },
    });
    assert.equal(modelCalls, 1, "the injected model must be used");
    assert.equal(r2.status, "failed");
    assert.match(String(modelFinishes.at(-1)?.error ?? ""), /SC9_MOCK_RAN/, "the mock failure must surface in the run error");
  });
});

test("SC10: with no key at all the run fails as AI_NOT_CONFIGURED, not AI_PROVIDER_", { skip }, async () => {
  const { runScoutAgent } = await load();
  const { db, finishes } = fakeScoutDb();

  const result = await withEnv(
    { AI_PROVIDER: undefined, ANTHROPIC_API_KEY: undefined, DEEPSEEK_API_KEY: undefined, AI_MODEL: undefined },
    () => runScoutAgent(db, dmc, { trigger: "test", prompt: "Weekly search report" }),
  );
  assert.notEqual(result.status, "disabled");
  assert.equal(result.status, "failed", `run must fail, got ${result.status}`);
  assert.match(String(finishes.at(-1)?.error ?? ""), /AI_NOT_CONFIGURED/, "the failure must be AI_NOT_CONFIGURED");
});
