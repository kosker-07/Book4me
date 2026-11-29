// AG8 4CARE (Phase 8a+, S1.21): CRM brief agent, slice A.
// Step 1 of #555 is tests first. These tests fix the contract for the read-only daily brief
// (churn-risk accounts S1-181, stalled pipeline S1-183, overdue reminders S1-184, support items
// near SLA S1-185), tenant isolation, the package gate and the proposal-through-approval rule.
// Implementation lands in step 2 (`server/ai/tools/care.ts`, `server/ai/agents/4care.ts`).
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;

let pool: any;
const tag = randomUUID().slice(0, 8);
let dmc: string, sub1: string, sub2: string, otherDmc: string, otherSub: string, dmcUser: string;
let pkg: string, otherPkg: string;
let hotel1: string, hotel2: string, room1: string, room2: string, rate1: string, rate2: string;
let carePrev: { enabled: boolean; model: string; daily_token_budget: number } | null = null;

const ids = {
  droppedBooking: randomUUID(),
  droppedPastBooking: randomUUID(),
  steadyBooking: randomUUID(),
  steadyPastBooking: randomUUID(),
  otherBooking: randomUUID(),
  stalledOpportunity: randomUUID(),
  freshOpportunity: randomUUID(),
  lostOpportunity: randomUUID(),
  activeOpportunity: randomUUID(),
  otherOpportunity: randomUUID(),
  overdueReminder: randomUUID(),
  sentReminder: randomUUID(),
  otherReminder: randomUUID(),
  nearSlaException: randomUUID(),
  freshException: randomUUID(),
  resolvedException: randomUUID(),
  otherException: randomUUID(),
};

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);
const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000);
const dateOnly = (d: Date) => d.toISOString().slice(0, 10);
const inDays = (d: number) => dateOnly(new Date(Date.now() + d * 86_400_000));

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  dmc = randomUUID();
  sub1 = randomUUID();
  sub2 = randomUUID();
  otherDmc = randomUUID();
  otherSub = randomUUID();
  dmcUser = randomUUID();
  pkg = randomUUID();
  otherPkg = randomUUID();
  hotel1 = randomUUID();
  hotel2 = randomUUID();
  room1 = randomUUID();
  room2 = randomUUID();
  rate1 = randomUUID();
  rate2 = randomUUID();

  await pool.query("INSERT INTO packages(id,name) VALUES($1,$2),($3,$4)",
    [pkg, `Care package ${tag}`, otherPkg, `Care other package ${tag}`]);
  await pool.query(
    `INSERT INTO agencies(id,name,type,parent_agency_id,package_id) VALUES
       ($1,$6,'master',NULL,$11),($2,$7,'sub',$1,NULL),($3,$8,'sub',$1,NULL),
       ($4,$9,'master',NULL,$12),($5,$10,'sub',$4,NULL)`,
    [dmc, sub1, sub2, otherDmc, otherSub,
      `Care DMC ${tag}`, `Care sub1 ${tag}`, `Care sub2 ${tag}`, `Care other DMC ${tag}`, `Care other sub ${tag}`,
      pkg, otherPkg]);
  await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'agent',true),($2,'agent',true)", [pkg, otherPkg]);
  await pool.query(
    "INSERT INTO users(id,agency_id,email,password_hash,role) VALUES($1,$2,$3,'x','master_agency')",
    [dmcUser, dmc, `care-${tag}@example.test`]);
  await pool.query(
    "INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$3,$4,'Test','active'),($2,$5,$6,'Test','active')",
    [hotel1, hotel2, dmc, `Care Hotel 1 ${tag}`, otherDmc, `Care Hotel 2 ${tag}`]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES($1,$3,$5),($2,$4,$6)",
    [room1, room2, hotel1, hotel2, `Care Room 1 ${tag}`, `Care Room 2 ${tag}`]);
  await pool.query(
    `INSERT INTO rate_plans(id,room_id,board_name,currency) VALUES($1,$3,'RO','EUR'),($2,$4,'RO','EUR')`,
    [rate1, rate2, room1, room2]);

  carePrev = (await pool.query(
    "SELECT enabled, model, daily_token_budget FROM ai_agents WHERE id='4care'")).rows[0] ?? null;
  await pool.query(
    `INSERT INTO ai_agents(id,name,function_name,model,enabled,daily_token_budget)
     VALUES('4care','4CARE','crm','test-model',true,200000)
     ON CONFLICT (id) DO UPDATE SET enabled=true`);

  const addBooking = (o: {
    id: string; agency: string; hotel?: string; rate?: string; total: number;
    createdAt: Date; status?: string; checkInDays?: number;
  }) => pool.query(
    `INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,
       room_count,total,currency,status,guest_first_name,guest_last_name,created_at)
     VALUES($1,$2,$3,$4,$5,$6,$7,1,$8,'EUR',$9,'Ada','Lovelace',$10)`,
    [o.id, `CAR-${tag}-${o.id.slice(0, 4)}`, o.agency, o.hotel ?? hotel1, o.rate ?? rate1,
      inDays(o.checkInDays ?? 21), inDays((o.checkInDays ?? 21) + 2), o.total,
      o.status ?? "approved", o.createdAt]);

  // sub1: sales fall from 4 000 to 1 000 and searches from 20 to 2 -> churn risk.
  await addBooking({ id: ids.droppedBooking, agency: sub1, total: 1000, createdAt: daysAgo(5) });
  await addBooking({ id: ids.droppedPastBooking, agency: sub1, total: 4000, createdAt: daysAgo(40) });
  // sub2: steady business, must not be flagged.
  await addBooking({ id: ids.steadyBooking, agency: sub2, total: 1000, createdAt: daysAgo(5) });
  await addBooking({ id: ids.steadyPastBooking, agency: sub2, total: 1000, createdAt: daysAgo(40) });
  // otherDmc's sub also falls, so the other DMC's own brief has a churn item to show.
  await addBooking({ id: ids.otherBooking, agency: otherSub, hotel: hotel2, rate: rate2, total: 1000, createdAt: daysAgo(5) });
  await addBooking({ id: randomUUID(), agency: otherSub, hotel: hotel2, rate: rate2, total: 4000, createdAt: daysAgo(40) });

  const addQuery = (agency: string, createdAt: Date) => pool.query(
    "INSERT INTO query_log(id,created_at,actor_kind,agency_id) VALUES($1,$2,'sub_agency',$3)",
    [randomUUID(), createdAt, agency]);
  for (let i = 0; i < 2; i++) await addQuery(sub1, daysAgo(3 + i));
  for (let i = 0; i < 20; i++) await addQuery(sub1, daysAgo(35 + i));
  for (let i = 0; i < 20; i++) await addQuery(sub2, daysAgo(3 + i));
  for (let i = 0; i < 20; i++) await addQuery(sub2, daysAgo(35 + i));
  for (let i = 0; i < 2; i++) await addQuery(otherSub, daysAgo(3 + i));
  for (let i = 0; i < 20; i++) await addQuery(otherSub, daysAgo(35 + i));

  const addOpportunity = (o: {
    id: string; agency: string; account: string; stage: string; stageSince: Date;
  }) => pool.query(
    `INSERT INTO crm_opportunities(id,agency_id,account_agency_id,name,stage,stage_since,next_step)
     VALUES($1,$2,$3,$4,$5,$6,'Call back')`,
    [o.id, o.agency, o.account, `Care deal ${o.id.slice(0, 4)} ${tag}`, o.stage, o.stageSince]);
  await addOpportunity({ id: ids.stalledOpportunity, agency: dmc, account: sub1, stage: "offer", stageSince: daysAgo(30) });
  await addOpportunity({ id: ids.freshOpportunity, agency: dmc, account: sub2, stage: "offer", stageSince: daysAgo(2) });
  // A lost deal needs its reason in the same statement: the table checks it on insert.
  await pool.query(
    `INSERT INTO crm_opportunities(id,agency_id,account_agency_id,name,stage,stage_since,lost_reason,next_step)
     VALUES($1,$2,$3,$4,'lost',$5,'price','Call back')`,
    [ids.lostOpportunity, dmc, sub1, `Care lost deal ${tag}`, daysAgo(60)]);
  await addOpportunity({ id: ids.activeOpportunity, agency: dmc, account: sub2, stage: "active_customer", stageSince: daysAgo(60) });
  await addOpportunity({ id: ids.otherOpportunity, agency: otherDmc, account: otherSub, stage: "offer", stageSince: daysAgo(30) });
  await pool.query(
    "INSERT INTO crm_settings(agency_id,stall_days) VALUES($1,14) ON CONFLICT (agency_id) DO UPDATE SET stall_days=14", [dmc]);

  const addRule = (owner: string | null) => pool.query(
    `INSERT INTO crm_reminder_rules(id,owner_agency_id,trigger,days_before,created_by)
     VALUES($1,$2,'payment_due',3,$3)`,
    [randomUUID(), owner, dmcUser]);
  await addRule(dmc);
  await addRule(otherDmc);
  const dmcRule = (await pool.query("SELECT id FROM crm_reminder_rules WHERE owner_agency_id=$1", [dmc])).rows[0].id;
  const otherRule = (await pool.query("SELECT id FROM crm_reminder_rules WHERE owner_agency_id=$1", [otherDmc])).rows[0].id;
  // One row per subject and period: the sent reminder belongs to an older period, so it is not overdue.
  await pool.query(
    `INSERT INTO crm_reminders(id,rule_id,owner_agency_id,subject_type,subject_id,recipient_agency_id,period_key,send_on,state) VALUES
       ($1,$2,$3,'booking',$4,$3,$5,$5,'scheduled'),
       ($6,$2,$3,'booking',$4,$3,$7,$7,'sent'),
       ($8,$9,$10,'booking',$11,$10,$5,$5,'scheduled')`,
    [ids.overdueReminder, dmcRule, dmc, ids.droppedBooking, dateOnly(daysAgo(2)),
      ids.sentReminder, dateOnly(daysAgo(40)),
      ids.otherReminder, otherRule, otherDmc, ids.otherBooking]);

  const addSupplierBooking = (id: string, bookingId: string) => pool.query(
    `INSERT INTO supplier_bookings(id,booking_id,supplier_code,client_reference,state,supplier_ref)
     VALUES($1,$2,'hotelbeds',$3,'CONFIRMED','HB-' || $4)`,
    [id, bookingId, `B4B-CARE-${id.slice(0, 8)}`, id.slice(0, 8)]);
  const addException = (o: { id: string; supplierBooking: string; createdAt: Date; resolved?: boolean }) => pool.query(
    "INSERT INTO supplier_exceptions(id,supplier_booking_id,reason,created_at,resolved_at) VALUES($1,$2,'OVERBOOKING',$3,$4)",
    [o.id, o.supplierBooking, o.createdAt, o.resolved ? hoursAgo(1) : null]);
  const sb1 = randomUUID(), sb2 = randomUUID(), sb3 = randomUUID(), sb4 = randomUUID();
  await addSupplierBooking(sb1, ids.droppedBooking);
  await addSupplierBooking(sb2, ids.steadyBooking);
  await addSupplierBooking(sb3, ids.steadyPastBooking);
  await addSupplierBooking(sb4, ids.otherBooking);
  await addException({ id: ids.nearSlaException, supplierBooking: sb1, createdAt: hoursAgo(20) });
  await addException({ id: ids.freshException, supplierBooking: sb2, createdAt: hoursAgo(2) });
  await addException({ id: ids.resolvedException, supplierBooking: sb3, createdAt: hoursAgo(30), resolved: true });
  await addException({ id: ids.otherException, supplierBooking: sb4, createdAt: hoursAgo(20) });
});

