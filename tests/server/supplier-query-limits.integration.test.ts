// S4.15 (#1194) — supplier query limits. Tests first (R7): the implementation lands after these are red.
//
// Contract the implementation must satisfy (option A of the #1194 A/B question):
//
//   store   migration 168: supplier_query_limits(supplier PK, per_minute, per_day, allow_regions,
//           deny_regions, allow_hotels, deny_hotels, cache_first, updated_at) and Postgres usage
//           counters that survive a restart: supplier_query_usage_minute(supplier, window_start, count)
//           and supplier_query_usage_day(supplier, day, count, warned).
//   route   GET/PUT /api/operator/integrations/limits[/:supplier], system_admin only (403 otherwise),
//           camelCase JSON in and out; a bad value is 400 VALIDATION_FAILED; every write is audited with
//           before and after values as 'integration.limits_updated'.
//   search  POST /api/agency/searches with supplier_test=hotelbeds:
//           - a cap hit (minute or day) skips the supplier, never the own rows (S4-050);
//           - a destination outside the allow list, or inside the deny list, is never queried (S4-051);
//           - hotel deny/allow lists filter the supplier offers that come back (S4-051);
//           - a skip writes audit_logs 'supplier.limit_skipped' with { reason } (S4-050/051);
//           - at 80 % of the day cap one audit_logs 'supplier.limit_warning' is written per supplier per
//             day, addressed to the owner and ATLAS (S4-055).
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
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "supplier-query-limits-integration-secret";
delete process.env.HOTELBEDS_API_KEY;
delete process.env.HOTELBEDS_SECRET;

const SEARCH = "/api/agency/searches";
const LIMITS = "/api/operator/integrations/limits";
const DAY = 86_400_000;
const day = (n: number) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);
const stay = { checkIn: day(40), checkOut: day(42) };

let db: Pool, server: Server, base: string;
let issueSession: (payload: any, secret: string) => string;
let setHotelbedsClientForTests: (factory: (() => any) | null) => void;

let operator: string, subUser: string, office: string;
let agency: string, subAgency: string, hotel: string, plan: string;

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
  agencyId: subAgency, supplier_test: "hotelbeds",
  ...extra,
});

const availabilityPayload = (hotelCode = "HBT-PMI-1") => ({
  hotels: {
    hotels: [{
      code: hotelCode, name: "TEST Mallorca Bay", categoryCode: "4EST",
      destinationCode: "PMI", zoneName: "Playa de Palma",
      rooms: [{ code: "DBL", name: "Double Room", rates: [{
        rateKey: `${hotelCode}|20261201|20261203|W|1|123|DBL|BB|TR|RO|1~2~0`,
        rateType: "BOOKABLE", net: "200.00", boardCode: "BB", boardName: "Bed and Breakfast",
        rateClass: "NOR", rooms: 1, adults: 2, children: 0,
        cancellationPolicies: { cancelPolicy: [{ from: "2020-01-01T00:00:00", amount: "200.00", currency: "EUR" }] },
      }] }],
    }],
  },
});

const installMock = (hotelCode = "HBT-PMI-1") => {
  const calls: any[] = [];
  setHotelbedsClientForTests(() => ({
    signatureFor: () => "signature",
    availability: async (input: any) => { calls.push(input); return availabilityPayload(hotelCode); },
    checkRate: async () => { throw new Error("unexpected checkRate"); },
    book: async () => { throw new Error("unexpected book"); },
    findByClientReference: async () => { throw new Error("unexpected findByClientReference"); },
    status: async () => { throw new Error("unexpected status"); },
    bookingDetail: async () => { throw new Error("unexpected bookingDetail"); },
    cancel: async () => { throw new Error("unexpected cancel"); },
  }) as any);
  return calls;
};

const supplierOffers = (body: any) => (body.results as any[]).filter((item) => item.source === "supplier");
const ownOffers = (body: any) => (body.results as any[]).filter((item) => item.source !== "supplier");

const audits = async (action: string) => (await db.query(
  "SELECT entity_id, before, after FROM audit_logs WHERE action = $1 ORDER BY created_at", [action])).rows;

