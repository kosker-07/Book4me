import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { pgRunStore } from "../../server/ai/store";
import { decideApproval, registerApprovalHandler } from "../../server/ai/approvals";
import { toolsForAgent } from "../../server/ai/agents/tools-map";
import {
  ATLAS_AGENT_ID,
  applyAtlasPolicy,
  emergencyStopAtlas,
  registerAtlasUndo,
  setAtlasPolicy,
  undoAtlasAction,
} from "../../server/ai/atlas-policy";
import { atlasTools } from "../../server/ai/tools/atlas";
import { registerPlatformApprovalHandlers } from "../../server/ai/tools/handlers";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";

let db: Pool;
let dmc1: string, dmc2: string;
let hotel1: string, hotel2: string;
let room1: string, room2: string;
let ratePlan1: string, ratePlan2: string;
let user1: string;

before(async () => {
  if (skip) return;
  db = new Pool({ connectionString: url });
});
after(async () => { if (!skip) await db.end(); });

const day = (offset: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

beforeEach(async () => {
  if (skip) return;
  await db.query(`TRUNCATE agencies,users,ai_runs,ai_audit,approval_queue,approval_votes,
    atlas_policy,atlas_policy_events,atlas_undo,owner_notifications,hotels,bookings,
    query_log,ledger_entries,crm_opportunities,operator_support_sessions,proformas,
    hotel_contracts,contract_rate_plans,rate_plans,rooms,inventory_daily,hotel_stop_sales CASCADE`);
  await db.query(`INSERT INTO ai_agents(id,name,function_name,model,enabled,daily_token_budget)
    VALUES($1,'Owner Assistant','owner','test-model',true,200000)
    ON CONFLICT (id) DO UPDATE SET enabled=true,daily_token_budget=200000`, [ATLAS_AGENT_ID]);
  await db.query(`INSERT INTO atlas_policy(tenant_id,action_class,enabled,contract_only)
    VALUES(NULL,'K1',true,false),(NULL,'K2',true,false),(NULL,'K3',false,true)`);

  dmc1 = randomUUID(); dmc2 = randomUUID(); user1 = randomUUID();
  hotel1 = randomUUID(); hotel2 = randomUUID();
  room1 = randomUUID(); room2 = randomUUID();
  ratePlan1 = randomUUID(); ratePlan2 = randomUUID();
  await db.query(`INSERT INTO agencies(id,name,type) VALUES($1,'Sun DMC','master'),($2,'Moon DMC','master')`, [dmc1, dmc2]);
  await db.query(`INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','system_admin',NULL)`,
    [user1, "atlas-owner@test.local"]);
  await db.query(`INSERT INTO hotels(id,owner_agency_id,name,location) VALUES($1,$3,'Sun Hotel','Antalya'),($2,$4,'Moon Hotel','Bodrum')`,
    [hotel1, hotel2, dmc1, dmc2]);
  await db.query(`INSERT INTO rooms(id,hotel_id,name) VALUES($1,$3,'Sun Room'),($2,$4,'Moon Room')`,
    [room1, room2, hotel1, hotel2]);
  await db.query(`INSERT INTO rate_plans(id,room_id,board_name,currency) VALUES($1,$3,'BB','EUR'),($2,$4,'BB','EUR')`,
    [ratePlan1, ratePlan2, room1, room2]);
  await db.query(`INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES
    ($1,$3,100,5),($2,$4,200,7)`, [ratePlan1, ratePlan2, day(10), day(10)]);
  await db.query(`INSERT INTO bookings(booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,guest_first_name,guest_last_name)
    VALUES('SUN-1',$1,$2,$3,$5,$6,1,100,'EUR','pending','Ada','Sun'),
           ('MOON-1',$4,$7,$8,$5,$6,1,200,'EUR','pending','Ada','Moon')`,
    [dmc1, hotel1, ratePlan1, dmc2, day(10), day(12), hotel2, ratePlan2]);
  await db.query(`INSERT INTO hotel_contracts(hotel_id,code,name,currency,valid_from,valid_to,status)
    VALUES($1,'SUN-CT','Sun contract','EUR',$2,$3,'active')`, [hotel1, day(-10), day(30)]);
  await db.query(`WITH e AS (INSERT INTO ledger_entries(book_owner_id,kind,currency,description)
      VALUES($1,'booking','EUR','Sun ledger entry') RETURNING id)
    INSERT INTO ledger_lines(entry_id,party_kind,party_agency_id,debit,credit)
    SELECT e.id,'dmc',$1,100,0 FROM e
    UNION ALL SELECT e.id,'platform_revenue',NULL,0,100 FROM e`, [dmc1]);
  await db.query(`INSERT INTO crm_opportunities(agency_id,account_agency_id,name) VALUES($1,$2,'Sun account')`, [dmc1, dmc2]);
  await db.query(`INSERT INTO operator_support_sessions(token_digest,operator_id,tenant_id,token_version,expires_at)
    VALUES('digest-sun',$1,$2,0,now()+interval '1 day')`, [user1, dmc1]);
  await db.query("INSERT INTO query_log(id,actor_kind,agency_id,result_count) VALUES($1,'operator',$2,1)", [randomUUID(), dmc1]);
  await db.query(`INSERT INTO ai_audit(agent_id,tenant_id,action,detail) VALUES($1,NULL,'seed.audit','{}'::jsonb)`, [ATLAS_AGENT_ID]);
});

const newRun = async (): Promise<string> =>
  (await db.query("INSERT INTO ai_runs(agent_id,tenant_id,trigger) VALUES($1,NULL,'test') RETURNING id", [ATLAS_AGENT_ID])).rows[0].id;

const enqueue = async (action: string, payload: Record<string, unknown> = {}, extra: Record<string, unknown> = {}): Promise<string> =>
  pgRunStore(db).enqueueApproval({
    runId: await newRun(), agentId: ATLAS_AGENT_ID, tenantId: null,
    action, payload, summary: action, risk: "medium", ...extra,
  });

const stateOf = async (id: string) =>
  (await db.query("SELECT state, decided_actor, decided_by_policy_id, action_class FROM approval_queue WHERE id=$1", [id])).rows[0];

const findRecord = (tenantId: string | null) => {
  const tool = atlasTools(db).find(t => t.name === "findRecord");
  assert.ok(tool, "findRecord tool must exist");
  return (input: Record<string, unknown>) => tool!.run(input, { tenantId, agentId: ATLAS_AGENT_ID, runId: randomUUID() });
};

test("S2-A3a-T01: find and bring every data kind, never a foreign tenant, empty -> not found", { skip }, async () => {
  const operator = findRecord(null);
  const dmcScope = findRecord(dmc1);
  const parse = (raw: string) => JSON.parse(raw);

  for (const [kind, query] of [
    ["booking", "SUN-1"], ["hotel", "Sun"], ["contract", "SUN-CT"], ["price", "Sun"],
    ["allotment", "Sun"], ["agency", "Sun"], ["ledger", "Sun"], ["credit", "Sun"],
    ["crm", "Sun"], ["case", ""], ["audit", "seed"], ["query_log", "Sun"],
  ] as const) {
    const out = parse(await operator({ kind, query }));
    assert.equal(out.found, true, `${kind} must be found`);
    assert.ok(out.items.length > 0, `${kind} must return rows`);
  }

  const foreign = parse(await dmcScope({ kind: "booking", query: "MOON-1" }));
  assert.equal(foreign.found, false, "a DMC scope must never see another tenant's booking");
  const own = parse(await dmcScope({ kind: "booking", query: "SUN-1" }));
  assert.equal(own.found, true);
  const dmcHotels = parse(await dmcScope({ kind: "hotel" }));
  assert.ok(dmcHotels.items.every((h: any) => h.id === hotel1));

  const missing = parse(await operator({ kind: "report", query: "NO-SUCH-REPORT" }));
  assert.equal(missing.found, false);
  assert.equal(missing.message, "not found");
  const unknown = parse(await operator({ kind: "booking", query: "ZZZ-NOTHING" }));
  assert.equal(unknown.found, false);
  assert.equal(unknown.message, "not found");
});

test("S2-A3a-T21: findRecord kind case never matches or returns token material", { skip }, async () => {
  const operator = findRecord(null);
  const parse = (raw: string) => JSON.parse(raw);

  for (const query of ["digest-sun", "digest", "sun"]) {
    const leaked = parse(await operator({ kind: "case", query }));
    assert.equal(leaked.found, false, `case must never match token material for query "${query}"`);
  }

  const all = parse(await operator({ kind: "case" }));
  assert.equal(all.found, true, "case still returns rows for its own tenant without a query");
  assert.ok(!JSON.stringify(all).includes("digest-sun"), "the payload must never carry token material");
  for (const item of all.items) assert.ok(!("token_digest" in item), "token_digest must never be returned");

  const session = (await db.query("SELECT id FROM operator_support_sessions LIMIT 1")).rows[0].id;
  const byId = parse(await operator({ kind: "case", id: session }));
  assert.equal(byId.found, true, "an exact id still fetches the case row");
  assert.ok(!JSON.stringify(byId).includes("digest-sun"));
});

test("S2-A3a-T02: K1 auto-applies; the K2 policy path applies the live setAllotment handler", { skip }, async () => {
  const applied: string[] = [];
  registerApprovalHandler("setStopSale", async (_db, a) => { applied.push(String(a.payload.hotelId)); return "stop sale set"; });
  registerApprovalHandler("setAllotment", async (_db, a) => { applied.push(String(a.payload.ratePlanId)); return "allotment set"; });

  const stop = await enqueue("setStopSale", { hotelId: hotel1 });
  const stopRow = await stateOf(stop);
  assert.equal(stopRow.state, "approved");
  assert.equal(stopRow.decided_actor, "atlas");
  assert.ok(stopRow.decided_by_policy_id, "the deciding policy must be recorded");
  assert.equal(stopRow.action_class, "K1");
  assert.deepEqual(applied, [hotel1]);

  const allot = await enqueue("setAllotment", { ratePlanId: ratePlan1, allotment: 4 });
  assert.equal((await stateOf(allot)).state, "approved");
  assert.equal((await stateOf(allot)).action_class, "K2");
  assert.deepEqual(applied, [hotel1, ratePlan1]);

  const votes = await db.query("SELECT count(*)::int AS n FROM approval_votes");
  assert.equal(votes.rows[0].n, 0, "a policy decision must not fabricate a human vote");
  const audit = await db.query("SELECT count(*)::int AS n FROM ai_audit WHERE action='atlas.auto_approved'");
  assert.equal(audit.rows[0].n, 2);
  const notify = await db.query("SELECT count(*)::int AS n FROM owner_notifications WHERE event_key LIKE 'atlas:auto:%'");
  assert.equal(notify.rows[0].n, 2);
  const undo = await db.query("SELECT count(*)::int AS n FROM atlas_undo WHERE state='available'");
  assert.equal(undo.rows[0].n, 2);
});

test("S2-A3a-T03: K3 applies inside the owner limit and waits outside or without a limit", { skip }, async () => {
  registerApprovalHandler("proposeMarginChange", async () => "margin changed");
  await setAtlasPolicy(db, "K3", { enabled: true, max_pct_change: 10, max_actions_per_day: 2, contract_only: true }, user1);

  const inside = await enqueue("proposeMarginChange", { ratePlanId: ratePlan1, percent: 5 });
  assert.equal((await stateOf(inside)).state, "approved");
  assert.equal((await stateOf(inside)).action_class, "K3");

  const outside = await enqueue("proposeMarginChange", { ratePlanId: ratePlan1, percent: 15 });
  assert.equal((await stateOf(outside)).state, "pending");
  const noPct = await enqueue("proposeMarginChange", { ratePlanId: ratePlan1 });
  assert.equal((await stateOf(noPct)).state, "pending");

  await db.query("UPDATE hotel_contracts SET valid_to=$1 WHERE hotel_id=$2", [day(-1), hotel1]);
  const expiredContract = await enqueue("proposeMarginChange", { ratePlanId: ratePlan1, percent: 4 });
  assert.equal((await stateOf(expiredContract)).state, "pending");
  await db.query("UPDATE hotel_contracts SET valid_to=$1 WHERE hotel_id=$2", [day(30), hotel1]);

  const second = await enqueue("proposeMarginChange", { ratePlanId: ratePlan1, percent: 6 });
  assert.equal((await stateOf(second)).state, "approved");
  const capped = await enqueue("proposeMarginChange", { ratePlanId: ratePlan1, percent: 7 });
  assert.equal((await stateOf(capped)).state, "pending", "the daily action cap must stop automatic action");

  await setAtlasPolicy(db, "K3", { max_pct_change: null }, user1);
  const undefinedLimit = await enqueue("proposeMarginChange", { ratePlanId: ratePlan1, percent: 1 });
  assert.equal((await stateOf(undefinedLimit)).state, "pending", "an undefined limit must fall back to approval");
});

test("S2-A3a-T03b: a K3 cut waits for the owner even inside the percentage cap", { skip }, async () => {
  registerApprovalHandler("proposeMarginChange", async () => "margin changed");
  await setAtlasPolicy(db, "K3", { enabled: true, max_pct_change: 5, max_actions_per_day: 5, contract_only: true }, user1);

  const cut = await enqueue("proposeMarginChange", { ratePlanId: ratePlan1, percent: -40 });
  assert.equal((await stateOf(cut)).state, "pending", "a -40 % cut must not pass a 5 % limit");
  const notified = await db.query("SELECT count(*)::int AS n FROM owner_notifications WHERE event_key=$1",
    ["approval:" + cut]);
  assert.equal(notified.rows[0].n, 1, "the owner must be notified of the waiting cut");

  // Magnitude inside the cap but still negative: the margin falls below zero, so it is a loss risk.
  const smallCut = await enqueue("proposeMarginChange", { ratePlanId: ratePlan1, percent: -3 });
  assert.equal((await stateOf(smallCut)).state, "pending", "a negative change is a loss risk, not an auto action");
});

// Waits until a claim is blocked on the policy row lock that another claim holds.
const waitForBlockedClaim = async (): Promise<void> => {
  for (let i = 0; i < 300; i++) {
    const n = (await db.query(
      `SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE state = 'active' AND wait_event_type = 'Lock' AND query LIKE 'UPDATE atlas_policy%'`)).rows[0].n;
    if (n > 0) return;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  throw new Error("the second claim never blocked on the policy row lock");
};

test("S2-A3a-T03c: two approvals at cap-1 apply exactly once", { skip }, async () => {
  registerApprovalHandler("proposeMarginChange", async () => "margin changed");
  await setAtlasPolicy(db, "K3", { enabled: true, max_pct_change: 50, max_actions_per_day: 2, contract_only: true }, user1);

  const first = await enqueue("proposeMarginChange", { ratePlanId: ratePlan1, percent: 1 });
  assert.equal((await stateOf(first)).state, "approved");

  // Hold claim A after it took the policy row lock (it has counted the cap), let B reach its own claim
  // and block, then release A. B must count after the wait and see A's committed row.
  const a = await queueOnly("proposeMarginChange", { ratePlanId: ratePlan1, percent: 2 });
  const b = await queueOnly("proposeMarginChange", { ratePlanId: ratePlan1, percent: 3 });
  let releaseA!: () => void, claimedA!: () => void;
  const aMayFinish = new Promise<void>(resolve => { releaseA = resolve; });
  const aClaimed = new Promise<void>(resolve => { claimedA = resolve; });
  const aRun = applyAtlasPolicy(db, a, { afterClaim: async () => { claimedA(); await aMayFinish; } });
  await aClaimed;
  const bRun = applyAtlasPolicy(db, b);
  await waitForBlockedClaim();
  releaseA();

  const [decisionA, decisionB] = await Promise.all([aRun, bRun]);
  assert.equal(decisionA.auto, true, "the first claim at cap-1 applies");
  assert.equal(decisionB.auto, false, "the second claim at cap must not apply");
  assert.equal(decisionB.reason, "DAILY_CAP");
  const states = [(await stateOf(a)).state, (await stateOf(b)).state].sort();
  assert.deepEqual(states, ["approved", "pending"], "the daily cap must hold under concurrency");
});

// The approval row is inserted without a policy pass so a test can control what commits after the plan.
const queueOnly = async (action: string, payload: Record<string, unknown> = {}): Promise<string> =>
  (await db.query(
    `INSERT INTO approval_queue(run_id,agent_id,tenant_id,action,payload,summary,risk)
     VALUES($1,$2,NULL,$3,$4,$3,'medium') RETURNING id`,
    [await newRun(), ATLAS_AGENT_ID, action, JSON.stringify(payload)])).rows[0].id;

test("S2-A3a-T03d: an emergency stop committed after the plan blocks the auto action", { skip }, async () => {
  registerApprovalHandler("setStopSale", async () => "stop sale set");
  const id = await queueOnly("setStopSale", { hotelId: hotel1 });
  const decision = await applyAtlasPolicy(db, id, { afterPlan: async () => { await emergencyStopAtlas(db, user1); } });
  assert.equal(decision.auto, false, "the stop must win over the plan");
  assert.equal(decision.reason, "EMERGENCY_STOP");
  assert.equal((await stateOf(id)).state, "pending");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM atlas_undo")).rows[0].n, 0);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM ai_audit WHERE action='atlas.auto_approved'")).rows[0].n, 0);
});

