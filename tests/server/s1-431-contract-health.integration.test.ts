// S1.41 §2 / S1-431 — read-only contract health check (two GET endpoints).
// GET /api/admin/contracts/:id/health   and   GET /api/admin/hotels/:id/contract-health
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { setTestClock } from "../../server/test-clock";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "s1-431-contract-health-secret-at-least-32";

let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;
let dmcA: string, dmcB: string, subA: string;
let tA: string, tB: string, tSub: string;

async function call(method: string, path: string, token: string, body?: unknown) {
  const res = await fetch(base + path, {
    method, headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await res.text();
  let json: unknown;
  try { json = JSON.parse(raw); } catch { json = raw; }
  return { status: res.status, body: json };
}

async function counts() {
  const out: Record<string, number> = {};
  for (const t of ["hotels", "rooms", "rate_plans", "inventory_daily", "hotel_contracts", "contract_rate_plans", "audit_logs"]) {
    out[t] = Number((await pool.query(`SELECT count(*) AS n FROM ${t}`)).rows[0].n);
  }
  return out;
}

// Creates a hotel + room + rate plan + contract + one night of inventory for DMC A.
// opts.nights: [{date, price, allotment}] overrides single price/allotment across all dates.
async function buildWorld(opts: {
  maxAdults?: number; maxChildren?: number; boardName?: string; importMeta?: unknown;
  periodFrom?: string; periodTo?: string;
  price?: number; allotment?: number;
  nights?: Array<{ date: string; price: number; allotment: number }>;
} = {}) {
  const hotel = await call("POST", "/api/admin/hotels", tA, { name: "Health Hotel", location: "Antalya" });
  assert.equal(hotel.status, 201, JSON.stringify(hotel));
  const hotelId = (hotel.body as any).id;
  const room = await call("POST", "/api/admin/hotels/" + hotelId + "/rooms", tA, {
    name: "Standard", maxAdults: opts.maxAdults ?? 2, maxChildren: opts.maxChildren ?? 0
  });
  assert.equal(room.status, 201, JSON.stringify(room));
  const roomId = (room.body as any).id;
  const plan = await call("POST", "/api/admin/rooms/" + roomId + "/rate-plans", tA, {
    boardName: opts.boardName ?? "Contract rate", currency: "EUR", ...VALID_TERMS
  });
  assert.equal(plan.status, 201, JSON.stringify(plan));
  const planId = (plan.body as any).id;
  const contract = await call("POST", "/api/admin/hotels/" + hotelId + "/contracts", tA, {
    code: "C-" + randomUUID().slice(0, 6).toUpperCase(), name: "Health Contract", currency: "EUR",
    validFrom: opts.periodFrom ?? "2026-01-01", validTo: opts.periodTo ?? "2026-01-01",
    sellerLegalName: "Health Seller Ltd", status: "active"
  });
  assert.equal(contract.status, 201, JSON.stringify(contract));
  const contractId = (contract.body as any).id;
  const attached = await call("POST", "/api/admin/contracts/" + contractId + "/rate-plans", tA, { ratePlanId: planId });
  assert.equal(attached.status, 200, JSON.stringify(attached));
  if (opts.importMeta !== undefined) {
    await pool.query("UPDATE rate_plans SET import_meta = $1 WHERE id = $2", [JSON.stringify(opts.importMeta), planId]);
  }
  const nights = opts.nights ?? [{ date: opts.periodFrom ?? "2026-01-01", price: opts.price ?? 0, allotment: opts.allotment ?? 0 }];
  for (const n of nights) {
    await pool.query(
      `INSERT INTO inventory_daily(rate_plan_id, stay_date, price, allotment) VALUES($1,$2,$3,$4)
       ON CONFLICT (rate_plan_id,stay_date) DO UPDATE SET price = EXCLUDED.price, allotment = EXCLUDED.allotment`,
      [planId, n.date, n.price, n.allotment]);
  }
  return { hotelId, roomId, planId, contractId };
}

function findingTypes(body: unknown): string[] {
  const findings = (body as { findings?: unknown[] }).findings ?? [];
  return findings.map((f: any) => f.type);
}

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword, issueSession } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });
beforeEach(async () => {
  if (skip) return;
  setTestClock(null);
  await pool.query("TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, hotel_contracts, contract_rate_plans, contract_nationality_rules, audit_logs CASCADE");
  dmcA = randomUUID(); dmcB = randomUUID(); subA = randomUUID();
  for (const [id, name, type, parent] of [[dmcA, "DMC A", "master", null], [dmcB, "DMC B", "master", null], [subA, "Sub A", "sub", dmcA]])
    await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,$2,$3,$4)", [id, name, type, parent]);
  const mk = async (role: string, agency: string | null) => { const u = randomUUID(); await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,$4,$5)", [u, `${role}-${agency ?? "x"}@local.test`, hashPassword("test-password-123"), role, agency]); return u; };
  const ua = await mk("master_agency", dmcA), ub = await mk("master_agency", dmcB), us = await mk("sub_agency", subA);
  tA = issueSession({ sub: ua, role: "master_agency", agencyId: dmcA, ver: 0 }, process.env.SESSION_SECRET!);
  tB = issueSession({ sub: ub, role: "master_agency", agencyId: dmcB, ver: 0 }, process.env.SESSION_SECRET!);
  tSub = issueSession({ sub: us, role: "sub_agency", agencyId: subA, ver: 0 }, process.env.SESSION_SECRET!);
});

