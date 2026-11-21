import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import {
  YIELD_LIMITS, benchmarkHotelPrices, sellPrice, suggestYieldChanges, yieldAvailable,
} from "../../server/ai/agents/4yield";
import { yieldTools } from "../../server/ai/tools/yield";
import { makePlatformAgent } from "../../server/ai/agents/registry";
import { runAgent } from "../../server/ai/runtime";
import { pgRunStore } from "../../server/ai/store";
import type { Message, ModelClient } from "../../server/ai/model";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required for AI integration tests");
const skip = !url ? "DATABASE_URL not configured" : false;
let db: Pool;

const STAY = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
const ctxFor = (tenantId: string | null) => ({ tenantId, runId: randomUUID(), agentId: "4yield" });

interface Scenario {
  pkg: string; dmc: string; other: string; subCheap: string; subDear: string;
  hotel: string; room: string; plan: string;
  otherHotel: string; unloadedHotel: string;
}

async function agency(id: string, name: string, type: "master" | "sub", extra: { packageId?: string; parentId?: string; fee?: string } = {}) {
  await db.query(
    "INSERT INTO agencies(id,name,type,package_id,parent_agency_id,platform_fee_percent) VALUES($1,$2,$3,$4,$5,$6)",
    [id, name, type, extra.packageId ?? null, extra.parentId ?? null, extra.fee ?? "0"],
  );
}

async function hotelWithPlan(ownerId: string, label: string, net: string): Promise<{ hotel: string; room: string; plan: string }> {
  const hotel = randomUUID(), room = randomUUID(), plan = randomUUID();
  await db.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,$3,'Antalya','active')", [hotel, ownerId, label]);
  await db.query("INSERT INTO rooms(id,hotel_id,name) VALUES($1,$2,'Double')", [room, hotel]);
  await db.query("INSERT INTO rate_plans(id,room_id,board_name,currency) VALUES($1,$2,'BB','EUR')", [plan, room]);
  await db.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES($1,$2,$3,5)", [plan, STAY, net]);
  return { hotel, room, plan };
}

async function publish(agencyId: string, hotel: string, plan: string, markup: string) {
  await db.query(
    "INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value,active) VALUES($1,$2,$3,'percent',$4,true)",
    [agencyId, hotel, plan, markup],
  );
}

async function grant(agencyId: string, enabled = true) {
  if (enabled) {
    await db.query("INSERT INTO ai_agent_grants(agent_id,tenant_id,granted_by) VALUES('4yield',$1,'integration') ON CONFLICT DO NOTHING", [agencyId]);
  } else {
    await db.query("DELETE FROM ai_agent_grants WHERE agent_id='4yield' AND tenant_id=$1", [agencyId]);
  }
}

/**
 * One master DMC owns two hotels, one of them also sold by its two sub-agencies.
 * The DMC publishes its own price for the first hotel only (net 100, markup 15, no fee).
 * Cheap Sub: 0% markup + the DMC's 2% operator fee = 102. Dear Sub: 20% + 2% = 122.
 * The second hotel is owned by the DMC but not loaded by it, so the DMC must not benchmark it.
 */
async function scenario(): Promise<Scenario> {
  const pkg = randomUUID(), dmc = randomUUID(), other = randomUUID();
  const subCheap = randomUUID(), subDear = randomUUID();
  await db.query("INSERT INTO packages(id,name) VALUES($1,$2)", [pkg, `pkg-${pkg}`]);
  await db.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'hotel',true)", [pkg]);
  await agency(dmc, "DMC Owner", "master", { packageId: pkg, fee: "2" });
  await agency(other, "Other DMC", "master");
  await agency(subCheap, "Cheap Sub", "sub", { parentId: dmc });
  await agency(subDear, "Dear Sub", "sub", { parentId: dmc });

  const own = await hotelWithPlan(dmc, "Marina Hotel", "100");
  await publish(dmc, own.hotel, own.plan, "15");
  await publish(subCheap, own.hotel, own.plan, "0");
  await publish(subDear, own.hotel, own.plan, "20");

  const otherHotel = await hotelWithPlan(other, "Other Hotel", "50");
  await publish(other, otherHotel.hotel, otherHotel.plan, "0");

  const unloadedHotel = await hotelWithPlan(dmc, "Unloaded Hotel", "90");
  await publish(subCheap, unloadedHotel.hotel, unloadedHotel.plan, "10");

  return {
    pkg, dmc, other, subCheap, subDear,
    hotel: own.hotel, room: own.room, plan: own.plan,
    otherHotel: otherHotel.hotel, unloadedHotel: unloadedHotel.hotel,
  };
}

