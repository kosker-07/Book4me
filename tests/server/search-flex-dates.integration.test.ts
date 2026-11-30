// SRCH-3.2-flex a..e: optional flexDays window on POST /api/agency/searches (search spec §3.2, M292).
// The requested dates keep their normal response; with flexDays > 0 the body gains dateOptions for every
// shift -N..+N with the same number of nights, priced with the same eligibility, stay restrictions and markup.
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "search-flex-dates-integration-secret-32";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;

const addDays = (d: string, n: number) => new Date(Date.parse(d + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const today = () => new Date().toISOString().slice(0, 10);

async function request(method: string, p: string, token: string, body?: unknown) {
  const r = await fetch(base + p, { method, headers: { authorization: "Bearer " + token, "content-type": "application/json", "Idempotency-Key": randomUUID() },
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
  await pool.query(`TRUNCATE contract_imports, agencies, users, hotels, rooms, rate_plans, hotel_contracts, inventory_daily, agency_hotel_sales, bookings,
    booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups, fx_rate_history,
    proforma_counters, special_offers CASCADE`);
});

// One DMC, one sub agency, one hotel with a published rate plan at 100.00 per night. A second tenant owns its own
// hotel at 10.00 per night and publishes it only to its own sub agency.
async function world(from = "2031-06-01", nights = 20) {
  const id = () => randomUUID();
  await pool.query("UPDATE currencies SET active = true WHERE code = 'EUR'");
  const dmc = id(), sub = id(), dmcB = id(), subB = id();
  await pool.query(`INSERT INTO agencies(id,name,type,parent_agency_id) VALUES
    ($1,'Flex DMC','master',NULL),($2,'Flex Sub','sub',$1),($3,'Other DMC','master',NULL),($4,'Other Sub','sub',$3)`,
    [dmc, sub, dmcB, subB]);
  const t: Record<string, string> = {};
  for (const [key, role, agencyId] of [["admin", "system_admin", null], ["sub", "sub_agency", sub], ["subB", "sub_agency", subB]] as const) {
    const uid = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)",
      [uid, `flex-${key}-${uid}@test.local`, hashPassword("integration-password-1"), role, agencyId]);
    t[key] = issueSession({ sub: uid, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  }
  const hotel = id(), room = id(), plan = id();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'FLEX HOTEL','Antalya','active')", [hotel, dmc]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,'FLEX ROOM',3,2)", [room, hotel]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
    [plan, room, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  const nightsList = Array.from({ length: nights }, (_, i) => addDays(from, i));
  for (const date of nightsList)
    await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment,min_stay,release_days) VALUES ($1,$2,100,5,1,0)", [plan, date]);
  await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES ($1,$2,$3,'percent',0)", [sub, hotel, plan]);

  const hotelB = id(), roomB = id(), planB = id();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'OTHER HOTEL','Antalya','active')", [hotelB, dmcB]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,'OTHER ROOM',3,2)", [roomB, hotelB]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
    [planB, roomB, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  for (const date of nightsList)
    await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment,min_stay,release_days) VALUES ($1,$2,10,5,1,0)", [planB, date]);
  await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES ($1,$2,$3,'percent',0)", [subB, hotelB, planB]);

  return { t, plan, planB, dmc, sub };
}

const stayBody = (checkIn: string, checkOut: string, extra: Record<string, unknown> = {}) => ({
  checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [], roomOccupancies: [{ adults: 2, children: 0, childAges: [] }],
  nationalities: ["TR"], ...extra
});

const searchRaw = (token: string, body: Record<string, unknown>) => request("POST", "/api/agency/searches", token, body);
const searchOk = async (token: string, body: Record<string, unknown>) => {
  const r = await searchRaw(token, body);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body as any;
};
const minTotal = (results: any[]) => Math.min(...results.map(o => Number(o.total)));

test("SRCH-3.2-flex-a flexDays 2 returns 5 date options and each cheapest total matches a normal search", { skip }, async () => {
  const w = await world();
  const checkIn = "2031-06-10", checkOut = "2031-06-12";
  const plain = await searchOk(w.t.sub!, stayBody(checkIn, checkOut));
  assert.equal("dateOptions" in plain, false, "a request without flexDays keeps the old body");
  assert.deepEqual(plain.results.map((o: any) => o.total), ["200.00"]);

  const flex = await searchOk(w.t.sub!, stayBody(checkIn, checkOut, { flexDays: 2 }));
  assert.deepEqual(flex.results.map((o: any) => o.total), plain.results.map((o: any) => o.total), "the requested dates are unchanged");
  assert.equal(flex.dateOptions.length, 5, JSON.stringify(flex.dateOptions));
  assert.deepEqual(flex.dateOptions.map((o: any) => o.checkIn), ["2031-06-08", "2031-06-09", "2031-06-10", "2031-06-11", "2031-06-12"]);
  for (const option of flex.dateOptions) {
    assert.equal(option.nights, 2, "the number of nights is kept");
    assert.equal(option.checkOut, addDays(option.checkIn, 2));
    const normal = await searchOk(w.t.sub!, stayBody(option.checkIn, option.checkOut));
    assert.equal(Number(option.minTotal), minTotal(normal.results), "cheapest total of that date");
    assert.equal(option.currency, "EUR");
    assert.equal(option.offerCount, normal.results.length);
  }

  // The window answers the same filtered question as the requested dates.
  const filtered = await searchOk(w.t.sub!, stayBody(checkIn, checkOut, { flexDays: 2, location: "nowhere" }));
  assert.deepEqual(filtered.results, []);
  for (const option of filtered.dateOptions)
    assert.deepEqual({ offerCount: option.offerCount, minTotal: option.minTotal }, { offerCount: 0, minTotal: null }, option.checkIn);
});

test("SRCH-3.2-flex-e flex dates answer the location filter the same way as the requested dates", { skip }, async () => {
  const w = await world();
  // Same hotel name and city, two areas: one equivalence key, so the cheaper area wins and the other one is
  // hidden by the location filter. The flex window must hide it too instead of filtering rows before pricing.
  for (const [area, price] of [["Antalya Belek", 100], ["Antalya Lara", 50]] as const) {
    const hotel = randomUUID(), room = randomUUID(), plan = randomUUID();
    await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'GULF HOTEL',$3,'active')", [hotel, w.dmc, area]);
    await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,'GULF ROOM',3,2)", [room, hotel]);
    await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
      [plan, room, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
    for (const date of Array.from({ length: 20 }, (_, i) => addDays("2031-06-01", i)))
      await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment,min_stay,release_days) VALUES ($1,$2,$3,5,1,0)", [plan, date, price]);
    await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES ($1,$2,$3,'percent',0)", [w.sub, hotel, plan]);
  }
  const checkIn = "2031-06-10", checkOut = "2031-06-12";

  const belek = await searchOk(w.t.sub!, stayBody(checkIn, checkOut, { location: "Belek", flexDays: 1 }));
  assert.deepEqual(belek.results, [], "the area winner is the cheaper Lara hotel, so Belek hides it");
  for (const option of belek.dateOptions)
    assert.deepEqual({ offerCount: option.offerCount, minTotal: option.minTotal }, { offerCount: 0, minTotal: null }, option.checkIn);

  const lara = await searchOk(w.t.sub!, stayBody(checkIn, checkOut, { location: "Lara", flexDays: 1 }));
  assert.deepEqual(lara.results.map((o: any) => o.total), ["100.00"]);
  for (const option of lara.dateOptions)
    assert.deepEqual({ offerCount: option.offerCount, minTotal: Number(option.minTotal) }, { offerCount: 1, minTotal: 100 }, option.checkIn);
});

