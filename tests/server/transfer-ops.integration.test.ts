// TRF-OPS-1 (S1.27 §2-§8; S1-262..S1-269): transfer operations panel.
// HTTP + database. Proves the daily board, fleet assignment, pick-up suggestion and review flag,
// status transitions, outputs, the module/tenant gates and the manual job.
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "trf-ops-secret-at-least-32-bytes-long";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;

async function call(method: string, p: string, token: string, body?: object) {
  const r = await fetch(base + p, {
    method,
    headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const type = r.headers.get("content-type") ?? "";
  return { status: r.status, body: type.includes("json") ? await r.json() as any : await r.text(), headers: r.headers };
}

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword, issueSession } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0); base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });

interface World { dmcA: string; dmcB: string; noTransfer: string; t: Record<"admin" | "masterA" | "masterB" | "noTransfer", string> }
let w: World;

const seedAgency = (id: string, name: string, type: string, parent: string | null, services: string[]) =>
  pool.query("INSERT INTO agencies(id,name,type,parent_agency_id,contract_services) VALUES ($1,$2,$3,$4,$5)",
    [id, name, type, parent, services]);

beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE transfer_job_status_history, transfer_ops_jobs, transfer_pickup_times,
    transfer_crew, transfer_vehicles, transfer_bookings, bookings, transfer_products, transfer_contracts,
    agencies, users, audit_logs CASCADE`);
  const dmcA = randomUUID(), dmcB = randomUUID(), noTransfer = randomUUID();
  await seedAgency(dmcA, "Ops Alpha", "master", null, ["hotel", "transfer"]);
  await seedAgency(dmcB, "Ops Bravo", "master", null, ["hotel", "transfer"]);
  await seedAgency(noTransfer, "No Transfer DMC", "master", null, ["hotel"]);
  const t = {} as World["t"];
  for (const [key, role, agency] of [["admin", "system_admin", null], ["masterA", "master_agency", dmcA],
    ["masterB", "master_agency", dmcB], ["noTransfer", "master_agency", noTransfer]] as const) {
    const uid = randomUUID();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)",
      [uid, `trf-ops-${key}@test.local`, hashPassword("integration-password-1"), role, agency]);
    t[key] = issueSession({ sub: uid, role, agencyId: agency, ver: 0 }, process.env.SESSION_SECRET!);
  }
  w = { dmcA, dmcB, noTransfer, t };
});

const manualJob = (over: Record<string, unknown> = {}) => ({
  direction: "departure", airport: "AYT", region: "BELEK", hotelName: "Belek Resort",
  flightNumber: "TK2408", flightAt: "2026-12-01T08:00:00Z", serviceDate: "2026-12-01",
  fromPoint: "Belek Resort", toPoint: "AYT", pax: { adults: 2, children: 1, infants: 0 },
  luggage: 3, serviceClass: "private", guestName: "Ayse Yilmaz", guestPhone: "+90 555 000 00 00",
  note: "Lobby 2", ...over
});

const createJob = async (over: Record<string, unknown> = {}) => {
  const r = await call("POST", "/api/transfer-ops/jobs", w.t.masterA, manualJob(over));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
};

// A sold transfer straight in SQL: the sale route needs a signed quote, the trigger is what we check.
const seedSale = async (over: {
  from?: string; to?: string; direction?: string; flightAt?: string | null;
  hotel?: { name: string; region: string } | null; parentBookingId?: string | null;
} = {}) => {
  const contractId = randomUUID(), productId = randomUUID(), bookingId = randomUUID();
  const from = over.from ?? "Belek Resort", to = over.to ?? "AYT";
  const flightAt = over.flightAt === undefined ? "2026-12-01T08:00:00Z" : over.flightAt;
  if (over.hotel)
    await pool.query("INSERT INTO hotels(owner_agency_id, name, location) VALUES ($1,$2,$3)",
      [w.dmcA, over.hotel.name, over.hotel.region]);
  await pool.query(`INSERT INTO transfer_contracts(id, owner_agency_id, code, name, currency, cancellation_type)
    VALUES ($1,$2,$3,'AYT contract','EUR','cancellable')`,
    [contractId, w.dmcA, "TR-" + randomUUID().slice(0, 8).toUpperCase()]);
  await pool.query(`INSERT INTO transfer_products(id, transfer_contract_id, from_point, to_point, vehicle_type, capacity,
      price_minor, valid_from, valid_to, status)
    VALUES ($1,$2,$3,$4,'VIP Van',6,4500,'2026-01-01','2027-12-31','active')`, [productId, contractId, from, to]);
  await pool.query(`INSERT INTO bookings(id, booking_no, agency_id, kind, total, currency, status, room_count,
      guest_first_name, guest_last_name)
    VALUES ($1,'TR-' || $3,$2,'transfer',45.00,'EUR','approved',1,'Ayse','Yilmaz')`,
    [bookingId, w.dmcA, randomUUID().slice(0, 8)]);
  await pool.query(`INSERT INTO transfer_bookings(booking_id, transfer_product_id, transfer_contract_id, direction,
      transfer_date, from_point, to_point, vehicle_type, service_class, pax_adult, cancellation_type,
      flight_number, flight_at, parent_booking_id)
    VALUES ($1,$2,$3,$4,'2026-12-01',$5,$6,'VIP Van','private',2,'cancellable',$7,$8,$9)`,
    [bookingId, productId, contractId, over.direction ?? "departure", from, to,
      flightAt === null ? null : "TK2408", flightAt, over.parentBookingId ?? null]);
  return (await pool.query("SELECT * FROM transfer_ops_jobs WHERE transfer_booking_id = $1", [bookingId])).rows[0];
};

// S1-269: operations can open a job that did not come from a sale.
test("S1-269 a manual job is created as planned, stores every field and is audited", { skip }, async () => {
  const job = await createJob();
  assert.equal(job.source, "manual");
  assert.equal(job.status, "planned");
  assert.equal(job.guestName, "Ayse Yilmaz");
  assert.equal(job.paxAdult, 2);
  assert.equal(job.paxChild, 1);
  assert.equal(job.luggage, 3);
  const audits = await pool.query("SELECT action FROM audit_logs WHERE entity_id = $1", [job.id]);
  assert.deepEqual(audits.rows.map((r: any) => r.action), ["transfer_ops.job.created"]);
});

test("S1-269 b a manual job without pick-up or drop-off point is refused and writes nothing", { skip }, async () => {
  const r = await call("POST", "/api/transfer-ops/jobs", w.t.masterA, manualJob({ toPoint: "" }));
  assert.equal(r.status, 400);
  assert.equal(Number((await pool.query("SELECT count(*) AS n FROM transfer_ops_jobs")).rows[0].n), 0);
});

// S1-265: a manual job takes the region of the chosen hotel when the form does not name it.
test("S1-269 c a manual job takes the region of the chosen hotel", { skip }, async () => {
  await pool.query("INSERT INTO hotels(owner_agency_id, name, location) VALUES ($1,'Kemer Bay','Kemer')", [w.dmcA]);
  await call("PUT", "/api/transfer-ops/pickup-times", w.t.masterA, { airport: "AYT", region: "KEMER", minutesBefore: 120 });
  const r = await call("POST", "/api/transfer-ops/jobs", w.t.masterA, manualJob({ region: undefined, hotelName: "Kemer Bay" }));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.region, "KEMER");
  assert.equal(new Date(r.body.pickupAt).toISOString(), "2026-12-01T06:00:00.000Z");
});

// S1-262: a sold transfer becomes an operation job with its flight data.
test("S1-262 a sold transfer appears as an operation job with its flight", { skip }, async () => {
  const contractId = randomUUID(), productId = randomUUID(), bookingId = randomUUID();
  await pool.query(`INSERT INTO transfer_contracts(id, owner_agency_id, code, name, currency, cancellation_type)
    VALUES ($1,$2,'TR-1','AYT contract','EUR','cancellable')`, [contractId, w.dmcA]);
  await pool.query(`INSERT INTO transfer_products(id, transfer_contract_id, from_point, to_point, vehicle_type, capacity, price_minor, valid_from, valid_to, status)
    VALUES ($1,$2,'AYT','BELEK','VIP Van',6,4500,'2026-01-01','2027-12-31','active')`, [productId, contractId]);
  await pool.query(`INSERT INTO bookings(id, booking_no, agency_id, kind, total, currency, status, room_count, guest_first_name, guest_last_name)
    VALUES ($1,'TR-1001',$2,'transfer',45.00,'EUR','approved',1,'Ayse','Yilmaz')`, [bookingId, w.dmcA]);
  await pool.query(`INSERT INTO transfer_bookings(booking_id, transfer_product_id, transfer_contract_id, direction,
      transfer_date, from_point, to_point, vehicle_type, service_class, pax_adult, cancellation_type,
      flight_number, flight_at)
    VALUES ($1,$2,$3,'departure','2026-12-01','BELEK','AYT','VIP Van','private',2,'cancellable','TK2408','2026-12-01T08:00:00Z')`,
    [bookingId, productId, contractId]);
  const board = await call("GET", "/api/transfer-ops/board?date=2026-12-01&airport=AYT", w.t.masterA);
  assert.equal(board.status, 200, JSON.stringify(board.body));
  assert.equal(board.body.departures.length, 1);
  assert.equal(board.body.departures[0].flightNumber, "TK2408");
  assert.equal(board.body.departures[0].items[0].source, "sale");
  assert.equal(board.body.departures[0].items[0].guestName, "Ayse Yilmaz");
});

// S1-265: a sale job takes the region of the hotel the route was priced to/from.
test("S1-265b a sold transfer takes the pick-up hotel's region and suggests the departure pick-up", { skip }, async () => {
  await call("PUT", "/api/transfer-ops/pickup-times", w.t.masterA, { airport: "AYT", region: "BELEK", minutesBefore: 180 });
  const job = await seedSale({ from: "Belek Resort", to: "AYT", hotel: { name: "Belek Resort", region: "Belek" } });
  assert.equal(job.region, "BELEK");
  assert.equal(new Date(job.pickup_at).toISOString(), "2026-12-01T05:00:00.000Z");
  assert.equal(job.pickup_source, "suggested");

  const board = await call("GET", "/api/transfer-ops/board?date=2026-12-01&region=BELEK", w.t.masterA);
  assert.equal(board.status, 200, JSON.stringify(board.body));
  assert.equal(board.body.departures[0].items[0].region, "BELEK");
  assert.equal(board.body.departures[0].items[0].pickupAt, "2026-12-01T05:00:00.000Z");
});

test("S1-265c a sold transfer with no hotel region keeps an empty pick-up and is listed as missing", { skip }, async () => {
  await call("PUT", "/api/transfer-ops/pickup-times", w.t.masterA, { airport: "AYT", region: "BELEK", minutesBefore: 180 });
  const unmapped = await seedSale({ from: "Unmapped Hotel", to: "AYT" });
  assert.equal(unmapped.region, "");
  assert.equal(unmapped.pickup_at, null);
  await seedSale({ from: "Belek Resort", to: "AYT", hotel: { name: "Belek Resort", region: "Belek" } });

  const board = await call("GET", "/api/transfer-ops/board?date=2026-12-01&pickupMissing=1", w.t.masterA);
  assert.equal(board.status, 200, JSON.stringify(board.body));
  assert.deepEqual(board.body.departures[0].items.map((j: any) => j.id), [unmapped.id]);
});

test("S1-265d a departure with no airport-region value never falls back to the flight time", { skip }, async () => {
  const manual = await createJob({ region: "SIDE" });
  assert.equal(manual.pickupAt, null);
  const changed = await call("PATCH", `/api/transfer-ops/jobs/${manual.id}`, w.t.masterA, { flightAt: "2026-12-01T10:00:00Z" });
  assert.equal(changed.status, 200, JSON.stringify(changed.body));
  assert.equal(changed.body.pickupAt, null, "manual job: no flight-time fallback");

  const sale = await seedSale({ from: "Unmapped Hotel", to: "AYT" });
  await pool.query("UPDATE transfer_bookings SET flight_at = '2026-12-01T10:00:00Z' WHERE booking_id = $1", [sale.booking_id]);
  const after = (await pool.query("SELECT pickup_at FROM transfer_ops_jobs WHERE id = $1", [sale.id])).rows[0];
  assert.equal(after.pickup_at, null, "sale job: no flight-time fallback");
});

// S1-263: arrivals and departures are grouped by flight; inter-hotel is separate; filters work.
test("S1-263 the daily board groups by flight and filters by status, type and unassigned", { skip }, async () => {
  await createJob({ guestName: "Arrival One", direction: "arrival", flightNumber: "PC5001", flightAt: "2026-12-01T06:00:00Z", fromPoint: "AYT", toPoint: "Belek Resort" });
  await createJob({ guestName: "Arrival Two", direction: "arrival", flightNumber: "PC5001", flightAt: "2026-12-01T06:00:00Z", fromPoint: "AYT", toPoint: "Belek Resort", pax: { adults: 1 } });
  await createJob({ guestName: "Departure One", flightNumber: "TK2408", flightAt: "2026-12-01T08:00:00Z" });
  await createJob({ guestName: "Inter Hotel", direction: "inter_hotel", flightNumber: null, flightAt: null, airport: "", fromPoint: "Belek Resort", toPoint: "Kemer Hotel" });

  const board = await call("GET", "/api/transfer-ops/board?date=2026-12-01", w.t.masterA);
  assert.equal(board.status, 200, JSON.stringify(board.body));
  assert.equal(board.body.arrivals.length, 1, "both PC5001 arrivals sit in one flight group");
  assert.equal(board.body.arrivals[0].items.length, 2);
  assert.equal(board.body.departures.length, 1);
  assert.equal(board.body.interHotel.length, 1);
  assert.equal(board.body.interHotel[0].flightNumber, null);

  const filtered = await call("GET", "/api/transfer-ops/board?date=2026-12-01&airport=AYT&status=planned&type=private&unassigned=1", w.t.masterA);
  assert.equal(filtered.body.arrivals[0].items.length, 2);
  const shared = await call("GET", "/api/transfer-ops/board?date=2026-12-01&type=shared", w.t.masterA);
  assert.equal(shared.body.arrivals.length + shared.body.departures.length + shared.body.interHotel.length, 0);
});

// S1-264: capacity overflow is refused, an overlapping vehicle is only flagged.
test("S1-264 an over-capacity vehicle is refused but an overlap is a warning", { skip }, async () => {
  const v1 = (await call("POST", "/api/transfer-ops/vehicles", w.t.masterA, { plate: "07 abc 1", vehicleType: "VIP Van", capacity: 2 })).body;
  const driver = (await call("POST", "/api/transfer-ops/crew", w.t.masterA, { role: "driver", name: "Mehmet", phone: "555" })).body;
  const big = await createJob();
  const refused = await call("POST", `/api/transfer-ops/jobs/${big.id}/assign`, w.t.masterA, { vehicleId: v1.id });
  assert.equal(refused.status, 409, JSON.stringify(refused.body));
  assert.equal((await call("GET", `/api/transfer-ops/board?date=2026-12-01`, w.t.masterA)).body.departures[0].items[0].vehicleId, null);

  const v2 = (await call("POST", "/api/transfer-ops/vehicles", w.t.masterA, { plate: "07 ABC 2", vehicleType: "Minibus", capacity: 14 })).body;
  const ok = await call("POST", `/api/transfer-ops/jobs/${big.id}/assign`, w.t.masterA, { vehicleId: v2.id, driverId: driver.id });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.deepEqual(ok.body.warnings, []);
  assert.equal(ok.body.status, "vehicle_assigned");

  const second = await createJob({ guestName: "Second", flightNumber: "TK2408", flightAt: "2026-12-01T08:00:00Z" });
  const overlap = await call("POST", `/api/transfer-ops/jobs/${second.id}/assign`, w.t.masterA, { vehicleId: v2.id });
  assert.equal(overlap.status, 200, JSON.stringify(overlap.body));
  assert.deepEqual(overlap.body.warnings, ["VEHICLE_OVERLAP"]);
});

// S1-265: suggestion from the airport-region value, manual value kept, "review" after a flight change.
test("S1-265 pick-up is suggested, a manual value survives a flight change and is flagged for review", { skip }, async () => {
  await call("PUT", "/api/transfer-ops/pickup-times", w.t.masterA, { airport: "AYT", region: "BELEK", minutesBefore: 180 });
  const job = await createJob();
  assert.equal(new Date(job.pickupAt).toISOString(), "2026-12-01T05:00:00.000Z");

  const changed = await call("PATCH", `/api/transfer-ops/jobs/${job.id}`, w.t.masterA, { flightAt: "2026-12-01T10:00:00Z" });
  assert.equal(changed.status, 200, JSON.stringify(changed.body));
  assert.equal(new Date(changed.body.pickupAt).toISOString(), "2026-12-01T07:00:00.000Z", "suggestion recomputed");

  const manual = await call("PATCH", `/api/transfer-ops/jobs/${job.id}`, w.t.masterA, { pickupAt: "2026-12-01T06:30:00Z" });
  assert.equal(manual.body.pickupSource, "manual");
  const moved = await call("PATCH", `/api/transfer-ops/jobs/${job.id}`, w.t.masterA, { flightAt: "2026-12-01T12:00:00Z" });
  assert.equal(new Date(moved.body.pickupAt).toISOString(), "2026-12-01T06:30:00.000Z", "manual value is not overwritten");
  assert.equal(moved.body.pickupReview, true);
  const audits = await pool.query("SELECT action FROM audit_logs WHERE entity_id = $1 AND action LIKE '%flight%'", [job.id]);
  assert.equal(audits.rowCount, 2);
});

// S1-266: only the documented transitions are accepted; each one keeps actor and time.
test("S1-266 status transitions are enforced and written to history", { skip }, async () => {
  const job = await createJob();
  const bad = await call("POST", `/api/transfer-ops/jobs/${job.id}/status`, w.t.masterA, { status: "completed" });
  assert.equal(bad.status, 409);

  for (const status of ["en_route", "picked_up", "completed"])
    assert.equal((await call("POST", `/api/transfer-ops/jobs/${job.id}/status`, w.t.masterA, { status })).status, 200);
  const history = await call("GET", `/api/transfer-ops/jobs/${job.id}/history`, w.t.masterA);
  assert.deepEqual(history.body.items.map((r: any) => r.to), ["planned", "en_route", "picked_up", "completed"]);
  assert.ok(history.body.items.every((r: any) => r.actorId));

  const noShow = await createJob({ guestName: "No Show" });
  assert.equal((await call("POST", `/api/transfer-ops/jobs/${noShow.id}/status`, w.t.masterA, { status: "no_show" })).status, 409);
  await call("POST", `/api/transfer-ops/jobs/${noShow.id}/status`, w.t.masterA, { status: "en_route" });
  assert.equal((await call("POST", `/api/transfer-ops/jobs/${noShow.id}/status`, w.t.masterA, { status: "no_show" })).status, 200);
});

// S1-267: the four downloads come from the same filtered rows.
test("S1-267 driver sheet, hotel list, signs and daily report download as CSV", { skip }, async () => {
  const v = (await call("POST", "/api/transfer-ops/vehicles", w.t.masterA, { plate: "07 ABC 9", vehicleType: "Minibus", capacity: 14 })).body;
  const job = await createJob();
  await call("POST", `/api/transfer-ops/jobs/${job.id}/assign`, w.t.masterA, { vehicleId: v.id });

  const sheet = await call("GET", "/api/transfer-ops/outputs/driver-sheet.csv?date=2026-12-01", w.t.masterA);
  assert.equal(sheet.status, 200);
  assert.match(String(sheet.headers.get("content-type")), /text\/csv/);
  assert.match(String(sheet.body), /07 ABC 9/);
  assert.match(String(sheet.body), /Ayse Yilmaz/);

  for (const name of ["hotel-list", "signs", "daily-report"]) {
    const r = await call("GET", `/api/transfer-ops/outputs/${name}.csv?date=2026-12-01`, w.t.masterA);
    assert.equal(r.status, 200, name);
    assert.match(String(r.body), /Ayse Yilmaz/, name);
  }
});

// S1-268: no Transfer scope -> 403; another DMC's job -> 404.
test("S1-268 the module gate and the tenant scope protect every job route", { skip }, async () => {
  const gate = await call("GET", "/api/transfer-ops/board", w.t.noTransfer);
  assert.equal(gate.status, 403);
  assert.equal(gate.body.error, "TRANSFER_MODULE_REQUIRED");

  const job = await createJob();
  for (const [method, path, body] of [
    ["GET", `/api/transfer-ops/jobs/${job.id}/history`, undefined],
    ["PATCH", `/api/transfer-ops/jobs/${job.id}`, { note: "x" }],
    ["POST", `/api/transfer-ops/jobs/${job.id}/status`, { status: "en_route" }],
    ["POST", `/api/transfer-ops/jobs/${job.id}/assign`, { supplier: { name: "Other" } }]
  ] as const) {
    const r = await call(method, path, w.t.masterB, body as object | undefined);
    assert.equal(r.status, 404, `${method} ${path}`);
  }
  const board = await call("GET", "/api/transfer-ops/board?date=2026-12-01", w.t.masterB);
  assert.equal(board.body.departures.length + board.body.arrivals.length + board.body.interHotel.length, 0);
});

// S1-262: a resubmitted flight is not a change; a pg Date never equals an ISO string as text.
test("S1-262b resubmitting the same flight does not flag the manual pick-up for review", { skip }, async () => {
  const job = await createJob();
  const manual = await call("PATCH", `/api/transfer-ops/jobs/${job.id}`, w.t.masterA, { pickupAt: "2026-12-01T05:30:00Z" });
  assert.equal(manual.status, 200, JSON.stringify(manual.body));
  assert.equal(manual.body.pickupSource, "manual");
  const same = await call("PATCH", `/api/transfer-ops/jobs/${job.id}`, w.t.masterA,
    { flightNumber: "TK2408", flightAt: "2026-12-01T08:00:00.000Z" });
  assert.equal(same.status, 200, JSON.stringify(same.body));
  assert.equal(same.body.pickupReview, false);
  assert.equal(same.body.pickupAt, "2026-12-01T05:30:00.000Z");
  const audits = await pool.query(
    "SELECT count(*)::int AS n FROM audit_logs WHERE action = 'transfer_ops.flight.updated' AND entity_id = $1", [job.id]);
  assert.equal(audits.rows[0].n, 0);
});

// S1-266: two parallel transitions must not both win.
test("S1-266b two parallel status changes: one wins, the other answers 409", { skip }, async () => {
  const job = await createJob();
  const [a, b] = await Promise.all([
    call("POST", `/api/transfer-ops/jobs/${job.id}/status`, w.t.masterA, { status: "cancelled" }),
    call("POST", `/api/transfer-ops/jobs/${job.id}/status`, w.t.masterA, { status: "cancelled" })
  ]);
  assert.equal([a, b].filter(r => r.status === 200).length, 1, `${a.status}/${b.status}`);
  assert.equal([a, b].filter(r => r.status === 409).length, 1, `${a.status}/${b.status}`);
  const history = await pool.query("SELECT count(*)::int AS n FROM transfer_job_status_history WHERE job_id = $1", [job.id]);
  assert.equal(history.rows[0].n, 2, "creation + one transition");
});

// S1-268: a platform-wide caller names the operation it acts for; a null owner is a 400, not a 500.
test("S1-268b platform-wide fleet writes require ownerAgencyId", { skip }, async () => {
  const missing = await call("POST", "/api/transfer-ops/vehicles", w.t.admin, { plate: "34ABC1", vehicleType: "van", capacity: 8 });
  assert.equal(missing.status, 400, JSON.stringify(missing.body));
  assert.equal(missing.body.error, "OWNER_AGENCY_REQUIRED");
  const created = await call("POST", "/api/transfer-ops/vehicles", w.t.admin,
    { ownerAgencyId: w.dmcA, plate: "34ABC1", vehicleType: "van", capacity: 8 });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const list = await call("GET", `/api/transfer-ops/vehicles?ownerAgencyId=${w.dmcA}`, w.t.admin);
  assert.equal(list.status, 200);
  assert.equal(list.body.items.length, 1);
  assert.equal((await call("POST", "/api/transfer-ops/crew", w.t.admin, { role: "driver", name: "Ali" })).status, 400);
  assert.equal((await call("PUT", "/api/transfer-ops/pickup-times", w.t.admin,
    { airport: "AYT", region: "BELEK", minutesBefore: 90 })).status, 400);
});

// S1-267: the guest, the selling agency and the hotel side hear the new pick-up time through the outbox.
test("S1-267b a pick-up time change enqueues the guest, agency and supplier notice", { skip }, async () => {
  const hotel = randomUUID(), room = randomUUID(), rate = randomUUID(), booking = randomUUID();
  // The seller is a sub-agency of the operator, so its master address differs from the operator's.
  const seller = randomUUID();
  await seedAgency(seller, "Alpha Travel", "sub", w.dmcA, ["hotel"]);
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'sub_agency',$4)",
    [randomUUID(), "trf-ops-seller@test.local", hashPassword("integration-password-1"), seller]);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'Notice Hotel','Antalya','active')", [hotel, w.dmcA]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES($1,$2,'Double')", [room, hotel]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency) VALUES($1,$2,'BB','EUR')", [rate, room]);
  await pool.query(`INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,
      guest_first_name,guest_last_name,guest_email)
    VALUES($1,$2,$3,$4,$5,CURRENT_DATE+30,CURRENT_DATE+32,1,100,'EUR','pending','Ayse','Yilmaz','ayse@example.com')`,
    [booking, `TRF-${booking.slice(0, 8)}`, w.dmcA, hotel, rate]);
  const job = await createJob({ bookingId: booking });
  // Move the sale to the sub-agency after the job exists: the notice follows the current seller.
  await pool.query("UPDATE bookings SET agency_id = $2 WHERE id = $1", [booking, seller]);
  const assigned = await call("POST", `/api/transfer-ops/jobs/${job.id}/assign`, w.t.masterA,
    { supplier: { name: "Belek Transfers", contact: "ops@belek-transfers.example" } });
  assert.equal(assigned.status, 200, JSON.stringify(assigned.body));
  const changed = await call("PATCH", `/api/transfer-ops/jobs/${job.id}`, w.t.masterA, { pickupAt: "2026-12-01T05:30:00Z" });
  assert.equal(changed.status, 200, JSON.stringify(changed.body));
  const mail = await pool.query(
    `SELECT kind, to_address, status FROM email_outbox
      WHERE idempotency_key LIKE $1 ORDER BY idempotency_key`, [`transfer-pickup:${job.id}:%`]);
  assert.deepEqual(mail.rows.map((r: any) => r.to_address).sort(),
    ["ayse@example.com", "ops@belek-transfers.example", "trf-ops-seller@test.local"]);
  assert.ok(mail.rows.every((r: any) => r.kind === "transfer_pickup_time"));
});

// S1-267: a broken outbox write must not lose the pick-up edit (savepoint, not a dead transaction).
test("S1-267c a failing outbox insert still commits the pick-up change", { skip }, async () => {
  const hotel = randomUUID(), room = randomUUID(), rate = randomUUID(), booking = randomUUID();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'Boom Hotel','Antalya','active')", [hotel, w.dmcA]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES($1,$2,'Double')", [room, hotel]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency) VALUES($1,$2,'BB','EUR')", [rate, room]);
  await pool.query(`INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,
      guest_first_name,guest_last_name,guest_email)
    VALUES($1,$2,$3,$4,$5,CURRENT_DATE+30,CURRENT_DATE+32,1,100,'EUR','pending','Ayse','Yilmaz','boom@example.com')`,
    [booking, `TRF-${booking.slice(0, 8)}`, w.dmcA, hotel, rate]);
  const job = await createJob({ bookingId: booking });
  await pool.query(`DROP TRIGGER IF EXISTS trf_pickup_mail_boom ON email_outbox`);
  await pool.query("DROP FUNCTION IF EXISTS trf_pickup_mail_boom()");
  await pool.query(`CREATE OR REPLACE FUNCTION trf_pickup_mail_boom() RETURNS trigger LANGUAGE plpgsql AS
    $fn$ BEGIN RAISE EXCEPTION 'outbox down'; END $fn$`);
  await pool.query(`CREATE TRIGGER trf_pickup_mail_boom BEFORE INSERT ON email_outbox
    FOR EACH ROW WHEN (NEW.kind = 'transfer_pickup_time') EXECUTE FUNCTION trf_pickup_mail_boom()`);
  try {
    const changed = await call("PATCH", `/api/transfer-ops/jobs/${job.id}`, w.t.masterA, { pickupAt: "2026-12-01T05:45:00Z" });
    assert.equal(changed.status, 200, JSON.stringify(changed.body));
    assert.equal(changed.body.pickupAt, "2026-12-01T05:45:00.000Z");
    const stored = await pool.query("SELECT pickup_at AS \"pickupAt\" FROM transfer_ops_jobs WHERE id = $1", [job.id]);
    assert.equal(new Date(stored.rows[0].pickupAt).toISOString(), "2026-12-01T05:45:00.000Z");
    const mail = await pool.query("SELECT count(*)::int AS n FROM email_outbox WHERE idempotency_key LIKE $1", [`transfer-pickup:${job.id}:%`]);
    assert.equal(mail.rows[0].n, 0);
  } finally {
    await pool.query("DROP TRIGGER IF EXISTS trf_pickup_mail_boom ON email_outbox");
    await pool.query("DROP FUNCTION IF EXISTS trf_pickup_mail_boom()");
  }
});

// S1-267: an owner whose agency has no mail tenant must not lose the pick-up edit either.
test("S1-267d an owner without a mail tenant still commits the pick-up change", { skip }, async () => {
  const legacy = randomUUID(); // a sub-agency without a parent: no tenant to resolve
  await seedAgency(legacy, "Legacy Sub", "sub", null, ["transfer"]);
  const created = await call("POST", "/api/transfer-ops/jobs", w.t.admin, { ...manualJob(), ownerAgencyId: legacy });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const assigned = await call("POST", `/api/transfer-ops/jobs/${created.body.id}/assign`, w.t.admin,
    { supplier: { name: "Belek Transfers", contact: "ops@belek-transfers.example" } });
  assert.equal(assigned.status, 200, JSON.stringify(assigned.body));
  const changed = await call("PATCH", `/api/transfer-ops/jobs/${created.body.id}`, w.t.admin, { pickupAt: "2026-12-01T06:15:00Z" });
  assert.equal(changed.status, 200, JSON.stringify(changed.body));
  assert.equal(changed.body.pickupAt, "2026-12-01T06:15:00.000Z");
  const stored = await pool.query("SELECT pickup_at AS \"pickupAt\" FROM transfer_ops_jobs WHERE id = $1", [created.body.id]);
  assert.equal(new Date(stored.rows[0].pickupAt).toISOString(), "2026-12-01T06:15:00.000Z");
  const mail = await pool.query("SELECT count(*)::int AS n FROM email_outbox WHERE idempotency_key LIKE $1",
    [`transfer-pickup:${created.body.id}:%`]);
  assert.equal(mail.rows[0].n, 0);
});

// S1-264: a driver slot takes a driver and a greeter slot takes a greeter.
test("S1-264c crew role mismatch is refused both ways", { skip }, async () => {
  const driver = (await call("POST", "/api/transfer-ops/crew", w.t.masterA, { role: "driver", name: "Mehmet" })).body;
  const greeter = (await call("POST", "/api/transfer-ops/crew", w.t.masterA, { role: "greeter", name: "Zeynep" })).body;
  const job = await createJob();
  const swapped = await call("POST", `/api/transfer-ops/jobs/${job.id}/assign`, w.t.masterA, { driverId: greeter.id });
  assert.equal(swapped.status, 400, JSON.stringify(swapped.body));
  assert.equal(swapped.body.error, "CREW_ROLE_MISMATCH");
  const alsoSwapped = await call("POST", `/api/transfer-ops/jobs/${job.id}/assign`, w.t.masterA, { greeterId: driver.id });
  assert.equal(alsoSwapped.status, 400, JSON.stringify(alsoSwapped.body));
  assert.equal(alsoSwapped.body.error, "CREW_ROLE_MISMATCH");
  const ok = await call("POST", `/api/transfer-ops/jobs/${job.id}/assign`, w.t.masterA, { driverId: driver.id, greeterId: greeter.id });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.driverId, driver.id);
  assert.equal(ok.body.greeterId, greeter.id);
});

// S1-264: a retired vehicle or crew member cannot be assigned.
test("S1-264d an inactive vehicle or crew member is refused", { skip }, async () => {
  const vehicle = (await call("POST", "/api/transfer-ops/vehicles", w.t.masterA, { plate: "07 RET 1", vehicleType: "Van", capacity: 8 })).body;
  const driver = (await call("POST", "/api/transfer-ops/crew", w.t.masterA, { role: "driver", name: "Retired" })).body;
  await pool.query("UPDATE transfer_vehicles SET active = false WHERE id = $1", [vehicle.id]);
  await pool.query("UPDATE transfer_crew SET active = false WHERE id = $1", [driver.id]);
  const job = await createJob();
  const badVehicle = await call("POST", `/api/transfer-ops/jobs/${job.id}/assign`, w.t.masterA, { vehicleId: vehicle.id });
  assert.equal(badVehicle.status, 409, JSON.stringify(badVehicle.body));
  assert.equal(badVehicle.body.error, "RESOURCE_INACTIVE");
  const badDriver = await call("POST", `/api/transfer-ops/jobs/${job.id}/assign`, w.t.masterA, { driverId: driver.id });
  assert.equal(badDriver.status, 409, JSON.stringify(badDriver.body));
  assert.equal(badDriver.body.error, "RESOURCE_INACTIVE");
  const untouched = await pool.query("SELECT vehicle_id, driver_id FROM transfer_ops_jobs WHERE id = $1", [job.id]);
  assert.equal(untouched.rows[0].vehicle_id, null);
  assert.equal(untouched.rows[0].driver_id, null);
});
