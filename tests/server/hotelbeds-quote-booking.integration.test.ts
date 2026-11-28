// S4-016 (#290 step 3) — book a Hotelbeds TEST offer from the signed quote the search issued.
// Tests first (R7): the implementation lands in step 3. CI never calls Hotelbeds: the client is mocked.
//
// Contract the implementation must satisfy:
//
//   route   POST /api/operator/suppliers/hotelbeds/test-bookings/from-quote   body { quoteId }
//             -> 201 { testBooking }                (same shape as the #285 create route)
//           system_admin only; every other role gets the #285 404 NOT_FOUND and the supplier is never called.
//
//   quote   the search signs the supplier quote with everything this flow needs:
//             { source: "supplier", rateKey (verbatim, S4-027), checkIn, checkOut, rooms, adults, children,
//               supplierHotelCode, supplierHotelName, supplierRoomCode, supplierRoomName, supplierBoard,
//               supplierRateType: "RECHECK" | "BOOKABLE", supplierNet, supplierCancellationPolicy }
//
//   flow    CheckRate only for RECHECK (owned by the client, S4-026), then one book call with
//           clientReference "B4B-TEST-<unix seconds>" and the rateKey byte-identical.
//           A SUPPLIER_UNKNOWN outcome is resolved exactly once by clientReference and never resent (S4-028).
//           Any outcome that is not CONFIRMED with a reference is 502 SUPPLIER_ERROR { code }, no row.
//
//   store   the row lands in supplier_test_bookings (supplier 'hotelbeds', state CONFIRMED, marked TEST by
//           the B4B-TEST clientReference) with the quote's hotel, rate and cancellation policy. Nothing is
//           written to `bookings`: a supplier test offer is never sold to an agency.
//           The #285 actions then apply unchanged: GET list shows it, POST /:id/cancel cancels it.
//           Every booking from a quote writes audit action 'supplier.hotelbeds.test_booking.create'.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import type { Pool } from "pg";
import { VALID_TERMS } from "./fixtures/rate-plan-terms";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "hotelbeds-quote-booking-integration-secret";
// S4.9 (S4-032): the quote keyring owns supplier quotes. Set before the app is imported so the process-wide
// keyring is built from these keys, exactly as a deploy with QUOTE_SIGNING_KEYS would.
process.env.QUOTE_SIGNING_KEYS = process.env.QUOTE_SIGNING_KEYS
  || JSON.stringify({ kq1: randomBytes(32).toString("base64") });
process.env.QUOTE_SIGNING_KID = process.env.QUOTE_SIGNING_KID || "kq1";
delete process.env.HOTELBEDS_API_KEY;
delete process.env.HOTELBEDS_SECRET;

const SEARCH = "/api/agency/searches";
const PRESET = "/api/operator/suppliers/hotelbeds/test-bookings";
const FROM_QUOTE = `${PRESET}/from-quote`;
const DAY = 86_400_000;
const day = (n: number) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);
const stay = { checkIn: day(40), checkOut: day(42) };

type SetClient = (factory: (() => any) | null) => void;
let db: Pool, server: Server, base: string;
let issueSession: (payload: any, secret: string) => string;
let setHotelbedsClientForTests: SetClient;

let operator: string, office: string, masterUser: string, subUser: string;
let agency: string, subAgency: string, hotel: string, plan: string;

