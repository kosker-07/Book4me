// LOC1 (Arama §3.1): location lookup for the search autocomplete.
// GET /api/search/locations?q= — sub_agency and system_admin only. q is trimmed, min 2 chars, max 20 items,
// case/diacritic insensitive, item = { type: "city"|"region"|"hotel", id, label, parent }.
// A sub_agency sees only hotels it can actually search (same scope as /api/agency/searches); a system_admin sees all.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "loc1-secret-at-least-32-characters";

let pool: any, server: Server, base = "";
const ids = {
  dmcA: randomUUID(), dmcB: randomUUID(), subA: randomUUID(),
  hotelA: randomUUID(), hotelB: randomUUID(), roomA: randomUUID(), roomB: randomUUID(),
  planA: randomUUID(), planB: randomUUID()
};
const tokens: Record<string, string> = {};

async function call(path: string, token?: string) {
  const res = await fetch(base + path, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  const raw = await res.text();
  let json: any;
  try { json = JSON.parse(raw); } catch { json = raw; }
  return { status: res.status, body: json };
}

const q = (term: string, token?: string) => call(`/api/search/locations?q=${encodeURIComponent(term)}`, token);
/** Case- and diacritic-insensitive fold: "İstanbul" -> "istanbul". */
const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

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
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, agency_hotel_sales, hotel_contracts, contract_rate_plans, audit_logs CASCADE`);
  for (const [id, name, type, parent] of [
    [ids.dmcA, "Loc DMC A", "master", null],
    [ids.dmcB, "Loc DMC B", "master", null],
    [ids.subA, "Loc Sub A", "sub", ids.dmcA]
  ] as const) await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,$2,$3,$4)", [id, name, type, parent]);
  const users: any[] = [];
  for (const [email, role, agency] of [
    ["admin@loc.local", "system_admin", null],
    ["sub-a@loc.local", "sub_agency", ids.subA],
    ["dmc-a@loc.local", "master_agency", ids.dmcA]
  ] as const) {
    const r = await pool.query("INSERT INTO users(email,password_hash,role,agency_id) VALUES($1,$2,$3,$4) RETURNING id",
      [email, hashPassword("loc-password-1"), role, agency]);
    users.push({ email, role, agency, id: r.rows[0].id });
  }
  for (const u of users) tokens[u.email] = issueSession({ sub: u.id, role: u.role, agencyId: u.agency, ver: 0 }, process.env.SESSION_SECRET!);
  for (const [hotel, owner, room, plan, name, location] of [
    [ids.hotelA, ids.dmcA, ids.roomA, ids.planA, "Bosphorus Palace", "İstanbul"],
    [ids.hotelB, ids.dmcB, ids.roomB, ids.planB, "Kale Konak", "Antalya"]
  ] as const) {
    await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,$3,$4,'active')", [hotel, owner, name, location]);
    await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES($1,$2,'Standard',2,0)", [room, hotel]);
    await pool.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms)
      VALUES($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)`,
      [plan, room, JSON.stringify({ freeUntilDays: 7, penaltyType: "nights", penaltyValue: 1, noShowPenaltyType: "percent", noShowPenaltyValue: 100 }),
        JSON.stringify({ dueDaysBeforeCheckIn: 14 })]);
  }
  // Sub A may sell hotel A only: hotel B stays unpublished for it.
  await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value,active) VALUES($1,$2,$3,'percent',0,true)",
    [ids.subA, ids.hotelA, ids.planA]);
});

test("LOC1-01: q is trimmed and needs at least two characters", async () => {
  if (skip) return;
  for (const term of ["", "a", "  a  ", "   "]) {
    const r = await q(term, tokens["sub-a@loc.local"]);
    assert.equal(r.status, 400, `q=${JSON.stringify(term)}`);
    assert.equal(r.body.error, "VALIDATION_FAILED");
  }
  const missing = await call("/api/search/locations", tokens["sub-a@loc.local"]);
  assert.equal(missing.status, 400);
  assert.equal(missing.body.error, "VALIDATION_FAILED");
});

