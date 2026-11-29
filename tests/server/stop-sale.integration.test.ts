// S1.3 / S1-021 (P5-T3): date × room stop-sale. Runs against real PostgreSQL with all migrations applied.
// Every test uses the HTTP API plus direct reads of audit_logs; inventory_daily must never be written by a stop-sale.
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "stop-sale-integration-secret-at-least-32";

let pool: any, server: Server, base: string;
const tok: Record<string, string> = {};
let M1: string, M2: string, SUB: string, H1: string, H2: string;
let R1: string, R2: string, P1: string, P2: string, P3: string;
let H2_ROOM: string, H2_PLAN: string;

const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const D1 = day(40), D2 = day(41), D3 = day(42), D4 = day(43), D5 = day(44), D6 = day(45);
const GUEST = { firstName: "Ayşe", lastName: "Yılmaz", email: "ayse@example.com", phone: "+90 532 000 11 22", nationality: "TR", adults: 2, children: 0, childAges: [] };
const OTHER_GUESTS = [{ firstName: "Mehmet", lastName: "Yılmaz", type: "adult", nationality: "TR" }];

async function call(method: string, path: string, token: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { authorization: "Bearer " + token, "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await res.text();
  let json: any = null;
  try { json = raw ? JSON.parse(raw) : null; } catch { json = raw; }
  return { status: res.status, body: json, raw };
}
const stay = (checkIn: string, checkOut: string) => ({
  checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
  roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"]
});
async function search(checkIn: string, checkOut: string, token = tok.sub!) {
  const r = await call("POST", "/api/agency/searches", token, stay(checkIn, checkOut));
  assert.equal(r.status, 200, r.raw);
  return (r.body.results as any[]).map(o => ({ label: `${o.room.name}/${o.board}`, total: o.total, quoteId: o.quoteId, hotelId: o.hotel.id, hotelName: o.hotel.name }));
}
const labels = (offers: any[], hotelName = "Stop Sale Hotel") => offers.filter(o => o.hotelName === hotelName).map(o => o.label).sort();
async function stopSale(hotelId: string, body: Record<string, unknown>, token = tok.m1!) {
  return call("POST", `/api/admin/hotels/${hotelId}/stop-sales`, token, body);
}
async function createStopSale(hotelId: string, body: Record<string, unknown>, token = tok.m1!) {
  const r = await stopSale(hotelId, body, token);
  assert.equal(r.status, 201, r.raw);
  return r.body.id as string;
}
async function listStopSales(hotelId: string, token = tok.m1!) {
  return call("GET", `/api/admin/hotels/${hotelId}/stop-sales`, token);
}
async function deleteStopSale(hotelId: string, stopSaleId: string, token = tok.m1!) {
  return call("DELETE", `/api/admin/hotels/${hotelId}/stop-sales/${stopSaleId}`, token);
}
async function book(quoteId: string, token = tok.sub!) {
  return call("POST", "/api/agency/bookings", token,
    { quoteId, guest: GUEST, otherGuests: OTHER_GUESTS, operationNote: "stop-sale recheck" },
    { "idempotency-key": randomUUID() });
}

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;

  M1 = randomUUID(); M2 = randomUUID(); SUB = randomUUID();
});

after(async () => { if (!skip) { server.close(); await pool.end(); } });

beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings,
    booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups,
    fx_rate_history, proforma_counters CASCADE`);
  const { hashPassword } = await import("../../server/security");
  const pw = hashPassword("integration-password-1");
  for (const [id, name, type, parent] of [[M1, "Owner DMC", "master", null], [M2, "Other DMC", "master", null], [SUB, "Buyer Sub", "sub", M1]])
    await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,$2,$3,$4)", [id, name, type, parent]);
  for (const [email, role, agencyId] of [["ss-owner@test.local", "master_agency", M1], ["ss-other@test.local", "master_agency", M2], ["ss-sub@test.local", "sub_agency", SUB]])
    await pool.query("INSERT INTO users(email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4)", [email, pw, role, agencyId]);
  for (const [key, email] of [["m1", "ss-owner@test.local"], ["m2", "ss-other@test.local"], ["sub", "ss-sub@test.local"]]) {
    const r = await call("POST", "/api/auth/login", tok[key] ?? "", { email, password: "integration-password-1" });
    assert.equal(r.status, 200, r.raw);
    tok[key] = r.body.token;
  }

  H1 = randomUUID(); H2 = randomUUID(); R1 = randomUUID(); R2 = randomUUID();
  P1 = randomUUID(); P2 = randomUUID(); P3 = randomUUID(); H2_ROOM = randomUUID(); H2_PLAN = randomUUID();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Stop Sale Hotel','Antalya','active'),($3,$4,'Foreign Hotel','Bodrum','active')", [H1, M1, H2, M2]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,'Standard',2,0),($3,$2,'Suite',2,0),($4,$5,'Standard',2,0)", [R1, H1, R2, H2_ROOM, H2]);
  await pool.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES
    ($1,$4,'BB','EUR',$7::jsonb,$8::jsonb),($2,$4,'HB','EUR',$7::jsonb,$8::jsonb),($3,$5,'BB','EUR',$7::jsonb,$8::jsonb),($6,$9,'BB','EUR',$7::jsonb,$8::jsonb)`,
    [P1, P2, P3, R1, R2, H2_PLAN, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms), H2_ROOM]);
  const nights = [D1, D2, D3, D4, D5, D6];
  for (const rp of [P1, P2, P3, H2_PLAN])
    for (const n of nights) await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,5)", [rp, n]);
  for (const rp of [P1, P2, P3]) await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES ($1,$2,$3,'percent',0)", [SUB, H1, rp]);
});

// ---------------------------------------------------------------- SS1
test("S1-021-SS1 a stopped night is not sold while other nights, rooms and rate plans stay open", { skip }, async () => {
  assert.deepEqual(labels(await search(D1, D3)), ["Standard/BB", "Standard/HB", "Suite/BB"], "baseline: both rooms, both rate plans on R1");

  const id = await createStopSale(H1, { roomId: R1, fromDate: D1, toDate: D1, reason: "Maintenance" });
  assert.ok(id);

  // Night D1 blocked for room R1: its BB and HB rate plans disappear, the other room stays open.
  assert.deepEqual(labels(await search(D1, D3)), ["Suite/BB"], "stopped room R1 hidden, room R2 still sold");
  // Night D2 unaffected by a D1-only stop-sale.
  assert.deepEqual(labels(await search(D2, D3)), ["Standard/BB", "Standard/HB", "Suite/BB"], "other nights still sold");
  // The stop-sale is scoped to the room: the hotel's rate plan on another room is untouched even in the stopped night.
  const offers = await search(D1, D3);
  assert.ok(offers.some(o => o.label === "Suite/BB"), "rate plan of another room still sold");

  // Hotel-wide stop-sale (no roomId) hides every offer that night.
  await createStopSale(H1, { fromDate: D2, toDate: D2, reason: "Fire drill" });
  assert.equal((await search(D2, D3)).filter(o => o.hotelId === H1).length, 0, "hotel-wide stop hides all rooms");
  assert.deepEqual(labels(await search(D3, D4)), ["Standard/BB", "Standard/HB", "Suite/BB"], "unstopped night sold");

  const list = await listStopSales(H1);
  assert.equal(list.status, 200, list.raw);
  assert.equal(list.body.items.length, 2, JSON.stringify(list.body));
  assert.equal(list.body.items.filter((r: any) => r.roomId === R1).length, 1);
});

test("S1-021-SS1b stop-sale never writes inventory_daily", { skip }, async () => {
  const before = (await pool.query("SELECT rate_plan_id, stay_date::text AS d, price::text, allotment, reserved FROM inventory_daily ORDER BY rate_plan_id, stay_date")).rows;
  await createStopSale(H1, { roomId: R1, fromDate: D1, toDate: D4, reason: "Renovation" });
  await search(D1, D3);
  const afterRows = (await pool.query("SELECT rate_plan_id, stay_date::text AS d, price::text, allotment, reserved FROM inventory_daily ORDER BY rate_plan_id, stay_date")).rows;
  assert.deepEqual(afterRows, before, "inventory_daily untouched by stop-sale");
});

