// AIC1 (S1.19, decisions 16/18 Nov 2026): AI usage and cost are metered and written to the operator's
// ledger (S1-216), and the cost is visible only in the operator's Giderler / AI cost view — a DMC never
// sees cost, model price or margin on any surface (S1-217).
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "aic1-ai-cost-ledger-secret-at-least-32";

let pool: any, server: Server, base = "";
let hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;
const PW = "integration-password-1";
const ids = { dmcA: randomUUID(), subA: randomUUID(), admin: randomUUID(), master: randomUUID(), sub: randomUUID() };

async function request(method: string, path: string, token?: string, body?: unknown) {
  const res = await fetch(base + path, {
    method, headers: { ...(token ? { authorization: "Bearer " + token } : {}), "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { json = null; }
  return { status: res.status, text, body: json };
}

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword, issueSession } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });

beforeEach(async () => {
  if (skip) return;
  // ai_agents is NOT truncated: migration 033 seeds the platform agents other suites rely on
  // (ai_jobs has an FK to them); only our own run rows are cleared.
  await pool.query(`TRUNCATE ledger_lines, ledger_entries, agencies, users, ai_runs, ai_audit,
    approval_queue, notify_rules, idempotency_keys, login_attempts, owner_notifications CASCADE`);
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'AIC1 DMC A','master',NULL),($2,'AIC1 Sub A','sub',$1)",
    [ids.dmcA, ids.subA]);
  for (const [key, role, agencyId] of [["admin", "system_admin", null], ["master", "master_agency", ids.dmcA],
    ["sub", "sub_agency", ids.subA]] as const) {
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)",
      [ids[key as "admin" | "master" | "sub"], `aic1-${key}@test.local`, hashPassword(PW), role, agencyId]);
  }
  await pool.query(`INSERT INTO ai_agents(id,name,function_name,model,enabled,daily_token_budget)
    VALUES ('reservations','Reservations','reservations','claude-sonnet-5-5',true,200000)
    ON CONFLICT (id) DO UPDATE SET enabled=true`);
});

const tokens = { admin: "", master: "", sub: "" };
async function login() {
  for (const key of ["admin", "master", "sub"] as const) {
    const r = await request("POST", "/api/auth/login", undefined, { email: `aic1-${key}@test.local`, password: PW });
    assert.equal(r.status, 200, r.text);
    tokens[key] = r.body.token;
  }
}

const startRun = async (tenantId: string | null) =>
  (await pool.query("INSERT INTO ai_runs(agent_id,tenant_id,trigger) VALUES ('reservations',$1,'test') RETURNING id", [tenantId])).rows[0].id;

const aiCostRows = async () => (await pool.query(
  `SELECT e.id, e.book_owner_id, e.description, l.party_kind, l.debit::text AS debit, l.credit::text AS credit
     FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id
    WHERE e.kind = 'ai_cost' ORDER BY e.id, l.id`)).rows;

test("S1-216a: an AI run's tokens are metered on ai_runs and costed as one balanced ai_cost entry on the operator book", { skip }, async () => {
  const { pgRunStore } = await import("../../server/ai/store");
  const { aiCostEur } = await import("../../server/ai/cost");
  const runId = await startRun(null);
  await pgRunStore(pool).addUsage(runId, 1200, 400, "claude-sonnet-5-5");

  const run = (await pool.query("SELECT input_tokens, output_tokens FROM ai_runs WHERE id = $1", [runId])).rows[0];
  assert.equal(String(run.input_tokens), "1200");
  assert.equal(String(run.output_tokens), "400");

  const cost = aiCostEur("claude-sonnet-5-5", 1200, 400, "anthropic");
  assert.ok(cost > 0, "the run must be priced");
  const rows = await aiCostRows();
  assert.equal(rows.length, 2, "one expense line and one payable line");
  assert.ok(rows.every(r => r.book_owner_id === null), "the operator book is book_owner_id NULL");
  assert.deepEqual(rows.map(r => r.party_kind).sort(), ["ai_provider_payable", "expense"]);
  const expense = rows.find(r => r.party_kind === "expense")!;
  const payable = rows.find(r => r.party_kind === "ai_provider_payable")!;
  assert.ok(Math.abs(Number(expense.debit) - cost) < 1e-9, `expense debit must equal the model price: ${expense.debit} vs ${cost}`);
  assert.equal(expense.debit, payable.credit, "the entry is balanced");
  assert.equal(expense.debit, payable.debit === payable.credit ? payable.credit : payable.credit);
});

