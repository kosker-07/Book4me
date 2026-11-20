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

type FakeCalls = { status: number; availability: unknown[] };
const fakeClient = (overrides: Partial<HotelbedsClient> = {}): { client: HotelbedsClient; calls: FakeCalls } => {
  const calls: FakeCalls = { status: 0, availability: [] };
  const client = {
    status: async () => { calls.status++; return { audits: [{ id: "a1" }, { id: "a2" }] }; },
    availability: async (input: unknown) => {
      calls.availability.push(input);
      return { hotels: { hotels: [{ code: 168, rooms: [{ rates: [{ rateKey: "r1" }, { rateKey: "r2" }] }] }, { code: 170, rooms: [{ rates: [{ rateKey: "r3" }] }] }] } };
    },
    ...overrides,
  } as HotelbedsClient;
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
  await db.query("TRUNCATE audit_logs, agencies, users CASCADE");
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
  assert.equal((await db.query("SELECT count(*)::int AS n FROM audit_logs")).rows[0].n, 0);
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
