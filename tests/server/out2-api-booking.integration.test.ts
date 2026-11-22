// OUT2 — outbound API booking (S4-008, S4-009). Real PostgreSQL, real app.
//
// Contract used here follows OUT1a (tests/server/out1a-outbound-api.integration.test.ts):
//   Authorization: ApiKey <keyId>:<secret>; errors { code, message, retryable, requestId }.
//   POST /api/v1/search -> { offers[] }; GET /api/v1/quotes/{quoteId} -> { quoteId, price, ... }.
//   POST /api/v1/bookings (new in OUT2) takes { quoteId, guest, otherGuests?, operationNote }
//   plus the mandatory `Idempotency-Key` header.
// S4-008: the same key must create exactly one booking, sequentially and concurrently, and replay
// the first response. S4-009: an API customer over its credit limit gets a booking that waits for
// approval (never auto-approved) and no ledger row; within the limit the normal flow applies.
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "out2-integration-secret-at-least-32-chars";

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
  operationNote: "OUT2 idempotent booking"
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
    fx_rate_history, proforma_counters, api_keys, api_customer_products, api_customers CASCADE`);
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

/** Operator-managed API customer + key. Returns the plain token (`keyId:secret`) exactly once. */
async function addCustomer(w: World) {
  const customerId = randomUUID(), keyId = "bk_" + randomUUID().replace(/-/g, ""), plain = secret();
  await pool.query("INSERT INTO api_customers(id,name,agency_id,active) VALUES ($1,'API Customer',$2,true)", [customerId, w.buyer]);
  await pool.query("INSERT INTO api_customer_products(customer_id,hotel_id,markup_percent) VALUES ($1,$2,0)", [customerId, w.hotel]);
  await pool.query("INSERT INTO api_keys(key_id,customer_id,secret_hash,sandbox,rate_limit_per_minute,active) VALUES ($1,$2,$3,false,600,true)",
    [keyId, customerId, sha256(plain)]);
  return { customerId, keyId, token: `${keyId}:${plain}` };
}

/** Search + quote with the customer key; returns the signed quote id the booking endpoint accepts. */
async function freshQuote(token: string): Promise<string> {
  const s = await api("POST", "/api/v1/search", { key: token, body: STAY });
  assert.equal(s.status, 200, s.raw);
  assert.equal(s.body.offers.length, 1, s.raw);
  return s.body.offers[0].quoteId;
}

const book = (token: string, quoteId: string, idempotencyKey?: string) =>
  api("POST", "/api/v1/bookings", { key: token, idempotencyKey, body: { quoteId, ...GUEST } });

const count = async (sql: string, params: any[] = []) => Number((await pool.query(sql, params)).rows[0].n);

// ---------------------------------------------------------------- S4-008a
test("S4-008a a repeated booking request with the same key replays the first booking", { skip }, async () => {
  const w = await seedWorld();
  const c = await addCustomer(w);
  const quoteId = await freshQuote(c.token);
  const key = "idem-" + randomUUID();

  const first = await book(c.token, quoteId, key);
  assert.equal(first.status, 201, first.raw);
  assert.equal(typeof first.body?.id, "string");
  assert.equal(first.body.status, "pending");

  const second = await book(c.token, quoteId, key);
  assert.equal(second.status, first.status, second.raw);
  assert.deepEqual(second.body, first.body, "the replayed response must be identical");
  assert.equal(await count("SELECT count(*) n FROM bookings WHERE agency_id=$1", [w.buyer]), 1);
});

// ---------------------------------------------------------------- S4-008b
test("S4-008b concurrent requests with the same key create exactly one booking", { skip }, async () => {
  const w = await seedWorld();
  const c = await addCustomer(w);
  const quoteId = await freshQuote(c.token);
  const key = "idem-" + randomUUID();

  const [a, b] = await Promise.all([book(c.token, quoteId, key), book(c.token, quoteId, key)]);
  assert.equal(a.status, 201, a.raw);
  assert.equal(b.status, 201, b.raw);
  assert.equal(a.body.id, b.body.id, "both callers must receive the same booking");
  assert.equal(await count("SELECT count(*) n FROM bookings WHERE agency_id=$1", [w.buyer]), 1);
});

// ---------------------------------------------------------------- S4-008c
test("S4-008c a missing Idempotency-Key is rejected and creates nothing", { skip }, async () => {
  const w = await seedWorld();
  const c = await addCustomer(w);
  const quoteId = await freshQuote(c.token);

  const res = await book(c.token, quoteId);
  assert.equal(res.status, 400, res.raw);
  assert.equal(res.body?.code, "IDEMPOTENCY_KEY_REQUIRED");
  assert.equal(await count("SELECT count(*) n FROM bookings WHERE agency_id=$1", [w.buyer]), 0);
});

// ---------------------------------------------------------------- S4-009a
test("S4-009a an API customer over its credit limit gets an awaiting-approval booking and no ledger row", { skip }, async () => {
  const w = await seedWorld(1); // EUR 1 limit, the stay is EUR 200
  const c = await addCustomer(w);
  const quoteId = await freshQuote(c.token);

  const res = await book(c.token, quoteId, "idem-" + randomUUID());
  assert.equal(res.status, 201, res.raw);
  assert.equal(res.body.status, "awaiting_credit_approval", res.raw);
  assert.equal(await count("SELECT count(*) n FROM bookings WHERE agency_id=$1 AND status='approved'", [w.buyer]), 0,
    "an over-limit booking must never be auto-approved");
  assert.equal(await count(
    "SELECT count(*) n FROM ledger_entries l JOIN ledger_lines ll ON ll.entry_id=l.id WHERE l.booking_id=$1", [res.body.id]), 0,
    "no ledger row before approval");
});

// ---------------------------------------------------------------- S4-009b
test("S4-009b an API customer within its credit limit books normally", { skip }, async () => {
  const w = await seedWorld(10000);
  const c = await addCustomer(w);
  const quoteId = await freshQuote(c.token);

  const res = await book(c.token, quoteId, "idem-" + randomUUID());
  assert.equal(res.status, 201, res.raw);
  assert.equal(res.body.status, "pending", res.raw);
  assert.equal(await count("SELECT count(*) n FROM bookings WHERE agency_id=$1 AND status='pending'", [w.buyer]), 1);
});

// ---------------------------------------------------------------- S4-009c
// The over-limit booking waits in the MA1 approval queue (approval_queue, tenant NULL = operator inbox);
// the operator's approval takes the stock and moves the booking to pending.
test("S4-009c an over-limit booking waits in the approval queue and approval releases it", { skip }, async () => {
  const w = await seedWorld(1);
  const c = await addCustomer(w);
  const quoteId = await freshQuote(c.token);

  const res = await book(c.token, quoteId, "idem-" + randomUUID());
  assert.equal(res.status, 201, res.raw);
  assert.equal(res.body.status, "awaiting_credit_approval", res.raw);
  assert.equal(typeof res.body.approval?.id, "string", "the response must name the queued approval");

  const approval = (await pool.query(
    "SELECT id, action, state, tenant_id, amount_eur FROM approval_queue WHERE id=$1", [res.body.approval.id])).rows[0];
  assert.equal(approval.action, "creditBookingApproval");
  assert.equal(approval.state, "pending");
  assert.equal(approval.tenant_id, null, "operator inbox: no tenant");
  assert.equal(Number(approval.amount_eur), 200);
  assert.equal(await count("SELECT count(*) n FROM booking_nights WHERE booking_id=$1", [res.body.id]), 0, "no stock before approval");

  const admin = randomUUID();
  await pool.query("INSERT INTO users(id,email,password_hash,role) VALUES ($1,$2,'x','system_admin')", [admin, `approve-${admin}@test.local`]);
  const { decideApproval } = await import("../../server/ai/approvals");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const decision = await decideApproval(client, approval.id, admin, "approve", { role: "system_admin", decidedBy: admin });
    await client.query("COMMIT");
    assert.equal(decision?.state, "approved");
  } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }

  assert.equal((await pool.query("SELECT status FROM bookings WHERE id=$1", [res.body.id])).rows[0].status, "pending");
  assert.equal(await count("SELECT count(*) n FROM booking_nights WHERE booking_id=$1", [res.body.id]), 2, "approval takes the stock");
});

// ---------------------------------------------------------------- S4-009d
test("S4-009d rejecting the queued credit approval rejects the booking and takes no stock", { skip }, async () => {
  const w = await seedWorld(1);
  const c = await addCustomer(w);
  const quoteId = await freshQuote(c.token);

  const res = await book(c.token, quoteId, "idem-" + randomUUID());
  assert.equal(res.status, 201, res.raw);
  const approvalId = res.body.approval?.id;
  assert.equal(typeof approvalId, "string", res.raw);

  const admin = randomUUID();
  await pool.query("INSERT INTO users(id,email,password_hash,role) VALUES ($1,$2,'x','system_admin')", [admin, `reject-${admin}@test.local`]);
  const { decideApproval } = await import("../../server/ai/approvals");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const decision = await decideApproval(client, approvalId, admin, "reject", { role: "system_admin", decidedBy: admin });
    await client.query("COMMIT");
    assert.equal(decision?.state, "rejected");
  } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }

  assert.equal((await pool.query("SELECT status FROM bookings WHERE id=$1", [res.body.id])).rows[0].status, "rejected");
  assert.equal(await count("SELECT count(*) n FROM booking_nights WHERE booking_id=$1", [res.body.id]), 0);
  assert.equal(await count(
    "SELECT count(*) n FROM ledger_entries l JOIN ledger_lines ll ON ll.entry_id=l.id WHERE l.booking_id=$1", [res.body.id]), 0);
});
