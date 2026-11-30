// TOUR-MERGE-1 (#1471, S1.29 §3.3): instead of cancelling, operations may merge a below-minimum
// departure into another departure of the same tour. Live bookings move to the target, source seats
// are released, target seats are held atomically, guests and the agency are mailed once, and no fee
// or ledger line moves (the sale stays exactly as sold).
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "tour-merge-secret-at-least-32-bytes-long";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;
const PW = "integration-password-1";

async function call(method: string, p: string, token: string, body?: unknown) {
  const r = await fetch(base + p, {
    method,
    headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const type = r.headers.get("content-type") ?? "";
  return { status: r.status, body: type.includes("json") ? await r.json() as any : await r.text() as string };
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
  dmc: string; buyer: string; other: string; hotelPartner: string; pkg: string; hotel: string;
  tour: string; dep: string; targetDep: string; fullDep: string; foreignTour: string; foreignDep: string;
  otherTour: string; otherTourDep: string;
  bookingA: string; bookingB: string;
  t: Record<"dmc" | "other", string>;
}
let w: World;

beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE tour_guide_vouchers, tour_guide_cash, tour_guide_cash_balances, tour_supplier_contacts,
    tour_ops_status_history, tour_ops_assignments, tour_departures, tour_bookings, tours,
    booking_price_snapshots, bookings, ledger_lines, ledger_entries, agencies, users, hotels,
    transfer_crew, packages, package_modules, agency_module_toggles, audit_logs, email_outbox CASCADE`);
  await pool.query("INSERT INTO department_permissions(role,module) VALUES('master_agency','tour') ON CONFLICT DO NOTHING");
  const id = () => randomUUID();
  w = {
    dmc: id(), buyer: id(), other: id(), hotelPartner: id(), pkg: id(), hotel: id(),
    tour: id(), dep: id(), targetDep: id(), fullDep: id(), foreignTour: id(), foreignDep: id(),
    otherTour: id(), otherTourDep: id(), bookingA: id(), bookingB: id(), t: {} as World["t"]
  };
  await pool.query("INSERT INTO packages(id,name) VALUES($1,'Tour package')", [w.pkg]);
  await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'tour',true)", [w.pkg]);
  await pool.query(`INSERT INTO agencies(id,name,type,contract_services,package_id) VALUES
       ($1,'Merge DMC','master','{tour}',$5),($2,'Buyer Sub','sub','{tour}',$5),
       ($3,'Foreign DMC','master','{tour}',$5),($4,'Hotel Partner DMC','master','{hotel}',$5)`,
    [w.dmc, w.buyer, w.other, w.hotelPartner, w.pkg]);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'Belek Resort','Belek','active')",
    [w.hotel, w.hotelPartner]);
  await pool.query(`INSERT INTO tours(id,owner_agency_id,name,region,kind,duration_minutes,start_time,languages,sale_open,min_pax)
      VALUES($1,$2,'Old Town Walk','Belek','half_day',240,'09:00'::time,'{TR,EN}',true,5)`, [w.tour, w.dmc]);
  // The below-min source: 4 of 5 seats sold.
  await pool.query("INSERT INTO tour_departures(id,tour_id,depart_date,capacity,booked,sale_open) VALUES($1,$2,'2027-03-10',10,4,true)",
    [w.dep, w.tour]);
  // A target on the same tour with room, and one without room.
  await pool.query("INSERT INTO tour_departures(id,tour_id,depart_date,capacity,sale_open) VALUES($1,$2,'2027-03-17',10,true)",
    [w.targetDep, w.tour]);
  await pool.query("INSERT INTO tour_departures(id,tour_id,depart_date,capacity,booked,sale_open) VALUES($1,$2,'2027-03-24',2,2,true)",
    [w.fullDep, w.tour]);
  // Another tour of the same owner: merge into a different tour must refuse.
  await pool.query(`INSERT INTO tours(id,owner_agency_id,name,region,kind,duration_minutes,start_time,languages,sale_open,min_pax)
      VALUES($1,$2,'Other Walk','Belek','half_day',120,'09:00'::time,'{TR}',true,1)`, [w.otherTour, w.dmc]);
  await pool.query("INSERT INTO tour_departures(id,tour_id,depart_date,capacity,sale_open) VALUES($1,$2,'2027-03-17',10,true)",
    [w.otherTourDep, w.otherTour]);
  // A foreign operator's departure: 404.
  await pool.query(`INSERT INTO tours(id,owner_agency_id,name,region,kind,duration_minutes,start_time,languages,sale_open,min_pax)
      VALUES($1,$2,'Foreign Tour','Belek','half_day',120,'09:00'::time,'{TR}',true,1)`, [w.foreignTour, w.other]);
  await pool.query("INSERT INTO tour_departures(id,tour_id,depart_date,capacity,sale_open) VALUES($1,$2,'2027-03-17',10,true)",
    [w.foreignDep, w.foreignTour]);

  const mkBooking = async (bookingId: string, dep: string, tour: string, date: string, total: string, pax: number, guest: string) => {
    await pool.query(`INSERT INTO bookings(id,booking_no,agency_id,kind,total,currency,status,room_count,
        guest_first_name,guest_last_name,guest_email)
      VALUES($1,'TM3-' || $2,$3,'tour',$4,'EUR','approved',1,'Ada','Yilmaz',$5)`,
      [bookingId, bookingId.slice(0, 8), w.buyer, total, guest]);
    await pool.query(`INSERT INTO tour_bookings(booking_id,tour_id,departure_id,tour_date,pax_adult,pax_child,pax_infant,
        currency,net_minor,pickup_hotel_id,pickup_time)
      VALUES($1,$2,$3,$4,$5,0,0,'EUR',$6,$7,'08:15')`,
      [bookingId, tour, dep, date, pax, Math.round(Number(total) * 100), w.hotel]);
  };
  await mkBooking(w.bookingA, w.dep, w.tour, "2027-03-10", "120.00", 2, "a1@example.com");
  await mkBooking(w.bookingB, w.dep, w.tour, "2027-03-10", "130.00", 2, "a2@example.com");

  const t = {} as World["t"];
  for (const [key, agency, email] of [
    ["dmc", w.dmc, "dmc-user@test.local"],
    ["other", w.other, "other-user@test.local"]
  ] as const) {
    const uid = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'master_agency',$4)",
      [uid, email, hashPassword(PW), agency]);
    t[key] = issueSession({ sub: uid, role: "master_agency", agencyId: agency, ver: 0 }, process.env.SESSION_SECRET!);
  }
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,'buyer-user@test.local',$2,'sub_agency',$3)",
    [id(), hashPassword(PW), w.buyer]);
  w.t = t;
});

const depRow = async (id: string) =>
  (await pool.query("SELECT ops_status, booked FROM tour_departures WHERE id = $1", [id])).rows[0];
const bookingDep = async (id: string) =>
  (await pool.query("SELECT departure_id, tour_date::text AS tour_date FROM tour_bookings WHERE booking_id = $1", [id])).rows[0];
const mergeMails = async (dep: string) =>
  (await pool.query("SELECT to_address, idempotency_key FROM email_outbox WHERE kind = 'tour_merge' AND idempotency_key LIKE $1 ORDER BY to_address",
    [`tour-merge:${dep}:%`])).rows as { to_address: string; idempotency_key: string }[];

test("S1-307m-a live bookings move, the source is cancelled and the target pax rises", { skip }, async () => {
  const r = await call("POST", `/api/tour-ops/departures/${w.dep}/merge-below-min`, w.t.dmc, { targetDepartureId: w.targetDep });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.status, "cancelled");
  assert.equal(r.body.moved, 2);
  assert.equal(r.body.pax, 4);
  assert.equal((await depRow(w.dep)).ops_status, "cancelled");
  assert.equal(Number((await depRow(w.dep)).booked), 0, "source seats released");
  assert.equal(Number((await depRow(w.targetDep)).booked), 4, "target seats held");
  const a = await bookingDep(w.bookingA);
  const b = await bookingDep(w.bookingB);
  assert.equal(a.departure_id, w.targetDep);
  assert.equal(b.departure_id, w.targetDep);
  assert.equal(a.tour_date, "2027-03-17");
  const hist = await pool.query(
    "SELECT from_status, to_status FROM tour_ops_status_history WHERE departure_id = $1", [w.dep]);
  assert.equal(hist.rowCount, 1);
  assert.deepEqual([hist.rows[0].from_status, hist.rows[0].to_status], ["planned", "cancelled"]);
  const audits = await pool.query("SELECT action FROM audit_logs WHERE entity_id = $1", [w.dep]);
  assert.ok(audits.rows.some((x: any) => x.action === "tour_ops.below_min.merged"));
});

test("S1-307m-b a target short of seats refuses with 409 and nothing moves", { skip }, async () => {
  const r = await call("POST", `/api/tour-ops/departures/${w.dep}/merge-below-min`, w.t.dmc, { targetDepartureId: w.fullDep });
  assert.equal(r.status, 409, JSON.stringify(r.body));
  assert.equal(r.body.error, "TOUR_SOLD_OUT");
  assert.equal((await depRow(w.dep)).ops_status, "planned");
  assert.equal(Number((await depRow(w.dep)).booked), 4);
  assert.equal(Number((await depRow(w.fullDep)).booked), 2);
  assert.equal((await bookingDep(w.bookingA)).departure_id, w.dep);
});

test("S1-307m-c a target of another tour or another owner is refused", { skip }, async () => {
  const anotherTour = await call("POST", `/api/tour-ops/departures/${w.dep}/merge-below-min`, w.t.dmc, { targetDepartureId: w.otherTourDep });
  assert.equal(anotherTour.status, 409, JSON.stringify(anotherTour.body));
  assert.equal(anotherTour.body.error, "INVALID_TARGET");
  const anotherOwner = await call("POST", `/api/tour-ops/departures/${w.dep}/merge-below-min`, w.t.dmc, { targetDepartureId: w.foreignDep });
  assert.equal(anotherOwner.status, 404, JSON.stringify(anotherOwner.body));
  assert.equal((await depRow(w.dep)).ops_status, "planned");
  assert.equal((await bookingDep(w.bookingA)).departure_id, w.dep);
});

test("S1-307m-d two operators at once: exactly one merges, the other answers 409", { skip }, async () => {
  const [x, y] = await Promise.all([
    call("POST", `/api/tour-ops/departures/${w.dep}/merge-below-min`, w.t.dmc, { targetDepartureId: w.targetDep }),
    call("POST", `/api/tour-ops/departures/${w.dep}/merge-below-min`, w.t.dmc, { targetDepartureId: w.targetDep })
  ]);
  const codes = [x.status, y.status].sort();
  assert.deepEqual(codes, [200, 409]);
  assert.equal(Number((await depRow(w.targetDep)).booked), 4, "seats held once only");
});

test("S1-307m-e guests and the agency are mailed once", { skip }, async () => {
  const r = await call("POST", `/api/tour-ops/departures/${w.dep}/merge-below-min`, w.t.dmc, { targetDepartureId: w.targetDep });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const rows = await mergeMails(w.dep);
  assert.deepEqual(rows.map((x) => x.to_address), ["a1@example.com", "a2@example.com", "buyer-user@test.local"]);
  for (const row of rows) assert.equal(row.idempotency_key, `tour-merge:${w.dep}:${row.to_address}`);
});

test("S1-307m-f no fee, booking totals and the ledger stay unchanged", { skip }, async () => {
  const before = (await pool.query(
    "SELECT id, total::text AS total, currency, status FROM bookings WHERE id = ANY($1) ORDER BY id",
    [[w.bookingA, w.bookingB]])).rows;
  const ledgerBefore = (await pool.query("SELECT count(*)::int AS n FROM ledger_entries")).rows[0].n;
  const r = await call("POST", `/api/tour-ops/departures/${w.dep}/merge-below-min`, w.t.dmc, { targetDepartureId: w.targetDep });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.bookings.map((b: any) => b.fee), ["0.00", "0.00"]);
  const afterRows = (await pool.query(
    "SELECT id, total::text AS total, currency, status FROM bookings WHERE id = ANY($1) ORDER BY id",
    [[w.bookingA, w.bookingB]])).rows;
  assert.deepEqual(afterRows, before, "totals, currency and status unchanged");
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM ledger_entries")).rows[0].n, ledgerBefore);
});

test("S1-307m-g a source departure not in planned or guide_assigned is refused", { skip }, async () => {
  // Put the source into "started" status
  await pool.query("UPDATE tour_departures SET ops_status = 'started' WHERE id = $1", [w.dep]);
  const r = await call("POST", `/api/tour-ops/departures/${w.dep}/merge-below-min`, w.t.dmc, { targetDepartureId: w.targetDep });
  assert.equal(r.status, 409, JSON.stringify(r.body));
  assert.equal(r.body.error, "INVALID_STATUS");
  assert.equal((await depRow(w.dep)).ops_status, "started");
  assert.equal((await bookingDep(w.bookingA)).departure_id, w.dep);
});

test("S1-307m-h a target departure in closed status is refused", { skip }, async () => {
  // Put the target into "cancelled" status
  await pool.query("UPDATE tour_departures SET ops_status = 'cancelled' WHERE id = $1", [w.targetDep]);
  const r = await call("POST", `/api/tour-ops/departures/${w.dep}/merge-below-min`, w.t.dmc, { targetDepartureId: w.targetDep });
  assert.equal(r.status, 409, JSON.stringify(r.body));
  assert.equal(r.body.error, "INVALID_TARGET");
  assert.equal(r.body.reason, "target_closed");
  assert.equal((await depRow(w.dep)).ops_status, "planned");
  assert.equal((await bookingDep(w.bookingA)).departure_id, w.dep);
});
