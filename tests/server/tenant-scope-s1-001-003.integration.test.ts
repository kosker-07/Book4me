// S1.1 tenant scope (S1-001..S1-003). Each panel sees only its own scope:
// - a DMC sees its own legal entity, sub-agencies, hotels/bookings, report rows and audit rows;
// - another DMC's ids, names and booking numbers never appear in a list, a report/CSV export or an error body;
// - a foreign id answers exactly like a missing id (same status, same body);
// - an alt-acente (sub-agency) sees only its own bookings and can fetch its own voucher/proforma.
// Server-side rules, not UI only.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { VALID_TERMS } from "./fixtures/rate-plan-terms";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "tenant-scope-integration-secret-at-least-32";

let pool: any, server: Server, base = "";
const ids = {
  dmcA: randomUUID(), dmcB: randomUUID(), subA: randomUUID(), subB: randomUUID(),
  hotelA: randomUUID(), hotelB: randomUUID(), roomA: randomUUID(), roomB: randomUUID(),
  planA: randomUUID(), planB: randomUUID(), bookingA: randomUUID(), bookingB: randomUUID(),
  userA: randomUUID(), userB: randomUUID(), subUserA: randomUUID(), subUserB: randomUUID()
};
const tokens: Record<string, string> = {};
const BOOKING_A = "B4B-S1001-A", BOOKING_B = "B4B-S1001-B";

async function call(method: string, path: string, token: string, body?: unknown) {
  const res = await fetch(base + path, {
    method,
    headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* PDF or CSV */ }
  return { status: res.status, body: json, text, contentType: res.headers.get("content-type") ?? "" };
}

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
  await pool.query(`TRUNCATE audit_logs, proformas, vouchers, booking_guests, booking_nights, booking_status_history,
    booking_price_snapshots, bookings, rate_plans, rooms, hotels, users, agencies, idempotency_keys, proforma_counters CASCADE`);
  for (const [id, name, type, parent] of [
    [ids.dmcA, "Tenant A DMC", "master", null],
    [ids.dmcB, "Tenant B DMC", "master", null],
    [ids.subA, "Tenant A Sub", "sub", ids.dmcA],
    [ids.subB, "Tenant B Sub", "sub", ids.dmcB]
  ] as const)
    await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,$2,$3,$4)", [id, name, type, parent]);
  for (const [id, email, role, agency] of [
    [ids.userA, "scope-a@test.local", "master_agency", ids.dmcA],
    [ids.userB, "scope-b@test.local", "master_agency", ids.dmcB],
    [ids.subUserA, "scope-sub-a@test.local", "sub_agency", ids.subA],
    [ids.subUserB, "scope-sub-b@test.local", "sub_agency", ids.subB]
  ] as const) {
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,$4,$5)",
      [id, email, hashPassword("integration-password-1"), role, agency]);
    tokens[email] = issueSession({ sub: id, role, agencyId: agency, ver: 0 }, process.env.SESSION_SECRET!);
  }
  for (const [hotel, owner, room, plan, name] of [
    [ids.hotelA, ids.dmcA, ids.roomA, ids.planA, "Tenant A Hotel"],
    [ids.hotelB, ids.dmcB, ids.roomB, ids.planB, "Tenant B Hotel"]
  ] as const) {
    await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,$3,'Antalya','active')", [hotel, owner, name]);
    await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES($1,$2,'Standard')", [room, hotel]);
    await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
      [plan, room, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  }
  for (const [id, no, agency, hotel, plan, surname] of [
    [ids.bookingA, BOOKING_A, ids.subA, ids.hotelA, ids.planA, "Yildiz"],
    [ids.bookingB, BOOKING_B, ids.subB, ids.hotelB, ids.planB, "Yildiz"]
  ] as const)
    await pool.query(`INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,
        guest_first_name,guest_last_name,guest_email,guest_nationality,adults,children,child_ages,operation_note)
      VALUES($1,$2,$3,$4,$5,'2031-05-01','2031-05-03',1,300,'EUR','approved','Scope',$6,'scope@test.local','TR',2,0,'{}'::integer[],'')`,
      [id, no, agency, hotel, plan, surname]);
  // One audited action per tenant, by that tenant's own sub-agency user.
  for (const [actor, agency, entity] of [
    [ids.subUserA, ids.subA, ids.bookingA],
    [ids.subUserB, ids.subB, ids.bookingB]
  ] as const)
    await pool.query("INSERT INTO audit_logs(actor_id,agency_id,action,entity_type,entity_id,target_agency_id,before,after) VALUES($1,$2,'booking.note_updated','booking',$3,$2,NULL,$4::jsonb)",
      [actor, agency, entity, JSON.stringify({ no: entity === ids.bookingA ? BOOKING_A : BOOKING_B })]);
});

// S1-001: the DMC panel scope. Other tenants, their names and their booking numbers are absent from
// lists, reports/CSV and audit, and a DMC filter cannot widen the scope.
test("S1-001 DMC panel sees only its own sub-agencies, bookings and audit rows", { skip }, async () => {
  const a = tokens["scope-a@test.local"]!;

  const subs = await call("GET", "/api/dmc/subagencies", a);
  assert.equal(subs.status, 200, JSON.stringify(subs.body));
  assert.deepEqual(subs.body.items.map((x: any) => x.id), [ids.subA]);
  assert.ok(!JSON.stringify(subs.body).includes("Tenant B Sub"));

  // Search runs inside the same scope: the caller's own name matches, a foreign name never does.
  const ownSearch = await call("GET", "/api/dmc/subagencies?search=Tenant%20A%20Sub", a);
  assert.deepEqual(ownSearch.body.items.map((x: any) => x.id), [ids.subA]);
  const foreignSearch = await call("GET", "/api/dmc/subagencies?search=Tenant%20B%20Sub", a);
  assert.deepEqual(foreignSearch.body.items, [], "search must not cross the tenant scope");

  const list = await call("GET", "/api/backoffice/bookings", a);
  assert.equal(list.status, 200, JSON.stringify(list.body));
  assert.deepEqual(list.body.items.map((x: any) => x.id), [ids.bookingA]);
  assert.ok(!JSON.stringify(list.body).includes(BOOKING_B), "another DMC's booking number must not leak");
  assert.ok(!JSON.stringify(list.body).includes("Tenant B"), "another DMC's name must not leak");

  const audit = await call("GET", "/api/dmc/audit", a);
  assert.equal(audit.status, 200, JSON.stringify(audit.body));
  assert.equal(audit.body.total, 1);
  assert.equal(audit.body.items[0].agency_id, ids.subA);
  assert.ok(!JSON.stringify(audit.body).includes(ids.bookingB), "another tenant's audit row must not leak");
});

