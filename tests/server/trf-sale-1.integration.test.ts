// TRF-SALE-1 (S1.27 §1/§8, S1.23): transfer search, price, sale and flight info.
// Red-first file: the routes and the voucher mapping it names do not exist yet on this branch.
// Priced products come from a published transfer contract (TR2b, S1-200..S1-203). The sale is a
// bookings row with kind='transfer'; credit, proforma and voucher are the hotel ones, not copies.
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "trf-sale-1-secret-at-least-32-characters";
process.env.NODE_ENV = process.env.NODE_ENV || "test";

let pool: any, server: Server, base = "", hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;

async function call(method: string, path: string, token: string, body?: object, headers: Record<string, string> = {}) {
  const r = await fetch(base + path, {
    method,
    headers: { authorization: "Bearer " + token, "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const type = r.headers.get("content-type") ?? "";
  const raw = Buffer.from(await r.arrayBuffer());
  let json: any = null;
  if (type.includes("json")) { try { json = JSON.parse(raw.toString("utf8")); } catch { json = null; } }
  return { status: r.status, body: json, raw, type };
}

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword, issueSession } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0); base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });

interface World {
  dmcA: string; subA: string; subNoTransfer: string; pkgTransfer: string; pkgNoTransfer: string;
  hotel: string; room: string; ratePlan: string;
  tok: Record<"masterA" | "subA" | "subNoTransfer" | "masterB" | "operator", string>;
  productOneWay: string; productWindow: string; productSmall: string; productDraft: string;
  contractId: string;
}
let w: World;

const count = async (sql: string, params: unknown[] = []) => Number((await pool.query(sql, params)).rows[0].n);

async function seedUser(key: string, role: string, agency: string | null) {
  const uid = randomUUID();
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)",
    [uid, `trfsale-${key}@test.local`, hashPassword("integration-password-1"), role, agency]);
  w.tok[key as keyof World["tok"]] = issueSession({ sub: uid, role, agencyId: agency, ver: 0 }, process.env.SESSION_SECRET!);
}

beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE transfer_bookings, transfer_products, transfer_contracts, contract_imports, dmc_contracts,
    bookings, booking_price_snapshots, booking_status_history, proforma_counters, vouchers, audit_logs, idempotency_keys,
    ledger_entries, ledger_lines,
    package_modules, packages, agency_module_toggles, fx_rates, fx_rate_history,
    hotels, rooms, rate_plans, agencies, users CASCADE`);
  // The shared proforma route refuses an issuer with gaps (base gate); this suite never asserts issuer content.
  await pool.query(`INSERT INTO platform_settings(id,legal_name,address,tax_office,tax_number)
    VALUES (1,'BED4BOOK Turizm A.Ş.','Antalya, TR','Antalya Kurumlar','1234567890')
    ON CONFLICT (id) DO UPDATE SET legal_name=EXCLUDED.legal_name,address=EXCLUDED.address,
      tax_office=EXCLUDED.tax_office,tax_number=EXCLUDED.tax_number`);

  // A transfer sale issues a proforma, and the issuer needs its legal identity; seed it so the
  // file does not depend on ambient platform_settings state.
  await pool.query(`UPDATE platform_settings SET legal_name='BED4BOOK AS', address='Istanbul', tax_office='Kadikoy', tax_number='1234567890'`);

  const dmcA = randomUUID(), subA = randomUUID(), subNoTransfer = randomUUID(), dmcB = randomUUID();
  const pkgTransfer = randomUUID(), pkgNoTransfer = randomUUID();
  await pool.query("INSERT INTO packages(id,name) VALUES ($1,'Transfer on'),($2,'Transfer off')", [pkgTransfer, pkgNoTransfer]);
  await pool.query(`INSERT INTO package_modules(package_id,module,enabled) VALUES
    ($1,'transfer',true),($1,'hotel',true),($2,'transfer',false),($2,'hotel',true)`, [pkgTransfer, pkgNoTransfer]);
  await pool.query("INSERT INTO department_permissions(role,module) VALUES ('sub_agency','transfer') ON CONFLICT DO NOTHING");
  // The DMC marks up to its sub-agencies (marketplace chain input, S1-260b).
  await pool.query(`INSERT INTO agencies(id,name,type,parent_agency_id,contract_services,package_id,marketplace_markup_percent)
    VALUES ($1,'Alpha DMC','master',NULL,ARRAY['hotel','transfer'],$5,10),
           ($2,'Alpha Sub','sub',$1,ARRAY[]::text[],$5,0),
           ($3,'Alpha Sub NoTransfer','sub',$1,ARRAY[]::text[],$6,0),
           ($4,'Bravo DMC','master',NULL,ARRAY['hotel','transfer'],NULL,0)`, [dmcA, subA, subNoTransfer, dmcB, pkgTransfer, pkgNoTransfer]);
  await pool.query(`INSERT INTO dmc_contracts(id,agency_id,version,starts_on,ends_on,services,currencies)
    VALUES ($1,$2,1,'2026-01-01','2028-12-31',ARRAY['Hotel','Transfer'],ARRAY['EUR'])`, [randomUUID(), dmcA]);
  // S1-260b chain: 2% platform margin (market-wide rule) then the DMC's 10% markup to the sub-agency.
  await pool.query(`INSERT INTO marketplace_distribution_rules(seller_agency_id,buyer_agency_id,effect,platform_margin_percent)
    VALUES ($1,NULL,'allow',2)`, [dmcA]);

  const contractId = randomUUID();
  await pool.query(`INSERT INTO transfer_contracts(id,owner_agency_id,code,name,currency,valid_from,valid_to,
      cancellation_type,cancellation_policy,status)
    VALUES ($1,$2,'TR-A','Antalya airport transfers','EUR','2027-01-01','2027-12-31','cancellable',$3::jsonb,'active')`,
    [contractId, dmcA, JSON.stringify({ freeUntilHours: 24, percents: [100, 50, 0] })]);
  const productOneWay = randomUUID(), productWindow = randomUUID(), productSmall = randomUUID(), productDraft = randomUUID();
  const insert = (id: string, from: string, to: string, vehicle: string, capacity: number, minor: number,
                  validFrom: string, validTo: string, status: string) => pool.query(
    `INSERT INTO transfer_products(id,transfer_contract_id,from_point,to_point,vehicle_type,capacity,price_minor,
        price_basis,service_class,valid_from,valid_to,status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,'per_vehicle','private',$8,$9,$10)`,
    [id, contractId, from, to, vehicle, capacity, minor, validFrom, validTo, status]);
  await insert(productOneWay, "AYT", "BELEK", "VIP Van", 6, 4500, "2027-01-01", "2027-12-31", "active");
  await insert(productWindow, "AYT", "BELEK", "VIP Van", 6, 9900, "2027-06-01", "2027-08-31", "active");
  await insert(productSmall, "AYT", "BELEK", "Minibus", 2, 3000, "2027-01-01", "2027-12-31", "active");
  await insert(productDraft, "AYT", "BELEK", "VIP Van", 6, 4500, "2027-02-01", "2027-12-31", "draft");

  // A hotel booking to attach a linked transfer to (S1-261b).
  const hotel = randomUUID(), room = randomUUID(), ratePlan = randomUUID();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Hotel One','Antalya','active')", [hotel, dmcA]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,'Double',2,2)", [room, hotel]);
  await pool.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms)
    VALUES ($1,$2,'BB','EUR','{}'::jsonb,'{}'::jsonb)`, [ratePlan, room]);

  const tok: any = {};
  w = { dmcA, subA, subNoTransfer, pkgTransfer, pkgNoTransfer, hotel, room, ratePlan, tok,
        productOneWay, productWindow, productSmall, productDraft, contractId };
  for (const [key, role, agency] of [["masterA", "master_agency", dmcA], ["subA", "sub_agency", subA],
    ["subNoTransfer", "sub_agency", subNoTransfer], ["masterB", "master_agency", dmcB],
    ["operator", "system_admin", null]] as const)
    await seedUser(key, role, agency);
});

