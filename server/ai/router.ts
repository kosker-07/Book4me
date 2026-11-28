// S2 A4 — provider-neutral, paid Model Router.
// One router for every platform and DMC agent (ATLAS included). It chooses only operator-enabled, contracted
// paid providers, starts at the cheapest, escalates on failure/timeout/low confidence, and never goes above the
// DMC/platform max tier. No free model and no BYOK: the provider id is a closed set, enforced here and by a
// CHECK in migration 169.
import type { ModelClient, ModelReply, Message, ToolSpec } from "./model";
import { createModelClient } from "./model";
import type { Db } from "./store";

export type PaidProviderId = "anthropic" | "deepseek";
export const PAID_PROVIDERS: readonly PaidProviderId[] = ["anthropic", "deepseek"] as const;
export const isPaidProvider = (id: unknown): id is PaidProviderId => id === "anthropic" || id === "deepseek";

export interface ProviderRecord {
  id: PaidProviderId;
  model: string;
  /** Capability tier; a higher tier is more capable and usually more expensive. */
  tier: number;
  /** Lower is cheaper; the router walks providers in ascending cost_rank. */
  costRank: number;
  sortOrder: number;
  enabled: boolean;
}

export interface RouterRequest { model: string; system: string; messages: Message[]; tools: ToolSpec[]; maxTokens: number }

export interface Attempt {
  provider: PaidProviderId;
  /**
   * Logical call number of this attempt (1-based, one per provider call). The meter claims a call by
   * (run, callNo), so a fallback attempt needs its own number: reusing the previous one would drop its
   * usage, and numbering by step would collide with the next step's call.
   */
  callNo?: number;
  /** The catalogue model behind this attempt; metering prices a late reply by it. */
  model?: string;
  tier: number;
  costRank: number;
  ok: boolean;
  escalated: boolean;
  error?: string;
  /** The provider ran past the router timeout; its request was cancelled before the next attempt. */
  timedOut?: boolean;
  /** Tokens billed by a provider call that answered only after its timeout (late usage still costs money). */
  inputTokens?: number;
  outputTokens?: number;
  lateReply?: boolean;
}

export interface RouteOptions {
  providers: ProviderRecord[];
  /** DMC (or platform) maximum tier. A provider above it is never chosen, under any condition. */
  maxTier: number;
  /** Optional higher starting tier for a task type; still capped by maxTier. */
  startTier?: number;
  /** Builds the client for one provider. Injected so tests never touch the network. */
  clientFor: (provider: ProviderRecord) => ModelClient;
  /** Quality check; a false answer treats the reply as low confidence and escalates. */
  accept?: (reply: ModelReply) => boolean;
  /** Called once per attempt (A2 metering hook). Mocked until #1198 lands. */
  onAttempt?: (attempt: Attempt) => void | Promise<void>;
  /**
   * Called when a timed-out attempt answers after its timeout, with the tokens the provider already billed.
   * The attempt row was persisted before that reply arrived, so metering and the run trail need this hook.
   */
  onLateUsage?: (attempt: Attempt) => void | Promise<void>;
  timeoutMs?: number;
}

export interface RouteResult { reply: ModelReply; provider: PaidProviderId; attempts: Attempt[] }

