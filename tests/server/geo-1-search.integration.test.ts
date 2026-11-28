// GEO-1 (#1436, search spec §3.1/§3.3): hotel coordinates, a bounding-box filter and distance to a point.
// Server only; the map UI is a later task. A hotel without coordinates is never dropped by `near` — it is
// returned with distanceKm null, so "no location known" can never be read as "0 km away".
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "geo-1-search-secret-at-least-32-chars";
process.env.NODE_ENV = process.env.NODE_ENV || "test";

const id = (p: string, n: number) => `${p}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const MASTER = id("a", 1), OTHER = id("a", 2), SUB = id("a", 3), SUB_OTHER = id("a", 4);
const H1 = id("c", 1), H2 = id("c", 2), H3 = id("c", 3), H4 = id("c", 4), H5 = id("c", 5);
const R = (n: number) => id("d", n), RP = (n: number) => id("b", n);
const STAY = {
  checkIn: "2031-06-10", checkOut: "2031-06-13", rooms: 1, adults: 2, children: 0, childAges: [],
  roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"]
};

// H1 sits exactly on the reference point; H2 is ~9 km away; H3 is Istanbul; H4 has no coordinates.
const ANTALYA = { lat: 36.8841, lng: 30.7056 };
const BBOX = { south: 36.8, west: 30.6, north: 37.0, east: 30.9 };

let pool: any, server: Server, base = "";
const tokens: Record<string, string> = {};

async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await res.text();
  let json: any = null; try { json = raw ? JSON.parse(raw) : null; } catch { /* not json */ }
  return { status: res.status, body: json, raw };
}

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  const { hashPassword } = await import("../../server/security");
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;

  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, hotel_contracts, contract_rate_plans,
    agency_hotel_sales, inventory_daily, special_offers, special_offer_rooms, bookings, booking_status_history,
    audit_logs, query_log CASCADE`);
  // TRUNCATE removes the platform owner row that migration 153 seeds; hotel uploads need it.
  await pool.query(`INSERT INTO agencies(name,type,parent_agency_id,active,is_platform_owner)
    SELECT 'BED4BOOK','master',NULL,true,true WHERE NOT EXISTS (SELECT 1 FROM agencies WHERE is_platform_owner)`);
  await pool.query(`INSERT INTO agencies(id,name,type) VALUES ($1,'Geo Master','master'),($2,'Geo Other','master'),($3,'Geo Sub','sub'),($4,'Geo Sub Other','sub')`,
    [MASTER, OTHER, SUB, SUB_OTHER]);
  await pool.query("UPDATE agencies SET parent_agency_id = $1 WHERE id = $2", [MASTER, SUB]);
  await pool.query("UPDATE agencies SET parent_agency_id = $1 WHERE id = $2", [OTHER, SUB_OTHER]);
  await pool.query(`INSERT INTO users(email,password_hash,role,agency_id) VALUES
    ('geo-admin@test.local',$1,'system_admin',NULL),
    ('geo-buyer@test.local',$1,'sub_agency',$2),
    ('geo-other@test.local',$1,'sub_agency',$3)`, [hashPassword("geo-password-1"), SUB, SUB_OTHER]);

  await pool.query(`INSERT INTO hotels(id,owner_agency_id,name,location,status,latitude,longitude) VALUES
    ($1,$6,'Geo Antalya Center','Antalya','active',36.884100,30.705600),
    ($2,$6,'Geo Antalya Periphery','Antalya','active',36.950000,30.750000),
    ($3,$6,'Geo Istanbul','İstanbul','active',41.008200,28.978400),
    ($4,$6,'Geo Unknown','Antalya','active',NULL,NULL),
    ($5,$7,'Geo Other DMC','Antalya','active',36.884100,30.705600)`, [H1, H2, H3, H4, H5, MASTER, OTHER]);
  for (const [n, hotel] of [[1, H1], [2, H2], [3, H3], [4, H4], [5, H5]] as const) {
    await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES($1,$2,'Double',2,2)", [R(n), hotel]);
    await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency) VALUES($1,$2,'BB','EUR')", [RP(n), R(n)]);
  }
  // SUB buys the four Master hotels; the other sub agency buys the Other DMC hotel.
  await pool.query(`INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES
    ($1,$3,$4,'percent',10),($1,$5,$6,'percent',10),($1,$7,$8,'percent',10),($1,$9,$10,'percent',10),
    ($2,$11,$12,'percent',10)`, [SUB, SUB_OTHER, H1, RP(1), H2, RP(2), H3, RP(3), H4, RP(4), H5, RP(5)]);
  await pool.query(`INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment)
    SELECT p, s.d::date, 100, 5
      FROM (VALUES ($1::uuid),($2),($3),($4),($5)) v(p),
           generate_series('2031-06-10'::date, '2031-06-12'::date, '1 day') s(d)`,
    [RP(1), RP(2), RP(3), RP(4), RP(5)]);

  for (const [key, email] of [["admin", "geo-admin@test.local"], ["buyer", "geo-buyer@test.local"], ["other", "geo-other@test.local"]] as const) {
    const login = await call("POST", "/api/auth/login", { email, password: "geo-password-1" });
    assert.equal(login.status, 200, login.raw);
    tokens[key] = login.body.token;
  }
});

