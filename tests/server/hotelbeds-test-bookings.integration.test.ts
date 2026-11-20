// S4-050 (#285 step 1) — operator-only Hotelbeds TEST bookings: book, list, cancel-quote, cancel, 24 h auto-cancel.
// Tests first (R7): the implementation lands in #285 step 2. CI never calls Hotelbeds: the client is mocked.
//
// Contract the implementation must satisfy:
//   router  server/suppliers/hotelbeds/test-booking-routes.ts, mounted in server/app.ts after the smoke router
//   store   table supplier_test_bookings (one row per opened test booking)
//   job     server/suppliers/hotelbeds/test-bookings.ts
//             runHotelbedsTestBookingAutoCancel({ client, now }) ->
//               { checked: number, cancelled: number }   // cancels CONFIRMED rows older than 24 h
//   client  the existing setHotelbedsClientForTests override in smoke-routes.ts is reused (no real HTTP).
//
//   POST /api/operator/suppliers/hotelbeds/test-bookings            -> 201 { testBooking }
//   GET  /api/operator/suppliers/hotelbeds/test-bookings            -> 200 { testBookings } (open = CONFIRMED)
//   GET  /api/operator/suppliers/hotelbeds/test-bookings/:id/cancel-quote -> 200 { fee, free }
//   POST /api/operator/suppliers/hotelbeds/test-bookings/:id/cancel -> 200 { testBooking } state CANCELLED
//
//   TestBooking = { id, clientReference: "B4B-TEST-<unix seconds>", reference, state, hotel, rate,
//                   rateComments, cancellationPolicy, createdAt (ISO) }
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { issueSession } from "../../server/security";
import { setHotelbedsClientForTests } from "../../server/suppliers/hotelbeds/smoke-routes";
import { HotelbedsError, type HotelbedsClient } from "../../server/suppliers/hotelbeds/client";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "hotelbeds-test-bookings-integration-secret";
delete process.env.HOTELBEDS_API_KEY;
delete process.env.HOTELBEDS_SECRET;

const BASE = "/api/operator/suppliers/hotelbeds/test-bookings";
const DAY = 86_400_000;

let db: Pool, server: any, base: string;
let operator: string, backOffice: string, agency: string;

type AutoCancel = (options: { client: HotelbedsClient; now: number }) => Promise<{ checked: number; cancelled: number }>;
let autoCancel: AutoCancel | null = null;