const STAY_DATE = "2027-03-10";
const searchBody = (over: object = {}) => ({ from: "AYT", to: "BELEK", date: STAY_DATE, adults: 2, children: 0, infants: 0, ...over });
const search = (token: string, over: object = {}) => call("POST", "/api/transfer/search", token, searchBody(over));
const offersFor = (body: any, productId: string) => (body?.offers ?? []).filter((o: any) => o.productId === productId);

// A second contract priced in USD, so the FX behaviour is exercised without touching the EUR fixture.
// `rateAgeHours` seeds a USD row older than the fresh window instead of leaving it absent.
async function seedUsdProduct(to: string, rateAgeHours?: number): Promise<{ contractId: string; productId: string }> {
  const contractId = randomUUID(), productId = randomUUID();
  await pool.query(`INSERT INTO transfer_contracts(id,owner_agency_id,code,name,currency,valid_from,valid_to,
      cancellation_type,cancellation_policy,status)
    VALUES ($1,$2,'TR-USD','Dollar transfers','USD','2027-01-01','2027-12-31','cancellable',$3::jsonb,'active')`,
    [contractId, w.dmcA, JSON.stringify({ freeUntilHours: 24, percents: [100, 50, 0] })]);
  await pool.query(`INSERT INTO transfer_products(id,transfer_contract_id,from_point,to_point,vehicle_type,capacity,
      price_minor,price_basis,service_class,valid_from,valid_to,status)
    VALUES ($1,$2,'AYT',$3,'VIP Van',6,4500,'per_vehicle','private','2027-01-01','2027-12-31','active')`,
    [productId, contractId, to]);
  if (rateAgeHours !== undefined)
    await pool.query(`INSERT INTO fx_rates(currency, eur_per_unit, source, valid_at)
      VALUES ('USD', 0.5, 'test', now() - ($1::text || ' hours')::interval)`, [String(rateAgeHours)]);
  return { contractId, productId };
}

async function hotelBookingId(): Promise<string> {
  const id = randomUUID();
  await pool.query(`INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,
      currency,status,guest_first_name,guest_last_name,adults,children)
    VALUES ($1,'B4B-TRF-LINK-1',$2,$3,$4,'2027-03-12','2027-03-19',1,700.00,'EUR','pending','Ali','Veli',2,0)`,
    [id, w.subA, w.hotel, w.ratePlan]);
  return id;
}

// -------------------------------------------------------------------- S1-260 search and price
test("S1-260a a DMC sub-agency searches a transfer and sees route, vehicle, capacity and price", async () => {
  const r = await search(w.tok.subA);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const hit = offersFor(r.body, w.productOneWay);
  assert.equal(hit.length, 1, "exactly one priced offer for the one-way product");
  const o = hit[0];
  assert.equal(o.from, "AYT");
  assert.equal(o.to, "BELEK");
  assert.equal(o.vehicleType, "VIP Van");
  assert.equal(o.capacity, 6);
  assert.equal(o.serviceClass, "private");
  assert.equal(o.currency, "EUR");
  assert.ok(o.quoteId, "an offer carries the signed quote id used by the sale");
});

test("S1-260b the sale price is net + platform margin + the DMC's buyer markup, not the raw net", async () => {
  const r = await search(w.tok.subA);
  assert.equal(r.status, 200);
  const o = offersFor(r.body, w.productOneWay)[0];
  // 45.00 net -> 2% platform margin 0.90 -> 45.90 buyer cost -> 10% buyer markup 4.59 -> 50.49.
  assert.equal(Number(o.total), 50.49);
  assert.equal(Number(o.net), 45);
  assert.equal(Number(o.platformMargin), 0.9);
  assert.equal(Number(o.buyerMarkup), 4.59);
});

test("S1-260c a date outside the upload window, a vehicle too small for the pax and a draft product are not offered", async () => {
  const r = await search(w.tok.subA, { adults: 4 });
  assert.equal(r.status, 200);
  assert.equal(offersFor(r.body, w.productWindow).length, 0, "window starts 2027-06-01");
  assert.equal(offersFor(r.body, w.productSmall).length, 0, "capacity 2 < 4 pax");
  assert.equal(offersFor(r.body, w.productDraft).length, 0, "draft products are not sold");
  assert.equal(offersFor(r.body, w.productOneWay).length, 1);
  const wrongRoute = await search(w.tok.subA, { to: "KEMER" });
  assert.equal(wrongRoute.status, 200);
  assert.equal(offersFor(wrongRoute.body, w.productOneWay).length, 0, "no AYT-BELEK product for AYT-KEMER");
});

test("S1-260d the offer carries the cancellation type and policy of the contract that priced it", async () => {
  const r = await search(w.tok.subA);
  const o = offersFor(r.body, w.productOneWay)[0];
  assert.equal(o.cancellationType, "cancellable");
  assert.equal(o.cancellationPolicy?.freeUntilHours, 24);
  assert.deepEqual(o.cancellationPolicy?.percents, [100, 50, 0]);
});

