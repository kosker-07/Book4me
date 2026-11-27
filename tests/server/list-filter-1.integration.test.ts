import { VALID_TERMS } from "./fixtures/rate-plan-terms";
// LIST-FILTER-API-1 step 2: reservations filters + paging on both booking lists.
// Requires DATABASE_URL pointing to a THROWAWAY database (every test truncates).
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const DB_URL = process.env.DATABASE_URL;
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "integration-test-secret-at-least-32-chars";
process.env.NODE_ENV = process.env.NODE_ENV || "test";
if (!DB_URL && process.env.CI) throw new Error("DATABASE_URL is required for integration tests in CI.");
const skip = DB_URL ? false : "DATABASE_URL not set; integration tests skipped locally";

const id = (prefix: string, n: number) => `${prefix}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const M1 = id("a", 1), M2 = id("a", 2), SA = id("a", 3), SB = id("a", 4), SC = id("a", 5);
const H1 = id("c", 1), H2 = id("c", 2), H3 = id("c", 3);
const R1 = id("d", 1), R2 = id("d", 2), R3 = id("d", 3);
const RP1 = id("b", 1), RP2 = id("b", 2), RP3 = id("b", 3);

let server: Server, base = "", pool: any, hashPassword: (p: string) => string;
const tok: Record<string, string> = {};
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await res.text();
  let json: any = null;
  try { json = raw ? JSON.parse(raw) : null; } catch { /* non-JSON */ }
  return { status: res.status, body: json, raw };
}
const nos = (r: { body: any }) => r.body.items.map((b: any) => b.booking_no);
const list = (path: string, token: string) => call("GET", path, undefined, token);

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  if (skip) return;
  server.close();
  await pool.end();
});

beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings,
    booking_status_history, booking_nights, audit_logs, idempotency_keys, login_attempts, query_log CASCADE`);
  await pool.query(`INSERT INTO agencies(id,name,type,parent_agency_id) VALUES
    ($1,'Master One','master',NULL),($2,'Master Two','master',NULL),($3,'Sub A','sub',$1),($4,'Sub B','sub',$1),($5,'Sub C','sub',$2)`,
    [M1, M2, SA, SB, SC]);
  const pw = hashPassword("integration-password-1");
  for (const [name, role, agency] of [
    ["admin", "system_admin", null], ["m1", "master_agency", M1], ["m2", "master_agency", M2],
    ["a", "sub_agency", SA], ["b", "sub_agency", SB], ["c", "sub_agency", SC]
  ] as [string, string, string | null][])
    await pool.query("INSERT INTO users(email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4)", [`${name}@test.local`, pw, role, agency]);
  await pool.query(`INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES
    ($1,$2,'Hotel One','Antalya','active'),($3,$4,'Hotel Two','Bodrum','active'),($5,$2,'Hotel Three','Antalya','active')`,
    [H1, M1, H2, M2, H3]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,'Double',2,2),($3,$4,'Double',2,2),($5,$6,'Double',2,2)", [R1, H1, R2, H2, R3, H3]);
  await pool.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES
    ($1,$4,'AI','EUR',$7::jsonb,$8::jsonb),($2,$5,'AI','EUR',$7::jsonb,$8::jsonb),($3,$6,'AI','EUR',$7::jsonb,$8::jsonb)`,
    [RP1, RP2, RP3, R1, R2, R3, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  const bookings: [string, string, string, string, string, string, string, string][] = [
    // no, agency, hotel, rate plan, check-in, check-out, status, created_at
    ["B1", SA, H1, RP1, day(10), day(12), "pending", "2026-01-05T10:00:00Z"],
    ["B2", SA, H1, RP1, day(20), day(22), "approved", "2026-02-05T10:00:00Z"],
    ["B3", SA, H3, RP3, day(30), day(31), "rejected", "2026-03-05T10:00:00Z"],
    ["B4", SB, H1, RP1, day(10), day(12), "pending", "2026-01-06T10:00:00Z"],
    ["B5", SC, H2, RP2, day(40), day(41), "approved", "2026-04-05T10:00:00Z"]
  ];
  for (const [no, agency, hotel, rp, ci, co, status, created] of bookings)
    await pool.query(`INSERT INTO bookings(booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,guest_first_name,guest_last_name,created_at)
      VALUES ($1,$2,$3,$4,$5,$6,1,100,'EUR',$7,'Ali','Veli',$8)`, [no, agency, hotel, rp, ci, co, status, created]);
  for (const [name] of [["admin"], ["m1"], ["m2"], ["a"], ["b"], ["c"]]) {
    const r = await call("POST", "/api/auth/login", { email: `${name}@test.local`, password: "integration-password-1" });
    assert.equal(r.status, 200, `login ${name}`);
    tok[name] = r.body.token;
  }
});

// ------------------------------------------------------- agency list (sub-agency scope)
test("LF1-01 agency list keeps items and adds total, limit, offset, nextCursor", { skip }, async () => {
  const r = await list("/api/agency/bookings", tok.a!);
  assert.equal(r.status, 200, r.raw);
  assert.deepEqual(nos(r), ["B3", "B2", "B1"], "own rows, newest first");
  assert.equal(r.body.total, 3);
  assert.equal(r.body.limit, 500, "no paging parameter sent: legacy cap stays");
  assert.equal(r.body.offset, 0);
  assert.equal(r.body.nextCursor, null);

  const explicit = await list("/api/agency/bookings?limit=50", tok.a!);
  assert.equal(explicit.body.limit, 50, "an explicit page size wins over the legacy cap");
  assert.deepEqual(nos(explicit), ["B3", "B2", "B1"]);
});

test("LF1-02 agency paging: limit and offset walk the same ordering; nextCursor stops at the end", { skip }, async () => {
  const first = await list("/api/agency/bookings?limit=2", tok.a!);
  assert.deepEqual(nos(first), ["B3", "B2"]);
  assert.equal(first.body.total, 3);
  assert.equal(first.body.nextCursor, "2");

  const second = await list(`/api/agency/bookings?limit=2&cursor=${first.body.nextCursor}`, tok.a!);
  assert.deepEqual(nos(second), ["B1"]);
  assert.equal(second.body.total, 3);
  assert.equal(second.body.nextCursor, null);

  const byOffset = await list("/api/agency/bookings?limit=2&offset=2", tok.a!);
  assert.deepEqual(nos(byOffset), ["B1"]);

  const capped = await list("/api/agency/bookings?limit=200", tok.a!);
  assert.equal(capped.body.limit, 200);
  assert.equal((await list("/api/agency/bookings?limit=201", tok.a!)).status, 400);
});

test("LF1-03 agency filters narrow, never widen: foreign hotel or agency id returns an empty page", { skip }, async () => {
  const ownHotel = await list(`/api/agency/bookings?hotelId=${H1}`, tok.a!);
  assert.deepEqual(nos(ownHotel), ["B2", "B1"]);
  assert.equal(ownHotel.body.total, 2);

  const foreignHotel = await list(`/api/agency/bookings?hotelId=${H2}`, tok.a!);
  assert.deepEqual(foreignHotel.body.items, []);
  assert.equal(foreignHotel.body.total, 0);

  assert.equal((await list(`/api/agency/bookings?agencyId=${SA}`, tok.a!)).body.total, 3);
  const foreignAgency = await list(`/api/agency/bookings?agencyId=${SB}`, tok.a!);
  assert.deepEqual(foreignAgency.body.items, [], "another agency's rows stay out");
  assert.equal(foreignAgency.body.total, 0);
});

test("LF1-04 agency status filter takes one value or a list", { skip }, async () => {
  assert.deepEqual(nos(await list("/api/agency/bookings?status=pending", tok.a!)), ["B1"]);
  assert.deepEqual(nos(await list("/api/agency/bookings?status=pending,approved", tok.a!)), ["B2", "B1"]);
  assert.deepEqual(nos(await list("/api/agency/bookings?status=cancelled", tok.a!)), []);
});

test("LF1-05 agency dateType picks the date column: checkin (default), checkout, created", { skip }, async () => {
  const inWindow = `from=${day(10)}&to=${day(10)}`;
  assert.deepEqual(nos(await list(`/api/agency/bookings?${inWindow}`, tok.a!)), ["B1"], "default is check-in");
  assert.deepEqual(nos(await list(`/api/agency/bookings?${inWindow}&dateType=checkin`, tok.a!)), ["B1"]);
  assert.deepEqual(nos(await list(`/api/agency/bookings?from=${day(22)}&to=${day(22)}&dateType=checkout`, tok.a!)), ["B2"]);
  assert.deepEqual(nos(await list("/api/agency/bookings?from=2026-02-01&to=2026-02-28&dateType=created", tok.a!)), ["B2"]);
  assert.deepEqual(nos(await list("/api/agency/bookings?from=2026-02-01&to=2026-02-28", tok.a!)), [], "created range ignores check-in");
});

test("LF1-06 agency region matches the hotel's region case-insensitively", { skip }, async () => {
  assert.deepEqual(nos(await list("/api/agency/bookings?region=Antalya", tok.a!)), ["B3", "B2", "B1"]);
  assert.deepEqual(nos(await list("/api/agency/bookings?region=antalya", tok.a!)), ["B3", "B2", "B1"]);
  assert.deepEqual(nos(await list("/api/agency/bookings?region=Bodrum", tok.a!)), []);
});

test("LF1-07 agency sort is limited to created_at", { skip }, async () => {
  assert.deepEqual(nos(await list("/api/agency/bookings?sort=created_at", tok.a!)), ["B1", "B2", "B3"]);
  assert.deepEqual(nos(await list("/api/agency/bookings?sort=-created_at", tok.a!)), ["B3", "B2", "B1"]);
  assert.equal((await list("/api/agency/bookings?sort=total", tok.a!)).status, 400);
});

// ------------------------------------------------------- backoffice list (master scope)
test("LF1-08 backoffice list: scope first, then filters; paging envelope carries scoped total", { skip }, async () => {
  const all = await list("/api/backoffice/bookings", tok.m1!);
  assert.equal(all.status, 200, all.raw);
  assert.deepEqual(nos(all).sort(), ["B1", "B2", "B3", "B4"], "hotels of Master One only");
  assert.equal(all.body.total, 4);

  const page = await list("/api/backoffice/bookings?limit=2", tok.m1!);
  assert.equal(page.body.items.length, 2);
  assert.equal(page.body.total, 4);
  assert.equal(page.body.nextCursor, "2");

  assert.deepEqual(nos(await list("/api/backoffice/bookings?status=approved", tok.m1!)), ["B2"]);
  assert.deepEqual(nos(await list(`/api/backoffice/bookings?hotelId=${H3}`, tok.m1!)), ["B3"]);
  assert.deepEqual(nos(await list(`/api/backoffice/bookings?hotelId=${H1}&status=pending`, tok.m1!)), ["B4", "B1"]);
});

test("LF1-09 backoffice foreign ids stay empty for a master and full for the platform", { skip }, async () => {
  const foreign = await list(`/api/backoffice/bookings?hotelId=${H2}`, tok.m1!);
  assert.deepEqual(foreign.body.items, [], "Master Two's hotel rows are out of scope");
  assert.equal(foreign.body.total, 0);

  const platform = await list(`/api/backoffice/bookings?hotelId=${H2}`, tok.admin!);
  assert.deepEqual(nos(platform), ["B5"]);

  const platformAll = await list("/api/backoffice/bookings", tok.admin!);
  assert.equal(platformAll.body.total, 5);
});

test("LF1-10 backoffice dateType and region keep the old default (check-in)", { skip }, async () => {
  const ci = `from=${day(10)}&to=${day(10)}`;
  assert.deepEqual(nos(await list(`/api/backoffice/bookings?${ci}`, tok.m1!)), ["B4", "B1"]);
  assert.deepEqual(nos(await list(`/api/backoffice/bookings?from=${day(10)}&to=${day(10)}&dateType=created`, tok.m1!)), []);
  assert.deepEqual(nos(await list("/api/backoffice/bookings?from=2026-01-01&to=2026-01-31&dateType=created", tok.m1!)), ["B4", "B1"]);
  assert.deepEqual(nos(await list("/api/backoffice/bookings?region=Bodrum", tok.m1!)), [], "region cannot escape the scope");
  assert.deepEqual(nos(await list("/api/backoffice/bookings?region=Antalya", tok.m1!)), ["B3", "B2", "B4", "B1"]);
});

// ------------------------------------------------------- validation
test("LF1-11 invalid filter input is 400 INVALID_FILTER before any booking query", { skip }, async () => {
  const bad = [
    "/api/agency/bookings?status=nope",
    "/api/agency/bookings?dateType=week",
    "/api/agency/bookings?hotelId=1",
    "/api/agency/bookings?limit=0",
    "/api/agency/bookings?offset=-4",
    "/api/agency/bookings?from=2026-13-01",
    "/api/agency/bookings?from=2026-03-01&to=2026-02-01",
    "/api/backoffice/bookings?status=nope",
    "/api/backoffice/bookings?dateType=week",
    "/api/backoffice/bookings?hotelId=1",
    "/api/backoffice/bookings?region=" + "x".repeat(121)
  ];
  for (const path of bad) {
    const r = path.startsWith("/api/agency") ? await list(path, tok.a!) : await list(path, tok.m1!);
    assert.equal(r.status, 400, `${path}: ${r.raw}`);
    assert.equal(r.body.error, "INVALID_FILTER", path);
  }
});

test("LF1-12 sub-agency still cannot read the backoffice list", { skip }, async () => {
  assert.equal((await list("/api/backoffice/bookings?limit=2", tok.a!)).status, 403);
});
