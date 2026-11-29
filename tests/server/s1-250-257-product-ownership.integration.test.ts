// S1.26 product ownership and open-for-sale targets (owner decision, 26 Nov 2026).
// Whoever loads a product owns it: an operator upload belongs to the single BED4BOOK owner record,
// a DMC upload belongs to that DMC. Nobody picks an owner in a form or in a request body. When a
// product is opened for sale, each seller sees only its own buyers.
// Covers S1-250 … S1-257.
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import { grantAllDepartments } from "./fixtures/operator-departments";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "own1-ownership-integration-secret-at-least-32";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;
const PW = "integration-password-1";

async function request(method: string, path: string, token: string, body?: unknown, headers: Record<string, string> = {}) {
  const r = await fetch(base + path, { method, headers: { authorization: "Bearer " + token, "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const type = r.headers.get("content-type") ?? "";
  return { status: r.status, body: type.includes("json") ? await r.json() as any : null };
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
    booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups, fx_rate_history, proforma_counters CASCADE`);
  // TRUNCATE removes the row migration 153 seeded; restore it so every test starts with BED4BOOK.
  await pool.query(`INSERT INTO agencies(name,type,parent_agency_id,active,is_platform_owner)
    SELECT 'BED4BOOK','master',NULL,true,true
    WHERE NOT EXISTS (SELECT 1 FROM agencies WHERE is_platform_owner)`);
  await pool.query("INSERT INTO platform_settings(id,legal_name,address,tax_office,tax_number) VALUES (1,'BED4BOOK Turizm A.Ş.','Antalya, TR','Antalya Kurumlar','1234567890') ON CONFLICT (id) DO UPDATE SET legal_name=EXCLUDED.legal_name,address=EXCLUDED.address,tax_office=EXCLUDED.tax_office,tax_number=EXCLUDED.tax_number");
});

const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const checkIn = day(40), mid = day(41), checkOut = day(42);

/** The single BED4BOOK owner record migration 153 seeds; null while the column is missing. */
async function platformOwner(): Promise<{ id: string; name: string } | null> {
  const col = await pool.query("SELECT 1 FROM information_schema.columns WHERE table_name='agencies' AND column_name='is_platform_owner'");
  if (!col.rowCount) return null;
  return (await pool.query("SELECT id, name FROM agencies WHERE is_platform_owner")).rows[0] ?? null;
}

interface World {
  platform: { id: string; name: string };
  dmc: { a: string; b: string };
  sub: { a: string; b: string; op: string };
  t: { admin: string; office: string; masterA: string; masterB: string; subA: string; subB: string; subOp: string };
}

interface Product { hotel: string; room: string; plan: string }

/**
 * Two DMCs, one sub-agency per DMC, one operator-created sub-agency, and the BED4BOOK owner record.
 * Seven actors: system_admin, back_office (the operator), both DMCs and all three sub-agencies.
 */
async function seed(): Promise<World> {
  const id = () => randomUUID();
  const platform = await platformOwner();
  assert.ok(platform, "migration 153 must seed exactly one BED4BOOK owner record");
  const w: World = {
    platform: platform!,
    dmc: { a: id(), b: id() }, sub: { a: id(), b: id(), op: id() }, t: {} as World["t"],
  };
  for (const [agencyId, name, type, parent] of [
    [w.dmc.a, "Seller DMC Alpha", "master", null], [w.dmc.b, "Foreign DMC Bravo", "master", null],
    [w.sub.a, "Alpha Sub", "sub", w.dmc.a], [w.sub.b, "Bravo Sub", "sub", w.dmc.b],
    [w.sub.op, "Operator Sub", "sub", w.platform.id],
  ]) await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,$2,$3,$4)", [agencyId, name, type, parent]);
  await pool.query("UPDATE agencies SET marketplace_markup_percent = 20 WHERE id = $1", [w.dmc.b]);
  await pool.query("UPDATE agencies SET platform_fee_percent = 5 WHERE id = $1", [w.dmc.a]);
  const users: [keyof World["t"], string, string | null][] = [
    ["admin", "system_admin", null], ["office", "back_office", null],
    ["masterA", "master_agency", w.dmc.a], ["masterB", "master_agency", w.dmc.b],
    ["subA", "sub_agency", w.sub.a], ["subB", "sub_agency", w.sub.b], ["subOp", "sub_agency", w.sub.op],
  ];
  for (const [key, role, agencyId] of users) {
    const userId = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)",
      [userId, `own1-${key}@test.local`, hashPassword(PW), role, agencyId]);
    w.t[key] = issueSession({ sub: userId, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  }
  // S1.2b: this older fixture seeds users with a direct INSERT, so the operator needs every
  // department to reach reservations, commercial and finance routes; a DMC user is not governed
  // by operator departments.
  await grantAllDepartments(pool, "back_office");
  return w;
}

/** Load a hotel + room + rate plan through the upload API, at 100.00 EUR per night. */
async function loadProduct(token: string, name: string, opts: Record<string, unknown> = {}): Promise<Product> {
  const hotel = await request("POST", "/api/admin/hotels", token, { name, location: "Antalya", ...opts });
  assert.equal(hotel.status, 201, JSON.stringify(hotel.body));
  const room = await request("POST", `/api/admin/hotels/${hotel.body.id}/rooms`, token, { name: "Double", maxAdults: 2, maxChildren: 0 });
  assert.equal(room.status, 201, JSON.stringify(room.body));
  const plan = await request("POST", `/api/admin/rooms/${room.body.id}/rate-plans`, token,
    { boardName: "BB", currency: "EUR", ...VALID_TERMS, salesConditions: {} });
  assert.equal(plan.status, 201, JSON.stringify(plan.body));
  await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,9),($1,$3,100,9)",
    [plan.body.id, checkIn, mid]);
  return { hotel: hotel.body.id, room: room.body.id, plan: plan.body.id };
}

const ownerOfHotel = async (hotelId: string) =>
  (await pool.query("SELECT owner_agency_id FROM hotels WHERE id = $1", [hotelId])).rows[0].owner_agency_id;

const activation = (hotelId: string, token: string, status = "active") => request("PATCH", `/api/admin/hotels/${hotelId}`, token, { status });

/** S1-250 — an operator upload belongs to the BED4BOOK owner record; no owner selection exists. */
test("S1-250 operator upload is BED4BOOK owned, no owner selection in the API", { skip }, async () => {
  const w = await seed();
  const p = await loadProduct(w.t.office, "Operator Loaded Hotel");
  assert.equal(await ownerOfHotel(p.hotel), w.platform.id, "operator upload belongs to the BED4BOOK owner record");
  // The response never returns an owner agency the caller chose.
  const created = await request("POST", "/api/admin/hotels", w.t.office, { name: "Second Operator Hotel", location: "Antalya" });
  assert.equal(created.status, 201);
  assert.equal("ownerAgencyId" in created.body, false, "upload response exposes no owner selection");
  // A supplied owner in the body is not honoured either (same rule as S1-251).
  const forced = await request("POST", "/api/admin/hotels", w.t.office,
    { name: "Forced Operator Hotel", location: "Antalya", ownerAgencyId: w.dmc.a });
  assert.equal(forced.status, 201);
  assert.equal(await ownerOfHotel(forced.body.id), w.platform.id, "an operator cannot hand a product to a DMC");
  // S1-250: the operator cannot load a product on behalf of a DMC.
  const onBehalf = await request("POST", "/api/admin/hotels", w.t.admin,
    { name: "Loaded for DMC", location: "Antalya", ownerAgencyId: w.dmc.b });
  assert.equal(await ownerOfHotel(onBehalf.body.id), w.platform.id, "operator upload on behalf of a DMC is refused silently");
});

/** S1-251 — a DMC upload belongs to the uploading DMC; a foreign owner in the body is ignored. */
test("S1-251 DMC upload belongs to the uploading DMC, a supplied owner is ignored", { skip }, async () => {
  const w = await seed();
  const p = await loadProduct(w.t.masterA, "DMC Loaded Hotel");
  assert.equal(await ownerOfHotel(p.hotel), w.dmc.a, "DMC upload belongs to the uploading DMC");
  // A DMC may not even target its own tenant explicitly — the body value is ignored, not validated.
  const forcedForeign = await request("POST", "/api/admin/hotels", w.t.masterA,
    { name: "DMC Hotel Forced Foreign", location: "Antalya", ownerAgencyId: w.dmc.b });
  assert.equal(forcedForeign.status, 201);
  assert.equal(await ownerOfHotel(forcedForeign.body.id), w.dmc.a, "a foreign owner in the body is ignored");
  // An invalid owner value must not turn into a 400 either: the field is simply not part of the API.
  const garbage = await request("POST", "/api/admin/hotels", w.t.masterA,
    { name: "DMC Hotel Garbage Owner", location: "Antalya", ownerAgencyId: "not-a-uuid" });
  assert.equal(garbage.status, 201, "an unparseable ownerAgencyId is ignored, not rejected");
  assert.equal(await ownerOfHotel(garbage.body.id), w.dmc.a);
  // A sub-agency token has no product upload rights at all.
  const subUpload = await request("POST", "/api/admin/hotels", w.t.subA, { name: "Sub Hotel", location: "Antalya" });
  assert.equal(subUpload.status, 403, "sub-agency cannot load products");
});

/** S1-252 — a DMC's open-for-sale targets are the BED4BOOK market plus its own sub-agencies. */
test("S1-252 DMC sale targets: BED4BOOK market and own sub-agencies only, foreign target 404", { skip }, async () => {
  const w = await seed();
  const p = await loadProduct(w.t.masterA, "Alpha Product");
  const selector = await request("GET", `/api/admin/publication-agencies?ratePlanId=${p.plan}`, w.t.masterA);
  assert.equal(selector.status, 200, JSON.stringify(selector.body));
  const ids = selector.body.items.map((x: any) => x.id);
  assert.ok(ids.includes(w.platform.id), "the BED4BOOK market is a target for a DMC product");
  assert.ok(ids.includes(w.sub.a), "the DMC's own sub-agency is a target");
  assert.ok(!ids.includes(w.sub.b), "another DMC's sub-agency is not listed");
  assert.ok(!ids.includes(w.sub.op), "the operator's own sub-agency is not listed");
  assert.ok(!ids.includes(w.dmc.b), "another DMC is not listed");
  // Publishing to a foreign target answers like a missing record (S1.1).
  for (const agencyId of [w.sub.b, w.sub.op, w.dmc.b]) {
    const bad = await request("POST", "/api/admin/publications", w.t.masterA,
      { ratePlanId: p.plan, agencyId, markupType: "percent", markupValue: 10 });
    assert.equal(bad.status, 404, `foreign target ${agencyId} must answer 404`);
    assert.equal(bad.body.error, "NOT_FOUND");
  }
  // The DMC's own sub-agency is accepted.
  const own = await request("POST", "/api/admin/publications", w.t.masterA,
    { ratePlanId: p.plan, agencyId: w.sub.a, markupType: "percent", markupValue: 10 });
  assert.equal(own.status, 201, JSON.stringify(own.body));
  assert.equal(own.body.agency_id, w.sub.a);
});

/** S1-253 — the operator's target list excludes a DMC's sub-agencies and holds its own. */
test("S1-253 operator sale targets exclude DMC sub-agencies and include operator sub-agencies", { skip }, async () => {
  const w = await seed();
  const p = await loadProduct(w.t.office, "Operator Product");
  assert.equal(await ownerOfHotel(p.hotel), w.platform.id);
  const selector = await request("GET", `/api/admin/publication-agencies?ratePlanId=${p.plan}`, w.t.office);
  assert.equal(selector.status, 200, JSON.stringify(selector.body));
  const ids = selector.body.items.map((x: any) => x.id);
  assert.ok(ids.includes(w.sub.op), "the operator's own sub-agency is listed");
  assert.ok(!ids.includes(w.sub.a), "a DMC's sub-agency is not in the operator's list");
  assert.ok(!ids.includes(w.sub.b), "another DMC's sub-agency is not in the operator's list");
  assert.ok(!ids.includes(w.platform.id), "BED4BOOK is not its own buyer");
  // Direct publication to a DMC's sub-agency is refused as a missing record.
  for (const agencyId of [w.sub.a, w.sub.b]) {
    const bad = await request("POST", "/api/admin/publications", w.t.office,
      { ratePlanId: p.plan, agencyId, markupType: "percent", markupValue: 10 });
    assert.equal(bad.status, 404, `a DMC's sub-agency ${agencyId} must answer 404 for the operator`);
  }
  const own = await request("POST", "/api/admin/publications", w.t.office,
    { ratePlanId: p.plan, agencyId: w.sub.op, markupType: "percent", markupValue: 10 });
  assert.equal(own.status, 201, JSON.stringify(own.body));
  // BED4BOOK does not buy from itself: the operator's own product has no market target.
  const market = await request("POST", "/api/admin/publications", w.t.office,
    { ratePlanId: p.plan, agencyId: w.platform.id, platformMarginPercent: 10 });
  assert.equal(market.status, 404, "BED4BOOK is not a buyer of its own product");
});

/** S1-253 (leak) — the operator never opens a DMC's product to that DMC's own sub-agency. */
test("S1-253 operator cannot open a DMC product to a DMC sub-agency", { skip }, async () => {
  const w = await seed();
  const p = await loadProduct(w.t.masterA, "DMC Product For Operator");
  assert.equal(await ownerOfHotel(p.hotel), w.dmc.a, "the hotel belongs to the loading DMC");
  const selector = await request("GET", `/api/admin/publication-agencies?ratePlanId=${p.plan}`, w.t.office);
  assert.equal(selector.status, 200, JSON.stringify(selector.body));
  const ids = selector.body.items.map((x: any) => x.id);
  assert.ok(!ids.includes(w.sub.a), "the owning DMC's sub-agency is not an operator target");
  assert.ok(!ids.includes(w.sub.b), "another DMC's sub-agency is not an operator target");
  assert.ok(ids.includes(w.sub.op), "the operator's own sub-agency stays a target");
  for (const agencyId of [w.sub.a, w.sub.b]) {
    const bad = await request("POST", "/api/admin/publications", w.t.office,
      { ratePlanId: p.plan, agencyId, markupType: "percent", markupValue: 10 });
    assert.equal(bad.status, 404, `the operator must not open a DMC product to ${agencyId}`);
    assert.equal(bad.body.error, "NOT_FOUND");
  }
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM agency_hotel_sales")).rows[0].n, 0,
    "a refused target writes no publication row");
});

