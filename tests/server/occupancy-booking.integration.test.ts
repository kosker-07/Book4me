import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "occupancy-booking-integration-secret-at-least-32";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;
const CRYSTAL = readFileSync(path.join(__dirname, "fixtures", "S27 Crystal Hotels PriceList_Europe & UK(1).xlsx"));
async function request(method: string, p: string, token: string, body?: unknown) {
  const isFile = Buffer.isBuffer(body);
  const r = await fetch(base + p, { method, headers: { authorization: "Bearer " + token, "content-type": isFile ? "application/octet-stream" : "application/json", "Idempotency-Key": randomUUID() },
    body: body === undefined ? undefined : isFile ? body as Buffer : JSON.stringify(body) });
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

// Crystal De Luxe, "STANDARD ROOM LAND VIEW", first period 2027-03-05..18: dbl 120, sgl 90, dbl+exb 162, 2 ad + 1 chd (2-11.99) 120,
// min stay 3, release 1, allotment 4.
async function world() {
  const id = () => randomUUID(), dmc = id(), sub = id();
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'Crystal DMC','master',NULL),($2,'Crystal Sub','sub',$1)", [dmc, sub]);
  const t: Record<string, string> = {};
  for (const [key, role, agencyId] of [["admin", "system_admin", null], ["master", "master_agency", dmc], ["sub", "sub_agency", sub]] as const) {
    const uid = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [uid, `occ-${key}@test.local`, hashPassword("integration-password-1"), role, agencyId]);
    t[key] = issueSession({ sub: uid, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  }
  const pre = await request("POST", "/api/contracts/import/preview", t.master!, CRYSTAL);
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  const deluxe = pre.body.hotels.find((h: any) => h.name === "CRYSTAL DE LUXE");
  assert.ok(deluxe, "the test workbook contains the intended hotel");
  // Explicit values for this isolated positive fixture; real uploads still refuse missing capacity.
  const capacities = (deluxe.capacityMissing as string[]).map(name => ({ hotel: deluxe.name, name, adults: 3, children: 2 }));
  const confirmed = await request("POST", `/api/contracts/import/${pre.body.importId}/confirm`, t.master!,
    { ...VALID_TERMS, hotels: [deluxe.index], capacities });
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
  const actual = (await pool.query("SELECT max_adults, max_children FROM rooms WHERE name LIKE 'STANDARD ROOM LAND VIEW%'")).rows[0];
  assert.deepEqual(actual, { max_adults: 3, max_children: 2 }, "the confirmed fixture capacity is stored, not patched afterward");
  await pool.query("UPDATE hotels SET status = 'active'");
  const plan = (await pool.query("SELECT p.id FROM rate_plans p JOIN rooms r ON r.id = p.room_id WHERE r.name LIKE 'STANDARD ROOM LAND VIEW%'")).rows[0].id;
  assert.equal((await request("POST", "/api/admin/publications", t.admin!, { ratePlanId: plan, agencyId: sub, markupType: "percent", markupValue: 0 })).status, 201);
  const contract = (await pool.query("SELECT hc.id FROM hotel_contracts hc JOIN contract_rate_plans crp ON crp.contract_id = hc.id WHERE crp.rate_plan_id = $1", [plan])).rows[0].id;
  return { t, plan, contract, importId: pre.body.importId, deluxe };
}
const search = async (token: string, rooms: { adults: number; childAges: number[] }[], checkIn = "2027-03-06", checkOut = "2027-03-09") => {
  const adults = rooms.reduce((s, r) => s + r.adults, 0), ages = rooms.flatMap(r => r.childAges);
  const r = await request("POST", "/api/agency/searches", token, { checkIn, checkOut, rooms: rooms.length, adults, children: ages.length, childAges: ages,
    roomOccupancies: rooms.map(r => ({ adults: r.adults, children: r.childAges.length, childAges: r.childAges })), nationalities: ["TR"] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.results as any[];
};

test("X10 Excel prices by occupancy: single, double, triple, child free, unpriced occupancies not sold", { skip }, async () => {
  const w = await world();
  const total = async (rooms: { adults: number; childAges: number[] }[]) => (await search(w.t.sub!, rooms)).map(o => o.total);
  assert.deepEqual(await total([{ adults: 2, childAges: [] }]), ["360.00"], "3 nights x 120");
  assert.deepEqual(await total([{ adults: 1, childAges: [] }]), ["270.00"], "single 90");
  assert.deepEqual(await total([{ adults: 3, childAges: [] }]), ["486.00"], "double + extra bed 162");
  assert.deepEqual(await total([{ adults: 2, childAges: [5] }]), ["360.00"], "child 2-11.99 stays free");
  assert.deepEqual(await total([{ adults: 2, childAges: [1] }]), [], "infant is not priced in this contract: not sold");
  assert.deepEqual(await total([{ adults: 2, childAges: [] }, { adults: 1, childAges: [] }]), ["630.00"], "two rooms priced separately: (120 + 90) x 3");
});

test("X11 min stay and release from the contract", { skip }, async () => {
  const w = await world();
  assert.equal((await search(w.t.sub!, [{ adults: 2, childAges: [] }], "2027-03-06", "2027-03-08")).length, 0, "2 nights < min stay 3");
  assert.equal((await search(w.t.sub!, [{ adults: 2, childAges: [] }], "2027-03-06", "2027-03-09")).length, 1);
  await pool.query("UPDATE inventory_daily SET release_days = 365 WHERE rate_plan_id = $1", [w.plan]);
  assert.equal((await search(w.t.sub!, [{ adults: 2, childAges: [] }])).length, 0, "inside the release period: closed");
});

test("X13 default 21-night maximum stay and contract override (S1-213)", { skip }, async () => {
  const w = await world();
  const addDays = (d: string, n: number) => new Date(Date.parse(d + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
  const fillNights = (from: string, nights: number) => pool.query(
    `INSERT INTO inventory_daily(rate_plan_id, stay_date, price, allotment, min_stay, release_days, occupancy_prices)
     SELECT $1, d::date, 120.00, 4, 3, 1,
            (SELECT occupancy_prices FROM inventory_daily WHERE rate_plan_id = $1 ORDER BY stay_date LIMIT 1)
       FROM unnest($2::text[]) d
     ON CONFLICT (rate_plan_id, stay_date) DO UPDATE SET allotment = 4, reserved = 0`,
    [w.plan, Array.from({ length: nights }, (_, i) => addDays(from, i))]);
  const checkIn = "2027-03-06";
  const offers = async (nights: number) => search(w.t.sub!, [{ adults: 2, childAges: [] }], checkIn, addDays(checkIn, nights));
  await pool.query("UPDATE hotel_contracts SET valid_to = '2027-05-31' WHERE id = $1", [w.contract]);
  await fillNights(checkIn, 29);

  assert.equal((await offers(21)).length, 1, "21 nights fit the default maximum");
  assert.equal((await offers(22)).length, 0, "22 nights exceed the 21-night default");

  await pool.query("UPDATE hotel_contracts SET max_stay_nights = 28 WHERE id = $1", [w.contract]);
  assert.equal((await offers(22)).length, 1, "22 nights fit the 28-night contract override");
  assert.equal((await offers(28)).length, 1, "28 nights fit the 28-night contract override");
  assert.equal((await offers(29)).length, 0, "29 nights exceed the 28-night contract override");

  // Booking revalidation enforces the same rule after the offer is selected.
  const bookStay = (quoteId: string) => request("POST", "/api/agency/bookings", w.t.sub!, { quoteId,
    guest: { firstName: "Test", lastName: "Guest", adults: 2, children: 0, childAges: [], email: "g@test.local", phone: "+905551112233", nationality: "TR" },
    otherGuests: [{ firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" }],
    operationNote: "Late arrival" });
  const [quoted] = await offers(28);
  assert.ok(quoted, "a 28-night offer is quoted under the override");
  assert.equal((await bookStay(quoted.quoteId)).status, 201, "booking a 28-night stay under the override succeeds");
  const [stale] = await offers(28);
  await pool.query("UPDATE hotel_contracts SET max_stay_nights = NULL WHERE id = $1", [w.contract]);
  const refused = await bookStay(stale.quoteId);
  assert.equal(refused.status, 409, JSON.stringify(refused.body));
  assert.equal(refused.body.error, "STAY_RESTRICTED");
  assert.equal(refused.body.reason, "MAX_STAY");
});

test("X12 booking two rooms with different occupancies: one night row per room, exact total, stock released on cancel", { skip }, async () => {
  const w = await world();
  const [offer] = await search(w.t.sub!, [{ adults: 2, childAges: [] }, { adults: 1, childAges: [] }]);
  const booked = await request("POST", "/api/agency/bookings", w.t.sub!, { quoteId: offer.quoteId,
    guest: { firstName: "Test", lastName: "Guest", adults: 3, children: 0, childAges: [], email: "g@test.local", phone: "+905551112233", nationality: "TR" },
    otherGuests: [{ firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" }, { firstName: "Third", lastName: "Guest", type: "adult", nationality: "TR" }],
    operationNote: "Late arrival" });
  assert.equal(booked.status, 201, JSON.stringify(booked.body));
  assert.equal(booked.body.total, "630.00");
  const rows = (await pool.query("SELECT stay_date::text, room_no, rooms, sell_price::numeric(14,2)::text AS p FROM booking_nights WHERE booking_id = $1 ORDER BY stay_date, room_no", [booked.body.id])).rows;
  assert.equal(rows.length, 6);
  assert.deepEqual(rows.slice(0, 2).map((r: any) => [r.room_no, r.rooms, r.p]), [[1, 1, "120.00"], [2, 1, "90.00"]]);
  assert.equal(Number((await pool.query("SELECT sum(reserved) AS n FROM inventory_daily WHERE rate_plan_id = $1", [w.plan])).rows[0].n), 6, "2 rooms x 3 nights");
  assert.equal((await request("PATCH", `/api/backoffice/bookings/${booked.body.id}/status`, w.t.admin!, { status: "cancelled" })).status, 200);
  assert.equal(Number((await pool.query("SELECT sum(reserved) AS n FROM inventory_daily WHERE rate_plan_id = $1", [w.plan])).rows[0].n), 0, "released per night, not per row");
});

const bookCrystalRoom = (token: string, quoteId: string, adults: number) =>
  request("POST", "/api/agency/bookings", token, { quoteId,
    guest: { firstName: "Test", lastName: "Guest", adults, children: 0, childAges: [], email: "g@test.local", phone: "+905551112233", nationality: "TR" },
    otherGuests: Array.from({ length: adults - 1 }, (_, i) => ({ firstName: i === 0 ? "Second" : "Third", lastName: "Guest", type: "adult", nationality: "TR" })),
    operationNote: "Test arrival",
  });

test("Excel last-room acceptance: single and double quotes cannot both book the final available room", { skip }, async () => {
  const w = await world();
  const dates = ["2027-03-06", "2027-03-07", "2027-03-08"];
  await pool.query("UPDATE inventory_daily SET allotment=1 WHERE rate_plan_id=$1 AND stay_date=ANY($2::date[])", [w.plan, dates]);
  const [single, double] = await Promise.all([
    search(w.t.sub!, [{ adults: 1, childAges: [] }]),
    search(w.t.sub!, [{ adults: 2, childAges: [] }]),
  ]);
  assert.deepEqual([single[0]?.total, double[0]?.total], ["270.00", "360.00"]);
  const outcomes = await Promise.all([
    bookCrystalRoom(w.t.sub!, single[0]!.quoteId, 1),
    bookCrystalRoom(w.t.sub!, double[0]!.quoteId, 2),
  ]);
  assert.deepEqual(outcomes.map(r => r.status).sort(), [201, 409], JSON.stringify(outcomes));
  assert.equal(outcomes.find(r => r.status === 409)?.body.error, "ALLOTMENT_UNAVAILABLE");
  const rows = (await pool.query("SELECT reserved FROM inventory_daily WHERE rate_plan_id=$1 AND stay_date=ANY($2::date[]) ORDER BY stay_date", [w.plan, dates])).rows;
  assert.deepEqual(rows.map((r: { reserved: number }) => r.reserved), [1, 1, 1], "one room per night, no leaked reservation");
  assert.equal(Number((await pool.query("SELECT count(*) n FROM bookings WHERE rate_plan_id=$1", [w.plan])).rows[0].n), 1);
  assert.deepEqual(await search(w.t.sub!, [{ adults: 2, childAges: [] }]), [], "last stock is no longer offered");
});

test("S1-448 Excel approved same-contract revision does not sell an omitted night or change a confirmed booking", { skip }, async () => {
  const w = await world();
  const adults = [{ adults: 2, childAges: [] }];
  const [quote] = await search(w.t.sub!, adults);
  const booked = await bookCrystalRoom(w.t.sub!, quote.quoteId, 2);
  assert.equal(booked.status, 201, JSON.stringify(booked.body));
  const readSnapshot = async () => (await pool.query(`SELECT bn.stay_date::text AS day, bn.sell_price::text AS price,
      bn.currency, b.status FROM booking_nights bn JOIN bookings b ON b.id=bn.booking_id
      WHERE bn.booking_id=$1 ORDER BY bn.stay_date, bn.room_no`, [booked.body.id])).rows;
  const original = await readSnapshot();
  assert.equal(original.length, 3);
  const removedUnsold = "2027-03-12", removedBooked = "2027-03-07";
  const [oldQuote] = await search(w.t.sub!, adults, "2027-03-11", "2027-03-14");
  assert.ok(oldQuote, "baseline: the unsold night is offered");
  // Fixture only: model an explicitly approved replacement for the SAME import/contract.
  // A fresh file/hash is a separate contract and must never implicitly expire another contract.
  const stored = (await pool.query("SELECT preview FROM contract_imports WHERE id=$1", [w.importId])).rows[0].preview;
  const plan = stored.plans[w.deluxe.index];
  const room = plan.rooms.find((r: { name: string }) => r.name === "STANDARD ROOM LAND VIEW");
  assert.ok(room && room.dates.includes(removedUnsold) && room.dates.includes(removedBooked));
  const keep = room.dates.map((day: string) => day !== removedUnsold && day !== removedBooked);
  for (const field of ["dates", "prices", "allotments", "occupancy", "minStays", "releases"]) {
    if (Array.isArray(room[field])) room[field] = room[field].filter((_value: unknown, index: number) => keep[index]);
  }
  await pool.query("UPDATE contract_imports SET status='preview', confirmed_at=NULL, preview=$2 WHERE id=$1", [w.importId, JSON.stringify(stored)]);
  const capacities = (w.deluxe.capacityMissing as string[]).map(name => ({ hotel: w.deluxe.name, name, adults: 3, children: 2 }));
  const confirmation = await request("POST", `/api/contracts/import/${w.importId}/confirm`, w.t.master!,
    { ...VALID_TERMS, hotels: [w.deluxe.index], capacities });
  assert.equal(confirmation.status, 200, JSON.stringify(confirmation.body));
  assert.equal(confirmation.body.hotels[0].contractId, w.contract, "the approved revision targets the same contract");
  assert.deepEqual(await readSnapshot(), original, "the booked nights, price and status are unchanged");
  assert.deepEqual(await search(w.t.sub!, adults, "2027-03-11", "2027-03-14"), [], "the removed unsold night must not remain for sale");
  assert.deepEqual(await search(w.t.sub!, adults), [], "the removed booked night must not be offered to others");
  const retired = (await pool.query(`SELECT p.import_meta->'revisionClosedDates' AS closed
    FROM rate_plans p JOIN contract_rate_plans c ON c.rate_plan_id=p.id JOIN rooms r ON r.id=p.room_id
    WHERE c.contract_id=$1 AND r.name='STANDARD ROOM LAND VIEW'`, [w.contract])).rows[0].closed;
  assert.deepEqual(retired, { [removedUnsold]: true, [removedBooked]: true });
  const stale = await bookCrystalRoom(w.t.sub!, oldQuote.quoteId, 2);
  assert.equal(stale.status, 409, "an old quote still cannot book the removed night");
  assert.deepEqual(await readSnapshot(), original);
});
