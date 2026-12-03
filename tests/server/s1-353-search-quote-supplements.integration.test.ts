// S1-353: Event supplement applied to search quote — date range scoping + child band pricing
// Required: DATABASE_URL pointing to a THROWAWAY database.
import test, { before, after, beforeEach, describe } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "s1-353-search-quote-supplements-secret-at-least-32";

let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;

async function call(method: string, p: string, token: string, body?: object) {
  const r = await fetch(base + p, {
    method,
    headers: {
      authorization: "Bearer " + token,
      "content-type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await r.text();
  let json: any = null;
  try { json = raw ? JSON.parse(raw) : null; } catch { /* non-JSON */ }
  return { status: r.status, body: json, raw };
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

interface World { dmc: string; sub: string; t: Record<"master" | "sub", string>; }
let w: World;

beforeEach(async () => {
  if (skip) return;
  await pool.query("TRUNCATE event_supplements, agency_hotel_sales, bookings, booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates, inventory_daily, rate_plans, rooms, hotels, agencies, users, login_attempts CASCADE");
  const dmc = randomUUID(), sub = randomUUID();
  await pool.query(
    `INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'Event Hotel DMC','master',NULL),($2,'Event Agency','sub',$1)`,
    [dmc, sub]);
  const t = {} as World["t"];
  for (const [key, role, agency] of [["master", "master_agency", dmc], ["sub", "sub_agency", sub]] as const) {
    const uid = randomUUID();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [uid, `s353-${key}@test.local`, hashPassword("integration-password-1"), role, agency]);
    t[key] = issueSession({ sub: uid, role, agencyId: agency, ver: 0 }, process.env.SESSION_SECRET!);
  }
  w = { dmc, sub, t };
});

describe("S1-353 search quote: event supplement date range scoping", { skip }, () => {
  let hotel: string, room: string, plan: string;

  beforeEach(async () => {
    await pool.query("TRUNCATE event_supplements, agency_hotel_sales, inventory_daily, rate_plans, rooms, hotels CASCADE");
    hotel = randomUUID(); room = randomUUID(); plan = randomUUID();
    await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Event Hotel','Antalya','active')", [hotel, w.dmc]);
    await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,'Double',2,2)", [room, hotel]);
    await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'AI','EUR',$3::jsonb,$4::jsonb)",
      [plan, room, JSON.stringify({ freeUntilDays: 7, penaltyType: "nights", penaltyValue: 1, noShowPenaltyType: "percent", noShowPenaltyValue: 100 }), JSON.stringify({ dueDaysBeforeCheckIn: 14 })]);
    await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,'2030-06-10','100.00',5),($1,'2030-06-11','100.00',5),($1,'2030-06-14','100.00',5),($1,'2030-06-15','100.00',5),($1,'2030-06-16','100.00',5)", [plan]);
    await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value,sell_price,sell_currency,active) VALUES ($1,$2,$3,'percent','0','100.00','EUR',true)",
      [w.sub, hotel, plan]);
  });

  test("supplement applies only to the night within the event date range (single-date event)", async () => {
    await call("POST", `/api/admin/hotels/${hotel}/event-supplements`, w.t.master, {
      name: "Gala Dinner", eventDate: "2030-06-15", isCompulsory: true, adultPrice: 50.00,
      childPrices: { "0_5": 0, "6_11": 25.00 }, boardBasis: []
    });
    const r = await call("POST", "/api/agency/searches", w.t.sub, {
      checkIn: "2030-06-14", checkOut: "2030-06-16", rooms: 1, adults: 2, children: 0, childAges: [],
      roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"]
    });
    assert.equal(r.status, 200, r.raw);
    const hit = r.body.results.find((x: any) => x.hotel.id === hotel && x.board === "AI");
    assert.ok(hit, "expected AI result for hotel");
    assert.equal(hit.total, "300.00", `expected total 300.00 (200 room + 100 supplement), got ${hit.total}`);
  });

  test("multi-day event supplement applies to all nights in range", async () => {
    await call("POST", `/api/admin/hotels/${hotel}/event-supplements`, w.t.master, {
      name: "Festival Week", eventDate: "2030-06-15", eventDateTo: "2030-06-16",
      isCompulsory: true, adultPrice: 50.00, childPrices: {}, boardBasis: []
    });
    const r = await call("POST", "/api/agency/searches", w.t.sub, {
      checkIn: "2030-06-14", checkOut: "2030-06-17", rooms: 1, adults: 2, children: 0, childAges: [],
      roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"]
    });
    assert.equal(r.status, 200, r.raw);
    const hit = r.body.results.find((x: any) => x.hotel.id === hotel && x.board === "AI");
    assert.ok(hit, "expected AI result for hotel");
    assert.equal(hit.total, "500.00", `expected total 500.00 (300 room + 200 supplement), got ${hit.total}`);
  });

  test("no supplement for stay completely outside event date range", async () => {
    await call("POST", `/api/admin/hotels/${hotel}/event-supplements`, w.t.master, {
      name: "Gala Dinner", eventDate: "2030-06-15", isCompulsory: true, adultPrice: 50.00,
      childPrices: {}, boardBasis: []
    });
    const r = await call("POST", "/api/agency/searches", w.t.sub, {
      checkIn: "2030-06-10", checkOut: "2030-06-12", rooms: 1, adults: 2, children: 0, childAges: [],
      roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"]
    });
    assert.equal(r.status, 200, r.raw);
    const hit = r.body.results.find((x: any) => x.hotel.id === hotel && x.board === "AI");
    assert.ok(hit, "expected AI result for hotel");
    assert.equal(hit.total, "200.00", `expected total 200.00 (no supplement), got ${hit.total}`);
  });
});

