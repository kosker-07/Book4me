// S2 A1/A2 (#1198): per-DMC AI package, usage meter and monthly quota.
// One row per agency in ai_packages. A missing row (or enabled=false) means no AI for that DMC: its AI
// routes answer 404 and no model call is made, while booking, voucher and document paths stay untouched.
import type { Db } from "./store";
import type { QuotaHold, QuotaReservations } from "./runtime";
import { recordOwnerNotification } from "./owner-notify";
import { platformOwnerAgency } from "../platform-owner";

export const AI_TIERS = ["economy", "standard", "premium"] as const;
export type AiTier = (typeof AI_TIERS)[number];
export const QUOTA_THRESHOLDS = [80, 100] as const;

export interface AiPrice { amount: number | null; currency: string }
export interface AiPackage {
  agencyId: string;
  enabled: boolean;
  package: string | null;
  allowedAgents: string[];
  monthlyQuota: number | null;
  maxTier: AiTier | null;
  price: AiPrice;
  usedPct: number | null;
}

const amount = (value: unknown): number | null =>
  value === null || value === undefined ? null : Number(value);

export async function readAiPackage(db: Db, agencyId: string): Promise<AiPackage | null> {
  const row = (await db.query(
    `SELECT agency_id, enabled, package, allowed_agents, monthly_quota, max_tier, price_amount, price_currency
       FROM ai_packages WHERE agency_id = $1`, [agencyId])).rows[0];
  return row ? toPackage(row) : null;
}

function toPackage(row: any): AiPackage {
  return {
    agencyId: row.agency_id,
    enabled: row.enabled === true,
    package: row.package ?? null,
    allowedAgents: Array.isArray(row.allowed_agents) ? row.allowed_agents : [],
    monthlyQuota: amount(row.monthly_quota),
    maxTier: row.max_tier ?? null,
    price: { amount: amount(row.price_amount), currency: String(row.price_currency ?? "EUR") },
    usedPct: amount(row.used_pct),
  };
}

export interface AiPackageInput {
  enabled?: boolean;
  package?: string | null;
  allowedAgents?: string[];
  monthlyQuota?: number | null;
  maxTier?: AiTier | null;
  price?: { amount: number | null; currency?: string };
}

const AGENT_RE = /^[a-z0-9][a-z0-9._-]{0,99}$/;

