import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  GUARD_LIMITS, detectGuardBreaches, raiseGuardAlerts, guardAvailable,
} from "../../server/ai/agents/4guard";
import { guardTools } from "../../server/ai/tools/guard";
import { makePlatformAgent } from "../../server/ai/agents/registry";
import { runAgent } from "../../server/ai/runtime";
import type { ModelClient } from "../../server/ai/model";
import type { RunStore } from "../../server/ai/runtime";

type Row = Record<string, unknown>;
interface Fixtures { allotment?: Row[]; credit?: Row[]; agency?: Row[] }

function fakeDb(fixtures: Fixtures = {}) {
  const calls: Array<{ sql: string; params: any[] }> = [];
  const alertKeys = new Set<string>();
  let alertCount = 0;
  const db = {
    query: async (sql: string, params: any[] = []) => {
      calls.push({ sql, params });
      if (sql.includes("FROM inventory_daily")) return { rows: fixtures.allotment ?? [] };
      if (sql.includes("credit_limit_eur") && sql.includes("FROM agencies a")) return { rows: fixtures.credit ?? [] };
      if (sql.includes("FROM package_modules")) return { rows: fixtures.agency ?? [] };
      if (sql.includes("INSERT INTO ai_guard_alerts")) {
        const key = `${String(params[0])}|${String(params[1])}`;
        if (alertKeys.has(key)) return { rows: [] };
        alertKeys.add(key);
        alertCount++;
        return { rows: [{ id: randomUUID() }] };
      }
      return { rows: [] };
    },
  };
  return { db, calls, alertKeys, alertCount: () => alertCount };
}

const house = () => ({
  hotelId: randomUUID(), roomId: randomUUID(), ratePlanId: randomUUID(), agencyId: randomUUID(),
});

function allotmentFixture(overrides: Row = {}) {
  const ids = house();
  return {
    rate_plan_id: ids.ratePlanId, stay_date: "2026-12-01", remaining: 2,
    hotel_id: ids.hotelId, hotel_name: "Marina Hotel",
    room_id: ids.roomId, room_name: "Double",
    agency_id: ids.agencyId, ...overrides,
  };
}

function creditFixture(overrides: Row = {}) {
  return {
    agency_id: randomUUID(), agency_name: "Child Travel", agency_type: "sub",
    credit_limit_eur: "10000", exposure_eur: "9000", ...overrides,
  };
}

test("G1: detects low allotment and credit usage over threshold as critical breaches", async () => {
  const allotment = allotmentFixture();
  const credit = creditFixture();
  const { db, calls } = fakeDb({ allotment: [allotment], credit: [credit] });

  const breaches = await detectGuardBreaches(db, { agencyId: null });

  assert.equal(breaches.length, 2);
  const low = breaches.find(b => b.kind === "allotment_low");
  assert.ok(low);
  assert.equal(low.remaining, 2);
  assert.equal(low.threshold, GUARD_LIMITS.allotmentRemaining);
  assert.equal(low.hotelName, "Marina Hotel");
  assert.equal(low.roomName, "Double");
  assert.equal(low.stayDate, "2026-12-01");
  assert.equal(low.severity, "critical");

  const over = breaches.find(b => b.kind === "credit_over_threshold");
  assert.ok(over);
  assert.equal(over.exposureEur, 9000);
  assert.equal(over.limitEur, 10000);
  assert.equal(over.usagePercent, 90);
  assert.equal(over.severity, "critical");

  const allotmentCall = calls.find(c => c.sql.includes("FROM inventory_daily"))!;
  assert.equal(allotmentCall.params[0], GUARD_LIMITS.allotmentRemaining);
  assert.equal(allotmentCall.params[1], null);
  const creditCall = calls.find(c => c.sql.includes("credit_limit_eur"))!;
  assert.equal(creditCall.params[0], null);
  assert.equal(creditCall.params[1], GUARD_LIMITS.creditUsagePercent);
});

test("G2: a DMC scope reads only its own book and its sub-agencies", async () => {
  const dmc = randomUUID();
  const { db, calls } = fakeDb();

  await detectGuardBreaches(db, { agencyId: dmc });

  const allotment = calls.find(c => c.sql.includes("FROM inventory_daily"))!;
  assert.equal(allotment.params[1], dmc);
  assert.match(allotment.sql, /owner\.id\s*=\s*\$2/);
  assert.match(allotment.sql, /owner\.parent_agency_id\s*=\s*\$2/);

  const credit = calls.find(c => c.sql.includes("credit_limit_eur"))!;
  assert.equal(credit.params[0], dmc);
  assert.match(credit.sql, /a\.id\s*=\s*\$1/);
  assert.match(credit.sql, /a\.parent_agency_id\s*=\s*\$1/);
});