// S1.27 §1 / S1-260: the transfer search follows the hotel rule and never drops a currency silently.
test("TRF-FX-a a route whose only product has no fresh rate answers 409 FX_RATE_UNAVAILABLE with the currency", async () => {
  const { productId } = await seedUsdProduct("KEMER");
  const r = await search(w.tok.subA, { to: "KEMER" });
  assert.equal(r.status, 409, JSON.stringify(r.body));
  assert.equal(r.body.error, "FX_RATE_UNAVAILABLE");
  assert.deepEqual(r.body.currencies, ["USD"]);
  assert.equal(offersFor(r.body, productId).length, 0, "no offer is ever built from a missing rate");
});

test("TRF-FX-b a stale currency drops only its own offers and is named in fxUnavailable", async () => {
  const { productId } = await seedUsdProduct("BELEK", 200); // a USD row 200 h old, past the 96 h fresh window
  const r = await search(w.tok.subA);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(offersFor(r.body, w.productOneWay).length, 1, "the EUR offer is still priced");
  assert.equal(offersFor(r.body, productId).length, 0, "the stale-currency product is not offered");
  assert.deepEqual(r.body.fxUnavailable, ["USD"]);
  assert.ok(r.body.offers.every((o: any) => o.currency === "EUR"), "no price comes from a stale rate");
});

// ------------------------------------------------------------------------ S1-261 sale
test("S1-261a a stand-alone transfer sale is a booking row with the transfer facts attached", async () => {
  const s = await search(w.tok.subA);
  const o = offersFor(s.body, w.productOneWay)[0];
  const key = randomUUID();
  const b = await call("POST", "/api/transfer/bookings", w.tok.subA,
    { quoteId: o.quoteId, pax: { adults: 2, children: 0, infants: 0 }, flight: { number: "TK1234", at: "2027-03-10T08:30:00Z" } },
    { "Idempotency-Key": key });
  assert.equal(b.status, 201, JSON.stringify(b.body));
  assert.ok(b.body.bookingNo);
  assert.equal(b.body.status, "pending");
  const row = (await pool.query(`SELECT b.kind,b.status,b.total,b.agency_id,t.from_point,t.to_point,t.vehicle_type,
      t.service_class,t.pax_adult,t.flight_number,t.transfer_date::text,t.parent_booking_id
    FROM bookings b JOIN transfer_bookings t ON t.booking_id=b.id WHERE b.booking_no=$1`, [b.body.bookingNo])).rows[0];
  assert.equal(row.kind, "transfer");
  assert.equal(row.agency_id, w.subA);
  assert.equal(row.from_point, "AYT");
  assert.equal(row.to_point, "BELEK");
  assert.equal(row.vehicle_type, "VIP Van");
  assert.equal(row.service_class, "private");
  assert.equal(row.pax_adult, 2);
  assert.equal(row.flight_number, "TK1234");
  assert.equal(row.transfer_date, STAY_DATE);
  assert.equal(row.parent_booking_id, null);
  assert.equal(Number(row.total), 50.49);
  // Idempotent replay: same key, same booking.
  const again = await call("POST", "/api/transfer/bookings", w.tok.subA,
    { quoteId: o.quoteId, pax: { adults: 2, children: 0, infants: 0 }, flight: { number: "TK1234", at: "2027-03-10T08:30:00Z" } },
    { "Idempotency-Key": key });
  assert.equal(again.body.bookingNo, b.body.bookingNo);
  assert.equal(await count("SELECT count(*) AS n FROM bookings WHERE kind='transfer'"), 1);
});

test("S1-261h a reused idempotency key with a different direction or guest is refused, not replayed", async () => {
  const s = await search(w.tok.subA);
  const o = offersFor(s.body, w.productOneWay)[0];
  const key = randomUUID();
  const body = { quoteId: o.quoteId, pax: { adults: 2, children: 0, infants: 0 }, direction: "arrival",
    guest: { firstName: "Ali", lastName: "Veli" } };
  const first = await call("POST", "/api/transfer/bookings", w.tok.subA, body, { "Idempotency-Key": key });
  assert.equal(first.status, 201, JSON.stringify(first.body));
  for (const changed of [{ ...body, direction: "departure" }, { ...body, guest: { firstName: "Ayse", lastName: "Veli" } }]) {
    const again = await call("POST", "/api/transfer/bookings", w.tok.subA, changed, { "Idempotency-Key": key });
    assert.equal(again.status, 422, JSON.stringify(again.body));
    assert.equal(again.body?.error, "IDEMPOTENCY_KEY_REUSED");
  }
  assert.equal(await count("SELECT count(*) AS n FROM bookings WHERE kind='transfer'"), 1);
});

test("S1-261b a transfer sold with bookingId is attached to that hotel booking and billed to the same agency", async () => {
  const parent = await hotelBookingId();
  const s = await search(w.tok.subA);
  const o = offersFor(s.body, w.productOneWay)[0];
  const b = await call("POST", "/api/transfer/bookings", w.tok.subA,
    { quoteId: o.quoteId, pax: { adults: 2, children: 0, infants: 0 }, bookingId: parent }, { "Idempotency-Key": randomUUID() });
  assert.equal(b.status, 201, JSON.stringify(b.body));
  const row = (await pool.query(`SELECT t.parent_booking_id,b.agency_id FROM transfer_bookings t
    JOIN bookings b ON b.id=t.booking_id WHERE b.booking_no=$1`, [b.body.bookingNo])).rows[0];
  assert.equal(row.parent_booking_id, parent);
  assert.equal(row.agency_id, w.subA);
  // Another agency's booking cannot be attached (404, never 403 — no existence leak).
  const foreign = await call("POST", "/api/transfer/bookings", w.tok.masterB,
    { quoteId: o.quoteId, pax: { adults: 2, children: 0, infants: 0 }, bookingId: parent }, { "Idempotency-Key": randomUUID() });
  assert.equal(foreign.status, 404);
});

test("S1-261b2 a malformed bookingId is 404, never a 500 from the uuid cast", async () => {
  const s = await search(w.tok.subA);
  const o = offersFor(s.body, w.productOneWay)[0];
  for (const bad of ["not-a-uuid", "-".repeat(36)]) {
    const b = await call("POST", "/api/transfer/bookings", w.tok.subA,
      { quoteId: o.quoteId, pax: { adults: 2, children: 0, infants: 0 }, bookingId: bad }, { "Idempotency-Key": randomUUID() });
    assert.equal(b.status, 404, `${bad}: ${JSON.stringify(b.body)}`);
    assert.equal(b.body?.error, "BOOKING_NOT_FOUND");
  }
});