after(async () => {
  if (skip) return;
  if (carePrev) {
    await pool.query("UPDATE ai_agents SET enabled=$1, model=$2, daily_token_budget=$3 WHERE id='4care'",
      [carePrev.enabled, carePrev.model, carePrev.daily_token_budget]);
  } else {
    await pool.query("DELETE FROM ai_agents WHERE id='4care'");
  }
  await pool.query("DELETE FROM supplier_exceptions WHERE id = ANY($1)", [Object.values({
    nearSlaException: ids.nearSlaException, freshException: ids.freshException,
    resolvedException: ids.resolvedException, otherException: ids.otherException,
  })]);
  await pool.query("DELETE FROM supplier_bookings WHERE client_reference LIKE $1", [`B4B-CARE-${tag}%`]);
  await pool.query("DELETE FROM crm_reminders WHERE id = ANY($1)", [[ids.overdueReminder, ids.sentReminder, ids.otherReminder]]);
  await pool.query("DELETE FROM crm_reminder_rules WHERE created_by=$1", [dmcUser]);
  await pool.query("DELETE FROM crm_settings WHERE agency_id = ANY($1)", [[dmc, otherDmc]]);
  await pool.query("DELETE FROM crm_opportunities WHERE name LIKE $1", [`%${tag}`]);
  await pool.query("DELETE FROM query_log WHERE agency_id = ANY($1)", [[sub1, sub2, otherSub]]);
  await pool.query("DELETE FROM bookings WHERE booking_no LIKE $1", [`CAR-${tag}-%`]);
  await pool.query("DELETE FROM rate_plans WHERE id = ANY($1)", [[rate1, rate2]]);
  await pool.query("DELETE FROM rooms WHERE name LIKE $1", [`Care Room % ${tag}`]);
  await pool.query("DELETE FROM hotels WHERE name LIKE $1", [`Care Hotel % ${tag}`]);
  await pool.query("DELETE FROM users WHERE id=$1", [dmcUser]);
  await pool.query("DELETE FROM agencies WHERE id = ANY($1)", [[dmc, sub1, sub2, otherDmc, otherSub]]);
  await pool.query("DELETE FROM package_modules WHERE package_id = ANY($1)", [[pkg, otherPkg]]);
  await pool.query("DELETE FROM packages WHERE id = ANY($1)", [[pkg, otherPkg]]);
  await pool.end();
});