test("S2-A3a-T03e: a limit tightened after the plan blocks the auto action", { skip }, async () => {
  registerApprovalHandler("proposeMarginChange", async () => "margin changed");
  await setAtlasPolicy(db, "K3", { enabled: true, max_pct_change: 10, max_actions_per_day: 5, contract_only: true }, user1);
  const id = await queueOnly("proposeMarginChange", { ratePlanId: ratePlan1, percent: 8 });
  const decision = await applyAtlasPolicy(db, id, {
    afterPlan: async () => { await setAtlasPolicy(db, "K3", { max_pct_change: 5 }, user1); },
  });
  assert.equal(decision.auto, false, "the 8 % change must not pass the tightened 5 % limit");
  assert.equal(decision.reason, "OUT_OF_LIMITS");
  assert.equal((await stateOf(id)).state, "pending");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM atlas_undo")).rows[0].n, 0);
});

test("S2-A3a-T03f: a discount without a price proof fails closed to the owner", { skip }, async () => {
  registerApprovalHandler("proposeDiscount", async () => "discount set");
  await setAtlasPolicy(db, "K3", { enabled: true, max_pct_change: 20, max_actions_per_day: 5, contract_only: false }, user1);

  // No agency sale row and no stored price proof: the owner decides.
  const noProof = await enqueue("proposeDiscount", { ratePlanId: ratePlan2, percent: 5 });
  assert.equal((await stateOf(noProof)).state, "pending");

  // A malformed id makes the proof query fail; a failure is a loss risk, not an auto action.
  const badId = await enqueue("proposeDiscount", { ratePlanId: "not-a-uuid", percent: 5 });
  assert.equal((await stateOf(badId)).state, "pending");

  // With a real net price and markup inside the limit, the same class still auto-applies.
  await db.query(`INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value,active)
    VALUES($1,$2,$3,'percent',20,true)`, [dmc1, hotel1, ratePlan1]);
  const proven = await enqueue("proposeDiscount", { ratePlanId: ratePlan1, percent: 5 });
  assert.equal((await stateOf(proven)).state, "approved");
});

