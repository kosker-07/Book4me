import { pdfText } from "../helpers/pdf-text";
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

// S1-258: a product opened to a DMC is resold by that DMC's own sub-agencies through the price chain.
// S1-259: a product the DMC owns itself carries the "Special Offer" seal for its own sub-agencies only.
const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "resale-seal-integration-secret-at-least-32";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;
const PW = "integration-password-1";
async function request(method: string, path: string, token: string, body?: unknown, headers: Record<string, string> = {}) {
  const r = await fetch(base + path, { method, headers: { authorization: "Bearer " + token, "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const type = r.headers.get("content-type") ?? "";
  return { status: r.status, body: type.includes("json") ? await r.json() as any : null, raw: type.includes("json") ? null : Buffer.from(await r.arrayBuffer()) };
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
beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings,
    booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups,
    fx_rate_history, proforma_counters, marketplace_distribution_rules CASCADE`);
  await pool.query("INSERT INTO platform_settings(id,legal_name,address,tax_office,tax_number) VALUES (1,'BED4BOOK Turizm A.Ş.','Antalya, TR','Antalya Kurumlar','1234567890') ON CONFLICT (id) DO UPDATE SET legal_name=EXCLUDED.legal_name,address=EXCLUDED.address,tax_office=EXCLUDED.tax_office,tax_number=EXCLUDED.tax_number");
});

const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const checkIn = day(40), mid = day(41), checkOut = day(42);

interface World {
  platform: string; dmc: { a: string; b: string }; sub: { a: string; b: string };
  b4b: { hotel: string; plan: string }; own: { hotel: string; plan: string };
  t: { admin: string; masterA: string; masterB: string; subA: string; subB: string };
}

/** BED4BOOK owns one hotel, DMC Alpha owns another. Both net 100.00 EUR/night for 2 nights. */
async function seed(): Promise<World> {
  const id = () => randomUUID();
  const w: World = {
    platform: id(), dmc: { a: id(), b: id() }, sub: { a: id(), b: id() },
    b4b: { hotel: id(), plan: id() }, own: { hotel: id(), plan: id() }, t: {} as World["t"]
  };
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id,active,is_platform_owner) VALUES ($1,'BED4BOOK','master',NULL,true,true)", [w.platform]);
  for (const [agencyId, name, type, parent] of [
    [w.dmc.a, "DMC Alpha", "master", null], [w.dmc.b, "DMC Bravo", "master", null],
    [w.sub.a, "Alpha Sub", "sub", w.dmc.a], [w.sub.b, "Bravo Sub", "sub", w.dmc.b]
  ]) await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,$2,$3,$4)", [agencyId, name, type, parent]);
  await pool.query("UPDATE agencies SET marketplace_markup_percent = 20 WHERE id = $1", [w.dmc.a]);
  await pool.query("UPDATE agencies SET marketplace_markup_percent = 20 WHERE id = $1", [w.dmc.b]);
  await pool.query("UPDATE agencies SET platform_fee_percent = 5 WHERE id = $1", [w.dmc.a]);
  const users: [keyof World["t"], string, string | null][] = [
    ["admin", "system_admin", null], ["masterA", "master_agency", w.dmc.a], ["masterB", "master_agency", w.dmc.b],
    ["subA", "sub_agency", w.sub.a], ["subB", "sub_agency", w.sub.b]
  ];
  for (const [key, role, agencyId] of users) {
    const userId = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [userId, `seal-${key}@test.local`, hashPassword(PW), role, agencyId]);
    w.t[key] = issueSession({ sub: userId, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  }
  for (const [product, owner, hotelName, roomName] of [
    [w.b4b, w.platform, "Platform Hotel", "B4B Double"], [w.own, w.dmc.a, "DMC Own Hotel", "Own Double"]
  ] as const) {
    const room = id();
    await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,$3,'Antalya','active')", [product.hotel, owner, hotelName]);
    await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,$3)", [room, product.hotel, roomName]);
    await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
      [product.plan, room, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
    await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,9),($1,$3,100,9)", [product.plan, checkIn, mid]);
  }
  return w;
}

/** The operator opens the BED4BOOK product to DMC Alpha: platform margin 10%, Alpha markup 20% => 132/night. */
async function openB4bToDmcA(w: World) {
  const r = await request("POST", "/api/admin/distribution-rules", w.t.admin,
    { sellerAgencyId: w.platform, buyerAgencyId: w.dmc.a, effect: "allow", platformMarginPercent: 10 });
  assert.equal(r.status, 201, JSON.stringify(r.body));
}
/** DMC Alpha publishes its own product directly to its sub-agency: 10% markup + 5% platform fee => 115/night. */
async function openOwnDirect(w: World) {
  const r = await request("POST", "/api/admin/publications", w.t.masterA,
    { ratePlanId: w.own.plan, agencyId: w.sub.a, markupType: "percent", markupValue: 10 });
  assert.equal(r.status, 201, JSON.stringify(r.body));
}
/** DMC Alpha opens its own product to the market; DMC Bravo buys it for its sub-agencies. */
async function openOwnToMarket(w: World) {
  const r = await request("POST", "/api/admin/distribution-rules", w.t.admin,
    { sellerAgencyId: w.dmc.a, buyerAgencyId: w.dmc.b, effect: "allow", platformMarginPercent: 10 });
  assert.equal(r.status, 201, JSON.stringify(r.body));
}
const searchBody = (extra: Record<string, unknown> = {}) => ({
  checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
  roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"], ...extra
});
const search = async (token: string, extra: Record<string, unknown> = {}) => {
  const r = await request("POST", "/api/agency/searches", token, searchBody(extra));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
};
const offerOf = (body: any, hotelId: string) => body.results.find((x: any) => x.hotel.id === hotelId);

const book = (token: string, quoteId: string) => request("POST", "/api/agency/bookings", token, {
  quoteId,
  guest: { firstName: "Test", lastName: "Guest", adults: 2, children: 0, childAges: [], email: "guest@test.local", phone: "+905551112233", nationality: "TR" },
  otherGuests: [{ firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" }], operationNote: "Arrival after 18:00"
}, { "Idempotency-Key": randomUUID() });

async function bookAndProforma(token: string, quoteId: string) {
  const booked = await book(token, quoteId);
  assert.equal(booked.status, 201, JSON.stringify(booked.body));
  const proforma = await request("GET", `/api/agency/bookings/${booked.body.id}/proforma`, token);
  assert.equal(proforma.status, 201, "first proforma issue is 201, got " + proforma.status);
  return { booking: booked.body as any, text: await pdfText(proforma.raw!) };
}

test("S1-258a the sub-agency of a DMC sees the BED4BOOK product opened to that DMC, at net + platform margin + DMC markup", { skip }, async () => {
  const w = await seed();
  await openB4bToDmcA(w);
  const seen = await search(w.t.subA);
  const offer = offerOf(seen, w.b4b.hotel);
  assert.ok(offer, "sub-agency of the DMC sees the product");
  assert.equal(Number(offer.total), 264, "100 -> +10% platform margin -> +20% DMC markup = 132/night x 2");
  assert.deepEqual(offer.nights.map((n: any) => Number(n.price)), [132, 132]);
  // The rule targets DMC Alpha only, so the other DMC's sub-agency must not see the product.
  const otherSeen = await search(w.t.subB);
  assert.equal(offerOf(otherSeen, w.b4b.hotel), undefined, "a foreign sub-agency never sees the product");
});

test("S1-258b a sub-agency response never carries the BED4BOOK net or the platform margin", { skip }, async () => {
  const w = await seed();
  await openB4bToDmcA(w);
  const seen = await search(w.t.subA);
  assert.ok(offerOf(seen, w.b4b.hotel), "product offered");
  const json = JSON.stringify(seen);
  assert.ok(!/netPrice|net_price|platformMargin|platform_margin|buyerMarkup/i.test(json), "no net or margin field");
  assert.ok(!json.includes("100.00"), "no net amount");
  assert.ok(!json.includes("110.00"), "no buyer cost amount");
  assert.ok(!json.includes(w.platform), "the BED4BOOK owner id is not exposed");
});

test("S1-259a a DMC-own product published to its own sub-agency carries the Special Offer seal in search", { skip }, async () => {
  const w = await seed();
  await openOwnDirect(w);
  const seen = await search(w.t.subA);
  const offer = offerOf(seen, w.own.hotel);
  assert.ok(offer, "own product offered to the sub-agency");
  assert.equal(Number(offer.total), 230, "10% markup plus 5% platform fee on the net");
  assert.equal(offer.specialOfferSeal, true, "seal on a DMC-own product sold to its own sub-agency");
});

test("S1-259h a sealed sale with an active SPO returns both keys", { skip }, async () => {
  const w = await seed();
  await openOwnDirect(w);
  const offerId = randomUUID();
  await pool.query(`INSERT INTO special_offers(id,hotel_id,type,pct,min_nights,stay_from,stay_to,sale_from,sale_to,active)
    VALUES ($1,$2,'early_booking',10,2,$3,$4,$5,$6,true)`, [offerId, w.own.hotel, checkIn, checkOut, day(-1), day(1)]);
  const seen = await search(w.t.subA);
  const offer = offerOf(seen, w.own.hotel);
  assert.ok(offer, "own product offered to the sub-agency");
  assert.equal(offer.specialOfferSeal, true, "the seal key survives the SPO");
  assert.deepEqual(offer.specialOffer, { id: offerId, type: "early_booking", pct: 10 }, "the SPO object keeps its own key");
});

test("S1-259b a BED4BOOK product never carries the Special Offer seal", { skip }, async () => {
  const w = await seed();
  await openB4bToDmcA(w);
  await openOwnDirect(w);
  const seen = await search(w.t.subA);
  assert.notEqual(offerOf(seen, w.b4b.hotel)?.specialOfferSeal, true, "no seal on the BED4BOOK product");
  assert.equal(offerOf(seen, w.own.hotel)?.specialOfferSeal, true, "seal stays on the DMC's own product");
});

test("S1-259c a DMC-own product opened to the market carries no seal for the buying DMC", { skip }, async () => {
  const w = await seed();
  await openOwnToMarket(w);
  const seen = await search(w.t.subB);
  const offer = offerOf(seen, w.own.hotel);
  assert.ok(offer, "the buying DMC's sub-agency sees the market-opened product");
  assert.notEqual(offer.specialOfferSeal, true, "no seal on a market-opened product");
});

test("S1-259d the server decides the seal: a client-sent seal flag is ignored", { skip }, async () => {
  const w = await seed();
  await openB4bToDmcA(w);
  const seen = await search(w.t.subA, { specialOffer: true, specialOfferSeal: true, results: [{ specialOffer: true, specialOfferSeal: true }] });
  assert.notEqual(offerOf(seen, w.b4b.hotel)?.specialOfferSeal, true, "a client cannot add the seal");
});

test("S1-259e a DMC-own sale carries the seal in the booking response and on the proforma", { skip }, async () => {
  const w = await seed();
  await openOwnDirect(w);
  const own = await bookAndProforma(w.t.subA, (await search(w.t.subA)).results.find((x: any) => x.hotel.id === w.own.hotel).quoteId);
  assert.equal(own.booking.specialOfferSeal, true, "booking response carries the seal");
  assert.match(own.text, /special offer/i, "proforma names the seal");
  assert.ok(!/BED4BOOK net|net price|platform margin/i.test(own.text), "proforma shows no net or margin");
});

test("S1-259f a BED4BOOK sale carries no seal, even when the client asks for it", { skip }, async () => {
  const w = await seed();
  await openB4bToDmcA(w);
  const offer = (await search(w.t.subA, { specialOffer: true })).results.find((x: any) => x.hotel.id === w.b4b.hotel);
  const b4b = await bookAndProforma(w.t.subA, offer.quoteId);
  assert.notEqual(b4b.booking.specialOfferSeal, true, "no seal on a BED4BOOK booking");
  assert.doesNotMatch(b4b.text, /special offer/i, "proforma has no seal text");
});

test("S1-259g an ar proforma prints the seal in its own language, never in English", { skip }, async () => {
  const w = await seed();
  await openOwnDirect(w);
  await pool.query("UPDATE agencies SET document_language='ar' WHERE id=$1", [w.sub.a]);
  const own = await bookAndProforma(w.t.subA, (await search(w.t.subA)).results.find((x: any) => x.hotel.id === w.own.hotel).quoteId);
  assert.equal(own.booking.specialOfferSeal, true, "the seal is still on the booking");
  assert.doesNotMatch(own.text, /Exclusive product of the selling agency|special offer/i, "ar proforma does not print the English seal text");
});