async function load() {
  const toolsMod = await import("../../server/ai/tools/care");
  const agentMod = await import("../../server/ai/agents/4care");
  return { ...toolsMod, ...agentMod };
}

const ctx = (tenantId: string | null) => ({ tenantId, runId: randomUUID(), agentId: "4care" });
const call = async (tools: any[], name: string, input: unknown, tenantId: string | null) => {
  const tool = tools.find(t => t.name === name);
  assert.ok(tool, `${name} tool is missing`);
  return JSON.parse(await tool.run(input, ctx(tenantId)));
};
const idsOf = (rows: any[]) => rows.map(r => r.id ?? r.account_id ?? r.opportunity_id ?? r.reminder_id ?? r.exception_id);

test("C1: the daily brief names churn, stalled, overdue and SLA items for a DMC", { skip }, async () => {
  const { careTools } = await load();
  const brief = await call(careTools(pool), "crmBrief", { now: new Date().toISOString() }, dmc);

  assert.equal(brief.tenant_id, dmc);
  assert.equal(typeof brief.as_of, "string");
  assert.deepEqual(idsOf(brief.churn_risk), [sub1], "only the falling account is a churn risk");
  assert.deepEqual(idsOf(brief.stalled_deals), [ids.stalledOpportunity]);
  assert.deepEqual(idsOf(brief.overdue_reminders), [ids.overdueReminder]);
  assert.deepEqual(idsOf(brief.near_sla_items), [ids.nearSlaException]);
  assert.equal(brief.counts.churn_risk, 1);
  assert.equal(brief.counts.stalled_deals, 1);
  assert.equal(brief.counts.overdue_reminders, 1);
  assert.equal(brief.counts.near_sla_items, 1);
});