after(async () => { if (!skip) { server.close(); await pool.end(); } });

beforeEach(async () => { if (!skip) await pool.query("DELETE FROM hotels WHERE name LIKE 'GEO1-%'"); });

const search = (body: Record<string, unknown>, token = tokens.buyer) => call("POST", "/api/agency/searches", { ...STAY, ...body }, token);
const hotelIds = (body: any) => body.results.map((r: any) => r.hotel.id).sort();

test("GEO1-01 coordinates are saved, returned and range-checked", { skip }, async () => {
  const created = await call("POST", "/api/admin/hotels", { name: "GEO1-01 Hotel", location: "Antalya", latitude: 36.8841, longitude: 30.7056 }, tokens.admin);
  assert.equal(created.status, 201, created.raw);
  const detail = await call("GET", `/api/admin/hotels/${created.body.id}`, undefined, tokens.admin);
  assert.equal(detail.status, 200, detail.raw);
  assert.equal(Number(detail.body.latitude), 36.8841);
  assert.equal(Number(detail.body.longitude), 30.7056);

  for (const bad of [{ latitude: 91, longitude: 30 }, { latitude: -90.000001, longitude: 30 }, { latitude: 36, longitude: 181 }, { latitude: 36 }]) {
    const r = await call("POST", "/api/admin/hotels", { name: "GEO1-01 Bad", location: "Antalya", ...bad }, tokens.admin);
    assert.equal(r.status, 400, JSON.stringify(bad) + " " + r.raw);
    assert.equal(r.body.error, "INVALID_COORDINATES");
  }

  const patched = await call("PATCH", `/api/admin/hotels/${created.body.id}`, { latitude: 37.5 }, tokens.admin);
  assert.equal(patched.status, 400, "a lone latitude would leave an unusable half pair");
  const unchanged = await call("GET", `/api/admin/hotels/${created.body.id}`, undefined, tokens.admin);
  assert.equal(Number(unchanged.body.latitude), 36.8841);

  const moved = await call("PATCH", `/api/admin/hotels/${created.body.id}`, { latitude: 37.5, longitude: 31.25 }, tokens.admin);
  assert.equal(moved.status, 200, moved.raw);
  const afterMove = await call("GET", `/api/admin/hotels/${created.body.id}`, undefined, tokens.admin);
  assert.equal(Number(afterMove.body.latitude), 37.5);
  assert.equal(Number(afterMove.body.longitude), 31.25);
});

