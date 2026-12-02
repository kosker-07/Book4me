// S4-016 (#290 step 1) — Hotelbeds TEST availability inside the search, operator only.
// Tests first (R7): the implementation lands in #290 step 2. CI never calls Hotelbeds: the client is mocked.
//
// Contract the implementation must satisfy:
//
//   route    POST /api/agency/searches gains an optional body field `supplier_test: "hotelbeds"`.
//            - Only `system_admin` may use it. For `system_admin` the body may also carry `agencyId`
//              to choose the inventory scope (without it own inventory is empty).
//            - Every other role ignores both fields: the response is byte-identical to the same
//              request without them, and Hotelbeds is never called.
//            - Optional `supplierDestination` (Hotelbeds destination code), default "PMI".
//            - Own results are never delayed or dropped: the supplier call runs in parallel with
//              our inventory query and is capped at 3 s. A supplier failure only removes supplier
//              offers (S4-021).
//
//   adapter  server/suppliers/hotelbeds/search.ts
//              export const HOTELBEDS_SEARCH_TIMEOUT_MS = 3000
//              searchHotelbedsOffers({ client, input, timeoutMs })
//                -> { offers, skipped: boolean }
//            The adapter owns the 3 s cap, so a client that never answers cannot stall the search.
//            When skipped it writes the S4-019 event (see below).
//
//   store    platform_settings.supplier_test_markup_percent numeric NOT NULL DEFAULT 0 (migration 088)
//            offer.total = net * (1 + supplier_test_markup_percent / 100); net is split evenly over
//            the nights. Sell prices only: the raw net and the raw rateKey never leave the server.
//
//   event    audit_logs action 'supplier.hotelbeds.search_timeout', entity_type 'supplier',
//            entity_id 'hotelbeds', after = { durationMs, reason } — written when the supplier is skipped.
//
//   client   the existing setHotelbedsClientForTests override in smoke-routes.ts is reused.
//
//   supplier offer = { source: "supplier", quoteId,
//                      hotel: { code, name, location, category },
//                      room: { code, name }, board, cancellationPolicy,
//                      checkIn, checkOut, rooms, adults, children,
//                      nights: [{ date, price }], total, currency: "EUR", recheck }
//                      plus `supplierOwner` never appears; the supplier name never appears (S1.10, S4.014).
//   `recheck` is true for a RECHECK rate and false for a BOOKABLE one.
//   The signed quote carries the raw rateKey byte-identical (S4-027): verifyQuote(offer.quoteId)
//   yields { source: "supplier", rateKey, checkIn, checkOut, rooms, adults, children, ... }.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import type { Pool, PoolClient } from "pg";
import { VALID_TERMS } from "./fixtures/rate-plan-terms";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "hotelbeds-search-integration-secret";
delete process.env.HOTELBEDS_API_KEY;
delete process.env.HOTELBEDS_SECRET;

const PATH = "/api/agency/searches";
const DAY = 86_400_000;
const day = (n: number) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);
const stay = { checkIn: day(40), checkOut: day(42) };

type SetClient = (factory: (() => any) | null) => void;
let db: Pool, server: Server, base: string;
let issueSession: (payload: any, secret: string) => string;
let setHotelbedsClientForTests: SetClient;
let HotelbedsError: any;
let verifyQuote: (token: unknown, secret: string) => any;

let operator: string, subUser: string, otherSubUser: string, office: string;
let agency: string, otherAgency: string, subAgency: string, grantedSub: string, hotel: string, plan: string;