test("S2-A3a-T03g: a human approval that lands after the plan stays the human's action", { skip }, async () => {
  let applied = 0;
  registerApprovalHandler("flagBooking", async () => { applied++; return "flagged"; });
  const id = await queueOnly("flagBooking", { bookingId: hotel1 });
  const decision = await applyAtlasPolicy(db, id, {
    afterPlan: async () => {
      const human = await decideApproval(db, id, user1, "approve", { role: "system_admin" });
      assert.equal(human?.state, "approved");
    },
  });
  assert.equal(decision.auto, false, "ATLAS must not adopt the administrator's approval");
  assert.equal(decision.reason, "NOT_APPLIED");
  assert.equal(applied, 1, "the action ran once, through the human decision");
  const row = await stateOf(id);
  assert.equal(row.decided_by_policy_id, null, "no policy may be credited");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM atlas_undo WHERE approval_id=$1", [id])).rows[0].n, 0);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM ai_audit WHERE action='atlas.auto_approved'")).rows[0].n, 0);
});

test("S2-A3a-T04: credit, money, ledger and loss actions always wait for the owner", { skip }, async () => {
  let executed = 0;
  for (const action of ["requestRefund", "changeCreditLimit", "postLedgerEntry", "compensateGuest"]) {
    registerApprovalHandler(action, async () => { executed++; return "should not run"; });
  }
  const refund = await enqueue("requestRefund", { bookingId: randomUUID(), amount: 50, currency: "EUR" }, { risk: "high", ownerOnly: true });
  const credit = await enqueue("changeCreditLimit", { dmcId: dmc1, limit: 1000 });
  const ledger = await enqueue("postLedgerEntry", { amount: 10 });
  const loss = await enqueue("compensateGuest", { bookingId: randomUUID(), amount: 20 });
  for (const id of [refund, credit, ledger, loss]) {
    assert.equal((await stateOf(id)).state, "pending");
  }
  assert.equal(executed, 0);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM atlas_undo")).rows[0].n, 0);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM ai_audit WHERE action='atlas.auto_approved'")).rows[0].n, 0);
  await assert.rejects(
    db.query("INSERT INTO atlas_policy(tenant_id,action_class) VALUES(NULL,'K4')"),
    /check constraint|violates check/i,
  );
});

