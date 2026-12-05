import { createRoutedModelClient, guestProcessingAvailability, NoProviderError } from "../../server/ai/router";
import type { ProviderRecord } from "../../server/ai/router";
import test from "node:test";
import assert from "node:assert/strict";
import { aiConfig, createModelClient, isAiConfigured, DeepSeekClient, AnthropicClient } from "../../server/ai/model";
import type { ModelClient } from "../../server/ai/model";
import { aiCostEur } from "../../server/ai/cost";
import { runAgent } from "../../server/ai/runtime";
import type { AgentTool, RunStore } from "../../server/ai/runtime";
import { makePlatformAgent } from "../../server/ai/agents/registry";

const id = "11111111-1111-4111-8111-111111111111";
const ANTHROPIC_KEY = "sk-ant-test-SECRET";
const DEEPSEEK_KEY = "sk-deepseek-test-SECRET";

type Call = { url: string; init: any; body: any };
function fakeFetch(status: number, reply: unknown, calls: Call[] = [], headers: Record<string, string> = {}) {
  const impl = (async (url: string, init: any) => {
    calls.push({ url: String(url), init, body: JSON.parse(init.body) });
    return { ok: status >= 200 && status < 300, status, json: async () => reply, headers: { get: (k: string) => headers[k] ?? null } } as any;
  }) as unknown as typeof fetch;
  return impl;
}

// --- Provider selection ---------------------------------------------------------------------------------

test("P1: provider comes from AI_PROVIDER, else from the key that exists, else 'not configured'", () => {
  const both = { ANTHROPIC_API_KEY: ANTHROPIC_KEY, DEEPSEEK_API_KEY: DEEPSEEK_KEY };
  assert.equal(aiConfig(both).provider, "anthropic", "Anthropic wins by default while its key exists");
  assert.equal(aiConfig({ DEEPSEEK_API_KEY: DEEPSEEK_KEY }).provider, "deepseek", "DeepSeek is the interim provider");
  assert.equal(aiConfig({ ...both, AI_PROVIDER: "deepseek" }).provider, "deepseek", "AI_PROVIDER overrides the default");
  assert.equal(aiConfig({ ...both, AI_PROVIDER: "anthropic" }).provider, "anthropic");

  const none = aiConfig({});
  assert.equal(none.provider, null);
  assert.equal(none.configured, false);
  assert.equal(isAiConfigured({}), false);
  assert.equal(isAiConfigured({ ANTHROPIC_API_KEY: ANTHROPIC_KEY }), true);

  // An explicit provider without its own key is not configured, even if the other key is present.
  const wrongKey = aiConfig({ AI_PROVIDER: "deepseek", ANTHROPIC_API_KEY: ANTHROPIC_KEY });
  assert.equal(wrongKey.provider, "deepseek");
  assert.equal(wrongKey.configured, false);
  assert.equal(isAiConfigured({ AI_PROVIDER: "deepseek", ANTHROPIC_API_KEY: ANTHROPIC_KEY }), false);
});

test("P2: model comes from AI_MODEL with a per-provider safe default", () => {
  assert.equal(aiConfig({ DEEPSEEK_API_KEY: DEEPSEEK_KEY }).model, "deepseek-chat");
  assert.equal(aiConfig({ ANTHROPIC_API_KEY: ANTHROPIC_KEY }).model, "claude-sonnet-5-5");
  assert.equal(aiConfig({ DEEPSEEK_API_KEY: DEEPSEEK_KEY, AI_MODEL: "deepseek-reasoner" }).model, "deepseek-reasoner");
  assert.equal(aiConfig({ ANTHROPIC_API_KEY: ANTHROPIC_KEY, AI_MODEL: "  " }).model, "claude-sonnet-5-5");
});

// --- Not configured -------------------------------------------------------------------------------------

test("P3: without any key the client still exists and refuses cleanly with AI_NOT_CONFIGURED", async () => {
  const client = createModelClient({}, fakeFetch(200, {}));
  await assert.rejects(
    client.complete({ model: "m", system: "s", messages: [{ role: "user", content: "hi" }], tools: [], maxTokens: 10 }),
    /AI_NOT_CONFIGURED/);
});

// --- DeepSeek mapping -----------------------------------------------------------------------------------