const putLimits = (supplier: string, body: unknown, token = operator) => request("PUT", `${LIMITS}/${supplier}`, token, body);

before(async () => {
  if (skip) return;
  ({ pool: db } = await import("../../server/db") as any);
  ({ issueSession } = await import("../../server/security") as any);
  ({ setHotelbedsClientForTests } = await import("../../server/suppliers/hotelbeds/smoke-routes"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});

const clearLimitState = async () => {
  await db.query("DELETE FROM supplier_query_limits").catch(() => undefined);
  await db.query("DELETE FROM supplier_query_usage_minute").catch(() => undefined);
  await db.query("DELETE FROM supplier_query_usage_day").catch(() => undefined);
  await db.query("DELETE FROM owner_notifications WHERE event_key LIKE 'supplier_limit:%'").catch(() => undefined);
};

after(async () => {
  if (skip) return;
  setHotelbedsClientForTests(null);
  server.close();
  await clearLimitState();
  await db.end();
});

beforeEach(async () => {
  if (skip) return;
  setHotelbedsClientForTests(null);
  await db.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales,
    bookings, booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates,
    login_attempts, vouchers, market_groups, fx_rate_history, proforma_counters,
    marketplace_distribution_rules CASCADE`);
  await clearLimitState();

  agency = randomUUID(); subAgency = randomUUID(); hotel = randomUUID(); plan = randomUUID();
  const secret = process.env.SESSION_SECRET!;
  await db.query("INSERT INTO agencies(id,name,type) VALUES ($1,'Limit DMC','master')", [agency]);
  await db.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'Limit Sub','sub',$2)", [subAgency, agency]);
  // HB-GRANT composition: supplier offers are gated by a distribution grant; limits only apply to a
  // visible supplier, so the fixture opens hotelbeds to the searched sub-agency like a real operator would.
  await db.query("INSERT INTO marketplace_distribution_rules(supplier, buyer_agency_id, effect, active, platform_margin_percent) VALUES ('hotelbeds', $1, 'allow', true, 0)", [subAgency]);

  const users: [string, string, string | null][] = [
    ["system_admin", "operator", null],
    ["sub_agency", "sub-user", subAgency],
    ["back_office", "office-user", null],
  ];
  const tokens: Record<string, string> = {};
  for (const [role, email, agencyId] of users) {
    const id = randomUUID();
    await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x',$3,$4)", [id, email + "@test.local", role, agencyId]);
    tokens[email] = issueSession({ sub: id, role, agencyId, ver: 0 }, secret);
  }
  operator = tokens["operator"]; subUser = tokens["sub-user"]; office = tokens["office-user"];

  const room = randomUUID();
  await db.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'Own Limit Hotel','Antalya','active')", [hotel, agency]);
  await db.query("INSERT INTO rooms(id,hotel_id,name) VALUES($1,$2,'Double')", [room, hotel]);
  await db.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms)
    VALUES($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)`,
    [plan, room, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  await db.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES($1,$2,100,5),($1,$3,100,5)",
    [plan, stay.checkIn, day(41)]);
  await db.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value,active) VALUES($1,$2,$3,'percent',0,true)",
    [subAgency, hotel, plan]);
});