const call = async (method: string, token: string | null, path: string, body?: unknown) => {
  const r = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      "x-requested-with": "bed4book",
      ...(token ? { authorization: "Bearer " + token } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const raw = await r.text();
  const json = (r.headers.get("content-type") || "").includes("json");
  return { status: r.status, raw, body: json && raw ? JSON.parse(raw) : null };
};

const PAST = "2020-01-01T00:00:00";
const FUTURE = "2099-01-01T00:00:00";

const rate = (rateKey: string, net: string, extra: Record<string, unknown> = {}) => ({
  rateKey,
  net,
  rateType: "BOOKABLE",
  rateClass: "PUB",
  rateComments: "Breakfast included; free cancellation until 3 days before arrival",
  cancellationPolicies: { cancelPolicy: [{ from: PAST, amount: net, currency: "EUR" }] },
  ...extra,
});

const availabilityOf = (rates: any[]) => ({
  hotels: { hotels: [{ code: 168, name: "Hotel Test Palma", rooms: [{ rates }] }] },
});

/** Cheapest refundable wins: the NRF rate is cheaper but must never be booked. */
const defaultRates = () => [
  rate("nrf-cheap", "10.00", { rateClass: "NRF", cancellationPolicies: {} }),
  rate("ref-1", "95.50"),
];

type FakeCalls = { book: any[]; cancel: string[]; lookup: string[]; availability: number };

const fakeClient = (overrides: Partial<HotelbedsClient> & { rates?: any[] } = {}): { client: HotelbedsClient; calls: FakeCalls } => {
  const { rates, ...rest } = overrides;
  const calls: FakeCalls = { book: [], cancel: [], lookup: [], availability: 0 };
  const client = {
    status: async () => ({ audits: [] }),
    availability: async () => { calls.availability++; return availabilityOf(rates ?? defaultRates()); },
    checkRate: async (rateKey: string) => rate(rateKey, "95.50"),
    book: async (input: any) => {
      calls.book.push(input);
      return { state: "CONFIRMED", reference: "HB-1", clientReference: input.clientReference };
    },
    findByClientReference: async (clientReference: string) => {
      calls.lookup.push(clientReference);
      return { state: "CONFIRMED", reference: "HB-1", clientReference };
    },
    bookingDetail: async () => ({}),
    cancel: async (reference: string) => {
      calls.cancel.push(reference);
      return { state: "CANCELLED", reference, clientReference: "" };
    },
    signatureFor: () => "sig",
    ...rest,
  } as unknown as HotelbedsClient;
  // An overridden book must still land in calls.book: S4-050-7 counts the supplier POSTs.
  if (rest.book) {
    const custom = rest.book as (input: any) => Promise<any>;
    (client as any).book = async (input: any) => { calls.book.push(input); return custom(input); };
  }
  return { client, calls };
};

const auditActions = async () =>
  (await db.query("SELECT action FROM audit_logs WHERE action LIKE 'supplier.hotelbeds.test_booking%' ORDER BY created_at"))
    .rows.map((row: any) => row.action);

before(async () => {
  if (skip) return;
  db = new Pool({ connectionString: url });
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + server.address().port;
  // Module may not exist yet (tests first): the job test reports that, the rest run as 404s.
  try {
    ({ runHotelbedsTestBookingAutoCancel: autoCancel } = await import("../../server/suppliers/hotelbeds/test-bookings"));
  } catch {
    autoCancel = null;
  }
});
after(async () => {
  setHotelbedsClientForTests(null);
  if (skip) return;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.end();
});

beforeEach(async () => {
  if (skip) return;
  setHotelbedsClientForTests(null);
  delete process.env.HOTELBEDS_API_KEY;
  delete process.env.HOTELBEDS_SECRET;
  await db.query("TRUNCATE audit_logs, agencies, users, supplier_connections CASCADE");
  // The store table arrives with #285 step 2; keep it empty so counts are deterministic.
  await db.query(
    "DO $$ BEGIN IF to_regclass('public.supplier_test_bookings') IS NOT NULL THEN EXECUTE 'TRUNCATE supplier_test_bookings'; END IF; END $$",
  );
  await db.query("INSERT INTO supplier_connections(kind, name, status) VALUES ('hotel_api', 'Hotelbeds', 'active')");
  const operatorId = randomUUID(), backOfficeId = randomUUID(), agencyId = randomUUID();
  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'Master','master')", [agencyId]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','system_admin',NULL)", [operatorId, operatorId + "@test.local"]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','back_office',NULL)", [backOfficeId, backOfficeId + "@test.local"]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','master_agency',$3)", [agencyId, agencyId + "@test.local", agencyId]);
  const secret = process.env.SESSION_SECRET!;
  operator = issueSession({ sub: operatorId, role: "system_admin", agencyId: null, ver: 0 }, secret);
  backOffice = issueSession({ sub: backOfficeId, role: "back_office", agencyId: null, ver: 0 }, secret);
  agency = issueSession({ sub: agencyId, role: "master_agency", agencyId, ver: 0 }, secret);
});

const openBooking = async (client: HotelbedsClient) => {
  setHotelbedsClientForTests(() => client);
  const created = await call("POST", operator, BASE);
  assert.equal(created.status, 201, `create failed: ${created.raw}`);
  return created.body.testBooking;
};

test("S4-050-1 a test booking opens CONFIRMED with a B4B-TEST clientReference and full rate detail", { skip }, async () => {
  const { client, calls } = fakeClient();
  const booking = await openBooking(client);

  assert.equal(booking.state, "CONFIRMED");
  assert.equal(booking.reference, "HB-1");
  assert.match(booking.clientReference, /^B4B-TEST-\d{10}$/);
  assert.equal(calls.book.length, 1);
  assert.equal(calls.book[0].clientReference, booking.clientReference);
  assert.equal(calls.book[0].rateKey, "ref-1");
  assert.equal(calls.book[0].rateType, "BOOKABLE");
  assert.equal(calls.availability, 1);

  assert.equal(booking.hotel.code, 168);
  assert.equal(booking.hotel.name, "Hotel Test Palma");
  assert.equal(booking.rate.rateKey, "ref-1");
  assert.equal(booking.rate.net, "95.50");
  assert.match(String(booking.rateComments), /free cancellation/i);
  assert.equal(booking.cancellationPolicy.length, 1);
  assert.equal(booking.cancellationPolicy[0].amount, "95.50");
  assert.ok(!Number.isNaN(Date.parse(booking.createdAt)));
});

