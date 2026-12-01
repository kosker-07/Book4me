// #1641 — rate calendar update: price and allotment are optional, only the field sent is
// overwritten, and a request carrying neither is rejected (400).
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const DB_URL = process.env.DATABASE_URL;
delete process.env.TRUST_PROXY;
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "integration-test-secret-at-least-32-chars";
if (!DB_URL && process.env.CI) throw new Error("DATABASE_URL is required for integration tests in CI.");
const skip = DB_URL ? false : "DATABASE_URL not set; integration tests skipped locally";

let server: Server, base = "", pool: any, hashPassword: (p: string) => string;
const PW = "i1641-password-1";
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const D1 = day(40);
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

async function setup() {
  const admin = await token("admin@test.local");
  const r = await call("POST", "/api/admin/agencies", { name: "DMC-A", type: "master" }, admin);
  assert.equal(r.status, 201, r.text);
  const M1 = r.body.id as string;
  const u = await call("POST", "/api/admin/users", { email: "m1@test.local", password: PW, role: "master_agency", agencyId: M1 }, admin);
  assert.equal(u.status, 201, u.text);
  const m1 = await token("m1@test.local");
  const hotel = await call("POST", "/api/admin/hotels", { name: "Test Otel", location: "İstanbul", category: "5*" }, m1);
  assert.equal(hotel.status, 201, hotel.text);
  const room = await call("POST", `/api/admin/hotels/${hotel.body.id}/rooms`, { name: "Oda", maxAdults: 2, maxChildren: 1 }, m1);
  assert.equal(room.status, 201, room.text);
  const plan = await call("POST", `/api/admin/rooms/${room.body.id}/rate-plans`, { boardName: "BB", currency: "EUR", ...VALID_TERMS }, m1);
  assert.equal(plan.status, 201, plan.text);
  return { m1, ratePlanId: plan.body.id as string };
}

const putCalendar = (tok: string, ratePlanId: string, body: Record<string, unknown>) =>
  call("PUT", `/api/admin/rate-plans/${ratePlanId}/calendar`, { dateFrom: D1, dateTo: D1, ...body }, tok);

const invRow = async (ratePlanId: string, date = D1) =>
  (await pool.query("SELECT price::text AS p, allotment FROM inventory_daily WHERE rate_plan_id=$1 AND stay_date=$2", [ratePlanId, date])).rows[0];

test("I1641a allotment-only update keeps the existing price", async () => {
  if (skip) return;
  const { m1, ratePlanId } = await setup();
  await putCalendar(m1, ratePlanId, { price: 360, allotment: 0 });
  const r = await putCalendar(m1, ratePlanId, { allotment: 5 });
  assert.equal(r.status, 200, r.text);
  const row = await invRow(ratePlanId);
  assert.deepEqual(row, { p: "360.00", allotment: 5 });
});

test("I1641b price-only update keeps the existing allotment", async () => {
  if (skip) return;
  const { m1, ratePlanId } = await setup();
  await putCalendar(m1, ratePlanId, { price: 360, allotment: 5 });
  const r = await putCalendar(m1, ratePlanId, { price: 50 });
  assert.equal(r.status, 200, r.text);
  const row = await invRow(ratePlanId);
  assert.deepEqual(row, { p: "50.00", allotment: 5 });
});

test("I1641c request carrying neither price nor allotment is rejected 400", async () => {
  if (skip) return;
  const { m1, ratePlanId } = await setup();
  await putCalendar(m1, ratePlanId, { price: 360, allotment: 5 });
  const r = await putCalendar(m1, ratePlanId, {});
  assert.equal(r.status, 400, r.text);
});

test("I1641d explicit price 0 is written (wipe needs an explicit value)", async () => {
  if (skip) return;
  const { m1, ratePlanId } = await setup();
  await putCalendar(m1, ratePlanId, { price: 360, allotment: 5 });
  const r = await putCalendar(m1, ratePlanId, { price: 0 });
  assert.equal(r.status, 200, r.text);
  const row = await invRow(ratePlanId);
  assert.deepEqual(row, { p: "0.00", allotment: 5 });
});
