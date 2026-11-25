// S1-176b / owner report 23 Nov: staging with only DEEPSEEK_API_KEY set answered "AI not configured".
// The key was present; the run failed because the seeded agent model id (claude-sonnet-5-5) was sent to
// api.deepseek.com, which rejects it with HTTP 400, and the web mapped every failed run to that text.
// These cases pin the provider side of the contract: the active provider never receives another
// provider's model id, and a missing key still fails cleanly with AI_NOT_CONFIGURED.
import test from "node:test";
import assert from "node:assert/strict";
import { aiConfig, createModelClient } from "../../server/ai/model";
import { runAgent } from "../../server/ai/runtime";
import type { RunStore } from "../../server/ai/runtime";
import { makePlatformAgent } from "../../server/ai/agents/registry";

const DEEPSEEK_KEY = "sk-deepseek-chatfix-SECRET";
const ANTHROPIC_KEY = "sk-ant-chatfix-SECRET";

type Call = { url: string; body: any; headers: Record<string, string> };

/** The real DeepSeek endpoint refuses Anthropic model ids with HTTP 400 "Model Not Exist". */
function deepseekFetch(calls: Call[] = []) {
  return (async (url: string, init: any) => {
    const body = JSON.parse(init.body);
    calls.push({ url: String(url), body, headers: init.headers });
    if (!String(body.model).startsWith("deepseek")) {
      return { ok: false, status: 400, json: async () => ({ error: { message: "Model Not Exist" } }) } as any;
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ finish_reason: "stop", message: { role: "assistant", content: "Buradayım, nasıl yardımcı olabilirim?" } }],
        usage: { prompt_tokens: 12, completion_tokens: 8 },
      }),
    } as any;
  }) as unknown as typeof fetch;
}

function memoryStore(): RunStore & { statuses: Array<{ status: string; error?: string }>; usageModels: Array<string | undefined> } {
  const statuses: Array<{ status: string; error?: string }> = [];
  const usageModels: Array<string | undefined> = [];
  return {
    statuses,
    usageModels,
    tokensUsedToday: async () => 0,
    startRun: async () => "11111111-1111-4111-8111-111111111111",
    addUsage: async (_id, _input, _output, model) => { usageModels.push(model); },
    finishRun: async (_id, status, error) => { statuses.push({ status, error }); },
    audit: async () => {},
    enqueueApproval: async () => "22222222-2222-4222-8222-222222222222",
  };
}

// The owner-assistant row is seeded with an Anthropic model id (migration 033).
const ownerAgent = (model: string) =>
  makePlatformAgent("owner-assistant", { enabled: true, model, dailyTokenBudget: 10_000 }, []);

test("AIC-1: with only DEEPSEEK_API_KEY set the owner chat answers and the request uses the provider model", async () => {
  const env = { DEEPSEEK_API_KEY: DEEPSEEK_KEY }; // AI_PROVIDER and AI_MODEL unset, as on staging
  assert.equal(aiConfig(env).provider, "deepseek");
  assert.equal(aiConfig(env).configured, true);

  const calls: Call[] = [];
  const store = memoryStore();
  const result = await runAgent(
    { store, model: createModelClient(env, deepseekFetch(calls)) },
    ownerAgent("claude-sonnet-5-5"),
    { tenantId: null, trigger: "owner_question", prompt: "Merhaba" },
  );

  assert.equal(calls.length, 1, "one model call");
  assert.equal(calls[0].body.model, "deepseek-chat", "the seeded Anthropic id must not reach DeepSeek");
  assert.equal(result.status, "done");
  assert.match(result.text, /Buradayım/);
  assert.deepEqual(store.statuses, [{ status: "done", error: undefined }]);
  assert.deepEqual(store.usageModels, ["deepseek-chat"], "the run row records the model really used");
});