test("S2-A3a-T05: after the emergency stop nothing applies automatically", { skip }, async () => {
  registerApprovalHandler("setStopSale", async () => "stop sale set");
  assert.equal((await stateOf(await enqueue("setStopSale", { hotelId: hotel1 }))).state, "approved");
  await emergencyStopAtlas(db, user1);
  const enabled = await db.query("SELECT count(*)::int AS n FROM atlas_policy WHERE enabled");
  assert.equal(enabled.rows[0].n, 0);
  assert.equal((await stateOf(await enqueue("setStopSale", { hotelId: hotel1 }))).state, "pending");
  const events = await db.query("SELECT count(*)::int AS n FROM atlas_policy_events WHERE event='emergency_stop'");
  assert.equal(events.rows[0].n, 1);
});

test("S2-A3a-T06: undo restores the previous state and refuses when a new booking depends on it", { skip }, async () => {
  const stopState = new Map<string, number>();
  registerApprovalHandler("setStopSale", async (_db, a) => {
    stopState.set(String(a.payload.hotelId), 1);
    return "stop sale set";
  });
  registerAtlasUndo("setStopSale", {
    capture: async (_db, a) => ({ stop: stopState.get(String(a.payload.hotelId)) ?? 0 }),
    undo: async (_db, row) => { stopState.set(String(row.payload.hotelId), 0); },
  });

  const first = await enqueue("setStopSale", { hotelId: hotel1, ratePlanId: ratePlan1 });
  assert.equal(stopState.get(hotel1), 1);
  const undoRow = (await db.query("SELECT id FROM atlas_undo WHERE approval_id=$1", [first])).rows[0];
  assert.ok(undoRow, "an automatic action must leave an undo row");
  const done = await undoAtlasAction(db, undoRow.id, user1);
  assert.equal(done.state, "undone");
  assert.equal(stopState.get(hotel1), 0);
  assert.equal((await db.query("SELECT state FROM atlas_undo WHERE id=$1", [undoRow.id])).rows[0].state, "undone");

  const second = await enqueue("setStopSale", { hotelId: hotel1, ratePlanId: ratePlan1 });
  assert.equal(stopState.get(hotel1), 1);
  await db.query(`INSERT INTO bookings(booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,guest_first_name,guest_last_name,created_at)
    VALUES('SUN-2',$1,$2,$3,$4,$5,1,120,'EUR','approved','Ada','New',now()+interval '1 minute')`,
    [dmc1, hotel1, ratePlan1, day(20), day(22)]);
  const undo2 = (await db.query("SELECT id FROM atlas_undo WHERE approval_id=$1", [second])).rows[0];
  const refused = await undoAtlasAction(db, undo2.id, user1);
  assert.equal(refused.state, "refused");
  assert.ok(refused.bookingIds && refused.bookingIds.length === 1);
  assert.equal(stopState.get(hotel1), 1, "a refused undo must leave the action in place");
  assert.equal((await db.query("SELECT state FROM atlas_undo WHERE id=$1", [undo2.id])).rows[0].state, "refused");
});