test("S1-431a exactly four findings: 2/0 room + Contract rate board + zeroed plan + sourceless", async () => {
  const { contractId, planId } = await buildWorld({
    maxAdults: 2, maxChildren: 0, boardName: "Contract rate", price: 0, allotment: 0,
    periodFrom: "2026-01-01", periodTo: "2026-01-01"
  });
  await pool.query("UPDATE rate_plans SET import_meta = NULL WHERE id = $1", [planId]);
  const res = await call("GET", "/api/admin/contracts/" + contractId + "/health", tA);
  assert.equal(res.status, 200, JSON.stringify(res));
  const types = findingTypes(res.body);
  assert.equal(types.length, 4, "expected 4 findings, got " + types.join(",") + " " + JSON.stringify(res.body));
  assert.ok(!types.includes("capacity_conflict"), "capacity_conflict must not fire from defaults alone (#1590): " + types.join(","));
  assert.ok(types.includes("default_capacity") && types.includes("unknown_board") && types.includes("no_source") && types.includes("zero_or_missing_price"), types.join(","));
});

test("S1-431g zero price is zero_or_missing_price", async () => {
  const { contractId } = await buildWorld({ maxAdults: 3, boardName: "BB", importMeta: { source: "manual" }, price: 0, allotment: 5, periodFrom: "2026-01-01", periodTo: "2026-01-01" });
  const res = await call("GET", "/api/admin/contracts/" + contractId + "/health", tA);
  const types = findingTypes(res.body);
  assert.ok(types.includes("zero_or_missing_price"), "zero price must be zero_or_missing_price: " + types.join(","));
  assert.ok(!types.includes("zero_price"), "zero_price must not be emitted: " + types.join(","));
});

test("S1-431h no_source flags sourceless plans but excludes manual edits", async () => {
  // API-created plan gets source=manual automatically (no direct DB seeding of provenance)
  const c1 = (await buildWorld({ maxAdults: 3, boardName: "BB", price: 100, allotment: 5, periodFrom: "2026-01-01", periodTo: "2026-01-01" })).contractId;
  const r1 = await call("GET", "/api/admin/contracts/" + c1 + "/health", tA);
  assert.ok(!findingTypes(r1.body).includes("no_source"), "API-created plan must not be no_source: " + findingTypes(r1.body));
  // explicitly sourceless plan is flagged
  const { contractId: c2id, planId: c2pid } = await buildWorld({ maxAdults: 3, boardName: "BB", price: 100, allotment: 5, periodFrom: "2026-01-01", periodTo: "2026-01-01" });
  await pool.query("UPDATE rate_plans SET import_meta = NULL WHERE id = $1", [c2pid]);
  const r2 = await call("GET", "/api/admin/contracts/" + c2id + "/health", tA);
  assert.ok(findingTypes(r2.body).includes("no_source"), "missing source must be no_source: " + findingTypes(r2.body));
});