test("SRCH-3.2-flex-f a special offer on a shifted date prices the same as a normal search", { skip }, async () => {
  const w = await world();
  // The offer covers the 2031-06-09 night only; the sale window is open, so only that night is discounted.
  const offerId = randomUUID();
  await pool.query(`INSERT INTO special_offers(id,hotel_id,type,pct,min_nights,stay_from,stay_to,sale_from,sale_to,active)
    VALUES ($1,(SELECT id FROM hotels WHERE name = 'FLEX HOTEL'),'early_booking',10,1,$2,$3,$4,$5,true)`,
    [offerId, "2031-06-09", "2031-06-09", addDays(today(), -1), addDays(today(), 1)]);
  const checkIn = "2031-06-10", checkOut = "2031-06-12";
  const plain = await searchOk(w.t.sub!, stayBody(checkIn, checkOut));
  assert.deepEqual(plain.results.map((o: any) => o.total), ["200.00"], "no offer night in the requested stay");
  const offeredStay = await searchOk(w.t.sub!, stayBody("2031-06-09", "2031-06-11"));
  assert.deepEqual(offeredStay.results.map((o: any) => o.total), ["190.00"], "a normal search of that date applies the offer");
  assert.equal(offeredStay.results[0].specialOffer?.id, offerId);

  // The flex window must price through the same offer chain: 190 on the offered date, 200 otherwise.
  const flex = await searchOk(w.t.sub!, stayBody(checkIn, checkOut, { flexDays: 1 }));
  const byDate = new Map(flex.dateOptions.map((o: any) => [o.checkIn, o]));
  assert.equal(Number(byDate.get("2031-06-09")!.minTotal), 190, "the shifted date carries the offer price");
  assert.equal(Number(byDate.get("2031-06-10")!.minTotal), 200);
  for (const option of flex.dateOptions as any[]) {
    const normal = await searchOk(w.t.sub!, stayBody(option.checkIn, option.checkOut));
    assert.equal(Number(option.minTotal), minTotal(normal.results), `flex total for ${option.checkIn}`);
  }
});