const request = async (method: string, path: string, token: string, body?: unknown) => {
  const r = await fetch(base + path, {
    method,
    headers: { authorization: "Bearer " + token, "content-type": "application/json", "x-requested-with": "bed4book" },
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

/** Hotelbeds availability payload: one hotel, one room, one rate per entry of `rates`. */
const availabilityPayload = (rates: any[]) => ({
  hotels: {
    hotels: [{
      code: "HBT-PMI-1", name: "TEST Mallorca Bay", categoryCode: "4EST",
      destinationCode: "PMI", zoneName: "Playa de Palma",
      rooms: [{ code: "DBL", name: "Double Room", rates }],
    }],
  },
});

const supplierRate = (over: Record<string, unknown> = {}) => ({
  rateKey: "20261201|20261203|W|1|123|DBL|BB|TR|RO|1~2~0",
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

/** Mocked Hotelbeds client: only `availability` answers; every other operation fails loudly. */
const mockClient = (availability: (input: any) => Promise<any>, calls: any[]) => ({
  signatureFor: () => "signature",
  availability: async (input: any) => { calls.push(input); return availability(input); },
  checkRate: async () => { throw new Error("unexpected checkRate"); },
  book: async () => { throw new Error("unexpected book"); },
  findByClientReference: async () => { throw new Error("unexpected findByClientReference"); },
  status: async () => { throw new Error("unexpected status"); },
  bookingDetail: async () => { throw new Error("unexpected bookingDetail"); },
  cancel: async () => { throw new Error("unexpected cancel"); },
});
const installMock = (availability: (input: any) => Promise<any>) => {
  const calls: any[] = [];
  setHotelbedsClientForTests(() => mockClient(availability, calls) as any);
  return calls;
};

const waitFor = async (predicate: () => boolean, ms: number, step = 40) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (predicate()) return true;
    await new Promise((resolve) => setTimeout(resolve, step));
  }
  return predicate();
};

const ownTotals = (body: any) => (body.results as any[]).map((item) => item.total).sort();
const supplierOffers = (body: any) => (body.results as any[]).filter((item) => item.source === "supplier");
/** quoteId is signed per request (random token), so "same response" is compared without it. */
const bareResults = (body: any) => ({
  results: (body.results as any[]).map(({ quoteId: _quoteId, ...rest }) => rest),
  pagination: body.pagination
});

before(async () => {
  if (skip) return;
  ({ pool: db } = await import("../../server/db") as any);
  ({ issueSession } = await import("../../server/security") as any);
  ({ setHotelbedsClientForTests } = await import("../../server/suppliers/hotelbeds/smoke-routes"));
  ({ HotelbedsError } = await import("../../server/suppliers/hotelbeds/client"));
  ({ verifyQuote } = await import("../../server/quotes") as any);
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});

after(async () => {
  if (skip) return;
  setHotelbedsClientForTests(null);
  server.close();
  await db.end();
});

beforeEach(async () => {
  if (skip) return;
  setHotelbedsClientForTests(null);
  await db.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales,
    marketplace_distribution_rules, bookings, booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates,
    login_attempts, vouchers, market_groups, fx_rate_history, proforma_counters CASCADE`);
  await db.query(`INSERT INTO platform_settings(id,legal_name,address,tax_office,tax_number)
    VALUES (1,'BED4BOOK Turizm A.Ş.','Antalya, TR','Antalya Kurumlar','1234567890')
    ON CONFLICT (id) DO UPDATE SET legal_name=EXCLUDED.legal_name`);
  // The column arrives with migration 088; until then the reset is a no-op and the pricing test stays red.
  await db.query("UPDATE platform_settings SET supplier_test_markup_percent = 0 WHERE id = 1").catch(() => undefined);

  agency = randomUUID();
  otherAgency = randomUUID();
  hotel = randomUUID();
  plan = randomUUID();
  const secret = process.env.SESSION_SECRET!;
  await db.query("INSERT INTO agencies(id,name,type) VALUES ($1,'Search DMC','master'),($2,'Other DMC','master')", [agency, otherAgency]);
  subAgency = randomUUID();
  const otherSub = randomUUID();
  grantedSub = randomUUID();
  await db.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'Search Sub','sub',$4),($2,'Other Sub','sub',$5),($3,'Granted Sub','sub',$4)",
    [subAgency, otherSub, grantedSub, agency, otherAgency]);
  // S4.14 owner decision: supplier inventory is closed for agencies by default. These cases cover the
  // adapter and the pricing chain, so open Hotelbeds for the scope the operator tests use. The insert is
  // a no-op until the supplier column exists (while closed the route ignores the flag, which is the red state).
  await db.query("INSERT INTO marketplace_distribution_rules(supplier, buyer_agency_id, effect, active, platform_margin_percent) VALUES ('hotelbeds',$1,'allow',true,0)", [grantedSub])
    .catch(() => undefined);

  const users: [string, string, string | null][] = [
    ["system_admin", "operator", null],
    ["sub_agency", "sub-user", subAgency],
    ["sub_agency", "other-sub-user", otherSub],
    ["back_office", "office-user", null],
  ];
  const tokens: Record<string, string> = {};
  for (const [role, email, agencyId] of users) {
    const id = randomUUID();
    await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x',$3,$4)", [id, email + "@test.local", role, agencyId]);
    tokens[email] = issueSession({ sub: id, role, agencyId, ver: 0 }, secret);
  }
  operator = tokens["operator"];
  subUser = tokens["sub-user"];
  otherSubUser = tokens["other-sub-user"];
  office = tokens["office-user"];

  const room = randomUUID();
  await db.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'Own Search Hotel','Antalya','active')", [hotel, agency]);
  await db.query("INSERT INTO rooms(id,hotel_id,name) VALUES($1,$2,'Double')", [room, hotel]);
  await db.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms)
    VALUES($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)`,
    [plan, room, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  await db.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES($1,$2,100,5),($1,$3,100,5)",
    [plan, stay.checkIn, day(41)]);
  await db.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value,active) VALUES($1,$2,$3,'percent',0,true),($4,$2,$3,'percent',0,true)",
    [subAgency, hotel, plan, grantedSub]);
});

// The operator's scoped searches use the granted sub-agency; subUser stays ungranted (S4-016-8).
const scopeId = () => grantedSub;

test("S4-016-1 operator toggle: one availability call, supplier offers after own results, stamped source=supplier", { skip }, async () => {
  const calls = installMock(async () => availabilityPayload([supplierRate()]));
  const baseline = await request("POST", PATH, operator, searchBody({ agencyId: scopeId() }));
  assert.equal(baseline.status, 200, baseline.raw);
  assert.equal(baseline.body.results.length, 1, "own inventory is the only result without the toggle");
  assert.deepEqual(ownTotals(baseline.body), ["200.00"]);

  const r = await request("POST", PATH, operator, searchBody({ agencyId: scopeId(), supplier_test: "hotelbeds" }));
  assert.equal(r.status, 200, r.raw);
  const supplier = supplierOffers(r.body);
  assert.equal(supplier.length, 1, JSON.stringify(r.body.results));

  const ownIndex = r.body.results.findIndex((item: any) => item.hotel.id === hotel);
  const supplierIndex = r.body.results.findIndex((item: any) => item.source === "supplier");
  assert.ok(ownIndex >= 0, "own result is kept");
  assert.ok(supplierIndex > ownIndex, "supplier offers are appended after own results");
  assert.deepEqual(r.body.results.filter((item: any) => item.source !== "supplier").map((item: any) => item.total), ["200.00"]);

  assert.equal(calls.length, 1, "exactly one availability call");
  assert.equal(calls[0].checkIn, stay.checkIn);
  assert.equal(calls[0].checkOut, stay.checkOut);
  assert.equal(calls[0].adults, 2);
  assert.equal(calls[0].rooms, 1);
  assert.equal(calls[0].destinationCode, "PMI", "the default test destination is used");

  const offer = supplier[0];
  assert.equal(offer.source, "supplier");
  assert.match(String(offer.quoteId ?? ""), /\S/, "a signed quote id is issued for booking");
  assert.equal(offer.currency, "EUR");
  assert.equal(offer.checkIn, stay.checkIn);
  assert.equal(offer.checkOut, stay.checkOut);
  assert.equal(offer.rooms, 1);
  assert.equal(offer.adults, 2);
  assert.equal(offer.nights.length, 2);
  assert.deepEqual(offer.nights.map((n: any) => n.date), [stay.checkIn, day(41)]);
  assert.equal(offer.hotel.code, "HBT-PMI-1");
  assert.equal(offer.hotel.name, "TEST Mallorca Bay");
  assert.equal(offer.room.code, "DBL");
  assert.equal(offer.board, "BB");
});

test("S4-016-2 the supplier call runs in parallel with our inventory query", { skip }, async () => {
  const calls = installMock(async () => availabilityPayload([supplierRate()]));
  const locker: PoolClient = await db.connect();
  let called = false;
  let pending: ReturnType<typeof request> | null = null;
  try {
    await locker.query("BEGIN");
    // ACCESS EXCLUSIVE conflicts with the ACCESS SHARE lock a plain SELECT takes.
    await locker.query("LOCK TABLE inventory_daily IN ACCESS EXCLUSIVE MODE");
    pending = request("POST", PATH, operator, searchBody({ agencyId: scopeId(), supplier_test: "hotelbeds" }));
    called = await waitFor(() => calls.length === 1, 2000);
  } finally {
    await locker.query("COMMIT");
    locker.release();
  }
  const r = await pending!;
  assert.ok(called, "Hotelbeds is queried while our inventory query is still blocked");
  assert.equal(r.status, 200, r.raw);
  assert.equal(r.body.results.filter((item: any) => item.hotel?.id === hotel).length, 1, "own results arrive");
  assert.equal(supplierOffers(r.body).length, 1, "supplier offers arrive in the same response");
  assert.equal(calls.length, 1);
});

test("S4-016-3 a supplier that never answers is skipped at 3 s, own results are untouched, S4-019 event is written", { skip }, async () => {
  installMock(() => new Promise(() => undefined));
  const baseline = await request("POST", PATH, operator, searchBody({ agencyId: scopeId() }));
  assert.equal(baseline.status, 200, baseline.raw);

  const started = Date.now();
  const r = await request("POST", PATH, operator, searchBody({ agencyId: scopeId(), supplier_test: "hotelbeds" }));
  const elapsed = Date.now() - started;
  assert.equal(r.status, 200, r.raw);
  assert.ok(elapsed >= 2_800, "the adapter waits for its own 3 s cap, took " + elapsed + " ms");
  assert.ok(elapsed < 6_000, "the search is never stalled past the cap, took " + elapsed + " ms");
  assert.deepEqual(bareResults(r.body), bareResults(baseline.body), "own results are identical to the run without the toggle, apart from the per-request quote token");

  const { rows } = await db.query(
    "SELECT action, entity_type, entity_id, after FROM audit_logs WHERE action = 'supplier.hotelbeds.search_timeout' ORDER BY created_at DESC LIMIT 1");
  assert.equal(rows.length, 1, "a timeout event is logged");
  assert.equal(rows[0].entity_type, "supplier");
  assert.equal(rows[0].entity_id, "hotelbeds");
  assert.ok(Number(rows[0].after?.durationMs) >= 2_800, JSON.stringify(rows[0].after));
  assert.ok(String(rows[0].after?.reason ?? "").length > 0);
});

test("S4-016-4 a supplier error is swallowed: own results complete, no supplier offer, event logged, no supplier text leaks", { skip }, async () => {
  installMock(async () => { throw new HotelbedsError("UNAVAILABLE", "availability", "HTTP 503"); });
  const baseline = await request("POST", PATH, operator, searchBody({ agencyId: scopeId() }));
  const r = await request("POST", PATH, operator, searchBody({ agencyId: scopeId(), supplier_test: "hotelbeds" }));
  assert.equal(r.status, 200, r.raw);
  assert.deepEqual(bareResults(r.body), bareResults(baseline.body));
  assert.equal(supplierOffers(r.body).length, 0);
  assert.ok(!/hotelbeds|HTTP 503|UNAVAILABLE/i.test(r.raw), "supplier internals never reach the client");

  const { rows } = await db.query(
    "SELECT after FROM audit_logs WHERE action = 'supplier.hotelbeds.search_timeout' ORDER BY created_at DESC LIMIT 1");
  assert.equal(rows.length, 1, "a skip event is logged for a supplier error too");
  assert.match(String(rows[0].after?.reason ?? ""), /UNAVAILABLE|HTTP 503|availability/i);
});

test("S4-016-5 the margin chain applies platform_settings.supplier_test_markup_percent to the supplier net", { skip }, async () => {
  installMock(async () => availabilityPayload([supplierRate()]));
  await db.query("UPDATE platform_settings SET supplier_test_markup_percent = 10 WHERE id = 1");

  const r = await request("POST", PATH, operator, searchBody({ agencyId: scopeId(), supplier_test: "hotelbeds" }));
  assert.equal(r.status, 200, r.raw);
  const offer = supplierOffers(r.body)[0];
  assert.ok(offer, JSON.stringify(r.body.results));
  assert.equal(offer.total, "220.00", "net 200.00 plus 10 %");
  assert.deepEqual(offer.nights.map((n: any) => n.price), ["110.00", "110.00"]);
  assert.equal(offer.currency, "EUR");

  await db.query("UPDATE platform_settings SET supplier_test_markup_percent = 0 WHERE id = 1");
  const zero = await request("POST", PATH, operator, searchBody({ agencyId: scopeId(), supplier_test: "hotelbeds" }));
  assert.equal(supplierOffers(zero.body)[0].total, "200.00", "zero markup sells at net");
});

test("S4-016-6 the response never names the supplier and never exposes the raw rateKey", { skip }, async () => {
  installMock(async () => availabilityPayload([supplierRate()]));
  const r = await request("POST", PATH, operator, searchBody({ agencyId: scopeId(), supplier_test: "hotelbeds" }));
  assert.equal(r.status, 200, r.raw);
  assert.ok(!/hotelbeds/i.test(r.raw), "the supplier name never appears");
  assert.ok(!/rateKey|ratekey/.test(r.raw), "the raw rateKey stays in the signed quote (S4-027)");
  assert.ok(!/supplierName|supplier_name|ownerAgency/i.test(r.raw));
  assert.equal(supplierOffers(r.body)[0].source, "supplier", "the client only learns the generic source");
});

test("S4-016-7 RECHECK rates are flagged, BOOKABLE rates are not", { skip }, async () => {
  installMock(async () => availabilityPayload([
    supplierRate({ rateKey: "RECHECK-KEY", rateType: "RECHECK" }),
    supplierRate({ rateKey: "BOOKABLE-KEY", rateType: "BOOKABLE", net: "100.00" }),
  ]));
  const r = await request("POST", PATH, operator, searchBody({ agencyId: scopeId(), supplier_test: "hotelbeds" }));
  assert.equal(r.status, 200, r.raw);
  const offers = supplierOffers(r.body);
  assert.equal(offers.length, 2, JSON.stringify(offers));
  const recheck = offers.filter((item: any) => item.recheck === true);
  assert.equal(recheck.length, 1, "only the RECHECK rate is flagged");
  assert.equal(recheck[0].total, "200.00", "that flag belongs to the RECHECK rate");
  const bookable = offers.find((item: any) => item.recheck !== true);
  assert.equal(bookable.total, "100.00", "the BOOKABLE rate is not flagged");
});

test("S4-016-8 a non-operator gets exactly the response of the same request without the toggle and Hotelbeds is never called", { skip }, async () => {
  const calls = installMock(async () => availabilityPayload([supplierRate()]));
  const plain = await request("POST", PATH, subUser, searchBody());
  const withToggle = await request("POST", PATH, subUser, searchBody({ supplier_test: "hotelbeds" }));
  assert.equal(withToggle.status, 200, withToggle.raw);
  assert.deepEqual(bareResults(withToggle.body), bareResults(plain.body), "the toggle changes nothing for a sub-agency user, apart from the per-request quote token");
  assert.equal(supplierOffers(withToggle.body).length, 0);
  assert.equal(calls.length, 0, "Hotelbeds is never queried for a non-operator");
  assert.deepEqual(ownTotals(withToggle.body), ["200.00"]);
});

test("S4-016-9 the other agency's scope stays private: a non-operator's agencyId in the body is ignored", { skip }, async () => {
  installMock(async () => availabilityPayload([supplierRate()]));
  const r = await request("POST", PATH, otherSubUser, searchBody({ agencyId: scopeId(), supplier_test: "hotelbeds" }));
  assert.equal(r.status, 200, r.raw);
  assert.equal(r.body.results.length, 0, "another agency's inventory is never readable through the body");
});

// Decision (b) on S4-016-10 (tech lead, 2026-11-20 18:28 UTC): keep the route sub_agency-only;
// back office is not the operator and stays refused. Only system_admin may add supplier TEST offers.
test("S4-016-10 back office is refused: the search route stays sub_agency-only", { skip }, async () => {
  const calls = installMock(async () => availabilityPayload([supplierRate()]));
  const events = async () => (await db.query(
    "SELECT count(*)::int AS n FROM audit_logs WHERE action = 'supplier.hotelbeds.search_timeout'")).rows[0].n;
  const eventsBefore = await events();

  const plain = await request("POST", PATH, office, searchBody());
  const withToggle = await request("POST", PATH, office, searchBody({ supplier_test: "hotelbeds", supplierDestination: "BCN" }));

  assert.equal(plain.status, 403, plain.raw);
  assert.equal(withToggle.status, 403, withToggle.raw);
  assert.equal(withToggle.body?.error, "FORBIDDEN");
  assert.equal(withToggle.raw, plain.raw, "the toggle changes nothing for back office");
  assert.equal(calls.length, 0, "only system_admin may search Hotelbeds test inventory");
  assert.ok(!/hotelbeds/i.test(withToggle.raw));
  assert.equal(await events(), eventsBefore, "a refused role never reaches the supplier or its skip event");
});

test("S4-016-11 without credentials or a mock the search still answers with own results only", { skip }, async () => {
  setHotelbedsClientForTests(null);
  const r = await request("POST", PATH, operator, searchBody({ agencyId: scopeId(), supplier_test: "hotelbeds" }));
  assert.equal(r.status, 200, r.raw);
  assert.equal(supplierOffers(r.body).length, 0);
  assert.deepEqual(ownTotals(r.body), ["200.00"], "a missing supplier never breaks the search");
});

test("S4-016-12 the operator may choose the Hotelbeds destination for the test search", { skip }, async () => {
  const calls = installMock(async () => availabilityPayload([supplierRate()]));
  const r = await request("POST", PATH, operator,
    searchBody({ agencyId: scopeId(), supplier_test: "hotelbeds", supplierDestination: "BCN" }));
  assert.equal(r.status, 200, r.raw);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].destinationCode, "BCN");
  assert.equal(supplierOffers(r.body).length, 1);
});