test("C2: churn risk comes from a sales or search drop inside the window; steady accounts stay out", { skip }, async () => {
  const { careTools } = await load();
  const tools = careTools(pool);
  const rows = await call(tools, "churnRiskAccounts", { now: new Date().toISOString() }, dmc);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].account_id, sub1);
  assert.ok(rows[0].reasons.includes("sales_drop"), "a 75 % revenue fall must be named");
  assert.ok(rows[0].reasons.includes("search_drop"), "a 90 % search fall must be named");
  assert.equal(rows[0].window_days, 30);
  assert.ok(Number(rows[0].revenue_current) < Number(rows[0].revenue_previous));

  const steady = (await call(tools, "churnRiskAccounts", { now: new Date().toISOString() }, dmc))
    .find((r: any) => r.account_id === sub2);
  assert.equal(steady, undefined, "a steady account is not a churn risk");

  const other = await call(tools, "churnRiskAccounts", { now: new Date().toISOString() }, otherDmc);
  assert.ok(!other.some((r: any) => r.account_id === sub1), "another DMC's account must not appear");
  assert.ok(other.some((r: any) => r.account_id === otherSub), "the other DMC sees its own account");
});

test("C3: stalled deals respect the operator's stall_days and skip lost and active customers", { skip }, async () => {
  const { careTools } = await load();
  const rows = await call(careTools(pool), "stalledOpportunities", { now: new Date().toISOString() }, dmc);
  const listed = idsOf(rows);
  assert.ok(listed.includes(ids.stalledOpportunity), "an offer older than stall_days is stalled");
  assert.ok(!listed.includes(ids.freshOpportunity), "a fresh offer is not stalled");
  assert.ok(!listed.includes(ids.lostOpportunity), "a lost deal is closed, not stalled");
  assert.ok(!listed.includes(ids.activeOpportunity), "an active customer is not stalled");
  assert.ok(!listed.includes(ids.otherOpportunity), "another DMC's deal must not appear");
  const stalled = rows.find((r: any) => r.opportunity_id === ids.stalledOpportunity);
  assert.ok(stalled.days_in_stage >= 14);
  assert.equal(stalled.stall_days, 14);
});