test("S2-A3a-T06b: undoing one flag keeps a later flag on the same booking", { skip }, async () => {
  registerPlatformApprovalHandlers();
  const booking = (await db.query("SELECT id FROM bookings WHERE booking_no='SUN-1'")).rows[0].id;

  const first = await enqueue("flagBooking", { bookingId: booking, reason: "first flag" });
  const second = await enqueue("flagBooking", { bookingId: booking, reason: "second flag" });
  assert.equal((await stateOf(first)).state, "approved");
  assert.equal((await stateOf(second)).state, "approved");

  const undoFirst = (await db.query("SELECT id FROM atlas_undo WHERE approval_id=$1", [first])).rows[0];
  assert.ok(undoFirst, "the first flag must leave an undo row");
  assert.equal((await undoAtlasAction(db, undoFirst.id, user1)).state, "undone");
  const remaining = await db.query("SELECT reason FROM ai_booking_flags WHERE booking_id=$1 ORDER BY reason", [booking]);
  assert.deepEqual(remaining.rows.map((r: any) => r.reason), ["second flag"], "the later flag must stay");
});

test("S2-A3a-T02c: K2 setAllotment from owner-assistant auto-applies within policy", { skip }, async () => {
  registerPlatformApprovalHandlers();
  // A calendar day exists only when it has a price; the operator never invents one.
  await db.query(`INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES
    ($1,$2,100,5),($1,$3,100,5),($1,$4,100,5)
    ON CONFLICT (rate_plan_id,stay_date) DO UPDATE SET allotment=EXCLUDED.allotment`,
    [ratePlan1, day(10), day(11), day(12)]);
  const offered = (agent: Parameters<typeof toolsForAgent>[0]) => toolsForAgent(agent, db).map(t => t.name);
  assert.ok(offered("owner-assistant").includes("setAllotment"), "owner-assistant must be offered setAllotment");
  for (const agent of ["reservations","accounting","contracts","support","pricing","operations","integrations"] as const)
    assert.ok(!offered(agent).includes("setAllotment"), `${agent} must not be offered setAllotment`);

  const id = await enqueue("setAllotment", { ratePlanId: ratePlan1, dateFrom: day(10), dateTo: day(12), allotment: 4 });
  const row = await stateOf(id);
  assert.equal(row.state, "approved");
  assert.equal(row.action_class, "K2");
  assert.equal(row.decided_actor, "atlas");
  assert.equal(Number((await db.query(
    "SELECT allotment FROM inventory_daily WHERE rate_plan_id=$1 AND stay_date=$2", [ratePlan1, day(10)])).rows[0]?.allotment), 4);
  assert.equal(Number((await db.query(
    "SELECT allotment FROM inventory_daily WHERE rate_plan_id=$1 AND stay_date=$2", [ratePlan1, day(12)])).rows[0]?.allotment), 4);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM atlas_undo WHERE approval_id=$1 AND state='available'", [id])).rows[0].n, 1);

  // A bad allotment or a reversed range must be refused before anything is written.
  const tooBig = await enqueue("setAllotment", { ratePlanId: ratePlan1, dateFrom: day(10), dateTo: day(11), allotment: 10001 });
  assert.equal((await stateOf(tooBig)).state, "pending");
  const reversed = await enqueue("setAllotment", { ratePlanId: ratePlan1, dateFrom: day(12), dateTo: day(10), allotment: 3 });
  assert.equal((await stateOf(reversed)).state, "pending");
  assert.equal(Number((await db.query(
    "SELECT allotment FROM inventory_daily WHERE rate_plan_id=$1 AND stay_date=$2", [ratePlan1, day(10)])).rows[0]?.allotment), 4,
    "a refused action must not write");
});