test("S1-431i expired offer still on sale after contract period", async () => {
  const { contractId, hotelId, roomId } = await buildWorld({ maxAdults: 3, boardName: "BB", importMeta: { source: "manual" }, price: 100, allotment: 5, periodFrom: "2026-01-01", periodTo: "2026-01-01" });
  await call("POST", "/api/admin/hotels/" + hotelId + "/special-offers", tA, {
    type: "discount", pct: 10, minNights: 1, stayFrom: "2026-01-01", stayTo: "2026-01-10",
    saleFrom: "2026-01-01", saleTo: "2026-01-05", active: true, roomIds: [roomId]
  });
  setTestClock(Date.parse("2026-01-10"));
  const res = await call("GET", "/api/admin/contracts/" + contractId + "/health", tA);
  assert.equal(res.status, 200, JSON.stringify(res));
  assert.ok(findingTypes(res.body).includes("expired_offer_on_sale"), "expired on-sale offer missing: " + findingTypes(res.body));
});

test("S1-431k expired finding only for offers still on sale", async () => {
  const { contractId, hotelId, roomId } = await buildWorld({ maxAdults: 3, boardName: "BB", importMeta: { source: "manual" }, price: 100, allotment: 5, periodFrom: "2026-01-01", periodTo: "2026-01-01" });
  await call("POST", "/api/admin/hotels/" + hotelId + "/special-offers", tA, {
    type: "discount", pct: 10, minNights: 1, stayFrom: "2026-01-01", stayTo: "2026-01-10",
    saleFrom: "2026-01-01", saleTo: "2026-01-05", active: false, roomIds: [roomId]
  });
  setTestClock(Date.parse("2026-01-10"));
  const res = await call("GET", "/api/admin/contracts/" + contractId + "/health", tA);
  assert.equal(res.status, 200, JSON.stringify(res));
  assert.ok(!findingTypes(res.body).includes("expired_offer_on_sale"), "inactive offer must not be expired-on-sale: " + findingTypes(res.body));
});

test("S1-431j default-capacity room reports default_capacity but no capacity_conflict", async () => {
  const { contractId } = await buildWorld({ maxAdults: 2, maxChildren: 0, boardName: "BB", importMeta: { source: "manual" }, price: 100, allotment: 5, periodFrom: "2026-01-01", periodTo: "2026-01-01" });
  const res = await call("GET", "/api/admin/contracts/" + contractId + "/health", tA);
  const types = findingTypes(res.body);
  assert.ok(types.includes("default_capacity"), "default_capacity missing: " + types.join(","));
  assert.ok(!types.includes("capacity_conflict"), "capacity_conflict must not fire from defaults alone: " + types.join(","));
});

test("S1-431l absent night inside the period is zero_or_missing_price", async () => {
  const { contractId } = await buildWorld({
    maxAdults: 3, boardName: "BB", importMeta: { source: "manual" }, price: 100, allotment: 5,
    periodFrom: "2026-01-01", periodTo: "2026-01-03",
    nights: [{ date: "2026-01-01", price: 100, allotment: 5 }]
  });
  const res = await call("GET", "/api/admin/contracts/" + contractId + "/health", tA);
  assert.equal(res.status, 200, JSON.stringify(res));
  const types = findingTypes(res.body);
  assert.ok(types.includes("zero_or_missing_price"), "absent night must be reported as missing price: " + types.join(","));
  assert.ok(types.includes("period_gap"), "absent night is a period gap too: " + types.join(","));
});

test("S1-431m expired boundary: contract's last day is not expired, the day after is", async () => {
  const { contractId, hotelId, roomId } = await buildWorld({
    maxAdults: 3, boardName: "BB", importMeta: { source: "manual" }, price: 100, allotment: 5,
    periodFrom: "2026-01-01", periodTo: "2026-01-01"
  });
  setTestClock(Date.parse("2026-01-10"));
  let res = await call("GET", "/api/admin/contracts/" + contractId + "/health", tA);
  assert.equal(res.status, 200, JSON.stringify(res));
  assert.ok(!findingTypes(res.body).includes("expired_offer_on_sale"), "last contract day still on sale: " + findingTypes(res.body));
  await call("POST", "/api/admin/hotels/" + hotelId + "/special-offers", tA, {
    type: "discount", pct: 10, minNights: 1, stayFrom: "2026-01-01", stayTo: "2026-01-10",
    saleFrom: "2026-01-01", saleTo: "2026-01-02", active: true, roomIds: [roomId]
  });
  setTestClock(Date.parse("2026-01-10"));
  res = await call("GET", "/api/admin/contracts/" + contractId + "/health", tA);
  assert.equal(res.status, 200, JSON.stringify(res));
  assert.ok(findingTypes(res.body).includes("expired_offer_on_sale"), "day after expiry must be expired on sale: " + findingTypes(res.body));
});

