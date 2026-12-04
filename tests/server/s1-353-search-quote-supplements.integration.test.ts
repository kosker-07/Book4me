// S1-353: Search/quote pricing with compulsory event supplements
// Required: DATABASE_URL pointing to a THROWAWAY database.
import test, { before, after, beforeEach, describe } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "search-quote-supplements-integration-secret-at-least-32";

let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;

async function call(method: string, path: string, token?: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await res.text();
  let json: any = null;
  try { json = raw ? JSON.parse(raw) : null; } catch { /* non-JSON */ }
  return { status: res.status, body: json, raw };
}

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword, issueSession } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });

interface World {
  dmc: string; sub: string; platformOwner: string;
  t: Record<"admin" | "master" | "sub", string>;
}
let w: World;

// Use future dates (year 2030) to avoid "MUST_NOT_BE_IN_PAST" validation
const STAY = { checkIn: "2030-12-30", checkOut: "2031-01-02", rooms: 1, adults: 2, children: 1, childAges: [5], roomOccupancies: [{ adults: 2, children: 1, childAges: [5] }], nationalities: ["TR"] };
const GUEST = { firstName: "Ali", lastName: "Veli", adults: 2, children: 1, childAges: [5], email: "ali@example.com", phone: "+90 555 111 22 33", nationality: "TR" };
const OTHER_GUESTS = [{ firstName: "Ayşe", lastName: "Veli", type: "adult", nationality: "TR" }, { firstName: "Can", lastName: "Veli", type: "child", age: 5, nationality: "TR" }];

async function search(token: string, overrides: object = {}) {
  return call("POST", "/api/agency/searches", token, { ...STAY, ...overrides });
}
async function book(token: string, quoteId: string, key = randomUUID(), body: object = {}) {
  return call("POST", "/api/agency/bookings", token, { quoteId, guest: GUEST, otherGuests: OTHER_GUESTS, operationNote: "Test", ...body }, { "Idempotency-Key": key });
}
async function bookDraft(token: string, quoteId: string, key = randomUUID(), body: object = {}) {
  return call("POST", "/api/agency/bookings", token, { quoteId, guest: GUEST, otherGuests: OTHER_GUESTS, operationNote: "Test", draft: true, ...body }, { "Idempotency-Key": key });
}

beforeEach(async () => {
  if (skip) return;
  await pool.query("TRUNCATE event_supplements, bookings, booking_price_snapshots, inventory_daily, agencies, users, hotels, rooms, rate_plans, agency_hotel_sales, audit_logs, fx_rates CASCADE");
  
  const dmc = randomUUID(), sub = randomUUID(), platformOwner = randomUUID();
  await pool.query(
    `INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'Event DMC','master',NULL),($2,'Event Agency','sub',$1)`,
    [dmc, sub]);
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id,is_platform_owner) VALUES ($1,'BED4BOOK','master',NULL,true)", [platformOwner]);
  const t = {} as World["t"];
  for (const [key, role, agency] of [["admin", "system_admin", null], ["master", "master_agency", dmc], ["sub", "sub_agency", sub]] as const) {
    const uid = randomUUID();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [uid, `ev-${key}@test.local`, hashPassword("integration-password-1"), role, agency]);
    t[key] = issueSession({ sub: uid, role, agencyId: agency, ver: 0 }, process.env.SESSION_SECRET!);
  }
  w = { dmc, sub, platformOwner, t };

  // Setup hotel, room, rate plan with inventory covering the stay
  const hotel = randomUUID(), room = randomUUID(), plan = randomUUID();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Event Hotel','Antalya','active')", [hotel, w.dmc]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,'Double',2,2)", [room, hotel]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
    [plan, room, JSON.stringify({}), JSON.stringify({})]);
  // 4 nights: 2030-12-30, 31, 2031-01-01, 2031-01-02 (check-out is 2031-01-02, exclusive)
  // Use ON CONFLICT DO NOTHING to avoid duplicate key errors
  const dates = ["2030-12-30", "2030-12-31", "2031-01-01", "2031-01-02"];
  for (const date of dates) {
    await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100.00,5) ON CONFLICT (rate_plan_id, stay_date) DO NOTHING", [plan, date]);
  }
  await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES ($1,$2,$3,'percent',10)", [w.sub, hotel, plan]);
});