test("S2-A3a-T02d: another tenant's rate plan is refused", { skip }, async () => {
  registerPlatformApprovalHandlers();
  await db.query(`INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,5),($1,$3,100,5)
    ON CONFLICT (rate_plan_id,stay_date) DO UPDATE SET allotment=EXCLUDED.allotment`, [ratePlan1, day(10), day(11)]);
  const allotmentOf = async (ratePlanId: string) => (await db.query(
    "SELECT allotment FROM inventory_daily WHERE rate_plan_id=$1 AND stay_date=$2", [ratePlanId, day(10)])).rows[0]?.allotment;

  // A tenant-scoped approval is never the platform operator's own work, so the policy leaves it pending.
  const foreign = await enqueue("setAllotment", { ratePlanId: ratePlan2, dateFrom: day(10), dateTo: day(11), allotment: 3 },
    { tenantId: dmc1 });
  assert.equal((await stateOf(foreign)).state, "pending");
  // Even a human approval must not let DMC 1 change DMC 2's rate plan.
  await assert.rejects(decideApproval(db, foreign, user1, "approve"), /NOT_FOUND|FORBIDDEN|TENANT/);
  assert.equal((await stateOf(foreign)).state, "pending", "a refused handler leaves the item for a human");
  assert.equal(Number(await allotmentOf(ratePlan2)), 7, "the foreign rate plan must not change");

  // The same tenant acting on its own rate plan still works, so the check is scope, not a blanket refusal.
  const own = await enqueue("setAllotment", { ratePlanId: ratePlan1, dateFrom: day(10), dateTo: day(11), allotment: 3 },
    { tenantId: dmc1 });
  assert.equal((await decideApproval(db, own, user1, "approve"))?.state, "approved");
  assert.equal(Number(await allotmentOf(ratePlan1)), 3);
});