test("S1-431n zeroed post-expiry row for active plan is not expired on sale", async () => {
  const { contractId, hotelId, roomId } = await buildWorld({
    maxAdults: 3, boardName: "BB", importMeta: { source: "manual" }, price: 100, allotment: 5,
    periodFrom: "2026-01-01", periodTo: "2026-01-01"
  });
  await call("POST", "/api/admin/hotels/" + hotelId + "/special-offers", tA, {
    type: "discount", pct: 10, minNights: 1, stayFrom: "2026-01-01", stayTo: "2026-01-10",
    saleFrom: "2026-01-01", saleTo: "2026-01-02", active: false, roomIds: [roomId]
  });
  setTestClock(Date.parse("2026-01-10"));
  const res = await call("GET", "/api/admin/contracts/" + contractId + "/health", tA);
  assert.equal(res.status, 200, JSON.stringify(res));
  assert.ok(!findingTypes(res.body).includes("expired_offer_on_sale"), "inactive offer after expiry is not on sale: " + findingTypes(res.body));
});

test("S1-431b healthy contract yields no findings", async () => {
  const { contractId } = await buildWorld({
    maxAdults: 3, maxChildren: 0, boardName: "BB", importMeta: { source: "manual" }, price: 100, allotment: 5,
    periodFrom: "2026-01-01", periodTo: "2026-01-01"
  });
  const res = await call("GET", "/api/admin/contracts/" + contractId + "/health", tA);
  assert.equal(res.status, 200, JSON.stringify(res));
  assert.deepEqual(findingTypes(res.body), []);
});

test("S1-431c price-without-allotment and allotment-without-price nights", async () => {
  const { contractId } = await buildWorld({
    maxAdults: 2, boardName: "BB", importMeta: { source: "manual" },
    periodFrom: "2026-01-01", periodTo: "2026-01-02",
    nights: [{ date: "2026-01-01", price: 100, allotment: 0 }, { date: "2026-01-02", price: 0, allotment: 5 }]
  });
  const res = await call("GET", "/api/admin/contracts/" + contractId + "/health", tA);
  assert.equal(res.status, 200, JSON.stringify(res));
  const types = findingTypes(res.body);
  assert.ok(types.includes("price_without_allotment"), "missing price_without_allotment: " + types.join(","));
  assert.ok(types.includes("allotment_without_price"), "missing allotment_without_price: " + types.join(","));
});

test("S1-431d period gap and period overlap", async () => {
  const { contractId, hotelId } = await buildWorld({
    maxAdults: 2, boardName: "BB", importMeta: { source: "manual" }, price: 100, allotment: 5,
    periodFrom: "2026-01-01", periodTo: "2026-01-05",
    nights: [{ date: "2026-01-01", price: 100, allotment: 5 }, { date: "2026-01-02", price: 100, allotment: 5 }]
  });
  // second contract for the same hotel with an overlapping period
  const ov = await call("POST", "/api/admin/hotels/" + hotelId + "/contracts", tA, {
    code: "OV-" + randomUUID().slice(0, 6).toUpperCase(), name: "Overlap", currency: "EUR",
    validFrom: "2026-01-03", validTo: "2026-01-04", sellerLegalName: "Overlap Ltd", status: "active"
  });
  assert.equal(ov.status, 201, JSON.stringify(ov));
  const res = await call("GET", "/api/admin/contracts/" + contractId + "/health", tA);
  assert.equal(res.status, 200, JSON.stringify(res));
  const types = findingTypes(res.body);
  assert.ok(types.includes("period_gap"), "missing period_gap: " + types.join(","));
  assert.ok(types.includes("period_overlap"), "missing period_overlap: " + types.join(","));
});

test("S1-431e foreign DMC gets 404, sub-agency gets 403", async () => {
  const { contractId } = await buildWorld({ price: 0, allotment: 0 });
  const foreign = await call("GET", "/api/admin/contracts/" + contractId + "/health", tB);
  const sub = await call("GET", "/api/admin/contracts/" + contractId + "/health", tSub);
  assert.deepEqual([foreign.status, sub.status], [404, 403], JSON.stringify({ foreign, sub }));
});

test("S1-431f health check performs no writes (row counts unchanged)", async () => {
  const { contractId, hotelId } = await buildWorld({ price: 0, allotment: 0 });
  const before = await counts();
  await call("GET", "/api/admin/contracts/" + contractId + "/health", tA);
  await call("GET", "/api/admin/hotels/" + hotelId + "/contract-health", tA);
  const after = await counts();
  assert.deepEqual(after, before, "health check modified rows: " + JSON.stringify({ before, after }));
});

