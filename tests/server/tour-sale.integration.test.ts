// TOUR-1 part 2 (S1.29 §2/§3, S1-303..307, S1-311): tour search, sale, capacity, cancellation.
// Rules under test:
//  - S1-303: search shows own-DMC tours plus cross-DMC tours a distribution rule allows; hidden when
//            the tour is closed, the departure is full, or the date is not an operating day.
//  - S1-304: the price is signed with the shared quote token; a re-priced or edited quote is refused.
//  - S1-305: capacity is held atomically, so concurrent sales never oversell; a cancellation releases it.
//  - S1-306: departures and sale windows are owner-only.
//  - S1-307/311: child bands price children, and `specialOffer` reaches only the owner's own DMC.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "tour-sale-integration-secret-at-least-32";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;
const PW = "integration-password-1";
const H = (token: string, extra: Record<string, string> = {}) => ({ authorization: "Bearer " + token, "content-type": "application/json", ...extra });
async function request(method: string, path: string, token: string, body?: unknown, extra: Record<string, string> = {}) {
  const r = await fetch(base + path, { method, headers: H(token, extra), body: body === undefined ? undefined : JSON.stringify(body) });
  const type = r.headers.get("content-type") ?? "";
  return { status: r.status, body: type.includes("json") ? await r.json() as any : null };
}
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword, issueSession } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });
beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE tours, tour_periods, tour_pickups, tour_cancellation_terms, tour_departures,
    tour_bookings, bookings, booking_price_snapshots, booking_status_history, booking_guests, idempotency_keys,
    agencies, users, hotels, packages, package_modules, agency_module_toggles, marketplace_distribution_rules,
    audit_logs CASCADE`);
});

interface World { dmc: string; other: string; sub: string; otherSub: string; noTour: string; hotel: string; t: Record<string, string> }

async function seed(): Promise<World> {
  const id = () => randomUUID();
  const w: World = { dmc: id(), other: id(), sub: id(), otherSub: id(), noTour: id(), hotel: id(), t: {} };
  await pool.query("INSERT INTO department_permissions(role,module) VALUES('sub_agency','tour'),('master_agency','tour') ON CONFLICT DO NOTHING");
  const pkg = id();
  await pool.query("INSERT INTO packages(id,name) VALUES($1,'Tour package')", [pkg]);
  await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'tour',true)", [pkg]);
  await pool.query(
    `INSERT INTO agencies(id,name,type,contract_services,package_id,parent_agency_id,marketplace_markup_percent) VALUES
       ($1,'Tour DMC','master','{tour}',$6,NULL,20),
       ($2,'Other DMC','master','{tour}',$6,NULL,20),
       ($3,'Sub of DMC','sub','{tour}',$6,$1,0),
       ($4,'Sub of Other','sub','{tour}',$6,$2,0),
       ($5,'No-Tour agency','sub','{hotel}',$6,$1,0)`,
    [w.dmc, w.other, w.sub, w.otherSub, w.noTour, pkg]);
  await pool.query("INSERT INTO agency_module_toggles(agency_id,module,enabled) VALUES ($1,'tour',true),($2,'tour',true),($3,'tour',true),($4,'tour',true)",
    [w.dmc, w.other, w.sub, w.otherSub]);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'Pickup Hotel','Antalya','active')", [w.hotel, w.dmc]);
  for (const [key, agencyId, role] of [["dmc", w.dmc, "master_agency"], ["other", w.other, "master_agency"],
    ["sub", w.sub, "sub_agency"], ["otherSub", w.otherSub, "sub_agency"], ["noTour", w.noTour, "sub_agency"],
    ["admin", null, "system_admin"]] as const) {
    const userId = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,$4,$5)",
      [userId, `tour-sale-${key}@test.local`, hashPassword(PW), role, agencyId]);
    w.t[key] = issueSession({ sub: userId, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  }
  return w;
}

/** One tour, owner `owner`, open, one departure per given date, all days operating. */
async function tour(owner: string, dates: string[], opts: { capacity?: number; adult?: number;
  pickupRegion?: string; specialOffer?: boolean; saleOpen?: boolean } = {}) {
  const id = () => randomUUID();
  const tourId = id();
  await pool.query(
    `INSERT INTO tours(id,owner_agency_id,name,region,kind,duration_minutes,operating_days,languages,min_pax,max_pax,
                       special_offer,active,sale_open)
     VALUES($1,$2,'Old Town Walk','Antalya','half_day',180,'{1,2,3,4,5,6,7}','{TR,EN}',2,20,$3,true,$4)`,
    [tourId, owner, opts.specialOffer === true, opts.saleOpen !== false]);
  await pool.query(
    `INSERT INTO tour_periods(tour_id,from_date,to_date,currency,adult_price,infant_price,child_bands)
     VALUES($1,current_date - 30,current_date + 400,'EUR',$2,0,'[{"minAge":4,"maxAge":11,"price":22}]')`,
    [tourId, opts.adult ?? 45]);
  await pool.query("INSERT INTO tour_pickups(tour_id,hotel_id,region,pickup_time) VALUES($1,NULL,$2,'08:30')",
    [tourId, opts.pickupRegion ?? "Antalya"]);
  await pool.query("INSERT INTO tour_cancellation_terms(tour_id,days_before,fee_percent) VALUES($1,60,0),($1,2,50)", [tourId]);
  const departures: string[] = [];
  for (const d of dates) {
    const r = await pool.query("INSERT INTO tour_departures(tour_id,depart_date,capacity) VALUES($1,$2::date,$3) RETURNING id",
      [tourId, d, opts.capacity ?? 10]);
    departures.push(r.rows[0].id);
  }
  return { tourId, departures };
}

const search = (token: string, body: Record<string, unknown>) => request("POST", "/api/agency/tours/search", token, body);
const book = (token: string, quoteId: string, guest: Record<string, unknown> = { firstName: "Ada", lastName: "Lovelace" }, key = randomUUID()) =>
  request("POST", "/api/agency/tour-bookings", token, { quoteId, guest }, { "Idempotency-Key": key });

test("S1-303a search shows the own-DMC tour only, and hides another DMC's tour without a rule", async () => {
  if (skip) return;
  const w = await seed();
  const d = day(7);
  await tour(w.dmc, [d]);
  await tour(w.other, [d]);
  const r = await search(w.t.sub, { date: d, adults: 2 });
  assert.equal(r.status, 200);
  assert.equal(r.body.results.length, 1);
  assert.equal(r.body.results[0].name, "Old Town Walk");
  assert.ok(r.body.results[0].quoteId, "each offer carries a signed quote");
});

test("S1-303b a distribution rule opens another DMC's tour with platform margin before buyer markup", async () => {
  if (skip) return;
  const w = await seed();
  const d = day(7);
  await tour(w.other, [d]);
  await pool.query(
    `INSERT INTO marketplace_distribution_rules(seller_agency_id,buyer_agency_id,effect,platform_margin_percent,active)
     VALUES($1,$2,'allow',10,true)`, [w.other, w.dmc]);
  const own = await search(w.t.sub, { date: d, adults: 2 });
  assert.equal(own.body.results.length, 1, "the rule is per buyer DMC");
  assert.equal(own.body.results[0].price.net, 9000, "two adults at 45.00");
  assert.equal(own.body.results[0].price.platformMargin, 900, "10% platform margin");
  assert.equal(own.body.results[0].price.buyerMarkup, 1980, "20% DMC markup on the 99.00 cost");
  assert.equal(own.body.results[0].price.total, 11880, "sequential chain, not 30% added");
  const otherSub = await search(w.t.otherSub, { date: d, adults: 2 });
  assert.equal(otherSub.body.results[0].price.platformMargin, 0, "inside one DMC there is no platform margin");
});

test("S1-303c a full departure and a closed tour are not offered", async () => {
  if (skip) return;
  const w = await seed();
  const d = day(7);
  const full = await tour(w.dmc, [d], { capacity: 1 });
  await pool.query("UPDATE tour_departures SET booked = 1 WHERE id = $1", [full.departures[0]]);
  const closed = await tour(w.dmc, [d], { saleOpen: false });
  await pool.query("UPDATE tours SET sale_open = false WHERE id = $1", [closed.tourId]);
  const r = await search(w.t.sub, { date: d, adults: 2 });
  assert.equal(r.status, 200);
  assert.equal(r.body.results.length, 0);
});

test("S1-303d a date the tour does not operate is not offered", async () => {
  if (skip) return;
  const w = await seed();
  const d = day(7);
  const { tourId } = await tour(w.dmc, [d]);
  await pool.query("UPDATE tours SET operating_days = ARRAY[extract(isodow from $2::date)::int % 7 + 1] WHERE id = $1", [tourId, d]);
  const r = await search(w.t.sub, { date: d, adults: 2 });
  assert.equal(r.body.results.length, 0);
});

test("S1-303e a sub-agency without the Tour module is refused, never silently empty", async () => {
  if (skip) return;
  const w = await seed();
  const d = day(7);
  await tour(w.dmc, [d]);
  const r = await search(w.t.noTour, { date: d, adults: 2 });
  assert.equal(r.status, 403);
  assert.equal(r.body.error, "TOUR_NOT_ENABLED");
});

test("S1-303f a child is priced from the uploader's band and an unbounded age is refused", async () => {
  if (skip) return;
  const w = await seed();
  const d = day(7);
  await tour(w.dmc, [d]);
  const ok = await search(w.t.sub, { date: d, adults: 2, childAges: [8] });
  assert.equal(ok.body.results[0].price.net, 11200, "90.00 adults + 22.00 child");
  const bad = await search(w.t.sub, { date: d, adults: 2, childAges: [15] });
  assert.equal(bad.status, 409);
  assert.equal(bad.body.error, "CHILD_AGE_OUT_OF_RANGE");
});

test("S1-304a booking writes a kind='tour' row with its facts, snapshot and held capacity", async () => {
  if (skip) return;
  const w = await seed();
  const d = day(7);
  const { tourId, departures } = await tour(w.dmc, [d], { pickupRegion: "Antalya" });
  const res = await search(w.t.sub, { date: d, adults: 2, childAges: [8], region: "Antalya" });
  const offer = res.body.results[0];
  const r = await book(w.t.sub, offer.quoteId);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.total, "134.40", "112.00 net + 20% DMC markup");
  const b = (await pool.query("SELECT kind, status, total::text AS total, currency, adults FROM bookings WHERE id = $1", [r.body.bookingId])).rows[0];
  assert.deepEqual(b, { kind: "tour", status: "pending", total: "134.40", currency: "EUR", adults: 2 });
  const tb = (await pool.query("SELECT tour_id, departure_id, tour_date::text AS date, pax_adult, pickup_region FROM tour_bookings WHERE booking_id = $1", [r.body.bookingId])).rows[0];
  assert.equal(tb.tour_id, tourId);
  assert.equal(tb.departure_id, departures[0]);
  assert.equal(tb.date, d);
  assert.equal(tb.pickup_region, "Antalya");
  const snap = (await pool.query("SELECT contract_code, total::text AS total, eur_per_unit::text AS rate, tour_booking_id FROM booking_price_snapshots WHERE booking_id = $1", [r.body.bookingId])).rows[0];
  assert.equal(snap.contract_code, "TOUR");
  assert.equal(snap.total, "134.40");
  assert.equal(snap.tour_booking_id, r.body.bookingId);
  const dep = (await pool.query("SELECT booked FROM tour_departures WHERE id = $1", [departures[0]])).rows[0];
  assert.equal(Number(dep.booked), 3, "seats are held by the sale");
});

test("S1-304b a tampered quote is refused and no booking is written", async () => {
  if (skip) return;
  const w = await seed();
  const d = day(7);
  await tour(w.dmc, [d]);
  const res = await search(w.t.sub, { date: d, adults: 2 });
  const quote = res.body.results[0].quoteId as string;
  const parts = quote.split(".");
  const tampered = [parts[0], parts[1], parts[2].slice(0, -4) + "AAAA", parts[3]].join(".");
  const r = await book(w.t.sub, tampered);
  assert.equal(r.status, 400);
  assert.equal(r.body.error, "INVALID_QUOTE");
  assert.equal(Number((await pool.query("SELECT count(*) FROM bookings")).rows[0].count), 0);
});

test("S1-304c a quote from another agency is refused", async () => {
  if (skip) return;
  const w = await seed();
  const d = day(7);
  await tour(w.dmc, [d]);
  const res = await search(w.t.otherSub, { date: d, adults: 2 });
  assert.equal(res.body.results.length, 0, "no rule, so no offer");
  const own = await search(w.t.sub, { date: d, adults: 2 });
  const r = await book(w.t.otherSub, own.body.results[0].quoteId);
  assert.equal(r.status, 403);
  assert.equal(r.body.error, "QUOTE_AGENCY_MISMATCH");
});

test("S1-304d the same Idempotency-Key replays one booking", async () => {
  if (skip) return;
  const w = await seed();
  const d = day(7);
  await tour(w.dmc, [d]);
  const res = await search(w.t.sub, { date: d, adults: 2 });
  const key = randomUUID();
  const first = await book(w.t.sub, res.body.results[0].quoteId, undefined, key);
  const second = await book(w.t.sub, res.body.results[0].quoteId, undefined, key);
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  assert.equal(second.body.bookingId, first.body.bookingId);
  assert.equal(Number((await pool.query("SELECT count(*) FROM bookings")).rows[0].count), 1);
});

test("S1-305a two concurrent sales cannot oversell the last seats", async () => {
  if (skip) return;
  const w = await seed();
  const d = day(7);
  const { departures } = await tour(w.dmc, [d], { capacity: 4 });
  const res = await search(w.t.sub, { date: d, adults: 2 });
  const quote = res.body.results[0].quoteId;
  const results = await Promise.all(Array.from({ length: 8 }, () => book(w.t.sub, quote)));
  const won = results.filter((r) => r.status === 201).length;
  const refused = results.filter((r) => r.status === 409).length;
  assert.equal(won, 2, "two sales of two seats fit the four seats");
  assert.equal(refused, 6, JSON.stringify(results.map((r) => [r.status, r.body?.error])));
  const dep = (await pool.query("SELECT booked FROM tour_departures WHERE id = $1", [departures[0]])).rows[0];
  assert.equal(Number(dep.booked), 4, "every seat is sold once, never twice");
});

test("S1-305b a cancellation releases the seats and charges the uploader's fee", async () => {
  if (skip) return;
  const w = await seed();
  const d = day(2);
  const { departures } = await tour(w.dmc, [d]);
  const res = await search(w.t.sub, { date: d, adults: 2 });
  const booked = await book(w.t.sub, res.body.results[0].quoteId);
  const r = await request("POST", `/api/agency/tour-bookings/${booked.body.bookingId}/cancel`, w.t.sub);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.status, "cancelled");
  assert.equal(r.body.feePercent, 50, "two days before departure is inside the 2-day term");
  assert.equal(r.body.fee, "54.00", "50% of 108.00");
  const dep = (await pool.query("SELECT booked FROM tour_departures WHERE id = $1", [departures[0]])).rows[0];
  assert.equal(Number(dep.booked), 0, "capacity is returned");
  const again = await request("POST", `/api/agency/tour-bookings/${booked.body.bookingId}/cancel`, w.t.sub);
  assert.equal(again.status, 409, "a cancelled booking cannot be cancelled twice");
});

test("S1-305c cancelling an approved tour booking posts the uploader's fee to the ledger", async () => {
  if (skip) return;
  const w = await seed();
  const d = day(2);
  await tour(w.dmc, [d]);
  const offer = (await search(w.t.sub, { date: d, adults: 2 })).body.results[0];
  const booked = await book(w.t.sub, offer.quoteId);
  await approve(w, booked.body.bookingId);
  const r = await request("POST", `/api/agency/tour-bookings/${booked.body.bookingId}/cancel`, w.t.sub);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.fee, "54.00", "50% of 108.00");
  const penalty = (await pool.query(
    `SELECT e.book_owner_id, l.party_kind, l.party_agency_id, l.debit::numeric(14,2)::text AS debit, l.credit::numeric(14,2)::text AS credit
       FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id
      WHERE e.booking_id = $1 AND e.kind = 'booking_cancel_penalty' ORDER BY l.id`, [booked.body.bookingId])).rows;
  assert.deepEqual(penalty, [
    { book_owner_id: w.dmc, party_kind: "sub", party_agency_id: w.sub, debit: "54.00", credit: "0.00" },
    { book_owner_id: w.dmc, party_kind: "dmc", party_agency_id: w.dmc, debit: "0.00", credit: "54.00" }],
  "an own sale charges the sub in the seller's book");
});

test("S1-305d a 0-minor-unit currency charges the cancel fee from the minor amount (JPY)", async () => {
  if (skip) return;
  const w = await seed();
  const d = day(2);
  await tour(w.dmc, [d]);
  const offer = (await search(w.t.sub, { date: d, adults: 2 })).body.results[0];
  const booked = await book(w.t.sub, offer.quoteId);
  await approve(w, booked.body.bookingId);
  // JPY has no minor unit: 10,800 yen is 10,800 minor units, not 1,080,000.
  await pool.query("UPDATE bookings SET currency = 'JPY', total = 10800 WHERE id = $1", [booked.body.bookingId]);
  await pool.query("UPDATE tour_bookings SET currency = 'JPY', minor_units = 0 WHERE booking_id = $1", [booked.body.bookingId]);
  const r = await request("POST", `/api/agency/tour-bookings/${booked.body.bookingId}/cancel`, w.t.sub);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.fee, "5400", "50% of 10,800 yen");
  assert.equal(r.body.currency, "JPY");
  const penalty = (await pool.query(
    `SELECT e.book_owner_id, l.party_kind, l.party_agency_id, l.debit::numeric(14,2)::text AS debit, l.credit::numeric(14,2)::text AS credit
       FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id
      WHERE e.booking_id = $1 AND e.kind = 'booking_cancel_penalty' ORDER BY l.id`, [booked.body.bookingId])).rows;
  assert.deepEqual(penalty, [
    { book_owner_id: w.dmc, party_kind: "sub", party_agency_id: w.sub, debit: "5400.00", credit: "0.00" },
    { book_owner_id: w.dmc, party_kind: "dmc", party_agency_id: w.dmc, debit: "0.00", credit: "5400.00" }],
  "the response and the ledger agree in yen");
});

test("S1-305e a 3-minor-unit currency charges and posts the fee with three decimals (KWD)", async () => {
  if (skip) return;
  const w = await seed();
  const d = day(2);
  await tour(w.dmc, [d]);
  const offer = (await search(w.t.sub, { date: d, adults: 2 })).body.results[0];
  const booked = await book(w.t.sub, offer.quoteId);
  await approve(w, booked.body.bookingId);
  // KWD has 1,000 fils: 10.80 KWD is 10,800 minor units and its 50% fee is 5.400, never 540.
  await pool.query("UPDATE bookings SET currency = 'KWD', total = 10.80 WHERE id = $1", [booked.body.bookingId]);
  await pool.query("UPDATE tour_bookings SET currency = 'KWD', minor_units = 3 WHERE booking_id = $1", [booked.body.bookingId]);
  const r = await request("POST", `/api/agency/tour-bookings/${booked.body.bookingId}/cancel`, w.t.sub);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.fee, "5.400", "50% of 10.800 KWD");
  assert.equal(r.body.currency, "KWD");
  const penalty = (await pool.query(
    `SELECT e.book_owner_id, l.party_kind, l.party_agency_id, l.debit::text AS debit, l.credit::text AS credit
       FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id
      WHERE e.booking_id = $1 AND e.kind = 'booking_cancel_penalty' ORDER BY l.id`, [booked.body.bookingId])).rows;
  assert.deepEqual(penalty, [
    { book_owner_id: w.dmc, party_kind: "sub", party_agency_id: w.sub, debit: "5.400", credit: "0" },
    { book_owner_id: w.dmc, party_kind: "dmc", party_agency_id: w.dmc, debit: "0", credit: "5.400" }],
  "the response and the ledger agree in fils");
});

test("S1-305f the tour net is converted with the currency exponent, never a literal 100", async () => {
  const { tourNetMinor } = await import("../../server/tour-sale");
  const row = { adult_price: "45.00", infant_price: "5.00", child_bands: [{ minAge: 2, maxAge: 11, price: "20.00" }] };
  assert.equal(tourNetMinor(row, 2, [8], 0, 2), 11000, "110.00 EUR is 11,000 cents");
  assert.equal(tourNetMinor(row, 2, [8], 0, 0), 110, "110 yen is 110 minor units");
  assert.equal(tourNetMinor(row, 2, [8], 0, 3), 110000, "110.000 KWD is 110,000 fils");
  assert.equal(tourNetMinor(row, 2, [8], 1, 0), 115, "the infant adds 5 yen, not 500");
});

test("S1-303k a party outside the tour's min and max pax is neither offered nor booked", async () => {
  if (skip) return;
  const w = await seed();
  const d = day(7);
  const { tourId } = await tour(w.dmc, [d]);
  await pool.query("UPDATE tours SET max_pax = 3 WHERE id = $1", [tourId]);
  const below = await search(w.t.sub, { date: d, adults: 1 });
  assert.equal(below.body.results.length, 0, "the tour needs two passengers at least");
  const above = await search(w.t.sub, { date: d, adults: 2, childAges: [8, 9] });
  assert.equal(above.body.results.length, 0, "four passengers exceed the maximum of three");
  const offer = (await search(w.t.sub, { date: d, adults: 2 })).body.results[0];
  await pool.query("UPDATE tours SET min_pax = 3 WHERE id = $1", [tourId]);
  const stale = await book(w.t.sub, offer.quoteId);
  assert.equal(stale.status, 409, "a quote priced for a now-closed party size is refused");
  assert.equal(stale.body.error, "TOUR_NOT_AVAILABLE");
});

test("S1-303l a calendar date that does not exist is a field error, never a database error", async () => {
  if (skip) return;
  const w = await seed();
  await tour(w.dmc, [day(7)]);
  const r = await search(w.t.sub, { date: "2027-02-30", adults: 2 });
  assert.equal(r.status, 400, JSON.stringify(r.body));
  assert.equal(r.body.error, "VALIDATION_FAILED");
  assert.equal(r.body.fields.date, "YYYY-MM-DD");
});

test("S1-306a departures are owner-only and capacity cannot drop below booked seats", async () => {
  if (skip) return;
  const w = await seed();
  const d = day(7);
  const { tourId, departures } = await tour(w.dmc, [d], { capacity: 4 });
  await pool.query("UPDATE tour_departures SET booked = 3 WHERE id = $1", [departures[0]]);
  const tooSmall = await request("POST", `/api/admin/tours/${tourId}/departures`, w.t.dmc, { date: d, capacity: 2 });
  assert.equal(tooSmall.status, 409);
  assert.equal(tooSmall.body.error, "CAPACITY_BELOW_BOOKED");
  const foreign = await request("POST", `/api/admin/tours/${tourId}/departures`, w.t.other, { date: day(8), capacity: 5 });
  assert.equal(foreign.status, 404, "another DMC cannot see the tour");
  const created = await request("POST", `/api/admin/tours/${tourId}/departures`, w.t.dmc, { date: day(8), capacity: 5 });
  assert.equal(created.status, 201);
  const list = await request("GET", `/api/admin/tours/${tourId}/departures?from=${d}`, w.t.dmc);
  assert.equal(list.status, 200);
  assert.equal(list.body.departures.length, 2);
  assert.equal(list.body.departures[1].capacity, 5);
});

test("S1-306b closing one departure hides only that date", async () => {
  if (skip) return;
  const w = await seed();
  const d1 = day(7), d2 = day(8);
  const { tourId, departures } = await tour(w.dmc, [d1, d2]);
  const r = await request("PATCH", `/api/admin/tours/${tourId}/sale`, w.t.dmc, { saleOpen: false, departureId: departures[0] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const first = await search(w.t.sub, { date: d1, adults: 2 });
  assert.equal(first.body.results.length, 0);
  const second = await search(w.t.sub, { date: d2, adults: 2 });
  assert.equal(second.body.results.length, 1);
});

test("S1-311a specialOffer reaches the owner's own DMC only", async () => {
  if (skip) return;
  const w = await seed();
  const d = day(7);
  await tour(w.other, [d], { specialOffer: true });
  await pool.query(
    `INSERT INTO marketplace_distribution_rules(seller_agency_id,buyer_agency_id,effect,platform_margin_percent,active)
     VALUES($1,$2,'allow',5,true)`, [w.other, w.dmc]);
  const inside = await search(w.t.otherSub, { date: d, adults: 2 });
  assert.equal(inside.body.results[0].specialOffer, true);
  const outside = await search(w.t.sub, { date: d, adults: 2 });
  assert.equal(outside.body.results[0].specialOffer, false, "a resold tour never leaks the seal");
});

const approve = (w: World, bookingId: string) =>
  request("PATCH", `/api/backoffice/bookings/${bookingId}/status`, w.t.admin, { status: "approved" });
const lines = async (bookingId: string) => (await pool.query(
  `SELECT e.book_owner_id, e.kind, l.party_kind, l.party_agency_id,
          l.debit::numeric(14,2)::text AS debit, l.credit::numeric(14,2)::text AS credit
     FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id
    WHERE e.booking_id = $1 ORDER BY (e.book_owner_id IS NOT NULL), l.id`, [bookingId])).rows;

test("S1-303g an own tour sold to the owner's sub-agency posts the full sale in the sub-agency book", async () => {
  if (skip) return;
  const w = await seed();
  const d = day(7);
  await tour(w.dmc, [d]);
  const offer = (await search(w.t.sub, { date: d, adults: 2 })).body.results[0];
  assert.equal(offer.price.total, 10800, "90.00 net + 20% DMC markup");
  const b = await book(w.t.sub, offer.quoteId);
  assert.equal((await lines(b.body.bookingId)).length, 0, "a pending sale posts nothing");
  const r = await approve(w, b.body.bookingId);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(await lines(b.body.bookingId), [
    { book_owner_id: w.dmc, kind: "booking", party_kind: "sub", party_agency_id: w.sub, debit: "108.00", credit: "0.00" },
    { book_owner_id: w.dmc, kind: "booking", party_kind: "dmc", party_agency_id: w.dmc, debit: "0.00", credit: "108.00" }]);
});

test("S1-303h a marketplace tour sale posts buyer cost, seller net and platform margin", async () => {
  if (skip) return;
  const w = await seed();
  const d = day(7);
  await tour(w.other, [d]);
  await pool.query(
    `INSERT INTO marketplace_distribution_rules(seller_agency_id,buyer_agency_id,effect,platform_margin_percent,active)
     VALUES($1,$2,'allow',10,true)`, [w.other, w.dmc]);
  const offer = (await search(w.t.sub, { date: d, adults: 2 })).body.results[0];
  assert.equal(offer.price.total, 11880, "90.00 net + 9.00 margin + 19.80 buyer markup");
  const b = await book(w.t.sub, offer.quoteId);
  const r = await approve(w, b.body.bookingId);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(await lines(b.body.bookingId), [
    { book_owner_id: null, kind: "booking", party_kind: "dmc", party_agency_id: w.dmc, debit: "99.00", credit: "0.00" },
    { book_owner_id: null, kind: "booking", party_kind: "dmc", party_agency_id: w.other, debit: "0.00", credit: "90.00" },
    { book_owner_id: null, kind: "booking", party_kind: "platform_revenue", party_agency_id: null, debit: "0.00", credit: "9.00" },
    { book_owner_id: w.dmc, kind: "booking", party_kind: "sub", party_agency_id: w.sub, debit: "118.80", credit: "0.00" },
    { book_owner_id: w.dmc, kind: "booking", party_kind: "dmc", party_agency_id: w.dmc, debit: "0.00", credit: "118.80" }]);
});

test("S1-303i a zero-margin cross-DMC tour sale still moves the buyer and the seller", async () => {
  if (skip) return;
  const w = await seed();
  const d = day(7);
  await tour(w.other, [d]);
  await pool.query(
    `INSERT INTO marketplace_distribution_rules(seller_agency_id,buyer_agency_id,effect,platform_margin_percent,active)
     VALUES($1,$2,'allow',0,true)`, [w.other, w.dmc]);
  const offer = (await search(w.t.sub, { date: d, adults: 2 })).body.results[0];
  assert.equal(offer.price.platformMargin, 0);
  assert.equal(offer.price.total, 10800, "90.00 net + 18.00 buyer markup");
  const b = await book(w.t.sub, offer.quoteId);
  const r = await approve(w, b.body.bookingId);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(await lines(b.body.bookingId), [
    { book_owner_id: null, kind: "booking", party_kind: "dmc", party_agency_id: w.dmc, debit: "90.00", credit: "0.00" },
    { book_owner_id: null, kind: "booking", party_kind: "dmc", party_agency_id: w.other, debit: "0.00", credit: "90.00" },
    { book_owner_id: w.dmc, kind: "booking", party_kind: "sub", party_agency_id: w.sub, debit: "108.00", credit: "0.00" },
    { book_owner_id: w.dmc, kind: "booking", party_kind: "dmc", party_agency_id: w.dmc, debit: "0.00", credit: "108.00" }]);
});

test("S1-303j a 0-minor-unit currency posts the minor amount as the major amount", async () => {
  if (skip) return;
  const w = await seed();
  const d = day(7);
  await tour(w.other, [d]);
  await pool.query(
    `INSERT INTO marketplace_distribution_rules(seller_agency_id,buyer_agency_id,effect,platform_margin_percent,active)
     VALUES($1,$2,'allow',0,true)`, [w.other, w.dmc]);
  const offer = (await search(w.t.sub, { date: d, adults: 2 })).body.results[0];
  const b = await book(w.t.sub, offer.quoteId);
  assert.equal(b.status, 201, JSON.stringify(b.body));
  // JPY has no minor unit: the same sale snapshotted in yen must post 9000, not 90.00.
  await pool.query("UPDATE bookings SET currency = 'JPY', total = 10800 WHERE id = $1", [b.body.bookingId]);
  await pool.query(`UPDATE tour_bookings SET currency = 'JPY', minor_units = 0, net_minor = 9000,
                      platform_margin_minor = 0, buyer_markup_minor = 1800 WHERE booking_id = $1`, [b.body.bookingId]);
  const r = await approve(w, b.body.bookingId);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(await lines(b.body.bookingId), [
    { book_owner_id: null, kind: "booking", party_kind: "dmc", party_agency_id: w.dmc, debit: "9000.00", credit: "0.00" },
    { book_owner_id: null, kind: "booking", party_kind: "dmc", party_agency_id: w.other, debit: "0.00", credit: "9000.00" },
    { book_owner_id: w.dmc, kind: "booking", party_kind: "sub", party_agency_id: w.sub, debit: "10800.00", credit: "0.00" },
    { book_owner_id: w.dmc, kind: "booking", party_kind: "dmc", party_agency_id: w.dmc, debit: "0.00", credit: "10800.00" }]);
});
