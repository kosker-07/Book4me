// TOUR-MINPAX-1 (#1470, S1.29 §3.3): a departure below its minimum pax can be cancelled by
// operations. On cancel every live tour booking is cancelled, seats are released, the status
// history and audit record the decision, the agency and the hotel are mailed once, and the fee
// follows the uploader's condition (tours.below_min_fee_percent, default 0).
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "tour-minpax-secret-at-least-32-bytes-long";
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
  dmc: string; buyer: string; other: string; hotelPartner: string; pkg: string;
  hotel: string; tour: string; dep: string; atMinTour: string; atMinDep: string;
  freeTour: string; freeDep: string;
  bookingA: string; bookingB: string; atMinBooking: string; freeBooking: string;
  foreignTour: string; foreignDep: string;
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
    tour: id(), dep: id(), atMinTour: id(), atMinDep: id(), freeTour: id(), freeDep: id(),
    bookingA: id(), bookingB: id(), atMinBooking: id(), freeBooking: id(), foreignTour: id(), foreignDep: id(),
    t: {} as World["t"]
  };
  await pool.query("INSERT INTO packages(id,name) VALUES($1,'Tour package')", [w.pkg]);
  await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'tour',true)", [w.pkg]);
  await pool.query(`INSERT INTO agencies(id,name,type,contract_services,package_id) VALUES
       ($1,'Min Pax DMC','master','{tour}',$5),($2,'Buyer Sub','sub','{tour}',$5),
       ($3,'Foreign DMC','master','{tour}',$5),($4,'Hotel Partner DMC','master','{hotel}',$5)`,
    [w.dmc, w.buyer, w.other, w.hotelPartner, w.pkg]);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'Belek Resort','Belek','active')",
    [w.hotel, w.hotelPartner]);
  // tours.min_pax = 5 and a 10% uploader fee.
  await pool.query(`INSERT INTO tours(id,owner_agency_id,name,region,kind,duration_minutes,start_time,languages,
      sale_open,min_pax,below_min_fee_percent)
      VALUES($1,$2,'Old Town Walk','Belek','half_day',240,'09:00'::time,'{TR,EN}',true,5,10)`, [w.tour, w.dmc]);
  await pool.query("INSERT INTO tour_departures(id,tour_id,depart_date,capacity,sale_open) VALUES($1,$2,'2027-03-10',10,true)",
    [w.dep, w.tour]);
  // A departure exactly at its minimum must not be cancellable.
  await pool.query(`INSERT INTO tours(id,owner_agency_id,name,region,kind,duration_minutes,start_time,languages,
      sale_open,min_pax)
      VALUES($1,$2,'At Min Walk','Belek','half_day',120,'09:00'::time,'{TR}',true,2)`, [w.atMinTour, w.dmc]);
  await pool.query("INSERT INTO tour_departures(id,tour_id,depart_date,capacity,booked,sale_open) VALUES($1,$2,'2027-03-11',10,2,true)",
    [w.atMinDep, w.atMinTour]);
  // A below-min departure on a tour that never set the fee: the uploaded default is 0.
  await pool.query(`INSERT INTO tours(id,owner_agency_id,name,region,kind,duration_minutes,start_time,languages,
      sale_open,min_pax)
      VALUES($1,$2,'Free Fee Walk','Belek','half_day',120,'09:00'::time,'{TR}',true,3)`, [w.freeTour, w.dmc]);
  await pool.query("INSERT INTO tour_departures(id,tour_id,depart_date,capacity,booked,sale_open) VALUES($1,$2,'2027-03-12',10,2,true)",
    [w.freeDep, w.freeTour]);
  await pool.query(`INSERT INTO tours(id,owner_agency_id,name,region,kind,duration_minutes,start_time,languages,sale_open)
      VALUES($1,$2,'Foreign Tour','Belek','half_day',120,'09:00'::time,'{TR}',true)`, [w.foreignTour, w.other]);
  await pool.query("INSERT INTO tour_departures(id,tour_id,depart_date,capacity,sale_open) VALUES($1,$2,'2027-03-10',10,true)",
    [w.foreignDep, w.foreignTour]);

  const mkBooking = async (bookingId: string, dep: string, tour: string, date: string, total: string, pax: number, guest: string) => {
    await pool.query(`INSERT INTO bookings(id,booking_no,agency_id,kind,total,currency,status,room_count,
        guest_first_name,guest_last_name,guest_email)
      VALUES($1,'TO3-' || $2,$3,'tour',$4,'EUR','approved',1,'Ada','Yilmaz',$5)`,
      [bookingId, bookingId.slice(0, 8), w.buyer, total, guest]);
    await pool.query(`INSERT INTO tour_bookings(booking_id,tour_id,departure_id,tour_date,pax_adult,pax_child,pax_infant,
        currency,net_minor,pickup_hotel_id,pickup_time)
      VALUES($1,$2,$3,$4,$5,0,0,'EUR',$6,$7,'08:15')`,
      [bookingId, tour, dep, date, pax, Math.round(Number(total) * 100), w.hotel]);
  };
  await mkBooking(w.bookingA, w.dep, w.tour, "2027-03-10", "120.00", 2, "a1@example.com");
  await mkBooking(w.bookingB, w.dep, w.tour, "2027-03-10", "130.00", 2, "a2@example.com");
  await mkBooking(w.atMinBooking, w.atMinDep, w.atMinTour, "2027-03-11", "90.00", 2, "a3@example.com");
  await mkBooking(w.freeBooking, w.freeDep, w.freeTour, "2027-03-12", "70.00", 2, "a4@example.com");
  // The departure row must agree with the bookings used for the pax count.
  await pool.query("UPDATE tour_departures SET booked = 4 WHERE id = $1", [w.dep]);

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
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,'hotel-user@test.local',$2,'master_agency',$3)",
    [id(), hashPassword(PW), w.hotelPartner]);
  w.t = t;
});

