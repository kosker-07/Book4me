// S1.11 / S1-113: booking intervention rights (RBAC).
// Takeover, manual price correction, penalty waiver and supplier change each need an explicit per-user
// intervention grant; the operator role alone is not enough. Every use is audited with actor + before/after,
// and a DMC never sees the hidden supplier identity (nor the operator who intervened).
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { grantAllDepartments } from "./fixtures/operator-departments";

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
/** Money is asserted in the currency's minor unit, never through a float. */
const bookingMinor = async () =>
  Number((await pool.query("SELECT (total * 100)::bigint AS minor FROM bookings WHERE id = $1", [ids.booking])).rows[0].minor);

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
    ["admin@test.local", "system_admin", null],
    ["bo-no-grant@test.local", "back_office", null],
    ["bo-price@test.local", "back_office", null],
    ["dmc-admin@test.local", "master_agency", ids.dmc],
    ["sub-admin@test.local", "sub_agency", ids.sub]
  ] as const)
    await pool.query("INSERT INTO users(email,password_hash,role,agency_id) VALUES($1,$2,$3,$4)",
      [email, hashPassword(PW), role, agency]);
  await grantAllDepartments(pool);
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

// S1-113b: the grant is per action, not per user, and every accepted action is audited with before/after.
test("S1-113b every granted action is audited with actor and before/after", { skip }, async () => {
  const actor = (await pool.query("SELECT id FROM users WHERE email = 'bo-price@test.local'")).rows[0].id;

  // Only price_correction is granted in the fixture; the other three are added one at a time.
  const grant = (action: string) => pool.query(
    "INSERT INTO user_intervention_permissions(user_id, action, granted) VALUES($1,$2,true) ON CONFLICT (user_id, action) DO UPDATE SET granted = true",
    [actor, action]);
  await grant("takeover");
  await grant("penalty_waiver");
  await grant("supplier_change");
  const token = await login("bo-price@test.local");

  const act = async (action: string, extra: Record<string, unknown>) =>
    call("POST", `/api/backoffice/bookings/${ids.booking}/interventions`, { action, ...extra }, token);
  const oneAudit = async (mark: number, expectedAction: string) => {
    const rows = await auditSince(mark);
    assert.equal(rows.length, 1, `one audit row per intervention, got ${JSON.stringify(rows.map(r => r.action))}`);
    const entry = rows[0]!;
    assert.equal(entry.action, expectedAction);
    assert.equal(entry.entity_type, "booking");
    assert.equal(entry.entity_id, ids.booking);
    assert.equal(entry.actor_id, actor, "the audit row names the acting user");
    return entry;
  };

  // takeover: before carries the previous (empty) value, never `{}`.
  let mark = await auditMark();
  assert.equal((await act("takeover", {})).status, 200);
  let entry = await oneAudit(mark, "booking.taken_over");
  assert.deepEqual(entry.before, { taken_over_by: null }, "before names the column and its previous value");
  assert.deepEqual(entry.after, { taken_over_by: actor });
  assert.equal((await bookingRow()).taken_over_by, actor);

  // price_correction: money before/after, still exactly one row.
  mark = await auditMark();
  assert.equal((await act("price_correction", { total: "175.50" })).status, 200);
  entry = await oneAudit(mark, "booking.price_corrected");
  assert.equal(Number(entry.before.total), 200, "audit keeps the price before the correction");
  assert.equal(Number(entry.after.total), 175.5, "audit keeps the price after the correction");
  assert.equal(await bookingMinor(), 17550, "the stored total is exact in minor units");

  // penalty_waiver: before carries the previous (empty) value.
  mark = await auditMark();
  assert.equal((await act("penalty_waiver", {})).status, 200);
  entry = await oneAudit(mark, "booking.penalty_waived");
  assert.deepEqual(entry.before, { penalty_waived_by: null });
  assert.deepEqual(entry.after, { penalty_waived_by: actor });
  assert.equal((await bookingRow()).penalty_waived_by, actor);

  // supplier_change: before carries the previous supplier (none yet), after the new one.
  mark = await auditMark();
  assert.equal((await act("supplier_change", { supplierAgencyId: ids.otherDmc })).status, 200);
  entry = await oneAudit(mark, "booking.supplier_changed");
  assert.deepEqual(entry.before, { supplier_agency_id: null });
  assert.deepEqual(entry.after, { supplier_agency_id: ids.otherDmc });
  assert.equal((await bookingRow()).supplier_agency_id, ids.otherDmc);

  // A second run reports the value that was really there before, not a placeholder.
  mark = await auditMark();
  assert.equal((await act("takeover", {})).status, 200);
  entry = await oneAudit(mark, "booking.taken_over");
  assert.deepEqual(entry.before, { taken_over_by: actor }, "a repeat takeover reports the previous holder");

  // The grant stays per action: a user with price_correction only may not waive a penalty.
  await pool.query("DELETE FROM user_intervention_permissions WHERE user_id = $1 AND action <> 'price_correction'", [actor]);
  const waiverMark = await auditMark();
  const refused = await act("penalty_waiver", {});
  assert.equal(refused.status, 403, JSON.stringify(refused.body));
  assert.equal((refused.body as any).error, "INTERVENTION_PERMISSION_REQUIRED");
  assert.deepEqual(await auditSince(waiverMark), [], "a refused waiver writes no audit row");
});