test("S4-016-13 the signed quote keeps the rateKey byte-identical (S4-027), including its special characters", { skip }, async () => {
  const rateKey = "20261201|20261203|W|1|183750|DBL.ST|BB|TR|RO|1~2~0&&=+%20Ç";
  installMock(async () => availabilityPayload([supplierRate({ rateKey })]));
  const r = await request("POST", PATH, operator, searchBody({ agencyId: scopeId(), supplier_test: "hotelbeds" }));
  assert.equal(r.status, 200, r.raw);
  const offer = supplierOffers(r.body)[0];
  assert.ok(offer?.quoteId, JSON.stringify(r.body.results));

  const checked = verifyQuote(offer.quoteId, process.env.SESSION_SECRET!);
  assert.equal(checked.ok, true, JSON.stringify(checked));
  assert.equal(checked.quote.rateKey, rateKey, "the rateKey is stored verbatim, never re-encoded");
  assert.equal(checked.quote.source, "supplier");
  assert.equal(checked.quote.checkIn, stay.checkIn);
  assert.equal(checked.quote.checkOut, stay.checkOut);
  assert.equal(checked.quote.rooms, 1);
  assert.equal(checked.quote.adults, 2);
});

// Tech lead (PR #309, 22:58 TRT): a non-UUID operator scope must be a 400, not a Postgres 500.
test("S4-016-14 a malformed operator agencyId scope is a 400 VALIDATION_FAILED, not a database error", { skip }, async () => {
  const calls = installMock(async () => availabilityPayload([supplierRate()]));
  for (const bad of ["not-a-uuid", "123", "' OR 1=1 --"]) {
    const r = await request("POST", PATH, operator, searchBody({ agencyId: bad, supplier_test: "hotelbeds" }));
    assert.equal(r.status, 400, `${bad}: ${r.raw}`);
    assert.equal(r.body?.error, "VALIDATION_FAILED", r.raw);
    assert.equal(r.body?.fields?.agencyId, "INVALID_UUID", r.raw);
  }
  assert.equal(calls.length, 0, "a rejected scope never reaches the supplier");
});