// ---------------------------------------------------------------- SS2
test("S1-021-SS2 nights outside the stop-sale range keep the identical price and total", { skip }, async () => {
  const baseline = (await search(D4, D6)).map(o => ({ label: o.label, total: o.total }));
  assert.equal(baseline.length, 3);
  await createStopSale(H1, { roomId: R1, fromDate: D1, toDate: D2, reason: "Deep clean" });
  const outside = (await search(D4, D6)).map(o => ({ label: o.label, total: o.total }));
  assert.deepEqual(outside, baseline, "price and total stay identical outside the range");
  // The range covers whole nights: D2..D3 starts on the last stopped night, so only D3 is free.
  assert.deepEqual(labels(await search(D3, D5)), ["Standard/BB", "Standard/HB", "Suite/BB"]);
});

// ---------------------------------------------------------------- SS3
test("S1-021-SS3 two overlapping stop-sales: deleting one by stopSaleId keeps the other", { skip }, async () => {
  const first = await createStopSale(H1, { roomId: R1, fromDate: D1, toDate: D3, reason: "First" });
  const second = await createStopSale(H1, { roomId: R1, fromDate: D2, toDate: D4, reason: "Second" });
  assert.notEqual(first, second);
  assert.equal((await search(D2, D3)).filter(o => o.label.startsWith("Standard/")).length, 0, "D2 blocked by both");
  assert.equal((await search(D4, D5)).filter(o => o.label.startsWith("Standard/")).length, 0, "D4 blocked by the second only");

  const del = await deleteStopSale(H1, first);
  assert.equal(del.status, 200, del.raw);
  assert.deepEqual(labels(await search(D1, D2)), ["Standard/BB", "Standard/HB", "Suite/BB"], "night D1 free after deleting the first");
  assert.equal((await search(D2, D3)).filter(o => o.label.startsWith("Standard/")).length, 0, "D2 still blocked by the second");
  assert.equal((await search(D4, D5)).filter(o => o.label.startsWith("Standard/")).length, 0, "D4 still blocked by the second");

  const rows = (await pool.query("SELECT id, from_date::text AS f, to_date::text AS t FROM hotel_stop_sales WHERE hotel_id=$1", [H1])).rows;
  assert.deepEqual(rows.map((r: any) => r.id), [second], "only the deleted row is gone");
  assert.equal((await deleteStopSale(H1, first)).status, 404, "second delete of the same id is 404");
});

// ---------------------------------------------------------------- SS4
test("S1-021-SS4 a foreign DMC hotel answers 404 exactly like a missing hotel", { skip }, async () => {
  const missing = randomUUID();
  const foreignPost = await stopSale(H2, { roomId: H2_ROOM, fromDate: D1, toDate: D2, reason: "x" }, tok.m1);
  const missingPost = await stopSale(missing, { roomId: H2_ROOM, fromDate: D1, toDate: D2, reason: "x" }, tok.m1);
  assert.equal(foreignPost.status, 404, foreignPost.raw);
  assert.deepEqual(foreignPost, missingPost);
  assert.deepEqual(foreignPost.body, { error: "NOT_FOUND" });

  const foreignGet = await listStopSales(H2, tok.m1);
  const missingGet = await listStopSales(missing, tok.m1);
  assert.equal(foreignGet.status, 404, foreignGet.raw);
  assert.deepEqual(foreignGet, missingGet);

  const foreignDelete = await deleteStopSale(H2, randomUUID(), tok.m1);
  const missingDelete = await deleteStopSale(missing, randomUUID(), tok.m1);
  assert.equal(foreignDelete.status, 404, foreignDelete.raw);
  assert.deepEqual(foreignDelete, missingDelete);

  // The owner still can: positive control.
  assert.equal((await listStopSales(H2, tok.m2)).status, 200);
  assert.equal((await stopSale(H2, { roomId: H2_ROOM, fromDate: D1, toDate: D2, reason: "own" }, tok.m2)).status, 201);
  // A sub-agency of the owner is not a hotel manager: role gate before lookup.
  assert.equal((await stopSale(H2, { roomId: H2_ROOM, fromDate: D1, toDate: D2, reason: "sub" }, tok.sub)).status, 403);
});