test("SRCH-3.2-flex-b shifts that start in the past are left out", { skip }, async () => {
  const from = addDays(today(), -1);
  const w = await world(from, 8);
  const checkIn = addDays(today(), 1), checkOut = addDays(today(), 3);
  const flex = await searchOk(w.t.sub!, stayBody(checkIn, checkOut, { flexDays: 2 }));
  assert.deepEqual(flex.dateOptions.map((o: any) => o.checkIn), [today(), checkIn, addDays(today(), 2), addDays(today(), 3)],
    "only today-or-later shifts are offered, including a same-day arrival");
  assert.ok(flex.dateOptions.every((o: any) => o.checkIn >= today()));
});

test("SRCH-3.2-flex-c min stay, stop sale and release are applied to each shifted date", { skip }, async () => {
  const w = await world(today(), 20);
  const checkIn = addDays(today(), 10), checkOut = addDays(today(), 12);
  await pool.query("UPDATE inventory_daily SET min_stay = 3 WHERE rate_plan_id = $1 AND stay_date = $2", [w.plan, addDays(today(), 8)]);
  await pool.query("UPDATE inventory_daily SET allotment = 0 WHERE rate_plan_id = $1 AND stay_date = $2", [w.plan, addDays(today(), 9)]);
  await pool.query("UPDATE inventory_daily SET release_days = 30 WHERE rate_plan_id = $1 AND stay_date = $2", [w.plan, addDays(today(), 11)]);

  const flex = await searchOk(w.t.sub!, stayBody(checkIn, checkOut, { flexDays: 2 }));
  const byDate = new Map<string, any>(flex.dateOptions.map((o: any) => [o.checkIn, o]));
  for (const blocked of [addDays(today(), 8), addDays(today(), 9), addDays(today(), 11)]) {
    const option = byDate.get(blocked);
    assert.ok(option, `the date ${blocked} is still listed`);
    assert.equal(option.offerCount, 0, `${blocked}: restricted shifts sell nothing`);
    assert.equal(option.minTotal, null, `${blocked}: nothing to price`);
  }
  assert.equal(byDate.get(checkIn).offerCount, 1, "the requested date is unaffected");
  assert.equal(Number(byDate.get(checkIn).minTotal), 200);
  assert.equal(byDate.get(addDays(today(), 12)).offerCount, 1);
});