// Tech lead REJECTED 7fe532c2 (PR #309, 23:58 TRT): two defects in the supplier path.
// 1. Hotelbeds NRF rates carry a cancellation policy, so a has-policy check alone offers them.
test("S4-016-21 an NRF rate with a cancellation policy is never offered; a NOR rate with the same policy is", { skip }, async () => {
  const policy = { cancelPolicy: [{ from: "2020-01-01T00:00:00", amount: "200.00", currency: "EUR" }] };
  installMock(async () => availabilityPayload([
    supplierRate({ rateKey: "NRF-KEY", rateClass: "NRF", cancellationPolicies: policy }),
    supplierRate({ rateKey: "NOR-KEY", rateClass: "NOR", cancellationPolicies: policy }),
  ]));
  const r = await request("POST", PATH, operator, searchBody({ agencyId: scopeId(), supplier_test: "hotelbeds" }));
  assert.equal(r.status, 200, r.raw);
  const offers = supplierOffers(r.body);
  assert.equal(offers.length, 1, JSON.stringify(r.body.results));
  const checked = verifyQuote(offers[0].quoteId, process.env.SESSION_SECRET!);
  assert.equal(checked.quote.rateKey, "NOR-KEY", "the NRF rate is refused even though it carries a policy");
});

// 2. A child must reach the supplier as a paxes entry with type CH and the age, not as a bare count.
const recordingClient = async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchMock = async (url: any, init: any) => {
    calls.push({ url: String(url), init });
    return new Response(JSON.stringify(availabilityPayload([supplierRate()])), {
      status: 200, headers: { "content-type": "application/json" },
    });
  };
  const { createHotelbedsClient } = await import("../../server/suppliers/hotelbeds/client");
  setHotelbedsClientForTests(() => createHotelbedsClient({ apiKey: "key", secret: "secret", fetch: fetchMock }) as any);
  return calls;
};