test("S4-055a operator limits API: read, write, validation 400, non-admin 403, audit before -> after", { skip }, async () => {
  const denied = await request("GET", LIMITS, office);
  assert.equal(denied.status, 403, denied.raw);
  assert.equal((await putLimits("hotelbeds", { perMinute: 5 }, subUser)).status, 403);

  const before = await request("GET", LIMITS, operator);
  assert.equal(before.status, 200, before.raw);
  assert.deepEqual(before.body.items[0], {
    supplier: "hotelbeds", perMinute: null, perDay: null, allowRegions: [], denyRegions: [],
    allowHotels: [], denyHotels: [], cacheFirst: false
  });

  const bad = await putLimits("hotelbeds", { perMinute: 0 });
  assert.equal(bad.status, 400, bad.raw);
  assert.equal(bad.body.fields.perMinute, "POSITIVE_INT");
  assert.equal((await putLimits("hotelbeds", { nope: 1 })).status, 400);
  assert.equal((await putLimits("unknown-supplier", { perMinute: 1 })).status, 404);

  const ok = await putLimits("hotelbeds", { perMinute: 30, perDay: 400, denyRegions: ["PMI"], allowHotels: ["HBT-PMI-1"], cacheFirst: true });
  assert.equal(ok.status, 200, ok.raw);
  assert.equal(ok.body.perMinute, 30);
  assert.equal(ok.body.perDay, 400);
  assert.deepEqual(ok.body.denyRegions, ["PMI"]);
  assert.deepEqual(ok.body.allowHotels, ["HBT-PMI-1"]);
  assert.equal(ok.body.cacheFirst, true);

  const rows = await audits("integration.limits_updated");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].entity_id, "hotelbeds");
  assert.equal(rows[0].before.perMinute, null);
  assert.equal(rows[0].after.perMinute, 30);
  assert.deepEqual(rows[0].after.denyRegions, ["PMI"]);

  const after = await request("GET", LIMITS, operator);
  assert.equal(after.body.items[0].perMinute, 30);
});

test("S4-050a minute cap: the second search skips the supplier and still returns our own rows", { skip }, async () => {
  await putLimits("hotelbeds", { perMinute: 1, perDay: 100 });
  const calls = installMock();

  const first = await request("POST", SEARCH, operator, searchBody());
  assert.equal(first.status, 200, first.raw);
  assert.equal(supplierOffers(first.body).length, 1, first.raw);
  assert.equal(calls.length, 1);

  const second = await request("POST", SEARCH, operator, searchBody());
  assert.equal(second.status, 200, second.raw);
  assert.equal(calls.length, 1, "no second availability call inside the same minute");
  assert.equal(supplierOffers(second.body).length, 0);
  assert.equal(ownOffers(second.body).length, 1, "own products still return");
  assert.equal(ownOffers(second.body)[0].total, "200.00");

  const skipped = await audits("supplier.limit_skipped");
  assert.equal(skipped.length, 1);
  assert.equal(skipped[0].entity_id, "hotelbeds");
  assert.equal(skipped[0].after.reason, "MINUTE_CAP");
});

test("S4-050c minute cap is claimed atomically: 12 parallel searches with perMinute=2 make exactly 2 supplier calls", { skip }, async () => {
  await putLimits("hotelbeds", { perMinute: 2, perDay: 100 });
  const calls = installMock();

  const results = await Promise.all(Array.from({ length: 12 }, () => request("POST", SEARCH, operator, searchBody())));
  assert.ok(results.every((r) => r.status === 200), results.map((r) => r.raw).join("\n"));
  assert.equal(calls.length, 2, "the minute cap is claimed atomically and never overrun");
  assert.equal(results.filter((r) => supplierOffers(r.body).length === 1).length, 2);
  assert.equal(results.filter((r) => ownOffers(r.body).length === 1).length, 12, "own rows return on every search");

  const usage = (await db.query("SELECT count FROM supplier_query_usage_minute WHERE supplier = 'hotelbeds'")).rows[0];
  assert.equal(Number(usage.count), 2, "only accepted queries are counted");
  const skipped = await audits("supplier.limit_skipped");
  assert.equal(skipped.length, 10);
  assert.ok(skipped.every((row) => row.after.reason === "MINUTE_CAP"));
});

test("S4-050b day cap counts across minutes and is stored in Postgres", { skip }, async () => {
  await putLimits("hotelbeds", { perDay: 1 });
  const calls = installMock();

  await db.query("DELETE FROM supplier_query_usage_minute");
  await request("POST", SEARCH, operator, searchBody());
  await db.query("DELETE FROM supplier_query_usage_minute"); // a new minute, same day
  const second = await request("POST", SEARCH, operator, searchBody());

  assert.equal(calls.length, 1, "the day counter survives a minute rollover");
  assert.equal(supplierOffers(second.body).length, 0);
  assert.equal(ownOffers(second.body).length, 1);
  const usage = (await db.query("SELECT count FROM supplier_query_usage_day WHERE supplier = 'hotelbeds'")).rows[0];
  assert.equal(Number(usage.count), 1);
  const skipped = await audits("supplier.limit_skipped");
  assert.equal(skipped[0].after.reason, "DAY_CAP");
});

