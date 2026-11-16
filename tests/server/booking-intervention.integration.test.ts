// S1.11 / S1-113: booking intervention rights (RBAC).
// Takeover, manual price correction, penalty waiver and supplier change each need an explicit per-user
// intervention grant; the operator role alone is not enough. Every use is audited with actor + before/after,
// and a DMC never sees the hidden supplier identity (nor the operator who intervened).
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "booking-intervention-secret-at-least-32";

let pool: any, server: Server, base = "";
const PW = "intervention-password-1";
const ids = { dmc: randomUUID(), sub: randomUUID(), otherDmc: randomUUID(), hotel: randomUUID(),
  room: randomUUID(), plan: randomUUID(), booking: randomUUID() };
const ACTIONS = ["takeover", "price_correction", "penalty_waiver", "supplier_change"] as const;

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

const auditSince = async (since: number) =>
  (await pool.query("SELECT action, entity_type, entity_id, actor_id, before, after FROM audit_logs WHERE id > $1 ORDER BY id", [since])).rows;
const auditMark = async () => Number((await pool.query("SELECT coalesce(max(id),0) AS m FROM audit_logs")).rows[0].m);
const bookingRow = async () =>
  (await pool.query("SELECT status, total::text AS total, taken_over_by, penalty_waived_by, supplier_agency_id FROM bookings WHERE id = $1", [ids.booking])).rows[0];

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
    [ids.dmc, "Intervention DMC", "master", null],
    [ids.otherDmc, "Other Supplier DMC", "master", null],
    [ids.sub, "Intervention Sub", "sub", ids.dmc]
  ] as const) await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,$2,$3,$4)", [id, name, type, parent]);
  for (const [email, role, agency] of [
    ["bo-no-grant@test.local", "back_office", null],
    ["bo-price@test.local", "back_office", null],
    ["dmc-admin@test.local", "master_agency", ids.dmc],
    ["sub-admin@test.local", "sub_agency", ids.sub]
  ] as const)
    await pool.query("INSERT INTO users(email,password_hash,role,agency_id) VALUES($1,$2,$3,$4)",
      [email, hashPassword(PW), role, agency]);
  // S1-113b: an explicit grant of exactly one action, and nothing else.
  await pool.query(`INSERT INTO user_intervention_permissions(user_id, action, granted)
    SELECT id, 'price_correction', true FROM users WHERE email = 'bo-price@test.local'`);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'Intervention Hotel','Antalya','active')",
    [ids.hotel, ids.dmc]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES($1,$2,'Standard',2,0)", [ids.room, ids.hotel]);
  await pool.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms)
    VALUES($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)`,
    [ids.plan, ids.room, JSON.stringify({ freeUntilDays: 7, penaltyType: "nights", penaltyValue: 1, noShowPenaltyType: "percent", noShowPenaltyValue: 100 }),
      JSON.stringify({ dueDaysBeforeCheckIn: 14 })]);
  await pool.query(`INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,
      guest_first_name,guest_last_name)
    VALUES($1,'B4B-INTERVENTION',$2,$3,$4,'2030-06-01','2030-06-03',1,200,'EUR','pending','Intervention','Guest')`,
    [ids.booking, ids.sub, ids.hotel, ids.plan]);
});

// S1-113a: no explicit grant → every one of the four actions is refused and nothing changes.
test("S1-113a back-office user without intervention permission is refused on all four actions", { skip }, async () => {
  const token = await login("bo-no-grant@test.local");
  const before = await bookingRow();
  const supplier = randomUUID();
  const payloads: Record<string, unknown> = {
    takeover: {},
    price_correction: { total: 150 },
    penalty_waiver: {},
    supplier_change: { supplierAgencyId: ids.otherDmc }
  };
  for (const action of ACTIONS) {
    const mark = await auditMark();
    const r = await call("POST", `/api/backoffice/bookings/${ids.booking}/interventions`, { action, ...payloads[action] }, token);
    assert.equal(r.status, 403, `${action} must be refused: ${JSON.stringify(r.body)}`);
    assert.equal((r.body as any).error, "INTERVENTION_PERMISSION_REQUIRED", `${action} refusal reason`);
    assert.deepEqual(await bookingRow(), before, `${action} must leave the booking unchanged`);
    assert.deepEqual(await auditSince(mark), [], `${action} refusal must not write an audit row`);
  }
  // An unknown action is a client error, not a silent no-op.
  const bad = await call("POST", `/api/backoffice/bookings/${ids.booking}/interventions`, { action: "delete_booking" }, token);
  assert.equal(bad.status, 400);
  assert.equal((bad.body as any).error, "INVALID_INTERVENTION_ACTION");
  assert.deepEqual(await bookingRow(), before);
  assert.equal(supplier.length, 36);
});

// S1-113b: the grant is per action, not per user. Price correction works and is audited; penalty waiver is refused.
test("S1-113b price-correction-only grant corrects a price with audit, and penalty waiver is refused", { skip }, async () => {
  const token = await login("bo-price@test.local");
  const actor = (await pool.query("SELECT id FROM users WHERE email = 'bo-price@test.local'")).rows[0].id;

  const mark = await auditMark();
  const ok = await call("POST", `/api/backoffice/bookings/${ids.booking}/interventions`,
    { action: "price_correction", total: 175.5, reason: "Manual correction" }, token);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));

  const row = await bookingRow();
  assert.equal(Number(row.total), 175.5, "the booking total carries the corrected price");

  const rows = await auditSince(mark);
  assert.equal(rows.length, 1, `one audit row per intervention, got ${JSON.stringify(rows.map(r => r.action))}`);
  const entry = rows[0]!;
  assert.equal(entry.action, "booking.price_corrected");
  assert.equal(entry.entity_type, "booking");
  assert.equal(entry.entity_id, ids.booking);
  assert.equal(entry.actor_id, actor, "the audit row names the acting user");
  assert.equal(Number(entry.before.total), 200, "audit keeps the price before the correction");
  assert.equal(Number(entry.after.total), 175.5, "audit keeps the price after the correction");

  // The same user may not waive a penalty: the grant covers one action only.
  const waiverMark = await auditMark();
  const refused = await call("POST", `/api/backoffice/bookings/${ids.booking}/interventions`, { action: "penalty_waiver" }, token);
  assert.equal(refused.status, 403, JSON.stringify(refused.body));
  assert.equal((refused.body as any).error, "INTERVENTION_PERMISSION_REQUIRED");
  assert.equal((await bookingRow()).penalty_waived_by, null, "a refused waiver changes nothing");
  assert.deepEqual(await auditSince(waiverMark), [], "a refused waiver writes no audit row");
});

// S1-113c: the supplier identity and the intervening operator stay internal for a DMC reader.
test("S1-113c DMC booking detail exposes no hidden supplier identity", { skip }, async () => {
  // Operator intervention first, so the internal fields actually hold values.
  await pool.query("INSERT INTO user_intervention_permissions(user_id, action, granted) SELECT id, 'supplier_change', true FROM users WHERE email = 'bo-price@test.local'");
  await pool.query("INSERT INTO user_intervention_permissions(user_id, action, granted) SELECT id, 'takeover', true FROM users WHERE email = 'bo-price@test.local'");
  const operator = await login("bo-price@test.local");
  assert.equal((await call("POST", `/api/backoffice/bookings/${ids.booking}/interventions`,
    { action: "supplier_change", supplierAgencyId: ids.otherDmc }, operator)).status, 200);
  const detail = await bookingRow();
  assert.equal(detail.supplier_agency_id, ids.otherDmc, "the supplier change is stored internally");

  const hidden = ["hotel_owner_agency_id", "agency_parent_id", "supplier_agency_id", "taken_over_by", "penalty_waived_by"];
  const dmcToken = await login("dmc-admin@test.local");
  const dmcView = await call("GET", `/api/backoffice/bookings/${ids.booking}`, undefined, dmcToken);
  assert.equal(dmcView.status, 200, JSON.stringify(dmcView.body));
  const subToken = await login("sub-admin@test.local");
  const subView = await call("GET", `/api/agency/bookings/${ids.booking}`, undefined, subToken);
  assert.equal(subView.status, 200, JSON.stringify(subView.body));

  for (const [who, view] of [["DMC master", dmcView], ["DMC sub", subView]] as const) {
    const body = view.body as Record<string, any>;
    for (const field of hidden) assert.ok(!(field in body), `${who} detail must not expose ${field}`);
    const serialized = JSON.stringify(body);
    assert.ok(!serialized.includes(ids.otherDmc), `${who} detail must not carry the supplier agency id`);
    assert.ok(!/seller_legal_name/.test(serialized), `${who} detail must not carry the seller legal name`);
  }
});