describe("S1-353: Search applies compulsory event supplements to price chain", () => {
  test("compulsory gala dinner on 2030-12-31 adds per-person price for adults and children", async () => {
    // Create compulsory supplement for 2030-12-31
    await pool.query(
      `INSERT INTO event_supplements(hotel_id, name, event_date, is_compulsory, adult_price, child_prices, board_basis)
       SELECT id, 'New Year Gala Dinner', '2030-12-31'::date, true, 150.00, '{"0_5": 0, "6_11": 75.00, "12_17": 112.50}'::jsonb, '{}'
       FROM hotels WHERE owner_agency_id = $1`, [w.dmc]);

    // Search for stay covering 2030-12-31 (3 nights: 2030-12-30, 31, 2031-01-01)
    const s = await search(w.t.sub);
    assert.equal(s.status, 200, s.raw);
    assert.ok(s.body.results.length > 0);

    // The winner should have the supplement included in the price
    const winner = s.body.results[0];
    assert.ok(winner.quoteId);

    // Total should include: 3 nights × (100 * 1.1) = 330 base + supplement for 1 night
    // Supplement: 2 adults × 150 = 300, 1 child age 5 (0_5 band = 0) = 0 → total 300
    // Supplement flows through the pricing chain (+10% markup): 300 × 1.1 = 330
    // Expected total: 330 + 330 = 660
    const expectedTotal = 3 * 110 + 330; // 330 + 330 = 660
    // The quote total is in contract currency minor units
    // We verify by checking the booking can be made with this quote
    const b = await book(w.t.sub, winner.quoteId);
    assert.equal(b.status, 201, b.raw);
    assert.equal(parseFloat(b.body.total), expectedTotal);
  });

  test("supplement applies only to nights within event date range", async () => {
    // Create compulsory supplement for 2030-12-31 only
    await pool.query(
      `INSERT INTO event_supplements(hotel_id, name, event_date, is_compulsory, adult_price, child_prices, board_basis)
       SELECT id, 'One Night Gala', '2030-12-31'::date, true, 100.00, '{"0_5": 0, "6_11": 50.00}'::jsonb, '{}'
       FROM hotels WHERE owner_agency_id = $1`, [w.dmc]);

    const s = await search(w.t.sub);
    assert.equal(s.status, 200, s.raw);
    const winner = s.body.results[0];

    // Stay is 3 nights, supplement on 1 night (2030-12-31)
    // 3 nights base: 3 × 110 = 330
    // Supplement: 2 adults × 100 = 200, child age 5 = 0
    // Supplement through chain (+10%): 200 × 1.1 = 220
    // Total: 550
    const b = await book(w.t.sub, winner.quoteId);
    assert.equal(b.status, 201, b.raw);
    assert.equal(parseFloat(b.body.total), 550);
  });

  test("multi-day event supplement applies to all nights in range", async () => {
    // Create multi-day supplement 2030-12-31 to 2031-01-01 (2 nights)
    await pool.query(
      `INSERT INTO event_supplements(hotel_id, name, event_date, event_date_to, is_compulsory, adult_price, child_prices, board_basis)
       SELECT id, 'Festival Days', '2030-12-31'::date, '2031-01-01'::date, true, 50.00, '{"0_5": 0, "6_11": 25.00}'::jsonb, '{}'
       FROM hotels WHERE owner_agency_id = $1`, [w.dmc]);

    const s = await search(w.t.sub);
    assert.equal(s.status, 200, s.raw);
    const winner = s.body.results[0];

    // 3 nights base: 330
    // Supplement: 2 nights (2030-12-31, 2031-01-01) × (2 adults × 50 + child age 5 = 0) = 2 × 100 = 200
    // Supplement through chain (+10%): 200 × 1.1 = 220
    // Total: 550
    const b = await book(w.t.sub, winner.quoteId);
    assert.equal(b.status, 201, b.raw);
    assert.equal(parseFloat(b.body.total), 550);
  });

  test("optional supplement is NOT applied in search (only compulsory)", async () => {
    // Create OPTIONAL supplement
    await pool.query(
      `INSERT INTO event_supplements(hotel_id, name, event_date, is_compulsory, adult_price, child_prices, board_basis)
       SELECT id, 'Optional Gala', '2030-12-31'::date, false, 200.00, '{"0_5": 0}'::jsonb, '{}'
       FROM hotels WHERE owner_agency_id = $1`, [w.dmc]);

    const s = await search(w.t.sub);
    assert.equal(s.status, 200, s.raw);
    const winner = s.body.results[0];

    // Optional supplements should NOT be in the search/quote price
    // 3 nights base: 330
    const b = await book(w.t.sub, winner.quoteId);
    assert.equal(b.status, 201, b.raw);
    assert.equal(parseFloat(b.body.total), 330);
  });

  test("child age bands: 6-year-old pays child price, 12-year-old pays teen price", async () => {
    // Create supplement with age bands
    await pool.query(
      `INSERT INTO event_supplements(hotel_id, name, event_date, is_compulsory, adult_price, child_prices, board_basis)
       SELECT id, 'Age Band Test', '2030-12-31'::date, true, 100.00, '{"0_5": 0, "6_11": 50.00, "12_17": 75.00}'::jsonb, '{}'
       FROM hotels WHERE owner_agency_id = $1`, [w.dmc]);

    // Search with children ages 6 and 12
    const s = await search(w.t.sub, {
      children: 2, childAges: [6, 12],
      roomOccupancies: [{ adults: 2, children: 2, childAges: [6, 12] }]
    });
    assert.equal(s.status, 200, s.raw);
    const winner = s.body.results[0];

    const b = await book(w.t.sub, winner.quoteId, randomUUID(), {
      guest: { ...GUEST, children: 2, childAges: [6, 12] },
      otherGuests: [
        { firstName: "Ayşe", lastName: "Veli", type: "adult", nationality: "TR" },
        { firstName: "Can", lastName: "Veli", type: "child", age: 6, nationality: "TR" },
        { firstName: "Deniz", lastName: "Veli", type: "child", age: 12, nationality: "TR" }
      ]
    });
    assert.equal(b.status, 201, b.raw);
    // Base: 330 (3 nights)
    // Supplement: 2 adults × 100 = 200, child age 6 = 50, child age 12 = 75 → 325
    // Supplement through chain (+10%): 325 × 1.1 = 357.5
    // Total: 687.5
    assert.equal(parseFloat(b.body.total), 687.5);
  });

  test("boardBasis filter: supplement only applies when board matches", async () => {
    // Create supplement that only applies to HB
    await pool.query(
      `INSERT INTO event_supplements(hotel_id, name, event_date, is_compulsory, adult_price, child_prices, board_basis)
       SELECT id, 'HB Only Gala', '2030-12-31'::date, true, 100.00, '{}'::jsonb, ARRAY['HB']
       FROM hotels WHERE owner_agency_id = $1`, [w.dmc]);

    // Search with BB board (rate plan is BB) - supplement should NOT apply
    const s = await search(w.t.sub);
    assert.equal(s.status, 200, s.raw);
    const winner = s.body.results[0];

    const b = await book(w.t.sub, winner.quoteId);
    assert.equal(b.status, 201, b.raw);
    assert.equal(parseFloat(b.body.total), 330); // No supplement
  });
});