test("S4-050-2 the list returns the open test bookings with refs, state, policy and created_at", { skip }, async () => {
  const { client } = fakeClient();
  const booking = await openBooking(client);

  const listed = await call("GET", operator, BASE);
  assert.equal(listed.status, 200, `list failed: ${listed.raw}`);
  const rows: any[] = listed.body.testBookings;
  assert.ok(Array.isArray(rows));
  const mine = rows.find((row) => row.id === booking.id);
  assert.ok(mine, "the booking just opened must be listed");
  assert.equal(mine.reference, "HB-1");
  assert.equal(mine.clientReference, booking.clientReference);
  assert.equal(mine.state, "CONFIRMED");
  assert.ok(mine.rateComments);
  assert.ok(Array.isArray(mine.cancellationPolicy) && mine.cancellationPolicy.length === 1);
  assert.ok(!Number.isNaN(Date.parse(mine.createdAt)));
  // Only open bookings are listed.
  assert.ok(rows.every((row) => row.state === "CONFIRMED"));
});

test("S4-050-3 the cancel quote charges the applicable policy and is free before the deadline", { skip }, async () => {
  const { client } = fakeClient();
  const booking = await openBooking(client);

  const charged = await call("GET", operator, `${BASE}/${booking.id}/cancel-quote`);
  assert.equal(charged.status, 200, `quote failed: ${charged.raw}`);
  assert.equal(charged.body.free, false);
  assert.equal(charged.body.fee.amount, "95.50");

  const freeClient = fakeClient({
    rates: [rate("ref-free", "120.00", {
      cancellationPolicies: { cancelPolicy: [{ from: FUTURE, amount: "120.00", currency: "EUR" }] },
    })],
  });
  const freeBooking = await openBooking(freeClient.client);
  const free = await call("GET", operator, `${BASE}/${freeBooking.id}/cancel-quote`);
  assert.equal(free.status, 200, `quote failed: ${free.raw}`);
  assert.equal(free.body.free, true);
  assert.equal(free.body.fee.amount, "0.00");
});

test("S4-050-4 cancelling calls the supplier once, marks the booking CANCELLED and leaves the list", { skip }, async () => {
  const { client, calls } = fakeClient();
  const booking = await openBooking(client);

  const cancelled = await call("POST", operator, `${BASE}/${booking.id}/cancel`);
  assert.equal(cancelled.status, 200, `cancel failed: ${cancelled.raw}`);
  assert.equal(cancelled.body.testBooking.state, "CANCELLED");
  assert.equal(cancelled.body.testBooking.reference, "HB-1");
  assert.deepEqual(calls.cancel, ["HB-1"]);

  const listed = await call("GET", operator, BASE);
  assert.equal(listed.status, 200);
  assert.ok(!(listed.body.testBookings as any[]).some((row) => row.id === booking.id), "a cancelled booking is not open");
});

test("S4-050-5 the job cancels test bookings older than 24 h and leaves fresh ones alone", { skip }, async () => {
  assert.ok(autoCancel, "server/suppliers/hotelbeds/test-bookings.ts must export runHotelbedsTestBookingAutoCancel");
  const { client, calls } = fakeClient();
  const booking = await openBooking(client);

  const fresh = await autoCancel!({ client, now: Date.now() });
  assert.ok(fresh.checked >= 1);
  assert.equal(fresh.cancelled, 0);
  assert.deepEqual(calls.cancel, []);

  const late = await autoCancel!({ client, now: Date.now() + 25 * 60 * 60 * 1000 });
  assert.equal(late.cancelled, 1, "exactly the one expired booking is cancelled");
  assert.deepEqual(calls.cancel, ["HB-1"]);

  const listed = await call("GET", operator, BASE);
  assert.ok(!(listed.body.testBookings as any[]).some((row) => row.id === booking.id));
  assert.ok((await auditActions()).includes("supplier.hotelbeds.test_booking.auto_cancel"));
});

