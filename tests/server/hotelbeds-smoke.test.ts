// S4-048 — operator-only Hotelbeds smoke endpoint. CI never calls Hotelbeds: the client is mocked.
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
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "hotelbeds-smoke-integration-secret-32";
delete process.env.HOTELBEDS_API_KEY;
delete process.env.HOTELBEDS_SECRET;

let db: Pool, server: any, base: string;
let operator: string, backOffice: string, agency: string;

const req = async (token: string | null, body: unknown = {}) => {
  const r = await fetch(base + "/api/operator/suppliers/hotelbeds/smoke", {
    method: "POST",
    headers: { "content-type": "application/json", "x-requested-with": "bed4book", ...(token ? { authorization: "Bearer " + token } : {}) },
    body: JSON.stringify(body),
  });
  const raw = await r.text();
  return { status: r.status, raw, body: raw ? JSON.parse(raw) : null };
};

type FakeCalls = { status: number; availability: any[]; book: any[]; cancel: string[]; lookup: string[] };

const rate = (rateKey: string, net: string, extra: Record<string, unknown> = {}) => ({
  rateKey, net, rateType: "BOOKABLE", rateClass: "PUB", cancellationPolicies: { cancelPolicy: [{ amount: net }] }, ...extra,
});
const availabilityFixture = (rates: any[]) => ({ hotels: { hotels: [{ code: 168, rooms: [{ rates }] }] } });

const defaultAvailability = {
  hotels: { hotels: [
    { code: 168, rooms: [{ rates: [rate("r1", "100.00"), { rateKey: "r2", net: "90.00", rateClass: "NOR", rateType: "BOOKABLE" }] }] },
    { code: 170, rooms: [{ rates: [rate("r3", "120.00")] }] },
  ] },
};

const fakeClient = (overrides: Partial<HotelbedsClient> & { availability?: any } = {}): { client: HotelbedsClient; calls: FakeCalls } => {
  const { availability: fixture, ...rest } = overrides;
  const calls: FakeCalls = { status: 0, availability: [], book: [], cancel: [], lookup: [] };
  const client = {
    status: async () => { calls.status++; return { audits: [{ id: "a1" }, { id: "a2" }] }; },
    availability: async (input: unknown) => { calls.availability.push(input); return fixture ?? defaultAvailability; },
    checkRate: async (rateKey: string) => rate(rateKey, "99.00", { rateType: "BOOKABLE" }),
    book: async (input: any) => {
      calls.book.push(input);
      return { state: "CONFIRMED", reference: "HB-1", clientReference: input.clientReference };
    },
    findByClientReference: async (clientReference: string) => {
      calls.lookup.push(clientReference);
      return { state: "FAILED", reference: null, clientReference };
    },
    bookingDetail: async () => ({}),
    cancel: async (reference: string) => {
      calls.cancel.push(reference);
      return { state: "CANCELLED", reference, clientReference: "" };
    },
    signatureFor: () => "sig",
    ...rest,
  } as unknown as HotelbedsClient;
  return { client, calls };
};