test("C4: overdue reminders are scheduled, past their send date and scoped to the tenant", { skip }, async () => {
  const { careTools } = await load();
  const rows = await call(careTools(pool), "overdueReminders", { now: new Date().toISOString() }, dmc);
  assert.deepEqual(idsOf(rows), [ids.overdueReminder]);
  assert.equal(rows[0].trigger, "payment_due");
  assert.ok(rows[0].days_overdue >= 1);
  assert.ok(!idsOf(rows).includes(ids.sentReminder), "a sent reminder is not overdue");
  assert.ok(!idsOf(rows).includes(ids.otherReminder), "another DMC's reminder must not appear");
});

test("C5: support items near SLA skip resolved cases and put the nearest check-in first", { skip }, async () => {
  const { careTools } = await load();
  const rows = await call(careTools(pool), "supportItemsNearSla", { now: new Date().toISOString() }, dmc);
  const listed = idsOf(rows);
  assert.ok(listed.includes(ids.nearSlaException), "an open exception past 75 % of SLA is near breach");
  assert.ok(!listed.includes(ids.freshException), "a two-hour-old exception is not near breach");
  assert.ok(!listed.includes(ids.resolvedException), "a resolved case is closed");
  assert.ok(!listed.includes(ids.otherException), "another DMC's case must not appear");
  assert.ok(rows.length >= 1);
  const dates = rows.map((r: any) => String(r.check_in));
  assert.deepEqual(dates, [...dates].sort(), "the nearest check-in comes first"); 
});

test("C6: every brief tool is read-only and leaves the book unchanged", { skip }, async () => {
  const { careTools } = await load();
  const tools = careTools(pool);
  for (const name of ["crmBrief", "churnRiskAccounts", "stalledOpportunities", "overdueReminders", "supportItemsNearSla", "accountBrief"]) {
    const tool = tools.find(t => t.name === name);
    assert.ok(tool, `${name} tool is missing`);
    assert.equal(tool.risk, "low", `${name} must be read-only`);
  }
  const tables = ["bookings", "crm_opportunities", "crm_reminders", "supplier_exceptions", "approval_queue", "ai_audit"];
  const count = async () => Promise.all(tables.map(async t =>
    Number((await pool.query(`SELECT count(*)::int AS n FROM ${t}`)).rows[0].n)));
  const before = await count();
  await call(tools, "crmBrief", { now: new Date().toISOString() }, dmc);
  await call(tools, "accountBrief", { account_id: sub1, now: new Date().toISOString() }, dmc);
  const after = await count();
  assert.deepEqual(after, before, "the read tools must write nothing");
});

