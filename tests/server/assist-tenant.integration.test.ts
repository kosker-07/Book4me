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
import { tenantTools, TENANT_TOOL_RISKS } from "../../server/ai/tools/tenant-assistant";
import type { ToolContext } from "../../server/ai/runtime";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required for assistant tenant tests");
const skip = !url ? "DATABASE_URL not configured" : false;
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "assist-tenant-secret-at-least-32-chars";

let db: Pool, server: any, base: string;
const id = () => randomUUID();
const tokens: Record<string, string> = {};
let dmc: string, sub: string, other: string, dmcHotel: string, otherHotel: string, dmcBooking: string, otherBooking: string, subBooking: string;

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
    booking_nights, audit_logs, ai_runs, ai_audit, ai_jobs, approval_queue, owner_notifications,
    owner_notification_deliveries, packages, package_modules, agency_module_toggles CASCADE`);
  // Every case starts with the owner assistant enabled and no platform cap so only the tenant gate decides.
  await db.query("UPDATE ai_agents SET enabled=true, daily_token_budget=200000, model='claude-sonnet-5-5' WHERE id='owner-assistant'");
  await db.query("UPDATE platform_settings SET ai_daily_token_ceiling=NULL, ai_daily_eur_cap=NULL WHERE id=1");
  const pkg = id();
  dmc = id(); sub = id(); other = id();
  await db.query("INSERT INTO packages(id,name) VALUES($1,'DMC AI')", [pkg]);
  await db.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'agent',true)", [pkg]);
  await db.query("INSERT INTO agencies(id,name,type,parent_agency_id,package_id) VALUES($1,'DMC','master',NULL,$4),($2,'Sub','sub',$1,NULL),($3,'Other','master',NULL,NULL)", [dmc, sub, other, pkg]);
  const users: [string, string, string, string | null][] = [
    [id(), "dmc@assist.test.local", "master_agency", dmc],
    [id(), "sub@assist.test.local", "sub_agency", sub],
    [id(), "admin@assist.test.local", "system_admin", null],
  ];
  for (const [uid, email, role, agency] of users) {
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
test("S1-20b module off answers 403 AI_MODULE_OFF before any model call", { skip }, async () => {
  await db.query("UPDATE package_modules SET enabled=false");
  assert.equal(await tenantAssistantGate(db, dmc, "master_agency"), "off");
  const res = await req("/api/ai/assistant/ask", "POST", { question: "hello" }, tokens.master_agency);
  assert.equal(res.status, 403);
  assert.equal(res.body.error, "AI_MODULE_OFF");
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
