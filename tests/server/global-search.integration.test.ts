// S1.11 / S1-110a..c: global search, server side.
// One search across bookings. Results are tenant-scoped: a user of DMC A never sees a booking of DMC B, even
// when the guest surname is identical. A DMC (master/sub agency) response carries no supplier identity
// (supplier_agency_id, taken_over_by, penalty_waived_by). q is validated (>= 2 chars) and the result cap is 50.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "global-search-secret-at-least-32";

let pool: any, server: Server, base = "";
const ids = { dmcA: randomUUID(), subA: randomUUID(), dmcB: randomUUID(), subB: randomUUID(),
  hotelA: randomUUID(), hotelB: randomUUID(), roomA: randomUUID(), roomB: randomUUID(),
  planA: randomUUID(), planB: randomUUID(), bookingA: randomUUID(), bookingB: randomUUID() };
const tokens: Record<string, string> = {};

async function call(path: string, token?: string) {
  const res = await fetch(base + path, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  const raw = await res.text();
  let json: any;
  try { json = JSON.parse(raw); } catch { json = raw; }
  return { status: res.status, body: json };
}

const insertBooking = (id: string, no: string, agency: string, hotel: string, plan: string, surname: string) =>
  pool.query(`INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,
      guest_first_name,guest_last_name)
    VALUES($1,$2,$3,$4,$5,'2031-05-01','2031-05-03',1,300,'EUR','pending','Search',$6)`,
  [id, no, agency, hotel, plan, surname]);

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });

beforeEach(async () => {
  if (skip) return;
  const { hashPassword, issueSession } = await import("../../server/security");
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, bookings, booking_status_history, audit_logs CASCADE`);
  for (const [id, name, type, parent] of [
    [ids.dmcA, "Search DMC A", "master", null],
    [ids.dmcB, "Search DMC B", "master", null],
    [ids.subA, "Search Sub A", "sub", ids.dmcA],
    [ids.subB, "Search Sub B", "sub", ids.dmcB]
  ] as const) await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,$2,$3,$4)", [id, name, type, parent]);
  const users: any[] = [];
  for (const [email, role, agency] of [
    ["dmc-a@search.local", "master_agency", ids.dmcA],
    ["sub-a@search.local", "sub_agency", ids.subA],
    ["dmc-b@search.local", "master_agency", ids.dmcB]
  ] as const) {
    const r = await pool.query("INSERT INTO users(email,password_hash,role,agency_id) VALUES($1,$2,$3,$4) RETURNING id",
      [email, hashPassword("search-password-1"), role, agency]);
    users.push({ email, role, agency, id: r.rows[0].id });
  }
  for (const u of users) tokens[u.email] = issueSession({ sub: u.id, role: u.role, agencyId: u.agency, ver: 0 }, process.env.SESSION_SECRET!);
  for (const [hotel, owner, room, plan, name] of [
    [ids.hotelA, ids.dmcA, ids.roomA, ids.planA, "Search Hotel A"],
    [ids.hotelB, ids.dmcB, ids.roomB, ids.planB, "Search Hotel B"]
  ] as const) {
    await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,$3,'Antalya','active')", [hotel, owner, name]);
    await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES($1,$2,'Standard',2,0)", [room, hotel]);
    await pool.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms)
      VALUES($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)`,
      [plan, room, JSON.stringify({ freeUntilDays: 7, penaltyType: "nights", penaltyValue: 1, noShowPenaltyType: "percent", noShowPenaltyValue: 100 }),
        JSON.stringify({ dueDaysBeforeCheckIn: 14 })]);
  }
  // Identical surname in both tenants: only the tenant filter separates them.
  await insertBooking(ids.bookingA, "B4B-SEARCH-A1", ids.subA, ids.hotelA, ids.planA, "Yildiz");
  await insertBooking(ids.bookingB, "B4B-SEARCH-B1", ids.subB, ids.hotelB, ids.planB, "Yildiz");
  // Hidden supplier identity is present in the row and must not reach a DMC response.
  await pool.query("UPDATE bookings SET supplier_agency_id=$1, taken_over_by=$2, penalty_waived_by=$2 WHERE id=$3",
    [ids.dmcB, users.find(u => u.email === "dmc-b@search.local")!.id, ids.bookingA]);
});