test("C7: a CRM change is proposed into approvals, never executed by the agent", { skip }, async () => {
  const { careTools, makeCareAgent } = await load();
  const { runAgent } = await import("../../server/ai/runtime");
  const queued: any[] = [];
  let step = 0;
  const model = {
    complete: async () => step++ === 0
      ? { content: [{ type: "tool_use", id: "cr-1", name: "proposeCrmAction",
          input: { opportunity_id: ids.stalledOpportunity, action: "escalate", note: "No answer for 30 days" } }],
          stopReason: "tool_use", inputTokens: 1, outputTokens: 1 }
      : { content: [{ type: "text", text: "Proposal awaits approval" }], stopReason: "end_turn", inputTokens: 1, outputTokens: 1 },
  };
  const store = {
    tokensUsedToday: async () => 0, startRun: async () => randomUUID(),
    addUsage: async () => {}, finishRun: async () => {}, audit: async () => {},
    enqueueApproval: async (a: any) => { queued.push(a); return "approval-1"; },
  };
  const tools = careTools(pool);
  const proposal = tools.find(t => t.name === "proposeCrmAction");
  assert.ok(proposal, "proposeCrmAction tool is missing");
  assert.equal(proposal.risk, "medium", "a CRM change must not be low risk");
  await assert.rejects(
    proposal.run({ opportunity_id: ids.stalledOpportunity, action: "escalate" }, ctx(dmc)),
    /APPROVAL_REQUIRED/, "the proposal tool must never execute a change");
  await assert.rejects(
    proposal.run({ opportunity_id: ids.otherOpportunity, action: "escalate" }, ctx(dmc)),
    /NOT_FOUND|APPROVAL_REQUIRED/, "a cross-tenant proposal must not be built");

  const agent = makeCareAgent({ enabled: true, model: "test-model", dailyTokenBudget: 200000 }, tools);
  const result = await runAgent({ store, model }, agent, { tenantId: dmc, trigger: "question", prompt: "Escalate the stalled deal" });
  assert.equal(result.status, "done");
  assert.equal(queued.length, 1, "exactly one proposal must wait for a human");
  assert.equal(queued[0].action, "proposeCrmAction");
  assert.equal(queued[0].risk, "medium");
  assert.equal(queued[0].tenantId, dmc);
  assert.equal(queued[0].payload.opportunity_id, ids.stalledOpportunity);
});

test("C8: cross-tenant account reads answer NOT_FOUND, the operator sees all", { skip }, async () => {
  const { careTools } = await load();
  const tools = careTools(pool);
  const foreign = await call(tools, "accountBrief", { account_id: otherSub, now: new Date().toISOString() }, dmc);
  assert.deepEqual(foreign, { error: "NOT_FOUND" }, "another DMC's account is a 404");
  const unknown = await call(tools, "accountBrief", { account_id: randomUUID(), now: new Date().toISOString() }, dmc);
  assert.deepEqual(unknown, { error: "NOT_FOUND" });

  const own = await call(tools, "accountBrief", { account_id: sub1, now: new Date().toISOString() }, dmc);
  assert.equal(own.account_id, sub1);
  assert.equal(own.tenant_id, dmc);
  assert.ok(own.churn_risk, "the brief names the account's own risk");

  const operator = await call(tools, "accountBrief", { account_id: otherSub, now: new Date().toISOString() }, null);
  assert.equal(operator.account_id, otherSub, "the operator may read any DMC's account");
});

test("C9: the package gate hides and locks the agent; a locked agent never calls the model", { skip }, async () => {
  const { careCardState, runCareAgent } = await load();
  assert.equal(await careCardState(pool, null), "on", "operator sees the agent as on");
  assert.equal(await careCardState(pool, dmc), "on", "a DMC with the agent package sees on");
  assert.equal(await careCardState(pool, sub1), "locked", "a sub-agency does not own the agent");
  assert.equal(await careCardState(pool, randomUUID()), "locked", "an unknown tenant is locked");

  await pool.query("UPDATE package_modules SET enabled=false WHERE package_id=$1 AND module='agent'", [pkg]);
  try {
    assert.equal(await careCardState(pool, dmc), "locked", "package agent module off means locked");
    let modelCalls = 0;
    const result = await runCareAgent(pool, dmc, { trigger: "question", prompt: "CRM brief" }, {
      model: { complete: async () => { modelCalls++; throw new Error("LOCKED_AGENT_RAN"); } },
    });
    assert.equal(result.status, "disabled");
    assert.equal(modelCalls, 0, "a locked agent must not spend tokens");
  } finally {
    await pool.query("UPDATE package_modules SET enabled=true WHERE package_id=$1 AND module='agent'", [pkg]);
  }
});