const wireBody = (call: { init: RequestInit }) => JSON.parse(String(call.init.body));

test("S4-016-22 a child traveller is sent as a paxes entry with type CH and its age", { skip }, async () => {
  const calls = await recordingClient();
  const r = await request("POST", PATH, operator, searchBody({
    agencyId: scopeId(), supplier_test: "hotelbeds",
    adults: 2, children: 1, childAges: [7], roomOccupancies: [{ adults: 2, children: 1, childAges: [7] }],
  }));
  assert.equal(r.status, 200, r.raw);
  assert.equal(calls.length, 1, "one availability call");
  const occupancy = wireBody(calls[0]!).occupancies?.[0];
  assert.ok(occupancy, JSON.stringify(wireBody(calls[0]!)));
  assert.equal(occupancy.adults, 2);
  const paxes: any[] = occupancy.paxes ?? [];
  assert.deepEqual(paxes.filter((pax) => pax.type === "CH"), [{ type: "CH", age: 7 }],
    "the child is sent with type CH and age 7: " + JSON.stringify(occupancy));
  assert.equal(paxes.filter((pax) => pax.type === "AD").length, 2, "both adults are sent");
  assert.equal(supplierOffers(r.body).length, 1, "the supplier answer is used, not silently skipped");
});

test("S4-016-23 rooms > 1: guests are sent per room from roomOccupancies, never as one wrong occupancy", { skip }, async () => {
  const calls = await recordingClient();
  const r = await request("POST", PATH, operator, searchBody({
    agencyId: scopeId(), supplier_test: "hotelbeds",
    rooms: 2, adults: 3, children: 1, childAges: [4],
    roomOccupancies: [{ adults: 2, children: 0, childAges: [] }, { adults: 1, children: 1, childAges: [4] }],
  }));
  assert.equal(r.status, 200, r.raw);
  if (!calls.length) {
    assert.equal(supplierOffers(r.body).length, 0, "skipping the supplier part means no supplier rows");
    return;
  }
  const occupancies: any[] = wireBody(calls[0]!).occupancies ?? [];
  assert.equal(occupancies.length, 2, "one occupancy per room, never a single merged one: " + JSON.stringify(wireBody(calls[0]!)));
  assert.equal(occupancies[0].adults, 2);
  assert.equal(occupancies[0].children ?? 0, 0);
  assert.equal(occupancies[1].adults, 1);
  assert.deepEqual((occupancies[1].paxes ?? []).filter((pax: any) => pax.type === "CH"), [{ type: "CH", age: 4 }],
    "the second room keeps its child and age: " + JSON.stringify(occupancies[1]));
});