describe("S1-353: Quote signing includes supplement-inflated total", () => {
  test("quote totalMinor includes compulsory supplements", async () => {
    await pool.query(
      `INSERT INTO event_supplements(hotel_id, name, event_date, is_compulsory, adult_price, child_prices, board_basis)
       SELECT id, 'Quote Test Gala', '2030-12-31'::date, true, 100.00, '{"0_5": 0}'::jsonb, '{}'
       FROM hotels WHERE owner_agency_id = $1`, [w.dmc]);

    const s = await search(w.t.sub);
    assert.equal(s.status, 200, s.raw);
    const winner = s.body.results[0];

    // Verify the quote can be verified and contains the right total
    const { verifyQuote } = await import("../../server/quotes");
    const checked = verifyQuote(winner.quoteId, process.env.SESSION_SECRET!);
    assert.equal(checked.ok, true);
    if (checked.ok) {
      // totalMinor should be in minor units (cents for EUR)
      // Expected: 330 EUR base = 33000 cents + supplement 200 × 1.1 = 22000 cents → 55000 cents
      assert.equal(checked.quote.totalMinor, 55000);
      assert.equal(checked.quote.currency, "EUR");
      assert.equal(checked.quote.minorUnits, 2);
    }
  });
});

describe("S1-353: Flex days pricing also applies supplements", () => {
  test("flex options show the exact payable total only when the event night is inside the stay", async () => {
    // Keep every shifted stay sellable, including negative controls on both sides of the gala.
    await pool.query(
      `INSERT INTO inventory_daily(rate_plan_id, stay_date, price, allotment)
       SELECT rp.id, d::date, 100.00, 5
         FROM rate_plans rp JOIN rooms r ON r.id = rp.room_id JOIN hotels h ON h.id = r.hotel_id
         CROSS JOIN generate_series('2030-12-28'::timestamp, '2031-01-03'::timestamp, '1 day') AS d
        WHERE h.owner_agency_id = $1 ON CONFLICT (rate_plan_id, stay_date) DO NOTHING`, [w.dmc]);
    await pool.query(
      `INSERT INTO event_supplements(hotel_id, name, event_date, is_compulsory, adult_price, child_prices, board_basis)
       SELECT id, 'Flex Gala', '2030-12-31'::date, true, 100.00, '{"0_5": 0}'::jsonb, '{}'
       FROM hotels WHERE owner_agency_id = $1`, [w.dmc]);

    const s = await search(w.t.sub, { flexDays: 2 });
    assert.equal(s.status, 200, s.raw);
    assert.ok(Array.isArray(s.body.dateOptions));
    // 3 nights × 100 EUR + 10% markup = 330 EUR; 2 adults × 100 EUR gala + 10% = 220 EUR.
    const stays = [
      ["2030-12-28", "2030-12-31", 330, 33000], // event night is the exclusive checkout
      ["2030-12-29", "2031-01-01", 550, 55000],
      ["2030-12-30", "2031-01-02", 550, 55000],
      ["2030-12-31", "2031-01-03", 550, 55000], // event night is the inclusive check-in
      ["2031-01-01", "2031-01-04", 330, 33000],
    ] as const;
    assert.deepEqual(s.body.dateOptions.map((d: any) => ({
      checkIn: d.checkIn, checkOut: d.checkOut, nights: d.nights, offerCount: d.offerCount,
      minTotal: Number(d.minTotal), currency: d.currency,
    })), stays.map(([checkIn, checkOut, minTotal]) => ({
      checkIn, checkOut, nights: 3, offerCount: 1, minTotal, currency: "EUR",
    })));

    const { verifyQuote } = await import("../../server/quotes");
    for (const [checkIn, checkOut, , expectedMinor] of stays) {
      const exact = await search(w.t.sub, { checkIn, checkOut });
      assert.equal(exact.status, 200, exact.raw);
      assert.equal(exact.body.results.length, 1);
      const quoteId = exact.body.results[0].quoteId;
      assert.ok(quoteId, "expected a signed quote for " + checkIn);
      const signed = verifyQuote(quoteId, process.env.SESSION_SECRET!);
      assert.ok(signed.ok, "invalid signed quote for " + checkIn);
      assert.equal(signed.quote.totalMinor, expectedMinor, "signed total for " + checkIn);
      assert.equal(signed.quote.currency, "EUR");
      assert.equal(signed.quote.minorUnits, 2);
    }
  });
});

