import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { VALID_TERMS } from "./fixtures/rate-plan-terms";

// S4-005: a booking whose supplier price changed since the quote is never made without confirmation, and a
// failed supplier booking is not left open on our side (no orphan: allotment and credit released).
//
// Already pinned on base by other IDs: booking 14b (search quote) and nationality N12 (FX) for the 409
// PRICE_CHANGED refusal, supplier-booking-state :174 for the timeout -> recovery-fail release. This file fills
// the four gaps named in the #633 coverage map.
const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "s4-005-price-change-secret-at-least-32";

let pool: any, server: Server, base: string;
let hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;
const PW = "integration-password-1";

async function request(method: string, path: string, token: string, body?: unknown, headers: Record<string, string> = {}) {
  const r = await fetch(base + path, { method, headers: { authorization: "Bearer " + token, "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const type = r.headers.get("content-type") ?? "";
  return { status: r.status, body: type.includes("json") ? await r.json() as any : null };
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

const TABLES = ["ledger_lines", "ledger_entries", "supplier_booking_events", "supplier_exceptions", "supplier_bookings",
  "agencies", "users", "hotels", "rooms", "rate_plans", "inventory_daily", "agency_hotel_sales", "bookings",
  "booking_status_history", "booking_nights", "booking_price_snapshots", "audit_logs", "idempotency_keys", "fx_rates",
  "login_attempts", "vouchers", "market_groups", "fx_rate_history", "proforma_counters"];
beforeEach(async () => {
  if (skip) return;
  const existing = (await pool.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename = ANY($1)", [TABLES]))
    .rows.map((r: any) => `"${r.tablename}"`);
  await pool.query(`TRUNCATE ${existing.join(", ")} CASCADE`);
});

const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const checkIn = day(40), mid = day(41), checkOut = day(42);
const STAY = {
  checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
  roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"]
};
const GUEST = { firstName: "Test", lastName: "Guest", adults: 2, children: 0, childAges: [], email: "guest@test.local", phone: "+905551112233", nationality: "TR" };
const OTHER_GUESTS = [{ firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" }];

/** One DMC sells its own hotel to its sub-agency; the sub books one room for two nights at net 100 a night. */
async function world() {
  const id = () => randomUUID();
  const master = id(), sub = id(), hotel = id(), room = id(), rp = id();
  await pool.query("INSERT INTO agencies(id,name,type) VALUES ($1,'Supplier Master','master'),($2,'Supplier Sub','sub')", [master, sub]);
  await pool.query("UPDATE agencies SET parent_agency_id = $1 WHERE id = $2", [master, sub]);
  const adminId = id(), buyerId = id();
  await pool.query("INSERT INTO users(id,email,password_hash,role) VALUES ($1,'supplier-admin@test.local',$2,'system_admin')", [adminId, hashPassword(PW)]);
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,'supplier-buyer@test.local',$2,'sub_agency',$3)", [buyerId, hashPassword(PW), sub]);
  const admin = issueSession({ sub: adminId, role: "system_admin", agencyId: null, ver: 0 }, process.env.SESSION_SECRET!);
  const buyer = issueSession({ sub: buyerId, role: "sub_agency", agencyId: sub, ver: 0 }, process.env.SESSION_SECRET!);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Supplier Hotel','Antalya','active')", [hotel, master]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Double')", [room, hotel]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
    [rp, room, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,5),($1,$3,100,5)", [rp, checkIn, mid]);
  assert.equal((await request("POST", "/api/admin/publications", admin, { ratePlanId: rp, agencyId: sub, markupType: "percent", markupValue: 10 })).status, 201);
  return { master, sub, hotel, rp, admin, buyer };
}

/** A signed quote for the only hotel in the world. Signs nothing else, so a later price update is invisible to it. */
async function quote(token: string, hotel: string) {
  const search = await request("POST", "/api/agency/searches", token, STAY);
  assert.equal(search.status, 200, JSON.stringify(search.body));
  const hit = search.body.results.find((x: any) => x.hotel.id === hotel);
  assert.ok(hit?.quoteId, "hotel must be in the search results");
  return hit as { quoteId: string; total: string };
}

async function book(token: string, quoteId: string, extra: Record<string, unknown> = {}) {
  return request("POST", "/api/agency/bookings", token, {
    quoteId, guest: GUEST, otherGuests: OTHER_GUESTS, operationNote: "S4-005 test", ...extra
  }, { "Idempotency-Key": randomUUID() });
}

const count = async (table: string) => (await pool.query(`SELECT count(*)::int AS c FROM ${table}`)).rows[0].c as number;
const reservedFor = async (rp: string) =>
  (await pool.query("SELECT coalesce(sum(reserved),0)::int AS reserved FROM inventory_daily WHERE rate_plan_id = $1", [rp])).rows[0].reserved as number;

const netPrices = async (bookingId: string) =>
  (await pool.query("SELECT stay_date::text AS d, net_price::text AS net FROM booking_nights WHERE booking_id = $1 ORDER BY stay_date", [bookingId])).rows;

/** Open credit exposure: what a credit limit check counts (pending + approved, frozen payment amount). */
const openExposure = async (agencyId: string) =>
  Number((await pool.query(
    `SELECT coalesce((SELECT sum(s.payment_amount * s.payment_eur_per_unit)
                        FROM bookings b JOIN booking_price_snapshots s ON s.booking_id = b.id
                       WHERE b.agency_id = $1 AND b.status IN ('pending','approved')), 0) AS exposure`, [agencyId])).rows[0].exposure);

// ---------------------------------------------------------------- clause 1: price change needs confirmation
test("S4-005a a draft quote whose price rose is refused with 409 PRICE_CHANGED and leaves no draft row", { skip }, async () => {
  const { hotel, rp, buyer } = await world();

  // Control: at the quoted price the same draft request succeeds, so the 409 below is the price guard.
  const atQuote = await book(buyer, (await quote(buyer, hotel)).quoteId, { draft: true });
  assert.equal(atQuote.status, 201, JSON.stringify(atQuote.body));
  assert.equal(atQuote.body.status, "draft");
  assert.equal(await count("bookings"), 1);

  const stale = await quote(buyer, hotel);
  await pool.query("UPDATE inventory_daily SET price = 101 WHERE rate_plan_id = $1", [rp]);
  const refused = await book(buyer, stale.quoteId, { draft: true });
  assert.equal(refused.status, 409, JSON.stringify(refused.body));
  assert.equal(refused.body.error, "PRICE_CHANGED");
  assert.equal(await count("bookings"), 1, "the refused draft must not leave a second booking row");
  assert.equal(await reservedFor(rp), 0, "a draft holds no allotment, and the refusal releases none");
});

test("S4-005b an awaiting-credit-approval quote whose price rose is refused with 409 PRICE_CHANGED and leaves no orphan", { skip }, async () => {
  const { sub, hotel, rp, buyer } = await world();
  await pool.query("UPDATE agencies SET credit_limit_eur = 1 WHERE id = $1", [sub]); // every booking goes to approval

  // Control: unchanged price still books, into awaiting_credit_approval.
  const atQuote = await book(buyer, (await quote(buyer, hotel)).quoteId);
  assert.equal(atQuote.status, 201, JSON.stringify(atQuote.body));
  assert.equal(atQuote.body.status, "awaiting_credit_approval");
  // The approval queue does not count towards exposure (only pending + approved do), and holds no allotment.
  const exposureBefore = await openExposure(sub);
  assert.equal(exposureBefore, 0);

  const stale = await quote(buyer, hotel);
  await pool.query("UPDATE inventory_daily SET price = 101 WHERE rate_plan_id = $1", [rp]);
  const refused = await book(buyer, stale.quoteId);
  assert.equal(refused.status, 409, JSON.stringify(refused.body));
  assert.equal(refused.body.error, "PRICE_CHANGED");
  assert.equal(await count("bookings"), 1, "no orphan booking row from the refused request");
  assert.equal(await reservedFor(rp), 0, "the approval queue holds no allotment");
  assert.equal(await openExposure(sub), exposureBefore, "the refusal adds no credit exposure");
});

test("S4-005c after the refusal a fresh quote books at the new price, not the stale one", { skip }, async () => {
  const { hotel, rp, buyer } = await world();
  const stale = await quote(buyer, hotel);
  assert.equal(stale.total, "220.00", "two nights at net 100 plus 10% markup");

  await pool.query("UPDATE inventory_daily SET price = 101 WHERE rate_plan_id = $1", [rp]);
  const refused = await book(buyer, stale.quoteId);
  assert.equal(refused.status, 409, JSON.stringify(refused.body));
  assert.equal(refused.body.error, "PRICE_CHANGED");
  assert.equal(await count("bookings"), 0, "the refused request writes no booking");
  assert.equal(await reservedFor(rp), 0, "the refused request reserves nothing");

  // The customer re-quotes and confirms: the booking is made at the price they now see.
  const fresh = await quote(buyer, hotel);
  assert.equal(fresh.total, "222.20", "two nights at the new net 101 plus 10% markup");
  const booked = await book(buyer, fresh.quoteId);
  assert.equal(booked.status, 201, JSON.stringify(booked.body));
  assert.equal(booked.body.total, "222.20", "the booking keeps the fresh quote's price");
  assert.equal((await pool.query("SELECT quoted_total::text AS t FROM bookings WHERE id = $1", [booked.body.id])).rows[0].t, "222.20");
  assert.deepEqual((await netPrices(booked.body.id)).map(n => n.net), ["101.00", "101.00"], "the nights are priced at the new net, not the stale one");
  assert.equal(await reservedFor(rp), 2, "the confirmed booking holds 1 room on each of the 2 nights");
});

// ---------------------------------------------------------------- clause 2: a failed supplier booking leaves no open booking
test("S4-005d an immediate supplier error is settled by recovery: rejected booking, allotment and credit released", { skip }, async () => {
  const { sub, hotel, rp, buyer } = await world();
  const bookingId = (await book(buyer, (await quote(buyer, hotel)).quoteId)).body.id as string;
  const { submitSupplierBooking } = await import("../../server/suppliers/booking-state");
  const { recoverSupplierBookings } = await import("../../server/suppliers/recovery");

  const exposureBefore = await openExposure(sub);
  assert.ok(exposureBefore > 0, "a fresh pending booking counts towards credit exposure");
  assert.equal(await reservedFor(rp), 2);

  // A transport error (not a timeout) on submit: the outcome is unknown, so the booking is never resent.
  const calls = { book: 0, findBy: 0 };
  const failing = {
    async book() { calls.book += 1; throw new Error("ECONNRESET"); },
    async findByClientReference() { calls.findBy += 1; return null; }
  };
  const pending = await submitSupplierBooking(pool, { bookingId, supplierCode: "mock", customerRef: "ACME-PO-80", adapter: failing, timeoutMs: 1_000 });
  assert.equal(pending.state, "SUPPLIER_UNKNOWN");
  assert.equal(calls.book, 1, "an errored submit is never resent");
  assert.equal(calls.findBy, 0, "the submit path does not poll the supplier");
  const events = (await pool.query(
    "SELECT from_state, to_state, reason FROM supplier_booking_events WHERE supplier_booking_id = $1 ORDER BY id", [pending.id])).rows;
  assert.deepEqual(events.map(e => [e.from_state, e.to_state]), [[null, "SUPPLIER_CONFIRMING"], ["SUPPLIER_CONFIRMING", "SUPPLIER_UNKNOWN"]]);
  assert.equal(events[1].reason, "SUPPLIER_ERROR", "an error is recorded apart from SUPPLIER_TIMEOUT");
  assert.equal((await pool.query("SELECT status FROM bookings WHERE id = $1", [bookingId])).rows[0].status, "pending",
    "while the outcome is unknown the booking stays open and its stock is held");

  // Inside the window nothing is failed yet.
  await recoverSupplierBookings(pool, { adapters: { mock: failing }, now: new Date(Date.now() + 60_000) });
  assert.equal((await pool.query("SELECT state FROM supplier_bookings WHERE id = $1", [pending.id])).rows[0].state, "SUPPLIER_UNKNOWN");

  // Past the window a not-found lookup is final: the booking is rejected and nothing stays open.
  await recoverSupplierBookings(pool, { adapters: { mock: failing }, now: new Date(Date.now() + 16 * 60_000) });
  const failed = (await pool.query("SELECT state, supplier_ref FROM supplier_bookings WHERE id = $1", [pending.id])).rows[0];
  assert.equal(failed.state, "FAILED");
  assert.equal(failed.supplier_ref, null);
  assert.equal((await pool.query("SELECT status FROM bookings WHERE id = $1", [bookingId])).rows[0].status, "rejected");
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM supplier_exceptions WHERE supplier_booking_id = $1", [pending.id])).rows[0].n, 1,
    "the operator queue gets exactly one exception");
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM ledger_entries")).rows[0].n, 0, "a failed supplier booking opens no ledger entry");
  assert.equal(await reservedFor(rp), 0, "allotment released after the failure");
  assert.equal(await openExposure(sub), 0, "credit exposure released after the failure");
});
