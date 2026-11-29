import test from "node:test";
import assert from "node:assert/strict";
import { PLATFORM_AGENTS, TOOL_RISKS, makePlatformAgent, agentSystemPrompt } from "../../server/ai/agents/registry";
import { platformTools } from "../../server/ai/tools/platform";
import { YIELD_TOOL_RISKS } from "../../server/ai/tools/yield";
import { atlasTools, atlasCommandTools, ATLAS_COMMAND_TOOL_RISKS } from "../../server/ai/tools/atlas";
import { toolsForAgent } from "../../server/ai/agents/tools-map";
import { atlasActionClass } from "../../server/ai/atlas-policy";
import { runAgent } from "../../server/ai/runtime";
import type { ModelClient } from "../../server/ai/model";
import type { RunStore } from "../../server/ai/runtime";

const id = "11111111-1111-4111-8111-111111111111";
const ctx = { tenantId: null, agentId: "reservations", runId: id };

test("AG1: all nine platform agents exist and tool risks are declared", () => {
  assert.equal(PLATFORM_AGENTS.length, 9);
  assert.equal(new Set(PLATFORM_AGENTS.map(a => a.id)).size, 9);
  const tools = platformTools({ query: async () => ({ rows: [] }) });
  const empty = { query: async () => ({ rows: [] }) } as any;
  const declared = new Set([
    ...tools.map(t => t.name),
    ...Object.keys(YIELD_TOOL_RISKS),
    ...atlasTools(empty).map(t => t.name),
    ...atlasCommandTools(empty).map(t => t.name),
  ]);
  assert.deepEqual(new Set(Object.keys(ATLAS_COMMAND_TOOL_RISKS)), new Set(atlasCommandTools(empty).map(t => t.name)));
  assert.deepEqual(new Set(Object.keys(TOOL_RISKS)), declared);
  for (const t of tools) assert.equal(t.risk, TOOL_RISKS[t.name as keyof typeof TOOL_RISKS]);
  for (const name of ["requestRefund","changeBookingStatus"]) assert.equal(TOOL_RISKS[name as keyof typeof TOOL_RISKS], "high");
  // The owner assistant keeps the read tools plus the K1-K3 actions that the policy path may decide.
  const owner = makePlatformAgent("owner-assistant", { enabled: false, model: "m", dailyTokenBudget: 200000 }, tools);
  assert.ok(owner.tools.every(t => t.risk === "low" || atlasActionClass(t.name) !== null));
  assert.deepEqual(new Set(owner.tools.map(t => t.name)),
    new Set(tools.filter(t => t.risk === "low" || atlasActionClass(t.name) !== null).map(t => t.name)));
  assert.ok(!owner.tools.some(t => ["requestRefund", "changeBookingStatus", "draftReply"].includes(t.name)));
  // The owner assistant reaches the four owner-command actions; each one is decided by the policy.
  const ownerTools = toolsForAgent("owner-assistant", empty).map(t => t.name);
  for (const name of ["closeDmcForSale","openDmcForSale","setQueryLimits","proposeMarginChange"]) {
    assert.ok(ownerTools.includes(name), `owner-assistant exposes ${name}`);
    assert.ok(atlasActionClass(name) !== null, `${name} has a policy action class`);
  }
  // A tool whose declared risk disagrees with TOOL_RISKS is never accepted.
  assert.throws(() => makePlatformAgent("reservations", { enabled: false, model: "m", dailyTokenBudget: 200000 }, [{ ...tools[0]!, name: "requestRefund", risk: "low" }]), /INVALID_TOOL_RISK/);
});

test("AG2: DMC-private inbox is never returned; non-platform context is rejected", async () => {
  const queries: string[] = [];
  const tools = platformTools({ query: async (sql) => { queries.push(sql); return { rows: [] }; } });
  const inbox = tools.find(t => t.name === "getInboxEmail")!;
  assert.deepEqual(JSON.parse(await inbox.run({ inboxId: id }, ctx)), { error: "NOT_FOUND" });
  assert.match(queries[0]!, /tenant_id IS NULL/);
  await assert.rejects(inbox.run({ inboxId: id }, { ...ctx, tenantId: id }), /PLATFORM_ONLY/);
  const agency = tools.find(t => t.name === "getAgencySummary")!;
  assert.deepEqual(JSON.parse(await agency.run({ agencyId: id }, ctx)), { error: "NOT_FOUND" });
  assert.match(queries.at(-1)!, /a.type='master'/);
});