test("P4: DeepSeekClient speaks the OpenAI-compatible API and maps our blocks both ways", async () => {
  const calls: Call[] = [];
  const reply = {
    choices: [{
      finish_reason: "tool_calls",
      message: {
        role: "assistant",
        content: "Kontrol ediyorum",
        tool_calls: [{ id: "call_1", type: "function", function: { name: "listTodayBookings", arguments: "{\"limit\":5}" } }],
      },
    }],
    usage: { prompt_tokens: 120, completion_tokens: 30 },
  };
  const client = new DeepSeekClient({ apiKey: DEEPSEEK_KEY, fetchImpl: fakeFetch(200, reply, calls) });
  const out = await client.complete({
    model: "deepseek-chat",
    system: "system prompt",
    messages: [
      { role: "user", content: "bugünkü rezervasyonlar" },
      { role: "assistant", content: [{ type: "tool_use", id: "call_0", name: "getBooking", input: { id } }] },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "call_0", content: "{\"ok\":true}" }] },
    ],
    tools: [{ name: "listTodayBookings", description: "today", input_schema: { type: "object", properties: { limit: { type: "number" } } } }],
    maxTokens: 500,
  });

  const call = calls[0];
  assert.equal(call.url, "https://api.deepseek.com/chat/completions");
  assert.equal(call.init.method, "POST");
  assert.equal(call.init.headers.authorization, `Bearer ${DEEPSEEK_KEY}`);
  assert.equal(call.body.model, "deepseek-chat");
  assert.equal(call.body.max_tokens, 500);
  assert.deepEqual(call.body.messages[0], { role: "system", content: "system prompt" });
  assert.deepEqual(call.body.messages[1], { role: "user", content: "bugünkü rezervasyonlar" });
  const assistant = call.body.messages[2];
  assert.equal(assistant.role, "assistant");
  assert.equal(assistant.tool_calls[0].id, "call_0");
  assert.equal(assistant.tool_calls[0].function.name, "getBooking");
  assert.deepEqual(JSON.parse(assistant.tool_calls[0].function.arguments), { id });
  assert.deepEqual(call.body.messages[3], { role: "tool", tool_call_id: "call_0", content: "{\"ok\":true}" });
  assert.deepEqual(call.body.tools, [{
    type: "function",
    function: { name: "listTodayBookings", description: "today", parameters: { type: "object", properties: { limit: { type: "number" } } } },
  }]);

  assert.deepEqual(out.content, [
    { type: "text", text: "Kontrol ediyorum" },
    { type: "tool_use", id: "call_1", name: "listTodayBookings", input: { limit: 5 } },
  ]);
  assert.equal(out.stopReason, "tool_use");
  assert.equal(out.inputTokens, 120);
  assert.equal(out.outputTokens, 30);
});

test("P5: DeepSeek failures name the provider status and never leak the key", async () => {
  const client = new DeepSeekClient({ apiKey: DEEPSEEK_KEY, fetchImpl: fakeFetch(429, { error: "rate" }) });
  await assert.rejects(
    client.complete({ model: "deepseek-chat", system: "s", messages: [{ role: "user", content: "x" }], tools: [], maxTokens: 10 }),
    (error: Error) => {
      assert.match(error.message, /AI_PROVIDER_429/);
      assert.ok(!error.message.includes(DEEPSEEK_KEY), "the key must never appear in an error");
      return true;
    });
});

// --- Anthropic stays the same through the factory -------------------------------------------------------

test("P6: the factory builds an Anthropic client when that is the configured provider", async () => {
  const calls: Call[] = [];
  const reply = { content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 5, output_tokens: 2 } };
  const client = createModelClient({ ANTHROPIC_API_KEY: ANTHROPIC_KEY }, fakeFetch(200, reply, calls));
  assert.ok((client as unknown) instanceof AnthropicClient);
  const out = await client.complete({ model: "claude-sonnet-5-5", system: "s", messages: [{ role: "user", content: "x" }], tools: [], maxTokens: 20 });
  assert.equal(calls[0].url, "https://api.anthropic.com/v1/messages");
  assert.equal(calls[0].init.headers["x-api-key"], ANTHROPIC_KEY);
  assert.equal(out.inputTokens, 5);
  assert.equal(out.outputTokens, 2);
});

