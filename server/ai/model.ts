// Model client: the runtime talks to this interface only, so the agent loop can be swapped (SDK spike) without
// touching approvals, budgets or audit. AnthropicClient uses plain fetch (no new package).
export interface ToolSpec { name: string; description: string; input_schema: Record<string, unknown> }
export type Block = { type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: any } | { type: "tool_result"; tool_use_id: string; content: string; is_error?: boolean };
export interface Message { role: "user" | "assistant"; content: string | Block[] }
export interface ModelReply { content: Block[]; stopReason: string; inputTokens: number; outputTokens: number; /** Model actually sent to the provider (may differ from the requested id). */ model?: string; /** Paid provider that answered (set by the router); metering prices by it, not by a global default. */ provider?: "anthropic" | "deepseek"; /** Logical call this reply answers (set by the router); a retry reuses it, a fallback does not. */ callNo?: number }
/** One model request. `signal` lets the router cancel a provider call that ran past its timeout. */
export interface CompleteRequest { model: string; system: string; messages: Message[]; tools: ToolSpec[]; maxTokens: number; signal?: AbortSignal }
export interface ModelClient { complete(req: CompleteRequest): Promise<ModelReply> }

/** Safe fallback when neither the operator (AI_MODEL) nor the agent row names a model. */
export const DEFAULT_MODEL = "claude-sonnet-5-5";

/** AI_MODEL from the environment wins; a blank or missing value keeps the safe default. */
export function resolveModelId(env: Record<string, string | undefined> = process.env): string {
  const value = typeof env.AI_MODEL === "string" ? env.AI_MODEL.trim() : "";
  return value || DEFAULT_MODEL;
}

/** DeepSeek model ids all start with "deepseek"; Anthropic ids do not. */
const isDeepSeekModel = (model: string): boolean => model.trim().toLowerCase().startsWith("deepseek");

const FAMILY_DEFAULTS = { anthropic: DEFAULT_MODEL, deepseek: "deepseek-chat" } as const;

/** A provider never receives another provider's model id (DeepSeek answers 400 to those). */
function modelForProvider(provider: "anthropic" | "deepseek", requested: string): string {
  const wanted = requested.trim();
  const foreign = wanted !== "" && (provider === "deepseek" ? !isDeepSeekModel(wanted) : isDeepSeekModel(wanted));
  return foreign || wanted === "" ? FAMILY_DEFAULTS[provider] : wanted;
}

export class AnthropicClient implements ModelClient {
  private readonly apiKey: string;
  private readonly fetchImpl: typeof fetch;
  private readonly defaultModel: string;
  constructor(apiKey: string, fetchImpl: typeof fetch = fetch, defaultModel: string = DEFAULT_MODEL) {
    if (!apiKey) throw new Error("AI_NOT_CONFIGURED");
    this.apiKey = apiKey; this.fetchImpl = fetchImpl; this.defaultModel = modelForProvider("anthropic", defaultModel);
  }
  async complete(req: CompleteRequest): Promise<ModelReply> {
    // The provider never receives another provider's model id; a seeded "deepseek-chat" falls back to ours.
    const model = isDeepSeekModel(req.model) ? this.defaultModel : req.model;
    const res = await this.fetchImpl("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": this.apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model, max_tokens: req.maxTokens, system: req.system, messages: req.messages, ...(req.tools.length ? { tools: req.tools } : {}) }),
      signal: req.signal,
    });
    if (!res.ok) throw new Error(`AI_PROVIDER_${res.status}`);
    const body = await res.json() as any;
    return { content: Array.isArray(body.content) ? body.content : [], stopReason: String(body.stop_reason ?? ""), inputTokens: Number(body.usage?.input_tokens ?? 0), outputTokens: Number(body.usage?.output_tokens ?? 0), model };
  }
}

// --- Provider switch ------------------------------------------------------------------------------------
// The owner may run the assistant on Anthropic or, while the Anthropic key is pending, on DeepSeek. Both sit
// behind ModelClient, so approvals, audit, budgets and the cost line do not care which one is active.
export type ProviderId = "anthropic" | "deepseek";

export const DEFAULT_MODELS: Record<ProviderId, string> = FAMILY_DEFAULTS;

export interface AiConfig { provider: ProviderId | null; apiKey: string; model: string; configured: boolean }

const keyFor = (env: Record<string, string | undefined>, provider: ProviderId): string =>
  String((provider === "anthropic" ? env.ANTHROPIC_API_KEY : env.DEEPSEEK_API_KEY) ?? "").trim();