test("S1-431l missing price on absent in-period night", async () => {
  const { contractId } = await buildWorld({
    maxAdults: 3, boardName: "BB", importMeta: { source: "manual" }, price: 100, allotment: 5,
    periodFrom: "2026-01-01", periodTo: "2026-01-03",
    nights: [{ date: "2026-01-01", price: 100, allotment: 5 }, { date: "2026-01-03", price: 100, allotment: 5 }]
  });
  const res = await call("GET", "/api/admin/contracts/" + contractId + "/health", tA);
  assert.equal(res.status, 200, JSON.stringify(res));
  const types = findingTypes(res.body);
  assert.ok(types.includes("zero_or_missing_price"), "missing in-period night must be zero_or_missing_price: " + types.join(","));
  const missing = (res.body as { findings?: unknown[] }).findings?.filter((f: any) => f.type === "zero_or_missing_price" && f.stayDate === "2026-01-02");
  assert.ok(missing && missing.length === 1, "absent 2026-01-02 night must be flagged once: " + JSON.stringify(missing));
});

test("S1-431m expired offer on first day after contract end (boundary)", async () => {
  const { contractId, hotelId, roomId } = await buildWorld({ maxAdults: 3, boardName: "BB", importMeta: { source: "manual" }, price: 100, allotment: 5, periodFrom: "2026-01-01", periodTo: "2026-01-01" });
  await call("POST", "/api/admin/hotels/" + hotelId + "/special-offers", tA, {
    type: "discount", pct: 10, minNights: 1, stayFrom: "2026-01-01", stayTo: "2026-01-10",
    saleFrom: "2026-01-01", saleTo: "2026-01-02", active: true, roomIds: [roomId]
  });
  setTestClock(Date.parse("2026-01-10"));
  const res = await call("GET", "/api/admin/contracts/" + contractId + "/health", tA);
  assert.equal(res.status, 200, JSON.stringify(res));
  assert.ok(findingTypes(res.body).includes("expired_offer_on_sale"), "offer on day after contract end must be expired: " + findingTypes(res.body));
});

test("S1-431n sale end on the business date is not expired (last day)", async () => {
  const { contractId, hotelId, roomId } = await buildWorld({ maxAdults: 3, boardName: "BB", importMeta: { source: "manual" }, price: 100, allotment: 5, periodFrom: "2026-12-01", periodTo: "2026-12-05" });
  await call("POST", "/api/admin/hotels/" + hotelId + "/special-offers", tA, {
    type: "discount", pct: 10, minNights: 1, stayFrom: "2026-12-01", stayTo: "2026-12-10",
    saleFrom: "2026-12-01", saleTo: "2026-12-03", active: true, roomIds: [roomId]
  });
  setTestClock(Date.parse("2026-12-03"));
  const res = await call("GET", "/api/admin/contracts/" + contractId + "/health", tA);
  assert.equal(res.status, 200, JSON.stringify(res));
  assert.ok(!findingTypes(res.body).includes("expired_offer_on_sale"), "offer on its last sale day must not be expired: " + findingTypes(res.body));
});

test("S1-431o sale window closed the day before the business date is expired", async () => {
  const { contractId, hotelId, roomId } = await buildWorld({ maxAdults: 3, boardName: "BB", importMeta: { source: "manual" }, price: 100, allotment: 5, periodFrom: "2026-12-01", periodTo: "2026-12-05" });
  await call("POST", "/api/admin/hotels/" + hotelId + "/special-offers", tA, {
    type: "discount", pct: 10, minNights: 1, stayFrom: "2026-12-01", stayTo: "2026-12-10",
    saleFrom: "2026-12-01", saleTo: "2026-12-02", active: true, roomIds: [roomId]
  });
  setTestClock(Date.parse("2026-12-03"));
  const res = await call("GET", "/api/admin/contracts/" + contractId + "/health", tA);
  assert.equal(res.status, 200, JSON.stringify(res));
  assert.ok(findingTypes(res.body).includes("expired_offer_on_sale"), "sale closed before business date must be expired: " + findingTypes(res.body));
});

