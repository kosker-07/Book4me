// P5-T4 (S1-021, spec docs/analysis/P5_hotel_product.md § P5-G3) — coefficient bulk recompute of
// combination prices on the calendar write. Runs against real PostgreSQL via the HTTP API.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const DB_URL = process.env.DATABASE_URL;
delete process.env.TRUST_PROXY;
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "integration-test-secret-at-least-32-chars";
if (!DB_URL && process.env.CI) throw new Error("DATABASE_URL is required for integration tests in CI.");
const skip = DB_URL ? false : "DATABASE_URL not set; integration tests skipped locally";

let server: Server, base = "", pool: any, hashPassword: (p: string) => string;
const PW = "p5t4-password-1";
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const D1 = day(40), D2 = day(41);
const VALID_TERMS = {
  cancellationPolicy: { freeUntilDays: 7, penaltyType: "nights", penaltyValue: 1, noShowPenaltyType: "percent", noShowPenaltyValue: 100 },
  paymentTerms: { dueDaysBeforeCheckIn: 14 }
};

async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* empty */ }
  return { status: res.status, body: json, text };
}
const token = async (email: string) => {
  const r = await call("POST", "/api/auth/login", { email, password: PW });
  assert.equal(r.status, 200, `login ${email}: ${r.text}`);
  return r.body.token as string;
};

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => { if (skip) return; server.close(); await pool.end(); });

beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales,
    audit_logs, idempotency_keys, login_attempts CASCADE`);
  await pool.query("INSERT INTO users(email,password_hash,role,agency_id) VALUES ('admin@test.local',$1,'system_admin',NULL)", [hashPassword(PW)]);
});

/** One master DMC with a hotel, a room and a rate plan; a second master DMC as the foreign tenant. */
async function setup() {
  const admin = await token("admin@test.local");
  const agency = async (name: string) => {
    const r = await call("POST", "/api/admin/agencies", { name, type: "master" }, admin);
    assert.equal(r.status, 201, r.text);
    return r.body.id as string;
  };
  const M1 = await agency("DMC-A");
  const M2 = await agency("DMC-B");
  for (const [email, agencyId] of [["m1@test.local", M1], ["m2@test.local", M2]]) {
    const r = await call("POST", "/api/admin/users", { email, password: PW, role: "master_agency", agencyId }, admin);
    assert.equal(r.status, 201, r.text);
  }
  const m1 = await token("m1@test.local"), m2 = await token("m2@test.local");
  const hotel = await call("POST", "/api/admin/hotels", { name: "Test Otel", location: "İstanbul", category: "5*" }, m1);
  assert.equal(hotel.status, 201, hotel.text);
  const room = await call("POST", `/api/admin/hotels/${hotel.body.id}/rooms`, { name: "Oda", maxAdults: 4, maxChildren: 1 }, m1);
  assert.equal(room.status, 201, room.text);
  const plan = await call("POST", `/api/admin/rooms/${room.body.id}/rate-plans`, { boardName: "BB", currency: "EUR", ...VALID_TERMS }, m1);
  assert.equal(plan.status, 201, plan.text);
  return { admin, m1, m2, ratePlanId: plan.body.id as string };
}

const calendar = (tok: string, ratePlanId: string, body: Record<string, unknown>) =>
  call("PUT", `/api/admin/rate-plans/${ratePlanId}/calendar`, { dateFrom: D1, dateTo: D1, allotment: 5, ...body }, tok);
const occOf = async (ratePlanId: string, date = D1) =>
  (await pool.query("SELECT occupancy_prices AS occ FROM inventory_daily WHERE rate_plan_id=$1 AND stay_date=$2", [ratePlanId, date])).rows[0]?.occ ?? null;

test("P5-T4a recompute on: every occupancy key becomes base × coefficient in minor units (half-up)", { skip }, async () => {
  const { m1, ratePlanId } = await setup();
  const r = await calendar(m1, ratePlanId, {
    price: 19.99,
    recomputeCombinations: { dbl: 1, sgl: 0.5, pax3: 1.5 }
  });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(await occOf(ratePlanId), { dbl: 19.99, sgl: 10, pax3: 29.99 },
    "1999 × 0.5 = 999.5 minor rounds half-up to 1000; 1999 × 1.5 = 2998.5 rounds to 2999");
});

test("P5-T4b option off: only the entered cell is written (today's behaviour)", { skip }, async () => {
  const { m1, ratePlanId } = await setup();
  const r = await calendar(m1, ratePlanId, { price: 50, dateFrom: D2, dateTo: D2 });
  assert.equal(r.status, 200, r.text);
  assert.equal(await occOf(ratePlanId, D2), null);
  const row = (await pool.query("SELECT price::text AS p, allotment FROM inventory_daily WHERE rate_plan_id=$1 AND stay_date=$2", [ratePlanId, D2])).rows[0];
  assert.deepEqual(row, { p: "50.00", allotment: 5 });
});

test("P5-T4c unknown occupancy key: 400 UNKNOWN_OCCUPANCY lists it and nothing is written", { skip }, async () => {
  const { m1, ratePlanId } = await setup();
  const r = await calendar(m1, ratePlanId, { price: 19.99, recomputeCombinations: { dbl: 1, bunk_bed: 2 } });
  assert.equal(r.status, 400, r.text);
  assert.equal(r.body?.error ?? r.body?.code, "UNKNOWN_OCCUPANCY");
  assert.deepEqual(r.body?.keys ?? r.body?.fields?.recomputeCombinations, ["bunk_bed"]);
  const rows = (await pool.query("SELECT 1 FROM inventory_daily WHERE rate_plan_id=$1", [ratePlanId])).rows;
  assert.equal(rows.length, 0, "no partial write");
});

test("P5-T4d foreign DMC: 404 with the same body as an unknown rate plan", { skip }, async () => {
  const { m1, m2, ratePlanId } = await setup();
  const foreign = await calendar(m2, ratePlanId, { price: 19.99, recomputeCombinations: { dbl: 1 } });
  const unknown = await calendar(m2, randomUUID(), { price: 19.99, recomputeCombinations: { dbl: 1 } });
  assert.equal(foreign.status, 404, foreign.text);
  assert.equal(foreign.status, unknown.status);
  assert.deepEqual(foreign.body, unknown.body);
});

test("P5-T4e one audit record with cell count and coefficients, not the amounts", { skip }, async () => {
  const { m1, ratePlanId } = await setup();
  const r = await calendar(m1, ratePlanId, {
    price: 19.99, dateFrom: D1, dateTo: D2,
    recomputeCombinations: { dbl: 1, sgl: 0.5 }
  });
  assert.equal(r.status, 200, r.text);
  const audits = (await pool.query(
    "SELECT action, after FROM audit_logs WHERE entity_type='rate_plan' AND entity_id=$1 AND action='calendar.updated'", [ratePlanId])).rows;
  assert.equal(audits.length, 1, "one audit record for the whole bulk write");
  const combos = audits[0].after?.combinations;
  assert.deepEqual({ cells: combos?.cells, coefficients: combos?.coefficients },
    { cells: 2, coefficients: { dbl: 1, sgl: 0.5 } });
  assert.ok(!JSON.stringify(audits[0].after).includes("9.99"), "no per-cell amounts in the audit");
});

test("P5-T4f failure inside the write: nothing is written (one transaction)", { skip }, async () => {
  const { m1, ratePlanId } = await setup();
  assert.equal((await calendar(m1, ratePlanId, { price: 19.99, allotment: 50, recomputeCombinations: { dbl: 1, sgl: 0.5 } })).status, 200);
  await pool.query("UPDATE inventory_daily SET reserved = 10 WHERE rate_plan_id=$1 AND stay_date=$2", [ratePlanId, D1]);
  const r = await calendar(m1, ratePlanId, { price: 30, allotment: 1, recomputeCombinations: { dbl: 1, sgl: 0.5 } });
  assert.equal(r.status, 409, r.text);
  assert.equal(r.body?.error ?? r.body?.code, "ALLOTMENT_BELOW_RESERVED");
  const row = (await pool.query("SELECT price::text AS p, occupancy_prices AS occ FROM inventory_daily WHERE rate_plan_id=$1 AND stay_date=$2", [ratePlanId, D1])).rows[0];
  assert.deepEqual(row, { p: "19.99", occ: { dbl: 19.99, sgl: 10 } }, "price and combinations from the earlier write survive");
});