test("S2-A3a-T06c: undo restores only the touched allotment rows", { skip }, async () => {
  registerPlatformApprovalHandlers();
  await db.query(`INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES
    ($1,$2,100,5),($1,$3,100,5),($1,$4,100,5)
    ON CONFLICT (rate_plan_id,stay_date) DO UPDATE SET allotment=EXCLUDED.allotment`,
    [ratePlan1, day(11), day(12), day(13)]);

  const id = await enqueue("setAllotment", { ratePlanId: ratePlan1, dateFrom: day(11), dateTo: day(12), allotment: 2 });
  assert.equal((await stateOf(id)).state, "approved");
  // A later change outside the action's range must survive the undo.
  await db.query("UPDATE inventory_daily SET allotment=9 WHERE rate_plan_id=$1 AND stay_date=$2", [ratePlan1, day(13)]);

  const undo = (await db.query("SELECT id FROM atlas_undo WHERE approval_id=$1", [id])).rows[0];
  assert.ok(undo, "the allotment action must leave an undo row");
  assert.equal((await undoAtlasAction(db, undo.id, user1)).state, "undone");

  const rows = (await db.query(
    "SELECT stay_date::text AS date, allotment FROM inventory_daily WHERE rate_plan_id=$1 ORDER BY stay_date", [ratePlan1])).rows
    .map((r: any) => [r.date, Number(r.allotment)]);
  assert.deepEqual(rows, [[day(10), 5], [day(11), 5], [day(12), 5], [day(13), 9]],
    "only the touched rows go back; the later out-of-range change stays");
});

test("S2-A3a-T07: AI disabled or the daily quota spent blocks automatic action", { skip }, async () => {
  registerApprovalHandler("setStopSale", async () => "stop sale set");
  await db.query("UPDATE ai_agents SET enabled=false WHERE id=$1", [ATLAS_AGENT_ID]);
  assert.equal((await stateOf(await enqueue("setStopSale", { hotelId: hotel1 }))).state, "pending");

  await db.query("UPDATE ai_agents SET enabled=true,daily_token_budget=0 WHERE id=$1", [ATLAS_AGENT_ID]);
  assert.equal((await stateOf(await enqueue("setStopSale", { hotelId: hotel1 }))).state, "pending");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM atlas_undo")).rows[0].n, 0);
});

