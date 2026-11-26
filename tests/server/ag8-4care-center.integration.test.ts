// AG8 4CARE (Phase 8a+, S1.21 §7): slice C — the AI Center card, the run route and the daily brief.
// Step 1 of #568 is tests first. These tests fix the contract for:
//   S1-172 operator turns the platform agent on/off; DMC and sub-agency never reach the operator AI Center
//   S1-173 a DMC sees the 4CARE card only inside the operator-granted package; a sub-agency is always locked
//   S1-176 the run route binds the tenant from the session; another tenant and a sub-agency answer 404
//   S1-219 a locked or switched-off card fails closed and spends zero tokens
// The scheduled daily brief has no S1 test id of its own (S1.21 §7); its queue tests carry S1-173 and S1-219.
// Implementation lands in step 2 (server/ai/center-routes.ts, server/ai/jobs.ts, server/ai/agents/registry.ts).
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "ag8-4care-center-integration-secret-32";

let pool: any, server: any, base = "";
const tag = randomUUID().slice(0, 8);
let dmc: string, dmcNoModule: string, sub: string, otherDmc: string, pkg: string, barePkg: string;
let adminToken: string, dmcToken: string, noModuleToken: string, subToken: string, otherToken: string;
let carePrev: { enabled: boolean; model: string; daily_token_budget: number } | null = null;
const createdRuns: string[] = [];

const req = async (path: string, token: string, method = "GET", body?: unknown) => {
  const r = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      "x-requested-with": "bed4book",
      authorization: "Bearer " + token,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await r.text();
  return { status: r.status, body: raw ? JSON.parse(raw) : null };
};

const addUser = async (role: string, agencyId: string | null) => {
  const id = randomUUID();
  await pool.query(
    "INSERT INTO users(id,agency_id,email,password_hash,role) VALUES($1,$2,$3,'x',$4)",
    [id, agencyId, `care-center-${id.slice(0, 6)}-${tag}@example.test`, role]);
  const { issueSession } = await import("../../server/security");
  return issueSession({ sub: id, role, agencyId, ver: 0 } as any, process.env.SESSION_SECRET!);
};

before(async () => {
  if (skip) return;
  pool = new (await import("pg")).Pool({ connectionString: url });
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + server.address().port;

  dmc = randomUUID();
  dmcNoModule = randomUUID();
  sub = randomUUID();
  otherDmc = randomUUID();
  pkg = randomUUID();
  barePkg = randomUUID();
  await pool.query("INSERT INTO packages(id,name) VALUES($1,$2),($3,$4)",
    [pkg, `Care center package ${tag}`, barePkg, `Care center bare ${tag}`]);
  await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'agent',true)", [pkg]);
  await pool.query(
    `INSERT INTO agencies(id,name,type,parent_agency_id,package_id) VALUES
       ($1,$4,'master',NULL,$6),($2,$5,'sub',$1,$6),($3,$7,'master',NULL,$8)`,
    [dmc, sub, dmcNoModule, `Care center DMC ${tag}`, `Care center sub ${tag}`,
      pkg, `Care center bare DMC ${tag}`, barePkg]);
  // A second package DMC: K4 needs a tenant that the package gate lets through, so the run is
  // attributable to the caller and not to the first DMC in the table.
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id,package_id) VALUES($1,$2,'master',NULL,$3)",
    [otherDmc, `Care center other ${tag}`, pkg]);

  adminToken = await addUser("system_admin", null);
  dmcToken = await addUser("master_agency", dmc);
  noModuleToken = await addUser("master_agency", dmcNoModule);
  subToken = await addUser("sub_agency", sub);
  otherToken = await addUser("master_agency", otherDmc);

  carePrev = (await pool.query(
    "SELECT enabled, model, daily_token_budget FROM ai_agents WHERE id='4care'")).rows[0] ?? null;
  await pool.query(
    `INSERT INTO ai_agents(id,name,function_name,model,enabled,daily_token_budget)
     VALUES('4care','4CARE','crm','test-model',true,200000)
     ON CONFLICT (id) DO UPDATE SET enabled=true`);
});