test("S1-216b: an unknown model id is still costed at the provider default; a zero-token call writes no entry", { skip }, async () => {
  const { pgRunStore } = await import("../../server/ai/store");
  const { aiCostEur } = await import("../../server/ai/cost");
  const unknown = await startRun(null);
  await pgRunStore(pool).addUsage(unknown, 1000, 1000, "no-such-model-in-the-price-list");
  const fallback = aiCostEur("no-such-model-in-the-price-list", 1000, 1000, "anthropic");
  assert.ok(fallback > 0, "unknown models fall back to the provider default price, never free");
  let rows = await aiCostRows();
  assert.equal(rows.length, 2, "unknown model still writes its entry");
  assert.ok(Math.abs(Number(rows.find(r => r.party_kind === "expense")!.debit) - fallback) < 1e-9);

  const zero = await startRun(null);
  await pgRunStore(pool).addUsage(zero, 0, 0, "claude-sonnet-5-5");
  rows = await aiCostRows();
  assert.equal(rows.length, 2, "a zero-token call books nothing");
  const run = (await pool.query("SELECT input_tokens, output_tokens FROM ai_runs WHERE id = $1", [zero])).rows[0];
  assert.equal(Number(run.input_tokens) + Number(run.output_tokens), 0);
});

test("S1-216c: a DMC-tenant run is costed on the operator book only, never on the DMC's own book", { skip }, async () => {
  const { pgRunStore } = await import("../../server/ai/store");
  const runId = await startRun(ids.dmcA);
  await pgRunStore(pool).addUsage(runId, 500, 500, "claude-sonnet-5-5");

  const rows = await aiCostRows();
  assert.equal(rows.length, 2);
  assert.ok(rows.every(r => r.book_owner_id === null), "AI spend always lands on the operator book");
  const dmcBook = (await pool.query("SELECT count(*)::int AS n FROM ledger_entries WHERE book_owner_id = $1", [ids.dmcA])).rows[0].n;
  assert.equal(dmcBook, 0, "the DMC's book has no entry for the run");
});

test("S1-217a: the operator sees the AI cost line and total in the Giderler / AI cost view", { skip }, async () => {
  await login();
  const { pgRunStore } = await import("../../server/ai/store");
  const runId = await startRun(null);
  await pgRunStore(pool).addUsage(runId, 1200, 400, "claude-sonnet-5-5");
  const { aiCostEur } = await import("../../server/ai/cost");
  const cost = aiCostEur("claude-sonnet-5-5", 1200, 400, "anthropic");

  const costs = await request("GET", "/api/ai/costs", tokens.admin);
  assert.equal(costs.status, 200, costs.text);
  assert.equal(costs.body.items.length, 1, "the AI cost view lists the cost line");
  assert.ok(Math.abs(Number(costs.body.items[0].cost_eur) - cost) < 1e-9, "the line carries the cost in EUR");
  assert.equal(costs.body.totalEur, cost.toFixed(2), "the total is the sum of the cost lines");

  const ledger = await request("GET", "/api/finance/ledger", tokens.admin);
  assert.equal(ledger.status, 200);
  const aiEntry = ledger.body.entries.find((e: any) => e.kind === "ai_cost");
  assert.ok(aiEntry, "the Giderler ledger shows the ai_cost entry");
  assert.deepEqual(aiEntry.lines.map((l: any) => l.partyKind).sort(), ["ai_provider_payable", "expense"]);
});

test("S1-217a: the complete filtered AI expense total includes rows beyond the 500 displayed", { skip }, async () => {
  await login();
  // Balanced ledger entries: 501 inside the requested period and one on each side outside it.
  await pool.query(`WITH fixture AS (
      SELECT '2032-02-29 23:59:59'::timestamp AS posted_at, 'in-range-' || n AS description, 1.25::numeric AS amount
        FROM generate_series(1,501) AS n
      UNION ALL SELECT '2032-02-27'::timestamp, 'earlier', 9::numeric
      UNION ALL SELECT '2032-03-01'::timestamp, 'later', 20::numeric
    ), inserted AS (
      INSERT INTO ledger_entries(book_owner_id,kind,currency,description,posted_at)
      SELECT NULL,'ai_cost','EUR',description,posted_at FROM fixture RETURNING id,description
    )
    INSERT INTO ledger_lines(entry_id,party_kind,party_agency_id,debit,credit)
    SELECT i.id, p.kind, NULL, CASE WHEN p.kind='expense' THEN f.amount ELSE 0 END,
      CASE WHEN p.kind='ai_provider_payable' THEN f.amount ELSE 0 END
      FROM inserted i JOIN fixture f USING(description)
      CROSS JOIN (VALUES ('expense'),('ai_provider_payable')) p(kind)`);
  const costs = await request("GET", "/api/ai/costs?from=2032-02-28&to=2032-02-29", tokens.admin);
  assert.equal(costs.status, 200, costs.text);
  assert.equal(costs.body.items.length, 500);
  assert.ok(costs.body.items.every((item: any) => item.description.startsWith("in-range-") &&
    Number(item.cost_eur) === 1.25));
  assert.equal(costs.body.totalEur, "626.25", "sum all 501 in-range expenses, not just the 500 displayed");
  const empty = await request("GET", "/api/ai/costs?from=2032-03-02&to=2032-03-03", tokens.admin);
  assert.equal(empty.status, 200, empty.text);
  assert.deepEqual(empty.body, { items: [], totalEur: "0.00" });
});