test("SRCH-3.2-flex-d flexDays is validated and another tenant's inventory never appears", { skip }, async () => {
  const w = await world();
  const checkIn = "2031-06-10", checkOut = "2031-06-12";

  for (const bad of [4, -1, 1.5, "x", "2", true]) {
    const r = await searchRaw(w.t.sub!, stayBody(checkIn, checkOut, { flexDays: bad }));
    assert.equal(r.status, 400, `flexDays ${JSON.stringify(bad)} is refused`);
    assert.equal(r.body.error, "VALIDATION_FAILED");
    assert.equal(r.body.fields.flexDays, "INTEGER_0_TO_3");
  }
  const zero = await searchOk(w.t.sub!, stayBody(checkIn, checkOut, { flexDays: 0 }));
  assert.equal("dateOptions" in zero, false, "flexDays 0 keeps the old body");

  const flex = await searchOk(w.t.sub!, stayBody(checkIn, checkOut, { flexDays: 1 }));
  for (const option of flex.dateOptions) {
    assert.equal(Number(option.minTotal), 200, "only the sub agency's own 100.00 per night is priced");
    assert.equal(option.offerCount, 1);
  }
  const other = await searchOk(w.t.subB!, stayBody(checkIn, checkOut, { flexDays: 1 }));
  assert.deepEqual(other.results.map((o: any) => o.hotel.name), ["OTHER HOTEL"]);
  assert.ok(other.dateOptions.every((o: any) => Number(o.minTotal) === 20), "tenant B sees only its own 10.00 per night");
});

// SRCH-3.2-flex-q1..q4 (PERF-FLEX-2): the flex window keeps one candidate query per shift and
// loads rules + special offers once for the union of ids, without changing any price.
test("SRCH-3.2-flex-q1 flexDays 3 issues one candidates query per shift and one rules / offers load for the window", { skip }, async () => {
  const w = await world();
  const counts = { candidates: 0, rules: 0, offers: 0 };
  const orig = pool.query.bind(pool);
  pool.query = (...args: any[]) => {
    const first: any = args[0];
    const text = typeof first === "string" ? first : String(first?.name ?? "") + (first?.text ?? "");
    if (text.includes("b4b_load_candidates")) counts.candidates++;
    if (text.includes("FROM contract_nationality_rules")) counts.rules++;
    if (text.includes("FROM special_offers s WHERE")) counts.offers++;
    return orig(...args);
  };
  try {
    const flex = await searchOk(w.t.sub!, stayBody("2031-06-10", "2031-06-12", { flexDays: 3 }));
    assert.equal(flex.dateOptions.length, 7, "the requested date plus six shifts");
    assert.equal(counts.candidates, 7, "requested dates + 6 shifts, one candidate query each");
    assert.equal(counts.rules, 2, "rules loaded once for the requested dates and once for the flex union");
    assert.equal(counts.offers, 2, "special offers loaded once for the requested dates and once for the flex union");
  } finally {
    pool.query = orig;
  }
});

