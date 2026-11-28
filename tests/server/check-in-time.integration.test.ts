// S1-212 (spec annex S1.24): hotel check-in is 15:00 hotel-local. An earlier arrival waits until 15:00
// unless the previous night is booked. All times are hotel local; the server time zone must not change a result.
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "check-in-time-integration-secret-32";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;

const CHECK_IN = "2031-05-06", CHECK_OUT = "2031-05-08";
// The previous-night case needs a stay that starts one night earlier than the arrival date.
const PREV_CHECK_IN = "2031-05-05", ARRIVAL_DATE = "2031-05-06";
const NIGHTS = ["2031-05-05", "2031-05-06", "2031-05-07"];

async function request(method: string, p: string, token: string, body?: unknown, idempotencyKey?: string) {
  const r = await fetch(base + p, { method, headers: { authorization: "Bearer " + token, "content-type": "application/json", "Idempotency-Key": idempotencyKey ?? randomUUID() },
    body: body === undefined ? undefined : JSON.stringify(body) });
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
  await pool.query(`TRUNCATE contract_imports, agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings, booking_status_history,
    booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups, fx_rate_history, proforma_counters CASCADE`);
});

/** One sellable hotel. EUR is the sale currency; the nightly price is 100 for every night in NIGHTS. */
async function world() {
  const id = () => randomUUID(), dmc = id(), sub = id();
  await pool.query("UPDATE currencies SET active = true WHERE code = 'EUR'");
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'Check-in DMC','master',NULL),($2,'Check-in Sub','sub',$1)", [dmc, sub]);
  const t: Record<string, string> = {};
  for (const [key, role, agencyId] of [["admin", "system_admin", null], ["sub", "sub_agency", sub]] as const) {
    const uid = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [uid, `checkin-${key}-${uid}@test.local`, hashPassword("integration-password-1"), role, agencyId]);
    t[key] = issueSession({ sub: uid, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  }
  const hotel = id(), room = id(), plan = id();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'CHECK IN HOTEL','Antalya','active')", [hotel, dmc]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,'STANDARD ROOM',3,2)", [room, hotel]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
    [plan, room, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  for (const date of NIGHTS)
    await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,5)", [plan, date]);
  await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES ($1,$2,$3,'percent',0)", [sub, hotel, plan]);
  return { t, hotel, plan };
}

