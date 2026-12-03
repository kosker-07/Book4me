// SEARCH-STATE (#796) — §8 machine-readable search result state, integration (M226).
// Tests first: the wire-up lands in step 3. The fields are additive, so existing callers are unchanged.
//
//   POST /api/agency/searches now also answers:
//     state:   "ok" | "no_offer" | "partial"
//     sources: [{ source: "own", status: "ok" }, { source: "supplier_test", status: "ok" | "skipped" }]
//              the supplier_test entry appears only when supplier_test was asked (operator only).
//   no_offer = 0 own winners and 0 supplier rows.
//   partial  = a requested source was skipped (no client here, so the supplier is skipped).
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import type { Pool } from "pg";
import { VALID_TERMS } from "./fixtures/rate-plan-terms";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "search-state-integration-secret-0001";
delete process.env.HOTELBEDS_API_KEY;
delete process.env.HOTELBEDS_SECRET;

const PATH = "/api/agency/searches";
const DAY = 86_400_000;
const day = (n: number) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);
const stay = { checkIn: day(40), checkOut: day(42) };

let db: Pool, server: Server, base: string;
let issueSession: (payload: any, secret: string) => string;
let setHotelbedsClientForTests: (factory: (() => any) | null) => void;

let operator: string, subUser: string, bareUser: string;
let agency: string, subAgency: string, bareSubAgency: string, hotel: string, plan: string;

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
  await db.query("UPDATE platform_settings SET supplier_test_markup_percent = 0 WHERE id = 1").catch(() => undefined);

  agency = randomUUID();
  hotel = randomUUID();
  plan = randomUUID();
  const secret = process.env.SESSION_SECRET!;
  await db.query("INSERT INTO agencies(id,name,type) VALUES ($1,'State DMC','master')", [agency]);
  subAgency = randomUUID();
  bareSubAgency = randomUUID();
  await db.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'State Sub','sub',$3),($2,'Bare Sub','sub',$3)",
    [subAgency, bareSubAgency, agency]);

  const users: [string, string, string | null][] = [
    ["system_admin", "operator", null],
    ["sub_agency", "sub-user", subAgency],
    ["sub_agency", "bare-user", bareSubAgency],
  ];
  const tokens: Record<string, string> = {};
  for (const [role, email, agencyId] of users) {
    const id = randomUUID();
    await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x',$3,$4)", [id, email + "@test.local", role, agencyId]);
    tokens[email] = issueSession({ sub: id, role, agencyId, ver: 0 }, secret);
  }
  operator = tokens["operator"];
  subUser = tokens["sub-user"];
  bareUser = tokens["bare-user"];

  const room = randomUUID();
  await db.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'State Hotel','Antalya','active')", [hotel, agency]);
  await db.query("INSERT INTO rooms(id,hotel_id,name) VALUES($1,$2,'Double')", [room, hotel]);
  await db.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms)
    VALUES($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)`,
    [plan, room, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  await db.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES($1,$2,100,5),($1,$3,100,5)",
    [plan, stay.checkIn, day(41)]);
  // Only subAgency may sell the plan; bareSubAgency has no sales row, so the search finds no offer.
  await db.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value,active) VALUES($1,$2,$3,'percent',0,true)",
    [subAgency, hotel, plan]);
});

test("SEARCH-STATE-I1: a sub-agency with a published plan answers ok with own as the only source", { skip }, async () => {
  const r = await request("POST", PATH, subUser, searchBody());
  assert.equal(r.status, 200, r.raw);
  assert.equal(r.body.results.length, 1, "the published plan is returned");
  assert.equal(r.body.state, "ok");
  assert.deepEqual(r.body.sources, [{ source: "own", status: "ok" }]);
});

test("SEARCH-STATE-I2: a stay without a contract answers no_offer", { skip }, async () => {
  const r = await request("POST", PATH, bareUser, searchBody());
  assert.equal(r.status, 200, r.raw);
  assert.deepEqual(r.body.results, [], "no plan is sold to this agency");
  assert.equal(r.body.state, "no_offer");
  assert.deepEqual(r.body.sources, [{ source: "own", status: "ok" }]);
});

test("SEARCH-STATE-I3: an operator supplier search without a client answers partial with supplier_test skipped", { skip }, async () => {
  // HB-GRANT (#527): a scoped supplier search is closed until the operator opens that scope, so this
  // fixture needs the grant before supplier_test is actually asked (otherwise the source is never attempted).
  await db.query("INSERT INTO marketplace_distribution_rules(supplier, buyer_agency_id, effect, active) VALUES('hotelbeds',$1,'allow',true)", [subAgency]);
  const r = await request("POST", PATH, operator, searchBody({ agencyId: subAgency, supplier_test: "hotelbeds" }));
  assert.equal(r.status, 200, r.raw);
  assert.equal(r.body.results.length, 1, "own results are kept when the supplier is skipped");
  assert.equal(r.body.state, "partial");
  assert.deepEqual(r.body.sources, [
    { source: "own", status: "ok" },
    { source: "supplier_test", status: "skipped" }
  ]);
});
