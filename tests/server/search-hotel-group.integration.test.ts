// S1.32 (SEARCH-HOTEL-1) — the search response is per hotel: one entry per hotel group (group_key), room
// options inside the card, hotel paging and hotel-counted facets. The flat results/pagination stay until the
// UI task merges (task #1556 step 4). Tests S1-356 and S1-357.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "search-hotel-group-integration-secret-32";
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
  dmc: { one: string; two: string }; sub: { one: string; two: string };
  hotel: { twinA: string; twinB: string; zeta: string; foreign: string }; t: { one: string; two: string };
}

async function seed(): Promise<World> {
  const id = () => randomUUID();
  const w: World = { dmc: { one: id(), two: id() }, sub: { one: id(), two: id() },
                     hotel: { twinA: id(), twinB: id(), zeta: id(), foreign: id() }, t: { one: "", two: "" } };
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'DMC One','master',NULL),($2,'DMC Two','master',NULL),($3,'Sub One','sub',$1),($4,'Sub Two','sub',$2)",
    [w.dmc.one, w.dmc.two, w.sub.one, w.sub.two]);
  for (const [key, agency] of [["one", w.sub.one], ["two", w.sub.two]] as const) {
    const userId = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,'sub_agency',$4)",
      [userId, `hotel-group-${key}@test.local`, hashPassword(PW), agency]);
    w.t[key] = issueSession({ sub: userId, role: "sub_agency", agencyId: agency, ver: 0 }, process.env.SESSION_SECRET!);
  }

  const hotel = (hotelId: string, owner: string, name: string, category: string | null, images: unknown = []) =>
    pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,category,images,status) VALUES ($1,$2,$3,'Antalya',$4,$5::jsonb,'active')",
      [hotelId, owner, name, category, JSON.stringify(images)]);
  const plan = async (hotelId: string, roomName: string, board: string, net: number, sellers: string[]) => {
    const roomId = id(), planId = id();
    await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,$3,3,2)", [roomId, hotelId, roomName]);
    await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,$3,'EUR',$4::jsonb,$5::jsonb)",
      [planId, roomId, board, JSON.stringify(POLICY_7), JSON.stringify(TERMS_14)]);
    await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,$3,5),($1,$4,$3,5)", [planId, checkIn, net, mid]);
    for (const agency of sellers)
      await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES ($1,$2,$3,'percent',0)", [agency, hotelId, planId]);
    return planId;
  };

  // Same hotel name + city twice, owned by two DMCs: hotels.group_key is equal, so it is ONE card.
  await hotel(w.hotel.twinA, w.dmc.one, "Twin Palace", "5*", ["https://img.example/twin-1.jpg", "https://img.example/twin-2.jpg"]);
  await hotel(w.hotel.twinB, w.dmc.two, "Twin Palace", "5*");
  await hotel(w.hotel.zeta, w.dmc.one, "Zeta Inn", "4*");
  await hotel(w.hotel.foreign, w.dmc.two, "Foreign House", "4*");
  await plan(w.hotel.twinA, "Double", "AI", 100, [w.sub.one]);              // equivalent but pricier than twinB AI
  await plan(w.hotel.twinA, "Double", "HB", 95, [w.sub.one]);               // only owner offering HB: a separate winner of the same group
  await plan(w.hotel.twinB, "Double", "AI", 90, [w.sub.one]);               // winner for the AI/Double equivalence key
  await plan(w.hotel.twinB, "Double", "BB", 120, [w.sub.one]);
  await plan(w.hotel.twinB, "Suite", "BB", 130, [w.sub.one]);
  await plan(w.hotel.zeta, "Standard", "RO", 200, [w.sub.one]);
  await plan(w.hotel.foreign, "Double", "AI", 10, [w.sub.two]);             // never visible to Sub One
  return w;
}

const search = (token: string, extra: Record<string, unknown> = {}) => request("POST", "/api/agency/searches", token, {
  checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
  roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"], ...extra
});
const totals = (options: any[]) => options.map(o => o.total);

