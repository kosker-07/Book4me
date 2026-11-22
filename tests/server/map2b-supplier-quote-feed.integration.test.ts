// S4-014b (MAP3 follow-up, #507): the supplier quote must reach supplier_hotels.
//
// S4-014 prices a suspicious match from supplier_hotels.quoted_price / quoted_currency, but until now
// only the test fixtures wrote those columns. These cases pin the product path:
//   - the mapping input may carry the supplier quote, stored with the match;
//   - a quote that arrives later is recorded on the matched row;
//   - the detector then fires on real data, not only on seeded rows.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { VALID_TERMS } from "./fixtures/rate-plan-terms";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");

let pool: any;
let matchSupplierHotel: any, approveMapping: any, recordSupplierQuote: any, detectSuspiciousMappings: any;

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  const service = await import("../../server/mapping/service");
  matchSupplierHotel = service.matchSupplierHotel;
  approveMapping = service.approveMapping;
  recordSupplierQuote = service.recordSupplierQuote;
  ({ detectSuspiciousMappings } = await import("../../server/mapping/suspicious-service"));
});
after(async () => { if (!skip) await pool.end(); });
beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE mapping_alerts, mapping_notices, supplier_hotels, hotels, rooms, rate_plans,
    inventory_daily, agencies, users, audit_logs, email_outbox CASCADE`);
});

const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

async function world(ownerName = "Seller A") {
  const agency = randomUUID(), user = randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type) VALUES ($1,$2,'master')", [agency, ownerName]);
  await pool.query("INSERT INTO users(id,email,password_hash,role) VALUES ($1,$2,'x','system_admin')",
    [user, `quote-feed-${user}@test.local`]);
  return { agency, user };
}

/** One sellable hotel with a EUR rate plan at `price` per night. */
async function hotel(owner: string, name: string, location: string, price: number, giataCode: string | null = null) {
  const h = randomUUID(), r = randomUUID(), p = randomUUID();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status,giata_code) VALUES ($1,$2,$3,$4,'active',$5)",
    [h, owner, name, location, giataCode]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Deluxe Room')", [r, h]);
  await pool.query(
    "INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'AI','EUR',$3::jsonb,$4::jsonb)",
    [p, r, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,$3,9)",
    [p, day(40), price]);
  return h;
}

const input = (over: Record<string, unknown>) => ({
  supplierId: "mock-hb", supplierHotelCode: randomUUID().slice(0, 8),
  name: "Rixos Premium Belek", location: "Belek", countryCode: "TR", ...over
});

async function codeOf(id: string) {
  const { rows } = await pool.query("SELECT supplier_hotel_code FROM supplier_hotels WHERE id = $1", [id]);
  return rows[0].supplier_hotel_code as string;
}

async function quoteRow(id: string) {
  const { rows } = await pool.query("SELECT quoted_price, quoted_currency, status, hotel_id FROM supplier_hotels WHERE id = $1", [id]);
  return rows[0];
}

test("S4-014b-1 a match stores the quote carried by the supplier input", async () => {
  if (skip) return;
  const { agency } = await world();
  const hotelId = await hotel(agency, "Rixos Premium Belek", "Belek", 100, "GIATA-RIXOS-1");

  const match = await matchSupplierHotel(pool, input({ giataCode: "GIATA-RIXOS-1", quotedPrice: 400, quotedCurrency: "EUR" }));
  assert.equal(match.status, "matched");
  assert.equal(match.hotelId, hotelId);

  const row = await quoteRow(match.id);
  assert.equal(Number(row.quoted_price), 400);
  assert.equal(row.quoted_currency, "EUR");
});

test("S4-014b-2 an approved match takes the quote that arrives later", async () => {
  if (skip) return;
  const { agency, user } = await world();
  await hotel(agency, "Rixos Premium Belek", "Belek", 100);

  // "rixos premium deluxe" shares 2 of 4 name tokens with the hotel and matches the city: score 0.6 -> pending.
  const pending = await matchSupplierHotel(pool, input({ name: "Rixos Premium Deluxe" }));
  assert.equal(pending.status, "pending");
  assert.equal((await quoteRow(pending.id)).quoted_price, null);

  const approved = await approveMapping(pool, pending.id, user);
  assert.equal(approved.status, "matched");

  const stored = await recordSupplierQuote(pool, {
    supplierId: "mock-hb", supplierHotelCode: await codeOf(pending.id),
    quotedPrice: 420, quotedCurrency: "EUR"
  });
  assert.equal(stored, true);

  const row = await quoteRow(pending.id);
  assert.equal(Number(row.quoted_price), 420);
  assert.equal(row.quoted_currency, "EUR");
  assert.equal(row.status, "matched");
});

test("S4-014b-3 the detector fires on a quote recorded through the product path", async () => {
  if (skip) return;
  const { agency } = await world();
  const hotelId = await hotel(agency, "Rixos Premium Belek", "Belek", 100, "GIATA-RIXOS-3");

  const match = await matchSupplierHotel(pool, input({ giataCode: "GIATA-RIXOS-3" }));
  assert.equal(match.hotelId, hotelId);

  await recordSupplierQuote(pool, {
    supplierId: "mock-hb", supplierHotelCode: await codeOf(match.id),
    quotedPrice: 400, quotedCurrency: "EUR"
  });

  const run = await detectSuspiciousMappings(pool);
  assert.equal(run.price, 1);

  const { rows } = await pool.query(
    "SELECT kind, supplier_hotel_id, hotel_id, detail FROM mapping_alerts WHERE status = 'open'");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, "price_deviation");
  assert.equal(rows[0].supplier_hotel_id, match.id);
  assert.equal(rows[0].hotel_id, hotelId);
  assert.equal(Number(rows[0].detail.quoted), 400);
});

test("S4-014b-4 a quote without a currency is refused and keeps the stored amount", async () => {
  if (skip) return;
  const { agency } = await world();
  await hotel(agency, "Rixos Premium Belek", "Belek", 100, "GIATA-RIXOS-4");

  const match = await matchSupplierHotel(pool, input({ giataCode: "GIATA-RIXOS-4", quotedPrice: 120, quotedCurrency: "EUR" }));
  const code = await codeOf(match.id);
  assert.equal(Number((await quoteRow(match.id)).quoted_price), 120);

  const stored = await recordSupplierQuote(pool, {
    supplierId: "mock-hb", supplierHotelCode: code, quotedPrice: 900, quotedCurrency: ""
  });
  assert.equal(stored, false);
  assert.equal(Number((await quoteRow(match.id)).quoted_price), 120);
});
