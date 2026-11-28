// #1291 ASSIST-TENANT-1: the personal assistant answers a DMC admin (master_agency) and a
// sub_agency inside its own tenant scope, only while the DMC AI module is on, and stops at the
// per-tenant daily quota. Read-only in V1; the operator (system_admin) path is unchanged.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { hashPassword, issueSession } from "../../server/security";
import type { ModelClient, ModelReply } from "../../server/ai/model";
import { runPlatformAgent } from "../../server/ai/agents/runner";
import { runTenantAssistant, tenantAssistantGate, tenantTokensUsedToday } from "../../server/ai/agents/tenant";
import { monthlyTokens, usedPct } from "../../server/ai/package";
import { tenantTools, TENANT_TOOL_RISKS } from "../../server/ai/tools/tenant-assistant";
import type { ToolContext } from "../../server/ai/runtime";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required for assistant tenant tests");
const skip = !url ? "DATABASE_URL not configured" : false;
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "assist-tenant-secret-at-least-32-chars";

let db: Pool, server: any, base: string;
const id = () => randomUUID();
const tokens: Record<string, string> = {};
let dmcUser: string;
let dmc: string, sub: string, other: string, dmcHotel: string, otherHotel: string, dmcBooking: string, otherBooking: string, subBooking: string, resaleBooking: string;

async function req(path: string, method = "GET", body?: unknown, token?: string) {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", "x-requested-with": "bed4book", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await res.text();
  return { status: res.status, body: raw ? JSON.parse(raw) : null };
}