test("LOC1-02: match is case and diacritic insensitive", async () => {
  if (skip) return;
  for (const term of ["ist", "İST", "istanbul", "İstanbul"]) {
    const r = await q(term, tokens["sub-a@loc.local"]);
    assert.equal(r.status, 200, `q=${term}`);
    const labels: string[] = r.body.items.map((i: any) => i.label);
    assert.ok(labels.some(l => fold(l) === "istanbul"), `q=${term} -> ${JSON.stringify(labels)}`);
  }
});

test("LOC1-03: item shape is {type,id,label,parent} and at most 20 items come back", async () => {
  if (skip) return;
  for (let n = 0; n < 25; n++) {
    const hotel = randomUUID(), room = randomUUID(), plan = randomUUID();
    await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,$3,'İstanbul','active')", [hotel, ids.dmcA, `Deluxe ${n} Hotel`]);
    await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES($1,$2,'Standard',2,0)", [room, hotel]);
    await pool.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms)
      VALUES($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)`,
      [plan, room, JSON.stringify({ freeUntilDays: 7, penaltyType: "nights", penaltyValue: 1, noShowPenaltyType: "percent", noShowPenaltyValue: 100 }),
        JSON.stringify({ dueDaysBeforeCheckIn: 14 })]);
    await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value,active) VALUES($1,$2,$3,'percent',0,true)",
      [ids.subA, hotel, plan]);
  }
  const r = await q("deluxe", tokens["sub-a@loc.local"]);
  assert.equal(r.status, 200);
  assert.ok(r.body.items.length <= 20, `got ${r.body.items.length}`);
  assert.equal(r.body.items.length, 20);
  for (const item of r.body.items) {
    assert.ok(["city", "region", "hotel"].includes(item.type), JSON.stringify(item));
    assert.ok(typeof item.id === "string" && item.id.length > 0, JSON.stringify(item));
    assert.ok(typeof item.label === "string" && item.label.length > 0, JSON.stringify(item));
    assert.ok("parent" in item, JSON.stringify(item));
  }
  const hotel = r.body.items.find((i: any) => i.type === "hotel");
  assert.ok(hotel, "expected hotel items");
  assert.equal(typeof hotel.parent, "string");
});

test("LOC1-04: a sub_agency does not see a hotel outside its eligibility", async () => {
  if (skip) return;
  const r = await q("kale", tokens["sub-a@loc.local"]);
  assert.equal(r.status, 200);
  assert.equal(r.body.items.filter((i: any) => i.type === "hotel").length, 0, JSON.stringify(r.body.items));
  const own = await q("bosphorus", tokens["sub-a@loc.local"]);
  assert.ok(own.body.items.some((i: any) => i.type === "hotel" && i.label === "Bosphorus Palace"), JSON.stringify(own.body.items));
});

test("LOC1-05: a system_admin sees every hotel", async () => {
  if (skip) return;
  const r = await q("kale", tokens["admin@loc.local"]);
  assert.equal(r.status, 200);
  const hit = r.body.items.find((i: any) => i.type === "hotel" && i.label === "Kale Konak");
  assert.ok(hit, JSON.stringify(r.body.items));
  assert.equal(hit.parent, "Antalya");
});

test("LOC1-06: unauthenticated is 401 and a DMC is 403", async () => {
  if (skip) return;
  const anon = await q("ist");
  assert.equal(anon.status, 401);
  const dmc = await q("ist", tokens["dmc-a@loc.local"]);
  assert.equal(dmc.status, 403);
  assert.equal(dmc.body.error, "FORBIDDEN");
});

test("LOC1-07: dotless ı folds, so kadikoy finds Kadıköy", async () => {
  if (skip) return;
  const hotel = randomUUID();
  const room = randomUUID(), plan = randomUUID();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'Moda Konak','Kadıköy','active')",
    [hotel, ids.dmcA]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES($1,$2,'Standard',2,0)", [room, hotel]);
  await pool.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms)
    VALUES($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)`,
    [plan, room, JSON.stringify({ freeUntilDays: 7, penaltyType: "nights", penaltyValue: 1, noShowPenaltyType: "percent", noShowPenaltyValue: 100 }),
      JSON.stringify({ dueDaysBeforeCheckIn: 14 })]);
  for (const term of ["kadikoy", "KADIKÖY", "kadıköy"]) {
    const r = await q(term, tokens["admin@loc.local"]);
    assert.equal(r.status, 200, `q=${term}`);
    const city = r.body.items.find((i: any) => i.type === "city" && i.label === "Kadıköy");
    assert.ok(city, `q=${term} -> ${JSON.stringify(r.body.items.map((i: any) => i.label))}`);
  }
});