// S1-003: list, search and report isolation. The sales report and its CSV export follow the same scope,
// and a hotelId filter for a foreign hotel returns an empty set instead of that hotel's rows.
test("S1-003 DMC sales report and CSV export contain only the caller's own rows", { skip }, async () => {
  const a = tokens["scope-a@test.local"]!;
  const sales = await call("GET", "/api/reports/sales", a);
  assert.equal(sales.status, 200, JSON.stringify(sales.body));
  assert.deepEqual(sales.body.items.map((x: any) => x.booking_no), [BOOKING_A]);
  assert.equal(sales.body.totals.bookings, 1);
  // Buyer is the own sub-agency by name; the seller side is the caller's own hotel, never the other DMC.
  assert.equal(sales.body.items[0].buyer, "Tenant A Sub");
  assert.equal(sales.body.items[0].seller, "Own hotel");
  const salesJson = JSON.stringify(sales.body);
  assert.ok(!salesJson.includes(BOOKING_B) && !salesJson.includes("Tenant B"));

  const csv = await call("GET", "/api/reports/sales.csv", a);
  assert.equal(csv.status, 200, csv.text.slice(0, 200));
  assert.match(csv.contentType, /text\/csv/);
  assert.ok(csv.text.includes(BOOKING_A), "own booking must be exported");
  assert.ok(!csv.text.includes(BOOKING_B), "foreign booking must not be exported");
  assert.ok(!csv.text.includes("Tenant B"), "foreign DMC name must not be exported");

  const widen = await call("GET", "/api/reports/sales?hotelId=" + ids.hotelB, a);
  assert.equal(widen.status, 200, JSON.stringify(widen.body));
  assert.deepEqual(widen.body.items, [], "a foreign hotelId filter must not widen the tenant scope");
});

// S1-001/S1-002: a foreign id answers exactly like a missing id — same status and same body — on the
// booking detail and on both documents. The error body carries no tenant data.
test("S1-002 foreign booking id answers like a missing id on detail, voucher and proforma", { skip }, async () => {
  const a = tokens["scope-a@test.local"]!;
  const missing = randomUUID();
  for (const suffix of ["", "/voucher", "/proforma"]) {
    const foreign = await call("GET", "/api/backoffice/bookings/" + ids.bookingB + suffix, a);
    const absent = await call("GET", "/api/backoffice/bookings/" + missing + suffix, a);
    assert.equal(foreign.status, 404, suffix + ": " + JSON.stringify(foreign.body));
    assert.equal(absent.status, 404, suffix);
    assert.deepEqual(foreign.body, absent.body, suffix + ": foreign and missing must be indistinguishable");
    const text = JSON.stringify(foreign.body);
    assert.ok(!text.includes(BOOKING_B) && !text.includes("Tenant B"), suffix + ": error body must not leak tenant data");
  }
});

// S1-001/S1-003: the alt-acente (sub-agency) scope. It lists only its own bookings, gets its own
// voucher/proforma, and a foreign booking id is a plain 404 again.
test("S1-001/S1-003 alt-acente lists and documents only its own bookings", { skip }, async () => {
  const sub = tokens["scope-sub-a@test.local"]!;
  const other = tokens["scope-sub-b@test.local"]!;

  const own = await call("GET", "/api/agency/bookings", sub);
  assert.equal(own.status, 200, JSON.stringify(own.body));
  assert.deepEqual(own.body.items.map((x: any) => x.id), [ids.bookingA]);
  assert.ok(!JSON.stringify(own.body).includes(BOOKING_B));

  const mirror = await call("GET", "/api/agency/bookings", other);
  assert.deepEqual(mirror.body.items.map((x: any) => x.id), [ids.bookingB]);

  const voucher = await call("GET", "/api/agency/bookings/" + ids.bookingA + "/voucher", sub);
  assert.equal(voucher.status, 200, voucher.text.slice(0, 200));
  assert.match(voucher.contentType, /application\/pdf/);

  // Own proforma passes the tenant scope and then reports the missing price snapshot (product state), which
  // proves the 404 below is a scope result, not a blanket failure.
  const proforma = await call("GET", "/api/agency/bookings/" + ids.bookingA + "/proforma", sub);
  assert.equal(proforma.status, 409, JSON.stringify(proforma.body));
  assert.equal(proforma.body.error, "PROFORMA_REQUIRES_PRICE_SNAPSHOT");

  const missing = randomUUID();
  for (const suffix of ["/voucher", "/proforma"]) {
    const foreign = await call("GET", "/api/agency/bookings/" + ids.bookingB + suffix, sub);
    const absent = await call("GET", "/api/agency/bookings/" + missing + suffix, sub);
    assert.equal(foreign.status, 404, suffix);
    assert.deepEqual(foreign.body, absent.body, suffix + ": foreign and missing must be indistinguishable");
  }
});
