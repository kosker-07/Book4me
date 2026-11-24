// AG3 4DESK (Phase 8a+): reservations follow-up agent.
// Step 1 of #331 is tests first. These tests fix the contract for the read-only attention
// tools, DMC tenant scope, package gating, the 09:00 TRT daily list and the
// proposal-through-approval rule. Implementation lands in step 2 (`server/ai/agents/4desk.ts`).
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;

let pool: any;
const tag = randomUUID().slice(0, 8);
let dmc: string, sub: string, otherDmc: string, operatorless: string;
let pkg: string, hotel1: string, hotel2: string, room1: string, room2: string, rate1: string, rate2: string;
let deskPrev: { enabled: boolean; model: string; daily_token_budget: number } | null = null;
const bookings = {
  stalePending: randomUUID(),
  staleApproval: randomUUID(),
  supplierUnknown: randomUUID(),
  cancelUnknown: randomUUID(),
  missingGuest: randomUUID(),
  nearCheckin: randomUUID(),
  healthy: randomUUID(),
  otherDmc: randomUUID(),
};

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);
const dateOnly = (d: Date) => d.toISOString().slice(0, 10);
const inDays = (d: number) => dateOnly(new Date(Date.now() + d * 86_400_000));

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  dmc = randomUUID();
  sub = randomUUID();
  otherDmc = randomUUID();
  operatorless = randomUUID();
  pkg = randomUUID();
  hotel1 = randomUUID();
  hotel2 = randomUUID();
  room1 = randomUUID();
  room2 = randomUUID();
  rate1 = randomUUID();
  rate2 = randomUUID();

  await pool.query("INSERT INTO packages(id,name) VALUES($1,$2)", [pkg, `Desk package ${tag}`]);
  await pool.query(
    `INSERT INTO agencies(id,name,type,parent_agency_id,package_id) VALUES
       ($1,$5,'master',NULL,$6),($2,$7,'sub',$1,$6),($3,$8,'master',NULL,NULL),($4,$9,'master',NULL,NULL)`,
    [dmc, sub, otherDmc, operatorless,
      `Desk DMC ${tag}`, pkg, `Desk sub ${tag}`, `Desk other DMC ${tag}`, `Desk operatorless ${tag}`]
  );
  await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'agent',true)", [pkg]);
  await pool.query(
    "INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$3,$4,'Test','active'),($2,$5,$6,'Test','active')",
    [hotel1, hotel2, dmc, `Desk Hotel 1 ${tag}`, otherDmc, `Desk Hotel 2 ${tag}`]
  );
  await pool.query(
    "INSERT INTO rooms(id,hotel_id,name) VALUES($1,$3,$5),($2,$4,$6)",
    [room1, room2, hotel1, hotel2, `Desk Room 1 ${tag}`, `Desk Room 2 ${tag}`]
  );
  await pool.query(
    `INSERT INTO rate_plans(id,room_id,board_name,currency) VALUES($1,$3,'RO','EUR'),($2,$4,'RO','EUR')`,
    [rate1, rate2, room1, room2]
  );

  // The agent row is normally seeded by the AG3 migration. Tests create it explicitly so
  // step 1 can run before the seed exists, and restore the previous row afterwards.
  deskPrev = (await pool.query(
    "SELECT enabled, model, daily_token_budget FROM ai_agents WHERE id='4desk'")).rows[0] ?? null;
  await pool.query(
    `INSERT INTO ai_agents(id,name,function_name,model,enabled,daily_token_budget)
     VALUES('4desk','4DESK','desk','test-model',true,200000)
     ON CONFLICT (id) DO UPDATE SET enabled=true`
  );

  const add = (o: {
    id: string; hotel?: string; rate?: string; status: string; createdAt: Date;
    firstName?: string; lastName?: string; checkInDays?: number;
  }) => pool.query(
    `INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,
       room_count,total,currency,status,guest_first_name,guest_last_name,created_at)
     VALUES($1,$2,$3,$4,$5,$6,$7,1,100,'EUR',$8,$9,$10,$11)`,
    [o.id, `DSK-${tag}-${o.id.slice(0, 4)}`, dmc, o.hotel ?? hotel1,
      o.rate ?? rate1, inDays(o.checkInDays ?? 21), inDays((o.checkInDays ?? 21) + 2),
      o.status, o.firstName ?? "Ada", o.lastName ?? "Lovelace", o.createdAt]
  );

  await add({ id: bookings.stalePending, status: "pending", createdAt: hoursAgo(30) });
  await add({ id: bookings.staleApproval, status: "awaiting_credit_approval", createdAt: hoursAgo(8) });
  await add({ id: bookings.supplierUnknown, status: "approved", createdAt: hoursAgo(2) });
  await add({ id: bookings.cancelUnknown, status: "approved", createdAt: hoursAgo(2) });
  await add({ id: bookings.missingGuest, status: "approved", createdAt: hoursAgo(1), firstName: "", lastName: "", checkInDays: 5 });
  await add({ id: bookings.nearCheckin, status: "pending", createdAt: hoursAgo(1), checkInDays: 1 });
  await add({ id: bookings.healthy, status: "approved", createdAt: hoursAgo(1), checkInDays: 20 });
  await add({ id: bookings.otherDmc, hotel: hotel2, rate: rate2, status: "pending", createdAt: hoursAgo(30), checkInDays: 1 });

  // Integration states live on ai_booking_flags for now: the supplier state machine (#310)
  // can only be joined per booking once it is in base. The agent must surface both reasons.
  await pool.query(
    `INSERT INTO ai_booking_flags(booking_id,agent_id,reason) VALUES
       ($1,'4desk','SUPPLIER_UNKNOWN: hotelbeds did not confirm'),
       ($2,'4desk','CANCEL_UNKNOWN: supplier cancel timed out')`,
    [bookings.supplierUnknown, bookings.cancelUnknown]
  );
});

