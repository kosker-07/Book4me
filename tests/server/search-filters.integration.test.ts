// SEARCH-F1 (#729) — the search response must carry the values the filter panel offers
// (search spec §3.3) and a facets block whose counts describe the whole result set.
// Filter values come only from stored data: no value is guessed, unknown stays null.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "search-filters-integration-secret-32";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: any;
const PW = "integration-password-1";

async function request(method: string, path: string, token: string, body?: unknown) {
  const r = await fetch(base + path, { method, headers: { authorization: "Bearer " + token, "content-type": "application/json" },
                                      body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  return { status: r.status, body: text ? JSON.parse(text) as any : null };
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
beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, hotel_contracts,
    contract_rate_plans, bookings, booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts,
    vouchers, market_groups, fx_rate_history, proforma_counters CASCADE`);
});

const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const checkIn = day(40), mid = day(41), checkOut = day(42);

const POLICY_7 = { freeUntilDays: 7, penaltyType: "nights", penaltyValue: 1, noShowPenaltyType: "percent", noShowPenaltyValue: 100 };
const TERMS_14 = { dueDaysBeforeCheckIn: 14 };

interface World {
  dmc: { own: string; other: string }; sub: { own: string; other: string };
  hotel: { five: string; plain: string; foreign: string; spa: string }; t: { a: string; b: string };
}

async function seed(): Promise<World> {
  const id = () => randomUUID();
  const w: World = { dmc: { own: id(), other: id() }, sub: { own: id(), other: id() },
                     hotel: { five: id(), plain: id(), foreign: id(), spa: id() }, t: { a: "", b: "" } };
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'Own DMC','master',NULL),($2,'Other DMC','master',NULL),($3,'Own Sub','sub',$1),($4,'Other Sub','sub',$2)",
    [w.dmc.own, w.dmc.other, w.sub.own, w.sub.other]);
  for (const [key, role, agency] of [["a", "sub_agency", w.sub.own], ["b", "sub_agency", w.sub.other]] as const) {
    const userId = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)",
      [userId, `filters-${key}@test.local`, hashPassword(PW), role, agency]);
    w.t[key] = issueSession({ sub: userId, role, agencyId: agency, ver: 0 }, process.env.SESSION_SECRET!);
  }

  const hotel = (hotelId: string, owner: string, name: string, category: string | null, amenities: unknown) =>
    pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,category,amenities,status) VALUES ($1,$2,$3,'Antalya',$4,$5::jsonb,'active')",
      [hotelId, owner, name, category, JSON.stringify(amenities)]);
  const plan = async (hotelId: string, board: string, policy: unknown, terms: unknown, net: number, agency: string) => {
    const roomId = id(), planId = id();
    await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,'Double',3,2)", [roomId, hotelId]);
    await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,$3,'EUR',$4::jsonb,$5::jsonb)",
      [planId, roomId, board, JSON.stringify(policy ?? {}), JSON.stringify(terms ?? {})]);
    await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,$3,5),($1,$4,$3,5)", [planId, checkIn, net, mid]);
    await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES ($1,$2,$3,'percent',0)", [agency, hotelId, planId]);
    return planId;
  };

  await hotel(w.hotel.five, w.dmc.own, "Alpha Five Star", "5*", ["WiFi", "Açık Havuz", "Spa", "Aquapark"]);
  await hotel(w.hotel.plain, w.dmc.own, "Beta Budget", null, []);
  await hotel(w.hotel.spa, w.dmc.own, "Delta Spa", "4*", ["Roof Bar"]);
  await hotel(w.hotel.foreign, w.dmc.other, "Gamma Other Tenant", "4*", ["WiFi", "Spa"]);
  await plan(w.hotel.five, "Her Şey Dahil", POLICY_7, TERMS_14, 100, w.sub.own);
  await plan(w.hotel.plain, "Room Only", null, null, 50, w.sub.own);
  await plan(w.hotel.spa, "BB", { ...POLICY_7, freeUntilDays: 0 }, { dueDaysBeforeCheckIn: 0 }, 120, w.sub.own);
  await plan(w.hotel.foreign, "BB", POLICY_7, TERMS_14, 10, w.sub.other);
  return w;
}

const search = (token: string, extra: Record<string, unknown> = {}) => request("POST", "/api/agency/searches", token, {
  checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
  roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"], ...extra
});

test("F1 own-contract offer carries every filter field that has data", { skip }, async () => {
  const w = await seed();
  const r = await search(w.t.a);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const offer = r.body.results.find((x: any) => x.hotel.id === w.hotel.five);
  assert.ok(offer, "the own-contract offer must be returned");
  assert.equal(offer.board, "Her Şey Dahil");
  assert.equal(offer.boardCode, "AI");
  assert.equal(offer.hotel.category, "5*");
  assert.equal(offer.hotel.star, 5);
  assert.equal(offer.hotel.propertyType, null);
  assert.equal(offer.hotel.brand, null);
  assert.deepEqual(offer.amenities, ["pool", "spa", "waterpark", "wifi"]);
  assert.equal(offer.freeCancellation, true);
  assert.equal(offer.freeCancelUntil, day(33) + "T00:00:00");
  assert.equal(offer.prepaymentRequired, true);
  assert.equal(offer.prepayBy, day(26));
  assert.deepEqual(offer.distanceKm, { centre: null, airport: null });
});

test("F2 missing hotel content stays null and is never guessed", { skip }, async () => {
  const w = await seed();
  const r = await search(w.t.a);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const offer = r.body.results.find((x: any) => x.hotel.id === w.hotel.plain);
  assert.ok(offer, "the offer without hotel content must be returned");
  assert.equal(offer.board, "Room Only");
  assert.equal(offer.boardCode, "RO");
  assert.equal(offer.hotel.star, null);
  assert.equal(offer.amenities, null, "an empty amenity list means no data, not an empty filter");
  assert.equal(offer.freeCancellation, null, "no cancellation terms means unknown, not free");
  assert.equal(offer.freeCancelUntil, null);
  assert.equal(offer.prepaymentRequired, null, "no payment terms means unknown, not free of charge");
  assert.equal(offer.prepayBy, null);
  assert.deepEqual(offer.distanceKm, { centre: null, airport: null });
});

test("F3 facets count every value in the result set and bucket unknowns", { skip }, async () => {
  const w = await seed();
  const r = await search(w.t.a);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.pagination.total, 3);
  const f = r.body.facets;
  assert.ok(f, "the response must carry a facets block");
  assert.equal(f.resultCount, 3);
  assert.deepEqual(f.board, [
    { code: "AI", label: "Her Şey Dahil", count: 1 },
    { code: "BB", label: "BB", count: 1 },
    { code: "RO", label: "Room Only", count: 1 }
  ]);
  assert.deepEqual(f.star, [{ value: 5, count: 1 }, { value: 4, count: 1 }]);
  assert.equal(f.starUnknown, 1);
  assert.deepEqual(f.amenities, [
    { key: "pool", count: 1 }, { key: "spa", count: 1 }, { key: "waterpark", count: 1 }, { key: "wifi", count: 1 }
  ]);
  assert.deepEqual(f.freeCancellation, { yes: 1, no: 1, unknown: 1 });
  assert.deepEqual(f.prepayment, { yes: 2, no: 0, unknown: 1 });
  assert.deepEqual(f.propertyType, []);
  assert.deepEqual(f.brand, []);
  assert.deepEqual(f.price, { min: "100.00", max: "240.00", currency: "EUR" });
});

test("F4 another tenant's hotel never reaches results or facet counts", { skip }, async () => {
  const w = await seed();
  const r = await search(w.t.a);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.results.some((x: any) => x.hotel.id === w.hotel.foreign), false);
  assert.equal(r.body.facets.resultCount, 3);
  assert.equal(r.body.facets.star.some((s: any) => s.value === 4 && s.count > 1), false, "the foreign 4* hotel must not be counted");
  assert.deepEqual(r.body.facets.amenities.find((a: any) => a.key === "wifi"), { key: "wifi", count: 1 });
  const other = await search(w.t.b);
  assert.equal(other.status, 200, JSON.stringify(other.body));
  assert.deepEqual(other.body.results.map((x: any) => x.hotel.id), [w.hotel.foreign]);
  assert.deepEqual(other.body.facets.board, [{ code: "BB", label: "BB", count: 1 }]);
  assert.deepEqual(other.body.facets.amenities, [{ key: "spa", count: 1 }, { key: "wifi", count: 1 }]);
});

test("F5 unknown amenity text is dropped and duplicate keys collapse", { skip }, async () => {
  const w = await seed();
  await pool.query("UPDATE hotels SET amenities = $2::jsonb WHERE id = $1",
    [w.hotel.five, JSON.stringify(["WiFi", "wifi", "Spa", " Aquapark ", "Roof Bar"])]);
  const r = await search(w.t.a);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const five = r.body.results.find((x: any) => x.hotel.id === w.hotel.five);
  assert.deepEqual(five.amenities, ["spa", "waterpark", "wifi"]);
  const spa = r.body.results.find((x: any) => x.hotel.id === w.hotel.spa);
  assert.deepEqual(spa.amenities, [], "known-content-but-no-known-key is an empty list, not null");
  assert.equal(r.body.facets.amenities.some((a: any) => a.key === "roof bar"), false);
  assert.equal(r.body.facets.amenities.find((a: any) => a.key === "wifi").count, 1, "duplicates count once per offer");
});

test("F6 the free-cancellation deadline is check-in minus freeUntilDays, local midnight, no offset", { skip }, async () => {
  const w = await seed();
  const r = await search(w.t.a);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const spa = r.body.results.find((x: any) => x.hotel.id === w.hotel.spa);
  assert.equal(spa.freeCancellation, false, "zero free days means no free cancellation window");
  assert.equal(spa.freeCancelUntil, day(40) + "T00:00:00");
  assert.equal(spa.prepaymentRequired, true, "due on the check-in day is still a prepayment");
  assert.equal(spa.prepayBy, day(40));
});

test("F8 Turkish star words are read, not left unknown", { skip }, async () => {
  const { starOf } = await import("../../server/search-filters");
  assert.equal(starOf("4 yıldız"), 4, "the main TR category format must fold ı→i");
  assert.equal(starOf("5 Yıldızlı"), 5);
  const w = await seed();
  await pool.query("UPDATE hotels SET category = '4 yıldız' WHERE id = $1", [w.hotel.spa]);
  const r = await search(w.t.a);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const spa = r.body.results.find((x: any) => x.hotel.id === w.hotel.spa);
  assert.equal(spa.hotel.star, 4);
  assert.equal(r.body.facets.starUnknown, 1, "only the hotel with no category stays unknown");
  assert.deepEqual(r.body.facets.star, [{ value: 5, count: 1 }, { value: 4, count: 1 }]);
});

test("F9 prototype names in stored text never become filter keys", { skip }, async () => {
  const { amenityKeys, boardCode } = await import("../../server/search-filters");
  assert.deepEqual(amenityKeys(["constructor", "pool"]), ["pool"]);
  assert.deepEqual(amenityKeys(["__proto__", "toString", "wifi"]), ["wifi"]);
  assert.deepEqual(amenityKeys([null, { key: "spa" }, 42, "Gym"]), ["fitness", "spa"]);
  assert.equal(boardCode("constructor"), null);
  assert.equal(boardCode("__proto__"), null);
});

test("F7 facets describe the whole filtered result set, not the returned page", { skip }, async () => {
  const w = await seed();
  const all = await search(w.t.a, { limit: 1 });
  assert.equal(all.status, 200, JSON.stringify(all.body));
  assert.equal(all.body.results.length, 1);
  assert.equal(all.body.facets.resultCount, 3, "counts must not shrink to the page size");
  assert.equal(all.body.facets.board.length, 3);
  const filtered = await search(w.t.a, { location: "Alpha", limit: 1 });
  assert.equal(filtered.status, 200, JSON.stringify(filtered.body));
  assert.equal(filtered.body.pagination.total, 1);
  assert.equal(filtered.body.facets.resultCount, 1);
  assert.deepEqual(filtered.body.facets.board, [{ code: "AI", label: "Her Şey Dahil", count: 1 }]);
  assert.deepEqual(filtered.body.facets.star, [{ value: 5, count: 1 }]);
  assert.deepEqual(filtered.body.facets.freeCancellation, { yes: 1, no: 0, unknown: 0 });
  assert.deepEqual(filtered.body.facets.price, { min: "200.00", max: "200.00", currency: "EUR" });
});