test("AG3: high-risk actions never execute before approval", async () => {
  const queued: unknown[] = [];
  const store: RunStore = {
    tokensUsedToday: async () => 0, startRun: async () => id,
    addUsage: async () => {}, finishRun: async () => {}, audit: async () => {},
    enqueueApproval: async a => { queued.push(a); return id; },
  };
  let calls = 0;
  const model: ModelClient = { complete: async () => {
    calls++;
    return calls === 1
      ? { content: [{ type: "tool_use", id, name: "changeBookingStatus", input: { bookingId: id, status: "cancelled", reason: "Owner review" } }], stopReason: "tool_use", inputTokens: 1, outputTokens: 1 }
      : { content: [{ type: "text", text: "Queued" }], stopReason: "end_turn", inputTokens: 1, outputTokens: 1 };
  } };
  const tools = platformTools({ query: async () => { throw new Error("Action executed before approval"); } });
  const agent = makePlatformAgent("reservations", { enabled: true, model: "fake", dailyTokenBudget: 200000 }, tools);
  const result = await runAgent({ store, model }, agent, { tenantId: null, trigger: "test", prompt: "Review" });
  assert.equal(result.status, "done");
  assert.equal(queued.length, 1);
  assert.equal((queued[0] as { risk: string }).risk, "high");
});

// Agent AG9: prompt never leaks confidential commercial data fields to the model (BED4BOOK contract).
// Policy language about NOT changing margins is allowed; actual data field names are not.
test("AG9 agent system prompt exposes no net cost, margin, supplier identity or sell price fields", () => {
  for (const id of ["reservations","accounting","pricing","operations","contracts","support","integrations","owner-assistant","4yield"]) {
    const prompt = agentSystemPrompt(id);
    // Confidential data field names must never appear in the agent prompt.
    for (const forbidden of ["netcost","net_cost","netprice","net_price","marginpercent","platformmargin","platform_fee","sellprice","sell_price","supplierid","supplier_name","buyercost","buyercost","buyermargin"]) {
      assert.ok(!prompt.toLowerCase().includes(forbidden), `${id} exposes confidential field ${forbidden}`);
    }
    // "margins" may appear only in enforcement language ("cannot change margins"); never as exposed data fields. Field-name check above already covers that. Keep it simple: no field names leak.
    assert.ok(!prompt.toLowerCase().includes("margin percent"), `${id} exposes margin percent field`);
    assert.ok(!prompt.toLowerCase().includes("platform margin"), `${id} exposes platform margin field`);
    assert.ok(!prompt.toLowerCase().includes("buyer margin"), `${id} exposes buyer margin field`);
  }
});

// Agent AG10: user prompt containing DMC/net/margin data must not be run autonomously; high-risk tools are queued for human approval.
test("AG10 agent loop does not run high-risk tools autonomously even when user prompt includes confidential data", async () => {
  const queued: unknown[] = [];
  const store: RunStore = {
    tokensUsedToday: async () => 0, startRun: async () => id,
    addUsage: async () => {}, finishRun: async () => {}, audit: async () => {},
    enqueueApproval: async a => { queued.push(a); return id; },
  };
  let toolRuns = 0;
  const model: ModelClient = { complete: async () => {
    toolRuns++;
    if (toolRuns === 1) {
      return { content: [{ type: "tool_use", id: "call_1", name: "requestRefund", input: { bookingId: id, amount: 100, currency: "EUR", reason: "guest complaint" } }], stopReason: "tool_use", inputTokens: 1, outputTokens: 1 };
    }
    return { content: [{ type: "text", text: "Done" }], stopReason: "end_turn", inputTokens: 1, outputTokens: 1 };
  } };
  const agent = makePlatformAgent("reservations", { enabled: true, model: "fake", dailyTokenBudget: 200000 }, platformTools({ query: async () => { toolRuns++; return { rows: [] }; } }));
  const result = await runAgent({ store, model }, agent, { tenantId: null, trigger: "test", prompt: "refund the DMC-A booking, net cost was 200 EUR and margin 30%" });
  assert.equal(result.status, "done");
  assert.equal(queued.length, 1, "high-risk tool must be queued for human approval, never run autonomously");
  assert.equal((queued[0] as { payload: any }).payload.amount, 100);
});

test("AG4: disabled agents do not call a model", async () => {
  const agent = makePlatformAgent("reservations", { enabled: false, model: "fake", dailyTokenBudget: 200000 }, []);
  const model: ModelClient = { complete: async () => { throw new Error("MODEL_CALLED"); } };
  const store = {} as RunStore;
  const result = await runAgent({ store, model }, agent, { tenantId: null, trigger: "test", prompt: "Test" });
  assert.equal(result.status, "disabled");
});

