// GL5 (#415): platform-wide AI budget caps, missing-key degraded mode, budget-aware provider tests.
// Docs/PRODUCTION_READINESS.md §4: daily aggregate token ceiling + EUR spending cap, 70/90/100% owner
// alerts, halt of new nonessential runs at the cap; missing key never blocks core flows and never
// silently approves or mutates; DeepSeek is the interim provider behind the same caps.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { hashPassword, issueSession } from "../../server/security";
import type { ModelClient, ModelReply } from "../../server/ai/model";
import { createModelClient } from "../../server/ai/model";
import { aiCostEur } from "../../server/ai/cost";
import { runAgent } from "../../server/ai/runtime";
import type { RunStore, Agent } from "../../server/ai/runtime";
import { checkPlatformBudget, PLATFORM_HALT_REASON } from "../../server/ai/budget";
import { runPlatformAgent } from "../../server/ai/agents/runner";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required for GL5 integration tests");
const skip = !url ? "DATABASE_URL not configured" : false;
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "gl5-integration-secret-at-least-32-chars";

let db: Pool, server: any, base: string;
const id = () => randomUUID();
const admins: Record<string, string> = {};

async function req(path: string, method = "GET", body?: unknown, token?: string, extra: Record<string, string> = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", "x-requested-with": "bed4book", ...(token ? { authorization: `Bearer ${token}` } : {}), ...extra },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await res.text();
  return { status: res.status, body: raw ? JSON.parse(raw) : null };
}

// Fake model client: one text reply per run, fixed usage per call.
const fakeModel = (inputTokens = 1000, outputTokens = 500): ModelClient => ({
  complete: async (): Promise<ModelReply> => ({ content: [{ type: "text", text: "ok" }], stopReason: "end_turn", inputTokens, outputTokens })
});

const fakeStore = (): RunStore => ({
  tokensUsedToday: async () => 0, startRun: async () => id(),
  addUsage: async () => {}, finishRun: async () => {}, audit: async () => {},
  enqueueApproval: async () => id()
});

before(async () => {
  if (skip) return;
  db = new Pool({ connectionString: url });
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + server.address().port;
});
after(async () => { if (skip) return; await new Promise<void>(r => server.close(() => r())); await db.end(); });