after(async () => {
  if (skip) return;
  if (createdRuns.length) {
    // ai_audit is append-only by trigger, so the trigger is paused only to drop this suite's rows.
    await pool.query("ALTER TABLE ai_audit DISABLE TRIGGER ai_audit_no_change");
    try {
      await pool.query("DELETE FROM ai_audit WHERE run_id = ANY($1)", [createdRuns]);
    } finally {
      await pool.query("ALTER TABLE ai_audit ENABLE TRIGGER ai_audit_no_change");
    }
    await pool.query("DELETE FROM approval_queue WHERE run_id = ANY($1)", [createdRuns]);
    await pool.query("DELETE FROM ai_runs WHERE id = ANY($1)", [createdRuns]);
  }
  await pool.query("DELETE FROM ai_jobs WHERE agent_id='4care' AND ref_id = ANY($1)",
    [[dmc, dmcNoModule, sub, otherDmc]]);
  if (carePrev) {
    await pool.query("UPDATE ai_agents SET enabled=$1, model=$2, daily_token_budget=$3 WHERE id='4care'",
      [carePrev.enabled, carePrev.model, carePrev.daily_token_budget]);
  } else {
    await pool.query("DELETE FROM ai_agents WHERE id='4care'");
  }
  await pool.query("DELETE FROM users WHERE email LIKE $1", [`care-center-%${tag}%`]);
  await pool.query("DELETE FROM agencies WHERE id = ANY($1)", [[dmc, sub, dmcNoModule, otherDmc]]);
  await pool.query("DELETE FROM package_modules WHERE package_id = ANY($1)", [[pkg, barePkg]]);
  await pool.query("DELETE FROM packages WHERE id = ANY($1)", [[pkg, barePkg]]);
  await new Promise<void>(r => server.close(() => r()));
  await pool.end();
});

async function load() {
  const agent = await import("../../server/ai/agents/4care");
  const jobs = await import("../../server/ai/jobs");
  return { ...agent, ...jobs };
}

test("K1: S1-172 the operator AI Center lists 4CARE and turns it on and off", { skip }, async () => {
  const listed = await req("/api/ai/agents", adminToken);
  assert.equal(listed.status, 200);
  const card = listed.body.items.find((i: any) => i.id === "4care");
  assert.ok(card, "the operator AI Center must list the 4CARE card");
  assert.equal(card.state, "on", "an enabled platform agent shows the on state");

  const off = await req("/api/ai/agents/4care", adminToken, "PATCH", { enabled: false });
  assert.equal(off.status, 200);
  const afterOff = (await req("/api/ai/agents", adminToken)).body.items.find((i: any) => i.id === "4care");
  assert.equal(afterOff.state, "off", "a disabled agent shows the off state, not a hidden card");

  const on = await req("/api/ai/agents/4care", adminToken, "PATCH", { enabled: true });
  assert.equal(on.status, 200);

  assert.equal((await req("/api/ai/agents", dmcToken)).status, 404, "a DMC never reads the operator AI Center");
  assert.equal((await req("/api/ai/agents", subToken)).status, 404, "a sub-agency never reads the operator AI Center");
});