after(async () => {
  if (skip) return;
  if (deskPrev) {
    await pool.query("UPDATE ai_agents SET enabled=$1, model=$2, daily_token_budget=$3 WHERE id='4desk'",
      [deskPrev.enabled, deskPrev.model, deskPrev.daily_token_budget]);
  } else {
    await pool.query("DELETE FROM ai_agents WHERE id='4desk'");
  }
  await pool.query("DELETE FROM ai_booking_flags WHERE booking_id = ANY($1)", [Object.values(bookings)]);
  await pool.query("DELETE FROM bookings WHERE booking_no LIKE $1", [`DSK-${tag}-%`]);
  await pool.query("DELETE FROM rate_plans WHERE id = ANY($1)", [[rate1, rate2]]);
  await pool.query("DELETE FROM rooms WHERE name LIKE $1", [`Desk Room % ${tag}`]);
  await pool.query("DELETE FROM hotels WHERE name LIKE $1", [`Desk Hotel % ${tag}`]);
  await pool.query("DELETE FROM agencies WHERE id = ANY($1)", [[dmc, sub, otherDmc, operatorless]]);
  await pool.query("DELETE FROM package_modules WHERE package_id=$1", [pkg]);
  await pool.query("DELETE FROM packages WHERE id=$1", [pkg]);
  await pool.end();
});

async function load() {
  const toolsMod = await import("../../server/ai/tools/desk");
  const agentMod = await import("../../server/ai/agents/4desk");
  return { ...toolsMod, ...agentMod };
}

const ctx = (tenantId: string | null) => ({ tenantId, runId: randomUUID(), agentId: "4desk" });
const call = async (tools: any[], name: string, input: unknown, tenantId: string | null) => {
  const tool = tools.find(t => t.name === name);
  assert.ok(tool, `${name} tool is missing`);
  return JSON.parse(await tool.run(input, ctx(tenantId)));
};
const reasonsOf = (rows: any[]) => rows.flatMap(r => r.reasons ?? [r.reason]);