test("S1-261b3 a bookingId that is not a string is refused, never silently dropped", async () => {
  const s = await search(w.tok.subA);
  const o = offersFor(s.body, w.productOneWay)[0];
  for (const bad of [12345, true, { id: randomUUID() }, [randomUUID()]]) {
    const b = await call("POST", "/api/transfer/bookings", w.tok.subA,
      { quoteId: o.quoteId, pax: { adults: 2, children: 0, infants: 0 }, bookingId: bad }, { "Idempotency-Key": randomUUID() });
    assert.equal(b.status, 400, `${JSON.stringify(bad)}: ${JSON.stringify(b.body)}`);
    assert.equal(b.body?.error, "VALIDATION_FAILED");
    assert.equal(b.body?.fields?.bookingId, "STRING");
  }
});

test("S1-261n a KWD (3-decimal) transfer keeps 5.049 in bookings.total, snapshot, sale journal and the percentage cancel penalty", async () => {
  // Zero margin chain: the exact 5.049 sale price is the value under test (2% + 10% would move it to 5.665).
  await pool.query("UPDATE marketplace_distribution_rules SET platform_margin_percent=0 WHERE seller_agency_id=$1", [w.dmcA]);
  await pool.query("UPDATE agencies SET marketplace_markup_percent=0 WHERE id=$1", [w.dmcA]);
  const { productId } = await kwdTransferProduct();

  const s = await search(w.tok.subA);
  const o = offersFor(s.body, productId)[0];
  assert.ok(o, "the KWD product is offered while a fresh rate exists");
  assert.equal(o.currency, "KWD");
  assert.equal(Number(o.total), 5.049, "the quote keeps the third decimal");

  const b = await call("POST", "/api/transfer/bookings", w.tok.subA,
    { quoteId: o.quoteId, pax: { adults: 2, children: 0, infants: 0 } }, { "Idempotency-Key": randomUUID() });
  assert.equal(b.status, 201, JSON.stringify(b.body));

  const row = (await pool.query(`SELECT b.total::text AS total, b.currency, s.total::text AS snap_total,
      s.contract_currency, s.contract_minor_units, s.payment_currency, s.payment_minor_units,
      s.payment_amount::text AS payment_amount, s.markup::text AS markup
    FROM bookings b JOIN booking_price_snapshots s ON s.booking_id=b.id WHERE b.booking_no=$1`, [b.body.bookingNo])).rows[0];
  assert.equal(row.currency, "KWD");
  assert.equal(row.total, "5.049", "bookings.total keeps all three decimals");
  assert.equal(row.snap_total, "5.049");
  assert.equal(Number(row.contract_minor_units), 3);
  assert.equal(Number(row.payment_minor_units), 3);
  assert.equal(Number(row.payment_amount), 5.049);
  const markup = JSON.parse(row.markup);
  assert.equal(markup.net, "5.049");
  assert.equal(markup.platformMargin, "0.000");
  assert.equal(markup.buyerMarkup, "0.000");

  const id = (await pool.query("SELECT id FROM bookings WHERE booking_no=$1", [b.body.bookingNo])).rows[0].id;
  const approve = await call("PATCH", `/api/backoffice/bookings/${id}/status`, w.tok.operator, { status: "approved" });
  assert.equal(approve.status, 200, JSON.stringify(approve.body));

  const j = await journal(id);
  assert.equal(j.length, 2, "the operator book and the buyer DMC's own book");
  for (const e of j) assert.ok(balanced(e), "every entry balances: " + JSON.stringify(e));
  const op = j.find((e: any) => e.bookOwner === null)!;
  assert.deepEqual(op.lines, sortLines([["dmc", w.dmcA, 0, 5.049], ["dmc", w.dmcA, 5.049, 0]]),
    "the sale journal keeps 5.049, not 5.05");
  const own = j.find((e: any) => e.bookOwner === w.dmcA)!;
  assert.deepEqual(own.lines, sortLines([["dmc", w.dmcA, 0, 5.049], ["sub", w.subA, 5.049, 0]]));

  // 10% of 5.049 = 0.5049, rounded to the currency's three decimals: 0.505.
  const quote = await call("GET", `/api/bookings/${id}/cancel-quote`, w.tok.subA);
  assert.equal(quote.status, 200, JSON.stringify(quote.body));
  assert.equal(Number(quote.body.sellPrice), 5.049);
  assert.equal(Number(quote.body.penaltyValue), 10);
  assert.equal(Number(quote.body.fee), 0.505);
  assert.equal(quote.body.currency, "KWD");

  const cancel = await call("PATCH", `/api/backoffice/bookings/${id}/status`, w.tok.operator, { status: "cancelled" });
  assert.equal(cancel.status, 200, JSON.stringify(cancel.body));
  const penalties = (await journal(id)).filter((e: any) => e.kind === "booking_cancel_penalty");
  assert.equal(penalties.length, 2, "the operator penalty entry and the buyer DMC's own");
  const opPenalty = penalties.find((e: any) => e.bookOwner === null)!;
  assert.deepEqual(opPenalty.lines, sortLines([["dmc", w.dmcA, 0, 0.505], ["dmc", w.dmcA, 0.505, 0]]));
  const ownPenalty = penalties.find((e: any) => e.bookOwner === w.dmcA)!;
  assert.deepEqual(ownPenalty.lines, sortLines([["dmc", w.dmcA, 0, 0.505], ["sub", w.subA, 0.505, 0]]));
});

test("S1-261c a transfer sale over the credit limit waits for approval like a hotel sale", async () => {
  await pool.query("UPDATE agencies SET credit_limit_eur=10 WHERE id=$1", [w.subA]);
  const s = await search(w.tok.subA);
  const o = offersFor(s.body, w.productOneWay)[0];
  const b = await call("POST", "/api/transfer/bookings", w.tok.subA,
    { quoteId: o.quoteId, pax: { adults: 2, children: 0, infants: 0 }, flight: { number: "TK1", at: "2027-03-10T09:00:00Z" } },
    { "Idempotency-Key": randomUUID() });
  assert.equal(b.status, 201, JSON.stringify(b.body));
  assert.equal(b.body.status, "awaiting_credit_approval");
  // Credit exposure is counted from the same snapshot table the hotel sale writes.
  const snap = (await pool.query(`SELECT s.payment_currency,s.payment_amount,s.total FROM booking_price_snapshots s
    JOIN bookings b ON b.id=s.booking_id WHERE b.booking_no=$1`, [b.body.bookingNo])).rows[0];
  assert.equal(snap.payment_currency, "EUR");
  assert.equal(Number(snap.payment_amount), 50.49);
});