test("S1-353 fractional event prices use the offer currency precision on every shifted stay", async () => {
  const { addDays, cheapestTotal, flexDateOptions, offersFromRows } = await import("../../server/search-flex");
  const stay = { checkIn:"2030-12-30", checkOut:"2031-01-02", rooms:1,
    roomOccupancies:[{ adults:2, children:1, childAges:[5] }] };
  const today="2030-01-01";
  const pricing = { stay, occupancy:{ adults:2, children:1, childAges:[5] }, nationalities:["TR"], fxComparison:new Map([["JPY",0.006],["KWD",3]]) };
  const db = { query() { throw new Error("preloaded supplemental prices must not query a database"); } } as any;
  for (const [currency, minorUnits, adultPrice, baseMinor, eventMinor] of [
    ["JPY",0,1.25,300,303], ["KWD",3,1.234,300000,302468],
  ] as const) {
    const eventSupplements = [{ id:"gala", hotelId:"hotel", name:"Gala", eventDate:"2030-12-31",
      eventDateTo:null, isCompulsory:true, adultPrice, childPrices:{"0_5":0}, boardBasis:[] }];
    const data = (checkIn:string) => ({ rows:[{
      rate_plan_id:"rate", board_name:"BB", currency, minor_units:minorUnits, cancellation_policy:{}, payment_terms:{},
      sales_conditions:{}, contract_id:"contract", contract_max_stay_nights:null, room_id:"room", room_name:"Family",
      room_key:"", max_adults:2, max_children:2, hotel_id:"hotel", hotel_name:"Hotel", hotel_group_key:null,
      location:"Antalya", category:null, amenities:[], markup_type:"percent" as const, markup_value:"0",
      source:"agency_hotel_sales", platform_margin_percent:"0", buyer_markup_percent:"0", platform_fee_percent:"0",
      nights:[0,1,2].map(n=>({date:addDays(checkIn,n),price:"100.00",occ:null,min:null,rel:null})),
    }], rulesFor:new Map(), specialOffers:new Map() });
    const requestedRows = data(stay.checkIn);
    const current = await offersFromRows(requestedRows.rows,{ ...pricing, ...requestedRows, today, eventSupplements },db);
    assert.equal(current.offers[0]?.totalMinor,eventMinor,currency + " direct quote");
    const requested = { checkIn:stay.checkIn, checkOut:stay.checkOut, nights:3, offerCount:1,
      ...cheapestTotal(current.offers,requestedRows.rows) };
    const options=await flexDateOptions({requested,flexDays:2,today,pricing,loadShift:async start=>data(start),db,eventSupplements});
    assert.equal(options.length,5);
    const { formatMinor } = await import("../../server/pricing");
    const expected = [baseMinor,eventMinor,eventMinor,eventMinor,baseMinor];
    assert.deepEqual(options.map(o=>[o.minTotal,o.currency,o.offerCount]),
      expected.map(amount=>[formatMinor(amount,minorUnits),currency,1]),currency + " shifted prices");
  }
});