test("S2-A3a-T02e: K1 setStopSale from owner-assistant auto-applies within policy", { skip }, async () => {
  registerPlatformApprovalHandlers();
  const offered = (agent: Parameters<typeof toolsForAgent>[0]) => toolsForAgent(agent, db).map(t => t.name);
  assert.ok(offered("owner-assistant").includes("setStopSale"), "owner-assistant must be offered setStopSale");
  for (const agent of ["reservations","accounting","contracts","support","pricing","operations","integrations"] as const)
    assert.ok(!offered(agent).includes("setStopSale"), `${agent} must not be offered setStopSale`);

  const id = await enqueue("setStopSale", { hotelId: hotel1, roomId: room1, dateFrom: day(10), dateTo: day(12), reason: "  maintenance  " });
  const row = await stateOf(id);
  assert.equal(row.state, "approved");
  assert.equal(row.action_class, "K1");
  assert.equal(row.decided_actor, "atlas");
  const stopped = (await db.query(
    "SELECT room_id, from_date::text AS f, to_date::text AS t, reason, created_by FROM hotel_stop_sales WHERE hotel_id=$1", [hotel1])).rows;
  assert.equal(stopped.length, 1);
  assert.equal(stopped[0].room_id, room1);
  assert.equal(stopped[0].f, day(10));
  assert.equal(stopped[0].t, day(12), "the range is inclusive on both dates");
  assert.equal(stopped[0].reason, "maintenance", "the reason is stored trimmed");
  assert.equal(stopped[0].created_by, null, "the operator acts without a user row");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM atlas_undo WHERE approval_id=$1 AND state='available'", [id])).rows[0].n, 1);

  // A hotel-wide stop sale has no room.
  const whole = await enqueue("setStopSale", { hotelId: hotel1, dateFrom: day(15), dateTo: day(15), reason: "renovation" });
  assert.equal((await stateOf(whole)).state, "approved");
  assert.equal((await db.query("SELECT room_id FROM hotel_stop_sales WHERE hotel_id=$1 AND from_date=$2", [hotel1, day(15)])).rows[0].room_id, null);

  // Bad input is refused before anything is written and stays for a human.
  for (const payload of [
    { hotelId: hotel1, dateFrom: day(10), dateTo: day(11) },
    { hotelId: hotel1, dateFrom: day(10), dateTo: day(11), reason: "   " },
    { hotelId: hotel1, dateFrom: day(12), dateTo: day(10), reason: "backwards" },
    { hotelId: hotel1, dateFrom: "not-a-date", dateTo: day(11), reason: "bad date" },
    { hotelId: hotel1, roomId: room2, dateFrom: day(10), dateTo: day(11), reason: "foreign room" },
  ]) {
    assert.equal((await stateOf(await enqueue("setStopSale", payload))).state, "pending", JSON.stringify(payload));
  }
  assert.equal((await db.query("SELECT count(*)::int AS n FROM hotel_stop_sales WHERE hotel_id=$1", [hotel1])).rows[0].n, 2,
    "a refused action must not write a stop sale");
});

test("S2-A3a-T02f: another tenant's hotel is refused", { skip }, async () => {
  registerPlatformApprovalHandlers();
  const foreign = await enqueue("setStopSale", { hotelId: hotel2, dateFrom: day(10), dateTo: day(11), reason: "own idea" },
    { tenantId: dmc1 });
  assert.equal((await stateOf(foreign)).state, "pending");
  await assert.rejects(decideApproval(db, foreign, user1, "approve"), /NOT_FOUND|FORBIDDEN|TENANT/);
  assert.equal((await stateOf(foreign)).state, "pending", "a refused handler leaves the item for a human");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM hotel_stop_sales WHERE hotel_id=$1", [hotel2])).rows[0].n, 0);

  const own = await enqueue("setStopSale", { hotelId: hotel1, dateFrom: day(10), dateTo: day(11), reason: "own hotel" },
    { tenantId: dmc1 });
  assert.equal((await decideApproval(db, own, user1, "approve"))?.state, "approved");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM hotel_stop_sales WHERE hotel_id=$1", [hotel1])).rows[0].n, 1);
});

test("S2-A3a-T06d: undo deletes only the stop sales this action created", { skip }, async () => {
  registerPlatformApprovalHandlers();
  const id = await enqueue("setStopSale", { hotelId: hotel1, roomId: room1, dateFrom: day(11), dateTo: day(12), reason: "k2 undo" });
  assert.equal((await stateOf(id)).state, "approved");
  // A stop sale added after the action, by someone else, must survive the undo.
  await db.query("INSERT INTO hotel_stop_sales(id,hotel_id,from_date,to_date,reason) VALUES($1,$2,$3,$4,'later')",
    [randomUUID(), hotel1, day(20), day(21)]);

  const undo = (await db.query("SELECT id FROM atlas_undo WHERE approval_id=$1", [id])).rows[0];
  assert.ok(undo, "the stop sale action must leave an undo row");
  assert.equal((await undoAtlasAction(db, undo.id, user1)).state, "undone");

  const remaining = (await db.query("SELECT reason FROM hotel_stop_sales WHERE hotel_id=$1", [hotel1])).rows.map((r: any) => r.reason);
  assert.deepEqual(remaining, ["later"], "the undo deletes exactly its own rows");
  assert.equal((await db.query("SELECT state FROM atlas_undo WHERE id=$1", [undo.id])).rows[0].state, "undone");

  const again = await undoAtlasAction(db, undo.id, user1);
  assert.equal(again.state, "undone", "a second undo is answered from the stored state");
  assert.deepEqual((await db.query("SELECT reason FROM hotel_stop_sales WHERE hotel_id=$1", [hotel1])).rows.map((r: any) => r.reason), ["later"],
    "a repeated undo must not delete anything else");
});