test("DS1: the attention list names stale, unconfirmed and unknown-state bookings", { skip }, async () => {
  const { deskTools } = await load();
  const tools = deskTools(pool);
  const rows = await call(tools, "bookingsNeedingAttention", { now: new Date().toISOString() }, dmc);
  const byId = new Map(rows.map((r: any) => [r.booking_id, r]));

  const stale = byId.get(bookings.stalePending) as any;
  assert.ok(stale, "a pending booking older than 24 h must be listed");
  assert.ok(reasonsOf([stale]).includes("stale_pending"), "reason set must name stale_pending");

  const approval = byId.get(bookings.staleApproval) as any;
  assert.ok(approval, "an awaiting-credit-approval booking older than 4 h must be listed");
  assert.ok(reasonsOf([approval]).includes("awaiting_approval"));

  const supplier = byId.get(bookings.supplierUnknown) as any;
  assert.ok(supplier, "a SUPPLIER_UNKNOWN booking must be listed");
  assert.ok(reasonsOf([supplier]).includes("supplier_unknown"));

  const cancel = byId.get(bookings.cancelUnknown) as any;
  assert.ok(cancel, "a CANCEL_UNKNOWN booking must be listed");
  assert.ok(reasonsOf([cancel]).includes("cancel_unknown"));

  const guest = byId.get(bookings.missingGuest) as any;
  assert.ok(guest, "a booking without guest names before check-in must be listed");
  assert.ok(reasonsOf([guest]).includes("missing_guest"));

  const near = byId.get(bookings.nearCheckin) as any;
  assert.ok(near, "an unconfirmed booking inside 48 h must be listed");
  assert.ok(reasonsOf([near]).includes("checkin_unconfirmed"));

  assert.ok(!byId.has(bookings.healthy), "a confirmed future booking is not a problem");
});

test("DS2: a DMC agent sees only its own book", { skip }, async () => {
  const { deskTools } = await load();
  const tools = deskTools(pool);

  const own = await call(tools, "bookingsNeedingAttention", { now: new Date().toISOString() }, dmc);
  assert.ok(!own.some((r: any) => r.booking_id === bookings.otherDmc), "another DMC's booking must not appear");

  const other = await call(tools, "bookingsNeedingAttention", { now: new Date().toISOString() }, otherDmc);
  assert.deepEqual(other.map((r: any) => r.booking_id), [bookings.otherDmc], "the other DMC sees only its own row");

  const all = await call(tools, "bookingsNeedingAttention", { now: new Date().toISOString() }, null);
  assert.ok(all.some((r: any) => r.booking_id === bookings.otherDmc), "the operator sees every DMC");
  assert.ok(all.some((r: any) => r.booking_id === bookings.stalePending));
});

test("DS3: the daily list runs at 09:00 TRT", { skip }, async () => {
  const { deskDailySchedule } = await load();
  const schedule = deskDailySchedule(new Date("2026-11-21T03:00:00Z"));
  assert.equal(schedule.cron, "0 9 * * *");
  assert.equal(schedule.timezone, "Europe/Istanbul");
  const next = deskDailySchedule(new Date("2026-11-21T07:30:00Z")).nextRunAt;
  assert.equal(new Date(next).toISOString(), "2026-11-22T06:00:00.000Z", "09:00 TRT is 06:00 UTC");
});