test("S1-217a/b: AI cost filters validate calendar dates and do not change operator-only access", { skip }, async () => {
  await login();
  for (const query of ["from=2032-02-31","to=2031-02-29","from=0000-01-01",
    "from=2032-03-01&to=2032-02-29","from=2032-02-28&from=2032-02-29"]) {
    const result = await request("GET", "/api/ai/costs?" + query, tokens.admin);
    assert.equal(result.status, 400, query + ": " + result.text);
    assert.deepEqual(result.body, { error: "INVALID_INPUT" });
  }
  for (const token of [tokens.master, tokens.sub]) {
    const denied = await request("GET", "/api/ai/costs?from=2032-02-28&to=2032-02-29", token);
    assert.equal(denied.status, 404);
    assert.deepEqual(denied.body, { error: "NOT_FOUND" });
  }
});

test("S1-217b: master and sub agency users get no AI cost, model price or margin from any surface they can reach", { skip }, async () => {
  await login();
  const { pgRunStore } = await import("../../server/ai/store");
  const runId = await startRun(ids.dmcA);
  await pgRunStore(pool).addUsage(runId, 1200, 400, "claude-sonnet-5-5");
  const { aiCostEur } = await import("../../server/ai/cost");
  const cost = aiCostEur("claude-sonnet-5-5", 1200, 400, "anthropic");
  const costStr = String(cost);

  const surfaces: [string, string, string][] = [
    ["master", "GET", "/api/finance/ledger"],
    ["master", "GET", "/api/finance/ledger?book=operator"],
    ["master", "GET", "/api/finance/balances"],
    ["master", "GET", "/api/finance/balances?book=operator"],
    ["master", "GET", "/api/reports/sales"],
    ["master", "GET", "/api/reports/sales.csv"],
    ["master", "GET", "/api/ai/costs"],
    ["master", "GET", "/api/ai/agents"],
    ["master", "GET", "/api/ai/runs"],
    ["master", "POST", "/api/ai/assistant/ask"],
    ["sub", "GET", "/api/finance/ledger"],
    ["sub", "GET", "/api/finance/ledger?book=operator"],
    ["sub", "GET", "/api/finance/balances"],
    ["sub", "GET", "/api/ai/costs"],
    ["sub", "GET", "/api/ai/agents"],
    ["sub", "POST", "/api/ai/assistant/ask"]
  ];
  for (const [who, method, path] of surfaces) {
    const r = await request(method, path, tokens[who as "master" | "sub"], method === "POST" ? { question: "what did the AI cost?" } : undefined);
    assert.ok([200, 403, 404].includes(r.status), `${who} ${path}: unexpected status ${r.status}`);
    const body = r.body === null ? r.text : JSON.stringify(r.body);
    for (const secret of ["ai_cost", "ai_provider_payable", "expense", costStr])
      assert.ok(!body.includes(secret), `${who} ${path} leaks "${secret}": ${body.slice(0, 200)}`);
  }
});

test("S1-217c: the DMC's own ledger and statement never list an ai_cost entry", { skip }, async () => {
  await login();
  const { pgRunStore } = await import("../../server/ai/store");
  const tenantRun = await startRun(ids.dmcA);
  await pgRunStore(pool).addUsage(tenantRun, 300, 300, "claude-sonnet-5-5");
  await pgRunStore(pool).addUsage(await startRun(null), 300, 300, "claude-sonnet-5-5");

  const own = await request("GET", "/api/finance/ledger", tokens.master);
  assert.equal(own.status, 200);
  assert.ok(own.body.entries.every((e: any) => e.kind !== "ai_cost"), "no ai_cost entry in the DMC's own book");
  const op = await request("GET", "/api/finance/ledger?book=operator", tokens.master);
  assert.equal(op.status, 200);
  assert.ok(op.body.entries.every((e: any) => e.kind !== "ai_cost"), "no ai_cost entry in the DMC's view of the operator book");

  const anyDmcBook = (await pool.query(
    "SELECT count(*)::int AS n FROM ledger_entries WHERE kind = 'ai_cost' AND book_owner_id IS NOT NULL")).rows[0].n;
  assert.equal(anyDmcBook, 0, "no DMC book anywhere carries an ai_cost entry");
});
