// S1-175: an assistant action is audited with BOTH the assistant and the acting user, and AI cost is
// metered per user (operator-only visibility; a DMC never sees cost).
//
// Contract the implementation must satisfy:
//  - runAgent input accepts `actorUserId`; pgRunStore.startRun persists it on ai_runs.actor_user_id.
//  - every ai_audit row of the run carries `actor_user_id` and detail `{ via: "assistant",
//    on_behalf_of: <actorUserId> }`, so the log reads "via assistant, on behalf of user X".
//  - pgRunStore.addUsage records the priced amount on ai_runs.cost_eur.
//  - GET /api/ai/runs/:id returns the run with `actor_user_id` + `actor_email` and each step with the same.
//  - GET /api/ai/costs/users sums ai_runs.cost_eur per acting user (platform runs only); system_admin and
//    back_office read it, DMC and sub_agency get 404.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { issueSession } from "../../server/security";
import { pgRunStore } from "../../server/ai/store";
import { runAgent } from "../../server/ai/runtime";
import type { Agent } from "../../server/ai/runtime";
import type { ModelClient } from "../../server/ai/model";
import { aiCostEur } from "../../server/ai/cost";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "ai4-assistant-audit-secret-32-chars";
// Pricing must not depend on the operator's shell: pin the provider the runtime prices with.
process.env.AI_PROVIDER = "anthropic";

let db: Pool, server: any, base: string;
let adminId: string, otherId: string, dmcId: string, childId: string;
let admin: string, other: string, dmc: string, sub: string;

const req = async (path: string, token: string) => {
  const r = await fetch(base + path, {
    headers: { "content-type": "application/json", "x-requested-with": "bed4book", authorization: "Bearer " + token },
  });
  const raw = await r.text();
  let body: any = null;
  try { body = raw ? JSON.parse(raw) : null; } catch { body = raw; }
  return { status: r.status, body };
};

const agent = (): Agent => ({
  id: "owner-assistant", model: "claude-sonnet-5-5", system: "test", enabled: true,
  dailyTokenBudget: 100_000_000, tools: [],
});
const model = (inputTokens: number, outputTokens: number, text = "ok"): ModelClient => ({
  complete: async () => ({ content: [{ type: "text", text }], stopReason: "end_turn", inputTokens, outputTokens }),
});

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
  await db.query("TRUNCATE ai_runs, ai_audit, approval_votes, approval_queue, users, agencies CASCADE");
  await db.query(`INSERT INTO ai_agents(id,name,function_name,model,enabled,daily_token_budget)
    VALUES('owner-assistant','Owner Assistant','owner','claude-sonnet-5-5',true,100000000)
    ON CONFLICT (id) DO UPDATE SET enabled=true, model='claude-sonnet-5-5', daily_token_budget=100000000`);
  adminId = randomUUID(); otherId = randomUUID(); dmcId = randomUUID(); childId = randomUUID();
  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'Test DMC','master')", [dmcId]);
  await db.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,'Test subagency','sub',$2)", [childId, dmcId]);
  for (const [id, role, agency] of [
    [adminId, "system_admin", null], [otherId, "back_office", null],
    [dmcId, "master_agency", dmcId], [childId, "sub_agency", childId],
  ] as const) {
    await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x',$3,$4)",
      [id, id + "@test.local", role, agency]);
  }
  const token = (sub: string, role: any, agencyId: string | null) =>
    issueSession({ sub, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  admin = token(adminId, "system_admin", null);
  other = token(otherId, "back_office", null);
  dmc = token(dmcId, "master_agency", dmcId);
  sub = token(childId, "sub_agency", childId);
});

test("S1-175a: an assistant action is audited with the assistant and the acting user", { skip }, async () => {
  const result = await runAgent(
    { store: pgRunStore(db), model: model(1000, 500) },
    agent(),
    { tenantId: null, trigger: "owner_question", prompt: "what did we spend?", actorUserId: adminId },
  );
  assert.equal(result.status, "done");
  assert.ok(result.runId);

  const run = (await db.query("SELECT agent_id, actor_user_id, cost_eur::text AS cost_eur FROM ai_runs WHERE id=$1",
    [result.runId])).rows[0];
  assert.equal(run.agent_id, "owner-assistant", "the assistant is recorded on the run");
  assert.equal(run.actor_user_id, adminId, "the acting user is recorded on the run");
  assert.ok(Number(run.cost_eur) > 0, "the run carries its priced cost");

  const steps = (await db.query("SELECT action, actor_user_id, detail FROM ai_audit WHERE run_id=$1 ORDER BY id",
    [result.runId])).rows;
  assert.ok(steps.length > 0);
  for (const step of steps) {
    assert.equal(step.actor_user_id, adminId, "every step names the acting user");
    assert.equal(step.detail.via, "assistant", "every step says it ran via the assistant");
    assert.equal(step.detail.on_behalf_of, adminId, "every step says on behalf of which user");
  }

  const view = await req("/api/ai/runs/" + result.runId, admin);
  assert.equal(view.status, 200);
  assert.equal(view.body.run.agent_id, "owner-assistant");
  assert.equal(view.body.run.actor_user_id, adminId);
  assert.equal(view.body.run.actor_email, adminId + "@test.local");
  assert.ok(view.body.steps.length > 0);
  for (const step of view.body.steps) {
    assert.equal(step.actor_user_id, adminId);
    assert.equal(step.actor_email, adminId + "@test.local");
  }
});

test("S1-175b: AI cost is metered per acting user and only the operator can read it", { skip }, async () => {
  const first = await runAgent({ store: pgRunStore(db), model: model(1_000_000, 0) }, agent(),
    { tenantId: null, trigger: "owner_question", prompt: "a", actorUserId: adminId });
  const second = await runAgent({ store: pgRunStore(db), model: model(500_000, 0) }, agent(),
    { tenantId: null, trigger: "owner_question", prompt: "b", actorUserId: otherId });
  assert.equal(first.status, "done");
  assert.equal(second.status, "done");

  const view = await req("/api/ai/costs/users", admin);
  assert.equal(view.status, 200);
  const rows = view.body.items as any[];
  const byUser = new Map(rows.map(r => [r.user_id, r]));
  const expectedAdmin = aiCostEur("claude-sonnet-5-5", 1_000_000, 0);
  const expectedOther = aiCostEur("claude-sonnet-5-5", 500_000, 0);
  assert.equal(Number((byUser.get(adminId) as any)?.cost_eur).toFixed(6), expectedAdmin.toFixed(6));
  assert.equal(Number((byUser.get(otherId) as any)?.cost_eur).toFixed(6), expectedOther.toFixed(6));
  assert.equal((byUser.get(adminId) as any)?.email, adminId + "@test.local");
  assert.equal((byUser.get(adminId) as any)?.runs, 1);
  assert.equal(Number(view.body.totalEur).toFixed(6), (expectedAdmin + expectedOther).toFixed(6));

  assert.equal((await req("/api/ai/costs/users", other)).status, 200, "back office is operator staff");
  assert.equal((await req("/api/ai/costs/users", dmc)).status, 404, "a DMC never sees AI cost");
  assert.equal((await req("/api/ai/costs/users", sub)).status, 404, "a sub agency never sees AI cost");
});