before(async () => {
  if (skip) return;
  db = new Pool({ connectionString: url });
  await db.query(`INSERT INTO ai_agents(id,name,function_name,model,enabled,daily_token_budget)
    VALUES('4yield','4YIELD — Price & Margin Suggestions','pricing','claude-sonnet-5-5',false,200000) ON CONFLICT (id) DO NOTHING`);
});

after(async () => { if (!skip) await db.end(); });

beforeEach(async () => {
  if (skip) return;
  await db.query(`TRUNCATE approval_votes, approval_queue, ai_runs, ai_audit, agency_hotel_sales,
    inventory_daily, rate_plans, rooms, hotels, package_modules, packages, ai_agent_grants, agencies CASCADE`);
  await db.query("UPDATE ai_agents SET enabled=false WHERE id='4yield'");
});

test("Y1: the operator benchmark ranks same-hotel publications with the operator margin included", { skip }, async () => {
  const s = await scenario();
  const [benchmark] = await benchmarkHotelPrices(db, { agencyId: null }, { hotelId: s.hotel });

  assert.equal(benchmark!.ratePlanId, s.plan);
  assert.equal(benchmark!.stayDate, STAY);
  assert.equal(benchmark!.hotelId, s.hotel);
  assert.equal(benchmark!.bestPrice, 102);
  assert.deepEqual(benchmark!.positions.map(p => p.agencyName), ["Cheap Sub", "DMC Owner", "Dear Sub"]);
  // The sub-agencies pay the owner's 2% operator fee; the owner does not pay a fee to itself.
  assert.deepEqual(benchmark!.positions.map(p => p.price), [102, 115, 122]);
  assert.deepEqual(benchmark!.positions.map(p => p.rank), [1, 2, 3]);

  assert.equal(sellPrice(100, "percent", 10, 2), 112);
  assert.equal(sellPrice(100, "percent", 10, 0), 110);
  assert.equal(sellPrice(100, "fixed", 15, 0), 115);
  assert.throws(() => sellPrice(100, "exponential", 1, 0), /INVALID_MARKUP_TYPE/);
});

test("Y2: a DMC sees only its own loaded book, own rank and best price — never another seller", { skip }, async () => {
  const s = await scenario();
  const benchmarks = await benchmarkHotelPrices(db, { agencyId: s.dmc });

  assert.equal(benchmarks.length, 1, "only the hotel the DMC loaded is benchmarked");
  const benchmark = benchmarks[0]!;
  assert.equal(benchmark.hotelId, s.hotel);
  assert.equal(benchmark.positions.length, 1);
  assert.equal(benchmark.positions[0]!.agencyId, s.dmc);
  assert.equal(benchmark.positions[0]!.isScope, true);
  assert.equal(benchmark.positions[0]!.price, 115);
  assert.equal(benchmark.positions[0]!.rank, 2, "own rank is shown");
  assert.equal(benchmark.bestPrice, 102, "best price is shown");

  const leaked = JSON.stringify(benchmarks);
  assert.ok(!leaked.includes("Cheap Sub") && !leaked.includes("Dear Sub"), "no competitor identity");
  assert.ok(!leaked.includes("Other Hotel") && !leaked.includes("Unloaded Hotel"), "no foreign or unloaded hotel");
  assert.deepEqual(await benchmarkHotelPrices(db, { agencyId: s.dmc }, { hotelId: s.otherHotel }), []);

  // Another plan at the same hotel that the DMC does not sell must not leak a price.
  const foreignPlan = randomUUID();
  await db.query("INSERT INTO rate_plans(id,room_id,board_name,currency) VALUES($1,$2,'HB','EUR')", [foreignPlan, s.room]);
  await db.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES($1,$2,$3,5)", [foreignPlan, STAY, "80"]);
  await publish(s.subCheap, s.hotel, foreignPlan, "5");
  assert.equal((await benchmarkHotelPrices(db, { agencyId: s.dmc })).length, 1, "only plans the DMC sells");
});