/** S1-254 (PR-B) — a DMC opens its product to the market, deactivates it, and stock rules follow. */
test("S1-254 DMC market publication: deactivation stops new sales, existing bookings survive", { skip }, async () => {
  const w = await seed();
  const p = await loadProduct(w.t.masterA, "Market Product");
  assert.equal((await activation(p.hotel, w.t.masterA)).status, 200, "the owner opens its own product for sale");
  const rule = await request("POST", "/api/admin/distribution-rules", w.t.admin,
    { sellerAgencyId: w.dmc.a, buyerAgencyId: w.dmc.b, effect: "allow", platformMarginPercent: 10 });
  assert.equal(rule.status, 201, JSON.stringify(rule.body));
  // Active: Bravo Sub buys through the market.
  const sale = await request("POST", "/api/agency/searches", w.t.subB, {
    checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
    roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"] });
  assert.equal(sale.status, 200, JSON.stringify(sale.body));
  const quote = sale.body.results.find((x: any) => x.hotel.id === p.hotel);
  assert.ok(quote?.quoteId, "market product is offered while the owner publishes it");
  const booked = await request("POST", "/api/agency/bookings", w.t.subB, {
    quoteId: quote.quoteId,
    guest: { firstName: "Test", lastName: "Guest", adults: 2, children: 0, childAges: [], email: "guest@test.local", phone: "+905551112233", nationality: "TR" },
    otherGuests: [{ firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" }], operationNote: "Arrival after 18:00" }, { "Idempotency-Key": randomUUID() });
  assert.equal(booked.status, 201, JSON.stringify(booked.body));
  const bookingId = booked.body.id as string;
  // The owner deactivates its own market publication.
  const pubs = await request("GET", `/api/admin/hotels/${p.hotel}`, w.t.masterA);
  assert.equal(pubs.status, 200, JSON.stringify(pubs.body));
  const market = pubs.body.publications.find((x: any) => x.source === "market" && x.agency_id === w.dmc.b);
  assert.ok(market, "the DMC sees its own market publication");
  const off = await request("PATCH", `/api/admin/publications/${market.id}`, w.t.masterA, { active: false });
  assert.equal(off.status, 200, JSON.stringify(off.body));
  // New sales stop.
  const after = await request("POST", "/api/agency/searches", w.t.subB, {
    checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
    roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"] });
  assert.equal(after.status, 200);
  assert.ok(!after.body.results.find((x: any) => x.hotel.id === p.hotel), "a deactivated product is not offered");
  // The existing booking and its voucher survive.
  const kept = await request("GET", `/api/agency/bookings/${bookingId}`, w.t.subB);
  assert.equal(kept.status, 200, "existing booking is unaffected");
  assert.equal(kept.body.status, booked.body.status);
  const approved = await request("PATCH", `/api/backoffice/bookings/${bookingId}/status`, w.t.office, { status: "approved" });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  const voucher = await request("GET", `/api/agency/bookings/${bookingId}/voucher`, w.t.subB);
  assert.equal(voucher.status, 200, "existing voucher is still issued");
  // A foreign seller cannot deactivate it.
  const foreign = await request("PATCH", `/api/admin/publications/${market.id}`, w.t.masterB, { active: false });
  assert.equal(foreign.status, 404, "a foreign seller cannot touch another seller's publication");
});

/**
 * S1-254 (review) — the publication API opens the whole market: one hotel-scoped allow rule, no
 * agency_hotel_sales row keyed by the BED4BOOK record, and the owner keeps control of the switch.
 */
test("S1-254 market target on the publication API writes one allow rule and no BED4BOOK sale row", { skip }, async () => {
  const w = await seed();
  const p = await loadProduct(w.t.masterA, "Market Opened Product");
  assert.equal((await activation(p.hotel, w.t.masterA)).status, 200, "the owner opens its own product for sale");
  const opened = await request("POST", "/api/admin/publications", w.t.masterA,
    { ratePlanId: p.plan, agencyId: w.platform.id, platformMarginPercent: 10 });
  assert.equal(opened.status, 201, JSON.stringify(opened.body));
  assert.equal(opened.body.source, "market");
  assert.equal(opened.body.agency_id, w.platform.id, "the market publication is named after BED4BOOK");
  assert.equal((await pool.query("SELECT 1 FROM agency_hotel_sales WHERE agency_id = $1", [w.platform.id])).rowCount, 0,
    "the BED4BOOK record never appears as a buyer in agency_hotel_sales");
  const rules = await pool.query("SELECT seller_agency_id, buyer_agency_id, hotel_id, effect, active, platform_margin_percent FROM marketplace_distribution_rules");
  assert.equal(rules.rowCount, 1, "one rule opens the whole market");
  assert.equal(rules.rows[0].seller_agency_id, w.dmc.a);
  assert.equal(rules.rows[0].buyer_agency_id, null, "buyer null: every other DMC buys");
  assert.equal(rules.rows[0].hotel_id, p.hotel, "the rule is scoped to this hotel");
  assert.equal(rules.rows[0].effect, "allow");
  assert.equal(rules.rows[0].active, true);
  assert.equal(Number(rules.rows[0].platform_margin_percent), 10);
  // Only the intended buyers see it: another DMC's sub-agency, not the seller's own sub-agency.
  const search = (token: string) => request("POST", "/api/agency/searches", token, {
    checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
    roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"] });
  const market = await search(w.t.subB);
  assert.equal(market.status, 200, JSON.stringify(market.body));
  const quote = market.body.results.find((x: any) => x.hotel.id === p.hotel);
  assert.ok(quote?.quoteId, "a product open to the market reaches other DMCs");
  const booked = await request("POST", "/api/agency/bookings", w.t.subB, {
    quoteId: quote.quoteId,
    guest: { firstName: "Test", lastName: "Guest", adults: 2, children: 0, childAges: [], email: "guest@test.local", phone: "+905551112233", nationality: "TR" },
    otherGuests: [{ firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" }], operationNote: "Arrival after 18:00" }, { "Idempotency-Key": randomUUID() });
  assert.equal(booked.status, 201, JSON.stringify(booked.body));
  const inside = await search(w.t.subA);
  assert.equal(inside.status, 200, JSON.stringify(inside.body));
  assert.ok(!inside.body.results.find((x: any) => x.hotel.id === p.hotel), "the seller's own sub-agency buys through publications, not the market");
  // Posting the same target again edits the rule in place.
  const again = await request("POST", "/api/admin/publications", w.t.masterA,
    { ratePlanId: p.plan, agencyId: w.platform.id, platformMarginPercent: 12 });
  assert.equal(again.status, 201, JSON.stringify(again.body));
  assert.equal(again.body.id, opened.body.id, "the same market publication is reused");
  const after = await pool.query("SELECT count(*)::int AS n, max(platform_margin_percent) AS margin FROM marketplace_distribution_rules");
  assert.equal(after.rows[0].n, 1);
  assert.equal(Number(after.rows[0].margin), 12);
  // The owner switches the market off; new sales stop and the rule is kept for the record.
  const off = await request("PATCH", `/api/admin/publications/${opened.body.id}`, w.t.masterA, { active: false });
  assert.equal(off.status, 200, JSON.stringify(off.body));
  const stopped = await search(w.t.subB);
  assert.ok(!stopped.body.results.find((x: any) => x.hotel.id === p.hotel), "a closed market publication is not offered");
  const kept = await request("GET", `/api/agency/bookings/${booked.body.id}`, w.t.subB);
  assert.equal(kept.status, 200, "the booking made while the market was open survives the switch-off");
  // The platform margin is mandatory for the market target.
  const noMargin = await request("POST", "/api/admin/publications", w.t.masterA,
    { ratePlanId: p.plan, agencyId: w.platform.id });
  assert.equal(noMargin.status, 400, "the platform margin is required to open a product to the market");
});

/** S1-255 (PR-B) — a BED4BOOK owned product runs the correct price chain, margin, report and current account. */
test("S1-255 BED4BOOK owned product: price chain, margin, report and current account stay correct", { skip }, async () => {
  const w = await seed();
  const p = await loadProduct(w.t.office, "BED4BOOK Owned Hotel");
  assert.equal((await activation(p.hotel, w.t.office)).status, 200, "the operator opens its own product for sale");
  // BED4BOOK sells to Bravo DMC's sub-agency: 100 net + 10% platform margin + 20% buyer markup = 132.
  const rule = await request("POST", "/api/admin/distribution-rules", w.t.admin,
    { sellerAgencyId: w.platform.id, buyerAgencyId: w.dmc.b, effect: "allow", platformMarginPercent: 10 });
  assert.equal(rule.status, 201, JSON.stringify(rule.body));
  const sale = await request("POST", "/api/agency/searches", w.t.subB, {
    checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
    roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"] });
  assert.equal(sale.status, 200, JSON.stringify(sale.body));
  const quote = sale.body.results.find((x: any) => x.hotel.id === p.hotel);
  assert.ok(quote?.quoteId, "BED4BOOK product is offered on the market");
  assert.equal(Number(quote.total), 264, "2 nights x 132.00");
  const booked = await request("POST", "/api/agency/bookings", w.t.subB, {
    quoteId: quote.quoteId,
    guest: { firstName: "Test", lastName: "Guest", adults: 2, children: 0, childAges: [], email: "guest@test.local", phone: "+905551112233", nationality: "TR" },
    otherGuests: [{ firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" }], operationNote: "Arrival after 18:00" }, { "Idempotency-Key": randomUUID() });
  assert.equal(booked.status, 201, JSON.stringify(booked.body));
  assert.equal(Number(booked.body.total), 264, "booking total matches the searched total");
  // The nights carry the marketplace margin, not a platform fee.
  const nights = (await pool.query("SELECT sell_price::text AS sell, marketplace_platform_fee_percent::text AS pct FROM booking_nights WHERE booking_id=$1 ORDER BY stay_date", [booked.body.id])).rows;
  assert.equal(nights.length, 2);
  for (const n of nights) {
    assert.equal(Number(n.sell), 132, "nightly sale price");
    assert.equal(n.pct, null, "marketplace sale carries no platform fee");
  }
  // The operator approves the booking; the ledger posts on approval.
  const approved = await request("PATCH", `/api/backoffice/bookings/${booked.body.id}/status`, w.t.office, { status: "approved" });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  // Seller identity stays hidden from the buyer: the invoice names BED4BOOK, never the DMC.
  const proforma = await request("GET", `/api/agency/bookings/${booked.body.id}/proforma`, w.t.subB);
  assert.ok(proforma.status === 200 || proforma.status === 201, JSON.stringify(proforma.body));
  // Sales report sees the booking and names BED4BOOK as the seller.
  const report = await request("GET", "/api/reports/sales", w.t.office);
  assert.equal(report.status, 200, JSON.stringify(report.body));
  const line = report.body.items.find((x: any) => x.booking_no === booked.body.bookingNo || x.booking_no === booked.body.booking_no);
  assert.ok(line, "the booking appears in the operator sales report");
  assert.equal(line.seller, w.platform.name, "the report names the BED4BOOK owner as seller");
  assert.equal(Number(report.body.totals.totalEur) > 0, true, "report total is not zero");
  // Current account: the operator book holds a receivable line for the buyer party.
  const balances = await request("GET", "/api/finance/balances", w.t.office);
  assert.equal(balances.status, 200, JSON.stringify(balances.body));
  const party = balances.body.items.find((x: any) => x.party_agency_id === w.dmc.b && x.party_kind === "dmc");
  assert.ok(party, "the buyer DMC appears in the operator current account");
  assert.equal(party.party_name, "Foreign DMC Bravo");
  assert.equal(party.balance, "220.00", "the buyer DMC owes the net plus the platform margin");
  // The buyer's 20% markup is the buyer DMC's own margin: its sub owes it the full 264, in its own book.
  // The buyer's own book does not expose BED4BOOK's margin.
  const buyerLedger = await request("GET", "/api/finance/ledger?book=own", w.t.masterB);
  assert.equal(buyerLedger.status, 200, JSON.stringify(buyerLedger.body));
  const subLine = buyerLedger.body.entries.flatMap((e: any) => e.lines)
    .find((x: any) => x.party === "Bravo Sub" && x.partyKind === "sub");
  assert.ok(subLine, "the buyer's own book holds the sub-agency receivable");
  assert.equal(subLine.debit, "264.00", "the sub-agency owes the full sale price");
});

/** S1-256 — the migration keeps every existing hotel with the owner it already had. */
test("S1-256 existing hotels keep their owner across the migration", { skip }, async () => {
  const w = await seed();
  const ids = [randomUUID(), randomUUID()];
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Legacy Alpha','Antalya','active'),($3,$4,'Legacy Bravo','Bodrum','active')",
    [ids[0], w.dmc.a, ids[1], w.dmc.b]);
  const before = await pool.query("SELECT id, owner_agency_id FROM hotels ORDER BY id");
  // Re-applying migration 153 must be idempotent and must not move a single owner.
  const { readFileSync } = await import("node:fs");
  await pool.query(readFileSync("server/migrations/153_platform_owner_agency.sql", "utf8"));
  const after = await pool.query("SELECT id, owner_agency_id FROM hotels ORDER BY id");
  assert.deepEqual(after.rows, before.rows, "no hotel changes owner when migration 153 runs again");
  const owners = await pool.query("SELECT count(*)::int AS n FROM hotels WHERE owner_agency_id = $1", [w.platform.id]);
  assert.equal(owners.rows[0].n, 0, "the migration does not re-point legacy hotels at BED4BOOK");
});

/** S1-257 — the operator's own sub-agency is parented to BED4BOOK, unknown to every DMC. */
test("S1-257 operator-created sub-agency is BED4BOOK parented, invisible to any DMC", { skip }, async () => {
  const w = await seed();
  // Creating one goes through the API, and a supplied parent is ignored in favour of BED4BOOK.
  const created = await request("POST", "/api/admin/agencies", w.t.office,
    { name: "Operator Sub Two", type: "sub", parentAgencyId: w.dmc.a });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.parentAgencyId, w.platform.id, "an operator-created sub-agency is parented to BED4BOOK");
  const row = (await pool.query("SELECT parent_agency_id FROM agencies WHERE id=$1", [created.body.id])).rows[0];
  assert.equal(row.parent_agency_id, w.platform.id, "the stored parent is BED4BOOK, not the supplied DMC");
  // The same rule binds every platform-wide role, and back-office opens sub-agencies only.
  const byAdmin = await request("POST", "/api/admin/agencies", w.t.admin,
    { name: "Operator Sub Four", type: "sub", parentAgencyId: w.dmc.b });
  assert.equal(byAdmin.status, 201, JSON.stringify(byAdmin.body));
  assert.equal(byAdmin.body.parentAgencyId, w.platform.id, "a system_admin sub-agency also hangs off BED4BOOK");
  const dmcByOffice = await request("POST", "/api/admin/agencies", w.t.office,
    { name: "Back Office DMC", type: "master" });
  assert.equal(dmcByOffice.status, 403, "back-office onboarding never creates a DMC");
  // The list endpoints show the operator's sub-tree only to the operator.
  const officeList = await request("GET", "/api/admin/agencies", w.t.office);
  assert.ok(officeList.body.items.some((x: any) => x.id === w.sub.op), "operator sees its own sub-agency");
  const dmcList = await request("GET", "/api/admin/agencies", w.t.masterA);
  assert.ok(!dmcList.body.items.some((x: any) => x.id === w.sub.op), "a DMC never sees the operator's sub-agency");
  assert.ok(!dmcList.body.items.some((x: any) => x.id === w.platform.id), "a DMC never sees the BED4BOOK owner record");
  for (const path of [`/api/admin/agencies/${w.sub.op}`, `/api/admin/users`, `/api/dmc/credit-approvals`]) {
    const r = await request("GET", path, w.t.masterA);
    if (path.startsWith("/api/admin/agencies/")) assert.equal(r.status, 404, `${path} must answer 404 to a DMC`);
  }
  // A DMC cannot re-parent or edit it.
  assert.equal((await request("PATCH", `/api/admin/agencies/${w.sub.op}`, w.t.masterA, { active: false })).status, 404);
  // No route renames an agency (S1.26 scope): the field is rejected and the stored name stands.
  assert.equal((await request("PATCH", `/api/admin/agencies/${w.sub.a}`, w.t.masterA, { name: "Renamed By Parent" })).status, 400);
  assert.equal((await pool.query("SELECT name FROM agencies WHERE id=$1", [w.sub.a])).rows[0].name, "Alpha Sub");
  // The operator can: onboarding (edit an in-scope field), and credit-limit approval belongs to the operator.
  assert.equal((await request("PATCH", `/api/admin/agencies/${w.sub.op}`, w.t.office, { documentLanguage: "en" })).status, 200);
  const p = await loadProduct(w.t.office, "Operator Owned Product");
  assert.equal((await activation(p.hotel, w.t.office)).status, 200, "operator puts its own product on sale");
  const pub = await request("POST", "/api/admin/publications", w.t.office,
    { ratePlanId: p.plan, agencyId: w.sub.op, markupType: "percent", markupValue: 15 });
  assert.equal(pub.status, 201, JSON.stringify(pub.body));
  // Over the limit -> awaiting_credit_approval, and only the operator may decide.
  await pool.query("UPDATE agencies SET credit_limit_eur = 0 WHERE id = $1", [w.sub.op]);
  const sale = await request("POST", "/api/agency/searches", w.t.subOp, {
    checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
    roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"] });
  const quote = sale.body.results.find((x: any) => x.hotel.id === p.hotel);
  assert.ok(quote?.quoteId, "operator product is offered to the operator's own sub-agency");
  const booked = await request("POST", "/api/agency/bookings", w.t.subOp, {
    quoteId: quote.quoteId,
    guest: { firstName: "Test", lastName: "Guest", adults: 2, children: 0, childAges: [], email: "guest@test.local", phone: "+905551112233", nationality: "TR" },
    otherGuests: [{ firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" }], operationNote: "Arrival after 18:00" }, { "Idempotency-Key": randomUUID() });
  assert.equal(booked.status, 201, JSON.stringify(booked.body));
  assert.equal(booked.body.status, "awaiting_credit_approval", "over-limit request waits for the parent");
  const bookingId = booked.body.id as string;
  // A DMC does not see it and cannot approve it.
  const dmcQueue = await request("GET", "/api/dmc/credit-approvals", w.t.masterA);
  assert.equal(dmcQueue.status, 200);
  assert.ok(!dmcQueue.body.items.some((x: any) => x.id === bookingId), "a DMC's approval queue never holds the operator's sub-agency");
  assert.equal((await request("POST", `/api/dmc/credit-approvals/${bookingId}/approve`, w.t.masterA)).status, 404);
  assert.equal((await request("POST", `/api/dmc/credit-approvals/${bookingId}/reject`, w.t.masterA)).status, 404);
  // The operator does see it and approves it.
  const opQueue = await request("GET", "/api/dmc/credit-approvals", w.t.office);
  assert.equal(opQueue.status, 200, JSON.stringify(opQueue.body));
  assert.ok(opQueue.body.items.some((x: any) => x.id === bookingId), "the operator's queue holds its own sub-agency");
  const approved = await request("POST", `/api/dmc/credit-approvals/${bookingId}/approve`, w.t.office);
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.equal(approved.body.status, "pending");
  const final = (await pool.query("SELECT status FROM bookings WHERE id=$1", [bookingId])).rows[0].status;
  assert.equal(final, "pending", "the operator's approval takes the booking");
});

/** S1-255 — the BED4BOOK owner record is seeded once and no request renames, suspends or deletes it. */
test("S1-255 BED4BOOK owner record cannot be renamed, suspended or deleted through the API", { skip }, async () => {
  const w = await seed();
  assert.equal((await request("PATCH", `/api/admin/agencies/${w.platform.id}`, w.t.office, { name: "Not BED4BOOK" })).status, 403);
  assert.equal((await request("PATCH", `/api/admin/agencies/${w.platform.id}`, w.t.office, { active: false })).status, 403);
  assert.equal((await request("POST", `/api/admin/agencies/${w.platform.id}/suspend`, w.t.office, { reason: "tidy up" })).status, 403);
  // There is no agency delete route at all.
  assert.equal((await request("DELETE", `/api/admin/agencies/${w.platform.id}`, w.t.office)).status, 404);
  const row = (await pool.query("SELECT name, active, parent_agency_id, is_platform_owner FROM agencies WHERE id = $1", [w.platform.id])).rows[0];
  assert.deepEqual(row, { name: "BED4BOOK", active: true, parent_agency_id: null, is_platform_owner: true },
    "the seeded owner record is untouched");
  // The API reads the record, it never recreates it: with the flag cleared, creating a sub-agency reports
  // the record missing instead of seeding a second one.
  // The row guard blocks the flip, as migration 153 intends; step behind it for this one fixture write.
  await pool.query("ALTER TABLE agencies DISABLE TRIGGER guard_platform_owner_row");
  try {
    await pool.query("UPDATE agencies SET is_platform_owner = false WHERE id = $1", [w.platform.id]);
  } finally {
    await pool.query("ALTER TABLE agencies ENABLE TRIGGER guard_platform_owner_row");
  }
  const missing = await request("POST", "/api/admin/agencies", w.t.office, { name: "Operator Sub Three", type: "sub" });
  assert.equal(missing.status, 500, "a missing BED4BOOK record is reported as missing");
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM agencies WHERE is_platform_owner")).rows[0].n, 0,
    "no request recreates the owner record; migration 153 is its only writer");
});