test("S1-021-SS4b stop-sale validation: reason 1..500, from <= to, room must belong to the hotel", { skip }, async () => {
  assert.equal((await stopSale(H1, { roomId: R1, fromDate: D2, toDate: D1, reason: "backwards" })).status, 400);
  assert.equal((await stopSale(H1, { roomId: R1, fromDate: D1, toDate: D2, reason: "" })).status, 400);
  assert.equal((await stopSale(H1, { roomId: R1, fromDate: D1, toDate: D2, reason: "x".repeat(501) })).status, 400);
  assert.equal((await stopSale(H1, { fromDate: D1, toDate: D2 })).status, 400, "reason is mandatory");
  const foreignRoom = await stopSale(H1, { roomId: H2_ROOM, fromDate: D1, toDate: D2, reason: "wrong hotel" });
  assert.equal(foreignRoom.status, 404, "a room of another hotel is not addressable here");
  assert.deepEqual(foreignRoom.body, { error: "NOT_FOUND" });
});

// ---------------------------------------------------------------- SS5
test("S1-021-SS5 a night stopped after search is refused when the booking is created", { skip }, async () => {
  const offers = await search(D1, D3);
  const winner = offers.find(o => o.label === "Standard/BB");
  assert.ok(winner, JSON.stringify(offers));

  await createStopSale(H1, { roomId: R1, fromDate: D2, toDate: D2, reason: "Sold out offline" });
  const r = await book(winner!.quoteId);
  assert.equal(r.status, 409, r.raw);
  assert.equal(r.body.error, "ALLOTMENT_UNAVAILABLE", "refused exactly like a night without inventory");

  const bookings = (await pool.query("SELECT count(*)::int AS c FROM bookings")).rows[0].c;
  assert.equal(bookings, 0, "nothing booked");
  const reserved = (await pool.query("SELECT sum(reserved)::int AS s FROM inventory_daily WHERE rate_plan_id=$1", [P1])).rows[0].s;
  assert.equal(reserved, 0, "no allotment consumed");

  // A night outside the stopped range still books.
  const free = (await search(D4, D6)).find(o => o.label === "Standard/BB");
  assert.ok(free);
  assert.equal((await book(free!.quoteId)).status, 201);
});

// ---------------------------------------------------------------- audit
test("S1-021-SS6 stop-sale create and delete are audited", { skip }, async () => {
  const id = await createStopSale(H1, { roomId: R1, fromDate: D1, toDate: D2, reason: "Audit me" });
  const created = (await pool.query("SELECT action, entity_type, entity_id, actor_id FROM audit_logs WHERE action='stop_sale.created'")).rows;
  assert.equal(created.length, 1, JSON.stringify(created));
  assert.equal(created[0].entity_id, id);
  assert.equal(created[0].entity_type, "stop_sale");

  assert.equal((await deleteStopSale(H1, id)).status, 200);
  const deleted = (await pool.query("SELECT action, entity_id FROM audit_logs WHERE action='stop_sale.deleted'")).rows;
  assert.equal(deleted.length, 1, JSON.stringify(deleted));
  assert.equal(deleted[0].entity_id, id);

  // The existing rate-plan stop-sale toggle keeps its own action name.
  const plan = await call("PATCH", `/api/admin/rate-plans/${P1}`, tok.m1!, { active: false });
  assert.equal(plan.status, 200, plan.raw);
  assert.equal((await pool.query("SELECT count(*)::int AS c FROM audit_logs WHERE action='rate_plan.stop_sale'")).rows[0].c, 1);
});