// --- Same runtime behaviour on both providers -----------------------------------------------------------

const runtimeCase = (model: ModelClient) => async () => {
  const queued: any[] = [], audited: string[] = [], ran: string[] = [];
  const store: RunStore = {
    tokensUsedToday: async () => 0,
    startRun: async () => id,
    addUsage: async () => {},
    finishRun: async () => {},
    audit: async e => { audited.push(e.action); },
    enqueueApproval: async a => { queued.push(a); return id; },
  };
  const refund: AgentTool = {
    name: "requestRefund", description: "refund", input_schema: { type: "object" }, risk: "high",
    amountEur: (i: any) => i.amount, summarize: (i: any) => `Refund ${i.amount} EUR`,
    ownerOnly: async () => true,
    run: async () => { ran.push("refund"); return "executed"; },
  };
  const agent = makePlatformAgent("accounting", { enabled: true, model: "m", dailyTokenBudget: 1000 }, [refund]);
  const result = await runAgent({ store, model }, agent, { tenantId: null, trigger: "test", prompt: "refund" });
  assert.equal(result.status, "done");
  assert.deepEqual(ran, []);
  assert.equal(queued.length, 1);
  assert.equal(queued[0].ownerOnly, true);
  assert.ok(audited.includes("tool.queued_for_approval"));
};