async function search(token: string, checkIn = CHECK_IN, checkOut = CHECK_OUT) {
  const r = await request("POST", "/api/agency/searches", token, { checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
    roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.ok(r.body.results.length > 0, "the hotel is offered");
  return r.body.results[0] as any;
}

function book(token: string, quoteId: string, extra: Record<string, unknown> = {}, idempotencyKey?: string) {
  return request("POST", "/api/agency/bookings", token, {
    quoteId,
    guest: { firstName: "Ada", lastName: "Checkin", adults: 2, children: 0, childAges: [], email: "checkin@test.local", phone: "+905551112233", nationality: "TR" },
    otherGuests: [{ firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" }],
    operationNote: "S1-212 check-in time",
    ...extra
  }, idempotencyKey);
}

test("S1-212a every search offer and the booking detail expose the hotel-local check-in time 15:00", { skip }, async () => {
  const w = await world();
  const offer = await search(w.t.sub!);
  assert.equal(offer.checkInTime, "15:00", "the search offer exposes checkInTime");

  const created = await book(w.t.sub!, offer.quoteId);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const detail = await request("GET", "/api/agency/bookings/" + created.body.id, w.t.sub!);
  assert.equal(detail.status, 200, JSON.stringify(detail.body));
  assert.equal(detail.body.checkInTime, "15:00", "the booking detail exposes checkInTime");
});

test("S1-212b 14:59 is early and 15:00 is not", { skip }, async () => {
  const w = await world();
  const early = await book(w.t.sub!, (await search(w.t.sub!)).quoteId, { arrivalTime: "14:59" });
  assert.equal(early.status, 201, "an early arrival still books: " + JSON.stringify(early.body));
  assert.deepEqual(early.body.earlyArrival, { waitsUntil: "15:00", previousNightBooked: false }, "14:59 waits until 15:00");

  const onTime = await book(w.t.sub!, (await search(w.t.sub!)).quoteId, { arrivalTime: "15:00" });
  assert.equal(onTime.status, 201, JSON.stringify(onTime.body));
  assert.equal(onTime.body.earlyArrival, undefined, "15:00 opens the standard window");
});

test("S1-212c the previous-night exception: a stay that starts a day earlier is not an early arrival", { skip }, async () => {
  const w = await world();
  // The same request books the night before the arrival date (05 May for a 06 May arrival).
  const offer = await search(w.t.sub!, PREV_CHECK_IN, CHECK_OUT);
  const booked = await book(w.t.sub!, offer.quoteId, { arrivalDate: ARRIVAL_DATE, arrivalTime: "09:00" });
  assert.equal(booked.status, 201, JSON.stringify(booked.body));
  assert.equal(booked.body.earlyArrival, undefined, "the previous night is booked, so 09:00 is not early");

  // Without the previous night the same 09:00 arrival does wait.
  const sameDay = await book(w.t.sub!, (await search(w.t.sub!)).quoteId, { arrivalTime: "09:00" });
  assert.equal(sameDay.status, 201, JSON.stringify(sameDay.body));
  assert.deepEqual(sameDay.body.earlyArrival, { waitsUntil: "15:00", previousNightBooked: false });
});

test("S1-212d a malformed arrivalTime is 400 INVALID_ARRIVAL_TIME and writes nothing", { skip }, async () => {
  const w = await world();
  const offer = await search(w.t.sub!);
  for (const bad of ["9:00", "24:00", "09:60", "0900", "abc", 900, true, ""]) {
    const before = await pool.query("SELECT count(*)::int AS n FROM bookings");
    const reserved = await pool.query("SELECT coalesce(sum(reserved),0)::int AS n FROM inventory_daily WHERE rate_plan_id = $1", [w.plan]);
    const r = await book(w.t.sub!, offer.quoteId, { arrivalTime: bad });
    assert.equal(r.status, 400, `arrivalTime ${JSON.stringify(bad)} is rejected: ` + JSON.stringify(r.body));
    assert.equal(r.body.error, "INVALID_ARRIVAL_TIME", `arrivalTime ${JSON.stringify(bad)} carries the error code`);
    const after = await pool.query("SELECT count(*)::int AS n FROM bookings");
    const reservedAfter = await pool.query("SELECT coalesce(sum(reserved),0)::int AS n FROM inventory_daily WHERE rate_plan_id = $1", [w.plan]);
    assert.equal(after.rows[0].n, before.rows[0].n, "no booking row is written");
    assert.equal(reservedAfter.rows[0].n, reserved.rows[0].n, "no inventory is reserved");
  }
});

test("S1-212f arrivalDate after check-out is 400 INVALID_ARRIVAL_DATE and writes nothing", { skip }, async () => {
  const w = await world();
  const offer = await search(w.t.sub!);
  for (const bad of ["2031-05-09", "2031-12-31"]) {
    const before = await pool.query("SELECT count(*)::int AS n FROM bookings");
    const r = await book(w.t.sub!, offer.quoteId, { arrivalDate: bad, arrivalTime: "09:00" });
    assert.equal(r.status, 400, `arrivalDate ${bad} is rejected: ` + JSON.stringify(r.body));
    assert.equal(r.body.error, "INVALID_ARRIVAL_DATE");
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM bookings")).rows[0].n, before.rows[0].n, "no booking row is written");
  }
  // The last covered date stays valid: the stay 06-08 May owns the night ending 08 May.
  const lastCovered = await book(w.t.sub!, offer.quoteId, { arrivalDate: CHECK_OUT, arrivalTime: "09:00" });
  assert.equal(lastCovered.status, 201, JSON.stringify(lastCovered.body));
  assert.equal(lastCovered.body.earlyArrival, undefined, "the night before 08 May is booked");
});

test("S1-212g a legacy idempotency retry cannot change the arrival notice", { skip }, async () => {
  const w = await world();
  const offer = await search(w.t.sub!);
  const key = randomUUID();
  const first = await book(w.t.sub!, offer.quoteId, {}, key);
  assert.equal(first.status, 201, JSON.stringify(first.body));
  assert.equal(first.body.earlyArrival, undefined, "the original request sent no arrival time");
  // Pre-migration-002 rows carry no fingerprint, so a retry is matched against the stored booking instead.
  await pool.query("UPDATE idempotency_keys SET request_hash = NULL WHERE key=$1", [key]);

  const changed = await book(w.t.sub!, offer.quoteId, { arrivalTime: "09:00" }, key);
  assert.equal(changed.status, 422, JSON.stringify(changed.body));
  assert.equal(changed.body.error, "IDEMPOTENCY_KEY_REUSED", "the added 09:00 arrival is different content");
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM bookings")).rows[0].n, 1, "no second booking row");
  assert.equal((await pool.query("SELECT request_hash FROM idempotency_keys WHERE key=$1", [key])).rows[0].request_hash, null,
    "the key keeps its legacy fingerprint until a matching retry");

  const identical = await book(w.t.sub!, offer.quoteId, {}, key);
  assert.equal(identical.status, 201, JSON.stringify(identical.body));
  assert.deepEqual(identical.body, first.body, "a matching retry still replays the stored response");
});

test("S1-212e the server time zone does not change the hotel-local result", { skip }, async () => {
  const w = await world();
  const original = process.env.TZ;
  try {
    process.env.TZ = "Asia/Tokyo";
    const offer = await search(w.t.sub!);
    assert.equal(offer.checkInTime, "15:00", "the offer stays hotel local under TZ=Asia/Tokyo");
    const early = await book(w.t.sub!, offer.quoteId, { arrivalTime: "14:59" });
    assert.equal(early.status, 201, JSON.stringify(early.body));
    assert.deepEqual(early.body.earlyArrival, { waitsUntil: "15:00", previousNightBooked: false }, "14:59 stays early under TZ=Asia/Tokyo");
    const onTime = await book(w.t.sub!, (await search(w.t.sub!)).quoteId, { arrivalTime: "15:00" });
    assert.equal(onTime.body.earlyArrival, undefined, "15:00 stays on time under TZ=Asia/Tokyo");
  } finally {
    if (original === undefined) delete process.env.TZ; else process.env.TZ = original;
  }
});
