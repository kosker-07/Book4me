// S1-199 department monitors (Reservations + Finance): counts are scoped to the caller and every count
// opens a filtered list whose length equals the count. S1-198 tiles are the UI side (Claude-PC).
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "s1-199-department-monitor-secret-at-least-32";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;
async function request(method: string, p: string, token: string, body?: unknown) {
  const r = await fetch(base + p, { method, headers: { authorization: "Bearer " + token, "content-type": "application/json", "Idempotency-Key": randomUUID() }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: (r.headers.get("content-type") ?? "").includes("json") ? await r.json() as any : null };
}
before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword, issueSession } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0); base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });
beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE ledger_lines, ledger_entries, agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings, booking_status_history,
    booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups, fx_rate_history, proforma_counters CASCADE`);
});
const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const today = () => new Date().toISOString().slice(0, 10);
const checkIn = day(40), mid = day(41), checkOut = day(42);

/** Two DMCs, each owning one hotel. Each DMC's own sub-agency buys that hotel directly. */
async function world() {
  const id = () => randomUUID();
  const a = id(), b = id(), subA = id(), subB = id(), hA = id(), hB = id();
  for (const [agencyId, name, type, parent] of [[a, "Alpha DMC", "master", null], [b, "Bravo DMC", "master", null],
    [subA, "Alpha Sub", "sub", a], [subB, "Bravo Sub", "sub", b]])
    await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,$2,$3,$4)", [agencyId, name, type, parent]);
  const t: Record<string, string> = {};
  for (const [key, role, agencyId] of [["admin", "system_admin", null], ["masterA", "master_agency", a], ["masterB", "master_agency", b],
    ["subA", "sub_agency", subA], ["subB", "sub_agency", subB]] as const) {
    const uid = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [uid, `mon-${key}@test.local`, hashPassword("integration-password-1"), role, agencyId]);
    t[key] = issueSession({ sub: uid, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  }
  for (const [hotelId, owner, label] of [[hA, a, "Alpha Hotel"], [hB, b, "Bravo Hotel"]] as const) {
    const room = id(), plan = id();
    await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,$3,'Antalya','active')", [hotelId, owner, label]);
    await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Double')", [room, hotelId]);
    await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
      [plan, room, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
    await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,9),($1,$3,100,9)", [plan, checkIn, mid]);
    const buyer = owner === a ? subA : subB;
    assert.equal((await request("POST", "/api/admin/publications", t.admin!, { ratePlanId: plan, agencyId: buyer, markupType: "percent", markupValue: 10 })).status, 201);
  }
  return { a, b, subA, subB, hA, hB, t };
}
async function book(token: string) {
  const s = await request("POST", "/api/agency/searches", token, { checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
    roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"] });
  assert.equal(s.status, 200, JSON.stringify(s.body));
  const bk = await request("POST", "/api/agency/bookings", token, { quoteId: s.body.results[0].quoteId,
    guest: { firstName: "Test", lastName: "Guest", adults: 2, children: 0, childAges: [], email: "g@test.local", phone: "+905551112233", nationality: "TR" },
    otherGuests: [{ firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" }], operationNote: "Late arrival" });
  assert.equal(bk.status, 201, JSON.stringify(bk.body));
  return bk.body as { id: string; total: string; status: string };
}
const approve = (w: any, id: string) => request("PATCH", `/api/backoffice/bookings/${id}/status`, w.t.admin, { status: "approved" });
const monitor = (token: string, department: string, q = "") =>
  request("GET", `/api/backoffice/departments/${department}/monitor${q}`, token);

async function seeded() {
  const w = await world();
  const a1 = await book(w.t.subA!), a2 = await book(w.t.subA!);
  const b1 = await book(w.t.subB!), b2 = await book(w.t.subB!), b3 = await book(w.t.subB!);
  for (const bk of [a1, b1, b2]) assert.equal((await approve(w, bk.id)).status, 200);
  // Make the approved bookings past their payment date (first Friday two weeks after check-out).
  await pool.query("UPDATE bookings SET check_in = $1::date, check_out = $2::date WHERE id = ANY($3::uuid[])", [day(-30), day(-28), [a1.id, b1.id, b2.id]]);
  return { w, a1, a2, b1, b2, b3 };
}

test("S1-199 every department monitor count equals the length of the list it opens", { skip }, async () => {
  const { w } = await seeded();
  for (const [token, label] of [[w.t.admin, "admin"], [w.t.masterA, "masterA"], [w.t.masterB, "masterB"]] as const) {
    for (const department of ["reservations", "finance"]) {
      const m = await monitor(token, department);
      assert.equal(m.status, 200, `${label} ${department}: ${JSON.stringify(m.body)}`);
      assert.equal(m.body.department, department);
      for (const item of m.body.items) {
        const list = await request("GET", item.list, token);
        assert.equal(list.status, 200, `${label} ${department} ${item.key}: ${JSON.stringify(list.body)}`);
        assert.equal(list.body.items.length, item.count, `${label} ${department} ${item.key} count ${item.count} != list ${item.list}`);
      }
    }
  }
  assert.equal((await request("GET", "/api/finance/balances?overdue=yes", w.t.admin!)).status, 400);
});

test("S1-199b a DMC sees only its own department monitor counts, never another DMC's", { skip }, async () => {
  const { w } = await seeded();
  const resA = await monitor(w.t.masterA, "reservations"), resB = await monitor(w.t.masterB, "reservations");
  assert.equal(resA.status, 200); assert.equal(resB.status, 200);
  const pendingA = resA.body.items.find((i: any) => i.key === "pending");
  const pendingB = resB.body.items.find((i: any) => i.key === "pending");
  const todayA = resA.body.items.find((i: any) => i.key === "today");
  assert.equal(pendingA.count, 1, "Alpha sees only its own hotel's pending booking");
  assert.equal(todayA.count, 2, "Alpha today tile is scoped too");
  assert.equal(pendingB.count, 1, "Bravo's pending tile excludes Alpha's booking");
  assert.equal(resA.body.items.find((i: any) => i.key === "today").list, `/api/backoffice/bookings?created=${today()}`);

  const finA = await monitor(w.t.masterA, "finance"), finB = await monitor(w.t.masterB, "finance");
  assert.equal(finA.status, 200); assert.equal(finB.status, 200);
  const openA = await request("GET", "/api/finance/balances?open=1", w.t.masterA!);
  const openB = await request("GET", "/api/finance/balances?open=1", w.t.masterB!);
  assert.ok(openA.body.items.every((r: any) => [w.a, w.subA].includes(r.party_agency_id)), "Alpha book leaks another DMC");
  assert.ok(openB.body.items.every((r: any) => [w.b, w.subB].includes(r.party_agency_id)), "Bravo book leaks another DMC");
  assert.equal(finA.body.items.find((i: any) => i.key === "open_balance_parties").count, openA.body.items.length);
  assert.equal(finA.body.items.find((i: any) => i.key === "overdue").count, 1, "Alpha's past-due sub-agency is overdue");
  assert.equal(finB.body.items.find((i: any) => i.key === "overdue").count, 1, "Bravo's past-due sub-agency is overdue");
});

test("S1-199c sub-agencies are forbidden on every department monitor", { skip }, async () => {
  const w = await world();
  for (const department of ["reservations", "finance", "operations", "commercial"])
    assert.equal((await monitor(w.t.subA, department)).status, 403, department);
});

test("S1-199e operations monitor: arrivals and departures today equal the lists they open", { skip }, async () => {
  const w = await world();
  const arrive = await book(w.t.subA!), leave = await book(w.t.subB!);
  assert.equal((await approve(w, arrive.id)).status, 200);
  assert.equal((await approve(w, leave.id)).status, 200);
  await pool.query("UPDATE bookings SET check_in = $1::date, check_out = $2::date WHERE id = $3", [today(), day(3), arrive.id]);
  await pool.query("UPDATE bookings SET check_in = $1::date, check_out = $2::date WHERE id = $3", [day(-3), today(), leave.id]);

  const opA = await monitor(w.t.masterA, "operations"), opB = await monitor(w.t.masterB, "operations");
  assert.equal(opA.status, 200, JSON.stringify(opA.body)); assert.equal(opB.status, 200);
  assert.deepEqual(opA.body.items.map((i: any) => i.key), ["arrivals_today", "departures_today"]);
  assert.equal(opA.body.items.find((i: any) => i.key === "arrivals_today").count, 1, "Alpha's arrival today");
  assert.equal(opA.body.items.find((i: any) => i.key === "departures_today").count, 0, "Alpha has no departure today");
  assert.equal(opB.body.items.find((i: any) => i.key === "arrivals_today").count, 0);
  assert.equal(opB.body.items.find((i: any) => i.key === "departures_today").count, 1, "Bravo's departure today");

  for (const token of [w.t.admin, w.t.masterA, w.t.masterB])
    for (const item of (await monitor(token, "operations")).body.items) {
      const list = await request("GET", item.list, token);
      assert.equal(list.status, 200, `${item.key} list ${item.list}: ${JSON.stringify(list.body)}`);
      assert.equal(list.body.items.length, item.count, `${item.key} count != list length`);
      assert.ok(list.body.items.every((r: any) => r.status === "approved"), `${item.key} list must be approved only`);
    }
  assert.equal((await request("GET", "/api/backoffice/bookings?check_out=nope", w.t.admin!)).status, 400, "check_out is validated");
  assert.equal((await request("GET", "/api/backoffice/bookings?check_out=2026-13-01", w.t.admin!)).status, 400);
});

test("S1-199f commercial monitor: open DMC onboardings are operator-only, contracts stay in the caller's hotels", { skip }, async () => {
  const w = await world();
  const insertDmc = (agency: string, sub: string, open: boolean) => pool.query(
    `INSERT INTO dmc_onboarding(agency_id, admin_email, subdomain, contract_signed_bed4book, contract_signed_dmc,
       documents_approved, admin_approved, panel_open) VALUES ($1,$2,$3,$4,$4,4,$4,$4)`,
    [agency, `${sub}@test.local`, sub, open]);
  const c = randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'Charlie DMC','master',NULL)", [c]);
  await insertDmc(c, "charlie-closed", false);
  await insertDmc(w.a, "alpha-open", true);
  const contract = (hotelId: string, code: string, to: string) => pool.query(
    `INSERT INTO hotel_contracts(hotel_id, code, name, currency, valid_to, seller_legal_name, status)
     VALUES ($1,$2,$2,'EUR',$3,'Seller','active')`, [hotelId, code, to]);
  await contract(w.hA, "EXP-A10", day(10));
  await contract(w.hA, "FAR-A60", day(60));
  await contract(w.hB, "EXP-B7", day(7));

  const admin = await monitor(w.t.admin, "commercial"), a = await monitor(w.t.masterA, "commercial"), b = await monitor(w.t.masterB, "commercial");
  for (const [label, res] of [["admin", admin], ["A", a], ["B", b]] as const)
    assert.equal(res.status, 200, `${label}: ${JSON.stringify(res.body)}`);

  assert.equal(admin.body.items.find((i: any) => i.key === "dmc_onboarding_open").count, 1, "one closed onboarding");
  assert.equal(admin.body.items.find((i: any) => i.key === "contracts_expiring_30d").count, 2, "both hotels' expiring contracts");
  for (const [label, res] of [["A", a], ["B", b]] as const)
    assert.equal(res.body.items.find((i: any) => i.key === "dmc_onboarding_open"), undefined, `${label} never sees the operator onboarding tile`);
  assert.equal(a.body.items.find((i: any) => i.key === "contracts_expiring_30d").count, 1, "only Alpha's own expiring contract");
  assert.equal(b.body.items.find((i: any) => i.key === "contracts_expiring_30d").count, 1, "only Bravo's own expiring contract");

  for (const [label, token] of [["admin", w.t.admin], ["A", w.t.masterA], ["B", w.t.masterB]] as const)
    for (const item of (await monitor(token, "commercial")).body.items) {
      const list = await request("GET", item.list, token);
      assert.equal(list.status, 200, `${label} ${item.key} list ${item.list}: ${JSON.stringify(list.body)}`);
      assert.equal(list.body.items.length, item.count, `${label} ${item.key} count != list length`);
    }
  assert.equal((await request("GET", "/api/backoffice/departments/commercial/dmcs?open=0", w.t.masterA!)).status, 403, "onboarding list is operator-only");
  assert.equal((await request("GET", "/api/backoffice/departments/commercial/contracts?expiring=abc", w.t.admin!)).status, 400);
});

test("S1-199d an unknown department answers 404", { skip }, async () => {
  const w = await world();
  assert.equal((await monitor(w.t.admin, "housekeeping")).status, 404);
});