before(async () => {
  if (skip) return;
  db = new Pool({ connectionString: url });
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + server.address().port;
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

test("S4-048 the operator smoke run returns counts and timings, writes an audit row, and leaks no secret", { skip }, async () => {
  process.env.HOTELBEDS_API_KEY = "hb-key-secret-value";
  process.env.HOTELBEDS_SECRET = "hb-hmac-secret-value";
  const { client, calls } = fakeClient();
  setHotelbedsClientForTests(() => client);

  const result = await req(operator);
  assert.equal(result.status, 200);
  assert.equal(result.body.supplier, "hotelbeds");
  assert.equal(result.body.environment, "test");
  assert.equal(result.body.status.ok, true);
  assert.equal(result.body.status.audits, 2);
  assert.equal(typeof result.body.status.durationMs, "number");
  assert.deepEqual(
    { hotels: result.body.availability.hotels, rooms: result.body.availability.rooms, rates: result.body.availability.rates },
    { hotels: 2, rooms: 2, rates: 3 });
  assert.equal(result.body.availability.destination, "PMI");
  assert.equal(result.body.availability.adults, 2);
  assert.equal(typeof result.body.availability.durationMs, "number");
  assert.equal(typeof result.body.totalMs, "number");

  // Fixed test search: PMI, 2 adults, about 60 days ahead, one night.
  const search = calls.availability[0] as any;
  assert.equal(search.destinationCode, "PMI");
  assert.equal(search.adults, 2);
  const leadDays = Math.round((Date.parse(search.checkIn) - Date.now()) / 86_400_000);
  assert.ok(leadDays >= 59 && leadDays <= 61, `lead days ${leadDays}`);
  assert.equal((Date.parse(search.checkOut) - Date.parse(search.checkIn)) / 86_400_000, 1);

  // Neither the response nor the audit row carries a credential.
  assert.ok(!result.raw.includes("hb-key-secret-value") && !result.raw.includes("hb-hmac-secret-value"));
  const rows = (await db.query("SELECT action, entity_type, entity_id, after FROM audit_logs")).rows;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].action, "supplier.hotelbeds.smoke");
  assert.equal(rows[0].entity_type, "supplier");
  assert.equal(rows[0].entity_id, "hotelbeds");
  assert.equal(rows[0].after.availability.hotels, 2);
  assert.ok(!JSON.stringify(rows[0].after).includes("hb-hmac-secret-value"));
});

test("S4-048 the endpoint is disabled without credentials", { skip }, async () => {
  const result = await req(operator);
  assert.equal(result.status, 503);
  assert.equal(result.body.error, "SUPPLIER_DISABLED");
  const audit = (await db.query("SELECT after FROM audit_logs WHERE action = 'supplier.hotelbeds.smoke'")).rows;
  assert.equal(audit.length, 1);
  assert.equal(audit[0].after.error, "SUPPLIER_DISABLED");
  const connection = (await db.query("SELECT status, last_run_at, last_error FROM supplier_connections")).rows[0];
  assert.equal(connection.status, "active");
  assert.ok(connection.last_run_at instanceof Date);
  assert.equal(connection.last_error, "SUPPLIER_DISABLED");
});

test("S4-048 every non-operator role gets the same 404", { skip }, async () => {
  setHotelbedsClientForTests(() => fakeClient().client);
  for (const token of [backOffice, agency]) {
    const result = await req(token);
    assert.equal(result.status, 404);
    assert.equal(result.body.error, "NOT_FOUND");
  }
  const anonymous = await req(null);
  assert.equal(anonymous.status, 401);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM audit_logs")).rows[0].n, 0);
});

test("S4-048 a supplier failure is a 502 with the mapped code and an audit row", { skip }, async () => {
  setHotelbedsClientForTests(() => fakeClient({ status: async () => { throw new HotelbedsError("UNAVAILABLE", "status", "HTTP 500", 500); } }).client);
  const result = await req(operator);
  assert.equal(result.status, 502);
  assert.equal(result.body.error, "SUPPLIER_ERROR");
  assert.equal(result.body.code, "UNAVAILABLE");
  assert.equal(result.body.operation, "status");
  const rows = (await db.query("SELECT after FROM audit_logs")).rows;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].after.ok, false);
  assert.equal(rows[0].after.code, "UNAVAILABLE");
});

test("S4-048 book:true picks the cheapest refundable rate, books, then cancels immediately", { skip }, async () => {
  const availability = availabilityFixture([
    rate("nrf-cheap", "10.00", { rateClass: "NRF", cancellationPolicies: {} }),
    rate("ref-expensive", "150.00"),
    rate("ref-cheap", "95.50"),
  ]);
  const { client, calls } = fakeClient({ availability });
  setHotelbedsClientForTests(() => client);

  const result = await req(operator, { book: true });
  assert.equal(result.status, 200);
  assert.equal(calls.book.length, 1);
  const booked = calls.book[0];
  assert.equal(booked.rateKey, "ref-cheap");
  assert.equal(booked.rateType, "BOOKABLE");
  assert.match(booked.clientReference, /^B4B-TEST-\d{10}$/);
  assert.deepEqual(booked.holder, { name: "BED4BOOK", surname: "SMOKE" });
  assert.equal(booked.guests.length, 2);
  assert.deepEqual(calls.cancel, ["HB-1"]);
  assert.deepEqual(result.body.booking.booked, { state: "CONFIRMED", reference: "HB-1" });
  assert.deepEqual(result.body.booking.cancelled, { state: "CANCELLED", reference: "HB-1" });
  assert.equal(result.body.booking.clientReference, booked.clientReference);
  assert.equal(result.body.booking.rate.rateClass, "PUB");
  assert.equal(typeof result.body.booking.rate.net, "string");

  const rows = (await db.query("SELECT after FROM audit_logs")).rows;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].after.booking.booked.state, "CONFIRMED");
  assert.equal(rows[0].after.booking.cancelled.state, "CANCELLED");
});