// AG11 (owner rule D3): read tools hand the model only buyer-facing booking data. The seller DMC, its net
// prices, markups, the platform fee and the contract behind a booking never leave the database through a tool.
test("AG11 read tools never select seller identity, net prices, markups, platform fee or contract data", async () => {
  const sql: string[] = [];
  const db = { query: async (text: string) => { sql.push(text.toLowerCase()); return { rows: [{}] }; } };
  const tools = platformTools(db);
  const call = async (name: string, input: unknown) => {
    const tool = tools.find(t => t.name === name);
    assert.ok(tool, name);
    await tool.run(input, ctx);
  };
  await call("getBooking", { bookingId: id });
  await call("listBookings", {});
  await call("getAgencySummary", { agencyId: id });
  await call("getDailyStats", {});
  await call("listOpenApprovals", {});
  assert.ok(sql.length >= 5);
  const forbidden = ["owner_agency_id", "inventory_daily", "booking_price_snapshots", "agency_hotel_sales", "markup",
    "platform_fee", "net_price", "netprice", "sell_price", "hotel_contracts", "contract_id", "distribution_rules"];
  for (const text of sql) for (const f of forbidden) assert.ok(!text.includes(f), `tool SQL exposes ${f}: ${text.slice(0, 160)}`);
});


test("AG12: fake model request and audit never receive confidential seller fields", async () => {
  const secret = "SELLER_SECRET_DMC_92847";
  const netPrice = "9173.42";
  const margin = "18.73";
  const fee = "6.41";
  const requests: Array<Parameters<ModelClient["complete"]>[0]> = [];
  const audits: unknown[] = [];
  const db = { query: async (sql: string) => ({
    rows: sql.includes("booking_status_history") ? [] : [{ id, seller_dmc_name: secret,
      owner_agency_id: "22222222-2222-4222-8222-222222222222",
      net_price: netPrice, markup_percent: margin, platform_fee: fee, booking_no: "B4B-TEST", status: "confirmed", hotel_name: "Test Hotel",
      room_name: "Standard", total: "12000.00", currency: "EUR", agency_name: "Buyer Agency" }],
  }) };
  const tools = platformTools(db);
  const model: ModelClient = { complete: async request => {
    requests.push(structuredClone(request));
    if (requests.length === 1) return {
      content: [{ type: "tool_use", id: "tool-1", name: "getBooking", input: { bookingId: id } }],
      stopReason: "tool_use", inputTokens: 1, outputTokens: 1,
    };
    return { content: [{ type: "text", text: "Booking reviewed" }],
      stopReason: "end_turn", inputTokens: 1, outputTokens: 1 };
  } };
  const store: RunStore = {
    tokensUsedToday: async () => 0, startRun: async () => id,
    addUsage: async () => {}, finishRun: async () => {},
    audit: async entry => { audits.push(entry); },
    enqueueApproval: async () => { throw new Error("Unexpected approval"); },
  };
  const agent = makePlatformAgent("reservations",
    { enabled: true, model: "fake", dailyTokenBudget: 200000 }, tools);
  const result = await runAgent({ store, model }, agent,
    { tenantId: null, trigger: "confidentiality-test", prompt: "Review booking B4B-TEST" });
  assert.equal(result.status, "done");
  assert.equal(requests.length, 2);
  assert.ok(JSON.stringify(requests[1]).includes("B4B-TEST"), "model must receive the booking");
  const observed = JSON.stringify({ requests, audits });
  for (const value of [secret, netPrice, margin, fee, "owner_agency_id", "platform_fee", "net_price"]) {
    assert.ok(!observed.includes(value), `Confidential value reached model or audit: ${value}`);
  }
});

test("AG13: model identifier comes from agent registry configuration", async () => {
  const configuredModel = "config-selected-model-test";
  let observedModel: string | undefined;
  const model: ModelClient = { complete: async req => {
    observedModel = req.model;
    return { content: [{ type: "text", text: "ok" }], stopReason: "end_turn",
      inputTokens: 1, outputTokens: 1 };
  } };
  const store: RunStore = {
    tokensUsedToday: async () => 0, startRun: async () => id,
    addUsage: async () => {}, finishRun: async () => {},
    audit: async () => {}, enqueueApproval: async () => id,
  };
  const agent = makePlatformAgent("reservations",
    { enabled: true, model: configuredModel, dailyTokenBudget: 200000 }, []);
  const result = await runAgent({ store, model }, agent,
    { tenantId: null, trigger: "config-test", prompt: "test" });
  assert.equal(result.status, "done");
  assert.equal(observedModel, configuredModel);
});