test("K2: S1-173 the DMC card follows the operator-granted package and never leaks operator fields", { skip }, async () => {
  const own = await req("/api/agency/ai/agents", dmcToken);
  assert.equal(own.status, 200);
  const card = own.body.items.find((i: any) => i.id === "4care");
  assert.ok(card, "a DMC whose package grants the agent module sees the 4CARE card");
  assert.equal(card.state, "on");
  for (const forbidden of ["model", "daily_token_budget", "tokens_today", "cost", "price"])
    assert.equal(forbidden in card, false, `the DMC card must not carry ${forbidden}`);

  const bare = await req("/api/agency/ai/agents", noModuleToken);
  assert.equal(bare.body.items.find((i: any) => i.id === "4care")?.state, "locked",
    "a DMC without the agent module sees the upgrade lock");

  const child = await req("/api/agency/ai/agents", subToken);
  assert.equal(child.body.items.find((i: any) => i.id === "4care")?.state, "locked",
    "a sub-agency never owns an agent and always sees the lock");

  await pool.query("UPDATE ai_agents SET enabled=false WHERE id='4care'");
  try {
    const off = await req("/api/agency/ai/agents", dmcToken);
    assert.equal(off.body.items.find((i: any) => i.id === "4care")?.state, "off",
      "an operator switch-off shows as off for a package member, not as a lock");
  } finally {
    await pool.query("UPDATE ai_agents SET enabled=true WHERE id='4care'");
  }
});

test("K3: S1-176 the run route serves only an on card and binds the tenant from the session", { skip }, async () => {
  const good = await req("/api/agency/ai/agents/4care/run", dmcToken, "POST", { prompt: "Bugünkü özet" });
  assert.notEqual(good.status, 404, "an on card is reachable for its own DMC");
  if (good.body?.runId) createdRuns.push(good.body.runId);

  assert.equal((await req("/api/agency/ai/agents/4care/run", subToken, "POST", { prompt: "x" })).status, 404,
    "a sub-agency never runs the DMC agent");
  assert.equal((await req("/api/agency/ai/agents/4care/run", noModuleToken, "POST", { prompt: "x" })).status, 404,
    "a DMC without the agent module is hidden behind 404");
  assert.equal((await req("/api/agency/ai/agents/unknown/run", dmcToken, "POST", { prompt: "x" })).status, 404,
    "an unknown agent answers 404");
  assert.equal((await req("/api/agency/ai/agents/4care/run", dmcToken, "POST", { prompt: "x", tenantId: otherDmc })).status,
    400, "the tenant comes from the session, never from the body");

  await pool.query("UPDATE ai_agents SET enabled=false WHERE id='4care'");
  try {
    assert.equal((await req("/api/agency/ai/agents/4care/run", dmcToken, "POST", { prompt: "x" })).status, 404,
      "a switched-off card answers 404, the same as a closed package");
  } finally {
    await pool.query("UPDATE ai_agents SET enabled=true WHERE id='4care'");
  }
});

test("K4: S1-176 a run is recorded against the calling DMC only", { skip }, async () => {
  const { runCareAgent } = await load();
  const model = {
    complete: async () => ({
      content: [{ type: "text", text: "Bugün iki hesap risk altında." }],
      stopReason: "end_turn", inputTokens: 3, outputTokens: 3,
    }),
  };
  const mine = await runCareAgent(pool, dmc, { trigger: "manual", prompt: "Bugünkü özet" }, { model: model as any });
  assert.equal(mine.status, "done");
  assert.ok(mine.runId);
  createdRuns.push(mine.runId!);
  const theirs = await runCareAgent(pool, otherDmc, { trigger: "manual", prompt: "Bugünkü özet" }, { model: model as any });
  createdRuns.push(theirs.runId!);

  const rows = (await pool.query(
    "SELECT id, tenant_id, agent_id FROM ai_runs WHERE id = ANY($1)", [[mine.runId, theirs.runId]])).rows;
  assert.equal(rows.length, 2, "each run is stored once");
  const byId = new Map(rows.map((r: any) => [r.id, r]));
  assert.equal(byId.get(mine.runId)!.tenant_id, dmc);
  assert.equal(byId.get(theirs.runId)!.tenant_id, otherDmc);
  for (const row of rows) assert.equal(row.agent_id, "4care");
});

