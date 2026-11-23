// OUT2b — a sandbox API key must never take real stock (S4.3, S4-008d, S4-009e).
//
// S4.3: sandbox and live keys are separate. A booking made with a sandbox key must:
//   - return the same response shape as a live booking,
//   - be marked as sandbox (we pin the marker to the booking_status_history note: /sandbox/i),
//   - leave inventory_daily.reserved unchanged and create no booking_nights,
//   - create no approval_queue row (even when the customer is over its credit limit),
//   - create no ledger row,
//   - replay idempotently for the same Idempotency-Key.
// A live key keeps the current behaviour: it reserves stock.
//
// Fixtures and helpers mirror tests/server/out2-api-booking.integration.test.ts (OUT2).
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "out2b-integration-secret-at-least-32-chars";

let pool: any, server: Server, base = "";

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const secret = () => randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, "");
const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const CHECK_IN = day(40), NIGHT2 = day(41), CHECK_OUT = day(42);
const STAY = {
  checkIn: CHECK_IN, checkOut: CHECK_OUT, rooms: 1, adults: 2, children: 0, childAges: [],
  roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"]
};
const GUEST = {
  guest: { firstName: "Ada", lastName: "Yılmaz", email: "ada@example.com", phone: "+905551112233", nationality: "TR" },
  otherGuests: [],
  operationNote: "OUT2b sandbox booking"
};

interface ApiResult { status: number; body: any; headers: Headers; raw: string }

async function api(method: string, path: string, opts: { key?: string; idempotencyKey?: string; body?: unknown } = {}): Promise<ApiResult> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opts.key !== undefined) headers.authorization = `ApiKey ${opts.key}`;
  if (opts.idempotencyKey !== undefined) headers["idempotency-key"] = opts.idempotencyKey;
  const res = await fetch(base + path, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
  const raw = await res.text();
  let body: any = null;
  try { body = raw ? JSON.parse(raw) : null; } catch { /* non-JSON */ }
  return { status: res.status, body, headers: res.headers, raw };
}

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });
beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings,
    booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups,
    fx_rate_history, proforma_counters, api_keys, api_customer_products, api_customers, approval_queue, ledger_entries, ledger_lines CASCADE`);
});

interface World { owner: string; buyer: string; hotel: string; ratePlan: string }

/** One seller DMC owns one hotel; one buyer agency is opened as an API customer. */
async function seedWorld(creditLimitEur: number | null = null): Promise<World> {
  const w: World = { owner: randomUUID(), buyer: randomUUID(), hotel: randomUUID(), ratePlan: randomUUID() };
  const room = randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id,credit_limit_eur) VALUES ($1,'Gizli DMC','master',NULL,NULL),($2,'Gizli Alıcı','master',NULL,$3)",
    [w.owner, w.buyer, creditLimitEur]);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'BED4BOOK Antalya Resort','Antalya','active')", [w.hotel, w.owner]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,'Double',2,2)", [room, w.hotel]);
  await pool.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES
    ($1,$2,'AI','EUR',$3::jsonb,$4::jsonb)`,
    [w.ratePlan, room, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,5),($1,$3,100,5)", [w.ratePlan, CHECK_IN, NIGHT2]);
  await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES ($1,$2,$3,'percent',0)",
    [w.buyer, w.hotel, w.ratePlan]);
  return w;
}

/** Operator-managed API customer + key. `sandbox` selects the key class. Returns the plain token once. */
async function addCustomer(w: World, sandbox = false) {
  const customerId = randomUUID(), keyId = "bk_" + randomUUID().replace(/-/g, ""), plain = secret();
  await pool.query("INSERT INTO api_customers(id,name,agency_id,active) VALUES ($1,'API Customer',$2,true)", [customerId, w.buyer]);
  await pool.query("INSERT INTO api_customer_products(customer_id,hotel_id,markup_percent) VALUES ($1,$2,0)", [customerId, w.hotel]);
  await pool.query("INSERT INTO api_keys(key_id,customer_id,secret_hash,sandbox,rate_limit_per_minute,active) VALUES ($1,$2,$3,$4,600,true)",
    [keyId, customerId, sha256(plain), sandbox]);
  return { customerId, keyId, token: `${keyId}:${plain}` };
}

async function freshQuote(token: string): Promise<string> {
  const s = await api("POST", "/api/v1/search", { key: token, body: STAY });
  assert.equal(s.status, 200, s.raw);
  assert.equal(s.body.offers.length, 1, s.raw);
  return s.body.offers[0].quoteId;
}

