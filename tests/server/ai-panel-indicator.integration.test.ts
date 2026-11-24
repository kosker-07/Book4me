// S1-195 (#654): the panel's quota / cost indicator must be correct. S1-195a (the assistant acts inside the
// caller's scope) is covered by tests/server/ai1-assistant-scope.integration.test.ts. This file pins the
// arithmetic the panel shows: tokens used today, the configured cap, and the EUR cost of today's runs priced
// at the agent's configured model (the same price the ledger books in server/ai/store.ts).
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { issueSession } from "../../server/security";
import { aiCostEur } from "../../server/ai/cost";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required for the AI panel indicator tests");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "ai-panel-indicator-secret-32-characters";

let db: Pool, server: any, base: string, admin: string;
const BUDGET = 1000000;

const req = async (path: string) => {
  const r = await fetch(base + path, { headers: { "x-requested-with": "bed4book", authorization: "Bearer " + admin } });
  const raw = await r.text();
  return { status: r.status, body: raw ? JSON.parse(raw) : null };
};

before(async () => {
  if (skip) return;
  db = new Pool({ connectionString: url });
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + server.address().port;
});
after(async () => {
  if (skip) return;
  await new Promise<void>(r => server.close(() => r()));
  await db.end();
});
beforeEach(async () => {
  if (skip) return;
  await db.query("TRUNCATE ai_runs, ai_audit CASCADE");
  const id = randomUUID();
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','system_admin',NULL)", [id, id + "@test.local"]);
  admin = issueSession({ sub: id, role: "system_admin", agencyId: null, ver: 0 }, process.env.SESSION_SECRET!);
  await db.query("UPDATE ai_agents SET daily_token_budget=$1, model='claude-sonnet-5-5' WHERE id='owner-assistant'", [BUDGET]);
});

const run = async (agentId: string, input: number, output: number, when = "now()") => {
  await db.query(`INSERT INTO ai_runs(agent_id, tenant_id, trigger, status, input_tokens, output_tokens, started_at)
    VALUES($1, NULL, 'owner_question', 'done', $2, $3, ${when})`, [agentId, input, output]);
};

test("S1-195b: the panel's quota indicator counts today's tokens of that agent only", { skip }, async () => {
  await run("owner-assistant", 400000, 100000);
  await run("owner-assistant", 800000, 200000, "now() - interval '1 day'");
  await run("support", 3000000, 0);
  const r = await req("/api/ai/agents");
  assert.equal(r.status, 200);
  const item = r.body.items.find((i: any) => i.id === "owner-assistant");
  assert.ok(item, "the panel lists the owner assistant");
  assert.equal(Number(item.tokens_today), 500000, "yesterday's run and the other agent are not in the number");
  assert.equal(Number(item.daily_token_budget), BUDGET, "the indicator shows the configured cap");
});

test("S1-195b: the panel's cost indicator is the EUR value of today's runs at the agent's model price", { skip }, async () => {
  await run("owner-assistant", 400000, 100000);
  await run("owner-assistant", 800000, 200000, "now() - interval '1 day'");
  await run("support", 3000000, 0);
  const r = await req("/api/ai/agents");
  const item = r.body.items.find((i: any) => i.id === "owner-assistant");
  const expected = Number(aiCostEur("claude-sonnet-5-5", 400000, 100000).toFixed(2));
  assert.ok(expected > 0);
  assert.equal(Number(item.cost_today_eur), expected, "yesterday's cost is excluded");
});