// S1-113b2: money is parsed as a decimal string — no float, no rounding, no silent truncation.
test("S1-113b2 price correction rejects more than two decimals and stores exact minor units", { skip }, async () => {
  const actor = (await pool.query("SELECT id FROM users WHERE email = 'bo-price@test.local'")).rows[0].id;
  const token = await login("bo-price@test.local");
  const before = await bookingRow();
  assert.equal(await bookingMinor(), 20000);

  const rejected: unknown[] = [
    "175.555",   // more than two decimals
    "175.5555",  // ditto, deeper
    "abc",       // not a number
    "",          // empty
    "-1",        // negative
    "-175.50",   // negative with decimals
    null,
    undefined,
    {},
    [],          // an array is not a money value
    1e309,       // not finite
    "1e3"        // exponent notation is not a decimal amount
  ];
  for (const total of rejected) {
    const mark = await auditMark();
    const r = await call("POST", `/api/backoffice/bookings/${ids.booking}/interventions`,
      { action: "price_correction", total }, token);
    assert.equal(r.status, 400, `${JSON.stringify(total)} must be a client error: ${JSON.stringify(r.body)}`);
    assert.equal((r.body as any).error, "INVALID_AMOUNT", `${JSON.stringify(total)} refusal reason`);
    assert.deepEqual(await bookingRow(), before, `${JSON.stringify(total)} must leave the row unchanged`);
    assert.deepEqual(await auditSince(mark), [], `${JSON.stringify(total)} must not write an audit row`);
  }

  // Exactly two decimals is accepted and stored as exact minor units.
  const mark = await auditMark();
  const ok = await call("POST", `/api/backoffice/bookings/${ids.booking}/interventions`,
    { action: "price_correction", total: "175.50" }, token);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(await bookingMinor(), 17550, "175.50 is stored as 17550 minor units, not a rounded float");
  const entry = (await auditSince(mark))[0]!;
  assert.equal(Number(entry.after.total), 175.5);
  assert.equal(Number(entry.before.total), 200);

  // A whole number is normalised to the two-decimal form and stays exact.
  assert.equal((await call("POST", `/api/backoffice/bookings/${ids.booking}/interventions`,
    { action: "price_correction", total: "1234" }, token)).status, 200);
  assert.equal(await bookingMinor(), 123400, "a whole number is exact in minor units");
  assert.equal(actor.length, 36);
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

test("S1-113b–d operator admin can grant and revoke an individual right with an audit trail", { skip }, async () => {
  const users = (await pool.query(
    "SELECT id, email FROM users WHERE email IN ('admin@test.local', 'bo-no-grant@test.local')",
  )).rows;
  const adminId = users.find((user: { email: string }) => user.email === "admin@test.local").id;
  const targetId = users.find((user: { email: string }) => user.email === "bo-no-grant@test.local").id;
  const admin = await login("admin@test.local");
  const target = await login("bo-no-grant@test.local");
  const dmc = await login("dmc-admin@test.local");
  const rightsPath = `/api/operator/users/${targetId}/intervention-rights`;
  const bookingPath = `/api/backoffice/bookings/${ids.booking}/interventions`;
  const denied = { takeover: false, price_correction: false, penalty_waiver: false, supplier_change: false };
  const granted = { ...denied, price_correction: true };

  for (const token of [target, dmc]) {
    assert.equal((await call("GET", rightsPath, undefined, token)).status, 404);
    assert.equal((await call("PUT", rightsPath, granted, token)).status, 404);
  }
  assert.equal((await call("GET", rightsPath, undefined, admin)).status, 200);
  let mark = await auditMark();
  const grant = await call("PUT", rightsPath, granted, admin);
  assert.equal(grant.status, 200, JSON.stringify(grant.body));
  const grantAudit = await auditSince(mark);
  assert.equal(grantAudit.length, 1);
  assert.equal(grantAudit[0].actor_id, adminId);
  assert.equal(grantAudit[0].entity_id, targetId);

  assert.equal((await call("POST", bookingPath, { action: "price_correction", total: "175.50" }, target)).status, 200);
  for (const action of ["takeover", "penalty_waiver", "supplier_change"]) {
    const response = await call("POST", bookingPath, { action }, target);
    assert.equal(response.status, 403);
    assert.equal((response.body as { error: string }).error, "INTERVENTION_PERMISSION_REQUIRED");
  }

  mark = await auditMark();
  const revoke = await call("PUT", rightsPath, denied, admin);
  assert.equal(revoke.status, 200, JSON.stringify(revoke.body));
  const revokeAudit = await auditSince(mark);
  assert.equal(revokeAudit.length, 1);
  assert.equal(revokeAudit[0].actor_id, adminId);
  assert.equal(revokeAudit[0].entity_id, targetId);
  const response = await call("POST", bookingPath, { action: "price_correction", total: "185.50" }, target);
  assert.equal(response.status, 403);
  assert.equal((response.body as { error: string }).error, "INTERVENTION_PERMISSION_REQUIRED");
  assert.equal(await bookingMinor(), 17550);
});
