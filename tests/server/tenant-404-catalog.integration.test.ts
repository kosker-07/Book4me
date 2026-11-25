import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

// S1-002 / S1-003, SEC-SWEEP part A: the admin hotel catalog routes must answer another
// tenant's id exactly like an unknown id. Foreign and missing must be indistinguishable.
const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "sec-sweep-a-test-secret-at-least-32-chars";

const terms = {
  cancellationPolicy: { freeUntilDays: 7, penaltyType: "nights", penaltyValue: 1, noShowPenaltyType: "nights", noShowPenaltyValue: 1 },
  paymentTerms: { dueDaysBeforeCheckIn: 7 },
  salesConditions: {}
};
const offerBody = {
  type: "early_booking", pct: 15, minNights: 3,
  stayFrom: "2027-06-01", stayTo: "2027-06-30",
  saleFrom: "2027-01-01", saleTo: "2027-03-01", active: true
};

let pool: any, server: Server, base: string, tokenA: string, tokenB: string;
let hotelB: string, roomB: string, planB: string, offerB: string, publicationB: string;

async function call(method: string, path: string, token: string, body?: unknown) {
  const res = await fetch(base + path, {
    method, headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await res.text();
  let json: unknown;
  try { json = JSON.parse(raw); } catch { json = raw; }
  return { status: res.status, body: json };
}

async function ok(method: string, path: string, token: string, body?: unknown) {
  const res = await call(method, path, token, body);
  assert.ok(res.status < 300, `${method} ${path} -> ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as any;
}

const createHotel = async (name = "Catalog B Hotel") =>
  (await ok("POST", "/api/admin/hotels", tokenB, { name: name + " " + randomUUID().slice(0, 8), location: "Antalya" })).id as string;
const createRoom = async (hotelId: string) =>
  (await ok("POST", `/api/admin/hotels/${hotelId}/rooms`, tokenB, { name: "Standard", maxAdults: 2, maxChildren: 0 })).id as string;
const createPlan = async (roomId: string) =>
  (await ok("POST", `/api/admin/rooms/${roomId}/rate-plans`, tokenB, { boardName: "RO", currency: "EUR", ...terms })).id as string;
const createOffer = async (hotelId: string) =>
  (await ok("POST", `/api/admin/hotels/${hotelId}/special-offers`, tokenB, offerBody)).id as string;
const createPublication = async (ratePlanId: string, agencyId: string) =>
  (await ok("POST", "/api/admin/publications", tokenB, { ratePlanId, agencyId, markupType: "percent", markupValue: 10 })).id as string;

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
  await pool.query("TRUNCATE agencies, users CASCADE");
  const a = randomUUID(), b = randomUUID(), subB = randomUUID(), ua = randomUUID(), ub = randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type) VALUES($1,'Catalog A','master')", [a]);
  await pool.query("INSERT INTO agencies(id,name,type) VALUES($1,'Catalog B','master')", [b]);
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id,active) VALUES($1,'Catalog B Sub','sub',$2,true)", [subB, b]);
  for (const [id, email, agency] of [[ua, "catalog-a@local.test", a], [ub, "catalog-b@local.test", b]])
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'master_agency',$4)",
      [id, email, hashPassword("test-password-123"), agency]);
  tokenA = issueSession({ sub: ua, role: "master_agency", agencyId: a, ver: 0 }, process.env.SESSION_SECRET!);
  tokenB = issueSession({ sub: ub, role: "master_agency", agencyId: b, ver: 0 }, process.env.SESSION_SECRET!);

  hotelB = await createHotel();
  roomB = await createRoom(hotelB);
  planB = await createPlan(roomB);
  offerB = await createOffer(hotelB);
  publicationB = await createPublication(planB, subB);
});

type Case = {
  method: string; route: string; id: () => string | Promise<string>; body?: unknown;
  ownerStatus?: number; ownerBody?: unknown;
};

const cases: Case[] = [
  { method: "GET", route: "/api/admin/hotels/:id", id: () => hotelB },
  { method: "PATCH", route: "/api/admin/hotels/:id", id: () => hotelB, body: { name: "Updated" } },
  { method: "DELETE", route: "/api/admin/hotels/:id", id: () => createHotel("Temp Hotel") },
  { method: "POST", route: "/api/admin/hotels/:id/rooms", id: () => hotelB, body: { name: "Suite", maxAdults: 2, maxChildren: 0 } },
  { method: "PATCH", route: "/api/admin/rooms/:id", id: () => roomB, body: { name: "Updated" } },
  { method: "DELETE", route: "/api/admin/rooms/:id", id: async () => createRoom(hotelB) },
  { method: "POST", route: "/api/admin/rooms/:id/rate-plans", id: () => roomB, body: { boardName: "RO", currency: "EUR", ...terms } },
  { method: "PATCH", route: "/api/admin/rate-plans/:id", id: () => planB, body: { active: false } },
  { method: "DELETE", route: "/api/admin/rate-plans/:id", id: async () => createPlan(roomB) },
  { method: "GET", route: "/api/admin/rate-plans/:id/calendar", id: () => planB },
  { method: "GET", route: "/api/admin/hotels/:id/special-offers", id: () => hotelB },
  { method: "POST", route: "/api/admin/hotels/:id/special-offers", id: () => hotelB, body: offerBody },
  { method: "PATCH", route: "/api/admin/publications/:id", id: () => publicationB, body: { active: false } },
  { method: "DELETE", route: "/api/admin/publications/:id", id: async () => {
      const hotel = await createHotel("Temp Pub Hotel");
      const room = await createRoom(hotel);
      const plan = await createPlan(room);
      const sub = (await pool.query("SELECT id FROM agencies WHERE type='sub' LIMIT 1")).rows[0].id;
      return createPublication(plan, sub);
    } }
];

for (const item of cases) {
  test("S1-002 catalog: " + item.method + " " + item.route, { skip }, async () => {
    const id = await item.id();
    assert.ok(id, "owner fixture missing for " + item.route);
    const foreign = await call(item.method, item.route.replace(":id", id), tokenA, item.body);
    const absent = await call(item.method, item.route.replace(":id", randomUUID()), tokenA, item.body);
    assert.equal(foreign.status, 404, JSON.stringify({ route: item.route, foreign }));
    assert.deepEqual(foreign, absent, "foreign/missing leak on " + item.route);
    assert.deepEqual(foreign.body, { error: "NOT_FOUND" });
    const owner = await call(item.method, item.route.replace(":id", id), tokenB, item.body);
    assert.ok(owner.status < 300, "owner control failed on " + item.route + ": " + JSON.stringify(owner));
  });
}

// The catalog read must not leak a foreign hotel through its nested collections either.
test("S1-002 catalog: foreign hotel detail does not leak nested rooms or publications", { skip }, async () => {
  const foreign = await call("GET", "/api/admin/hotels/" + hotelB, tokenA);
  assert.equal(foreign.status, 404);
  assert.equal(JSON.stringify(foreign.body).includes(hotelB), false);
});
