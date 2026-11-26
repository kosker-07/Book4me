import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { VALID_TERMS } from "./rate-plan-terms";
import { OPERATOR_DEPARTMENTS } from "./operator-departments";

export const initialNote = "Geç giriş";
export const revisedNote = "Geç giriş — 23:00";
export const password = "booking-note-fixture-password";

export async function bookingNoteFixture() {
  process.env.SESSION_SECRET ||= "booking-note-fixture-session-secret";
  const [{ pool }, { default: app }, { hashPassword }] = await Promise.all([
    import("../../../server/db"), import("../../../server/app"), import("../../../server/security")
  ]);
  const dmc = randomUUID(), otherDmc = randomUUID(), sub = randomUUID();
  const hotel = randomUUID(), room = randomUUID(), plan = randomUUID(), booking = randomUUID();
  const operator = randomUUID();
  const operatorEmail = `operator-${booking}@example.test`;
  const ownerEmail = `owner-${booking}@example.test`;
  const foreignEmail = `foreign-${booking}@example.test`;
  const packageId = randomUUID();
  await pool.query("INSERT INTO packages(id,name) VALUES ($1,$2)", [packageId, "Booking Notes " + packageId]);
  await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES ($1,'reservations',true)", [packageId]);
  await pool.query(
    `INSERT INTO agencies(id,name,type,contract_services,package_id)
     VALUES ($1,'Notes DMC','master',ARRAY['reservations'],$3),($2,'Foreign DMC','master',DEFAULT,DEFAULT)`,
    [dmc, otherDmc, packageId]);
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'Notes Agency','sub',$2)", [sub, dmc]);
  await pool.query(
    `INSERT INTO users(id,email,password_hash,role,agency_id,language)
     VALUES ($1,$2,$3,'back_office',NULL,'tr'),($4,$5,$3,'master_agency',$6,'tr'),($7,$8,$3,'master_agency',$9,'tr')`,
    [operator, operatorEmail, hashPassword(password), randomUUID(), ownerEmail, dmc, randomUUID(), foreignEmail, otherDmc]);
  // S1-018: the operator needs the Reservations department to reach the note route.
  await pool.query(`INSERT INTO operator_department_members(user_id, department) SELECT $1, d FROM unnest($2::text[]) AS d`,
    [operator, [...OPERATOR_DEPARTMENTS]]);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Notes Hotel','Antalya','active')", [hotel, dmc]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,'Standard',2,0)", [room, hotel]);
  await pool.query(
    "INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3,$4)",
    [plan, room, VALID_TERMS.cancellationPolicy, VALID_TERMS.paymentTerms]);
  await pool.query(
    `INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,
       guest_first_name,guest_last_name,operation_note)
     VALUES ($1,$2,$3,$4,$5,'2030-06-01','2030-06-03',1,200,'EUR','pending','Note','Guest',$6)`,
    [booking, "NOTE-" + booking.slice(0, 8), sub, hotel, plan, initialNote]);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    pool, operator, operatorEmail, ownerEmail, foreignEmail, booking,
    base: "http://127.0.0.1:" + (server.address() as AddressInfo).port,
    detailPath: "/api/backoffice/bookings/" + booking,
    async close() {
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
      await pool.end();
    }
  };
}
