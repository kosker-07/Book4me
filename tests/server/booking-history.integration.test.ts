// S1.11 / S1-112: the single booking screen includes notes and history.
// History is one time-ordered timeline: status changes from booking_status_history plus the four
// audited interventions. A DMC never sees the supplier behind a marketplace sale, nor the operator
// who intervened, and never sees another tenant's audit rows.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { grantAllDepartments } from "./fixtures/operator-departments";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "booking-history-secret-at-least-32";

let pool: any, server: Server, base = "";
const PW = "history-password-1";
const ids = { dmc: randomUUID(), sub: randomUUID(), otherDmc: randomUUID(), otherSub: randomUUID(),
  hotel: randomUUID(), room: randomUUID(), plan: randomUUID(), booking: randomUUID(), otherBooking: randomUUID() };

async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await res.text();
  let json: unknown;
  try { json = JSON.parse(raw); } catch { json = raw; }
  return { status: res.status, body: json };
}

const login = async (email: string) => {
  const r = await call("POST", "/api/auth/login", { email, password: PW });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return (r.body as { token: string }).token;
};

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
  const { hashPassword } = await import("../../server/security");
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, bookings, booking_status_history, audit_logs,
    user_intervention_permissions, idempotency_keys, login_attempts CASCADE`);
  for (const [id, name, type, parent] of [
    [ids.dmc, "History DMC", "master", null],
    [ids.otherDmc, "History Other DMC", "master", null],
    [ids.sub, "History Sub", "sub", ids.dmc],
    [ids.otherSub, "History Other Sub", "sub", ids.otherDmc]
  ] as const) await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,$2,$3,$4)", [id, name, type, parent]);
  for (const [email, role, agency] of [
    ["bo-history@test.local", "back_office", null],
    ["sub-history@test.local", "sub_agency", ids.sub],
    ["dmc-history@test.local", "master_agency", ids.dmc]
  ] as const)
    await pool.query("INSERT INTO users(email,password_hash,role,agency_id) VALUES($1,$2,$3,$4)",
      [email, hashPassword(PW), role, agency]);
  await grantAllDepartments(pool);
  // The back-office user holds every intervention grant: S1-112 is about what history shows, not about RBAC.
  await pool.query(`INSERT INTO user_intervention_permissions(user_id, action, granted)
    SELECT id, a, true FROM users CROSS JOIN (VALUES ('takeover'),('price_correction'),('penalty_waiver'),('supplier_change')) AS v(a)
     WHERE email = 'bo-history@test.local'`);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'History Hotel','Antalya','active')",
    [ids.hotel, ids.dmc]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES($1,$2,'Standard',2,0)", [ids.room, ids.hotel]);
  await pool.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms)
    VALUES($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)`,
    [ids.plan, ids.room, JSON.stringify({ freeUntilDays: 7, penaltyType: "nights", penaltyValue: 1, noShowPenaltyType: "percent", noShowPenaltyValue: 100 }),
      JSON.stringify({ dueDaysBeforeCheckIn: 14 })]);
  for (const [id, no, agency] of [[ids.booking, "B4B-HISTORY", ids.sub], [ids.otherBooking, "B4B-HISTORY-OTHER", ids.otherSub]] as const)
    await pool.query(`INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,
        guest_first_name,guest_last_name)
      VALUES($1,$2,$3,$4,$5,'2030-06-01','2030-06-03',1,200,'EUR','pending','History','Guest')`,
      [id, no, agency, ids.hotel, ids.plan]);
});