test("AIC-4: a provider rejection reports its real reason instead of silence", async () => {
  const store = memoryStore();
  const always400 = (async () => new Response("bad model", { status: 400 })) as unknown as typeof fetch;
  const result = await runAgent(
    { store, model: createModelClient({ DEEPSEEK_API_KEY: DEEPSEEK_KEY }, always400) },
    ownerAgent("claude-sonnet-5-5"),
    { tenantId: null, trigger: "owner_question", prompt: "Merhaba" },
  );
  assert.equal(result.status, "failed");
  assert.equal(result.error, "AI_PROVIDER_400");
  assert.deepEqual(store.statuses, [{ status: "failed", error: "AI_PROVIDER_400" }]);
});

test("AIC-2: a key with surrounding whitespace or a trailing newline still configures the provider", async () => {
  const padded = `  ${DEEPSEEK_KEY}\n`;
  assert.equal(aiConfig({ DEEPSEEK_API_KEY: padded }).configured, true);
  assert.equal(aiConfig({ DEEPSEEK_API_KEY: padded }).apiKey, DEEPSEEK_KEY);

  const calls: Call[] = [];
  const client = createModelClient({ DEEPSEEK_API_KEY: padded }, deepseekFetch(calls));
  await client.complete({ model: "deepseek-chat", system: "s", messages: [{ role: "user", content: "hi" }], tools: [], maxTokens: 10 });
  assert.equal(calls[0].headers.authorization, `Bearer ${DEEPSEEK_KEY}`, "the trimmed key is sent");
  assert.ok(!JSON.stringify(calls[0]).includes("\\n"), "no stray newline reaches the provider");
});

test("AIC-3: AI_PROVIDER=deepseek without its key is not configured and makes no request", async () => {
  const env = { AI_PROVIDER: "deepseek", ANTHROPIC_API_KEY: ANTHROPIC_KEY };
  assert.equal(aiConfig(env).configured, false);

  const calls: Call[] = [];
  const client = createModelClient(env, deepseekFetch(calls));
  await assert.rejects(
    client.complete({ model: "claude-sonnet-5-5", system: "s", messages: [{ role: "user", content: "hi" }], tools: [], maxTokens: 10 }),
    /AI_NOT_CONFIGURED/);
  assert.equal(calls.length, 0, "no HTTP call without a key");
});

test("AIC-5: a stale AI_MODEL from the other provider never becomes the default model", async () => {
  // AI_PROVIDER=deepseek plus a leftover AI_MODEL=claude-... must not resend the Anthropic id.
  const calls: Call[] = [];
  const deepseek = createModelClient({ AI_PROVIDER: "deepseek", AI_MODEL: "claude-sonnet-5-5", DEEPSEEK_API_KEY: DEEPSEEK_KEY }, deepseekFetch(calls));
  await deepseek.complete({ model: "claude-sonnet-5-5", system: "s", messages: [{ role: "user", content: "hi" }], tools: [], maxTokens: 10 });
  assert.equal(calls[0].body.model, "deepseek-chat", "the DeepSeek call uses a DeepSeek id");

  const anthropicCalls: Call[] = [];
  const anthropicFetch = (async (url: string, init: any) => {
    anthropicCalls.push({ url: String(url), body: JSON.parse(init.body), headers: init.headers });
    return { ok: true, status: 200, json: async () => ({ content: [], stop_reason: "end_turn", usage: {} }) } as any;
  }) as unknown as typeof fetch;
  const anthropic = createModelClient({ AI_PROVIDER: "anthropic", AI_MODEL: "deepseek-chat", ANTHROPIC_API_KEY: ANTHROPIC_KEY }, anthropicFetch);
  await anthropic.complete({ model: "deepseek-chat", system: "s", messages: [{ role: "user", content: "hi" }], tools: [], maxTokens: 10 });
  assert.equal(anthropicCalls[0].body.model, "claude-sonnet-5-5", "the Anthropic call falls back to a Claude id");
});