test("Y3: suggestions offer a discount or a lower margin, only for the DMC's own prices", { skip }, async () => {
  const s = await scenario();
  const suggestions = await suggestYieldChanges(db, { agencyId: s.dmc });
  assert.equal(suggestions.length, 1);
  assert.deepEqual(
    { kind: suggestions[0]!.kind, current: suggestions[0]!.currentPrice, target: suggestions[0]!.targetPrice, change: suggestions[0]!.changePercent },
    { kind: "discount", current: 115, target: 102, change: 11.3 },
  );
  // The margin route uses the DMC's own net price (100) to reach the visible best price: 2% markup.
  assert.deepEqual(suggestions[0]!.margin, { type: "percent", current: 15, target: 2 });
  assert.ok(!JSON.stringify(suggestions).includes("Cheap Sub"));

  // Below the 5% threshold: the DMC is at 100.5 against 100.2 from a non-owner competitor, so nothing
  // is suggested even though the DMC is not rank 1.
  const close = await hotelWithPlan(s.dmc, "Close Hotel", "100");
  await publish(s.dmc, close.hotel, close.plan, "0.5");
  await publish(s.other, close.hotel, close.plan, "0.2");

  // Rank 1 at the best price: no suggestion, and the next competitor's price (122) is never revealed.
  const room = await hotelWithPlan(s.dmc, "Room Hotel", "100");
  await publish(s.dmc, room.hotel, room.plan, "0");
  await publish(s.subDear, room.hotel, room.plan, "20");

  const withMore = await suggestYieldChanges(db, { agencyId: s.dmc });
  assert.equal(withMore.some(x => x.ratePlanId === close.plan), false);
  assert.equal(withMore.some(x => x.ratePlanId === room.plan), false, "a rank-1 DMC gets no competitor price as a margin target");
  assert.ok(suggestions.every(x => x.agencyId === s.dmc) && withMore.every(x => x.agencyId === s.dmc));
  assert.equal(YIELD_LIMITS.minSuggestionPercent, 5);
});

test("Y4: the operator grants 4YIELD per DMC and only inside a package with the hotel module", { skip }, async () => {
  const s = await scenario();
  assert.equal(await yieldAvailable(db, null), true, "the operator is always allowed");
  assert.equal(await yieldAvailable(db, s.dmc), false, "no grant means no access");

  await grant(s.dmc);
  assert.equal(await yieldAvailable(db, s.dmc), true);

  await db.query("UPDATE package_modules SET enabled=false WHERE package_id=$1 AND module='hotel'", [s.pkg]);
  assert.equal(await yieldAvailable(db, s.dmc), false, "the agent lives inside the hotel module");

  await db.query("UPDATE package_modules SET enabled=true WHERE package_id=$1 AND module='hotel'", [s.pkg]);
  await grant(s.subCheap);
  assert.equal(await yieldAvailable(db, s.subCheap), false, "only a master DMC can run it");
  assert.equal(await yieldAvailable(db, s.other), false, "a DMC without the grant stays locked");
  assert.equal(await yieldAvailable(db, randomUUID()), false, "an unknown agency is locked");
});

test("Y5: a DMC without the operator grant is locked out before any price query", { skip }, async () => {
  const s = await scenario();
  const tools = yieldTools(db);
  await assert.rejects(tools.find(t => t.name === "listPriceBenchmark")!.run({}, ctxFor(s.dmc)), /AGENT_LOCKED/);
  await assert.rejects(tools.find(t => t.name === "listYieldSuggestions")!.run({}, ctxFor(s.dmc)), /AGENT_LOCKED/);
  await assert.rejects(tools.find(t => t.name === "listPriceBenchmark")!.run({}, ctxFor(null)), /AGENT_LOCKED/, "no platform-scope run");

  await grant(s.dmc);
  const output = JSON.parse(await tools.find(t => t.name === "listPriceBenchmark")!.run({}, ctxFor(s.dmc)));
  assert.equal(output.benchmarks.length, 1);
  assert.equal(output.benchmarks[0].positions.length, 1);
  assert.equal(output.benchmarks[0].bestPrice, 102);
});