// S1-112a: one timeline holds both the status change and the audited intervention, oldest first.
test("S1-112a back-office booking detail history merges status changes and interventions in time order", { skip }, async () => {
  const token = await login("bo-history@test.local");

  // A status change (writes booking_status_history) ...
  const approved = await call("PATCH", `/api/backoffice/bookings/${ids.booking}/status`, { status: "approved", note: "onaylandı" }, token);
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  // ... and a manual price correction (writes audit_logs only, no status row).
  const corrected = await call("POST", `/api/backoffice/bookings/${ids.booking}/interventions`, { action: "price_correction", total: "175.50" }, token);
  assert.equal(corrected.status, 200, JSON.stringify(corrected.body));

  const detail = await call("GET", `/api/backoffice/bookings/${ids.booking}`, undefined, token);
  assert.equal(detail.status, 200, JSON.stringify(detail.body));
  const history = (detail.body as any).history as any[];
  assert.ok(Array.isArray(history), "the booking detail carries a history array");

  const statusRow = history.find(h => h.kind === "status" && h.to_status === "approved");
  const interventionRow = history.find(h => h.kind === "audit" && h.action === "booking.price_corrected");
  assert.ok(statusRow, `history must contain the status change: ${JSON.stringify(history)}`);
  assert.equal(statusRow.from_status, "pending", "the status row keeps the previous status");
  assert.equal(statusRow.actor_id !== null, true, "the status row names the acting user");
  assert.ok(interventionRow, `history must contain the price correction: ${JSON.stringify(history)}`);
  assert.equal(Number(interventionRow.after.total), 175.5, "the intervention row keeps the new price");
  assert.equal(Number(interventionRow.before.total), 200, "the intervention row keeps the old price");

  // Time order: the status change happened before the correction.
  assert.ok(history.indexOf(statusRow) < history.indexOf(interventionRow),
    "history is ordered by time (status change first)");
  const times = history.map(h => new Date(h.created_at).getTime());
  assert.deepEqual(times, [...times].sort((a, b) => a - b), "history is ascending by created_at");

  // Other tenants' audit rows never appear, even though the platform user may read them.
  const mark = await call("POST", `/api/backoffice/bookings/${ids.otherBooking}/interventions`, { action: "price_correction", total: "99.00" }, token);
  assert.equal(mark.status, 200, JSON.stringify(mark.body));
  const after2 = await call("GET", `/api/backoffice/bookings/${ids.booking}`, undefined, token);
  const rows = (after2.body as any).history as any[];
  assert.equal(rows.length, history.length, "a foreign booking's audit row must not leak into this history");
  assert.ok(rows.every(r => Number(r.after?.total) !== 99), "no row from the other booking");
});

// S1-112b: the DMC sees that a supplier change happened, but not who the supplier is or who intervened.
test("S1-112b agency booking detail history carries no supplier identity and no foreign audit rows", { skip }, async () => {
  const boToken = await login("bo-history@test.local");
  const changed = await call("POST", `/api/backoffice/bookings/${ids.booking}/interventions`,
    { action: "supplier_change", supplierAgencyId: ids.otherDmc }, boToken);
  assert.equal(changed.status, 200, JSON.stringify(changed.body));
  const waived = await call("POST", `/api/backoffice/bookings/${ids.booking}/interventions`, { action: "penalty_waiver" }, boToken);
  assert.equal(waived.status, 200, JSON.stringify(waived.body));
  const foreign = await call("POST", `/api/backoffice/bookings/${ids.otherBooking}/interventions`, { action: "takeover" }, boToken);
  assert.equal(foreign.status, 200, JSON.stringify(foreign.body));

  const token = await login("sub-history@test.local");
  const detail = await call("GET", `/api/agency/bookings/${ids.booking}`, undefined, token);
  assert.equal(detail.status, 200, JSON.stringify(detail.body));
  const body = detail.body as any;
  const history = body.history as any[];
  assert.ok(Array.isArray(history), "the agency booking detail carries a history array");

  const supplierRow = history.find(h => h.kind === "audit" && h.action === "booking.supplier_changed");
  assert.ok(supplierRow, `history must still record that a supplier change happened: ${JSON.stringify(history)}`);
  assert.ok(history.some(h => h.kind === "audit" && h.action === "booking.penalty_waived"), "the waiver is recorded too");

  // The identity of the supplier and of the intervening operator is internal to BED4BOOK.
  const serialised = JSON.stringify(body);
  assert.equal(serialised.includes(ids.otherDmc), false, "the supplier agency id never leaves the platform");
  for (const row of history) {
    assert.equal(row.supplier_agency_id, undefined, "no history row carries supplier_agency_id");
    assert.equal(row.taken_over_by, undefined, "no history row names the operator who took over");
    assert.equal(row.penalty_waived_by, undefined, "no history row names the operator who waived the penalty");
    assert.equal(row.actor_id ?? null, null, "a DMC never learns which user intervened");
    for (const side of ["before", "after"]) {
      const payload = row[side];
      if (!payload || typeof payload !== "object") continue;
      assert.equal(Object.keys(payload).includes("supplier_agency_id"), false, `${side} hides supplier_agency_id`);
      assert.equal(Object.keys(payload).includes("taken_over_by"), false, `${side} hides taken_over_by`);
      assert.equal(Object.keys(payload).includes("penalty_waived_by"), false, `${side} hides penalty_waived_by`);
    }
  }
  // The other tenant's takeover row never appears in this booking's history.
  assert.equal(history.some(h => h.action === "booking.taken_over"), false, "a foreign booking's audit row must not appear");
});