// Step 2 mutation guards. Each test changes one fixture and restores it, so a mutated threshold,
// boundary or lookup fails here even when the happy-path contract tests above still pass.

test("C10: churn threshold is a 25 % drop, with the boundary included", { skip }, async () => {
  const { careTools } = await load();
  const tools = careTools(pool);
  const now = new Date().toISOString();
  try {
    // 24 % sales drop (1 000 -> 760) stays below the threshold.
    await pool.query("UPDATE bookings SET total=760 WHERE id=$1", [ids.steadyBooking]);
    let rows = await call(tools, "churnRiskAccounts", { now }, dmc);
    assert.ok(!rows.some((r: any) => r.account_id === sub2), "a 24 % drop is not churn risk");
    // Exactly 25 % (1 000 -> 750) is a churn risk: the comparison is >=.
    await pool.query("UPDATE bookings SET total=750 WHERE id=$1", [ids.steadyBooking]);
    rows = await call(tools, "churnRiskAccounts", { now }, dmc);
    const row = rows.find((r: any) => r.account_id === sub2);
    assert.ok(row, "a 25 % drop is churn risk");
    assert.ok(row.reasons.includes("sales_drop"));
  } finally {
    await pool.query("UPDATE bookings SET total=1000 WHERE id=$1", [ids.steadyBooking]);
  }
});

test("C11: stall_days comes from crm_settings, not a fixed number", { skip }, async () => {
  const { careTools } = await load();
  const tools = careTools(pool);
  const now = new Date().toISOString();
  try {
    await pool.query("UPDATE crm_settings SET stall_days=45 WHERE agency_id=$1", [dmc]);
    let rows = await call(tools, "stalledOpportunities", { now }, dmc);
    assert.ok(!idsOf(rows).includes(ids.stalledOpportunity), "a 30-day deal is not stalled at 45 days");
    await pool.query("UPDATE crm_settings SET stall_days=30 WHERE agency_id=$1", [dmc]);
    rows = await call(tools, "stalledOpportunities", { now }, dmc);
    assert.ok(idsOf(rows).includes(ids.stalledOpportunity), "a deal at the stall boundary is stalled (>=)");
  } finally {
    await pool.query("UPDATE crm_settings SET stall_days=14 WHERE agency_id=$1", [dmc]);
  }
});

test("C12: a reminder due today is overdue at day 0", { skip }, async () => {
  const { careTools } = await load();
  const tools = careTools(pool);
  const now = new Date().toISOString();
  try {
    await pool.query("UPDATE crm_reminders SET send_on=current_date WHERE id=$1", [ids.overdueReminder]);
    const rows = await call(tools, "overdueReminders", { now }, dmc);
    const row = rows.find((r: any) => r.reminder_id === ids.overdueReminder);
    assert.ok(row, "send_on <= today is due");
    assert.equal(row.days_overdue, 0);
  } finally {
    await pool.query("UPDATE crm_reminders SET send_on=$2::date WHERE id=$1",
      [ids.overdueReminder, dateOnly(daysAgo(2))]);
  }
});

test("C13: near SLA means 75 % of 24 hours, not half of it", { skip }, async () => {
  const { careTools } = await load();
  const tools = careTools(pool);
  const now = new Date().toISOString();
  try {
    await pool.query("UPDATE supplier_exceptions SET created_at=$2 WHERE id=$1", [ids.freshException, hoursAgo(15)]);
    const rows = await call(tools, "supportItemsNearSla", { now }, dmc);
    assert.ok(!idsOf(rows).includes(ids.freshException), "15 hours is below 75 % of the 24-hour SLA");
    for (const r of rows) assert.ok(Number(r.hours_open) >= 18, "every listed case passed 75 % of SLA");
  } finally {
    await pool.query("UPDATE supplier_exceptions SET created_at=$2 WHERE id=$1", [ids.freshException, hoursAgo(2)]);
  }
});