const bookingStatus = async (id: string) =>
  (await pool.query("SELECT status FROM bookings WHERE id = $1", [id])).rows[0].status as string;
const depRow = async (id: string) =>
  (await pool.query("SELECT ops_status, booked FROM tour_departures WHERE id = $1", [id])).rows[0];
const outbox = async (dep: string) =>
  (await pool.query("SELECT to_address, kind, idempotency_key FROM email_outbox WHERE kind = 'tour_below_min' AND idempotency_key LIKE $1 ORDER BY to_address",
    [`tour-below-min:${dep}:%`])).rows as { to_address: string; kind: string; idempotency_key: string }[];

test("S1-307a below the minimum cancels every live booking, releases seats and records the decision", { skip }, async () => {
  const r = await call("POST", `/api/tour-ops/departures/${w.dep}/cancel-below-min`, w.t.dmc, { note: "only 4 of 5" });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.status, "cancelled");
  assert.equal(r.body.cancelled, 2);
  assert.equal(await bookingStatus(w.bookingA), "cancelled");
  assert.equal(await bookingStatus(w.bookingB), "cancelled");
  const dep = await depRow(w.dep);
  assert.equal(dep.ops_status, "cancelled");
  assert.equal(Number(dep.booked), 0, "seats released");
  const hist = await pool.query(
    "SELECT from_status, to_status, note FROM tour_ops_status_history WHERE departure_id = $1 ORDER BY created_at", [w.dep]);
  assert.equal(hist.rowCount, 1);
  assert.equal(hist.rows[0].from_status, "planned");
  assert.equal(hist.rows[0].to_status, "cancelled");
  const audits = await pool.query("SELECT action FROM audit_logs WHERE entity_id = $1", [w.dep]);
  assert.ok(audits.rows.some((x: any) => x.action === "tour_ops.below_min.cancelled"));
  const bookingAudits = await pool.query("SELECT action FROM audit_logs WHERE entity_id = $1", [w.bookingA]);
  assert.ok(bookingAudits.rows.some((x: any) => x.action === "booking.cancelled"));
});

test("S1-307b a departure at its minimum is refused and nothing changes", { skip }, async () => {
  const before = await depRow(w.atMinDep);
  const r = await call("POST", `/api/tour-ops/departures/${w.atMinDep}/cancel-below-min`, w.t.dmc, {});
  assert.equal(r.status, 409, JSON.stringify(r.body));
  assert.equal(r.body.error, "BELOW_MIN_NOT_MET");
  assert.equal(await bookingStatus(w.atMinBooking), "approved");
  const after = await depRow(w.atMinDep);
  assert.equal(after.ops_status, before.ops_status);
  assert.equal(Number(after.booked), Number(before.booked));
});

test("S1-307c the agency and the hotel are mailed once, deduplicated", { skip }, async () => {
  const r = await call("POST", `/api/tour-ops/departures/${w.dep}/cancel-below-min`, w.t.dmc, {});
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const rows = await outbox(w.dep);
  assert.deepEqual(rows.map((x) => x.to_address), ["buyer-user@test.local", "hotel-user@test.local"]);
  for (const row of rows) assert.equal(row.idempotency_key, `tour-below-min:${w.dep}:${row.to_address}`);
  const dupe = await pool.query(
    "SELECT count(*)::int AS n FROM email_outbox WHERE kind='tour_below_min' AND idempotency_key=$1",
    [`tour-below-min:${w.dep}:buyer-user@test.local`]);
  assert.equal(dupe.rows[0].n, 1);
});