async function usdTransferProduct(priceMinor = 10000): Promise<{ contractId: string; productId: string }> {
  await pool.query("INSERT INTO fx_rates(currency, eur_per_unit, source) VALUES ('USD', 0.5, 'test')");
  const contractId = randomUUID(), productId = randomUUID();
  await pool.query(`INSERT INTO transfer_contracts(id,owner_agency_id,code,name,currency,valid_from,valid_to,
      cancellation_type,cancellation_policy,status)
    VALUES ($1,$2,'TR-USD','Antalya USD transfers','USD','2027-01-01','2027-12-31','cancellable',$3::jsonb,'active')`,
    [contractId, w.dmcA, JSON.stringify({ freeUntilHours: 24, percents: [100, 50, 0] })]);
  await pool.query(`INSERT INTO transfer_products(id,transfer_contract_id,from_point,to_point,vehicle_type,capacity,price_minor,
      price_basis,service_class,valid_from,valid_to,status)
    VALUES ($1,$2,'AYT','BELEK','VIP Van',6,$3,'per_vehicle','private','2027-01-01','2027-12-31','active')`,
    [productId, contractId, priceMinor]);
  return { contractId, productId };
}

async function kwdTransferProduct(): Promise<{ contractId: string; productId: string }> {
  await pool.query("INSERT INTO fx_rates(currency, eur_per_unit, source) VALUES ('KWD', 3.2, 'test')");
  const contractId = randomUUID(), productId = randomUUID();
  await pool.query(`INSERT INTO transfer_contracts(id,owner_agency_id,code,name,currency,valid_from,valid_to,
      cancellation_type,cancellation_policy,status)
    VALUES ($1,$2,'TR-KWD','Antalya KWD transfers','KWD','2027-01-01','2027-12-31','cancellable',$3::jsonb,'active')`,
    [contractId, w.dmcA, JSON.stringify({ freeUntilHours: 24000, percents: [10] })]);
  // 5049 fils = 5.049 KWD, the smallest 3-decimal price a 2-decimal column would lose.
  await pool.query(`INSERT INTO transfer_products(id,transfer_contract_id,from_point,to_point,vehicle_type,capacity,price_minor,
      price_basis,service_class,valid_from,valid_to,status)
    VALUES ($1,$2,'AYT','BELEK','VIP Van',6,5049,'per_vehicle','private','2027-01-01','2027-12-31','active')`,
    [productId, contractId]);
  return { contractId, productId };
}

test("S1-261f a non-EUR transfer is valued in EUR at the frozen rate for credit and the snapshot", async () => {
  const { productId } = await usdTransferProduct();
  // 100.00 USD net -> 102.00 with the 2% platform margin -> 112.20 USD with the 10% buyer markup.
  // At 0.5 EUR per USD that is 56.10 EUR of exposure: under a 60 EUR limit, so the sale is pending.
  await pool.query("UPDATE agencies SET credit_limit_eur=60 WHERE id=$1", [w.subA]);
  const s = await search(w.tok.subA);
  const o = offersFor(s.body, productId)[0];
  assert.ok(o, "the USD product is offered while a fresh rate exists");
  assert.equal(o.currency, "USD");
  assert.equal(Number(o.total), 112.2);
  const b = await call("POST", "/api/transfer/bookings", w.tok.subA,
    { quoteId: o.quoteId, pax: { adults: 2, children: 0, infants: 0 } }, { "Idempotency-Key": randomUUID() });
  assert.equal(b.status, 201, JSON.stringify(b.body));
  assert.equal(b.body.status, "pending", "56.10 EUR does not exceed the 60 EUR limit; a rate of 1 would");
  const snap = (await pool.query(`SELECT s.payment_currency,s.payment_amount::text,s.payment_eur_per_unit::text,
      s.contract_currency,s.total::text,s.fx_source
    FROM booking_price_snapshots s JOIN bookings b ON b.id=s.booking_id WHERE b.booking_no=$1`, [b.body.bookingNo])).rows[0];
  assert.equal(snap.payment_currency, "USD");
  assert.equal(Number(snap.payment_amount), 112.2);
  assert.equal(Number(snap.payment_eur_per_unit), 0.5, "the snapshot keeps the frozen EUR rate");
  assert.equal(snap.contract_currency, "USD");
  assert.equal(Number(snap.total), 112.2);
});

test("S1-261g an over-limit transfer appears in the DMC approval queue and approval clears it", async () => {
  await pool.query("UPDATE agencies SET credit_limit_eur=10 WHERE id=$1", [w.subA]);
  const s = await search(w.tok.subA);
  const o = offersFor(s.body, w.productOneWay)[0];
  const b = await call("POST", "/api/transfer/bookings", w.tok.subA,
    { quoteId: o.quoteId, pax: { adults: 2, children: 0, infants: 0 } }, { "Idempotency-Key": randomUUID() });
  assert.equal(b.body.status, "awaiting_credit_approval");

  const queue = await call("GET", "/api/dmc/credit-approvals", w.tok.masterA);
  assert.equal(queue.status, 200, JSON.stringify(queue.body));
  const row = (queue.body?.items ?? []).find((x: any) => x.id === b.body.id);
  assert.ok(row, "the transfer is in its DMC's credit approval queue");
  assert.equal(row.kind, "transfer");
  assert.equal(row.from_point, "AYT");
  assert.equal(row.to_point, "BELEK");

  const approved = await call("POST", `/api/dmc/credit-approvals/${b.body.id}/approve`, w.tok.masterA);
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.equal(approved.body.status, "pending");
  const after = (await pool.query("SELECT status FROM bookings WHERE id=$1", [b.body.id])).rows[0];
  assert.equal(after.status, "pending");
});