test("S1-356 one card per hotel group: same hotel from two owners once, price order, hotel total is lowest option, hotel paging, option totals", { skip }, async () => {
  const w = await seed();
  const r = await search(w.t.one);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const hotels = r.body.hotels;
  assert.ok(Array.isArray(hotels), "the response must carry a hotels[] block");
  assert.equal(hotels.length, 2, "two hotel groups, not four room options");
  assert.deepEqual(hotels.map((h: any) => h.hotel.name), ["Twin Palace", "Zeta Inn"], "ascending by the hotel's lowest total");
  const twin = hotels[0];
  assert.equal(twin.total, "180.00", "hotel total is the lowest matching option (90 × 2 nights)");
  assert.equal(twin.roomType, "Double");
  assert.equal(twin.board, "AI");
  assert.equal(twin.optionCount, 4, "every matching option of the same hotel group, from both owners, is inside one card");
  assert.deepEqual(totals(twin.options), ["180.00", "190.00", "240.00", "260.00"], "options are the hotel group's winners, cheapest first");
  assert.equal(twin.image, "https://img.example/twin-1.jpg", "first image or null (S1.33)");
  assert.equal(hotels[1].total, "400.00");
  assert.equal(hotels[1].image, null);

  assert.equal(r.body.hotelPagination.total, 2, "paging counts hotels");
  assert.equal(r.body.hotelPagination.page, 1);
  assert.equal(r.body.hotelCount, 2);
  assert.equal(r.body.optionCount, 5, "hotel and option totals are in the response");
  assert.equal(r.body.pagination.total, 5, "legacy offer pagination stays until the UI task merges");

  const p1 = await search(w.t.one, { limit: 1 });
  assert.equal(p1.status, 200, JSON.stringify(p1.body));
  assert.deepEqual(p1.body.hotels.map((h: any) => h.hotel.name), ["Twin Palace"]);
  assert.equal(p1.body.hotelPagination.hasMore, true);
  assert.equal(p1.body.hotels[0].options.length, 4, "a hotel page carries every option of that hotel");
  const p2 = await search(w.t.one, { limit: 1, page: 2 });
  assert.equal(p2.status, 200, JSON.stringify(p2.body));
  assert.deepEqual(p2.body.hotels.map((h: any) => h.hotel.name), ["Zeta Inn"]);
  assert.equal(p2.body.hotelPagination.hasMore, false);
});

test("S1-356 single-winner rule keeps only the cheapest equivalent option", { skip }, async () => {
  const w = await seed();
  const r = await search(w.t.one);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const twin = r.body.hotels.find((h: any) => h.hotel.name === "Twin Palace");
  const ai = twin.options.filter((o: any) => o.board === "AI");
  assert.equal(ai.length, 1, "the pricier equivalent AI/Double option from the other owner is not a separate winner");
  assert.equal(ai[0].total, "180.00");
  assert.equal(totals(twin.options).includes("200.00"), false, "the equivalent 100 × 2 option is absent");
  assert.equal(r.body.results.filter((o: any) => o.hotel.name === "Twin Palace" && o.total === "200.00").length, 0);
});

test("S1-357 options are cheapest first, facet counts are hotels, foreign tenant options stay out", { skip }, async () => {
  const w = await seed();
  const r = await search(w.t.one);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const twin = r.body.hotels.find((h: any) => h.hotel.name === "Twin Palace");
  assert.deepEqual(totals(twin.options), ["180.00", "190.00", "240.00", "260.00"]);

  const f = r.body.facets;
  assert.equal(f.resultCount, 2, "facets count hotels, not room options");
  const board = (code: string) => f.board.find((b: any) => b.code === code);
  assert.equal(board("AI").count, 1, "the AI board counts the twin hotel once");
  assert.equal(board("BB").count, 1, "the twin hotel has two BB options but counts once");
  assert.equal(board("HB").count, 1, "the HB option from the other owner counts the same hotel once");
  assert.equal(board("RO").count, 1);
  assert.deepEqual(f.star, [{ value: 5, count: 1 }, { value: 4, count: 1 }]);

  assert.equal(r.body.hotels.some((h: any) => h.hotel.name === "Foreign House"), false);
  assert.equal(f.board.some((b: any) => b.count > 1), false, "a foreign tenant option never reaches a count");

  const other = await search(w.t.two);
  assert.equal(other.status, 200, JSON.stringify(other.body));
  assert.deepEqual(other.body.hotels.map((h: any) => h.hotel.name), ["Foreign House"]);
  assert.equal(other.body.hotels[0].total, "20.00");
  assert.equal(other.body.facets.resultCount, 1);
  assert.equal(other.body.facets.board.find((b: any) => b.code === "AI").count, 1);
});