export class NoProviderError extends Error {
  constructor() { super("AI_NO_PROVIDER"); this.name = "NoProviderError"; }
}
export class AllProvidersFailedError extends Error {
  readonly attempts: Attempt[];
  constructor(lastError: string, attempts: Attempt[]) {
    super(lastError || "AI_ALL_PROVIDERS_FAILED");
    this.name = "AllProvidersFailedError";
    this.attempts = attempts;
  }
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string, onTimeout?: () => void): Promise<T> {
  let timer: any;
  const timeout = new Promise<T>((_, reject) => {
    timer = setTimeout(() => { onTimeout?.(); reject(new Error(label)); }, ms);
    // Do not keep the process alive for a timeout that already lost the race.
    if (timer && typeof timer.unref === "function") timer.unref();
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Eligible = enabled, a paid contracted provider, inside [startTier, maxTier]; ordered cheapest first. */
export function eligibleProviders(providers: ProviderRecord[], maxTier: number, startTier = 1): ProviderRecord[] {
  const from = Math.max(1, Math.trunc(startTier));
  const cap = Math.max(1, Math.trunc(maxTier));
  return providers
    .filter(p => p.enabled && isPaidProvider(p.id) && p.tier >= from && p.tier <= cap)
    .sort((a, b) => a.costRank - b.costRank || a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
}

/** A metering hook must never turn a successful, already-paid reply into a second paid call. */
async function notifyHook(hook: ((attempt: Attempt) => void | Promise<void>) | undefined, attempt: Attempt, name: string): Promise<void> {
  if (!hook) return;
  try {
    await hook(attempt);
  } catch (error) {
    console.warn(`ai router: ${name} hook failed:`, String((error as Error)?.message ?? error).slice(0, 300));
  }
}

const notifyAttempt = (hook: RouteOptions["onAttempt"], attempt: Attempt) => notifyHook(hook, attempt, "onAttempt");
const notifyLateUsage = (hook: RouteOptions["onLateUsage"], attempt: Attempt) => notifyHook(hook, attempt, "onLateUsage");

/**
 * Runs one request through the cheap -> expensive ladder. Any error, timeout or failed quality check moves to
 * the next eligible provider. When none is eligible the call fails closed (NoProviderError) so the caller can
 * queue the job and alert the operator; when every eligible provider fails it throws AllProvidersFailedError.
 */
export async function routeCall(req: RouterRequest, opts: RouteOptions): Promise<RouteResult> {
  const candidates = eligibleProviders(opts.providers, opts.maxTier, opts.startTier ?? 1);
  if (candidates.length === 0) throw new NoProviderError();
  const timeoutMs = opts.timeoutMs ?? 60_000;
  const attempts: Attempt[] = [];
  let lastError = "AI_ALL_PROVIDERS_FAILED";
  let index = 0;
  for (const provider of candidates) {
    const escalated = index > 0;
    index++;
    // One controller per attempt: a timeout cancels the provider request instead of leaving it billable.
    const controller = new AbortController();
    let failedAttempt: Attempt | null = null;
    try {
      // The catalogue owns the model for each provider: the request's agent-row id never reaches a foreign API.
      const pending = opts.clientFor(provider).complete({ ...req, model: provider.model, signal: controller.signal });
      // A provider that answers only after the timeout was still billed; keep its usage on that attempt.
      void pending.then(reply => {
        if (failedAttempt?.error !== "AI_TIMEOUT") return;
        failedAttempt.inputTokens = reply.inputTokens;
        failedAttempt.outputTokens = reply.outputTokens;
        failedAttempt.lateReply = true;
        // The attempt was persisted before this reply landed, so metering needs its own hook.
        void notifyLateUsage(opts.onLateUsage, failedAttempt);
      }, () => { /* the cancellation itself is not an attempt */ });
      const reply = await withTimeout(pending, timeoutMs, "AI_TIMEOUT", () => controller.abort());
      if (opts.accept && !opts.accept(reply)) throw new Error("AI_LOW_CONFIDENCE");
      const attempt: Attempt = { provider: provider.id, model: provider.model, tier: provider.tier, costRank: provider.costRank, ok: true, escalated };
      attempts.push(attempt);
      await notifyAttempt(opts.onAttempt, attempt);
      return { reply: { ...reply, model: reply.model ?? provider.model, provider: provider.id }, provider: provider.id, attempts };
    } catch (error) {
      // A call we cancelled is a timeout, whatever the client's abort error says.
      lastError = controller.signal.aborted ? "AI_TIMEOUT" : String((error as Error)?.message ?? error).slice(0, 300);
      const attempt: Attempt = { provider: provider.id, model: provider.model, tier: provider.tier, costRank: provider.costRank, ok: false, escalated, error: lastError };
      if (lastError === "AI_TIMEOUT") attempt.timedOut = true;
      failedAttempt = attempt;
      attempts.push(attempt);
      await notifyAttempt(opts.onAttempt, attempt);
    }
  }
  throw new AllProvidersFailedError(lastError, attempts);
}

const mapProvider = (row: Record<string, unknown>): ProviderRecord => ({
  id: String(row.id) as PaidProviderId,
  model: String(row.model),
  tier: Number(row.tier),
  costRank: Number(row.cost_rank),
  sortOrder: Number(row.sort_order ?? 0),
  enabled: row.enabled === true,
});

/** The operator's ordered provider catalogue. */
export async function listProviders(db: Db): Promise<ProviderRecord[]> {
  const { rows } = await db.query(
    "SELECT id, model, tier, cost_rank, sort_order, enabled FROM ai_providers ORDER BY cost_rank, sort_order, id");
  return rows.map(mapProvider);
}

/** The tier of the provider whose model the agent row names; that model is the run's intended cap. */
export function tierForModel(providers: ProviderRecord[], model: string): number | undefined {
  const wanted = model.trim().toLowerCase();
  const tiers = providers
    .filter(p => p.enabled && isPaidProvider(p.id) && p.model.trim().toLowerCase() === wanted)
    .map(p => p.tier);
  return tiers.length ? Math.max(...tiers) : undefined;
}

/** Highest enabled tier, the platform default cap when no DMC tier is known yet. */
export function highestTier(providers: ProviderRecord[]): number {
  const tiers = providers.filter(p => p.enabled && isPaidProvider(p.id)).map(p => p.tier);
  return tiers.length ? Math.max(...tiers) : 1;
}

export interface ProviderSetting { id: PaidProviderId; enabled: boolean; order: number; costRank: number }

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

/**
 * Validates an operator provider order/setting list. Returns INVALID_AI_SETTING for anything that is not a
 * contracted paid provider, for any key-shaped field (no key column exists), and for malformed rows.
 */
export function parseProviderSettings(input: unknown): { error?: string; value?: ProviderSetting[] } {
  const list = Array.isArray(input) ? input : null;
  if (!list || list.length === 0) return { error: "INVALID_AI_SETTING" };
  const seen = new Set<string>();
  const value: ProviderSetting[] = [];
  for (const entry of list) {
    if (!isObject(entry)) return { error: "INVALID_AI_SETTING" };
    if (Object.keys(entry).some(k => !["id", "enabled", "order", "costRank"].includes(k))) return { error: "INVALID_AI_SETTING" };
    if (!isPaidProvider(entry.id)) return { error: "INVALID_AI_SETTING" };
    if (seen.has(entry.id)) return { error: "INVALID_AI_SETTING" };
    if (typeof entry.enabled !== "boolean" || !isCount(entry.order) || !isCount(entry.costRank)) return { error: "INVALID_AI_SETTING" };
    seen.add(entry.id);
    value.push({ id: entry.id, enabled: entry.enabled, order: entry.order, costRank: entry.costRank });
  }
  return { value };
}

/** Persists provider enable/order/cost changes in one statement set; the operator owns the list. */
export async function saveProviderSettings(db: Db, settings: ProviderSetting[]): Promise<ProviderRecord[]> {
  for (const s of settings) {
    await db.query(
      "UPDATE ai_providers SET enabled=$2, sort_order=$3, cost_rank=$4 WHERE id=$1",
      [s.id, s.enabled, s.order, s.costRank]);
  }
  return listProviders(db);
}

/** Stores the chosen provider and the escalation trail on the run; ai_runs is the single record. */
export async function recordRoute(db: Db, runId: string, result: { provider: PaidProviderId | null; attempts: Attempt[] }): Promise<void> {
  await db.query("UPDATE ai_runs SET provider=$2, attempts=$3::jsonb WHERE id=$1",
    [runId, result.provider, JSON.stringify(result.attempts)]);
}

export interface RoutedClientOptions {
  maxTier?: number;
  /**
   * The model the agent row names for this run. Its provider tier becomes the run's cap, so a DMC run never
   * escalates above the tier it was configured for. An explicit `maxTier` still wins.
   */
  capModel?: string;
  startTier?: number;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  accept?: (reply: ModelReply) => boolean;
  onAttempt?: (attempt: Attempt) => void | Promise<void>;
  /** Late usage from a timed-out provider (see `RouteOptions.onLateUsage`); metering belongs here. */
  onLateUsage?: (attempt: Attempt) => void | Promise<void>;
  /** Called with the route a successful call took, right before the reply is returned. */
  onRoute?: (result: RouteResult) => void;
  timeoutMs?: number;
}

/**
 * A ModelClient backed by the router: every complete() call reads the operator's catalogue and walks it.
 * Used by the three agent entry points so platform and DMC agents share one route.
 */
export function createRoutedModelClient(db: Db, options: RoutedClientOptions = {}): ModelClient {
  // One monotonic counter per client (one per run): every provider call takes the next number, so a
  // fallback is billed as its own call and a late reply keeps the number its attempt was given.
  let nextCallNo = 1;
  return {
    async complete(req) {
      const providers = await listProviders(db);
      const env = options.env ?? process.env;
      // A database without the operator catalogue (pre-169) keeps the existing aiConfig client. Once any
      // contracted paid row exists the router owns the call, and a missing eligible provider fails closed.
      if (!providers.some(p => isPaidProvider(p.id))) return createModelClient(env, options.fetchImpl).complete(req);
      const result = await routeCall(req, {
        providers,
        maxTier: options.maxTier ?? (options.capModel ? tierForModel(providers, options.capModel) : undefined) ?? highestTier(providers),
        startTier: options.startTier,
        // A per-provider client keeps the key lookup and the model-family guard in one place.
        clientFor: p => createModelClient({ ...env, AI_PROVIDER: p.id, AI_MODEL: p.model }, options.fetchImpl),
        accept: options.accept,
        onAttempt: async attempt => {
          if (attempt.callNo === undefined) attempt.callNo = nextCallNo++;
          await notifyAttempt(options.onAttempt, attempt);
        },
        onLateUsage: options.onLateUsage,
        timeoutMs: options.timeoutMs,
      });
      options.onRoute?.(result);
      // The reply carries the provider, model and call number that answered, so metering prices and claims
      // this call by them; a fallback reply names the number of the attempt that succeeded.
      return { ...result.reply, callNo: result.attempts.at(-1)?.callNo };
    },
  };
}

export interface RoutedModel { model: ModelClient; record: (runId: string | null) => Promise<void> }

/** One routed client for an agent entry point; `record` stores the route it took on the finished run. */
export function routedAgentModel(db: Db, options: RoutedClientOptions = {}): RoutedModel {
  let last: RouteResult | null = null;
  // The run id arrives with `record`; a late reply can land after it, so keep it for the re-write below.
  let runId: string | null = null;
  // One agent run makes several model calls; the escalation trail on the run is the sum of all of them.
  const attempts: Attempt[] = [];
  const model = createRoutedModelClient(db, {
    ...options,
    // Collect every attempt here, not in `onRoute`: when every provider fails the route never succeeds and
    // `onRoute` never runs, so a success-only hook would drop the whole trail of a failed run.
    onAttempt: async attempt => { attempts.push(attempt); await notifyAttempt(options.onAttempt, attempt); },
    // A timed-out provider answers after its attempt row was written: meter the tokens, then re-write the trail
    // so `lateReply` and the billed tokens reach `ai_runs`.
    onLateUsage: async attempt => {
      await notifyLateUsage(options.onLateUsage, attempt);
      if (!runId) return;
      try {
        await recordRoute(db, runId, { provider: last?.provider ?? null, attempts });
      } catch (error) {
        console.warn("ai router: late usage trail write failed:", String((error as Error)?.message ?? error).slice(0, 300));
      }
    },
    onRoute: result => { last = result; options.onRoute?.(result); },
  });
  return {
    model,
    record: async id => {
      runId = id;
      if (!id) return;
      // A call where every provider failed leaves `last` null but still has a trail worth storing.
      if (!last && attempts.length === 0) return;
      await recordRoute(db, id, { provider: last?.provider ?? null, attempts });
    },
  };
}