test("S1-261j an over-limit transfer can be rejected by its DMC, not only approved", async () => {
  await pool.query("UPDATE agencies SET credit_limit_eur=10 WHERE id=$1", [w.subA]);
  const s = await search(w.tok.subA);
  const o = offersFor(s.body, w.productOneWay)[0];
  const b = await call("POST", "/api/transfer/bookings", w.tok.subA,
    { quoteId: o.quoteId, pax: { adults: 2, children: 0, infants: 0 } }, { "Idempotency-Key": randomUUID() });
  assert.equal(b.status, 201, JSON.stringify(b.body));
  assert.equal(b.body.status, "awaiting_credit_approval");

  const rejected = await call("POST", `/api/dmc/credit-approvals/${b.body.id}/reject`, w.tok.masterA);
  assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
  assert.equal(rejected.body.status, "rejected");
  const after = (await pool.query("SELECT status FROM bookings WHERE id=$1", [b.body.id])).rows[0];
  assert.equal(after.status, "rejected");

  // A rejected transfer cannot be approved afterwards; it is out of the queue.
  const queue = await call("GET", "/api/dmc/credit-approvals", w.tok.masterA);
  assert.equal(queue.status, 200, JSON.stringify(queue.body));
  assert.ok(!(queue.body?.items ?? []).some((x: any) => x.id === b.body.id), "the rejected transfer left the queue");
});

test("S1-261i concurrent transfer sales cannot both pass a credit limit that fits only one", async () => {
  // 50.49 EUR each, 70 EUR limit: the two sales must not both come out pending.
  await pool.query("UPDATE agencies SET credit_limit_eur=70 WHERE id=$1", [w.subA]);
  const s = await search(w.tok.subA);
  const o = offersFor(s.body, w.productOneWay)[0];
  const body = { quoteId: o.quoteId, pax: { adults: 2, children: 0, infants: 0 } };
  const sale = () => call("POST", "/api/transfer/bookings", w.tok.subA, body, { "Idempotency-Key": randomUUID() });
  const [a, b] = await Promise.all([sale(), sale()]);
  assert.equal(a.status, 201, JSON.stringify(a.body));
  assert.equal(b.status, 201, JSON.stringify(b.body));
  assert.deepEqual([a.body.status, b.body.status].sort(), ["awaiting_credit_approval", "pending"]);
});

test("S1-261e relaxing bookings for transfers keeps hotel lists, reports and inventory hotel-only", async () => {
  const s = await search(w.tok.subA);
  const o = offersFor(s.body, w.productOneWay)[0];
  const b = await call("POST", "/api/transfer/bookings", w.tok.subA,
    { quoteId: o.quoteId, pax: { adults: 2, children: 0, infants: 0 } }, { "Idempotency-Key": randomUUID() });
  assert.equal(b.status, 201, JSON.stringify(b.body));
  const id = (await pool.query("SELECT id FROM bookings WHERE booking_no=$1", [b.body.bookingNo])).rows[0].id;

  const list = await call("GET", "/api/agency/bookings", w.tok.subA);
  assert.equal(list.status, 200);
  assert.ok(!(list.body?.items ?? []).some((x: any) => x.id === id), "the hotel booking list stays hotel-only");

  const report = await call("GET", `/api/reports/sales?from=${STAY_DATE}&to=${STAY_DATE}`, w.tok.masterA);
  assert.equal(report.status, 200, JSON.stringify(report.body));
  assert.ok(!(report.body?.items ?? report.body?.rows ?? []).some((x: any) => x.booking_no === b.body.bookingNo),
    "the hotel sales report does not count a transfer");

  const nights = await pool.query("SELECT count(*)::int AS n FROM booking_nights WHERE booking_id=$1", [id]);
  assert.equal(nights.rows[0].n, 0, "a transfer consumes no hotel nights");
  const inv = await pool.query("SELECT count(*)::int AS n FROM inventory_daily");
  assert.equal(inv.rows[0].n, 0, "a transfer never touches inventory_daily");
});

test("S1-261d the proforma and the voucher of a transfer sale use the existing document routes", async () => {
  const s = await search(w.tok.subA);
  const o = offersFor(s.body, w.productOneWay)[0];
  const b = await call("POST", "/api/transfer/bookings", w.tok.subA,
    { quoteId: o.quoteId, pax: { adults: 2, children: 1, infants: 0 }, flight: { number: "TK77", at: "2027-03-10T07:15:00Z" } },
    { "Idempotency-Key": randomUUID() });
  assert.equal(b.status, 201, JSON.stringify(b.body));
  const id = (await pool.query("SELECT id FROM bookings WHERE booking_no=$1", [b.body.bookingNo])).rows[0].id;
  // The shared routes keep their hotel contract: the first proforma issue is 201, a voucher needs approval.
  const pro = await call("GET", `/api/agency/bookings/${id}/proforma`, w.tok.subA);
  assert.equal(pro.status, 201, JSON.stringify(pro.body));
  assert.match(pro.type, /application\/pdf/);
  assert.ok(pro.raw.length > 1000, "a real PDF");
  await pool.query("UPDATE bookings SET status='approved' WHERE id=$1", [id]);
  const v = await call("GET", `/api/agency/bookings/${id}/voucher`, w.tok.subA);
  assert.equal(v.status, 200);
  assert.match(v.type, /application\/pdf/);
  assert.ok(v.raw.length > 1000, "a real PDF");
});

// ------------------------------------------------------- S1-261 finance ledger (181)
const journal = async (bookingId: string) => {
  const entries = (await pool.query(`SELECT id, kind, reverses_id, book_owner_id
    FROM ledger_entries WHERE booking_id=$1 ORDER BY posted_at, id`, [bookingId])).rows;
  const lines = (await pool.query(`SELECT l.entry_id, l.party_kind, l.party_agency_id, l.debit, l.credit
    FROM ledger_lines l JOIN ledger_entries e ON e.id=l.entry_id WHERE e.booking_id=$1`, [bookingId])).rows;
  return entries.map((e: any) => ({
    kind: e.kind, reversesId: e.reverses_id, bookOwner: e.book_owner_id,
    lines: lines.filter((l: any) => l.entry_id === e.id)
      .map((l: any) => [l.party_kind, l.party_agency_id, Number(l.debit), Number(l.credit)])
      .sort((a: any[], b: any[]) => String(a).localeCompare(String(b)))
  }));
};
const sortLines = (ls: any[][]) => ls.sort((a: any[], b: any[]) => String(a).localeCompare(String(b)));
const balanced = (e: { lines: number[][] }) =>
  e.lines.reduce((s, l) => s + l[2], 0) === e.lines.reduce((s, l) => s + l[3], 0);

/** Sells the one-way product to subA and returns the booking id. */
async function sellTransfer() {
  const s = await search(w.tok.subA);
  const o = offersFor(s.body, w.productOneWay)[0];
  const b = await call("POST", "/api/transfer/bookings", w.tok.subA,
    { quoteId: o.quoteId, pax: { adults: 2, children: 0, infants: 0 } }, { "Idempotency-Key": randomUUID() });
  assert.equal(b.status, 201, JSON.stringify(b.body));
  return ((await pool.query("SELECT id FROM bookings WHERE booking_no=$1", [b.body.bookingNo])).rows[0].id) as string;
}

