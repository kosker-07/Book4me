// PostgreSQL implementation of the runtime's store.
import type { RunStore } from "./runtime";
import { recordOwnerNotification } from "./owner-notify";
import { applyAtlasPolicy, applyOwnerCommand } from "./atlas-policy";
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
  },
  async audit(e) {
    await db.query("INSERT INTO ai_audit(run_id, agent_id, tenant_id, action, detail) VALUES ($1,$2,$3,$4,$5)", [e.runId, e.agentId, e.tenantId, e.action, JSON.stringify(e.detail)]);
  },
  async enqueueApproval(a) {
    const commandSource = a.commandSource === "owner_command" ? "owner_command" : "tool";
    const id = (await db.query(
      "INSERT INTO approval_queue(run_id, agent_id, tenant_id, action, payload, summary, risk, amount_eur, owner_only, command_source) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id",
      [a.runId, a.agentId, a.tenantId, a.action, JSON.stringify(a.payload), a.summary.slice(0, 500), a.risk, a.amountEur ?? null, a.ownerOnly === true, commandSource])).rows[0].id;
    let automatic = false;
    // No verified 2FA claim: the command is recorded, but it must not auto-apply. The row waits for the owner's tap.
    if (a.tenantId === null && a.holdForApproval !== true) {
      // ATLAS may decide its own operator work under the owner's policy. A direct owner command is its own approval,
      // so it goes through the owner path instead. A pending row still notifies the owner either way.
      try {
        automatic = commandSource === "owner_command"
          ? (await applyOwnerCommand(db, id, a.commandText === undefined ? {} : { commandText: a.commandText })).auto
          : (await applyAtlasPolicy(db, id)).auto;
      }
      catch (error) { console.error("ATLAS policy application failed", error); }
    }
    if (!automatic && a.tenantId === null) {
      try {
        await recordOwnerNotification(db,"approval:"+id,
          {kind:"approval",risk:a.risk,amountEur:a.amountEur},
          (commandSource === "owner_command" ? "Your command waits for your tap: " : "AI approval pending: ") + a.action);
      } catch (error) {
        console.error("owner notification failed after approval creation", error);
      }
    }
    return id;
  }
});