test("P7: DeepSeek drives the same runtime: the loss-making action still waits for the owner", async () => {
  let step = 0;
  const reply = () => (++step === 1
    ? { choices: [{ finish_reason: "tool_calls", message: { content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "requestRefund", arguments: "{\"amount\":900}" } }] } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }
    : { choices: [{ finish_reason: "stop", message: { content: "Onaya gönderildi" } }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
  const fetchImpl = (async () => ({ ok: true, status: 200, json: async () => reply() }) as any) as unknown as typeof fetch;
  await runtimeCase(new DeepSeekClient({ apiKey: DEEPSEEK_KEY, fetchImpl }))();
});

test("P8: Anthropic drives the same runtime: the loss-making action still waits for the owner", async () => {
  let step = 0;
  const reply = () => (++step === 1
    ? { content: [{ type: "tool_use", id: "c1", name: "requestRefund", input: { amount: 900 } }], stop_reason: "tool_use", usage: { input_tokens: 10, output_tokens: 5 } }
    : { content: [{ type: "text", text: "Onaya gönderildi" }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 5 } });
  const fetchImpl = (async () => ({ ok: true, status: 200, json: async () => reply() }) as any) as unknown as typeof fetch;
  await runtimeCase(new AnthropicClient(ANTHROPIC_KEY, fetchImpl))();
});

// --- Cost per provider ----------------------------------------------------------------------------------

test("P9: the AI cost line is priced per provider and never free", () => {
  const tokens = [10_000, 4_000] as const;
  const anthropic = aiCostEur("claude-sonnet-5-5", tokens[0], tokens[1], "anthropic");
  const deepseek = aiCostEur("deepseek-chat", tokens[0], tokens[1], "deepseek");
  assert.ok(anthropic > 0 && deepseek > 0);
  assert.ok(deepseek < anthropic, "DeepSeek list prices are below Anthropic's");
  assert.equal(aiCostEur("deepseek-chat", 1000, 0), aiCostEur("deepseek-chat", 1000, 0, "deepseek"),
    "the provider is inferred from the model id when it is not passed");
  assert.ok(aiCostEur("unknown-deepseek-model", 1000, 1000, "deepseek") > 0, "unknown models fall back to a provider default");
});

test("ATLAS guest processing diagnosis distinguishes policy from unavailable configuration without routing", () => {
  const p: ProviderRecord = {
    id: "deepseek", model: "fixture-model", tier: 1, costRank: 1, sortOrder: 1, enabled: true, dataClasses: ["public"],
  };
  const ready = () => true;
  assert.equal(guestProcessingAvailability([p], 1, 1, ready), "policy_blocked");
  assert.equal(guestProcessingAvailability([p], 1, 1, () => false), "unavailable");
  assert.equal(guestProcessingAvailability([{ ...p, enabled: false }], 1, 1, ready), "unavailable");
  assert.equal(guestProcessingAvailability([{ ...p, tier: 2 }], 1, 1, ready), "unavailable");
  assert.equal(guestProcessingAvailability([p], 2, 2, ready), "unavailable");
  assert.equal(guestProcessingAvailability([], 1, 1, ready), "unavailable");
  const cleared: ProviderRecord = { ...p, id: "anthropic", dataClasses: ["guest-personal"] };
  assert.equal(guestProcessingAvailability([p, cleared], 1, 1, ready), "eligible");
  assert.equal(guestProcessingAvailability([p, cleared], 1, 1, row => row.id === p.id), "policy_blocked");
  assert.deepEqual(p.dataClasses, ["public"]);
});

test("ATLAS: a blocked guest route reports its reason without contacting an external model", async () => {
  const row = { id: "deepseek", model: "deepseek-chat", tier: 1, cost_rank: 1, sort_order: 1, enabled: true, data_classes: ["public"] };
  const db = { query: async () => ({ rows: [row] }) } as unknown as Parameters<typeof createRoutedModelClient>[0];
  let externalCalls = 0;
  const fetchImpl: typeof fetch = async () => { externalCalls++; throw new Error("Unexpected provider call"); };
  const request = { model: "deepseek-chat", system: "", messages: [], tools: [], maxTokens: 16 };
  for (const [env, reason] of [[{}, "unavailable"], [{ ["DEEPSEEK_" + "API_KEY"]: "synthetic-ci-value" }, "policy_blocked"]] as const) {
    const client = createRoutedModelClient(db, { env, fetchImpl, dataClass: "guest-personal" });
    await assert.rejects(client.complete(request), (err: unknown) =>
      err instanceof NoProviderError && err.message === "AI_NO_PROVIDER" && err.guestProcessing === reason);
  }
  assert.equal(externalCalls, 0);
});

test("ATLAS consent binds actor, exact question and current provider policy, and can be claimed only once", async () => {
  const {makeRequest,decide,isApproved,consentPolicy}=await import("../../server/ai/chat-consent");
  const requests=new Map<string,any[]>(), grants=new Set<string>(), events:string[]=[];
  const db={async query(sql:string,args:any[]=[]){
    if(sql.startsWith("DELETE"))return {rows:[]};
    if(sql.startsWith("INSERT INTO ai_atlas_chat_consent_requests")){requests.set(args[0],args.slice(1));return {rows:[]};}
    if(sql.startsWith("UPDATE")){
      const saved=requests.get(args[0]);
      if(!saved||saved.length!==3||!saved.every((x,i)=>x===args[i+1]))return {rows:[]};
      saved.push(args[4]);return {rows:[{id:args[0]}]};
    }
    if(sql.startsWith("INSERT INTO ai_atlas_chat_consents"))grants.add(JSON.stringify(args));
    else if(sql.startsWith("INSERT INTO ai_audit"))events.push(args[0]);
    else if(sql.startsWith("SELECT"))return {rows:grants.has(JSON.stringify(args))?[{}]:[]};
    else throw Error("Unexpected query");
    return {rows:[]};
  }};
  const policy=consentPolicy(["approved-fixture"]), next=consentPolicy(["new-fixture"]);
  const id=await makeRequest(db,"actor",policy,"synthetic request");
  assert.equal(await isApproved(db,"actor",policy),false);
  assert.equal(await decide(db,"other",policy,id,"synthetic request",true),false);
  assert.equal(await decide(db,"actor",next,id,"synthetic request",true),false);
  assert.equal(await decide(db,"actor",policy,id,"different request",true),false);
  assert.deepEqual(await Promise.all([decide(db,"actor",policy,id,"synthetic request",true),decide(db,"actor",policy,id,"synthetic request",true)]),[true,false]);
  assert.equal(await isApproved(db,"actor",policy),true);
  assert.equal(await isApproved(db,"actor",next),false);
  const cancelled=await makeRequest(db,"other",policy,"synthetic cancellation");
  assert.equal(await decide(db,"other",policy,cancelled,"synthetic cancellation",false),true);
  assert.equal(await decide(db,"other",policy,cancelled,"synthetic cancellation",true),false);
  assert.equal(await isApproved(db,"other",policy),false);
  assert.deepEqual(events,["atlas.chat_consent.approved","atlas.chat_consent.cancelled"]);
});