/** Returns null when the body is not a valid AI package setting (the route answers 400 INVALID_AI_SETTING). */
export function validateAiPackageInput(body: unknown): AiPackageInput | null {
  if (body === null || typeof body !== "object" || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  const keys = ["enabled", "package", "allowedAgents", "monthlyQuota", "maxTier", "price"];
  if (Object.keys(b).length === 0 || Object.keys(b).some(k => !keys.includes(k))) return null;
  if ("enabled" in b && typeof b.enabled !== "boolean") return null;
  if ("package" in b && b.package !== null && (typeof b.package !== "string" || b.package.length === 0 || b.package.length > 40)) return null;
  if ("allowedAgents" in b) {
    if (!Array.isArray(b.allowedAgents) || b.allowedAgents.length > 50) return null;
    if (b.allowedAgents.some(a => typeof a !== "string" || !AGENT_RE.test(a))) return null;
  }
  if ("monthlyQuota" in b) {
    const q = b.monthlyQuota;
    if (q !== null && (!Number.isSafeInteger(q) || (q as number) < 0 || (q as number) > 1_000_000_000_000)) return null;
  }
  if ("maxTier" in b && b.maxTier !== null && !AI_TIERS.includes(b.maxTier as AiTier)) return null;
  if ("price" in b) {
    const p = b.price;
    if (p === null || typeof p !== "object" || Array.isArray(p)) return null;
    const price = p as Record<string, unknown>;
    if (Object.keys(price).some(k => k !== "amount" && k !== "currency")) return null;
    if (!("amount" in price) || (price.amount !== null && (typeof price.amount !== "number" || !Number.isFinite(price.amount) || price.amount < 0 || price.amount > 1_000_000))) return null;
    if ("currency" in price && (typeof price.currency !== "string" || !/^[A-Z]{3}$/.test(price.currency))) return null;
  }
  return b as AiPackageInput;
}

export async function writeAiPackage(db: Db, agencyId: string, input: AiPackageInput, actorId: string | null): Promise<AiPackage> {
  const row = (await db.query(
    `INSERT INTO ai_packages(agency_id, enabled, package, allowed_agents, monthly_quota, max_tier, price_amount, price_currency, updated_by)
     VALUES ($1::uuid, COALESCE($2::boolean,false), $3::text, COALESCE($4::text[],'{}'), $5::bigint,
             $6::text, $7::numeric, COALESCE($8::text,'EUR'), $9::uuid)
     ON CONFLICT (agency_id) DO UPDATE SET
       enabled = COALESCE($2::boolean, ai_packages.enabled),
       package = CASE WHEN $10 THEN $3::text ELSE ai_packages.package END,
       allowed_agents = COALESCE($4::text[], ai_packages.allowed_agents),
       monthly_quota = CASE WHEN $11 THEN $5::bigint ELSE ai_packages.monthly_quota END,
       max_tier = CASE WHEN $12 THEN $6::text ELSE ai_packages.max_tier END,
       price_amount = CASE WHEN $13 THEN $7::numeric ELSE ai_packages.price_amount END,
       price_currency = COALESCE($8::text, ai_packages.price_currency),
       updated_at = now(), updated_by = $9
     RETURNING agency_id, enabled, package, allowed_agents, monthly_quota, max_tier, price_amount, price_currency`,
    [agencyId, input.enabled ?? null, input.package ?? null, input.allowedAgents ?? null,
      input.monthlyQuota ?? null, input.maxTier ?? null, input.price?.amount ?? null,
      input.price?.currency ?? null, actorId,
      "package" in input, "monthlyQuota" in input, "maxTier" in input, "price" in input])).rows[0];
  return toPackage(row);
}

/** The agency that pays for a run: the tenant itself, or the operator record for a platform run. */
export async function meterAgencyId(db: Db, tenantId: string | null): Promise<string | null> {
  if (tenantId) return tenantId;
  return (await platformOwnerAgency(db as any))?.id ?? null;
}

const MONTH = "to_char(now(), 'YYYY-MM')";

/** Tokens this calendar month. null means "no metered call yet", which is different from zero usage. */
export async function monthlyTokens(db: Db, agencyId: string): Promise<number | null> {
  const row = (await db.query(
    `SELECT SUM(COALESCE(tokens_in, 0) + COALESCE(tokens_out, 0)) AS n,
            count(*) FILTER (WHERE tokens_in IS NOT NULL OR tokens_out IS NOT NULL) AS known
       FROM ai_usage_records
      WHERE agency_id = $1 AND created_at >= date_trunc('month', now())`, [agencyId])).rows[0];
  if (!row || Number(row.known) === 0) return null;
  return Number(row.n ?? 0);
}

export async function usedPct(db: Db, agencyId: string): Promise<number | null> {
  const pkg = await readAiPackage(db, agencyId);
  if (!pkg || pkg.monthlyQuota === null || pkg.monthlyQuota <= 0) return null;
  const used = await monthlyTokens(db, agencyId);
  if (used === null) return null;
  return Math.round((used / pkg.monthlyQuota) * 10000) / 100;
}

async function recordAlerts(db: Db, agencyId: string, pct: number, period: string): Promise<void> {
  for (const threshold of QUOTA_THRESHOLDS) {
    if (pct < threshold) continue;
    const row = (await db.query(
      `INSERT INTO ai_quota_alerts(agency_id, threshold, period) VALUES ($1,$2,$3)
       ON CONFLICT (agency_id, threshold, period) DO NOTHING RETURNING threshold`,
      [agencyId, threshold, period])).rows[0];
    if (!row) continue;
    try {
      await recordOwnerNotification(db, `ai_quota:${agencyId}:${threshold}:${period}`,
        { kind: "alert", function: "budget", risk: threshold >= 100 ? "high" : "medium" },
        `AI package quota at ${threshold}% for agency ${agencyId}`);
    } catch (error) {
      console.error("owner notification failed after AI quota alert", error);
    }
  }
}

const currentPeriod = async (db: Db): Promise<string> =>
  (await db.query(`SELECT ${MONTH} AS period`)).rows[0]?.period ?? "";

/** True when the package quota for this month is spent: at 100 % no model call is made. */
export async function quotaExceeded(db: Db, agencyId: string | null): Promise<boolean> {
  if (!agencyId) return false;
  const pct = await usedPct(db, agencyId);
  if (pct === null) return false;
  await recordAlerts(db, agencyId, pct, await currentPeriod(db));
  return pct >= 100;
}

export async function quotaExceededForTenant(db: Db, tenantId: string | null): Promise<boolean> {
  return quotaExceeded(db, await meterAgencyId(db, tenantId));
}

/** The share of the month one model call may spend before it is metered. A step asks the provider for at
 *  most 2000 output tokens and its input fits in the other half, so one call cannot take a large slice. */
export const CALL_TOKEN_CAP = 4000;

/** One transaction on a pooled connection, so the package row lock covers the checks and the insert.
 *  A bare query function (unit fake) has no connection: the body runs as-is, without a lock. */
async function inTransaction<T>(db: Db, body: (q: Db["query"]) => Promise<T>): Promise<T> {
  const connect = (db as Db & { connect?: unknown }).connect;
  if (typeof connect !== "function") return body(db.query);
  const client = await (db as unknown as { connect: () => Promise<{ query: Db["query"]; release?: () => void }> }).connect();
  const q: Db["query"] = (sql, params) => client.query(sql, params);
  try {
    await client.query("BEGIN");
    const out = await body(q);
    await client.query("COMMIT");
    return out;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release?.(); }
}

/**
 * Reserves this call's share of the meter agency's month (#1198 A2). The budget is min(cap, what is left
 * after metered usage and the other open holds), so it never hands out more than the month holds, and the
 * package row lock serialises parallel runs. granted=false means the month has no room for one more call.
 */
export async function reserveMonthlyQuota(db: Db, agencyId: string | null, runId: string, callNo: number, requested: number = CALL_TOKEN_CAP): Promise<QuotaHold> {
  if (!agencyId) return { granted: true, reservationId: null };
  return inTransaction(db, async q => {
    const pkg = (await q("SELECT monthly_quota FROM ai_packages WHERE agency_id = $1 FOR UPDATE", [agencyId])).rows[0];
    // No row (or a zero/null quota) means the package has no monthly limit to reserve.
    if (!pkg || pkg.monthly_quota === null || !(Number(pkg.monthly_quota) > 0)) return { granted: true, reservationId: null };
    const quota = Number(pkg.monthly_quota);
    const used = Number((await q(
      `SELECT COALESCE(SUM(COALESCE(tokens_in, 0) + COALESCE(tokens_out, 0)), 0) AS n
         FROM ai_usage_records
        WHERE agency_id = $1 AND created_at >= date_trunc('month', now())`, [agencyId])).rows[0]?.n ?? 0);
    const held = Number((await q(
      `SELECT COALESCE(SUM(budget), 0) AS n FROM ai_monthly_reservations
        WHERE agency_id = $1 AND state = 'reserved' AND created_at >= date_trunc('month', now())`, [agencyId])).rows[0]?.n ?? 0);
    const remaining = Math.max(0, quota - used - held);
    if (remaining <= 0) return { granted: false, reservationId: null };
    const budget = Math.min(Math.max(1, Math.floor(requested)), remaining);
    const created = (await q(
      `INSERT INTO ai_monthly_reservations(agency_id, run_id, call_no, budget) VALUES ($1,$2,$3,$4)
       ON CONFLICT (run_id, call_no) WHERE state = 'reserved' DO NOTHING RETURNING id`,
      [agencyId, runId, callNo, budget])).rows[0];
    if (created) return { granted: true, reservationId: created.id };
    // A retried reserve of the same call finds its own open hold instead of taking a second share.
    const own = (await q(
      "SELECT id FROM ai_monthly_reservations WHERE run_id = $1 AND call_no = $2 AND state = 'reserved'",
      [runId, callNo])).rows[0];
    return { granted: true, reservationId: own?.id ?? null };
  });
}

export async function reserveMonthlyQuotaForTenant(db: Db, tenantId: string | null, runId: string, callNo: number): Promise<QuotaHold> {
  return reserveMonthlyQuota(db, await meterAgencyId(db, tenantId), runId, callNo);
}

/** Gives back every hold the run still has open. A run that ends without a metered reply keeps nothing. */
export async function releaseMonthlyQuota(db: Db, runId: string): Promise<void> {
  await db.query("UPDATE ai_monthly_reservations SET state = 'released', released_at = now() WHERE run_id = $1 AND state = 'reserved'", [runId]);
}

/** The reservation hooks the agent runtime takes: one gate for every entry point. */
export const monthlyQuotaGate = (db: Db): QuotaReservations => ({
  reserve: (tenantId, runId, callNo) => reserveMonthlyQuotaForTenant(db, tenantId, runId, callNo),
  release: runId => releaseMonthlyQuota(db, runId),
});

export interface AiUsageRecordInput {
  agencyId: string | null;
  agentId: string | null;
  job: string | null;
  provider: string | null;
  model: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
  costEur: number | null;
  billableEur: number | null;
  status: "done" | "failed" | "timeout" | "quota_exceeded";
  idempotencyKey: string;
}

/** Inserts one usage record. A retry with the same key returns duplicate=true and writes nothing (A2-T04). */
export async function recordAiUsage(db: Db, usage: AiUsageRecordInput): Promise<{ id: number | null; duplicate: boolean }> {
  const row = (await db.query(
    `INSERT INTO ai_usage_records(agency_id, agent_id, job, provider, model, tokens_in, tokens_out,
       cost_eur, billable_eur, status, idempotency_key)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     ON CONFLICT (idempotency_key) DO NOTHING RETURNING id`,
    [usage.agencyId, usage.agentId, usage.job, usage.provider, usage.model, usage.tokensIn, usage.tokensOut,
      usage.costEur, usage.billableEur, usage.status, usage.idempotencyKey])).rows[0];
  return row ? { id: Number(row.id), duplicate: false } : { id: null, duplicate: true };
}

export interface UsageRow {
  agencyId: string | null;
  agent: string | null;
  runs: number;
  tokensIn: number | null;
  tokensOut: number | null;
  costEur: number | null;
  billableEur: number | null;
  currency: string;
}

/**
 * Usage grouped per agency and agent. costEur is the provider cost: the caller decides who may see it,
 * the DMC view drops it. An unknown token count stays null, never 0.
 */
export async function listAiUsage(db: Db, filter: { agencyId?: string | null; from?: string | null; to?: string | null }): Promise<UsageRow[]> {
  const rows = (await db.query(
    `SELECT u.agency_id, u.agent_id, count(*)::int AS runs,
            SUM(u.tokens_in)::bigint AS tokens_in, SUM(u.tokens_out)::bigint AS tokens_out,
            SUM(u.cost_eur) AS cost_eur, SUM(u.billable_eur) AS billable_eur,
            COALESCE(MAX(p.price_currency), 'EUR') AS currency
       FROM ai_usage_records u
       LEFT JOIN ai_packages p ON p.agency_id = u.agency_id
      WHERE ($1::uuid IS NULL OR u.agency_id = $1)
        AND ($2::date IS NULL OR u.created_at >= $2::date)
        AND ($3::date IS NULL OR u.created_at < $3::date + interval '1 day')
      GROUP BY u.agency_id, u.agent_id
      ORDER BY u.agency_id NULLS FIRST, u.agent_id`, [filter.agencyId ?? null, filter.from ?? null, filter.to ?? null])).rows;
  return rows.map(row => ({
    agencyId: row.agency_id,
    agent: row.agent_id,
    runs: Number(row.runs),
    tokensIn: amount(row.tokens_in),
    tokensOut: amount(row.tokens_out),
    costEur: amount(row.cost_eur),
    billableEur: amount(row.billable_eur),
    currency: String(row.currency ?? "EUR"),
  }));
}

/** Every DMC or sub-agency record with its package, for the operator list. */
export async function listAiPackages(db: Db): Promise<AiPackage[]> {
  const rows = (await db.query(
    `SELECT a.id AS agency_id, COALESCE(p.enabled, false) AS enabled, p.package,
            COALESCE(p.allowed_agents, '{}') AS allowed_agents, p.monthly_quota, p.max_tier,
            p.price_amount, p.price_currency,
            (SELECT CASE WHEN p.monthly_quota > 0 AND SUM(COALESCE(u.tokens_in,0)+COALESCE(u.tokens_out,0)) > 0
                         THEN round(SUM(COALESCE(u.tokens_in,0)+COALESCE(u.tokens_out,0)) * 10000.0 / p.monthly_quota)/100
                    END
               FROM ai_usage_records u
              WHERE u.agency_id = a.id AND u.created_at >= date_trunc('month', now())) AS used_pct
       FROM agencies a LEFT JOIN ai_packages p ON p.agency_id = a.id
      WHERE a.is_platform_owner IS NOT TRUE AND a.type IN ('master','sub')
      ORDER BY a.name, a.id`)).rows;
  return rows.map(toPackage);
}
