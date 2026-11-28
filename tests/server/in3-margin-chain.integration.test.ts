/**
 * IN3 (S4-004a) — the supplier TEST net must go through the same exact margin chain as own sell prices.
 * Hotelbeds stays test/operator-only (S4.14): these tests only read the operator search response.
 */
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import type { Pool } from "pg";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "in3-margin-chain-integration-secret";
delete process.env.HOTELBEDS_API_KEY;
delete process.env.HOTELBEDS_SECRET;

const PATH = "/api/agency/searches";
const DAY = 86_400_000;
const day = (n: number) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);
const stay = { checkIn: day(40), checkOut: day(41) }; // one night keeps the boundary assertion exact

let db: Pool, server: Server, base: string;
let issueSession: (payload: any, secret: string) => string;
let setHotelbedsClientForTests: (factory: (() => any) | null) => void;
let operator: string, subUser: string, agency: string, subAgency: string;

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
  supplier_test: "hotelbeds", agencyId: subAgency,
  ...extra,
});

/** One hotel, one refundable rate with the given net. */
const availabilityPayload = (net: string) => ({
  hotels: {
    hotels: [{
      code: "HBT-PMI-1", name: "TEST Mallorca Bay", categoryCode: "4EST",
      destinationCode: "PMI", zoneName: "Playa de Palma",
      rooms: [{
        code: "DBL", name: "Double Room",
        rates: [{
          rateKey: "20261201|20261202|W|1|123|DBL|BB|TR|RO|1~2~0",
          rateType: "BOOKABLE", net, boardCode: "BB", boardName: "Bed and Breakfast",
          rateClass: "NOR", rooms: 1, adults: 2, children: 0,
          cancellationPolicies: { cancelPolicy: [{ from: "2020-01-01T00:00:00", amount: net, currency: "EUR" }] },
        }],
      }],
    }],
  },
});

const installMock = (net: string) => {
  const calls: any[] = [];
  setHotelbedsClientForTests(() => ({
    signatureFor: () => "signature",
    availability: async (input: any) => { calls.push(input); return availabilityPayload(net); },
  } as any));
  return calls;
};

const supplierOffers = (body: any) => (body.results as any[]).filter((item) => item.source === "supplier");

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
  server.close();
  await db.end();
});

beforeEach(async () => {
  if (skip) return;
  setHotelbedsClientForTests(null);
  await db.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales,
    bookings, booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates,
    login_attempts, vouchers, market_groups, fx_rate_history, proforma_counters CASCADE`);
  await db.query(`INSERT INTO platform_settings(id,legal_name,address,tax_office,tax_number)
    VALUES (1,'BED4BOOK Turizm A.Ş.','Antalya, TR','Antalya Kurumlar','1234567890')
    ON CONFLICT (id) DO UPDATE SET legal_name=EXCLUDED.legal_name`);
  await db.query("UPDATE platform_settings SET supplier_test_markup_percent = 0 WHERE id = 1");

  const secret = process.env.SESSION_SECRET!;
  agency = randomUUID();
  subAgency = randomUUID();
  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'IN3 DMC','master')", [agency]);
  await db.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,'IN3 Sub','sub',$2)", [subAgency, agency]);

  const operatorId = randomUUID(), subUserId = randomUUID();
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,'operator@test.local','x','system_admin',NULL),($2,'sub@test.local','x','sub_agency',$3)",
    [operatorId, subUserId, subAgency]);
  operator = issueSession({ sub: operatorId, role: "system_admin", agencyId: null, ver: 0 }, secret);
  subUser = issueSession({ sub: subUserId, role: "sub_agency", agencyId: subAgency, ver: 0 }, secret);
});

test("S4-004a-1 net 4.30 at 5 % sells 4.52: half-up in minor units, not float-truncated to 4.51", { skip }, async () => {
  await db.query("UPDATE platform_settings SET supplier_test_markup_percent = 5 WHERE id = 1");
  installMock("4.30");
  const r = await request("POST", PATH, operator, searchBody());
  assert.equal(r.status, 200, r.raw);
  const [offer] = supplierOffers(r.body);
  assert.ok(offer, "one supplier offer: " + JSON.stringify(r.body.results));
  assert.deepEqual(offer.nights.map((n: any) => n.price), ["4.52"],
    "4.30 × 1.05 = 4.515 exactly; half-up in cents is 4.52");
  assert.equal(offer.total, "4.52");
});

test("S4-004a-2 net 1.15 at 10 % sells 1.27", { skip }, async () => {
  await db.query("UPDATE platform_settings SET supplier_test_markup_percent = 10 WHERE id = 1");
  installMock("1.15");
  const r = await request("POST", PATH, operator, searchBody());
  assert.equal(r.status, 200, r.raw);
  const [offer] = supplierOffers(r.body);
  assert.ok(offer, "one supplier offer: " + JSON.stringify(r.body.results));
  assert.deepEqual(offer.nights.map((n: any) => n.price), ["1.27"],
    "1.15 × 1.10 = 1.265 exactly; half-up in cents is 1.27");
  assert.equal(offer.total, "1.27");
});