test("S4-048 book:true never books a non-refundable rate", { skip }, async () => {
  const { client, calls } = fakeClient({ availability: availabilityFixture([
    rate("nrf-1", "10.00", { rateClass: "NRF", cancellationPolicies: {} }),
    rate("nrf-2", "12.00", { rateClass: "NRF", cancellationPolicies: undefined }),
  ]) });
  setHotelbedsClientForTests(() => client);

  const result = await req(operator, { book: true });
  assert.equal(result.status, 502);
  assert.equal(result.body.error, "NO_REFUNDABLE_RATE");
  assert.equal(result.body.supplier, "hotelbeds");
  assert.equal(calls.book.length, 0);
  assert.equal(calls.cancel.length, 0);
  const rows = (await db.query("SELECT after FROM audit_logs")).rows;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].after.error, "NO_REFUNDABLE_RATE");
});

test("S4-048 book:true re-checks a RECHECK rate (the client does the CheckRate)", { skip }, async () => {
  const { client, calls } = fakeClient({ availability: availabilityFixture([
    rate("recheck-cheap", "80.00", { rateType: "RECHECK" }),
    rate("bookable", "95.00"),
  ]) });
  setHotelbedsClientForTests(() => client);

  const result = await req(operator, { book: true });
  assert.equal(result.status, 200);
  assert.equal(calls.book[0].rateKey, "recheck-cheap");
  assert.equal(calls.book[0].rateType, "RECHECK");
});

test("S4-048 book:true resolves a timed-out booking by clientReference, then cancels it", { skip }, async () => {
  const calls: { lookup: string[]; cancel: string[] } = { lookup: [], cancel: [] };
  const { client } = fakeClient({
    book: async (input: any) => ({ state: "SUPPLIER_UNKNOWN", reference: null, clientReference: input.clientReference }),
    findByClientReference: async (clientReference: string) => {
      calls.lookup.push(clientReference);
      return { state: "CONFIRMED", reference: "HB-9", clientReference };
    },
    cancel: async (reference: string) => {
      calls.cancel.push(reference);
      return { state: "CANCELLED", reference, clientReference: "" };
    },
  });
  setHotelbedsClientForTests(() => client);

  const result = await req(operator, { book: true });
  assert.equal(result.status, 200);
  assert.equal(calls.lookup.length, 1);
  assert.equal(result.body.booking.booked.state, "SUPPLIER_UNKNOWN");
  assert.deepEqual(result.body.booking.lookup, { state: "CONFIRMED", reference: "HB-9" });
  assert.deepEqual(calls.cancel, ["HB-9"]);
});

for (const connection of ["missing", "disabled"]) {
  test(`S4-048e blocks a ${connection} Hotelbeds connection and records an audit`, { skip }, async () => {
    if (connection === "missing") {
      await db.query("DELETE FROM supplier_connections");
    } else {
      await db.query("UPDATE supplier_connections SET status = 'disabled'");
    }
    // An unrelated active connection with the same name cannot enable Hotelbeds.
    await db.query("INSERT INTO supplier_connections(kind, name, status) VALUES ('other', 'Hotelbeds', 'active')");
    let createdClients = 0;
    setHotelbedsClientForTests(() => {
      createdClients++;
      return fakeClient().client;
    });

    const result = await req(operator, { book: true });
    assert.equal(result.status, 409);
    assert.equal(result.body.error, "SUPPLIER_OFF");
    assert.equal(createdClients, 0);
    const { rows } = await db.query("SELECT after FROM audit_logs WHERE action = 'supplier.hotelbeds.smoke'");
    assert.equal(rows.length, 1);
    assert.equal(rows[0].after.error, "SUPPLIER_OFF");
  });
}