test("S1-431q not-yet-expired offer extending past contract end is not expired", async () => {
  const { contractId, hotelId, roomId } = await buildWorld({ maxAdults: 3, boardName: "BB", importMeta: { source: "manual" }, price: 100, allotment: 5, periodFrom: "2026-12-01", periodTo: "2026-12-01" });
  await call("POST", "/api/admin/hotels/" + hotelId + "/special-offers", tA, {
    type: "discount", pct: 10, minNights: 1, stayFrom: "2026-12-01", stayTo: "2026-12-10",
    saleFrom: "2026-12-01", saleTo: "2026-12-10", active: true, roomIds: [roomId]
  });
  setTestClock(Date.parse("2026-12-02"));
  const res = await call("GET", "/api/admin/contracts/" + contractId + "/health", tA);
  assert.equal(res.status, 200, JSON.stringify(res));
  assert.ok(!findingTypes(res.body).includes("expired_offer_on_sale"), "offer whose sale still runs past contract end must not be expired: " + findingTypes(res.body));
});

test("S1-431r stay window closed before the business date is expired even if sale runs", async () => {
  const { contractId, hotelId, roomId } = await buildWorld({ maxAdults: 3, boardName: "BB", importMeta: { source: "manual" }, price: 100, allotment: 5, periodFrom: "2026-12-01", periodTo: "2026-12-05" });
  await call("POST", "/api/admin/hotels/" + hotelId + "/special-offers", tA, {
    type: "discount", pct: 10, minNights: 1, stayFrom: "2026-12-01", stayTo: "2026-12-02",
    saleFrom: "2026-12-01", saleTo: "2026-12-10", active: true, roomIds: [roomId]
  });
  setTestClock(Date.parse("2026-12-03"));
  const res = await call("GET", "/api/admin/contracts/" + contractId + "/health", tA);
  assert.equal(res.status, 200, JSON.stringify(res));
  assert.ok(findingTypes(res.body).includes("expired_offer_on_sale"), "stay window closed before business date must be expired: " + findingTypes(res.body));
});

test("S1-431s inactive offer past its sale end is not expired on sale", async () => {
  const { contractId, hotelId, roomId } = await buildWorld({ maxAdults: 3, boardName: "BB", importMeta: { source: "manual" }, price: 100, allotment: 5, periodFrom: "2026-12-01", periodTo: "2026-12-05" });
  await call("POST", "/api/admin/hotels/" + hotelId + "/special-offers", tA, {
    type: "discount", pct: 10, minNights: 1, stayFrom: "2026-12-01", stayTo: "2026-12-10",
    saleFrom: "2026-12-01", saleTo: "2026-12-02", active: false, roomIds: [roomId]
  });
  setTestClock(Date.parse("2026-12-03"));
  const res = await call("GET", "/api/admin/contracts/" + contractId + "/health", tA);
  assert.equal(res.status, 200, JSON.stringify(res));
  assert.ok(!findingTypes(res.body).includes("expired_offer_on_sale"), "inactive offer must not be expired on sale: " + findingTypes(res.body));
});

test("S1-431p sale window starts after contract end but extends past it is expired", async () => {
  const { contractId, hotelId, roomId } = await buildWorld({ maxAdults: 3, boardName: "BB", importMeta: { source: "manual" }, price: 100, allotment: 5, periodFrom: "2026-01-01", periodTo: "2026-01-01" });
  await call("POST", "/api/admin/hotels/" + hotelId + "/special-offers", tA, {
    type: "discount", pct: 10, minNights: 1, stayFrom: "2026-01-03", stayTo: "2026-01-10",
    saleFrom: "2026-01-02", saleTo: "2026-01-05", active: true, roomIds: [roomId]
  });
  setTestClock(Date.parse("2026-01-10"));
  const res = await call("GET", "/api/admin/contracts/" + contractId + "/health", tA);
  assert.equal(res.status, 200, JSON.stringify(res));
  assert.ok(findingTypes(res.body).includes("expired_offer_on_sale"), "sale window starting after contract end but extending past it must be expired: " + findingTypes(res.body));
});

test("S1-431t manual rate plan created via API gets source manual (not no_source)", async () => {
  const { contractId } = await buildWorld({ maxAdults: 3, boardName: "BB", importMeta: { source: "manual" }, price: 100, allotment: 5, periodFrom: "2026-01-01", periodTo: "2026-01-01" });
  const res = await call("GET", "/api/admin/contracts/" + contractId + "/health", tA);
  assert.ok(!findingTypes(res.body).includes("no_source"), "manual API-created plan must not be no_source: " + findingTypes(res.body));
});