const fakeModel = (): ModelClient => ({
  complete: async (): Promise<ModelReply> => ({ content: [{ type: "text", text: "ok" }], stopReason: "end_turn", inputTokens: 10, outputTokens: 5 }),
});
const ctxFor = (tenantId: string | null): ToolContext => ({ tenantId, runId: id(), agentId: "owner-assistant" });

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
  await db.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, bookings, booking_status_history,
    booking_nights, audit_logs, ai_runs, ai_audit, ai_quota_reservations, ai_jobs, approval_queue, owner_notifications,
    owner_notification_deliveries, packages, package_modules, agency_module_toggles CASCADE`);
  // Every case starts with the owner assistant enabled and no platform cap so only the tenant gate decides.
  await db.query("UPDATE ai_agents SET enabled=true, daily_token_budget=200000, model='claude-sonnet-5-5' WHERE id='owner-assistant'");
  await db.query("UPDATE platform_settings SET ai_daily_token_ceiling=NULL, ai_daily_eur_cap=NULL WHERE id=1");
  const pkg = id();
  dmc = id(); sub = id(); other = id();
  await db.query("INSERT INTO packages(id,name) VALUES($1,'DMC AI')", [pkg]);
  await db.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'agent',true)", [pkg]);
  // The AI module is a contract service and a role-template grant; only the DMC (owner) needs both.
  await db.query("INSERT INTO department_permissions(role,module) VALUES('master_agency','agent'),('sub_agency','agent') ON CONFLICT DO NOTHING");
  await db.query("INSERT INTO agencies(id,name,type,parent_agency_id,package_id,contract_services) VALUES($1,'DMC','master',NULL,$4,'{hotel,reservations,agent}'),($2,'Sub','sub',$1,NULL,'{}'),($3,'Other','master',NULL,NULL,'{}')", [dmc, sub, other, pkg]);
  const users: [string, string, string, string | null][] = [
    [id(), "dmc@assist.test.local", "master_agency", dmc],
    [id(), "sub@assist.test.local", "sub_agency", sub],
    [id(), "admin@assist.test.local", "system_admin", null],
  ];
  for (const [uid, email, role, agency] of users) {
    if (role === "master_agency") dmcUser = uid;
    await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,$4,$5)", [uid, email, hashPassword("assist-test-pass-1"), role, agency]);
    tokens[role] = issueSession({ sub: uid, role: role as any, agencyId: agency, ver: 0 }, process.env.SESSION_SECRET!);
  }
  dmcHotel = id(); otherHotel = id();
  await db.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'DMC Hotel','Antalya','active'),($3,$4,'Other Hotel','Izmir','active')", [dmcHotel, dmc, otherHotel, other]);
  const room = id(), rate = id();
  await db.query("INSERT INTO rooms(id,hotel_id,name) VALUES($1,$2,'Double')", [room, dmcHotel]);
  await db.query("INSERT INTO rate_plans(id,room_id,board_name,currency) VALUES($1,$2,'AI','EUR')", [rate, room]);
  const day = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const day2 = new Date(Date.now() + 31 * 86400000).toISOString().slice(0, 10);
  await db.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES($1,$2,100,5)", [rate, day]);
  // A sub-agency booking sold on the DMC's hotel, a DMC booking, and a foreign tenant booking.
  subBooking = id(); dmcBooking = id(); otherBooking = id();
  const ins = (bid: string, agency: string, hotel: string, no: string) => db.query(
    "INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,status,check_in,check_out,total,currency,guest_first_name,guest_last_name,room_count) VALUES($1,$2,$3,$4,$5,'pending',$6,$7,100,'EUR','A','B',1)",
    [bid, no, agency, hotel, rate, day, day2]);
  await ins(subBooking, sub, dmcHotel, "AT-SUB");
  await ins(dmcBooking, dmc, dmcHotel, "AT-DMC");
  await ins(otherBooking, other, otherHotel, "AT-OTHER");
  // A resale: another agency sells on the DMC's hotel. The DMC may see the row, never the seller's price.
  resaleBooking = id();
  await ins(resaleBooking, other, dmcHotel, "AT-RESALE");
});

// ---------------------------------------------------------------- S1-20a DMC admin gets an answer
test("S1-20a a DMC admin gets an answer and the run is metered to the tenant", { skip }, async () => {
  assert.equal(await tenantAssistantGate(db, dmc, "master_agency"), "on");
  const result = await runTenantAssistant(db, dmc, { trigger: "assistant", prompt: "What is my open balance?" }, { model: fakeModel() });
  assert.equal(result.status, "done");
  assert.equal(result.text, "ok");
  const run = (await db.query("SELECT tenant_id, agent_id FROM ai_runs WHERE id=$1", [result.runId])).rows[0];
  assert.equal(run.tenant_id, dmc);
  assert.equal(run.agent_id, "owner-assistant");
});

// ---------------------------------------------------------------- S1-20b module off -> 403 AI_MODULE_OFF
test("S1-20b module off answers 404 NOT_FOUND before any model call", { skip }, async () => {
  await db.query("UPDATE package_modules SET enabled=false");
  assert.equal(await tenantAssistantGate(db, dmc, "master_agency"), "off");
  const res = await req("/api/ai/assistant/ask", "POST", { question: "hello" }, tokens.master_agency);
  assert.equal(res.status, 404);
  assert.equal(res.body.error, "NOT_FOUND");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM ai_runs")).rows[0].n, 0, "no run may be created while the module is off");
});

// ---------------------------------------------------------------- S1-20c sub-agency only sees its own book
test("S1-20c sub-agency book scope hides another tenant even through a prompt-injection field", { skip }, async () => {
  assert.equal(await tenantAssistantGate(db, sub, "sub_agency"), "on");
  const tool = tenantTools(db).find(t => t.name === "tenantBookings");
  assert.ok(tool, "tenantBookings must exist");
  assert.equal(tool!.risk, "low");
  const own = JSON.parse(await tool!.run({}, ctxFor(sub)));
  const ids = own.map((r: any) => r.booking_id);
  assert.ok(ids.includes(subBooking), "the sub-agency's own booking is visible");
  assert.ok(!ids.includes(dmcBooking) && !ids.includes(otherBooking), "no other tenant's booking is visible");
  // An injected hotel id must not widen the scope.
  const injected = await tool!.run({ hotel_id: otherHotel }, ctxFor(sub))
    .then(r => JSON.parse(r).map((x: any) => x.booking_id)).catch(() => null);
  assert.ok(injected === null || !injected.includes(dmcBooking) && !injected.includes(otherBooking), "injection cannot read another tenant");
  // No tool may take a tenant or agency scope from the model.
  for (const t of tenantTools(db)) {
    const props = Object.keys((t.input_schema as any).properties ?? {});
    assert.ok(!props.some(p => /tenant|agency_id|owner_agency/i.test(p)), `${t.name} must not accept a tenant scope`);
  }
});

// ---------------------------------------------------------------- S1-20d operator path unchanged
test("S1-20d the platform owner-assistant path still works for system_admin", { skip }, async () => {
  const result = await runPlatformAgent(db, "owner-assistant", { trigger: "owner_question", prompt: "Summary" }, { model: fakeModel() });
  assert.equal(result.status, "done");
  const run = (await db.query("SELECT tenant_id FROM ai_runs WHERE id=$1", [result.runId])).rows[0];
  assert.equal(run.tenant_id, null);
  const res = await req("/api/ai/assistant/ask", "POST", { question: "What is my margin?" }, tokens.system_admin);
  assert.notEqual(res.status, 403, "system_admin is never role-blocked");
});

// ---------------------------------------------------------------- S1-20e tenant quota 100% stops the assistant
test("S1-20e a tenant at 100% of its daily quota is stopped before any model call", { skip }, async () => {
  await db.query("UPDATE agencies SET ai_daily_token_quota=1000 WHERE id=$1", [dmc]);
  await db.query("INSERT INTO ai_runs(agent_id,tenant_id,trigger,status,input_tokens,output_tokens) VALUES('owner-assistant',$1,'seed','done',600,400)", [dmc]);
  assert.equal(await tenantTokensUsedToday(db, dmc), 1000);
  let modelCalls = 0;
  const result = await runTenantAssistant(db, dmc, { trigger: "assistant", prompt: "again" }, {
    model: { complete: async () => { modelCalls++; return { content: [{ type: "text", text: "ok" }], stopReason: "end_turn", inputTokens: 1, outputTokens: 1 }; } },
  });
  assert.equal(result.status, "budget_exceeded");
  assert.equal(modelCalls, 0, "no model call may happen once the tenant quota is spent");
});

// ---------------------------------------------------------------- tools are read-only in V1
test("S1-20f every tenant tool is low risk and listed in TENANT_TOOL_RISKS", { skip }, async () => {
  const tools = tenantTools(db);
  assert.ok(tools.length >= 4);
  for (const tool of tools) {
    assert.equal(tool.risk, "low", `${tool.name} must be low risk in V1`);
    assert.equal((TENANT_TOOL_RISKS as Record<string, string>)[tool.name], "low");
  }
});

// ---------------------------------------------------------------- ASSIST-T6 package off + toggle on
test("ASSIST-T6 a package that excludes the module stays closed even with the toggle on", { skip }, async () => {
  await db.query("UPDATE package_modules SET enabled=false WHERE module='agent'");
  await db.query("INSERT INTO agency_module_toggles(agency_id,module,enabled) VALUES($1,'agent',true)", [dmc]);
  assert.equal(await tenantAssistantGate(db, dmc, "master_agency"), "off");
  const res = await req("/api/ai/assistant/ask", "POST", { question: "hello" }, tokens.master_agency);
  assert.equal(res.status, 404);
  assert.equal(res.body.error, "NOT_FOUND");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM ai_runs")).rows[0].n, 0, "no run while the package excludes the module");
});

// ---------------------------------------------------------------- ASSIST-T7 package on + toggle off
test("ASSIST-T7 an operator toggle set off closes a module the package includes", { skip }, async () => {
  assert.equal(await tenantAssistantGate(db, dmc, "master_agency"), "on");
  await db.query("INSERT INTO agency_module_toggles(agency_id,module,enabled) VALUES($1,'agent',false)", [dmc]);
  assert.equal(await tenantAssistantGate(db, dmc, "master_agency"), "off");
  const res = await req("/api/ai/assistant/ask", "POST", { question: "hello" }, tokens.master_agency);
  assert.equal(res.status, 404);
  assert.equal(res.body.error, "NOT_FOUND");
});

// ---------------------------------------------------------------- ASSIST-T8 a null tenant is not a wildcard
test("ASSIST-T8 a null-tenant context cannot read anything", { skip }, async () => {
  const input: Record<string, unknown> = {
    tenantBookings: {}, tenantBookingDetail: { booking_id: dmcBooking }, tenantHotels: {},
    tenantLedger: {}, tenantSubAgencies: {}, tenantCrmRecords: {}, requestDevelopment: { request: "a change" },
  };
  for (const tool of tenantTools(db)) {
    await assert.rejects(tool.run(input[tool.name] ?? {}, ctxFor(null)),
      (e: Error) => e.message === "TENANT_REQUIRED", `${tool.name} must refuse a null tenant`);
  }
});

// ---------------------------------------------------------------- ASSIST-T9 resale price hidden
test("ASSIST-T9 a row sold by another agency hides that seller's price and name", { skip }, async () => {
  const rows = JSON.parse(await tenantTools(db).find(t => t.name === "tenantBookings")!.run({}, ctxFor(dmc)));
  const resale = rows.find((r: any) => r.booking_id === resaleBooking);
  assert.ok(resale, "the owner hotel makes the resale row visible to the DMC");
  assert.equal(resale.total, null, "another agency's sale price must be hidden");
  assert.equal(resale.agency_name, null, "another agency's name must be hidden");
  const own = rows.find((r: any) => r.booking_id === dmcBooking);
  assert.notEqual(own.total, null, "the DMC still sees its own price");
  assert.equal(own.agency_name, "DMC");
  const detail = JSON.parse(await tenantTools(db).find(t => t.name === "tenantBookingDetail")!
    .run({ booking_id: resaleBooking }, ctxFor(dmc)));
  assert.equal(detail.total, null);
  assert.equal(detail.agency_name, null);
});

// ---------------------------------------------------------------- ASSIST-T10 a run cannot pass the quota
test("ASSIST-T10 one run cannot spend past the DMC daily quota", { skip }, async () => {
  await db.query("UPDATE agencies SET ai_daily_token_quota=1000 WHERE id=$1", [dmc]);
  // 95% spent today by another agent of the same tenant: 50 tokens are left for this run.
  await db.query("INSERT INTO ai_runs(agent_id,tenant_id,trigger,status,input_tokens,output_tokens) VALUES('reservations',$1,'seed','done',900,50)", [dmc]);
  assert.equal(await tenantTokensUsedToday(db, dmc), 950);
  let modelCalls = 0;
  const result = await runTenantAssistant(db, dmc, { trigger: "assistant", prompt: "spend" }, {
    model: { complete: async () => { modelCalls++; return { content: [{ type: "text", text: "ok" }], stopReason: "end_turn", inputTokens: 30, outputTokens: 30 }; } },
  });
  assert.equal(result.status, "budget_exceeded");
  assert.equal(modelCalls, 1, "the run stops after the first call instead of spending past the remaining 50 tokens");
});

// ---------------------------------------------------------------- ASSIST-T11 parallel runs share the quota
test("ASSIST-T11 parallel DMC and sub-agency runs never exceed the shared quota", { skip }, async () => {
  await db.query("UPDATE agencies SET ai_daily_token_quota=300 WHERE id=$1", [dmc]);
  let release!: () => void;
  const parked = new Promise<void>(r => { release = r; });
  let modelCalls = 0;
  const slow: ModelClient = {
    complete: async () => {
      modelCalls++;
      await parked; // hold every accepted run until all claims have committed
      return { content: [{ type: "text", text: "ok" }], stopReason: "end_turn", inputTokens: 100, outputTokens: 0 };
    },
  };
  const runs = [dmc, sub, dmc, sub].map(t =>
    runTenantAssistant(db, t, { trigger: "assistant", prompt: "parallel" }, { model: slow }));
  // Claims happen before any model call, so every accepted run is parked here while they all commit.
  await new Promise(r => setTimeout(r, 150));
  const open = (await db.query(
    "SELECT COALESCE(SUM(budget),0)::int AS n FROM ai_quota_reservations WHERE state='reserved'")).rows[0].n;
  assert.ok(open <= 300, `open reservations ${open} must never exceed the shared quota 300`);
  release();
  const results = await Promise.all(runs);
  assert.equal(results.filter(r => r.status !== "budget_exceeded").length, 1,
    "only one run may hold the whole remaining allowance");
  assert.equal(modelCalls, 1, "a run that got no allowance must not call the model");
  const spent = (await db.query(
    "SELECT COALESCE(SUM(input_tokens + output_tokens),0)::int AS n FROM ai_runs WHERE tenant_id=$1 OR tenant_id=$2",
    [dmc, sub])).rows[0].n;
  assert.ok(spent <= 300, `spent ${spent} must not pass the shared quota`);
});

// ---------------------------------------------------------------- ASSIST-T12 a failed run releases its claim
test("ASSIST-T12 a failed run releases its reservation", { skip }, async () => {
  await db.query("UPDATE agencies SET ai_daily_token_quota=1000 WHERE id=$1", [dmc]);
  const failing: ModelClient = { complete: async () => { throw new Error("MODEL_DOWN"); } };
  const failed = await runTenantAssistant(db, dmc, { trigger: "assistant", prompt: "boom" }, { model: failing });
  assert.equal(failed.status, "failed");
  const claim = (await db.query(
    "SELECT state FROM ai_quota_reservations ORDER BY created_at DESC LIMIT 1")).rows[0];
  assert.ok(claim, "the run must record a reservation before the model call");
  assert.equal(claim.state, "released", "a failed run must give its allowance back, not hold it all day");
  const again = await runTenantAssistant(db, dmc, { trigger: "assistant", prompt: "after" }, { model: fakeModel() });
  assert.equal(again.status, "done", "the released allowance is usable by the next run");
});

// ---------------------------------------------------------------- ASSIST-T13 platform-wide spend is not the tenant's budget
test("ASSIST-T13 platform-wide spend of the agent id does not stop a tenant run", { skip }, async () => {
  await db.query("UPDATE agencies SET ai_daily_token_quota=300 WHERE id=$1", [dmc]);
  // The platform owner assistant already spent 10,000 tokens today; that is not the DMC's allowance.
  await db.query("INSERT INTO ai_runs(agent_id,tenant_id,trigger,status,input_tokens,output_tokens) VALUES('owner-assistant',NULL,'seed','done',9000,1000)");
  const first = await runTenantAssistant(db, dmc, { trigger: "assistant", prompt: "hi" }, { model: fakeModel() });
  assert.equal(first.status, "done", "a platform-wide spend must not consume the DMC claim");
  const second = await runTenantAssistant(db, sub, { trigger: "assistant", prompt: "hi" }, { model: fakeModel() });
  assert.equal(second.status, "done", "DMC A spending its claim never blocks DMC B's sub-agency");
});

// ---------------------------------------------------------------- ASSIST-T14 per-user deny wins
test("ASSIST-T14 a per-user deny closes the assistant when package and role allow it", { skip }, async () => {
  assert.equal(await tenantAssistantGate(db, dmc, "master_agency", dmcUser), "on");
  await db.query("INSERT INTO user_permissions(user_id,module,allowed) VALUES($1,'agent',false)", [dmcUser]);
  assert.equal(await tenantAssistantGate(db, dmc, "master_agency", dmcUser), "off");
  const res = await req("/api/ai/assistant/ask", "POST", { question: "hello" }, tokens.master_agency);
  assert.equal(res.status, 404);
});

// ---------------------------------------------------------------- ASSIST-T15 monthly package spent stops the run
test("ASSIST-T15 a tenant assistant run stops with quota_exceeded and makes no provider call when the DMC monthly package is spent", { skip }, async () => {
  await db.query("INSERT INTO ai_packages(agency_id, enabled, monthly_quota) VALUES($1,true,1000)", [dmc]);
  // 1000 of 1000 tokens already spent this month on the DMC package.
  await db.query(
    `INSERT INTO ai_usage_records(agency_id, agent_id, job, status, tokens_in, tokens_out, idempotency_key)
     VALUES($1,'reservations','quote','done',900,100,'spent-package')`, [dmc]);
  assert.equal(await usedPct(db, dmc), 100);
  let modelCalls = 0;
  const result = await runTenantAssistant(db, dmc, { trigger: "assistant", prompt: "spend" }, {
    model: { complete: async () => { modelCalls++; return { content: [{ type: "text", text: "ok" }], stopReason: "end_turn", inputTokens: 10, outputTokens: 5 }; } },
  });
  assert.equal(result.status, "quota_exceeded");
  assert.equal(result.error, "AI_QUOTA_EXCEEDED");
  assert.equal(modelCalls, 0, "a spent monthly package must stop the run before any provider call");
});

// ---------------------------------------------------------------- ASSIST-T16 sub-agency run on the parent DMC package
test("ASSIST-T16 a sub-agency assistant run is metered on the parent DMC and counts toward its 80/100 % alerts", { skip }, async () => {
  // The DMC bought 1000 tokens this month and already used 785; a 15-token sub run crosses 80 %.
  await db.query("INSERT INTO ai_packages(agency_id, enabled, monthly_quota) VALUES($1,true,1000)", [dmc]);
  await db.query(
    `INSERT INTO ai_usage_records(agency_id, agent_id, job, status, tokens_in, tokens_out, idempotency_key)
     VALUES($1,'4desk','quote','done',785,0,'dmc-used')`, [dmc]);
  assert.equal(await monthlyTokens(db, dmc), 785);
  const result = await runTenantAssistant(db, sub, { trigger: "assistant", prompt: "hi" }, { model: fakeModel() });
  assert.equal(result.status, "done", "the DMC package is not spent yet, so the sub-agency run answers");
  const run = (await db.query("SELECT tenant_id FROM ai_runs WHERE id=$1", [result.runId])).rows[0];
  assert.equal(run.tenant_id, sub, "the run keeps the sub-agency scope; only its meter rolls up to the DMC");
  assert.equal(await monthlyTokens(db, dmc), 800, "the sub-agency's 15 tokens count toward the parent DMC's month");
  assert.equal(await usedPct(db, dmc), 80);
  const alerts = (await db.query("SELECT threshold FROM ai_quota_alerts WHERE agency_id=$1 ORDER BY threshold", [dmc]))
    .rows.map(r => Number(r.threshold));
  assert.deepEqual(alerts, [80], "the sub run that crosses 80 % raises the DMC alert once");
  // A spent DMC package stops a sub-agency run before any provider call.
  await db.query("UPDATE ai_packages SET monthly_quota=800 WHERE agency_id=$1", [dmc]);
  let modelCalls = 0;
  const stopped = await runTenantAssistant(db, sub, { trigger: "assistant", prompt: "again" }, {
    model: { complete: async () => { modelCalls++; return { content: [{ type: "text", text: "ok" }], stopReason: "end_turn", inputTokens: 10, outputTokens: 5 }; } },
  });
  assert.equal(stopped.status, "quota_exceeded");
  assert.equal(modelCalls, 0, "the parent DMC's spent package must stop a sub-agency run");
});
