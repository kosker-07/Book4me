// PostgreSQL implementation of the runtime's store.
import type { RunStore } from "./runtime";
import { recordOwnerNotification } from "./owner-notify";
import { aiCostEur, providerOfModel } from "./cost";
import { aiConfig, resolveModelId } from "./model";
export interface Db { query: (sql: string, params?: any[]) => Promise<{ rows: any[] }> }

// A pooled connection can open a transaction; a bare query function cannot. The ledger entry and its two lines
// must land in one transaction, otherwise the deferred balance trigger rejects the entry.
interface ClientLike { query: Db["query"]; release?: () => void }
const connectable = (db: Db): (() => Promise<ClientLike>) | null =>
  typeof (db as Db & { connect?: unknown }).connect === "function"
    ? () => (db as unknown as { connect: () => Promise<ClientLike> }).connect()
    : null;

export const pgRunStore = (db: Db): RunStore => ({
  async tokensUsedToday(agentId) {
    return Number((await db.query("SELECT COALESCE(SUM(input_tokens + output_tokens), 0) AS n FROM ai_runs WHERE agent_id = $1 AND started_at >= date_trunc('day', now())", [agentId])).rows[0]?.n ?? 0);
  },
  async startRun(agentId, tenantId, trigger) {
    return (await db.query("INSERT INTO ai_runs(agent_id, tenant_id, trigger) VALUES ($1,$2,$3) RETURNING id", [agentId, tenantId, trigger])).rows[0].id;
  },
  async addUsage(runId, input, output, calledModel) {
    // Price with the model this call used and the provider the operator runs on; AI_MODEL is only a fallback.
    const model = calledModel?.trim() || resolveModelId();
    const provider = aiConfig().provider ?? providerOfModel(model);
    const cost = aiCostEur(model, input, output, provider);
    const insert = (q: Db["query"]) => async () => {
      await q("UPDATE ai_runs SET input_tokens = input_tokens + $2, output_tokens = output_tokens + $3 WHERE id = $1", [runId, input, output]);
      // S2 A2 (#1198): one meter row per model call. The key is the run and its call number, so a retried
      // call cannot be counted twice. Billable is the share of the package price this usage consumes; the
      // provider cost stays operator-only.
      const run = (await q("SELECT COALESCE(tenant_id, (SELECT id FROM agencies WHERE is_platform_owner)) AS agency_id FROM ai_runs WHERE id = $1", [runId])).rows[0];
      const agencyId = run?.agency_id ?? null;
      const pkg = agencyId ? (await q("SELECT monthly_quota, price_amount FROM ai_packages WHERE agency_id = $1", [agencyId])).rows[0] : null;
      const tokens = input + output;
      const billable = pkg && Number(pkg.monthly_quota) > 0 && pkg.price_amount !== null
        ? (tokens * Number(pkg.price_amount)) / Number(pkg.monthly_quota) : null;
      const seq = Number((await q("SELECT count(*)::int AS n FROM ai_usage_records WHERE idempotency_key LIKE 'run:' || $1::text || ':call:%'", [runId])).rows[0]?.n ?? 0) + 1;
      await q(
        `INSERT INTO ai_usage_records(agency_id, agent_id, job, provider, model, tokens_in, tokens_out,
           cost_eur, billable_eur, status, idempotency_key)
         SELECT r.tenant_id, r.agent_id, r.trigger, $3, $4, $5, $6, $7, $8, 'done', 'run:' || $1::text || ':call:' || $2
           FROM ai_runs r WHERE r.id::text = $1::text
         ON CONFLICT (idempotency_key) DO NOTHING`,
        [runId, seq, provider, model, input, output, cost, billable]);
      if (!(cost > 0)) return;
      const entry = (await q(
        `INSERT INTO ledger_entries(book_owner_id, kind, currency, description) VALUES ($1, $2, 'EUR', $3) RETURNING id`,
        [null, "ai_cost", `AI cost ${model}: ${input} in / ${output} out tokens`])).rows[0];
      if (!entry) return;
      // AI spend is a cost owed to the provider, not revenue: debit expense, credit ai_provider_payable.
      // Both are platform-level parties, so the operator book keeps the entry balanced and platform_revenue stays untouched.
      await q("INSERT INTO ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES ($1, 'expense', NULL, $2, 0)", [entry.id, cost]);
      await q("INSERT INTO ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES ($1, 'ai_provider_payable', NULL, 0, $2)", [entry.id, cost]);
    };
    const connect = connectable(db);
    if (!connect) return insert(db.query)();
    const client = await connect();
    // pg binds the client to its query method, so keep it in a closure rather than passing it bare.
    const clientQuery: Db["query"] = (sql, params) => client.query(sql, params);
    try {
      await client.query("BEGIN");
      await insert(clientQuery)();
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally { client.release?.(); }
  },
  async finishRun(runId, status, error) {
    await db.query("UPDATE ai_runs SET status = $2, error = $3, finished_at = now() WHERE id = $1", [runId, status, error ?? null]);
    // S2 A2 (#1198): a halted or failed run also leaves one meter row, so a quota stop and a provider
    // failure are visible next to normal usage. Tokens stay NULL when the provider never reported them:
    // an unknown call must not be shown as a free one.
    if (status === "done") return;
    const model = resolveModelId();
    const provider = aiConfig().provider ?? providerOfModel(model);
    const mapped = status === "quota_exceeded" ? "quota_exceeded" : "failed";
    // A known zero must stay a zero: when at least one call row exists the provider did report, so the
    // run total is authoritative (zero included). With no call row the count is unknown and stays NULL.
    await db.query(
      `INSERT INTO ai_usage_records(agency_id, agent_id, job, provider, model, tokens_in, tokens_out,
         status, idempotency_key)
       SELECT COALESCE(r.tenant_id, (SELECT id FROM agencies WHERE is_platform_owner)), r.agent_id, r.trigger, $3, $4,
              CASE WHEN EXISTS (SELECT 1 FROM ai_usage_records c WHERE c.idempotency_key LIKE 'run:' || r.id::text || ':call:%')
                   THEN r.input_tokens END,
              CASE WHEN EXISTS (SELECT 1 FROM ai_usage_records c WHERE c.idempotency_key LIKE 'run:' || r.id::text || ':call:%')
                   THEN r.output_tokens END,
              $2, 'run:' || r.id || ':result'
         FROM ai_runs r WHERE r.id = $1
       ON CONFLICT (idempotency_key) DO NOTHING`, [runId, mapped, provider, model]);
  },
  async audit(e) {
    await db.query("INSERT INTO ai_audit(run_id, agent_id, tenant_id, action, detail) VALUES ($1,$2,$3,$4,$5)", [e.runId, e.agentId, e.tenantId, e.action, JSON.stringify(e.detail)]);
  },
  async enqueueApproval(a) {
    const id = (await db.query(
      "INSERT INTO approval_queue(run_id, agent_id, tenant_id, action, payload, summary, risk, amount_eur, owner_only) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id",
      [a.runId, a.agentId, a.tenantId, a.action, JSON.stringify(a.payload), a.summary.slice(0, 500), a.risk, a.amountEur ?? null, a.ownerOnly === true])).rows[0].id;
    if (a.tenantId === null) {
      try {
        await recordOwnerNotification(db,"approval:"+id,
          {kind:"approval",risk:a.risk,amountEur:a.amountEur},"AI approval pending: "+a.action);
      } catch (error) {
        console.error("owner notification failed after approval creation", error);
      }
    }
    return id;
  }
});