test("S4-051a deny region: the supplier is never called for a denied destination", { skip }, async () => {
  await putLimits("hotelbeds", { denyRegions: ["PMI"] });
  const calls = installMock();
  const r = await request("POST", SEARCH, operator, searchBody({ supplierDestination: "PMI" }));
  assert.equal(r.status, 200, r.raw);
  assert.equal(calls.length, 0, "no availability call for a denied region");
  assert.equal(supplierOffers(r.body).length, 0);
  assert.equal(ownOffers(r.body).length, 1, "own rows are kept");
  assert.equal((await audits("supplier.limit_skipped"))[0].after.reason, "REGION_DENIED");
});

test("S4-051b allow region: a destination outside the allow list is not queried", { skip }, async () => {
  await putLimits("hotelbeds", { allowRegions: ["MAD"] });
  const calls = installMock();
  const r = await request("POST", SEARCH, operator, searchBody({ supplierDestination: "PMI" }));
  assert.equal(calls.length, 0);
  assert.equal(supplierOffers(r.body).length, 0);
  assert.equal(ownOffers(r.body).length, 1);
  assert.equal((await audits("supplier.limit_skipped"))[0].after.reason, "REGION_NOT_ALLOWED");

  const allowed = await putLimits("hotelbeds", { allowRegions: ["PMI"] });
  assert.equal(allowed.status, 200);
  const r2 = await request("POST", SEARCH, operator, searchBody({ supplierDestination: "PMI" }));
  assert.equal(calls.length, 1, "the allowed destination is queried");
  assert.equal(supplierOffers(r2.body).length, 1);
});

test("S4-051d allow region: an empty destination is refused, never treated as allowed", { skip }, async () => {
  const { checkSupplierQuery } = await import("../../server/suppliers/limits");
  await putLimits("hotelbeds", { allowRegions: ["MAD"] });

  for (const region of [undefined, null, "", "   "]) {
    const decision = await checkSupplierQuery(db as any, "hotelbeds", { region });
    assert.equal(decision.allowed, false, `region ${JSON.stringify(region)} must not pass an allow list`);
    assert.equal(decision.reason, "REGION_NOT_ALLOWED");
  }
  const counted = await db.query("SELECT count FROM supplier_query_usage_day WHERE supplier = 'hotelbeds'");
  assert.equal(counted.rows.length, 0, "a refused query is not counted");

  const open = await checkSupplierQuery(db as any, "hotelbeds", { region: "MAD" });
  assert.equal(open.allowed, true);
});

test("S4-051c hotel deny: allowed hotel list filters supplier offers by hotelCode", { skip }, async () => {
  await putLimits("hotelbeds", { allowHotels: ["HBT-OTHER"] });
  const calls = installMock("HBT-PMI-1");
  const r = await request("POST", SEARCH, operator, searchBody());
  assert.equal(calls.length, 1, "the region is allowed, so the call is made");
  assert.equal(supplierOffers(r.body).length, 0, "offers outside the allowed hotel list are dropped");
  assert.equal(ownOffers(r.body).length, 1);

  await putLimits("hotelbeds", { denyHotels: ["HBT-PMI-1"] });
  const r2 = await request("POST", SEARCH, operator, searchBody());
  assert.equal(supplierOffers(r2.body).length, 0);
});

test("S4-055b 80 % day warning: one audit per supplier per day, tagged for owner and ATLAS", { skip }, async () => {
  await putLimits("hotelbeds", { perDay: 10 });
  installMock();
  for (let i = 0; i < 8; i++) {
    await db.query("DELETE FROM supplier_query_usage_minute");
    const r = await request("POST", SEARCH, operator, searchBody());
    assert.equal(r.status, 200, r.raw);
  }
  const warnings = await audits("supplier.limit_warning");
  assert.equal(warnings.length, 1, "only one warning per supplier per day");
  assert.equal(warnings[0].entity_id, "hotelbeds");
  assert.deepEqual(warnings[0].after.recipients, ["owner", "ATLAS"]);
  assert.equal(warnings[0].after.used, 8);
  assert.equal(warnings[0].after.perDay, 10);
  const alert = await db.query("SELECT summary, channel FROM owner_notifications WHERE event_key = $1",
    [`supplier_limit:hotelbeds:${new Date().toISOString().slice(0, 10)}`]);
  assert.equal(alert.rows.length, 1, "the owner gets a real alert, not only an audit row");
  assert.match(alert.rows[0].summary, /8\/10/);

  await db.query("DELETE FROM supplier_query_usage_minute");
  await request("POST", SEARCH, operator, searchBody());
  assert.equal((await audits("supplier.limit_warning")).length, 1, "no second warning on the same day");
});