test("DS4: 'which bookings need attention?' answers through a read-only tool loop", { skip }, async () => {
  const { deskTools, makeDeskAgent, DESK_AGENT_ID } = await load();
  const { runAgent } = await import("../../server/ai/runtime");
  const prompts: any[] = [];
  const model = {
    complete: async (req: any) => {
      prompts.push(structuredClone(req));
      if (prompts.length === 1) return {
        content: [{ type: "tool_use", id: "dk-1", name: "bookingsNeedingAttention", input: { now: new Date().toISOString() } }],
        stopReason: "tool_use", inputTokens: 1, outputTokens: 1,
      };
      return { content: [{ type: "text", text: "6 bookings need attention" }], stopReason: "end_turn", inputTokens: 1, outputTokens: 1 };
    },
  };
  const store = {
    tokensUsedToday: async () => 0, startRun: async () => randomUUID(),
    addUsage: async () => {}, finishRun: async () => {}, audit: async () => {},
    enqueueApproval: async () => { throw new Error("DS4 must not queue an approval"); },
  };
  const agent = makeDeskAgent({ enabled: true, model: "test-model", dailyTokenBudget: 200000 }, deskTools(pool));
  assert.equal(agent.id, DESK_AGENT_ID);
  const result = await runAgent({ store, model }, agent, { tenantId: dmc, trigger: "question", prompt: "Which bookings need attention?" });
  assert.equal(result.status, "done");
  const toolResult = JSON.stringify(prompts[1]);
  assert.ok(toolResult.includes(bookings.stalePending), "the DMC's own problem booking must reach the model");
  assert.ok(!toolResult.includes(bookings.otherDmc), "another DMC's booking must not reach the model");
});

test("DS5: the package gate hides and locks the agent; a package member gets on/off", { skip }, async () => {
  const { deskCardState, runDeskAgent } = await load();
  assert.equal(await deskCardState(pool, null), "on", "operator sees the agent as on");
  assert.equal(await deskCardState(pool, dmc), "on", "DMC with the agent package sees on");
  assert.equal(await deskCardState(pool, sub), "locked", "a sub-agency does not own the agent");
  assert.equal(await deskCardState(pool, operatorless), "locked", "a DMC without the agent package is locked");
  assert.equal(await deskCardState(pool, randomUUID()), "locked", "unknown tenant is locked");

  await pool.query("UPDATE package_modules SET enabled=false WHERE package_id=$1 AND module='agent'", [pkg]);
  try {
    assert.equal(await deskCardState(pool, dmc), "locked", "package agent module off means locked");
    let modelCalls = 0;
    const result = await runDeskAgent(pool, dmc, { trigger: "question", prompt: "attention?" }, {
      model: { complete: async () => { modelCalls++; throw new Error("LOCKED_AGENT_RAN"); } },
    });
    assert.equal(result.status, "disabled");
    assert.equal(modelCalls, 0, "a locked agent must not call the model");
  } finally {
    await pool.query("UPDATE package_modules SET enabled=true WHERE package_id=$1 AND module='agent'", [pkg]);
  }
});

test("DS6: a follow-up is proposed into approvals, never executed directly", { skip }, async () => {
  const { deskTools, makeDeskAgent } = await load();
  const { runAgent } = await import("../../server/ai/runtime");
  const queued: any[] = [];
  let step = 0;
  const model = {
    complete: async () => step++ === 0
      ? { content: [{ type: "tool_use", id: "dk-2", name: "proposeFollowUp",
          input: { booking_id: bookings.supplierUnknown, action: "chase_supplier", note: "Confirm with hotelbeds" } }],
          stopReason: "tool_use", inputTokens: 1, outputTokens: 1 }
      : { content: [{ type: "text", text: "Proposal awaits approval" }], stopReason: "end_turn", inputTokens: 1, outputTokens: 1 },
  };
  const store = {
    tokensUsedToday: async () => 0, startRun: async () => randomUUID(),
    addUsage: async () => {}, finishRun: async () => {}, audit: async () => {},
    enqueueApproval: async (a: any) => { queued.push(a); return "approval-1"; },
  };
  const tools = deskTools(pool);
  const proposal = tools.find(t => t.name === "proposeFollowUp");
  assert.ok(proposal, "proposeFollowUp tool is missing");
  assert.equal(proposal.risk, "medium", "a follow-up must not be low risk");
  await assert.rejects(
    proposal.run({ booking_id: bookings.supplierUnknown, action: "chase_supplier", note: "Confirm" }, ctx(dmc)),
    /APPROVAL_REQUIRED/, "the proposal tool must never execute a change"
  );

  const agent = makeDeskAgent({ enabled: true, model: "test-model", dailyTokenBudget: 200000 }, tools);
  for (const tenantId of [dmc, null]) {
    queued.length = 0;
    step = 0;
    const result = await runAgent({ store, model }, agent, { tenantId, trigger: "question", prompt: "Chase the supplier" });
    assert.equal(result.status, "done");
    assert.equal(queued.length, 1, "exactly one proposal must wait for a human");
    assert.equal(queued[0].action, "proposeFollowUp");
    assert.equal(queued[0].risk, "medium");
    assert.equal(queued[0].tenantId, tenantId, "DMC proposals belong to the DMC; operator proposals to the owner");
    assert.equal(queued[0].payload.booking_id, bookings.supplierUnknown);
  }
});