test("S1-261k approving a transfer posts one balanced journal: net to the seller, margin to the platform", async () => {
  const id = await sellTransfer();
  const approve = await call("PATCH", `/api/backoffice/bookings/${id}/status`, w.tok.operator, { status: "approved" });
  assert.equal(approve.status, 200, JSON.stringify(approve.body));

  const j = await journal(id);
  assert.equal(j.length, 2, "the operator book and the buyer DMC's own book");
  for (const e of j) assert.ok(balanced(e), "every entry balances: " + JSON.stringify(e));

  const op = j.find((e: any) => e.bookOwner === null)!;
  assert.equal(op.kind, "booking");
  // 45.90 buyer cost debited to the buying DMC; 45.00 net + 0.90 platform margin credited.
  assert.deepEqual(op.lines, sortLines([
    ["dmc", w.dmcA, 0, 45], ["dmc", w.dmcA, 45.9, 0], ["platform_revenue", null, 0, 0.9]
  ]));

  const own = j.find((e: any) => e.bookOwner === w.dmcA)!;
  // The buyer DMC's own book: its sub-agency owes the sale price, 50.49, not the net cost.
  assert.deepEqual(own.lines, sortLines([["dmc", w.dmcA, 0, 50.49], ["sub", w.subA, 50.49, 0]]));
});

test("S1-261l a transfer cancelled inside its penalty window reverses the sale and posts the penalty", async () => {
  // A contract whose free-cancel window already closed for the 2027-03-10 pickup.
  const contractId = randomUUID(), productId = randomUUID();
  await pool.query(`INSERT INTO transfer_contracts(id,owner_agency_id,code,name,currency,valid_from,valid_to,
      cancellation_type,cancellation_policy,status)
    VALUES ($1,$2,'TR-LATE','Late-cancel transfers','EUR','2027-01-01','2027-12-31','cancellable',$3::jsonb,'active')`,
    [contractId, w.dmcA, JSON.stringify({ freeUntilHours: 24000, percents: [100] })]);
  await pool.query(`INSERT INTO transfer_products(id,transfer_contract_id,from_point,to_point,vehicle_type,capacity,
      price_minor,price_basis,service_class,valid_from,valid_to,status)
    VALUES ($1,$2,'AYT','KEMER','VIP Van',6,4500,'per_vehicle','private','2027-01-01','2027-12-31','active')`,
    [productId, contractId]);

  const s = await search(w.tok.subA, { to: "KEMER" });
  const o = offersFor(s.body, productId)[0];
  assert.ok(o, "the late-cancel product is offered");
  const b = await call("POST", "/api/transfer/bookings", w.tok.subA,
    { quoteId: o.quoteId, pax: { adults: 2, children: 0, infants: 0 } }, { "Idempotency-Key": randomUUID() });
  assert.equal(b.status, 201, JSON.stringify(b.body));
  const id = (await pool.query("SELECT id FROM bookings WHERE booking_no=$1", [b.body.bookingNo])).rows[0].id;

  const approve = await call("PATCH", `/api/backoffice/bookings/${id}/status`, w.tok.operator, { status: "approved" });
  assert.equal(approve.status, 200, JSON.stringify(approve.body));

  // The read-only quote and the charge agree: 100 % of the 50.49 sale.
  const quote = await call("GET", `/api/bookings/${id}/cancel-quote`, w.tok.subA);
  assert.equal(quote.status, 200, JSON.stringify(quote.body));
  assert.equal(quote.body.sellPrice, 50.49);
  assert.equal(quote.body.penaltyValue, 100);
  assert.equal(quote.body.fee, 50.49);
  assert.equal(quote.body.currency, "EUR");

  const cancel = await call("PATCH", `/api/backoffice/bookings/${id}/status`, w.tok.operator, { status: "cancelled" });
  assert.equal(cancel.status, 200, JSON.stringify(cancel.body));

  const j = await journal(id);
  for (const e of j) assert.ok(balanced(e), "every entry balances: " + JSON.stringify(e));
  const penalties = j.filter((e: any) => e.kind === "booking_cancel_penalty");
  assert.equal(penalties.length, 2, "the operator penalty entry and the buyer DMC's own");
  assert.ok(penalties.every((p: any) => p.reversesId === null), "the penalty is final, never a reversal");
  assert.equal(j.filter((e: any) => e.kind === "reversal").length, 2, "both sale entries reversed");

  const opPenalty = penalties.find((e: any) => e.bookOwner === null)!;
  assert.deepEqual(opPenalty.lines, sortLines([["dmc", w.dmcA, 0, 50.49], ["dmc", w.dmcA, 50.49, 0]]));
  const ownPenalty = penalties.find((e: any) => e.bookOwner === w.dmcA)!;
  assert.deepEqual(ownPenalty.lines, sortLines([["dmc", w.dmcA, 0, 50.49], ["sub", w.subA, 50.49, 0]]));

  // Net position after the cancel: the sub-agency owes exactly the penalty, the sale is refunded.
  const net = (await pool.query(`SELECT l.party_agency_id, sum(l.debit-l.credit)::text AS net
    FROM ledger_lines l JOIN ledger_entries e ON e.id=l.entry_id WHERE e.booking_id=$1
    GROUP BY 1`, [id])).rows;
  const sub = net.find((r: any) => r.party_agency_id === w.subA)!;
  assert.equal(Number(sub.net), 50.49, "the sub-agency owes the 50.49 penalty");
});

test("S1-261m the selling DMC's operations board carries the job of its sub-agency's transfer sale", async () => {
  const id = await sellTransfer();

  const board = await call("GET", "/api/transfer-ops/board?date=2027-03-10", w.tok.masterA);
  assert.equal(board.status, 200, JSON.stringify(board.body));
  const jobs = [...board.body.arrivals, ...board.body.departures, ...board.body.interHotel]
    .flatMap((g: any) => g.items);
  const job = jobs.find((j: any) => j.bookingId === id);
  assert.ok(job, "the DMC that sold the transfer sees the job on its own operations board");

  // The DMC's operations team can work the job, not only read it.
  const moved = await call("POST", `/api/transfer-ops/jobs/${job.id}/status`, w.tok.masterA, { status: "en_route" });
  assert.equal(moved.status, 200, JSON.stringify(moved.body));
});