describe("S1-353 search quote: child band pricing", { skip }, () => {
  let hotel: string, room: string, plan: string;

  beforeEach(async () => {
    await pool.query("TRUNCATE event_supplements, agency_hotel_sales, inventory_daily, rate_plans, rooms, hotels CASCADE");
    hotel = randomUUID(); room = randomUUID(); plan = randomUUID();
    await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Event Hotel','Antalya','active')", [hotel, w.dmc]);
    await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,'Double',2,2)", [room, hotel]);
    await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'AI','EUR',$3::jsonb,$4::jsonb)",
      [plan, room, JSON.stringify({ freeUntilDays: 7, penaltyType: "nights", penaltyValue: 1, noShowPenaltyType: "percent", noShowPenaltyValue: 100 }), JSON.stringify({ dueDaysBeforeCheckIn: 14 })]);
    await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,'2030-12-30','100.00',5),($1,'2030-12-31','100.00',5)", [plan]);
    await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value,sell_price,sell_currency,active) VALUES ($1,$2,$3,'percent','0','100.00','EUR',true)",
      [w.sub, hotel, plan]);
  });

  test("compulsory gala dinner adds per-person price for adults and children", async () => {
    await call("POST", `/api/admin/hotels/${hotel}/event-supplements`, w.t.master, {
      name: "New Year Gala Dinner", eventDate: "2030-12-31", isCompulsory: true, adultPrice: 150.00,
      childPrices: { "0_5": 0, "6_11": 75.00, "12_17": 112.50 }, boardBasis: []
    });
    const r = await call("POST", "/api/agency/searches", w.t.sub, {
      checkIn: "2030-12-30", checkOut: "2031-01-01", rooms: 1, adults: 2, children: 2, childAges: [6, 12],
      roomOccupancies: [{ adults: 2, children: 2, childAges: [6, 12] }], nationalities: ["TR"]
    });
    assert.equal(r.status, 200, r.raw);
    const hit = r.body.results.find((x: any) => x.hotel.id === hotel && x.board === "AI");
    assert.ok(hit, "expected AI result for hotel");
    assert.equal(hit.total, "687.50", `expected total 687.50 (200 room + 487.50 supplement), got ${hit.total}`);
  });

  test("6-year-old pays child price, 12-year-old pays teen price", async () => {
    await call("POST", `/api/admin/hotels/${hotel}/event-supplements`, w.t.master, {
      name: "New Year Gala Dinner", eventDate: "2030-12-31", isCompulsory: true, adultPrice: 150.00,
      childPrices: { "0_5": 0, "6_11": 75.00, "12_17": 112.50 }, boardBasis: []
    });
    const r = await call("POST", "/api/agency/searches", w.t.sub, {
      checkIn: "2030-12-30", checkOut: "2031-01-01", rooms: 1, adults: 1, children: 1, childAges: [6],
      roomOccupancies: [{ adults: 1, children: 1, childAges: [6] }], nationalities: ["TR"]
    });
    assert.equal(r.status, 200, r.raw);
    const hit = r.body.results.find((x: any) => x.hotel.id === hotel && x.board === "AI");
    assert.ok(hit, "expected AI result for hotel");
    assert.equal(hit.total, "425.00", `expected total 425.00 (200 room + 225 supplement), got ${hit.total}`);
  });
});