test("SRCH-3.2-flex-q2 a special offer valid only on one shifted date still prices it, and only there", { skip }, async () => {
  const w = await world();
  const offerId = randomUUID();
  await pool.query(`INSERT INTO special_offers(id,hotel_id,type,pct,min_nights,stay_from,stay_to,sale_from,sale_to,active)
    VALUES ($1,(SELECT id FROM hotels WHERE name = 'FLEX HOTEL'),'early_booking',10,1,$2,$3,$4,$5,true)`,
    [offerId, "2031-06-08", "2031-06-09", addDays(today(), -1), addDays(today(), 1)]);
  const flex = await searchOk(w.t.sub!, stayBody("2031-06-10", "2031-06-12", { flexDays: 3 }));
  const byDate = new Map<string, any>(flex.dateOptions.map((o: any) => [o.checkIn, o]));
  assert.equal(Number(byDate.get("2031-06-08")!.minTotal), 180, "the stay fully inside the offer window is discounted");
  for (const checkIn of ["2031-06-07", "2031-06-09", "2031-06-10", "2031-06-11", "2031-06-12", "2031-06-13"]) {
    const normal = await searchOk(w.t.sub!, stayBody(checkIn, addDays(checkIn, 2)));
    assert.equal(Number(byDate.get(checkIn)!.minTotal), minTotal(normal.results), `flex total for ${checkIn}`);
    assert.equal(byDate.get(checkIn)!.offerCount, normal.results.length, `flex offer count for ${checkIn}`);
  }
});

test("SRCH-3.2-flex-q3 a hotel that only has candidates on one shift still gets its offer from the union load", { skip }, async () => {
  const w = await world();
  // Allotment exists only for the 2031-06-11 and 2031-06-12 nights, so only the 06-11 shift sees the hotel.
  await pool.query("UPDATE inventory_daily SET allotment = 0 WHERE rate_plan_id = $1 AND stay_date NOT IN ('2031-06-11','2031-06-12')", [w.plan]);
  await pool.query(`INSERT INTO special_offers(id,hotel_id,type,pct,min_nights,stay_from,stay_to,sale_from,sale_to,active)
    VALUES ($1,(SELECT id FROM hotels WHERE name = 'FLEX HOTEL'),'early_booking',10,1,'2031-06-11','2031-06-12',$2,$3,true)`,
    [randomUUID(), addDays(today(), -1), addDays(today(), 1)]);
  const flex = await searchOk(w.t.sub!, stayBody("2031-06-10", "2031-06-12", { flexDays: 3 }));
  const byDate = new Map<string, any>(flex.dateOptions.map((o: any) => [o.checkIn, o]));
  assert.equal(byDate.get("2031-06-11")!.offerCount, 1, "the shift whose rows contain the hotel prices it");
  assert.equal(Number(byDate.get("2031-06-11")!.minTotal), 180, "the union-loaded offer is applied on that shift");
  for (const checkIn of ["2031-06-07", "2031-06-08", "2031-06-09", "2031-06-12", "2031-06-13"]) {
    assert.equal(byDate.get(checkIn)!.offerCount, 0, `${checkIn}: no allotment, no offers`);
    assert.equal(byDate.get(checkIn)!.minTotal, null);
  }
});

test("SRCH-3.2-flex-q4 per-shift stay restrictions still apply with the shared rules and offers", { skip }, async () => {
  const w = await world();
  await pool.query("UPDATE inventory_daily SET min_stay = 3 WHERE rate_plan_id = $1 AND stay_date = '2031-06-09'", [w.plan]);
  await pool.query("UPDATE inventory_daily SET allotment = 0 WHERE rate_plan_id = $1 AND stay_date = '2031-06-12'", [w.plan]);
  const flex = await searchOk(w.t.sub!, stayBody("2031-06-10", "2031-06-12", { flexDays: 3 }));
  const byDate = new Map<string, any>(flex.dateOptions.map((o: any) => [o.checkIn, o]));
  assert.equal(byDate.get("2031-06-09")!.offerCount, 0, "min stay on the arrival night blocks that shift");
  assert.equal(byDate.get("2031-06-12")!.offerCount, 0, "no allotment on the arrival night blocks that shift");
  for (const option of flex.dateOptions as any[]) {
    const normal = await searchOk(w.t.sub!, stayBody(option.checkIn, option.checkOut));
    assert.equal(option.offerCount, normal.results.length, `offer count for ${option.checkIn}`);
    if (normal.results.length === 0) assert.equal(option.minTotal, null, `cheapest total for ${option.checkIn}`);
    else assert.equal(Number(option.minTotal), minTotal(normal.results), `cheapest total for ${option.checkIn}`);
  }
});
