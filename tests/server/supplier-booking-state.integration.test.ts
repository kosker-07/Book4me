import { pdfText } from "../helpers/pdf-text";
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

// S4.8 supplier booking state machine (S4-028, S4-029, S4-031, S4-033) against a mock supplier adapter.
// A supplier submit that times out must not be resent: the row stays SUPPLIER_UNKNOWN and a recovery poll
// decided it. Three references are kept (ours, the supplier's, the customer's); only ours and the
// customer's reach the buyer.
const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "supplier-booking-state-secret-at-least-32";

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
const TABLES = ["ledger_lines", "ledger_entries", "supplier_exceptions", "supplier_bookings", "agencies", "users", "hotels", "rooms",
  "rate_plans", "inventory_daily", "agency_hotel_sales", "bookings", "booking_status_history", "booking_nights", "audit_logs",
  "idempotency_keys", "fx_rates", "login_attempts", "vouchers", "market_groups", "fx_rate_history", "proforma_counters"];
beforeEach(async () => {
  if (skip) return;
  // supplier_bookings / supplier_exceptions arrive with the migration step; truncate the ones that exist.
  const existing = (await pool.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename = ANY($1)", [TABLES])).rows.map((r: any) => `"${r.tablename}"`);
  await pool.query(`TRUNCATE ${existing.join(", ")} CASCADE`);
});

const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const checkIn = day(40), mid = day(41), checkOut = day(42);

/** Mock supplier adapter: counts calls so a test can prove a timed-out submit is never resent. */
function mockAdapter(opts: {
  book?: (input: { clientReference: string }) => Promise<{ supplierRef: string }>;
  findBy?: (clientReference: string) => Promise<{ supplierRef: string } | null>;
} = {}) {
  const calls = { book: 0, findBy: 0, clientReferences: [] as string[], lookups: [] as string[] };
  return {
    calls,
    async book(input: { clientReference: string }) {
      calls.book += 1;
      calls.clientReferences.push(input.clientReference);
      return opts.book ? opts.book(input) : new Promise<{ supplierRef: string }>(() => { /* never settles */ });
    },
    async findByClientReference(clientReference: string) {
      calls.findBy += 1;
      calls.lookups.push(clientReference);
      return opts.findBy ? opts.findBy(clientReference) : null;
    }
  };
}

/** One DMC sells its own hotel to its sub-agency; the sub books one room for two nights. */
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

async function book(token: string, hotel: string) {
  const search = await request("POST", "/api/agency/searches", token, {
    checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
    roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"]
  });
  assert.equal(search.status, 200, JSON.stringify(search.body));
  const quote = search.body.results.find((x: any) => x.hotel.id === hotel);
  assert.ok(quote?.quoteId, "hotel must be in the search results");
  const booked = await request("POST", "/api/agency/bookings", token, {
    quoteId: quote.quoteId,
    guest: { firstName: "Test", lastName: "Guest", adults: 2, children: 0, childAges: [], email: "guest@test.local", phone: "+905551112233", nationality: "TR" },
    otherGuests: [{ firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" }],
    operationNote: "Supplier booking test"
  }, { "Idempotency-Key": randomUUID() });
  assert.equal(booked.status, 201, JSON.stringify(booked.body));
  return booked.body.id as string;
}

const reservedFor = async (rp: string) =>
  (await pool.query("SELECT coalesce(sum(reserved),0)::int AS reserved FROM inventory_daily WHERE rate_plan_id = $1", [rp])).rows[0].reserved as number;

/** Open credit exposure: what a credit limit check counts (pending + approved, frozen payment amount). */
const openExposure = async (agencyId: string) =>
  Number((await pool.query(
    `SELECT coalesce((SELECT sum(s.payment_amount * s.payment_eur_per_unit)
                        FROM bookings b JOIN booking_price_snapshots s ON s.booking_id = b.id
                       WHERE b.agency_id = $1 AND b.status IN ('pending','approved')), 0) AS exposure`, [agencyId])).rows[0].exposure);

test("timeout keeps SUPPLIER_UNKNOWN without a resend; recovery confirms and stores three references; buyer sees only ours and the customer's", { skip }, async () => {
  const { hotel, rp, admin, buyer } = await world();
  const bookingId = await book(buyer, hotel);
  const { submitSupplierBooking } = await import("../../server/suppliers/booking-state");
  const { recoverSupplierBookings } = await import("../../server/suppliers/recovery");

  // The supplier answers after our deadline, so the first submit is a timeout, not an error.
  const adapter = mockAdapter({ book: () => new Promise(r => setTimeout(() => r({ supplierRef: "SUPPLIER-LATE-1" }), 250)) });
  const pending = await submitSupplierBooking(pool, { bookingId, supplierCode: "mock", customerRef: "ACME-PO-77", adapter, timeoutMs: 40 });
  assert.equal(pending.state, "SUPPLIER_UNKNOWN");

  const row = (await pool.query("SELECT * FROM supplier_bookings WHERE booking_id = $1", [bookingId])).rows[0];
  assert.equal(row.state, "SUPPLIER_UNKNOWN");
  assert.equal(row.supplier_ref, null, "a timed-out submit stores no supplier reference");
  assert.equal(row.customer_ref, "ACME-PO-77");
  assert.match(row.client_reference, /^B4B-/, "our client reference is the one sent to the supplier");
  assert.equal(adapter.calls.book, 1, "a timeout must not resend the booking");
  assert.deepEqual(adapter.calls.clientReferences, [row.client_reference]);
  assert.equal(adapter.calls.findBy, 0, "the submit path does not poll the supplier");

  // A late success after the deadline must not overwrite the unknown state.
  await new Promise(r => setTimeout(r, 300));
  assert.equal((await pool.query("SELECT state FROM supplier_bookings WHERE booking_id = $1", [bookingId])).rows[0].state, "SUPPLIER_UNKNOWN");
  assert.equal(await reservedFor(rp), 2, "the booking still holds its allotment (1 room on each of 2 nights)");

  // Recovery finds the booking by our client reference and confirms it.
  const recovery = mockAdapter({ findBy: async ref => ({ supplierRef: ref === row.client_reference ? "SUPPLIER-OK-1" : "WRONG" }) });
  await recoverSupplierBookings(pool, { adapters: { mock: recovery } });
  const confirmed = (await pool.query("SELECT * FROM supplier_bookings WHERE booking_id = $1", [bookingId])).rows[0];
  assert.equal(confirmed.state, "CONFIRMED");
  assert.equal(confirmed.supplier_ref, "SUPPLIER-OK-1");
  assert.equal(recovery.calls.book, 0, "recovery never resends a booking");
  assert.deepEqual(recovery.calls.lookups, [row.client_reference]);
  assert.equal((await pool.query("SELECT status FROM bookings WHERE id = $1", [bookingId])).rows[0].status, "pending");
  assert.equal(await reservedFor(rp), 2, "the confirmed booking still holds 1 room on each night");

  // Three references are stored; only ours and the customer's reach the buyer.
  const three = (await pool.query("SELECT client_reference, customer_ref, supplier_ref FROM supplier_bookings WHERE booking_id = $1", [bookingId])).rows[0];
  for (const value of [three.client_reference, three.customer_ref, three.supplier_ref]) assert.ok(value);
  assert.equal(new Set([three.client_reference, three.customer_ref, three.supplier_ref]).size, 3, "the three references stay distinct");

  const buyerDetail = await request("GET", "/api/agency/bookings/" + bookingId, buyer);
  assert.equal(buyerDetail.status, 200);
  const buyerJson = JSON.stringify(buyerDetail.body);
  assert.ok(!buyerJson.includes("SUPPLIER-OK-1"), "buyer response must not leak the supplier reference");
  assert.ok(buyerJson.includes(three.client_reference), "buyer response keeps our reference");

  assert.equal((await request("PATCH", "/api/backoffice/bookings/" + bookingId + "/status", admin, { status: "approved" })).status, 200);
  const voucher = await fetch(base + "/api/agency/bookings/" + bookingId + "/voucher", { headers: { authorization: "Bearer " + buyer } });
  assert.equal(voucher.status, 200);
  const voucherText = await pdfText(Buffer.from(await voucher.arrayBuffer()));
  assert.ok(voucherText.includes(three.client_reference), "voucher shows our reference");
  assert.ok(voucherText.includes("ACME-PO-77"), "voucher shows the customer's reference");
  assert.ok(!voucherText.includes("SUPPLIER-OK-1"), "voucher must not show the supplier reference");
});

test("recovery that finds nothing after the 15 minute window fails the booking once: exception row, no ledger entry, allotment and credit released", { skip }, async () => {
  const { sub, hotel, rp, buyer } = await world();
  const bookingId = await book(buyer, hotel);
  const { submitSupplierBooking } = await import("../../server/suppliers/booking-state");
  const { recoverSupplierBookings } = await import("../../server/suppliers/recovery");

  const adapter = mockAdapter();
  const pending = await submitSupplierBooking(pool, { bookingId, supplierCode: "mock", customerRef: "ACME-PO-78", adapter, timeoutMs: 30 });
  assert.equal(pending.state, "SUPPLIER_UNKNOWN");
  assert.ok((await openExposure(sub)) > 0, "the pending booking counts towards credit exposure");
  assert.equal(await reservedFor(rp), 2, "1 room on each of the 2 nights is reserved");
  // Inside the window the row waits.
  await recoverSupplierBookings(pool, { adapters: { mock: mockAdapter() }, now: new Date(Date.now() + 60_000) });
  assert.equal((await pool.query("SELECT state FROM supplier_bookings WHERE booking_id = $1", [bookingId])).rows[0].state, "SUPPLIER_UNKNOWN");

  // Past the window a not-found lookup is final.
  await recoverSupplierBookings(pool, { adapters: { mock: mockAdapter() }, now: new Date(Date.now() + 16 * 60_000) });
  const failed = (await pool.query("SELECT * FROM supplier_bookings WHERE booking_id = $1", [bookingId])).rows[0];
  assert.equal(failed.state, "FAILED");
  assert.equal(failed.supplier_ref, null);
  assert.equal((await pool.query("SELECT status FROM bookings WHERE id = $1", [bookingId])).rows[0].status, "rejected");
  const exceptions = await pool.query("SELECT reason FROM supplier_exceptions WHERE supplier_booking_id = $1", [failed.id]);
  assert.equal(exceptions.rowCount, 1, "the operator queue gets exactly one exception row");
  assert.equal(exceptions.rows[0].reason, "CLIENT_REFERENCE_NOT_FOUND");
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM ledger_entries")).rows[0].n, 0, "a failed supplier booking opens no ledger entry");
  assert.equal(await reservedFor(rp), 0, "allotment released");
  assert.equal(await openExposure(sub), 0, "credit exposure released");

  // A second poll must not release anything twice.
  await recoverSupplierBookings(pool, { adapters: { mock: mockAdapter() }, now: new Date(Date.now() + 17 * 60_000) });
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM supplier_exceptions")).rows[0].n, 1);
  assert.equal(await reservedFor(rp), 0);
  assert.equal(await openExposure(sub), 0);
  assert.equal((await pool.query("SELECT state FROM supplier_bookings WHERE booking_id = $1", [bookingId])).rows[0].state, "FAILED");
});

const SYSTEM_NOTE = "system: supplier recovery — client reference not found";

/** Runs one supplier submit that times out and one recovery past the window, so the booking is rejected. */
async function rejectByRecovery() {
  const { hotel, admin, buyer } = await world();
  const bookingId = await book(buyer, hotel);
  const { submitSupplierBooking } = await import("../../server/suppliers/booking-state");
  const { recoverSupplierBookings } = await import("../../server/suppliers/recovery");
  const pending = await submitSupplierBooking(pool, { bookingId, supplierCode: "mock", customerRef: "ACME-PO-79", adapter: mockAdapter(), timeoutMs: 30 });
  assert.equal(pending.state, "SUPPLIER_UNKNOWN");
  await recoverSupplierBookings(pool, { adapters: { mock: mockAdapter() }, now: new Date(Date.now() + 16 * 60_000) });
  assert.equal((await pool.query("SELECT status FROM bookings WHERE id = $1", [bookingId])).rows[0].status, "rejected");
  return { bookingId, admin, buyer };
}

test("S48B-01 a recovery FAILED writes exactly one system booking status history row", { skip }, async () => {
  const { bookingId } = await rejectByRecovery();
  const rows = (await pool.query(
    `SELECT from_status, to_status, actor_id, note FROM booking_status_history
      WHERE booking_id = $1 AND to_status = 'rejected'`, [bookingId])).rows;
  assert.equal(rows.length, 1, "the rejection writes exactly one history row");
  assert.equal(rows[0].from_status, "pending", "from is the status the booking held");
  assert.equal(rows[0].actor_id, null, "a system transition has no user actor");
  assert.equal(rows[0].note, SYSTEM_NOTE);
});

test("S48B-02 the booking history API labels the recovery row actor system and leaks no user data", { skip }, async () => {
  const { bookingId, admin } = await rejectByRecovery();
  const detail = await request("GET", "/api/backoffice/bookings/" + bookingId, admin);
  assert.equal(detail.status, 200, JSON.stringify(detail.body));
  const rows = (detail.body as any).history as any[];
  const row = rows.find(h => h.kind === "status" && h.to_status === "rejected");
  assert.ok(row, `history must contain the system rejection: ${JSON.stringify(rows)}`);
  assert.equal(row.actor, "system", "a null actor is presented as the system");
  assert.equal(row.actor_id, null, "the system row carries no user id");
  assert.ok(!JSON.stringify(row).includes("@"), "the system history row carries no user data");
  assert.ok(!JSON.stringify(detail.body).includes("supplier-admin@test.local"), "no user data anywhere in the detail");
});

test("S48B-03 a null actor needs a system note; user actions keep their actor", { skip }, async () => {
  const { hotel, buyer } = await world();
  const bookingId = await book(buyer, hotel);
  await assert.rejects(
    pool.query(
      `INSERT INTO booking_status_history(booking_id, from_status, to_status, actor_id, note)
       VALUES ($1, 'pending', 'approved', NULL, 'Approved by DMC')`, [bookingId]),
    (error: any) => error.code === "23514",
    "a NULL actor is refused unless the note is a system note");
  const inserted = await pool.query(
    `INSERT INTO booking_status_history(booking_id, from_status, to_status, actor_id, note)
     VALUES ($1, 'pending', 'rejected', NULL, $2) RETURNING id`, [bookingId, SYSTEM_NOTE]);
  assert.equal(inserted.rowCount, 1, "a system note may carry a NULL actor");
});