test("S4-048f records a safe failure and clears it after a successful run", { skip }, async () => {
  await db.query("UPDATE supplier_connections SET name = 'HOTELBEDS'");
  const upstreamDetail = "private supplier text";
  const { client } = fakeClient();
  client.availability = async () => {
    throw new HotelbedsError("UNAVAILABLE", "availability", upstreamDetail, 500);
  };
  setHotelbedsClientForTests(() => client);
  assert.equal((await req(operator)).status, 502);
  const connection = async () => (await db.query(
    "SELECT status, last_run_at, last_error FROM supplier_connections WHERE kind = 'hotel_api'",
  )).rows[0];
  const failure = await connection();
  assert.equal(failure.status, "active");
  assert.ok(failure.last_run_at instanceof Date);
  assert.equal(failure.last_error, "SUPPLIER_ERROR:availability");

  setHotelbedsClientForTests(() => fakeClient().client);
  assert.equal((await req(operator)).status, 200);
  const success = await connection();
  assert.equal(success.status, "active");
  assert.ok(success.last_run_at >= failure.last_run_at);
  assert.equal(success.last_error, null);
});

test("S4-048 a failed cancellation preserves the confirmed booking reference", { skip }, async () => {
  const { client } = fakeClient();
  client.cancel = async () => { throw new HotelbedsError("UNAVAILABLE", "cancel", "private supplier text", 500); };
  setHotelbedsClientForTests(() => client);
  const result = await req(operator, { book: true });
  assert.equal(result.status, 502);
  assert.equal(result.body.operation, "cancel");
  assert.deepEqual(result.body.booking.booked, { state: "CONFIRMED", reference: "HB-1" });
  assert.equal(result.body.booking.cancelled, null);
  assert.ok(!result.raw.includes("private supplier text"));
  const connection = (await db.query("SELECT status, last_error FROM supplier_connections")).rows[0];
  assert.deepEqual(connection, { status: "active", last_error: "SUPPLIER_ERROR:cancel" });
});

test("S4-048i book:true books the cheapest NOR (Normal) rate when every rate is NOR", { skip }, async () => {
  const { client, calls } = fakeClient({ availability: availabilityFixture([
    rate("nor-expensive", "120.00", { rateClass: "NOR" }),
    rate("nor-cheap", "88.00", { rateClass: "NOR" }),
  ]) });
  setHotelbedsClientForTests(() => client);

  const result = await req(operator, { book: true });
  assert.equal(result.status, 200);
  assert.equal(calls.book.length, 1);
  assert.equal(calls.book[0].rateKey, "nor-cheap");
  assert.equal(result.body.booking.rate.rateClass, "NOR");
  assert.deepEqual(calls.cancel, ["HB-1"]);
  assert.deepEqual(result.body.booking.cancelled, { state: "CANCELLED", reference: "HB-1" });
});

test("S4-048j book:true refuses NRF-only availability and reports safe rate-class counts", { skip }, async () => {
  const { client, calls } = fakeClient({ availability: availabilityFixture([
    rate("nrf-key-a", "10.00", { rateClass: "NRF", cancellationPolicies: undefined }),
    rate("nrf-key-b", "12.00", { rateClass: "NRF", nonRefundable: true }),
  ]) });
  setHotelbedsClientForTests(() => client);

  const result = await req(operator, { book: true });
  assert.equal(result.status, 502);
  assert.equal(result.body.error, "NO_REFUNDABLE_RATE");
  assert.equal(result.body.ratesSeen, 2);
  assert.deepEqual(result.body.byRateClass, { NRF: 2 });
  // Safe counts only: no rateKey, no price, no supplier text.
  assert.ok(!result.raw.includes("nrf-key-a") && !result.raw.includes("nrf-key-b"));
  assert.ok(!result.raw.includes("10.00") && !result.raw.includes("12.00"));
  assert.equal(calls.book.length, 0);
  assert.equal(calls.cancel.length, 0);
  const rows = (await db.query("SELECT after FROM audit_logs")).rows;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].after.error, "NO_REFUNDABLE_RATE");
  assert.equal(rows[0].after.byRateClass.NRF, 2);
});