test("S4-050d day-cap refusal does not use minute capacity: raising the day cap allows the next search", { skip }, async () => {
  await putLimits("hotelbeds", { perMinute: 2, perDay: 1 });
  const calls = installMock();

  assert.equal((await request("POST", SEARCH, operator, searchBody())).status, 200);
  assert.equal(calls.length, 1);
  const refused = await request("POST", SEARCH, operator, searchBody());
  assert.equal(refused.status, 200, refused.raw);
  assert.equal(calls.length, 1, "the day cap skips the supplier");
  const minute = (await db.query("SELECT count FROM supplier_query_usage_minute WHERE supplier = 'hotelbeds'")).rows[0];
  assert.equal(Number(minute.count), 1, "the refused search gave back its minute claim");

  await putLimits("hotelbeds", { perDay: 10 });
  const afterRaise = await request("POST", SEARCH, operator, searchBody());
  assert.equal(afterRaise.status, 200, afterRaise.raw);
  assert.equal(calls.length, 2, "the raised day cap is usable inside the same minute");
  assert.equal(supplierOffers(afterRaise.body).length, 1);
});

test("S4-051e writing an allow list clears a conflicting deny list, so the destination is queried", { skip }, async () => {
  const denied = await putLimits("hotelbeds", { denyRegions: ["PMI"] });
  assert.deepEqual(denied.body.denyRegions, ["PMI"]);
  const allowed = await putLimits("hotelbeds", { allowRegions: ["PMI"] });
  assert.equal(allowed.status, 200, allowed.raw);
  assert.deepEqual(allowed.body.allowRegions, ["PMI"]);
  assert.deepEqual(allowed.body.denyRegions, [], "the stale deny entry is gone");

  const calls = installMock();
  const search = await request("POST", SEARCH, operator, searchBody());
  assert.equal(search.status, 200, search.raw);
  assert.equal(calls.length, 1, "the allow list wins, the destination is queried");
  assert.equal(supplierOffers(search.body).length, 1);
});

test("S4-055c a failed warning audit still notifies the owner; a failed notification releases the day claim", { skip }, async () => {
  const { deliverDayWarning } = await import("../../server/suppliers/limits");
  const today = new Date().toISOString().slice(0, 10);
  await db.query("INSERT INTO supplier_query_usage_day(supplier, day, count, warned) VALUES('hotelbeds', $1::date, 8, true)", [today]);
  const warned = async () => Boolean((await db.query(
    "SELECT warned FROM supplier_query_usage_day WHERE supplier = 'hotelbeds' AND day = $1::date", [today])).rows[0].warned);
  const warning = { used: 8, perDay: 10, recipients: ["owner", "ATLAS"] as ["owner", "ATLAS"] };

  const sent: string[] = [];
  const delivered = await deliverDayWarning(db, "hotelbeds", today, warning, {
    audit: () => { throw new Error("audit down"); },
    notify: async (message) => { sent.push(message); }
  });
  assert.equal(delivered, true);
  assert.equal(sent.length, 1, "an audit failure never stops the owner notification");
  assert.match(sent[0], /8\/10/);
  assert.equal(await warned(), true, "a delivered warning stays claimed for the day");

  const retried: string[] = [];
  const failed = await deliverDayWarning(db, "hotelbeds", today, warning, {
    audit: async () => undefined,
    notify: async () => { throw new Error("mail down"); }
  });
  assert.equal(failed, false);
  assert.equal(retried.length, 0);
  assert.equal(await warned(), false, "a failed notification leaves the warning eligible for retry");
});
