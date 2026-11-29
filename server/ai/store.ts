// PostgreSQL implementation of the runtime's store.
import type { RunStore } from "./runtime";
import { recordOwnerNotification } from "./owner-notify";
import { applyAtlasPolicy } from "./atlas-policy";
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
  async addUsage(runId, input, output, calledModel, callNo, calledProvider) {
    // Price with the model and provider this call used; the operator setting and AI_MODEL are only fallbacks.
    // The call number is the retry guard: a replayed call keeps its number, a fallback attempt gets a new one.
    const model = calledModel?.trim() || resolveModelId();
    const provider = calledProvider === "anthropic" || calledProvider === "deepseek"
      ? calledProvider
      : aiConfig().provider ?? providerOfModel(model);
    const cost = aiCostEur(model, input, output, provider);
    const insert = (q: Db["query"]) => async () => {
      // Reading the run does not touch its totals. The meter agency is the tenant, or the platform owner
      // for a platform (ATLAS) run with no tenant.
      const run = (await q(
        `SELECT COALESCE(tenant_id, (SELECT id FROM agencies WHERE is_platform_owner)) AS agency_id
           FROM ai_runs WHERE id = $1`, [runId])).rows[0];
      const agencyId = run?.agency_id ?? null;
      const pkg = agencyId ? (await q("SELECT monthly_quota, price_amount FROM ai_packages WHERE agency_id = $1", [agencyId])).rows[0] : null;
      const tokens = input + output;
      const billable = pkg && Number(pkg.monthly_quota) > 0 && pkg.price_amount !== null
        ? (tokens * Number(pkg.price_amount)) / Number(pkg.monthly_quota) : null;
      const n = callNo;
      // Claim the call row first. The unique (run_id, call_no) pair is the retry guard: the same logical
      // call carries the same call number, so a replay inserts nothing and returns before any token total
      // or ledger entry changes. Billable is the share of the package price this usage consumes; provider
      // cost stays operator-only.
      const claimed = (await q(
        `INSERT INTO ai_usage_records(agency_id, agent_id, job, provider, model, tokens_in, tokens_out,
           cost_eur, billable_eur, status, idempotency_key, run_id, call_no)
         SELECT COALESCE(r.tenant_id, (SELECT id FROM agencies WHERE is_platform_owner)), r.agent_id, r.trigger,
                $2, $3, $4, $5, $6, $7, 'done', 'run:' || r.id::text || ':call:' || $8::int, r.id, $8::int
           FROM ai_runs r WHERE r.id = $1
         ON CONFLICT (run_id, call_no) DO NOTHING
         RETURNING id`,
        [runId, provider, model, input, output, cost, billable, n])).rows[0];
      if (!claimed) return;
      await q(
        "UPDATE ai_runs SET input_tokens = input_tokens + $2, output_tokens = output_tokens + $3 WHERE id = $1",
        [runId, input, output]);
      // Settle this call's monthly reservation with the tokens it really used. The row stops holding
      // the month, and its spend is on the record (a replay returned above and settles nothing).
      await q(
        "UPDATE ai_monthly_reservations SET state = 'released', released_at = now(), spent = $3 WHERE run_id = $1 AND call_no = $2 AND state = 'reserved'",
        [runId, callNo, input + output]);
      if (!(cost > 0)) return;
      // The entry names the run and the call, so a retried call finds its entry and is not paid twice.
      const entry = (await q(
        `INSERT INTO ledger_entries(book_owner_id, kind, currency, description)
         SELECT $1, $2, 'EUR', $3
          WHERE NOT EXISTS (SELECT 1 FROM ledger_entries WHERE kind = $2 AND description = $3)
         RETURNING id`,
        [null, "ai_cost", `AI cost ${model}: ${input} in / ${output} out tokens (run ${runId} call ${n})`])).rows[0];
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
    if (status === "done") return;
    // S2 A2 (#1198): a halted or failed run also leaves one meter row, so a quota stop and a provider
    // failure are visible next to normal usage, and it repeats the model/provider the run last called.
    const last = (await db.query(
      "SELECT model, provider FROM ai_usage_records WHERE run_id = $1 AND call_no IS NOT NULL ORDER BY call_no DESC LIMIT 1",
      [runId])).rows[0];
    const model = last?.model ?? resolveModelId();
    const provider = last?.provider ?? aiConfig().provider ?? providerOfModel(model);
    const mapped = status === "quota_exceeded" ? "quota_exceeded" : "failed";
    // The result row is a marker, not a second copy of the run: the call rows already hold the tokens, so
    // copying the run totals here would count a failed run twice. Only a run with no call row keeps its
    // totals (a run started before the meter knew call rows); with no call row and no total the count is
    // unknown and stays NULL, never a zero that reads as a free call.
    const calls = "EXISTS (SELECT 1 FROM ai_usage_records c WHERE c.run_id = r.id AND c.call_no IS NOT NULL)";
    const reported = "(r.input_tokens + r.output_tokens) > 0";
    await db.query(
      `INSERT INTO ai_usage_records(agency_id, agent_id, job, provider, model, tokens_in, tokens_out,
         status, idempotency_key, run_id)
       SELECT COALESCE(r.tenant_id, (SELECT id FROM agencies WHERE is_platform_owner)), r.agent_id, r.trigger, $3, $4,
              CASE WHEN ${calls} OR NOT ${reported} THEN NULL ELSE r.input_tokens END,
              CASE WHEN ${calls} OR NOT ${reported} THEN NULL ELSE r.output_tokens END,
              $2, 'run:' || r.id || ':result', r.id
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
    let automatic = false;
    if (a.tenantId === null) {
      // ATLAS may decide its own operator work under the owner's policy. A pending row still notifies the owner.
      try { automatic = (await applyAtlasPolicy(db, id)).auto; }
      catch (error) { console.error("ATLAS policy application failed", error); }
    }
    if (!automatic && a.tenantId === null) {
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
