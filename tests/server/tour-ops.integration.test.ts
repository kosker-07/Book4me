// TOUR-OPS-1 (S1.29 §4-§6; S1-308..S1-310): the daily tour board, assignment and statuses.
// Rules under test:
//  - S1-308: guide/vehicle/driver/supplier assignment, no second resource store, overlap warning
//            across transfer jobs and tour departures, over-capacity refused.
//  - S1-309: planned -> guide_assigned -> started -> completed, plus no_show and cancelled;
//            every transition is audited and keeps its history.
//  - S1-310: guide sheet, hotel pick-up list and daily report as CSV; pick-up notice mail.
//  - S1.29 §4/§7: the Tour module gate and tenant scope (a foreign departure is 404).
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "tour-ops-secret-at-least-32-bytes-long";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;
const PW = "integration-password-1";

async function call(method: string, p: string, token: string, body?: unknown) {
  const r = await fetch(base + p, {
    method,
    headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const type = r.headers.get("content-type") ?? "";
  return {
    status: r.status,
    body: type.includes("json") ? await r.json() as any : await r.text() as string,
    headers: r.headers
  };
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

interface World {
  dmc: string; other: string; noTour: string; pkg: string; hotel: string;
  guide: string; driver: string; vehicle: string;
  tour: string; tourLate: string; otherTour: string; dep: string; depLate: string; otherDep: string;
  booking: string;
  t: Record<"dmc" | "other" | "noTour" | "admin", string>;
}
let w: World;

beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE tour_ops_status_history, tour_ops_assignments, tour_departures, tour_bookings,
    tour_pickups, tour_periods, tour_cancellation_terms, tours, booking_price_snapshots,
    transfer_job_status_history, transfer_ops_jobs, transfer_crew, transfer_vehicles,
    bookings, agencies, users, hotels, packages, package_modules, agency_module_toggles,
    audit_logs, email_outbox CASCADE`);
  await pool.query("INSERT INTO department_permissions(role,module) VALUES('master_agency','tour') ON CONFLICT DO NOTHING");
  const id = () => randomUUID();
  w = { dmc: id(), other: id(), noTour: id(), pkg: id(), hotel: id(), guide: id(), driver: id(), vehicle: id(),
    tour: id(), tourLate: id(), otherTour: id(), dep: id(), depLate: id(), otherDep: id(), booking: id(), t: {} as World["t"] };
  await pool.query("INSERT INTO packages(id,name) VALUES($1,'Tour package')", [w.pkg]);
  await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'tour',true),($1,'transfer',true)", [w.pkg]);
  await pool.query(
    `INSERT INTO agencies(id,name,type,contract_services,package_id) VALUES
       ($1,'Tour Ops DMC','master','{tour,transfer}',$4),($2,'Other Tour DMC','master','{tour,transfer}',$4),
       ($3,'No-Tour DMC','master','{hotel}',$4)`,
    [w.dmc, w.other, w.noTour, w.pkg]);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'Belek Resort','Belek','active')",
    [w.hotel, w.dmc]);
  await pool.query("INSERT INTO transfer_crew(id,owner_agency_id,role,name,phone,languages,licence_no) VALUES($1,$2,'greeter','Mehmet Rehber','+90 555 1','{TR,EN}','G-77')",
    [w.guide, w.dmc]);
  await pool.query("INSERT INTO transfer_crew(id,owner_agency_id,role,name,phone) VALUES($1,$2,'driver','Ali Sofor','+90 555 2')",
    [w.driver, w.dmc]);
  await pool.query("INSERT INTO transfer_vehicles(id,owner_agency_id,plate,vehicle_type,capacity) VALUES($1,$2,'07 TOUR 1','Minibus',4)",
    [w.vehicle, w.dmc]);
  for (const [tourId, start] of [[w.tour, "09:00"], [w.tourLate, "11:00"]] as const)
    await pool.query(`INSERT INTO tours(id,owner_agency_id,name,region,kind,duration_minutes,start_time,languages,sale_open)
      VALUES($1,$2,$3,'Belek','half_day',240,$4::time,'{TR,EN}',true)`,
      [tourId, w.dmc, start === "09:00" ? "Old Town Walk" : "Canyon Trip", start]);
  for (const [depId, tourId] of [[w.dep, w.tour], [w.depLate, w.tourLate]] as const)
    await pool.query("INSERT INTO tour_departures(id,tour_id,depart_date,capacity,sale_open) VALUES($1,$2,'2027-03-10',10,true)",
      [depId, tourId]);
  await pool.query(`INSERT INTO tours(id,owner_agency_id,name,region,kind,duration_minutes,start_time,languages,sale_open)
    VALUES($1,$2,'Foreign Tour','Belek','half_day',120,'09:00'::time,'{TR}',true)`, [w.otherTour, w.other]);
  await pool.query("INSERT INTO tour_departures(id,tour_id,depart_date,capacity,sale_open) VALUES($1,$2,'2027-03-10',10,true)",
    [w.otherDep, w.otherTour]);
  await pool.query(`INSERT INTO bookings(id,booking_no,agency_id,kind,total,currency,status,room_count,
      guest_first_name,guest_last_name,guest_email)
    VALUES($1,'TO-' || $2,$3,'tour',120.00,'EUR','pending',1,'Ada','Yilmaz','ada@example.com')`,
    [w.booking, w.booking.slice(0, 8), w.dmc]);
  await pool.query(`INSERT INTO tour_bookings(booking_id,tour_id,departure_id,tour_date,pax_adult,pax_child,pax_infant,
      currency,net_minor,pickup_hotel_id,pickup_time)
    VALUES($1,$2,$3,'2027-03-10',2,1,0,'EUR',12000,$4,'08:15')`, [w.booking, w.tour, w.dep, w.hotel]);
  const t = {} as World["t"];
  for (const [key, role, agency] of [["dmc", "master_agency", w.dmc], ["other", "master_agency", w.other],
    ["noTour", "master_agency", w.noTour], ["admin", "system_admin", null]] as const) {
    const uid = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,$4,$5)",
      [uid, `tour-ops-${key}@test.local`, hashPassword(PW), role, agency]);
    t[key] = issueSession({ sub: uid, role, agencyId: agency, ver: 0 }, process.env.SESSION_SECRET!);
  }
  w.t = t;
});

const board = (query = "") => call("GET", `/api/tour-ops/board?date=2027-03-10${query}`, w.t.dmc);
const assign = (dep: string, body: object) => call("POST", `/api/tour-ops/departures/${dep}/assign`, w.t.dmc, body);
const move = (dep: string, status: string) => call("POST", `/api/tour-ops/departures/${dep}/status`, w.t.dmc, { status });

test("S1-308a guide, vehicle and driver are assigned to a departure and the status follows", { skip }, async () => {
  const r = await assign(w.dep, { guideId: w.guide, vehicleId: w.vehicle, driverId: w.driver });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.guide.id, w.guide);
  assert.equal(r.body.guide.name, "Mehmet Rehber");
  assert.deepEqual(r.body.guide.languages, ["TR", "EN"]);
  assert.equal(r.body.vehicle.plate, "07 TOUR 1");
  assert.equal(r.body.driver.name, "Ali Sofor");
  assert.equal(r.body.status, "guide_assigned");
  const audits = await pool.query("SELECT action FROM audit_logs WHERE entity_id = $1 ORDER BY created_at", [w.dep]);
  assert.deepEqual(audits.rows.map((x: any) => x.action), ["tour_ops.assignment.updated"]);
});

test("S1-308b an overlapping tour departure and an overlapping transfer warn for the guide", { skip }, async () => {
  const second = await assign(w.depLate, { guideId: w.guide });
  assert.equal(second.status, 200, JSON.stringify(second.body));
  const r = await assign(w.dep, { guideId: w.guide });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.ok(r.body.warnings.includes("GUIDE_OVERLAP"), JSON.stringify(r.body.warnings));

  // A transfer job for the same person on the same date also clashes (one resource store).
  await pool.query(`INSERT INTO transfer_ops_jobs(owner_agency_id, source, direction, service_date, airport, region,
      guest_name, pax_adult, pickup_at, status, greeter_id)
    VALUES($1,'manual','arrival','2027-03-10','AYT','BELEK','Transfer Guest',2,'2027-03-10T09:30:00Z','planned',$2)`,
    [w.dmc, w.guide]);
  const again = await assign(w.dep, { guideId: w.guide });
  assert.equal(again.status, 200, JSON.stringify(again.body));
  assert.ok(again.body.warnings.includes("GUIDE_OVERLAP"));
});

test("S1-308c a vehicle smaller than the booked pax is refused and nothing is written", { skip }, async () => {
  await pool.query("UPDATE transfer_vehicles SET capacity = 2 WHERE id = $1", [w.vehicle]);
  const r = await assign(w.dep, { vehicleId: w.vehicle });
  assert.equal(r.status, 409);
  assert.equal(r.body.error, "CAPACITY_EXCEEDED");
  const rows = await pool.query("SELECT count(*)::int AS n FROM tour_ops_assignments WHERE departure_id = $1", [w.dep]);
  assert.equal(rows.rows[0].n, 0);
});

test("S1-309a planned cannot jump to started, the chain runs in order", { skip }, async () => {
  const skipStep = await move(w.dep, "started");
  assert.equal(skipStep.status, 409);
  assert.equal(skipStep.body.error, "INVALID_TRANSITION");
  await assign(w.dep, { guideId: w.guide });
  assert.equal((await move(w.dep, "started")).status, 200);
  const done = await move(w.dep, "completed");
  assert.equal(done.status, 200);
  assert.equal(done.body.status, "completed");
});

test("S1-309b every transition keeps a history row and an audit row", { skip }, async () => {
  await assign(w.dep, { guideId: w.guide });
  await move(w.dep, "started");
  await move(w.dep, "completed");
  const history = await call("GET", `/api/tour-ops/departures/${w.dep}/history`, w.t.dmc);
  assert.equal(history.status, 200);
  assert.deepEqual(history.body.items.map((i: any) => `${i.from}->${i.to}`), ["planned->guide_assigned", "guide_assigned->started", "started->completed"]);
  const audits = await pool.query("SELECT count(*)::int AS n FROM audit_logs WHERE entity_id = $1 AND action = 'tour_ops.status.changed'", [w.dep]);
  assert.equal(audits.rows[0].n, 2);
});

test("S1-309c no_show and cancelled end the chain", { skip }, async () => {
  await assign(w.dep, { guideId: w.guide });
  assert.equal((await move(w.dep, "no_show")).status, 200);
  const after = await move(w.dep, "started");
  assert.equal(after.status, 409);
  assert.equal(after.body.error, "INVALID_TRANSITION");
  assert.equal((await move(w.depLate, "cancelled")).status, 200);
});

test("S1-310a the guide sheet carries the guide, the pick-up time and the pax", { skip }, async () => {
  await assign(w.dep, { guideId: w.guide, vehicleId: w.vehicle, driverId: w.driver });
  const r = await call("GET", "/api/tour-ops/outputs/guide-sheet.csv?date=2027-03-10", w.t.dmc);
  assert.equal(r.status, 200);
  assert.match(String(r.headers.get("content-type")), /text\/csv/);
  const lines = String(r.body).replace(/^\uFEFF/, "").trim().split(/\r?\n/);
  assert.match(lines[0], /guide,guidePhone,vehicle,driver,driverPhone,pax/);
  assert.match(lines[1], /Mehmet Rehber/);
  assert.match(lines[1], /07 TOUR 1/);
  assert.match(lines[1], /,3$/);
});

test("S1-310b the hotel pick-up list groups the pax per hotel and pick-up time", { skip }, async () => {
  const r = await call("GET", "/api/tour-ops/outputs/hotel-list.csv?date=2027-03-10", w.t.dmc);
  assert.equal(r.status, 200);
  const lines = String(r.body).replace(/^\uFEFF/, "").trim().split(/\r?\n/);
  assert.match(lines[0], /hotel,pickupTime,tour/);
  assert.match(lines[1], /Belek Resort,08:15,Old Town Walk,3/);
});

test("S1-310c the pick-up notice queues mail to the guest and to the supplier", { skip }, async () => {
  await assign(w.dep, { supplier: { name: "Belek Tours", contact: "ops@belektur.example" } });
  const r = await call("POST", `/api/tour-ops/departures/${w.dep}/pickup-notice`, w.t.dmc, {});
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.queued, 2);
  const rows = await pool.query("SELECT to_address FROM email_outbox WHERE kind = 'tour_pickup_time' ORDER BY to_address");
  assert.deepEqual(rows.rows.map((x: any) => x.to_address), ["ada@example.com", "ops@belektur.example"]);
});

test("S1-308e the board filters by region, language, status and unassigned", { skip }, async () => {
  await assign(w.depLate, { guideId: w.guide });
  const all = await board();
  assert.equal(all.status, 200);
  assert.equal(all.body.items.length, 2);
  const bel = await board("&region=BELEK");
  assert.equal(bel.body.items.length, 2);
  const noRegion = await board("&region=ANTALYA");
  assert.equal(noRegion.body.items.length, 0);
  const assigned = await board("&unassigned=true");
  assert.deepEqual(assigned.body.items.map((i: any) => i.departureId), [w.dep]);
  const planned = await board("&status=guide_assigned");
  assert.deepEqual(planned.body.items.map((i: any) => i.departureId), [w.depLate]);
  const tr = await board("&language=TR");
  assert.equal(tr.body.items.length, 2);
  const en = await board("&language=DE");
  assert.equal(en.body.items.length, 0);
});

test("S1-29a the tour gate and tenant scope apply to every tour-ops route", { skip }, async () => {
  const denied = await call("GET", "/api/tour-ops/board?date=2027-03-10", w.t.noTour);
  assert.equal(denied.status, 403);
  assert.equal(denied.body.error, "TOUR_NOT_ENABLED");
  const foreign = await call("POST", `/api/tour-ops/departures/${w.dep}/assign`, w.t.other, { guideId: w.guide });
  assert.equal(foreign.status, 404);
  const foreignStatus = await call("POST", `/api/tour-ops/departures/${w.dep}/status`, w.t.other, { status: "cancelled" });
  assert.equal(foreignStatus.status, 404);
  const ownDeparture = await call("POST", `/api/tour-ops/departures/${w.otherDep}/status`, w.t.other, { status: "cancelled" });
  assert.equal(ownDeparture.status, 200);
  const unknown = await call("POST", `/api/tour-ops/departures/${randomUUID()}/assign`, w.t.dmc, { guideId: w.guide });
  assert.equal(unknown.status, 404);
});

test("S1-308d the crew resource keeps the guide languages and licence number", { skip }, async () => {
  const created = await call("POST", "/api/transfer-ops/crew", w.t.dmc,
    { role: "greeter", name: "Zeynep Rehber", phone: "+90 555 3", languages: ["TR", "DE"], licenceNo: "G-91" });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.deepEqual(created.body.languages, ["TR", "DE"]);
  assert.equal(created.body.licenceNo, "G-91");
  const list = await call("GET", "/api/transfer-ops/crew?role=greeter", w.t.dmc);
  const row = list.body.items.find((i: any) => i.id === created.body.id);
  assert.deepEqual(row.languages, ["TR", "DE"]);
  assert.equal(row.licenceNo, "G-91");
});