// S4-002 (#319): the breaker is per process, so this case resets it before and after itself.
test("S4-002 an open circuit skips the supplier instantly: own results stay 200, Hotelbeds is not called", { skip }, async () => {
  const { hotelbedsBreaker } = await import("../../server/suppliers/hotelbeds/search") as any;
  hotelbedsBreaker.reset();
  const calls = installMock(async () => { throw new HotelbedsError("UNAVAILABLE", "availability", "HTTP 503"); });
  try {
    const baseline = await request("POST", PATH, operator, searchBody({ agencyId: scopeId() }));
    assert.equal(baseline.status, 200, baseline.raw);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const failed = await request("POST", PATH, operator, searchBody({ agencyId: scopeId(), supplier_test: "hotelbeds" }));
      assert.equal(failed.status, 200, failed.raw);
    }
    assert.equal(calls.length, 5, "the default threshold is five supplier attempts");
    assert.equal(hotelbedsBreaker.state(), "open", "five consecutive failures open the breaker");

    const started = Date.now();
    const r = await request("POST", PATH, operator, searchBody({ agencyId: scopeId(), supplier_test: "hotelbeds" }));
    const elapsed = Date.now() - started;
    assert.equal(r.status, 200, r.raw);
    assert.equal(calls.length, 5, "an open breaker never calls the supplier");
    assert.ok(elapsed < 1_500, "an open circuit answers instantly, took " + elapsed + " ms");
    assert.deepEqual(bareResults(r.body), bareResults(baseline.body), "own results are unchanged while the supplier is open");
    assert.equal(supplierOffers(r.body).length, 0, "the skipped supplier adds no rows");
    assert.ok(!/hotelbeds|HTTP 503|UNAVAILABLE/i.test(r.raw), "no supplier internals leak into the answer");
  } finally {
    hotelbedsBreaker.reset();
  }
});
