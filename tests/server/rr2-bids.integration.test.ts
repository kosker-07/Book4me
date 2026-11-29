// RR2 (S1-131 immutable bid, S1-132 bidder anonymity, S1-134 buyer lock).
// Bids are append-only; a counterparty never learns the source agency, the bidding DMC, the bid count or
// ranking; once the source DMC locks a winner the buyer-facing record (sale price + booking number) is frozen.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "rate-relay-bids-secret-at-least-32";

let pool: any, server: Server, base = "";
const PW = "rate-relay-password-1";
const ids = {
  source: randomUUID(), bidder: randomUUID(), other: randomUUID(),
  hotel: randomUUID(), room: randomUUID(), plan: randomUUID(), booking: randomUUID()
};

async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await res.text();
  let json: unknown;
  try { json = JSON.parse(raw); } catch { json = raw; }
  return { status: res.status, body: json };
}

const login = async (email: string) => {
  const r = await call("POST", "/api/auth/login", { email, password: PW });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return (r.body as { token: string }).token;
};

/** Source DMC offers its own booking to the pool; returns the request id. */
async function openRequest(token: string) {
  const r = await call("POST", "/api/rate-relay/requests", { bookingId: ids.booking }, token);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return (r.body as { id: string }).id;
}

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });

beforeEach(async () => {
  if (skip) return;
  const { hashPassword } = await import("../../server/security");
  await pool.query(`TRUNCATE rate_relay_bids, rate_relay_requests, fx_rates, fx_rate_history, agencies, users,
    hotels, rooms, rate_plans, bookings CASCADE`);
  for (const [id, name] of [[ids.source, "Source DMC"], [ids.bidder, "Bidder DMC"], [ids.other, "Other DMC"]] as const)
    await pool.query("INSERT INTO agencies(id,name,type) VALUES($1,$2,'master')", [id, name]);
  for (const [email, agency] of [["rr-source@test.local", ids.source], ["rr-bidder@test.local", ids.bidder]] as const)
    await pool.query("INSERT INTO users(email,password_hash,role,agency_id) VALUES($1,$2,'master_agency',$3)",
      [email, hashPassword(PW), agency]);
  // 1 USD = 0.90 EUR, so the binding USD 10 advantage is 9.00 EUR.
  await pool.query("INSERT INTO fx_rates(currency,eur_per_unit,source) VALUES('USD',0.90,'test')");
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'RR Hotel','Antalya','active')",
    [ids.hotel, ids.source]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES($1,$2,'Standard',2,0)", [ids.room, ids.hotel]);
  await pool.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms)
    VALUES($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)`,
    [ids.plan, ids.room, JSON.stringify({ freeUntilDays: 7, penaltyType: "nights", penaltyValue: 1, noShowPenaltyType: "percent", noShowPenaltyValue: 100 }),
      JSON.stringify({ dueDaysBeforeCheckIn: 14 })]);
  // Current cost 200.00 EUR; the buyer-facing sale price and booking number must never change.
  await pool.query(`INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,
      currency,status,guest_first_name,guest_last_name)
    VALUES($1,'B4B-RR2',$2,$3,$4,'2030-06-01','2030-06-03',1,200,'EUR','pending','Rate','Relay')`,
    [ids.booking, ids.source, ids.hotel, ids.plan]);
});

test("RR-S1-03 a bid is append-only: no update or delete endpoint and the DB trigger refuses both", { skip }, async () => {
  const source = await login("rr-source@test.local");
  const bidder = await login("rr-bidder@test.local");
  const requestId = await openRequest(source);

  const created = await call("POST", `/api/rate-relay/requests/${requestId}/bids`, { amountMinor: 19000, currency: "EUR" }, bidder);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal((created.body as any).eligible, true, JSON.stringify(created.body));
  const bidId = (created.body as any).id as string;

  // No withdraw or edit route exists; the append-only trigger refuses a direct UPDATE and DELETE.
  for (const method of ["PATCH", "PUT", "DELETE"]) {
    const r = await call(method, `/api/rate-relay/requests/${requestId}/bids/${bidId}`, { amountMinor: 100 });
    assert.equal(r.status, 404, `${method} must not be routed: ${JSON.stringify(r.body)}`);
  }
  for (const sql of ["UPDATE rate_relay_bids SET amount_minor = 1 WHERE id = $1", "DELETE FROM rate_relay_bids WHERE id = $1"]) {
    await assert.rejects(() => pool.query(sql, [bidId]), /append-only/, sql);
  }
  const rows = await pool.query("SELECT amount_minor FROM rate_relay_bids WHERE request_id = $1", [requestId]);
  assert.equal(rows.rowCount, 1, "the original bid is still the only row");
  assert.equal(Number(rows.rows[0].amount_minor), 19000, "the amount is unchanged");
});

test("RR-S1-05 the pool and the bid list never expose the source agency or the bidder identity", { skip }, async () => {
  const source = await login("rr-source@test.local");
  const bidder = await login("rr-bidder@test.local");
  const requestId = await openRequest(source);
  await call("POST", `/api/rate-relay/requests/${requestId}/bids`, { amountMinor: 19000, currency: "EUR" }, bidder);

  const poolList = await call("GET", "/api/rate-relay/requests", undefined, bidder);
  assert.equal(poolList.status, 200, JSON.stringify(poolList.body));
  const items = (poolList.body as any).items as any[];
  assert.equal(items.length, 1, JSON.stringify(items));
  const entry = items[0];
  assert.equal(entry.hotelName, "RR Hotel", "operational hotel detail is visible");
  for (const leak of [ids.source, ids.bidder, ids.other, "B4B-RR2", "agencyId", "agency_id", "bookingNo"])
    assert.ok(!JSON.stringify(entry).includes(leak), `pool entry must not contain ${leak}: ${JSON.stringify(entry)}`);
  assert.equal(entry.bidCount, undefined, "no bid count");
  assert.equal(entry.rank, undefined, "no ranking");

  // The source agency's own view of the bids is anonymised too: no bidder agency id, no bidder name.
  const bids = await call("GET", `/api/rate-relay/requests/${requestId}/bids`, undefined, source);
  assert.equal(bids.status, 200, JSON.stringify(bids.body));
  const rows = (bids.body as any).items as any[];
  assert.equal(rows.length, 1, JSON.stringify(rows));
  assert.equal(rows[0].amountMinor, 19000);
  assert.equal(rows[0].eligible, true);
  for (const leak of [ids.bidder, ids.source, "Bidder DMC", "Source DMC", "bidder_agency_id"])
    assert.ok(!JSON.stringify(rows[0]).includes(leak), `bid row must not contain ${leak}: ${JSON.stringify(rows[0])}`);

  // A bidding DMC cannot read the source agency's bid list, and the source agency cannot bid on itself.
  const foreign = await call("GET", `/api/rate-relay/requests/${requestId}/bids`, undefined, bidder);
  assert.equal(foreign.status, 404, JSON.stringify(foreign.body));
  const self = await call("POST", `/api/rate-relay/requests/${requestId}/bids`, { amountMinor: 15000, currency: "EUR" }, source);
  assert.equal(self.status, 403, JSON.stringify(self.body));
  assert.equal((self.body as any).error, "OWN_REQUEST");
});

test("RR-S1-02 the incremental USD 10 rule and equal-bid rejection hold at the API", { skip }, async () => {
  const source = await login("rr-source@test.local");
  const bidder = await login("rr-bidder@test.local");
  const requestId = await openRequest(source);

  const weak = await call("POST", `/api/rate-relay/requests/${requestId}/bids`, { amountMinor: 19500, currency: "EUR" }, bidder);
  assert.equal((weak.body as any).reason, "INSUFFICIENT_IMPROVEMENT", JSON.stringify(weak.body));
  assert.equal((weak.body as any).eligible, false);

  const good = await call("POST", `/api/rate-relay/requests/${requestId}/bids`, { amountMinor: 19000, currency: "EUR" }, bidder);
  assert.equal((good.body as any).eligible, true, JSON.stringify(good.body));

  const equal = await call("POST", `/api/rate-relay/requests/${requestId}/bids`, { amountMinor: 19000, currency: "EUR" }, bidder);
  assert.equal((equal.body as any).eligible, false);
  assert.equal((equal.body as any).reason, "EQUAL_TO_BEST", JSON.stringify(equal.body));

  const worse = await call("POST", `/api/rate-relay/requests/${requestId}/bids`, { amountMinor: 18950, currency: "EUR" }, bidder);
  assert.equal((worse.body as any).reason, "INSUFFICIENT_IMPROVEMENT", JSON.stringify(worse.body));
});

test("RR-S1-07 buyer lock freezes the sale price and booking number and accepts no further bids", { skip }, async () => {
  const source = await login("rr-source@test.local");
  const bidder = await login("rr-bidder@test.local");
  const requestId = await openRequest(source);
  const rejected = await call("POST", `/api/rate-relay/requests/${requestId}/bids`, { amountMinor: 19500, currency: "EUR" }, bidder);
  const winner = await call("POST", `/api/rate-relay/requests/${requestId}/bids`, { amountMinor: 18000, currency: "EUR" }, bidder);
  assert.equal((winner.body as any).eligible, true, JSON.stringify(winner.body));

  // Only the source agency may lock, and only to an eligible bid.
  const notEligible = await call("POST", `/api/rate-relay/requests/${requestId}/lock`, { bidId: (rejected.body as any).id }, source);
  assert.equal(notEligible.status, 409, JSON.stringify(notEligible.body));
  assert.equal((notEligible.body as any).error, "BID_NOT_ELIGIBLE");
  const foreignLock = await call("POST", `/api/rate-relay/requests/${requestId}/lock`, { bidId: (winner.body as any).id }, bidder);
  assert.equal(foreignLock.status, 404, JSON.stringify(foreignLock.body));

  const locked = await call("POST", `/api/rate-relay/requests/${requestId}/lock`, { bidId: (winner.body as any).id }, source);
  assert.equal(locked.status, 200, JSON.stringify(locked.body));
  assert.deepEqual(locked.body, { status: "locked" }, "the lock response names no winner identity");

  const again = await call("POST", `/api/rate-relay/requests/${requestId}/lock`, { bidId: (winner.body as any).id }, source);
  assert.equal(again.status, 409, JSON.stringify(again.body));

  const late = await call("POST", `/api/rate-relay/requests/${requestId}/bids`, { amountMinor: 17000, currency: "EUR" }, bidder);
  assert.equal(late.status, 409, JSON.stringify(late.body));
  assert.equal((late.body as any).error, "REQUEST_LOCKED");

  // S1-134: the buyer-facing record cannot change after the lock.
  await assert.rejects(
    () => pool.query("UPDATE rate_relay_requests SET buyer_total = 1 WHERE id = $1", [requestId]),
    /buyer record is locked/);
  const row = (await pool.query("SELECT buyer_total, booking_no, booking_id FROM rate_relay_requests WHERE id = $1", [requestId])).rows[0];
  assert.equal(Number(row.buyer_total), 200, "sale price unchanged");
  assert.equal(row.booking_no, "B4B-RR2", "booking number unchanged");
  assert.equal(row.booking_id, ids.booking, "booking id unchanged");
  // The booking row itself is untouched by the lock.
  const booking = (await pool.query("SELECT total, booking_no FROM bookings WHERE id = $1", [ids.booking])).rows[0];
  assert.equal(Number(booking.total), 200);
  assert.equal(booking.booking_no, "B4B-RR2");
});

test("RR-S1-05b the pool is tenant-scoped: another DMC sees an open request, the source agency does not", { skip }, async () => {
  const source = await login("rr-source@test.local");
  const bidder = await login("rr-bidder@test.local");
  await openRequest(source);

  const mine = await call("GET", "/api/rate-relay/requests", undefined, source);
  assert.equal(mine.status, 200, JSON.stringify(mine.body));
  assert.equal((mine.body as any).items.length, 0, "the source agency does not see its own offer in the pool");

  const theirs = await call("GET", "/api/rate-relay/requests", undefined, bidder);
  assert.equal((theirs.body as any).items.length, 1);
});

test("RR-S1-02b a booking total with cents opens at the exact minor amount (no float drift)", { skip }, async () => {
  const source = await login("rr-source@test.local");
  // 1.15 * 100 = 114.99999999999999 and 4.35 * 100 = 434.99999999999994 in floating point, so a float
  // conversion would fail Number.isSafeInteger and return 422 INVALID_CURRENT_COST.
  for (const [total, expectedMinor] of [["1.15", 115], ["4.35", 435]] as const) {
    await pool.query("UPDATE bookings SET total = $1 WHERE id = $2", [total, ids.booking]);
    const r = await call("POST", "/api/rate-relay/requests", { bookingId: ids.booking }, source);
    assert.equal(r.status, 201, `${total}: ${JSON.stringify(r.body)}`);
    const row = (await pool.query(
      "SELECT current_cost_minor FROM rate_relay_requests WHERE id = $1", [(r.body as any).id])).rows[0];
    assert.equal(Number(row.current_cost_minor), expectedMinor, `${total} must store ${expectedMinor} minor units`);
    await pool.query("DELETE FROM rate_relay_requests WHERE id = $1", [(r.body as any).id]);
  }
});

test("RR-S1-07b the lock takes only the lowest eligible bid; a higher bid is refused", { skip }, async () => {
  const source = await login("rr-source@test.local");
  const bidder = await login("rr-bidder@test.local");
  const requestId = await openRequest(source);
  // 200.00 EUR current cost, USD 10 advantage = 9.00 EUR: 180.00 is eligible, then 170.00 is 10.00 below it.
  const higher = await call("POST", `/api/rate-relay/requests/${requestId}/bids`, { amountMinor: 18000, currency: "EUR" }, bidder);
  assert.equal((higher.body as any).eligible, true, JSON.stringify(higher.body));
  const lower = await call("POST", `/api/rate-relay/requests/${requestId}/bids`, { amountMinor: 17000, currency: "EUR" }, bidder);
  assert.equal((lower.body as any).eligible, true, JSON.stringify(lower.body));

  // Locking the higher eligible bid is refused: the spec wants the lowest comparable valid total cost.
  const wrong = await call("POST", `/api/rate-relay/requests/${requestId}/lock`, { bidId: (higher.body as any).id }, source);
  assert.equal(wrong.status, 409, JSON.stringify(wrong.body));
  assert.equal((wrong.body as any).error, "NOT_LOWEST");

  const row = (await pool.query("SELECT status, winner_bid_id FROM rate_relay_requests WHERE id = $1", [requestId])).rows[0];
  assert.equal(row.status, "open", "a refused lock leaves the request open");
  assert.equal(row.winner_bid_id, null);

  const right = await call("POST", `/api/rate-relay/requests/${requestId}/lock`, { bidId: (lower.body as any).id }, source);
  assert.equal(right.status, 200, JSON.stringify(right.body));
  const locked = (await pool.query("SELECT status, winner_bid_id FROM rate_relay_requests WHERE id = $1", [requestId])).rows[0];
  assert.equal(locked.status, "awarded");
  assert.equal(locked.winner_bid_id, (lower.body as any).id, "the lowest eligible bid wins");
});

test("RR-S1-02c a bid precision that differs from the currency's canonical digits is rejected", { skip }, async () => {
  const source = await login("rr-source@test.local");
  const bidder = await login("rr-bidder@test.local");
  const requestId = await openRequest(source);

  // EUR has 2 minor units; claiming 3 would inflate the converted value and skew eligibility.
  const bad = await call("POST", `/api/rate-relay/requests/${requestId}/bids`,
    { amountMinor: 190000, currency: "EUR", digits: 3 }, bidder);
  assert.equal(bad.status, 400, JSON.stringify(bad.body));
  assert.equal((bad.body as any).error, "INVALID_BID_AMOUNT");
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM rate_relay_bids WHERE request_id = $1", [requestId])).rows[0].n, 0);

  // The canonical precision (explicit or omitted) is accepted.
  const explicit = await call("POST", `/api/rate-relay/requests/${requestId}/bids`,
    { amountMinor: 19000, currency: "EUR", digits: 2 }, bidder);
  assert.equal(explicit.status, 201, JSON.stringify(explicit.body));
  assert.equal((explicit.body as any).eligible, true);
  const implicit = await call("POST", `/api/rate-relay/requests/${requestId}/bids`,
    { amountMinor: 18000, currency: "EUR" }, bidder);
  assert.equal(implicit.status, 201, JSON.stringify(implicit.body));
});