test("S1-307c pickup hotels linked only to inactive bookings do not receive a below-minimum notice", { skip }, async () => {
  const stale: {id:string; status:string}[] = [];
  for (const status of ["cancelled", "rejected"] as const) {
    const partner = randomUUID(), hotel = randomUUID(), booking = randomUUID();
    await pool.query("INSERT INTO agencies(id,name,type) VALUES($1,$2,'master')", [partner, status + " pickup partner"]);
    await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,$3,'Belek','active')",
      [hotel, partner, status + " pickup hotel"]);
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'master_agency',$4)",
      [randomUUID(), status + "-pickup@test.local", hashPassword(PW), partner]);
    await pool.query(`INSERT INTO bookings(id,booking_no,agency_id,kind,total,currency,status,room_count,
        guest_first_name,guest_last_name,guest_email)
      VALUES($1,'TO3-INACTIVE-' || $2,$3,'tour',80,'EUR',$4,1,'Ada','Yilmaz',$5)`,
      [booking, status, w.buyer, status, status + "-guest@test.local"]);
    await pool.query(`INSERT INTO tour_bookings(booking_id,tour_id,departure_id,tour_date,pax_adult,pax_child,pax_infant,
        currency,net_minor,pickup_hotel_id,pickup_time)
      VALUES($1,$2,$3,'2027-03-10',1,0,0,'EUR',8000,$4,'08:15')`,
      [booking, w.tour, w.dep, hotel]);
    stale.push({id:booking,status});
  }
  const r = await call("POST", `/api/tour-ops/departures/${w.dep}/cancel-below-min`, w.t.dmc, {});
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.cancelled, 2, "only the two live bookings are cancelled now");
  assert.equal(r.body.mailsQueued, 2);
  assert.deepEqual((await outbox(w.dep)).map(row => row.to_address), ["buyer-user@test.local", "hotel-user@test.local"]);
  for (const booking of stale) assert.equal(await bookingStatus(booking.id), booking.status);
});

test("S1-307d the fee follows the uploader's percent and is zero by default", { skip }, async () => {
  const r = await call("POST", `/api/tour-ops/departures/${w.dep}/cancel-below-min`, w.t.dmc, {});
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const fees = (r.body.bookings as { bookingId: string; fee: string; feePercent: number }[])
    .sort((a, b) => a.bookingId.localeCompare(b.bookingId));
  assert.equal(fees[0].feePercent, 10);
  const totals: Record<string, string> = { [w.bookingA]: "12.00", [w.bookingB]: "13.00" };
  for (const f of fees) assert.equal(f.fee, totals[f.bookingId], "10% of the booking total in minor units");

  const free = await call("POST", `/api/tour-ops/departures/${w.freeDep}/cancel-below-min`, w.t.dmc, {});
  assert.equal(free.status, 200, JSON.stringify(free.body));
  assert.equal(free.body.bookings[0].feePercent, 0);
  assert.equal(free.body.bookings[0].fee, "0.00", "no uploaded condition means no fee");
});

test("S1-307e another operator's departure answers 404 and nothing is cancelled", { skip }, async () => {
  const r = await call("POST", `/api/tour-ops/departures/${w.foreignDep}/cancel-below-min`, w.t.dmc, {});
  assert.equal(r.status, 404, JSON.stringify(r.body));
  assert.equal((await depRow(w.foreignDep)).ops_status, "planned");
  const n = await pool.query("SELECT count(*)::int AS n FROM email_outbox WHERE kind='tour_below_min'");
  assert.equal(n.rows[0].n, 0);
});

test("S1-307f a cancelled departure is not sellable: the seat hold answers DEPARTURE_CANCELLED", { skip }, async () => {
  const r = await call("POST", `/api/tour-ops/departures/${w.dep}/cancel-below-min`, w.t.dmc, {});
  assert.equal(r.status, 200, JSON.stringify(r.body));

  const { holdTourSeats } = await import("../../server/tour-sale");
  await assert.rejects(
    holdTourSeats(pool, w.dep, 1),
    (e: any) => e?.status === 409 && e?.message === "DEPARTURE_CANCELLED"
  );
  const dep = await depRow(w.dep);
  assert.equal(Number(dep.booked), 0, "the refused hold left the booked count untouched");
});

test("S1-307g the below-minimum fee never stacks with the uploaded cancellation terms", { skip }, async () => {
  // A 50% regular cancellation term plus the 10% below-minimum condition: only 10% is charged.
  await pool.query("INSERT INTO tour_cancellation_terms(tour_id, days_before, fee_percent) VALUES($1, 30, 50)", [w.tour]);
  const r = await call("POST", `/api/tour-ops/departures/${w.dep}/cancel-below-min`, w.t.dmc, {});
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const fees = (r.body.bookings as { bookingId: string; fee: string; feePercent: number }[])
    .sort((a, b) => a.bookingId.localeCompare(b.bookingId));
  for (const f of fees) {
    assert.equal(f.feePercent, 10, "below_min_fee_percent is the only fee, the 50% term is not stacked");
  }
  const totals: Record<string, string> = { [w.bookingA]: "12.00", [w.bookingB]: "13.00" };
  for (const f of fees) assert.equal(f.fee, totals[f.bookingId], "10% of the booking total, not 50% or 60%");
});