test("DS7: every attention tool is read-only", { skip }, async () => {
  const { deskTools } = await load();
  const tools = deskTools(pool);
  for (const name of ["bookingsNeedingAttention", "bookingAttentionDetail", "dailyAttentionSummary"]) {
    const tool = tools.find(t => t.name === name);
    assert.ok(tool, `${name} tool is missing`);
    assert.equal(tool.risk, "low", `${name} must be read-only`);
  }
});

test("DS8: 4DESK follows the configured provider: with only DeepSeek the run reaches the DeepSeek client", async () => {
  const saved = {
    AI_PROVIDER: process.env.AI_PROVIDER,
    AI_MODEL: process.env.AI_MODEL,
    DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY,
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
  };
  const realFetch = globalThis.fetch;
  const calls: { url: string; auth: string; model: string }[] = [];
  process.env.AI_PROVIDER = "deepseek";
  delete process.env.AI_MODEL;
  process.env.DEEPSEEK_API_KEY = "sk-desk-deepseek";
  delete process.env.ANTHROPIC_API_KEY;
  globalThis.fetch = (async (url: any, init: any) => {
    const body = JSON.parse(String(init?.body ?? "{}"));
    calls.push({ url: String(url), auth: String(init?.headers?.authorization ?? ""), model: String(body.model) });
    return {
      ok: true, status: 200,
      json: async () => ({ choices: [{ finish_reason: "stop", message: { content: "Tamam" } }], usage: { prompt_tokens: 0, completion_tokens: 0 } }),
    } as any;
  }) as unknown as typeof fetch;
  try {
    // A fake DB keeps this a unit test: no audit rows, no ledger entries, no ai_runs cleanup.
    const rows = [
      { __sql: "SELECT enabled FROM ai_agents WHERE id", enabled: true },
      { __sql: "SELECT type, package_id FROM agencies", type: "master", package_id: randomUUID() },
      { __sql: "SELECT enabled FROM package_modules", enabled: true },
      { __sql: "SELECT enabled, model, daily_token_budget FROM ai_agents", enabled: true, model: "claude-sonnet-5-5", daily_token_budget: 200000 },
      { __sql: "SELECT COALESCE(SUM(input_tokens + output_tokens)", n: 0 },
      { __sql: "INSERT INTO ai_runs", id: randomUUID() },
    ];
    const db = { query: async (sql: string) => ({ rows: rows.filter(r => sql.includes(r.__sql)) }) } as any;
    const { runDeskAgent } = await load();
    const result = await runDeskAgent(db, randomUUID(), { trigger: "question", prompt: "Hangi rezervasyonlar dikkat istiyor?" });
    assert.equal(result.status, "done", "a DeepSeek-only setup must run, not fail AI_NOT_CONFIGURED");
    assert.equal(calls.length, 1, "the run must make exactly one model call");
    assert.equal(calls[0].url, "https://api.deepseek.com/chat/completions", "the run must reach the DeepSeek client, not a hard-wired Anthropic one");
    assert.equal(calls[0].auth, "Bearer sk-desk-deepseek", "the run must use the DeepSeek key");
    // #567: the active provider must never receive another provider's model id; the row's Anthropic id
    // falls back to the DeepSeek default instead of being sent to api.deepseek.com (HTTP 400).
    assert.equal(calls[0].model, "deepseek-chat");
  } finally {
    globalThis.fetch = realFetch;
    for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
});