test("LOC1-08: a query that folds to empty returns no rows", async () => {
  if (skip) return;
  const r = await q("\u0301\u0301", tokens["admin@loc.local"]);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.items, []);
});

test("LOC1-09: a hotel whose owner agency is inactive is not suggested", async () => {
  if (skip) return;
  const owner = randomUUID(), hotel = randomUUID(), room = randomUUID(), plan = randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id,active) VALUES($1,'Loc DMC Off','master',NULL,false)", [owner]);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'Ghost Palace','İzmir','active')", [hotel, owner]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES($1,$2,'Standard',2,0)", [room, hotel]);
  await pool.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms)
    VALUES($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)`,
    [plan, room, JSON.stringify({ freeUntilDays: 7, penaltyType: "nights", penaltyValue: 1, noShowPenaltyType: "percent", noShowPenaltyValue: 100 }),
      JSON.stringify({ dueDaysBeforeCheckIn: 14 })]);
  await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value,active) VALUES($1,$2,$3,'percent',0,true)",
    [ids.subA, hotel, plan]);
  for (const token of [tokens["sub-a@loc.local"], tokens["admin@loc.local"]]) {
    const r = await q("ghost", token);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.items, []);
  }
});

test("LOC1-10: a hotel with no active room or no active contract is not suggested", async () => {
  if (skip) return;
  const inactiveRoomHotel = randomUUID(), inactiveRoom = randomUUID(), planA = randomUUID();
  const hotel = randomUUID(), room = randomUUID(), planB = randomUUID(), contract = randomUUID();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'No Room Palace','İzmir','active')", [inactiveRoomHotel, ids.dmcA]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children,active) VALUES($1,$2,'Standard',2,0,false)", [inactiveRoom, inactiveRoomHotel]);
  await pool.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms)
    VALUES($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)`,
    [planA, inactiveRoom, JSON.stringify({ freeUntilDays: 7, penaltyType: "nights", penaltyValue: 1, noShowPenaltyType: "percent", noShowPenaltyValue: 100 }),
      JSON.stringify({ dueDaysBeforeCheckIn: 14 })]);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'No Contract Konak','İzmir','active')", [hotel, ids.dmcA]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES($1,$2,'Standard',2,0)", [room, hotel]);
  await pool.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms)
    VALUES($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)`,
    [planB, room, JSON.stringify({ freeUntilDays: 7, penaltyType: "nights", penaltyValue: 1, noShowPenaltyType: "percent", noShowPenaltyValue: 100 }),
      JSON.stringify({ dueDaysBeforeCheckIn: 14 })]);
  // A plan auto-attaches to an active default contract (rate_plans_attach_default_contract);
  // an inactive contract must remove the hotel from suggestions.
  await pool.query("UPDATE hotel_contracts SET status = 'inactive' WHERE hotel_id = $1", [hotel]);
  for (const term of ["no room", "no contract"]) {
    const r = await q(term, tokens["admin@loc.local"]);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.items.filter((i: any) => i.type === "hotel"), [], term);
  }
});