// S1-110a: tenants are separated in search results, by reference and by guest surname.
test("S1-110a a DMC's search returns only its own bookings", { skip }, async () => {
  const bySurname = await call("/api/search?q=Yildiz", tokens["dmc-a@search.local"]);
  assert.equal(bySurname.status, 200, JSON.stringify(bySurname.body));
  assert.deepEqual(bySurname.body.items.map((x: any) => x.id), [ids.bookingA]);

  const foreignRef = await call("/api/search?q=B4B-SEARCH-B1", tokens["dmc-a@search.local"]);
  assert.equal(foreignRef.status, 200);
  assert.deepEqual(foreignRef.body.items, []);
  assert.ok(!JSON.stringify(foreignRef.body).includes("Search Hotel B"));

  const ownRef = await call("/api/search?q=B4B-SEARCH-A1", tokens["dmc-a@search.local"]);
  assert.equal(ownRef.status, 200);
  assert.deepEqual(ownRef.body.items.map((x: any) => x.id), [ids.bookingA]);

  // The second DMC sees the mirror image, which proves the filter is per tenant and not global.
  const bSurname = await call("/api/search?q=Yildiz", tokens["dmc-b@search.local"]);
  assert.deepEqual(bSurname.body.items.map((x: any) => x.id), [ids.bookingB]);
});

// S1-110b: a sub-agency sees only its own agency; the hidden supplier identity never reaches a DMC.
test("S1-110b sub-agency sees only its own bookings and no supplier identity is returned", { skip }, async () => {
  const sub = await call("/api/search?q=Yildiz", tokens["sub-a@search.local"]);
  assert.equal(sub.status, 200, JSON.stringify(sub.body));
  assert.deepEqual(sub.body.items.map((x: any) => x.id), [ids.bookingA]);

  const otherSub = await call("/api/search?q=Yildiz", tokens["dmc-b@search.local"]);
  const foreign = otherSub.body.items.find((x: any) => x.id === ids.bookingA);
  assert.equal(foreign, undefined, "DMC B must not receive DMC A's booking");

  const dmc = await call("/api/search?q=Yildiz", tokens["dmc-a@search.local"]);
  assert.equal(dmc.status, 200);
  const raw = JSON.stringify(dmc.body.items);
  for (const hidden of ["supplier_agency_id", "taken_over_by", "penalty_waived_by"])
    assert.ok(!raw.includes(hidden), `${hidden} must not be returned to a DMC`);
  assert.ok(!raw.includes(ids.dmcB), "the supplier DMC id must not appear in a DMC result");
});

// S1-110c: input guards — short query, capped limit, unauthenticated access.
test("S1-110c q shorter than 2 characters is 400, limit is capped at 50, no auth is 401", { skip }, async () => {
  const short = await call("/api/search?q=A", tokens["dmc-a@search.local"]);
  assert.equal(short.status, 400);
  assert.equal(short.body.error, "SEARCH_QUERY_TOO_SHORT");

  const missing = await call("/api/search", tokens["dmc-a@search.local"]);
  assert.equal(missing.status, 400);
  assert.equal(missing.body.error, "SEARCH_QUERY_TOO_SHORT");

  for (let i = 0; i < 51; i++)
    await insertBooking(randomUUID(), `B4B-CAP-${i}`, ids.subA, ids.hotelA, ids.planA, "Capped");
  const capped = await call("/api/search?q=Capped&limit=500", tokens["dmc-a@search.local"]);
  assert.equal(capped.status, 200, JSON.stringify(capped.body));
  assert.equal(capped.body.items.length, 50);
  assert.equal(capped.body.limit, 50);

  const anonymous = await call("/api/search?q=Yildiz");
  assert.equal(anonymous.status, 401);
});
