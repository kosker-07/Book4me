// Integration: two DMCs racing the SAME supplier allotment.
// JOURNAL: gap from issue #18 ("no dedicated cross-DMC concurrency test").
// Requirement: DATABASE_URL on a THROWAWAY database (truncates every table).
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { VALID_TERMS } from "./fixtures/rate-plan-terms";

const DB_URL = process.env.DATABASE_URL;
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "integration-test-secret-at-least-32-chars";
if (!DB_URL && process.env.CI) throw new Error("DATABASE_URL is required for integration tests in CI.");
const skip = DB_URL ? false : "DATABASE_URL not set; integration tests skipped locally";

const id = (prefix: string, n: number) => `${prefix}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
// Two independent master agencies = two DMCs. Each has one sub-agency as the buyer.
const MA = id("a", 1), MB = id("a", 2), SA = id("a", 3), SB = id("a", 4);
// H1 is owned by MA but sold to BOTH DMCs, so it is a genuinely shared supplier allotment.
const H1 = id("c", 1), R1 = id("d", 1), RP1 = id("b", 1);

let server: Server, base = "", pool: any;
const tok: Record<string, string> = {};
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const CHECK_IN = day(40), NIGHT2 = day(41), CHECK_OUT = day(42);
const STAY = { checkIn: CHECK_IN, checkOut: CHECK_OUT, rooms: 1, adults: 1, children: 0, childAges: [], roomOccupancies: [{ adults: 1, children: 0, childAges: [] }], nationalities: ["TR"] };
const GUEST = { firstName: "Ali", lastName: "Veli", adults: 1, children: 0, childAges: [], email: "ali@example.com", phone: "+90 555 111 22 33", nationality: "TR" };
// Deliberately small: 4 rooms across 2 nights, contested by 2 DMCs x 10 requests.
const ALLOTMENT = 4;

async function call(method: string, path: string, body?: unknown, token?: string, headers: Record<string, string> = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, raw: text };
}

const search = (token: string) => call("POST", "/api/agency/searches", STAY, token);
const book = (token: string, quoteId: string) =>
  call("POST", "/api/agency/bookings", { quoteId, guest: GUEST, otherGuests: [], operationNote: "cross-dmc" }, token, { "Idempotency-Key": randomUUID() });

async function quoteFor(token: string) {
  const s = await search(token);
  assert.equal(s.status, 200, s.raw);
  const hits = s.body.results.filter((r: any) => r.hotel.id === H1);
  assert.equal(hits.length, 1, "expected exactly one result for the shared hotel");
  return hits[0].quoteId as string;
}

/** Reserved units per night for the shared rate plan, as [night1, night2]. */
const reserved = async () =>
  (await pool.query("SELECT reserved FROM inventory_daily WHERE rate_plan_id=$1 ORDER BY stay_date", [RP1]))
    .rows.map((r: any) => r.reserved as number);

const bookingsOf = async (agency: string) =>
  (await pool.query("SELECT count(*)::int AS c FROM bookings WHERE agency_id=$1", [agency])).rows[0].c as number;

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  const { hashPassword } = await import("../../server/security");
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings,
    booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups,
    fx_rate_history, proforma_counters CASCADE`);
  // Master B is a DIFFERENT master agency from the hotel owner — the point of the test.
  await pool.query(`INSERT INTO agencies(id,name,type,parent_agency_id) VALUES
    ($1,'DMC A','master',NULL),($2,'DMC B','master',NULL),($3,'Buyer A','sub',$1),($4,'Buyer B','sub',$2)`, [MA, MB, SA, SB]);
  const pw = hashPassword("integration-password-1");
  for (const [name, role, agency] of [["a", "sub_agency", SA], ["b", "sub_agency", SB]] as const)
    await pool.query("INSERT INTO users(email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4)", [`${name}@test.local`, pw, role, agency]);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Shared Hotel','Antalya','active')", [H1, MA]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,'Double',2,2)", [R1, H1]);
  await pool.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms)
    VALUES ($1,$2,'AI','EUR',$3::jsonb,$4::jsonb)`,
    [RP1, R1, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  for (const d of [CHECK_IN, NIGHT2])
    await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,$3)", [RP1, d, ALLOTMENT]);
  // BOTH DMCs are allowed to sell the same hotel+rate plan. This is what makes the race real.
  for (const agency of [SA, SB])
    await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES ($1,$2,$3,'percent',10)", [agency, H1, RP1]);
  for (const name of ["a", "b"]) {
    const r = await call("POST", "/api/auth/login", { email: `${name}@test.local`, password: "integration-password-1" });
    assert.equal(r.status, 200, `login ${name}: ${r.raw}`);
    tok[name] = r.body.token;
  }
});

after(async () => {
  if (skip) return;
  server?.close();
  await pool?.end();
});

beforeEach(async () => {
  if (skip) return;
  await pool.query("TRUNCATE bookings, booking_status_history, booking_nights, audit_logs, idempotency_keys, vouchers CASCADE");
  await pool.query("UPDATE inventory_daily SET reserved=0 WHERE rate_plan_id=$1", [RP1]);
});

test("D1 two DMCs racing one supplier allotment never oversell it", { skip }, async () => {
  // Interleave the two DMCs so neither can win by simply going first.
  const quotes = await Promise.all([quoteFor(tok.a!), quoteFor(tok.b!)]);
  const requests: Promise<any>[] = [];
  for (let i = 0; i < 10; i++) {
    requests.push(book(tok.a!, quotes[0]));
    requests.push(book(tok.b!, quotes[1]));
  }
  const results = await Promise.all(requests);

  const created = results.filter(r => r.status === 201);
  const losers = results.filter(r => r.status !== 201);
  assert.equal(created.length, ALLOTMENT, `exactly ${ALLOTMENT} bookings should succeed, got statuses ${results.map(r => r.status).join(",")}`);
  // The guard must be the application's own allotment check. `inventory_daily` also carries
  // CHECK (reserved <= allotment), so a generic 409 here would let a broken app guard pass on the
  // back of the constraint; require the domain error to prove the app layer is what rejects.
  assert.deepEqual(losers.map(r => r.body?.error), Array(20 - ALLOTMENT).fill("ALLOTMENT_UNAVAILABLE"),
    `every loser must be a clean ALLOTMENT_UNAVAILABLE, got ${losers.map(r => r.status + ":" + (r.body?.error ?? "")).join(",")}`);
  assert.equal(results.filter(r => r.status >= 500).length, 0, "concurrency must not surface as a 500");

  // The invariant: neither night is oversold, on either night.
  const [n1, n2] = await reserved();
  assert.equal(n1, ALLOTMENT, `night 1 reserved=${n1}`);
  assert.equal(n2, ALLOTMENT, `night 2 reserved=${n2}`);

  // Both DMCs' rows are committed and each booking belongs to exactly one agency.
  assert.equal(await bookingsOf(SA) + await bookingsOf(SB), ALLOTMENT);
  const orphan = (await pool.query("SELECT count(*)::int AS c FROM bookings WHERE agency_id NOT IN ($1,$2)", [SA, SB])).rows[0].c;
  assert.equal(orphan, 0, "no booking may be attributed outside the two competing DMCs");
});

test("D2 the loser of the race cannot see or reach the winner's booking", { skip }, async () => {
  const quotes = await Promise.all([quoteFor(tok.a!), quoteFor(tok.b!)]);
  const results = await Promise.all(Array.from({ length: 8 }, (_, i) => book(i % 2 ? tok.a! : tok.b!, i % 2 ? quotes[0] : quotes[1])));
  const winners = results.filter(r => r.status === 201);
  assert.ok(winners.length > 0, "at least one booking must exist for the isolation half");

  // Cross-tenant reads must be 404 regardless of who won the stock race.
  for (const w of winners) {
    const owner = (await pool.query("SELECT agency_id FROM bookings WHERE id=$1", [w.body.id])).rows[0].agency_id;
    const outsider = owner === SA ? tok.b! : tok.a!;
    const r = await call("GET", `/api/agency/bookings/${w.body.id}`, undefined, outsider);
    assert.equal(r.status, 404, `agency ${owner === SA ? "B" : "A"} must not read booking ${w.body.id}`);
  }
});

test("D3 concurrent cancel from the wrong DMC never frees the winner's stock", { skip }, async () => {
  const q = await quoteFor(tok.a!);
  const created = await book(tok.a!, q);
  assert.equal(created.status, 201, created.raw);
  const before = await reserved();

  // DMC B hammers cancel on DMC A's booking; none may take effect.
  const attempts = await Promise.all(Array.from({ length: 10 }, () =>
    call("POST", `/api/agency/bookings/${created.body.id}/cancel`, { reason: "cross-tenant" }, tok.b)));
  assert.equal(attempts.filter(r => r.status === 404 || r.status === 403 || r.status === 409).length, 10,
    `all cross-DMC cancels must be refused cleanly, got ${attempts.map(r => r.status).join(",")}`);
  assert.deepEqual(await reserved(), before, "stock must be untouched by a refused cross-DMC cancel");
});