test("S4-050-6 a non-refundable rate is refused and never booked", { skip }, async () => {
  const { client, calls } = fakeClient({
    rates: [rate("nrf-1", "10.00", { rateClass: "NRF", cancellationPolicies: {} })],
  });
  setHotelbedsClientForTests(() => client);

  const refused = await call("POST", operator, BASE);
  assert.equal(refused.status, 502, `refusal failed: ${refused.raw}`);
  assert.equal(refused.body.error, "NO_REFUNDABLE_RATE");
  assert.equal(calls.book.length, 0);
});

test("S4-050-11 a NOR rate with cancellation policies is refundable and beats a dearer PUB rate", { skip }, async () => {
  const { client, calls } = fakeClient({
    rates: [
      rate("nor-cheap", "80.00", { rateClass: "NOR" }),
      rate("pub-dear", "95.50"),
    ],
  });
  const booking = await openBooking(client);

  assert.equal(calls.book.length, 1);
  assert.equal(calls.book[0].rateKey, "nor-cheap");
  assert.equal(booking.rate.rateKey, "nor-cheap");
  assert.equal(booking.rate.rateClass, "NOR");
  assert.equal(booking.cancellationPolicy.length, 1, "the NOR rate's policy is stored");
});

test("S4-050-7 a timed-out booking is resolved by clientReference and never resent", { skip }, async () => {
  const { client, calls } = fakeClient({
    book: async (input: any) => ({ state: "SUPPLIER_UNKNOWN", reference: null, clientReference: input.clientReference }),
    findByClientReference: async (clientReference: string) => {
      calls.lookup.push(clientReference);
      return { state: "CONFIRMED", reference: "HB-9", clientReference };
    },
  });
  const booking = await openBooking(client);

  assert.equal(calls.book.length, 1, "the booking POST must happen exactly once");
  assert.deepEqual(calls.lookup, [booking.clientReference]);
  assert.equal(booking.reference, "HB-9");
  assert.equal(booking.state, "CONFIRMED");
});

test("S4-050-8 every action is audited", { skip }, async () => {
  const { client } = fakeClient();
  const booking = await openBooking(client);
  assert.equal((await call("GET", operator, `${BASE}/${booking.id}/cancel-quote`)).status, 200);
  assert.equal((await call("POST", operator, `${BASE}/${booking.id}/cancel`)).status, 200);

  const actions = await auditActions();
  for (const expected of [
    "supplier.hotelbeds.test_booking.create",
    "supplier.hotelbeds.test_booking.cancel_quote",
    "supplier.hotelbeds.test_booking.cancel",
  ]) {
    assert.ok(actions.includes(expected), `missing audit action ${expected} (got ${actions.join(", ")})`);
  }
  const rows = (await db.query("SELECT entity_type, after FROM audit_logs WHERE action = 'supplier.hotelbeds.test_booking.create'")).rows;
  assert.equal(rows[0].entity_type, "supplier");
  assert.equal(rows[0].after.testBooking.reference, "HB-1");
});

test("S4-050-9 the endpoints do not exist for non-operators", { skip }, async () => {
  setHotelbedsClientForTests(() => fakeClient().client);
  for (const token of [backOffice, agency]) {
    for (const [method, path] of [["POST", BASE], ["GET", BASE], ["GET", `${BASE}/any/cancel-quote`], ["POST", `${BASE}/any/cancel`]] as const) {
      const result = await call(method, token, path);
      assert.equal(result.status, 404, `${method} ${path} must be 404 for a non-operator`);
      assert.equal(result.body?.error, "NOT_FOUND", `${method} ${path} answered ${result.status}`);
    }
  }
  const anonymous = await call("POST", null, BASE);
  assert.equal(anonymous.status, 401);
  assert.deepEqual(await auditActions(), []);
});

test("S4-050-10 a supplier failure is a 502 with the mapped code", { skip }, async () => {
  const { client } = fakeClient({
    book: async () => { throw new HotelbedsError("UNAVAILABLE", "book", "private supplier text", 500); },
  });
  setHotelbedsClientForTests(() => client);

  const failed = await call("POST", operator, BASE);
  assert.equal(failed.status, 502, `failure path: ${failed.raw}`);
  assert.equal(failed.body.error, "SUPPLIER_ERROR");
  assert.equal(failed.body.code, "UNAVAILABLE");
  assert.ok(!failed.raw.includes("private supplier text"));
});