test("Y6: changes leave the agent as proposals in the approval queue, never direct writes", { skip }, async () => {
  const s = await scenario();
  await grant(s.dmc);
  await db.query("UPDATE ai_agents SET enabled=true WHERE id='4yield'");

  const seen: Message[][] = [];
  let step = 0;
  const model: ModelClient = {
    complete: async req => {
      seen.push(req.messages);
      step++;
      if (step === 1) return { content: [{ type: "tool_use", id: "call-1", name: "listPriceBenchmark", input: {} }], stopReason: "tool_use", inputTokens: 1, outputTokens: 1 };
      if (step === 2) return { content: [{ type: "tool_use", id: "call-2", name: "proposeDiscount", input: { ratePlanId: s.plan, stayDate: STAY, percent: 5, reason: "Above the same-hotel best price" } }], stopReason: "tool_use", inputTokens: 1, outputTokens: 1 };
      return { content: [{ type: "text", text: "Discount proposed for human approval." }], stopReason: "end_turn", inputTokens: 1, outputTokens: 1 };
    },
  };

  const agent = makePlatformAgent("4yield", { enabled: true, model: "fake", dailyTokenBudget: 200000 }, yieldTools(db));
  const result = await runAgent({ store: pgRunStore(db), model }, agent, {
    tenantId: s.dmc, trigger: "yield_review", prompt: "Review my prices",
  });

  assert.equal(result.status, "done");
  assert.equal(result.approvals.length, 1);
  const approval = (await db.query("SELECT tenant_id,action,risk,state,payload FROM approval_queue WHERE id=$1", [result.approvals[0]])).rows[0];
  assert.equal(approval.tenant_id, s.dmc, "the DMC admin owns the proposal");
  assert.equal(approval.action, "proposeDiscount");
  assert.equal(approval.risk, "medium");
  assert.equal(approval.state, "pending");
  assert.equal(approval.payload.ratePlanId, s.plan);
  assert.equal(Number((await db.query("SELECT markup_value FROM agency_hotel_sales WHERE agency_id=$1 AND rate_plan_id=$2", [s.dmc, s.plan])).rows[0].markup_value), 15);

  // The agent never sees a competitor's name through the tool result.
  const toolResults = JSON.stringify(seen.at(-1));
  assert.ok(!toolResults.includes("Cheap Sub") && !toolResults.includes("Dear Sub"));

  const run = (await db.query("SELECT input_tokens,output_tokens FROM ai_runs WHERE id=$1", [result.runId])).rows[0];
  assert.equal(Number(run.input_tokens), 3);
  assert.equal(Number(run.output_tokens), 3);

  const propose = yieldTools(db).find(t => t.name === "proposeDiscount")!;
  await assert.rejects(
    propose.run({ ratePlanId: s.plan, stayDate: STAY, percent: 5, reason: "direct" }, ctxFor(s.dmc)),
    /APPROVAL_REQUIRED/,
  );
  assert.throws(() => propose.validate?.({ ratePlanId: s.plan, percent: 0, reason: "x" }), /INVALID_PERCENT/);
  assert.throws(() => propose.validate?.({ ratePlanId: s.plan, percent: 150, reason: "x" }), /INVALID_PERCENT/);
  // A markup may legitimately exceed 100%; only the discount is capped at 100%.
  const margin = yieldTools(db).find(t => t.name === "proposeMarginChange")!;
  margin.validate?.({ ratePlanId: s.plan, percent: 150, reason: "High markup" });
  const list = yieldTools(db).find(t => t.name === "listPriceBenchmark")!;
  assert.throws(() => list.validate?.({ from: "2026/12/01" }), /INVALID_DATE/);
  assert.throws(() => list.validate?.({ unexpected: true }), /INVALID_INPUT/);
});
