// S1-214: the child price of a room comes from the age bands of THAT hotel's own contract.
// Two hotels publish a room with different child bands; the same child age must cost each hotel's own price,
// an age outside a band is not sold (never the adult price), and search and booking agree on the total.
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "child-age-bands-integration-secret-32";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;

const CHECK_IN = "2031-05-06", CHECK_OUT = "2031-05-08", NIGHTS = ["2031-05-06", "2031-05-07"];

async function request(method: string, p: string, token: string, body?: unknown) {
  const r = await fetch(base + p, { method, headers: { authorization: "Bearer " + token, "content-type": "application/json", "Idempotency-Key": randomUUID() },
    body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: (r.headers.get("content-type") ?? "").includes("json") ? await r.json() as any : null };
}

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword, issueSession } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0); base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });
beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE contract_imports, agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings, booking_status_history,
    booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups, fx_rate_history, proforma_counters CASCADE`);
});

// Hotel A contract: child 2-11.99 stays free (100). Hotel B contract: child 0-5.99 costs 130, child 6-11.99 costs 170.
// Both adults-only prices are 100. Two nights, so the totals are 200 (A) and 260/340 (B).
const BAND_A = { dbl: 100, child_2_adl_1_chd_2_11_99: 100 };
const BAND_B = { dbl: 100, child_2_adl_1_chd_00_05_99: 130, child_2_adl_1_chd_06_11_99: 170 };

async function world() {
  const id = () => randomUUID(), dmc = id(), sub = id();
  await pool.query("UPDATE currencies SET active = true WHERE code = 'EUR'");
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'Band DMC','master',NULL),($2,'Band Sub','sub',$1)", [dmc, sub]);
  const t: Record<string, string> = {};
  for (const [key, role, agencyId] of [["admin", "system_admin", null], ["master", "master_agency", dmc], ["sub", "sub_agency", sub]] as const) {
    const uid = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [uid, `band-${key}-${uid}@test.local`, hashPassword("integration-password-1"), role, agencyId]);
    t[key] = issueSession({ sub: uid, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  }
  const hotels = [
    { key: "A", hotel: id(), room: id(), plan: id(), bands: BAND_A },
    { key: "B", hotel: id(), room: id(), plan: id(), bands: BAND_B }
  ];
  for (const h of hotels) {
    await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,$3,'Antalya','active')", [h.hotel, dmc, `AGE BAND HOTEL ${h.key}`]);
    await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,$3,3,2)", [h.room, h.hotel, `FAMILY ROOM ${h.key}`]);
    await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
      [h.plan, h.room, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
    for (const date of NIGHTS)
      await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment,occupancy_prices) VALUES ($1,$2,$3,5,$4::jsonb)",
        [h.plan, date, 100, JSON.stringify(h.bands)]);
    await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES ($1,$2,$3,'percent',0)",
      [sub, h.hotel, h.plan]);
  }
  const [a, b] = hotels;
  return { t, hotelA: a!.hotel, hotelB: b!.hotel, planA: a!.plan, planB: b!.plan };
}

const search = async (token: string, age: number | null) => {
  const childAges = age === null ? [] : [age];
  const r = await request("POST", "/api/agency/searches", token, { checkIn: CHECK_IN, checkOut: CHECK_OUT, rooms: 1, adults: 2,
    children: childAges.length, childAges, roomOccupancies: [{ adults: 2, children: childAges.length, childAges }], nationalities: ["TR"] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.results as any[];
};
const ofHotel = (results: any[], name: string) => results.find(o => o.hotel.name === name);

test("S1-214a the same child age costs each hotel's own contract band price", { skip }, async () => {
  const w = await world();
  const stored = (await pool.query("SELECT occupancy_prices AS occ FROM inventory_daily WHERE rate_plan_id = $1 ORDER BY stay_date LIMIT 1", [w.planA])).rows[0].occ;
  assert.deepEqual(stored, BAND_A, "hotel A's own occupancy table holds its bands");

  const results = await search(w.t.sub!, 5);
  const a = ofHotel(results, "AGE BAND HOTEL A"), b = ofHotel(results, "AGE BAND HOTEL B");
  assert.ok(a && b, JSON.stringify(results));
  assert.equal(a.total, "200.00", "hotel A: child 5 is inside its free 2-11.99 band");
  assert.equal(b.total, "260.00", "hotel B: child 5 is inside its 0-5.99 band at 130/night");
  assert.equal(a.room.name, "FAMILY ROOM A");
  assert.equal(b.room.name, "FAMILY ROOM B");
});

test("S1-214b each hotel's band limits are inclusive", { skip }, async () => {
  const w = await world();
  const total = async (age: number, name: string) => ofHotel(await search(w.t.sub!, age), name)?.total;

  assert.equal(await total(2, "AGE BAND HOTEL A"), "200.00", "A band minimum 2 is priced");
  assert.equal(await total(11, "AGE BAND HOTEL A"), "200.00", "A band 11.99 upper edge is priced");
  assert.equal(await total(0, "AGE BAND HOTEL B"), "260.00", "B band minimum 0 is priced");
  assert.equal(await total(5, "AGE BAND HOTEL B"), "260.00", "B first band 5.99 upper edge is priced");
  assert.equal(await total(6, "AGE BAND HOTEL B"), "340.00", "B second band starts at 6");
  assert.equal(await total(11, "AGE BAND HOTEL B"), "340.00", "B second band 11.99 upper edge is priced");
});

test("S1-214c an age outside every band is not sold and never falls back to the adult price", { skip }, async () => {
  const w = await world();
  const age1 = await search(w.t.sub!, 1);
  assert.equal(ofHotel(age1, "AGE BAND HOTEL A"), undefined, "age 1 is below hotel A's 2-11.99 band");
  assert.equal(ofHotel(age1, "AGE BAND HOTEL B")?.total, "260.00", "age 1 is inside hotel B's 0-5.99 band");

  assert.equal((await search(w.t.sub!, 12)).length, 0, "age 12 is a child in neither contract");

  const adultsOnly = await search(w.t.sub!, null);
  assert.equal(ofHotel(adultsOnly, "AGE BAND HOTEL A")?.total, "200.00", "two adults still sell at the double price");
  assert.equal(ofHotel(adultsOnly, "AGE BAND HOTEL B")?.total, "200.00", "two adults still sell at the double price");
});

test("S1-214d search total and booking total agree for each hotel's own band", { skip }, async () => {
  const w = await world();
  const results = await search(w.t.sub!, 5);
  const book = (quoteId: string, age: number) => request("POST", "/api/agency/bookings", w.t.sub!, { quoteId,
    guest: { firstName: "Ada", lastName: "Band", adults: 2, children: 1, childAges: [age], email: "band@test.local", phone: "+905551112233", nationality: "TR" },
    otherGuests: [{ firstName: "Adult", lastName: "Guest", type: "adult", nationality: "TR" },
                  { firstName: "Child", lastName: "Guest", type: "child", age, nationality: "TR" }],
    operationNote: "S1-214 child age band" });

  for (const [name, plan, total, nightly] of [
    ["AGE BAND HOTEL A", w.planA, "200.00", "100.00"],
    ["AGE BAND HOTEL B", w.planB, "260.00", "130.00"]
  ] as const) {
    const offer = ofHotel(results, name);
    assert.equal(offer?.total, total, name + " search total");
    const booked = await book(offer!.quoteId, 5);
    assert.equal(booked.status, 201, JSON.stringify(booked.body));
    assert.equal(booked.body.total, offer!.total, name + " booking reuses the hotel's own band price");

    const rows = (await pool.query(
      "SELECT sell_price::numeric(14,2)::text AS p FROM booking_nights WHERE booking_id = $1 ORDER BY stay_date, room_no", [booked.body.id])).rows;
    assert.deepEqual(rows.map((r: any) => r.p), [nightly, nightly], name + " booking nights carry the band price");
    assert.equal(Number((await pool.query("SELECT sum(reserved) AS n FROM inventory_daily WHERE rate_plan_id = $1", [plan])).rows[0].n), 2, name + " one room reserved for two nights");
  }
});