test("G3: one alert per breach, deduped for 24 hours, sent through the notifier", async () => {
  const { db } = fakeDb({ allotment: [allotmentFixture()], credit: [creditFixture()] });
  const sent: Array<{ key: string; summary: string }> = [];
  const notify = async (_db: any, key: string, summary: string) => {
    sent.push({ key, summary });
    return { channel: "instant", stored: true };
  };

  const first = await raiseGuardAlerts(db, { agencyId: null }, { now: new Date("2026-11-21T00:00:00Z"), notify });
  assert.equal(first.alerts.length, 2);
  assert.equal(sent.length, 2);
  assert.ok(sent.some(s => s.summary.includes("Allotment low")));
  assert.ok(sent.some(s => s.summary.includes("Credit 90%")));

  const second = await raiseGuardAlerts(db, { agencyId: null }, { now: new Date("2026-11-21T08:00:00Z"), notify });
  assert.equal(second.alerts.length, 0);
  assert.equal(sent.length, 2);

  const later = await raiseGuardAlerts(db, { agencyId: null }, { now: new Date("2026-11-22T01:00:00Z"), notify });
  assert.equal(later.alerts.length, 2);
  assert.equal(sent.length, 4);
});

test("G4: the agent lists breaches and queues stop-sale as an approval; nothing changes directly", async () => {
  const { db, calls } = fakeDb({ allotment: [allotmentFixture()] });
  const queued: any[] = [];
  const store: RunStore = {
    tokensUsedToday: async () => 0,
    startRun: async () => randomUUID(),
    addUsage: async () => {},
    finishRun: async () => {},
    audit: async () => {},
    enqueueApproval: async a => { queued.push(a); return randomUUID(); },
  };
  const ratePlanId = randomUUID();
  let step = 0;
  const model: ModelClient = {
    complete: async () => {
      step++;
      if (step === 1) return { content: [{ type: "tool_use", id: "call-1", name: "listGuardBreaches", input: {} }], stopReason: "tool_use", inputTokens: 1, outputTokens: 1 };
      if (step === 2) return { content: [{ type: "tool_use", id: "call-2", name: "proposeStopSale", input: { ratePlanId, from: "2026-12-01", to: "2026-12-03", reason: "Allotment below threshold" } }], stopReason: "tool_use", inputTokens: 1, outputTokens: 1 };
      return { content: [{ type: "text", text: "Stop sale proposed for human approval." }], stopReason: "end_turn", inputTokens: 1, outputTokens: 1 };
    },
  };

  const agent = makePlatformAgent("4guard", { enabled: true, model: "fake", dailyTokenBudget: 200000 }, guardTools(db));
  const result = await runAgent({ store, model }, agent, { tenantId: null, trigger: "guard-check", prompt: "Check the book" });

  assert.equal(result.status, "done");
  assert.equal(queued.length, 1);
  assert.equal(queued[0].action, "proposeStopSale");
  assert.equal(queued[0].risk, "medium");
  assert.equal(queued[0].payload.ratePlanId, ratePlanId);
  assert.ok(!calls.some(c => /\b(UPDATE|DELETE)\b/i.test(c.sql)), "the agent must never mutate the book directly");

  const stop = guardTools(db).find(t => t.name === "proposeStopSale")!;
  await assert.rejects(
    stop.run({ ratePlanId, from: "2026-12-01", to: "2026-12-03", reason: "test" }, { tenantId: null, runId: randomUUID(), agentId: "4guard" }),
    /APPROVAL_REQUIRED/,
  );
});

test("G5: the agent is available only inside a DMC package that includes its modules", async () => {
  assert.equal(await guardAvailable(fakeDb().db, null), true);

  const cases: Array<[Row[], boolean]> = [
    [[{ type: "master", allowed: true }], true],
    [[{ type: "master", allowed: false }], false],
    [[{ type: "sub", allowed: true }], false],
    [[], false],
  ];
  for (const [rows, expected] of cases) {
    const { db } = fakeDb({ agency: rows });
    assert.equal(await guardAvailable(db, randomUUID()), expected);
  }
});

test("G6: a tenant outside its package is locked out before any book query", async () => {
  const tenant = randomUUID();
  const locked = fakeDb({ agency: [{ type: "master", allowed: false }] });
  const list = guardTools(locked.db).find(t => t.name === "listGuardBreaches")!;
  await assert.rejects(
    list.run({}, { tenantId: tenant, runId: randomUUID(), agentId: "4guard" }),
    /AGENT_LOCKED/,
  );
  assert.ok(!locked.calls.some(c => c.sql.includes("FROM inventory_daily")));

  const open = fakeDb({ agency: [{ type: "master", allowed: true }], allotment: [] });
  const listOpen = guardTools(open.db).find(t => t.name === "listGuardBreaches")!;
  await listOpen.run({}, { tenantId: tenant, runId: randomUUID(), agentId: "4guard" });
  const scoped = open.calls.find(c => c.sql.includes("FROM inventory_daily"))!;
  assert.equal(scoped.params[1], tenant);
});