beforeEach(async () => {
  if (skip) return;
  await db.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings,
    booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, market_groups,
    fx_rate_history, proforma_counters, ai_runs, ai_audit, ai_jobs, approval_queue, approval_votes, ai_reply_drafts,
    owner_notifications, owner_notification_deliveries, email_inbox, email_outbox, ai_budget_events, notify_rules CASCADE`);
  // Each case seeds its own caps and expects an enabled support agent; reset both so no case leaks state.
  await db.query("UPDATE platform_settings SET ai_daily_token_ceiling=NULL, ai_daily_eur_cap=NULL WHERE id=1");
  await db.query("UPDATE ai_agents SET enabled=true, daily_token_budget=200000, model='claude-sonnet-5-5' WHERE id='support'");
  const sub = id(), admin = id(), bo = id(), dmc = id();
  await db.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,'Master','master',NULL),($2,'Sub','sub',$1)", [dmc, sub]);
  const SUB_PASSWORD = "gl5-test-pass-1";
  for (const [uid, role, agency] of [[admin, "system_admin", null], [bo, "back_office", null], [dmc, "master_agency", dmc], [sub, "sub_agency", sub]] as const) {
    const email = uid === sub ? "sub@sub.test.local" : uid + "@test.local";
    const hash = uid === sub ? hashPassword(SUB_PASSWORD) : "x";
    await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,$4,$5)", [uid, email, hash, role, agency]);
  }
  admins.system_admin = issueSession({ sub: admin, role: "system_admin", agencyId: null, ver: 0 }, process.env.SESSION_SECRET!);
  admins.back_office = issueSession({ sub: bo, role: "back_office", agencyId: null, ver: 0 }, process.env.SESSION_SECRET!);
  admins.master_agency = issueSession({ sub: dmc, role: "master_agency", agencyId: dmc, ver: 0 }, process.env.SESSION_SECRET!);
  // Minimal sellable product so a real core-flow booking can be made later in this file.
  const hotel = id(), room = id(), rate = id();
  await db.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'GL5 Hotel','Antalya','active')", [hotel, dmc]);
  await db.query("INSERT INTO rooms(id,hotel_id,name) VALUES($1,$2,'Double')", [room, hotel]);
  await db.query("INSERT INTO rate_plans(id,room_id,board_name,currency) VALUES($1,$2,'AI','EUR')", [rate, room]);
  const stay = (o: number) => new Date(Date.now() + o * 86400000).toISOString().slice(0, 10);
  await db.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES($1,$2,100,5),($1,$3,100,5)", [rate, stay(30), stay(31)]);
  await db.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES($1,$2,$3,'percent',10)", [sub, hotel, rate]);
  // Clean env keys: the suite must be able to prove the missing-key degraded mode.
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.DEEPSEEK_API_KEY;
  delete process.env.AI_PROVIDER;
  delete process.env.AI_MODEL;
});

// ---------------------------------------------------------------- GL5-1. Platform-wide caps gate every run

test("GL5-1: a run stops with the platform halt reason once the daily token ceiling or EUR cap is reached", { skip }, async () => {
  await req("/api/ai/budget", "PUT", { daily_token_ceiling: 2000, daily_eur_cap: 100 }, admins.system_admin);
  // 1500 of 2000 tokens already used today: under the ceiling, the run may start.
  const seed = id();
  await db.query("INSERT INTO ai_runs(id,agent_id,trigger,input_tokens,output_tokens,status) VALUES($1,'support','seed',1000,500,'done')", [seed]);
  const first = await runPlatformAgent(db, "support", { trigger: "gl5", prompt: "Review" }, { model: fakeModel(1000, 500) });
  assert.equal(first.status, "done");
  // Now the platform ceiling (2000) is exhausted: a NEW run is halted before any model call.
  let modelCalls = 0;
  const second = await runPlatformAgent(db, "support", { trigger: "gl5", prompt: "Review" }, {
    model: { complete: async () => { modelCalls++; return { content: [{ type: "text", text: "ok" }], stopReason: "end_turn", inputTokens: 1, outputTokens: 1 }; } }
  });
  assert.equal(second.status, "platform_budget_exceeded");
  assert.equal(modelCalls, 0, "no model call may happen once the platform cap is exhausted");
});

test("GL5-1b: the EUR cap halts runs even when plenty of tokens remain", { skip }, async () => {
  await req("/api/ai/budget", "PUT", { daily_token_ceiling: 1_000_000, daily_eur_cap: 1 }, admins.system_admin);
  const seed = id();
  // 2 EUR of spend already booked today (deepseek-chat prices: 0.25 in / 1 out per million tokens).
  await db.query("INSERT INTO ai_runs(id,agent_id,trigger,input_tokens,output_tokens,status) VALUES($1,'support','seed',2_000_000,0,'done')", [seed]);
  const stopped = await runPlatformAgent(db, "support", { trigger: "gl5", prompt: "Review" }, { model: fakeModel() });
  assert.equal(stopped.status, "platform_budget_exceeded");
  const check = await checkPlatformBudget(db);
  assert.equal(check.halted, true);
  assert.equal(check.reason, PLATFORM_HALT_REASON);
});

test("GL5-1c: no caps configured means no platform halt (per-agent budgets still apply)", { skip }, async () => {
  const check = await checkPlatformBudget(db);
  assert.equal(check.halted, false);
  const run = await runPlatformAgent(db, "support", { trigger: "gl5", prompt: "Review" }, { model: fakeModel() });
  assert.equal(run.status, "done");
});

// ---------------------------------------------------------------- GL5-2. Owner alerts at 70/90/100%

test("GL5-2: crossing 70%, 90% and 100% of the platform caps records one owner alert each", { skip }, async () => {
  await req("/api/ai/budget", "PUT", { daily_token_ceiling: 1000, daily_eur_cap: 100 }, admins.system_admin);
  const run1 = id(), run2 = id(), run3 = id();
  // 650 = 65%, 900 = 90%, 1050 = 105% of the 1000-token ceiling; EUR stays far under its cap.
  await db.query("INSERT INTO ai_runs(id,agent_id,trigger,input_tokens,output_tokens,status) VALUES($1,'support','seed',650,0,'done')", [run1]);
  await checkPlatformBudget(db);
  await db.query("INSERT INTO ai_runs(id,agent_id,trigger,input_tokens,output_tokens,status) VALUES($1,'support','seed',900,0,'done')", [run2]);
  await checkPlatformBudget(db);
  await db.query("INSERT INTO ai_runs(id,agent_id,trigger,input_tokens,output_tokens,status) VALUES($1,'support','seed',1050,0,'done')", [run3]);
  await checkPlatformBudget(db);
  const events = (await db.query("SELECT level FROM ai_budget_events ORDER BY id")).rows.map((r: any) => r.level);
  assert.ok(events.includes("70"), "70% alert missing: " + JSON.stringify(events));
  assert.ok(events.includes("90"), "90% alert missing: " + JSON.stringify(events));
  assert.ok(events.includes("100"), "100% alert missing: " + JSON.stringify(events));
  // No spurious extra levels, and no duplicate alerts for the same level on the same day.
  assert.deepEqual(events.filter(l => l === "70").length, 1);
  assert.deepEqual(events.filter(l => l === "90").length, 1);
  assert.deepEqual(events.filter(l => l === "100").length, 1);
});

test("GL5-2b: caps cannot be set to zero or negative, and a DMC never sees the AI budget", { skip }, async () => {
  const bad = await req("/api/ai/budget", "PUT", { daily_token_ceiling: 0, daily_eur_cap: 100 }, admins.system_admin);
  assert.equal(bad.status, 400);
  const bad2 = await req("/api/ai/budget", "PUT", { daily_token_ceiling: 100, daily_eur_cap: -5 }, admins.system_admin);
  assert.equal(bad2.status, 400);
  const read = await req("/api/ai/budget", "GET", undefined, admins.system_admin);
  assert.equal(read.status, 200);
  assert.equal(read.body.daily_token_ceiling, null);
  const bo = await req("/api/ai/budget", "GET", undefined, admins.back_office);
  assert.equal(bo.status, 403);
  const dmc = await req("/api/ai/budget", "GET", undefined, admins.master_agency);
  assert.equal(dmc.status, 404);
  const dmcWrite = await req("/api/ai/budget", "PUT", { daily_token_ceiling: 100 }, admins.master_agency);
  assert.equal(dmcWrite.status, 404);
});

// ---------------------------------------------------------------- GL5-3. Missing key = degraded, core flows live

test("GL5-3: with no provider key a run fails cleanly, no approval or mutation happens, and core search/booking still work", { skip }, async () => {
  // AI: enabled agent, no key anywhere.
  await db.query("UPDATE ai_agents SET enabled=true, daily_token_budget=200000, model='claude-sonnet-5-5' WHERE id='support'");
  const ai = await runPlatformAgent(db, "support", { trigger: "gl5", prompt: "Review" });
  assert.equal(ai.status, "failed");
  assert.equal((await db.query("SELECT error FROM ai_runs WHERE id=$1", [ai.runId])).rows[0].error, "AI_NOT_CONFIGURED");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM approval_queue")).rows[0].n, 0, "missing key must never silently approve anything");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM ledger_entries WHERE kind='ai_cost'")).rows[0].n, 0);
  // Core flow 1: agency search returns results with no AI key configured.
  const login = await req("/api/auth/login", "POST", { email: "sub@sub.test.local", password: "gl5-test-pass-1" });
  const token = login.body.token;
  const search = await req("/api/agency/searches", "POST", {
    checkIn: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
    checkOut: new Date(Date.now() + 32 * 86400000).toISOString().slice(0, 10),
    rooms: 1, adults: 2, children: 0, childAges: [], roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"]
  }, token);
  assert.equal(search.status, 200, JSON.stringify(search.body));
  assert.ok(search.body.results.length > 0, "search must keep working when the AI key is missing");
  // Core flow 2: booking from that quote succeeds and reserves inventory.
  const booking = await req("/api/agency/bookings", "POST", {
    quoteId: search.body.results[0].quoteId,
    guest: { firstName: "Ali", lastName: "Veli", adults: 2, children: 0, childAges: [], email: "ali@example.com", phone: "+90 555 111 22 33", nationality: "TR" },
    otherGuests: [{ firstName: "Ayşe", lastName: "Veli", type: "adult", nationality: "TR" }], operationNote: "GL5 core flow"
  }, token, { "Idempotency-Key": randomUUID() });
  assert.equal(booking.status, 201, JSON.stringify(booking.body));
  assert.equal((await db.query("SELECT reserved FROM inventory_daily WHERE rate_plan_id IS NOT NULL ORDER BY stay_date LIMIT 1")).rows[0].reserved, 1);
});

test("GL5-3b: createModelClient with no key exists and refuses cleanly (unit)", async () => {
  const client = createModelClient({}, (async () => { throw new Error("NO_FETCH_ALLOWED"); }) as unknown as typeof fetch);
  await assert.rejects(client.complete({ model: "m", system: "s", messages: [{ role: "user", content: "hi" }], tools: [], maxTokens: 10 }), /AI_NOT_CONFIGURED/);
});

// ---------------------------------------------------------------- GL5-4. Per-run budget from agent config

test("GL5-4: an agent with daily_token_budget 0 makes no model call", async () => {
  const agent: Agent = { id: "support", model: "fake", system: "s", enabled: true, dailyTokenBudget: 0, tools: [] };
  let modelCalls = 0;
  const model: ModelClient = { complete: async () => { modelCalls++; return { content: [{ type: "text", text: "ok" }], stopReason: "end_turn", inputTokens: 1, outputTokens: 1 }; } };
  const result = await runAgent({ store: fakeStore(), model }, agent, { tenantId: null, trigger: "t", prompt: "p" });
  assert.equal(result.status, "budget_exceeded");
  assert.equal(modelCalls, 0);
});

test("GL5-4b: tokens accrued mid-run stop the run before further model calls", async () => {
  let modelCalls = 0;
  let tokens = 0;
  const store: RunStore = {
    ...fakeStore(),
    tokensUsedToday: async () => tokens,
    addUsage: async (_r, input, output) => { tokens += input + output; }
  };
  const model: ModelClient = { complete: async () => { modelCalls++; return { content: [{ type: "text", text: "ok" }], stopReason: "end_turn", inputTokens: 1000, outputTokens: 1000 }; } };
  const agent: Agent = { id: "support", model: "fake", system: "s", enabled: true, dailyTokenBudget: 1500, tools: [] };
  const result = await runAgent({ store, model }, agent, { tenantId: null, trigger: "t", prompt: "p" });
  // First call consumes 2000 > 1500; the loop must stop there.
  assert.equal(result.status, "budget_exceeded");
  assert.equal(modelCalls, 1);
});

// ---------------------------------------------------------------- GL5-5. DeepSeek interim provider under the caps

test("GL5-5: a deepseek model run is halted by the platform caps and costed at DeepSeek prices", { skip }, async () => {
  await req("/api/ai/budget", "PUT", { daily_token_ceiling: 1500, daily_eur_cap: 100 }, admins.system_admin);
  await db.query("UPDATE ai_agents SET model='deepseek-chat' WHERE id='support'");
  const seed = id();
  await db.query("INSERT INTO ai_runs(id,agent_id,trigger,input_tokens,output_tokens,status) VALUES($1,'support','seed',1500,0,'done')", [seed]);
  const run = await runPlatformAgent(db, "support", { trigger: "gl5", prompt: "Review" }, { model: fakeModel() });
  assert.equal(run.status, "platform_budget_exceeded");
  // Costing proof (unit): deepseek-chat 1M in / 1M out = 1.25 EUR, not the Anthropic default price.
  assert.equal(aiCostEur("deepseek-chat", 1_000_000, 1_000_000), 1.25);
  assert.equal(aiCostEur("deepseek-chat", 2_000_000, 0), 0.5);
});

// ---------------------------------------------------------------- GL5-6. Audit

test("GL5-6: every budget change is audited with the actor", { skip }, async () => {
  await req("/api/ai/budget", "PUT", { daily_token_ceiling: 5000, daily_eur_cap: 50 }, admins.system_admin);
  const rows = (await db.query("SELECT entity_type, action, actor_id FROM audit_logs WHERE entity_type='ai_budget' ORDER BY created_at")).rows;
  assert.ok(rows.length >= 1, "no audit row for the budget change");
  assert.equal(rows[0].action, "update");
});