test("GEO1-02 bbox keeps only hotels inside the box", { skip }, async () => {
  const all = await search({});
  assert.equal(all.status, 200, all.raw);
  assert.deepEqual(hotelIds(all.body), [H1, H2, H3, H4].sort(), "all four published Master hotels are offerable");

  const inside = await search({ bbox: BBOX });
  assert.equal(inside.status, 200, inside.raw);
  assert.deepEqual(hotelIds(inside.body), [H1, H2].sort(), "Istanbul and the coordinate-less hotel are outside the box");
  assert.equal(inside.body.pagination.total, 2, "pagination counts the filtered set");

  const empty = await search({ bbox: { south: 40.0, west: 20.0, north: 42.0, east: 32.0 } });
  assert.equal(empty.status, 200, empty.raw);
  assert.deepEqual(hotelIds(empty.body), [H3]);

  for (const bad of [
    { south: 37.0, west: 30.6, north: 36.8, east: 30.9 },           // south > north
    { south: 36.8, west: 30.9, north: 37.0, east: 30.6 },           // west > east
    { south: 36.8, west: 30.6, north: 95, east: 30.9 },             // out of range
    { south: 36.8, west: 30.6, north: 37.0 }                        // missing corner
  ]) {
    const r = await search({ bbox: bad });
    assert.equal(r.status, 400, JSON.stringify(bad) + " " + r.raw);
    assert.equal(r.body.error, "INVALID_BBOX");
  }
  const notObject = await search({ bbox: "36.8,30.6,37.0,30.9" });
  assert.equal(notObject.status, 400);
  assert.equal(notObject.body.error, "INVALID_BBOX");
});

test("GEO1-03 near adds distanceKm.near, one decimal, and only then", { skip }, async () => {
  const plain = await search({});
  // Trunk's search filters always return the distanceKm placeholder object; GEO-1 must not add the
  // `near` key unless the caller asked for a distance.
  assert.ok(plain.body.results.every((r: any) => !("near" in r.distanceKm)), "a search without near has no near key");
  assert.ok(plain.body.results.every((r: any) => r.distanceKm.centre === null && r.distanceKm.airport === null), "centre/airport stay untouched");

  const near = await search({ near: ANTALYA });
  assert.equal(near.status, 200, near.raw);
  assert.equal(near.body.results.length, 4);
  const byHotel = new Map(near.body.results.map((r: any) => [r.hotel.id, r]));
  assert.equal((byHotel.get(H1) as any).distanceKm.near, 0, "a hotel on the reference point is 0 km, not null");
  for (const [hotel, coords] of [[H2, { lat: 36.95, lng: 30.75 }], [H3, { lat: 41.0082, lng: 28.9784 }]] as const) {
    const got = (byHotel.get(hotel) as any).distanceKm;
    assert.equal(typeof got.near, "number");
    assert.equal(got.centre, null);
    assert.equal(got.airport, null);
    assert.equal(Math.round(got.near * 10) / 10, got.near, "distanceKm.near is rounded to one decimal");
    assert.ok(Math.abs(got.near - haversineKm(ANTALYA, coords)) < 0.1, `${hotel} distance ${got.near} matches haversine`);
  }

  for (const bad of [{ lat: 91, lng: 30 }, { lat: 36, lng: 181 }, { lat: "x", lng: 30 }, { lat: 36 }]) {
    const r = await search({ near: bad });
    assert.equal(r.status, 400, JSON.stringify(bad) + " " + r.raw);
    assert.equal(r.body.error, "INVALID_COORDINATES");
  }
});

test("GEO1-04 a hotel without coordinates gets distanceKm.near null, never 0", { skip }, async () => {
  const near = await search({ near: ANTALYA });
  assert.equal(near.status, 200, near.raw);
  const unknown = near.body.results.find((r: any) => r.hotel.id === H4);
  assert.ok(unknown, "the coordinate-less hotel is still returned when searching near a point");
  assert.ok("near" in unknown.distanceKm, "the field is present so the client can tell unknown from missing");
  assert.equal(unknown.distanceKm.near, null);
  assert.notEqual(unknown.distanceKm.near, 0);
});

test("GEO1-05 another DMC's hotel never appears", { skip }, async () => {
  const mine = await search({ bbox: BBOX, near: ANTALYA });
  assert.equal(mine.status, 200, mine.raw);
  assert.ok(!hotelIds(mine.body).includes(H5), "the Other DMC hotel is in the box but not published to this buyer");

  const theirs = await search({ bbox: BBOX, near: ANTALYA }, tokens.other);
  assert.equal(theirs.status, 200, theirs.raw);
  assert.deepEqual(hotelIds(theirs.body), [H5], "the same box does return it for its own buyer");
});