const book = (token: string, quoteId: string, idempotencyKey?: string) =>
  api("POST", "/api/v1/bookings", { key: token, idempotencyKey, body: { quoteId, ...GUEST } });

const count = async (sql: string, params: any[] = []) => Number((await pool.query(sql, params)).rows[0].n);
const reservedTotal = async (w: World) =>
  count("SELECT COALESCE(sum(reserved),0) n FROM inventory_daily WHERE rate_plan_id=$1", [w.ratePlan]);

// ---------------------------------------------------------------- S4-008d
test("S4-008d a sandbox key books no real stock, is marked sandbox and replays idempotently", { skip }, async () => {
  const w = await seedWorld(10000);
  const c = await addCustomer(w, true);
  const quoteId = await freshQuote(c.token);
  const key = "idem-" + randomUUID();

  const first = await book(c.token, quoteId, key);
  assert.equal(first.status, 201, first.raw);
  // Same response shape as a live booking.
  for (const field of ["id", "bookingNo", "status", "total", "currency", "payment"])
    assert.ok(field in (first.body || {}), `response is missing ${field}: ${first.raw}`);
  assert.equal(typeof first.body?.id, "string");

  const booking = (await pool.query("SELECT id, status FROM bookings WHERE id=$1", [first.body.id])).rows[0];
  assert.ok(booking, "the sandbox booking must still be recorded");

  // Marked as sandbox through the status-history note (no new migration).
  assert.equal(await count(
    "SELECT count(*) n FROM booking_status_history WHERE booking_id=$1 AND note ILIKE '%sandbox%'", [first.body.id]), 1,
    "the sandbox booking must be marked by a status-history note");

  // No real inventory, no nights, no ledger, no approval.
  assert.equal(await reservedTotal(w), 0, "a sandbox key must not touch inventory_daily.reserved");
  assert.equal(await count("SELECT count(*) n FROM booking_nights WHERE booking_id=$1", [first.body.id]), 0,
    "a sandbox key must not call reserveNights");
  assert.equal(await count(
    "SELECT count(*) n FROM ledger_entries l JOIN ledger_lines ll ON ll.entry_id=l.id WHERE l.booking_id=$1", [first.body.id]), 0,
    "a sandbox key must not create a ledger row");
  assert.equal(await count("SELECT count(*) n FROM approval_queue"), 0, "a sandbox key must not queue an approval");

  const second = await book(c.token, quoteId, key);
  assert.equal(second.status, first.status, second.raw);
  assert.deepEqual(second.body, first.body, "the replayed sandbox response must be identical");
  assert.equal(await count("SELECT count(*) n FROM bookings WHERE agency_id=$1", [w.buyer]), 1);
  assert.equal(await reservedTotal(w), 0, "replay must still touch no inventory");
});

// ---------------------------------------------------------------- S4-009e
test("S4-009e a sandbox key never queues credit approval while a live key still reserves stock", { skip }, async () => {
  // Over-limit sandbox customer: live behaviour would queue a credit approval; sandbox must not.
  const sandboxWorld = await seedWorld(1);
  const sandboxKey = await addCustomer(sandboxWorld, true);
  const sandboxQuote = await freshQuote(sandboxKey.token);
  const sandbox = await book(sandboxKey.token, sandboxQuote, "idem-" + randomUUID());
  assert.equal(sandbox.status, 201, sandbox.raw);
  assert.notEqual(sandbox.body.status, "awaiting_credit_approval", "a sandbox booking must not wait for credit approval");
  assert.equal(await count("SELECT count(*) n FROM approval_queue"), 0, "a sandbox key must never queue an approval");
  assert.equal(await reservedTotal(sandboxWorld), 0, "a sandbox key must not reserve stock");
  assert.equal(await count("SELECT count(*) n FROM booking_nights WHERE booking_id=$1", [sandbox.body.id]), 0);

  // Live key, within limit: unchanged behaviour, it reserves one room for both nights.
  const liveWorld = await seedWorld(10000);
  const liveKey = await addCustomer(liveWorld, false);
  const liveQuote = await freshQuote(liveKey.token);
  const live = await book(liveKey.token, liveQuote, "idem-" + randomUUID());
  assert.equal(live.status, 201, live.raw);
  assert.equal(live.body.status, "pending", live.raw);
  assert.equal(await reservedTotal(liveWorld), 2, "a live key must reserve inventory");
  assert.equal(await count("SELECT count(*) n FROM booking_nights WHERE booking_id=$1", [live.body.id]), 2);
  assert.equal(await count(
    "SELECT count(*) n FROM booking_status_history WHERE booking_id=$1 AND note ILIKE '%sandbox%'", [live.body.id]), 0,
    "a live booking must not be marked sandbox");
});
