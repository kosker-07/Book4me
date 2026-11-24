// S1-137 (RR6): reservations at hotels of the same group appear as one group in the buyer's
// reservation list. Read-time only: the list route gains hotelGroupKey and groupSize per item.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "rr6-grouping-secret-at-least-32-characters";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;

async function request(method: string, p: string, token: string, body?: unknown) {
  const r = await fetch(base + p, { method, headers: { authorization: "Bearer " + token, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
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
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings, booking_status_history,
    booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups, fx_rate_history, proforma_counters CASCADE`);
});

async function world() {
  const id = () => randomUUID();
  const seller = id(), otherSeller = id(), buyer = id(), otherBuyer = id();
  for (const [agencyId, name, type] of [[seller, "Seller DMC", "master"], [otherSeller, "Other DMC", "master"],
    [buyer, "Buyer A", "sub"], [otherBuyer, "Buyer B", "sub"]] as const)
    await pool.query("INSERT INTO agencies(id,name,type) VALUES ($1,$2,$3)", [agencyId, name, type]);
  const tok: Record<string, string> = {};
  for (const [key, agencyId] of [["buyer", buyer], ["otherBuyer", otherBuyer]] as const) {
    const uid = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,'sub_agency',$4)",
      [uid, `rr6-${key}@test.local`, hashPassword("integration-password-1"), agencyId]);
    tok[key] = issueSession({ sub: uid, role: "sub_agency", agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  }
  return { seller, otherSeller, buyer, otherBuyer, tok };
}

async function hotel(owner: string, name: string, location: string) {
  const h = randomUUID(), r = randomUUID(), p = randomUUID();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,$3,$4,'active')", [h, owner, name, location]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES($1,$2,'Standard',2,0)", [r, h]);
  await pool.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms)
    VALUES($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)`, [p, r,
    JSON.stringify({ freeUntilDays: 7, penaltyType: "nights", penaltyValue: 1, noShowPenaltyType: "percent", noShowPenaltyValue: 100 }),
    JSON.stringify({ dueDaysBeforeCheckIn: 14 })]);
  return { hotel: h, plan: p };
}

async function booking(agency: string, hotelId: string, plan: string, no: string) {
  const id = randomUUID();
  await pool.query(`INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,
      guest_first_name,guest_last_name)
    VALUES($1,$2,$3,$4,$5,'2030-07-01','2030-07-03',1,200,'EUR','approved','RR6','Guest')`,
    [id, no, agency, hotelId, plan]);
  return id;
}

const listOf = async (token: string) => {
  const r = await request("GET", "/api/agency/bookings", token);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.items as any[];
};

// S1-137a: two bookings of one buyer at hotels that share a group key form one group.
test("S1-137a two same-group bookings come back as one group in the buyer reservation list", { skip }, async () => {
  const w = await world();
  const a = await hotel(w.seller, "Rixos Premium Belek", "Belek");
  const b = await hotel(w.otherSeller, "RIXOS PREMIUM BELEK HOTEL", "Belek, Antalya");
  await booking(w.buyer, a.hotel, a.plan, "B4B-RR6-A");
  await booking(w.buyer, b.hotel, b.plan, "B4B-RR6-B");

  const items = await listOf(w.tok.buyer!);
  assert.equal(items.length, 2, JSON.stringify(items));
  assert.ok(items.every((i) => typeof i.hotelGroupKey === "string" && i.hotelGroupKey.length > 0), "each item carries its group key");
  assert.equal(items[0].hotelGroupKey, items[1].hotelGroupKey, "the same hotel in two sellers is one group");
  assert.deepEqual(items.map((i) => i.groupSize), [2, 2], "both rows report the size of their group");
});

// S1-137b: another hotel name or another city stays its own group; the group never spans buyers.
test("S1-137b a different hotel stays separate and grouping never spans other buyers", { skip }, async () => {
  const w = await world();
  const a = await hotel(w.seller, "Rixos Premium Belek", "Belek");
  const far = await hotel(w.otherSeller, "Rixos Premium Belek", "Bodrum");
  await booking(w.buyer, a.hotel, a.plan, "B4B-RR6-C");
  await booking(w.buyer, far.hotel, far.plan, "B4B-RR6-D");
  await booking(w.otherBuyer, a.hotel, a.plan, "B4B-RR6-E");

  const items = await listOf(w.tok.buyer!);
  assert.equal(items.length, 2, "the other buyer's booking is not listed");
  assert.notEqual(items[0].hotelGroupKey, items[1].hotelGroupKey, "another city is another group");
  assert.deepEqual(items.map((i) => i.groupSize), [1, 1]);

  const other = await listOf(w.tok.otherBuyer!);
  assert.equal(other.length, 1);
  assert.equal(other[0].groupSize, 1, "the group counts only the viewer's own bookings");
});

// S1-137c: the group view keeps the existing anonymity: no supplier, owner or contract identity.
test("S1-137c the grouped list exposes no supplier or owner identity", { skip }, async () => {
  const w = await world();
  const a = await hotel(w.seller, "Rixos Premium Belek", "Belek");
  const b = await hotel(w.otherSeller, "RIXOS PREMIUM BELEK HOTEL", "Belek, Antalya");
  await booking(w.buyer, a.hotel, a.plan, "B4B-RR6-F");
  await booking(w.buyer, b.hotel, b.plan, "B4B-RR6-G");

  const raw = await request("GET", "/api/agency/bookings", w.tok.buyer!);
  const text = JSON.stringify(raw.body);
  for (const id of [w.seller, w.otherSeller]) assert.ok(!text.includes(id), "seller agency id must not leak");
  for (const key of ["hotelOwnerAgencyId", "hotel_owner_agency_id", "supplierAgencyId", "supplier_agency_id", "contractCode", "contract_code"])
    assert.ok(!text.includes(key), `${key} must not appear in the buyer list`);
  const items = await listOf(w.tok.buyer!);
  assert.equal(items.length, 2);
  assert.ok(items.every((i) => typeof i.hotel_name === "string"), "the hotel name stays readable");
});