test("K5: S1-219 a locked or switched-off card fails closed and spends zero tokens", { skip }, async () => {
  const { runCareAgent } = await load();
  let modelCalls = 0;
  const model = { complete: async () => { modelCalls++; throw new Error("LOCKED_AGENT_RAN"); } };

  const before = (await pool.query("SELECT count(*)::int AS n FROM ai_runs WHERE agent_id='4care'")).rows[0].n;
  const noModule = await runCareAgent(pool, dmcNoModule, { trigger: "manual", prompt: "x" }, { model: model as any });
  assert.equal(noModule.status, "disabled");
  assert.equal(noModule.runId, null);
  const child = await runCareAgent(pool, sub, { trigger: "manual", prompt: "x" }, { model: model as any });
  assert.equal(child.status, "disabled");

  await pool.query("UPDATE ai_agents SET enabled=false WHERE id='4care'");
  try {
    const off = await runCareAgent(pool, dmc, { trigger: "manual", prompt: "x" }, { model: model as any });
    assert.equal(off.status, "disabled");
  } finally {
    await pool.query("UPDATE ai_agents SET enabled=true WHERE id='4care'");
  }
  const after = (await pool.query("SELECT count(*)::int AS n FROM ai_runs WHERE agent_id='4care'")).rows[0].n;
  assert.equal(after, before, "a gated run writes no run row");
  assert.equal(modelCalls, 0, "a gated run never calls the model");
});

test("K6: S1-173 the daily brief queues one job per enabled DMC per day and none for locked cards", { skip }, async () => {
  const { queueCareDailyBriefs } = await load();
  const now = new Date("2026-11-24T06:00:00.000Z");
  await pool.query("DELETE FROM ai_jobs WHERE agent_id='4care' AND kind LIKE 'care_brief:%'");

  const first = await queueCareDailyBriefs(pool, now);
  assert.ok(first >= 1, "at least the enabled package DMC is queued");
  const jobs = (await pool.query(
    "SELECT kind, ref_id FROM ai_jobs WHERE agent_id='4care' AND kind LIKE 'care_brief:%'")).rows;
  const ids = jobs.map((j: any) => j.ref_id);
  assert.ok(ids.includes(dmc), "the enabled DMC gets a brief job");
  assert.ok(!ids.includes(dmcNoModule), "a DMC without the agent module is never queued");
  assert.ok(!ids.includes(sub), "a sub-agency is never queued");
  assert.equal(new Set(jobs.map((j: any) => j.ref_id)).size, jobs.length, "one job per DMC, never two");
  for (const job of jobs) assert.equal(job.kind, "care_brief:2026-11-24", "the day is part of the job kind");

  const again = await queueCareDailyBriefs(pool, now);
  assert.equal(again, 0, "a second sweep on the same day queues nothing");
  const sameDay = (await pool.query(
    "SELECT count(*)::int AS n FROM ai_jobs WHERE agent_id='4care' AND kind='care_brief:2026-11-24'")).rows[0].n;
  assert.equal(sameDay, jobs.length, "the day stays idempotent");

  const nextDay = await queueCareDailyBriefs(pool, new Date("2026-11-25T06:00:00.000Z"));
  assert.ok(nextDay >= 1, "the next day queues a fresh brief");
});

test("K7: S1-219 the daily brief skips every DMC while the platform agent is off", { skip }, async () => {
  const { queueCareDailyBriefs } = await load();
  await pool.query("DELETE FROM ai_jobs WHERE agent_id='4care' AND kind LIKE 'care_brief:%'");
  await pool.query("UPDATE ai_agents SET enabled=false WHERE id='4care'");
  try {
    assert.equal(await queueCareDailyBriefs(pool, new Date("2026-11-26T06:00:00.000Z")), 0,
      "a switched-off platform agent queues no brief at all");
    const n = (await pool.query(
      "SELECT count(*)::int AS n FROM ai_jobs WHERE agent_id='4care' AND kind LIKE 'care_brief:%'")).rows[0].n;
    assert.equal(n, 0);
  } finally {
    await pool.query("UPDATE ai_agents SET enabled=true WHERE id='4care'");
    await pool.query("DELETE FROM ai_jobs WHERE agent_id='4care' AND kind LIKE 'care_brief:%'");
  }
});