/** AI_PROVIDER pins the provider; otherwise the key that exists wins (Anthropic first); otherwise none. */
export function aiConfig(env: Record<string, string | undefined> = process.env): AiConfig {
  const requested = String(env.AI_PROVIDER ?? "").trim().toLowerCase();
  let provider: ProviderId | null = null;
  if (requested === "anthropic" || requested === "deepseek") provider = requested;
  else if (keyFor(env, "anthropic")) provider = "anthropic";
  else if (keyFor(env, "deepseek")) provider = "deepseek";
  const apiKey = provider ? keyFor(env, provider) : "";
  const model = String(env.AI_MODEL ?? "").trim() || DEFAULT_MODELS[provider ?? "anthropic"];
  return { provider, apiKey, model, configured: provider !== null && apiKey !== "" };
}

export const isAiConfigured = (env: Record<string, string | undefined> = process.env): boolean => aiConfig(env).configured;

/** No key yet: the runtime still runs, every model call fails cleanly so the UI can say "AI not configured". */
const notConfiguredClient: ModelClient = { complete: async () => { throw new Error("AI_NOT_CONFIGURED"); } };

export class DeepSeekClient implements ModelClient {
  private readonly apiKey: string;
  private readonly fetchImpl: typeof fetch;
  private readonly defaultModel: string;
  constructor(options: { apiKey: string; fetchImpl?: typeof fetch; defaultModel?: string }) {
    if (!options.apiKey) throw new Error("AI_NOT_CONFIGURED");
    this.apiKey = options.apiKey;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.defaultModel = modelForProvider("deepseek", String(options.defaultModel ?? ""));
  }

  async complete(req: CompleteRequest): Promise<ModelReply> {
    // DeepSeek rejects Anthropic ids with HTTP 400; an agent row seeded with one must not break the chat.
    const model = isDeepSeekModel(req.model) ? req.model : this.defaultModel;
    const body: Record<string, unknown> = {
      model,
      max_tokens: req.maxTokens,
      messages: [{ role: "system", content: req.system }, ...req.messages.flatMap(toOpenAiMessages)],
    };
    if (req.tools.length) {
      body.tools = req.tools.map(t => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input_schema } }));
    }
    const res = await this.fetchImpl("https://api.deepseek.com/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${this.apiKey}` },
      body: JSON.stringify(body),
      signal: req.signal,
    });
    if (!res.ok) throw new Error(`AI_PROVIDER_${res.status}`);
    const json = await res.json() as any;
    const choice = json?.choices?.[0] ?? {};
    const message = choice.message ?? {};
    const content: Block[] = [];
    if (typeof message.content === "string" && message.content) content.push({ type: "text", text: message.content });
    for (const call of Array.isArray(message.tool_calls) ? message.tool_calls : []) {
      let input: any = {};
      try { input = JSON.parse(call?.function?.arguments ?? "{}"); } catch { input = {}; }
      content.push({ type: "tool_use", id: String(call?.id ?? ""), name: String(call?.function?.name ?? ""), input });
    }
    return {
      content,
      stopReason: choice.finish_reason === "tool_calls" ? "tool_use" : String(choice.finish_reason ?? ""),
      inputTokens: Number(json?.usage?.prompt_tokens ?? 0),
      outputTokens: Number(json?.usage?.completion_tokens ?? 0),
      model,
    };
  }
}

/** Our tool_use/tool_result blocks become OpenAI tool_calls and role:'tool' messages. */
function toOpenAiMessages(message: Message): any[] {
  if (typeof message.content === "string") return [{ role: message.role, content: message.content }];
  const blocks = message.content;
  if (message.role === "assistant") {
    const text = blocks.filter(b => b.type === "text").map(b => (b as any).text).join("\n");
    const calls = blocks.filter((b): b is Extract<Block, { type: "tool_use" }> => b.type === "tool_use")
      .map(b => ({ id: b.id, type: "function", function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) } }));
    return [{
      role: "assistant",
      content: text || null,
      ...(calls.length ? { tool_calls: calls } : {}),
    }];
  }
  return blocks.map(b => b.type === "tool_result"
    ? { role: "tool", tool_call_id: b.tool_use_id, content: b.content }
    : { role: "user", content: (b as any).text ?? "" });
}

/** Builds the active provider's client from the environment; never throws when the key is missing. */
export function createModelClient(env: Record<string, string | undefined> = process.env, fetchImpl: typeof fetch = fetch): ModelClient {
  const config = aiConfig(env);
  if (!config.configured) return notConfiguredClient;
  if (config.provider === "deepseek") return new DeepSeekClient({ apiKey: config.apiKey, fetchImpl, defaultModel: config.model });
  return new AnthropicClient(config.apiKey, fetchImpl, config.model);
}