const request = async (method: string, path: string, token: string | null, body?: unknown) => {
  const r = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      "x-requested-with": "bed4book",
      ...(token ? { authorization: "Bearer " + token } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await r.text();
  const isJson = (r.headers.get("content-type") || "").includes("json");
  return { status: r.status, raw, body: isJson && raw ? JSON.parse(raw) as any : null };
};

const searchBody = (extra: Record<string, unknown> = {}) => ({
  checkIn: stay.checkIn, checkOut: stay.checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
  roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"],
  ...extra,
});

const availabilityPayload = (rates: any[]) => ({
  hotels: {
    hotels: [{
      code: "HBT-PMI-1", name: "TEST Mallorca Bay", categoryCode: "4EST",
      destinationCode: "PMI", zoneName: "Playa de Palma",
      rooms: [{ code: "DBL", name: "Double Room", rates }],
    }],
  },
});

const RATE_KEY = "20261201|20261203|W|1|183750|DBL.ST|BB|TR|RO|1~2~0&&=+%20Ç";

const supplierRate = (over: Record<string, unknown> = {}) => ({
  rateKey: RATE_KEY,
  rateType: "BOOKABLE",
  net: "200.00",
  boardCode: "BB",
  boardName: "Bed and Breakfast",
  rateClass: "NOR",
  rooms: 1,
  adults: 2,
  children: 0,
  cancellationPolicies: { cancelPolicy: [{ from: "2020-01-01T00:00:00", amount: "200.00", currency: "EUR" }] },
  ...over,
});

type Calls = { availability: number; book: any[]; checkRate: string[]; lookup: string[]; cancel: string[] };

/** Mocked Hotelbeds client: search answers availability, booking answers book/lookup/cancel. */
const fakeClient = (options: {
  rates?: any[];
  book?: (input: any) => Promise<any>;
  findByClientReference?: (clientReference: string) => Promise<any>;
} = {}) => {
  const calls: Calls = { availability: 0, book: [], checkRate: [], lookup: [], cancel: [] };
  const client = {
    signatureFor: () => "signature",
    status: async () => ({ audits: [] }),
    availability: async () => { calls.availability++; return availabilityPayload(options.rates ?? [supplierRate()]); },
    checkRate: async (rateKey: string) => { calls.checkRate.push(rateKey); return supplierRate({ rateType: "BOOKABLE" }); },
    book: async (input: any) => {
      calls.book.push(input);
      return options.book ? options.book(input) : { state: "CONFIRMED", reference: "HB-QB-1", clientReference: input.clientReference };
    },
    findByClientReference: async (clientReference: string) => {
      calls.lookup.push(clientReference);
      return options.findByClientReference
        ? options.findByClientReference(clientReference)
        : { state: "CONFIRMED", reference: "HB-QB-2", clientReference };
    },
    bookingDetail: async () => ({}),
    cancel: async (reference: string) => {
      calls.cancel.push(reference);
      return { state: "CANCELLED", reference, clientReference: "" };
    },
  };
  return { client: client as any, calls };
};

const install = (client: any) => setHotelbedsClientForTests(() => client);

/** A real supplier quote from the search path: no stub token, the route must verify it. */
const supplierQuote = async (rateOver: Record<string, unknown> = {}, bodyOver: Record<string, unknown> = {}) => {
  const { client } = fakeClient({ rates: [supplierRate(rateOver)] });
  install(client);
  const r = await request("POST", SEARCH, operator, searchBody({ supplier_test: "hotelbeds", ...bodyOver }));
  assert.equal(r.status, 200, r.raw);
  const offer = (r.body.results as any[]).find((item) => item.source === "supplier");
  assert.ok(offer?.quoteId, "the search must issue a signed supplier quote: " + JSON.stringify(r.body.results));
  return offer;
};

const rows = async () => (await db.query("SELECT * FROM supplier_test_bookings ORDER BY created_at")).rows;

before(async () => {
  if (skip) return;
  ({ pool: db } = await import("../../server/db") as any);
  ({ issueSession } = await import("../../server/security") as any);
  ({ setHotelbedsClientForTests } = await import("../../server/suppliers/hotelbeds/smoke-routes"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});

after(async () => {
  if (skip) return;
  setHotelbedsClientForTests(null);
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.end();
});

beforeEach(async () => {
  if (skip) return;
  setHotelbedsClientForTests(null);
  delete process.env.HOTELBEDS_API_KEY;
  delete process.env.HOTELBEDS_SECRET;
  await db.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales,
    bookings, booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates,
    login_attempts, vouchers, market_groups, fx_rate_history, proforma_counters,
    supplier_test_bookings, supplier_connections CASCADE`);
  await db.query(`INSERT INTO platform_settings(id,legal_name,address,tax_office,tax_number)
    VALUES (1,'BED4BOOK Turizm A.Ş.','Antalya, TR','Antalya Kurumlar','1234567890')
    ON CONFLICT (id) DO UPDATE SET legal_name=EXCLUDED.legal_name`);
  await db.query("UPDATE platform_settings SET supplier_test_markup_percent = 0 WHERE id = 1");
  await db.query("INSERT INTO supplier_connections(kind, name, status) VALUES ('hotel_api', 'Hotelbeds', 'active')");

  agency = randomUUID();
  subAgency = randomUUID();
  hotel = randomUUID();
  plan = randomUUID();
  const secret = process.env.SESSION_SECRET!;
  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'Quote DMC','master')", [agency]);
  await db.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,'Quote Sub','sub',$2)", [subAgency, agency]);

  const users: [string, string, string | null][] = [
    ["system_admin", "operator", null],
    ["back_office", "office-user", null],
    ["master_agency", "master-user", agency],
    ["sub_agency", "sub-user", subAgency],
  ];
  const tokens: Record<string, string> = {};
  for (const [role, email, agencyId] of users) {
    const id = randomUUID();
    await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x',$3,$4)", [id, email + "@test.local", role, agencyId]);
    tokens[email] = issueSession({ sub: id, role, agencyId, ver: 0 }, secret);
  }
  operator = tokens["operator"];
  office = tokens["office-user"];
  masterUser = tokens["master-user"];
  subUser = tokens["sub-user"];

  const room = randomUUID();
  await db.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'Own Quote Hotel','Antalya','active')", [hotel, agency]);
  await db.query("INSERT INTO rooms(id,hotel_id,name) VALUES($1,$2,'Double')", [room, hotel]);
  await db.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms)
    VALUES($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)`,
    [plan, room, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  await db.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES($1,$2,100,5),($1,$3,100,5)",
    [plan, stay.checkIn, day(41)]);
  await db.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value,active) VALUES($1,$2,$3,'percent',0,true)",
    [subAgency, hotel, plan]);
});

test("S4-016-14 a supplier quote books one TEST booking and never names the supplier", { skip }, async () => {
  const offer = await supplierQuote();
  const { client, calls } = fakeClient();
  install(client);

  const r = await request("POST", FROM_QUOTE, operator, { quoteId: offer.quoteId });
  assert.equal(r.status, 201, r.raw);
  const booking = r.body.testBooking;
  assert.match(String(booking.clientReference), /^B4B-TEST-\d+$/, "TEST marker on the supplier side");
  assert.equal(booking.state, "CONFIRMED");
  assert.equal(booking.reference, "HB-QB-1");
  assert.equal(booking.hotel.code, "HBT-PMI-1");
  assert.equal(booking.hotel.name, "TEST Mallorca Bay");
  assert.ok(!/hotelbeds/i.test(r.raw), "the supplier is never named in a response");

  assert.equal(calls.book.length, 1, "exactly one booking POST");
  assert.equal(calls.book[0].rateKey, RATE_KEY, "the rateKey is sent byte-identical (S4-027)");
  assert.equal(calls.book[0].clientReference, booking.clientReference);
  assert.equal(calls.book[0].rateType, "BOOKABLE", "a BOOKABLE quote books without CheckRate");
  assert.equal(calls.checkRate.length, 0, "the route never runs CheckRate for BOOKABLE");
  assert.equal(calls.book[0].guests.length, 2, "one supplier pax per quoted guest");

  const stored = await rows();
  assert.equal(stored.length, 1, "one TEST row, nothing sold to an agency");
  assert.equal(stored[0].supplier, "hotelbeds");
  assert.equal(stored[0].state, "CONFIRMED");
  assert.equal(stored[0].supplier_reference, "HB-QB-1");
  assert.equal(stored[0].hotel.name, "TEST Mallorca Bay");
  assert.equal(stored[0].rate.rateKey, RATE_KEY);
  assert.equal(stored[0].cancellation_policy.length, 1, "the policy is copied for the #285 cancel quote");

  const booked = await db.query("SELECT count(*)::int AS n FROM bookings");
  assert.equal(booked.rows[0].n, 0, "a supplier TEST offer is never written to `bookings`");
  const auditRow = await db.query(
    "SELECT count(*)::int AS n FROM audit_logs WHERE action = 'supplier.hotelbeds.test_booking.create'");
  assert.equal(auditRow.rows[0].n, 1, "booking from a quote is audited");
});

test("S4-016-15 a RECHECK quote books through the RECHECK flow; the client owns the single CheckRate", { skip }, async () => {
  const offer = await supplierQuote({ rateType: "RECHECK" });
  assert.equal(offer.recheck, true, "a RECHECK rate is flagged in the offer");

  const { client, calls } = fakeClient();
  install(client);
  const r = await request("POST", FROM_QUOTE, operator, { quoteId: offer.quoteId });
  assert.equal(r.status, 201, r.raw);
  assert.equal(calls.book.length, 1);
  assert.equal(calls.book[0].rateType, "RECHECK", "the quote's rate type reaches the client (S4-026)");
  assert.equal(calls.book[0].rateKey, RATE_KEY);
  assert.equal(calls.checkRate.length, 0, "CheckRate is the client's job inside book(), not the route's");
});

test("S4-016-16 a timed-out booking is resolved once by clientReference and never resent", { skip }, async () => {
  const offer = await supplierQuote();
  const { client, calls } = fakeClient({
    book: async (input: any) => ({ state: "SUPPLIER_UNKNOWN", reference: null, clientReference: input.clientReference }),
    findByClientReference: async (clientReference: string) => ({ state: "CONFIRMED", reference: "HB-QB-9", clientReference }),
  });
  install(client);

  const r = await request("POST", FROM_QUOTE, operator, { quoteId: offer.quoteId });
  assert.equal(r.status, 201, r.raw);
  assert.equal(r.body.testBooking.reference, "HB-QB-9");
  assert.equal(calls.book.length, 1, "the booking POST is never repeated (S4-028)");
  assert.deepEqual(calls.lookup, [r.body.testBooking.clientReference], "resolved exactly once by clientReference");
  const stored = await rows();
  assert.equal(stored.length, 1);
  assert.equal(stored[0].state, "CONFIRMED");
  assert.equal(stored[0].supplier_reference, "HB-QB-9");
});

test("S4-016-17 a lookup that finds nothing is a 502 with the mapped code and no row", { skip }, async () => {
  const offer = await supplierQuote();
  const { client } = fakeClient({
    book: async (input: any) => ({ state: "SUPPLIER_UNKNOWN", reference: null, clientReference: input.clientReference }),
    findByClientReference: async (clientReference: string) => ({ state: "FAILED", reference: null, clientReference }),
  });
  install(client);

  const r = await request("POST", FROM_QUOTE, operator, { quoteId: offer.quoteId });
  assert.equal(r.status, 502, r.raw);
  assert.equal(r.body.error, "SUPPLIER_ERROR");
  assert.equal(r.body.code, "FAILED");
  assert.equal((await rows()).length, 0, "an unconfirmed outcome leaves no TEST booking");
});

test("S4-016-18 the route is operator-only: every other role gets the #285 404 and the supplier is never called", { skip }, async () => {
  const offer = await supplierQuote();
  const { client, calls } = fakeClient();
  install(client);

  const responses: string[] = [];
  for (const token of [office, masterUser, subUser]) {
    const r = await request("POST", FROM_QUOTE, token, { quoteId: offer.quoteId });
    assert.equal(r.status, 404, r.raw);
    assert.equal(r.body.error, "NOT_FOUND");
    responses.push(r.raw);
  }
  assert.equal(new Set(responses).size, 1, "every non-operator sees the same body");
  assert.equal(calls.book.length, 0, "a non-operator never reaches the supplier");
  assert.equal((await rows()).length, 0, "a non-operator never opens a TEST booking");
});

test("S4-016-19 an invalid quote or our own inventory quote is refused before any supplier call", { skip }, async () => {
  const { client, calls } = fakeClient();
  install(client);

  const garbage = await request("POST", FROM_QUOTE, operator, { quoteId: "q3.not-a-quote" });
  assert.equal(garbage.status, 400, garbage.raw);
  assert.equal(garbage.body.error, "INVALID_QUOTE");

  const missing = await request("POST", FROM_QUOTE, operator, {});
  assert.equal(missing.status, 400, missing.raw);
  assert.equal(missing.body.error, "INVALID_QUOTE");

  // A real quote from our own inventory is not a supplier quote and must be refused here.
  const own = await request("POST", SEARCH, subUser, searchBody());
  assert.equal(own.status, 200, own.raw);
  assert.ok(own.body.results[0]?.quoteId, "the own-inventory search issues a quote");
  const refused = await request("POST", FROM_QUOTE, operator, { quoteId: own.body.results[0].quoteId });
  assert.equal(refused.status, 400, refused.raw);
  assert.equal(refused.body.error, "INVALID_QUOTE");

  assert.equal(calls.book.length, 0, "no supplier call for an invalid quote");
  assert.equal((await rows()).length, 0);
});

test("S4-016-20 the #285 actions list and cancel a booking made from a quote", { skip }, async () => {
  const offer = await supplierQuote();
  const { client, calls } = fakeClient();
  install(client);

  const created = await request("POST", FROM_QUOTE, operator, { quoteId: offer.quoteId });
  assert.equal(created.status, 201, created.raw);
  const booking = created.body.testBooking;

  const list = await request("GET", PRESET, operator);
  assert.equal(list.status, 200, list.raw);
  assert.deepEqual((list.body.testBookings as any[]).map((item) => item.id), [booking.id], "the open list shows it");

  const cancelled = await request("POST", `${PRESET}/${booking.id}/cancel`, operator);
  assert.equal(cancelled.status, 200, cancelled.raw);
  assert.equal(cancelled.body.testBooking.state, "CANCELLED");
  assert.deepEqual(calls.cancel, ["HB-QB-1"], "the supplier cancel runs once with the booking reference");

  const after = await request("GET", PRESET, operator);
  assert.deepEqual(after.body.testBookings, [], "a cancelled booking leaves the open list");
});

// Tech lead REJECTED 7fe532c2 (PR #309, 23:58 TRT): from-quote booked every guest as type AD.
test("S4-016-24 from-quote books AD x2 plus the quoted child as a CH pax with its age", { skip }, async () => {
  const offer = await supplierQuote({}, {
    adults: 2, children: 1, childAges: [7], roomOccupancies: [{ adults: 2, children: 1, childAges: [7] }],
  });
  assert.equal(offer.children, 1, "the quote keeps the child count");

  const calls: { url: string; init: RequestInit }[] = [];
  const fetchMock = async (url: any, init: any) => {
    calls.push({ url: String(url), init });
    const sent = JSON.parse(String(init.body));
    return new Response(JSON.stringify({ booking: { reference: "HB-QB-CH", clientReference: sent.clientReference, status: "CONFIRMED" } }), {
      status: 200, headers: { "content-type": "application/json" },
    });
  };
  const { createHotelbedsClient } = await import("../../server/suppliers/hotelbeds/client");
  install(createHotelbedsClient({ apiKey: "key", secret: "secret", fetch: fetchMock }) as any);

  const r = await request("POST", FROM_QUOTE, operator, { quoteId: offer.quoteId });
  assert.equal(r.status, 201, r.raw);

  const booking = calls.find((call) => call.url.includes("/bookings") && call.init.method === "POST");
  assert.ok(booking, "one booking POST: " + JSON.stringify(calls.map((call) => call.url)));
  const paxes: any[] = JSON.parse(String(booking.init.body)).rooms[0].paxes;
  assert.equal(paxes.filter((pax) => pax.type === "AD").length, 2, "both adults are booked as AD: " + JSON.stringify(paxes));
  assert.deepEqual(paxes.filter((pax) => pax.type === "CH"), [{ roomId: 1, type: "CH", age: 7, name: "BED4BOOK", surname: "TEST" }],
    "the child is booked as CH with age 7, never as an adult: " + JSON.stringify(paxes));
  assert.equal(paxes.length, 3);
});

// S4.9 (S4-032) REJECTED fix: supplier quotes left SESSION_SECRET behind. The search must sign them with the
// quote keyring, so the token names its key id, and the from-quote route must verify them with that keyring.
test("S4.9 a supplier quote is signed as q4 with the active key id and verifies through the keyring", { skip }, async () => {
  const offer = await supplierQuote();
  const [format, kid] = String(offer.quoteId).split(".");
  assert.equal(format, "q4", "a supplier quote is a keyring token, not a legacy q3 session-secret token");
  assert.equal(kid, process.env.QUOTE_SIGNING_KID, "the token names the key that signed it");

  const { client, calls } = fakeClient();
  install(client);
  const r = await request("POST", FROM_QUOTE, operator, { quoteId: offer.quoteId });
  assert.equal(r.status, 201, r.raw);
  assert.equal(calls.book.length, 1, "the keyring-verified quote books once");
});

test("S4.9 a supplier payload signed with SESSION_SECRET is refused", { skip }, async () => {
  const { signQuote } = await import("../../server/quotes");
  const forged = signQuote({
    agencyId: "", ratePlanId: "", contractId: "",
    checkIn: stay.checkIn, checkOut: stay.checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
    roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"], ruleIds: [],
    totalMinor: 20000, currency: "EUR", minorUnits: 2, fxRateId: null,
    paymentCurrency: "EUR", paymentMinorUnits: 2, paymentAmountMinor: 20000, paymentFxRateId: null,
    source: "supplier", rateKey: RATE_KEY, supplierHotelCode: "HBT-PMI-1", supplierRoomCode: "DBL",
    supplierHotelName: "TEST Mallorca Bay", supplierRoomName: "Double Room", supplierBoard: "BB",
    supplierRateType: "BOOKABLE", supplierNet: 20000, supplierCancellationPolicy: []
  }, process.env.SESSION_SECRET!);
  assert.match(forged, /^q3\./, "the session secret still seals legacy q3 tokens");

  const { client, calls } = fakeClient();
  install(client);
  const r = await request("POST", FROM_QUOTE, operator, { quoteId: forged });
  assert.equal(r.status, 400, r.raw);
  assert.equal(r.body.error, "INVALID_QUOTE");
  assert.equal(calls.book.length, 0, "a session-secret token never reaches the supplier");
  assert.equal((await rows()).length, 0, "a session-secret token never opens a TEST booking");
});