// ------------------------------------------------------------------ S1-262 flight information
test("S1-262a an agency adds the flight number and time after the sale and the change is audited", async () => {
  const s = await search(w.tok.subA);
  const o = offersFor(s.body, w.productOneWay)[0];
  const b = await call("POST", "/api/transfer/bookings", w.tok.subA,
    { quoteId: o.quoteId, pax: { adults: 2, children: 0, infants: 0 } }, { "Idempotency-Key": randomUUID() });
  assert.equal(b.status, 201, JSON.stringify(b.body));
  const id = (await pool.query("SELECT id FROM bookings WHERE booking_no=$1", [b.body.bookingNo])).rows[0].id;
  const p = await call("PATCH", `/api/transfer/bookings/${id}/flight`, w.tok.subA,
    { flightNumber: "TK2410", flightAt: "2027-03-10T11:05:00Z" });
  assert.equal(p.status, 200, JSON.stringify(p.body));
  assert.equal(p.body.flightNumber, "TK2410");
  const row = (await pool.query("SELECT flight_number,flight_at FROM transfer_bookings WHERE booking_id=$1", [id])).rows[0];
  assert.equal(row.flight_number, "TK2410");
  assert.ok(row.flight_at);
  const audit = (await pool.query(`SELECT action,before,after FROM audit_logs WHERE entity_id=$1 ORDER BY id`, [id])).rows;
  assert.equal(audit.length, 1);
  assert.match(audit[0].action, /transfer.*flight/i);
  assert.equal(audit[0].after.flightNumber, "TK2410");
});

test("S1-262b changing the flight keeps before and after in the audit trail; a half pair is refused", async () => {
  const s = await search(w.tok.subA);
  const o = offersFor(s.body, w.productOneWay)[0];
  const b = await call("POST", "/api/transfer/bookings", w.tok.subA,
    { quoteId: o.quoteId, pax: { adults: 2, children: 0, infants: 0 }, flight: { number: "TK1", at: "2027-03-10T08:00:00Z" } },
    { "Idempotency-Key": randomUUID() });
  const id = (await pool.query("SELECT id FROM bookings WHERE booking_no=$1", [b.body.bookingNo])).rows[0].id;
  const p = await call("PATCH", `/api/transfer/bookings/${id}/flight`, w.tok.subA,
    { flightNumber: "TK2", flightAt: "2027-03-10T09:30:00Z" });
  assert.equal(p.status, 200, JSON.stringify(p.body));
  const audit = (await pool.query("SELECT before,after FROM audit_logs WHERE entity_id=$1 ORDER BY id", [id])).rows;
  assert.equal(audit.length, 1);
  assert.equal(audit[0].before.flightNumber, "TK1");
  assert.equal(audit[0].after.flightNumber, "TK2");
  const bad = await call("PATCH", `/api/transfer/bookings/${id}/flight`, w.tok.subA, { flightNumber: "TK3" });
  assert.equal(bad.status, 400, "a flight number without a time is refused");
  assert.equal(bad.body?.error, "FLIGHT_PAIR_REQUIRED");
});

test("S1-262c the operation screen gets the airport transfers whose flight info is still missing", async () => {
  const s = await search(w.tok.subA);
  const o = offersFor(s.body, w.productOneWay)[0];
  const withFlight = await call("POST", "/api/transfer/bookings", w.tok.subA,
    { quoteId: o.quoteId, pax: { adults: 2, children: 0, infants: 0 }, flight: { number: "TK9", at: "2027-03-10T06:00:00Z" } },
    { "Idempotency-Key": randomUUID() });
  const s2 = await search(w.tok.subA);
  const o2 = offersFor(s2.body, w.productOneWay)[0];
  const without = await call("POST", "/api/transfer/bookings", w.tok.subA,
    { quoteId: o2.quoteId, pax: { adults: 3, children: 0, infants: 0 } }, { "Idempotency-Key": randomUUID() });
  assert.equal(withFlight.status, 201, JSON.stringify(withFlight.body));
  assert.equal(without.status, 201, JSON.stringify(without.body));
  const list = await call("GET", `/api/transfer/bookings?date=${STAY_DATE}&flight=missing`, w.tok.subA);
  assert.equal(list.status, 200, JSON.stringify(list.body));
  const nos = (list.body?.bookings ?? []).map((x: any) => x.bookingNo);
  assert.ok(nos.includes(without.body.bookingNo));
  assert.ok(!nos.includes(withFlight.body.bookingNo));
});

// ------------------------------------------------------- S1-268 transfer module is gated
test("S1-268a a DMC whose package module transfer is off cannot search, sell or patch transfers", async () => {
  const s = await search(w.tok.subNoTransfer);
  assert.equal(s.status, 403);
  assert.equal(s.body?.error, "TRANSFER_MODULE_REQUIRED");
  const post = await call("POST", "/api/transfer/bookings", w.tok.subNoTransfer,
    { quoteId: "q3.x.y.z", pax: { adults: 1, children: 0, infants: 0 } }, { "Idempotency-Key": randomUUID() });
  assert.equal(post.status, 403);
  const list = await call("GET", `/api/transfer/bookings?date=${STAY_DATE}`, w.tok.subNoTransfer);
  assert.equal(list.status, 403);
});

test("S1-268b a DMC whose contract has no Transfer service cannot search transfers", async () => {
  await pool.query("UPDATE agencies SET contract_services=ARRAY['hotel']::text[] WHERE id=$1", [w.subA]);
  const s = await search(w.tok.subA);
  assert.equal(s.status, 403);
  assert.equal(s.body?.error, "TRANSFER_MODULE_REQUIRED");
});

test("S1-268c another DMC's transfer booking is invisible: 404 on write, absent from the list", async () => {
  const s = await search(w.tok.subA);
  const o = offersFor(s.body, w.productOneWay)[0];
  const b = await call("POST", "/api/transfer/bookings", w.tok.subA,
    { quoteId: o.quoteId, pax: { adults: 2, children: 0, infants: 0 } }, { "Idempotency-Key": randomUUID() });
  const id = (await pool.query("SELECT id FROM bookings WHERE booking_no=$1", [b.body.bookingNo])).rows[0].id;
  const p = await call("PATCH", `/api/transfer/bookings/${id}/flight`, w.tok.masterB,
    { flightNumber: "ZZ1", flightAt: "2027-03-10T10:00:00Z" });
  assert.equal(p.status, 404);
  const list = await call("GET", `/api/transfer/bookings?date=${STAY_DATE}`, w.tok.masterB);
  assert.equal(list.status, 200);
  assert.equal((list.body?.bookings ?? []).length, 0);
});
