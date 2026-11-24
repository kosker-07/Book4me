// OUT1b — outbound API v1 (S4-006, S4-007) clauses not covered by out1a: a disabled customer account,
// per-key rate-limit isolation (including the quote route), product scope inside one agency and the
// zero-product answer, identity in error bodies, and markup arithmetic at the minor-unit boundary.
// Real PostgreSQL, real app. OUT1a owns 401/429/scope/identity/markup happy paths; nothing here repeats it.
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "out1b-integration-secret-at-least-32-chars";

let pool: any, server: Server, base = "";

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const secret = () => randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, "");
const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const CHECK_IN = day(40), NIGHT2 = day(41), CHECK_OUT = day(42);
const STAY = {
  checkIn: CHECK_IN, checkOut: CHECK_OUT, rooms: 1, adults: 2, children: 0, childAges: [],
  roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"]
};

interface ApiResult { status: number; body: any; headers: Headers; raw: string }

/** Call the app with a v1 API key (`keyId:secret`) or none. */
async function api(method: string, path: string, opts: { key?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<ApiResult> {
  const headers: Record<string, string> = { "content-type": "application/json", ...(opts.headers ?? {}) };
  if (opts.key !== undefined) headers.authorization = `ApiKey ${opts.key}`;
  const res = await fetch(base + path, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
  const raw = await res.text();
  let body: any = null;
  try { body = raw ? JSON.parse(raw) : null; } catch { /* non-JSON */ }
  return { status: res.status, body, headers: res.headers, raw };
}

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });
beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings,
    booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups,
    fx_rate_history, proforma_counters, api_keys, api_customer_products, api_customers CASCADE`);
});

interface World {
  owner: string; buyerA: string; buyerB: string;
  h1: string; h2: string; rp1: string; rp2: string;
}

/** One seller DMC owns two hotels; two buyer agencies may see both. Only api_customer_products narrows a customer. */
async function seedWorld(nightlyPrice = 100): Promise<World> {
  const w: World = {
    owner: randomUUID(), buyerA: randomUUID(), buyerB: randomUUID(),
    h1: randomUUID(), h2: randomUUID(), rp1: randomUUID(), rp2: randomUUID()
  };
  const r1 = randomUUID(), r2 = randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'Gizli DMC Alpha','master',NULL),($2,'Gizli Alıcı A','master',NULL),($3,'Gizli Alıcı B','master',NULL)",
    [w.owner, w.buyerA, w.buyerB]);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$3,'BED4BOOK Antalya Resort','Antalya','active'),($2,$3,'BED4BOOK Bodrum Resort','Bodrum','active')",
    [w.h1, w.h2, w.owner]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$3,'Double',2,2),($2,$4,'Double',2,2)", [r1, r2, w.h1, w.h2]);
  await pool.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES
    ($1,$3,'AI','EUR',$5::jsonb,$6::jsonb),($2,$4,'AI','EUR',$5::jsonb,$6::jsonb)`,
    [w.rp1, w.rp2, r1, r2, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  for (const rp of [w.rp1, w.rp2])
    await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,$3,5),($1,$4,$3,5)", [rp, CHECK_IN, nightlyPrice, NIGHT2]);
  for (const buyer of [w.buyerA, w.buyerB]) {
    await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES ($1,$2,$3,'percent',0)", [buyer, w.h1, w.rp1]);
    await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES ($1,$2,$3,'percent',0)", [buyer, w.h2, w.rp2]);
  }
  return w;
}

interface CustomerOptions {
  name?: string; agencyId: string;
  products: { hotelId: string; markupPercent: number }[];
  rateLimitPerMinute?: number; sandbox?: boolean; keyActive?: boolean; customerActive?: boolean;
}

/** Operator-managed customer + API key. Returns the plain token (`keyId:secret`) exactly once, as the real API would. */
async function addCustomer(opts: CustomerOptions) {
  const customerId = randomUUID(), keyId = "bk_" + randomUUID().replace(/-/g, ""), plain = secret();
  await pool.query("INSERT INTO api_customers(id,name,agency_id,active) VALUES ($1,$2,$3,$4)",
    [customerId, opts.name ?? "API Customer", opts.agencyId, opts.customerActive ?? true]);
  for (const p of opts.products)
    await pool.query("INSERT INTO api_customer_products(customer_id,hotel_id,markup_percent) VALUES ($1,$2,$3)",
      [customerId, p.hotelId, p.markupPercent]);
  await pool.query("INSERT INTO api_keys(key_id,customer_id,secret_hash,sandbox,rate_limit_per_minute,active) VALUES ($1,$2,$3,$4,$5,$6)",
    [keyId, customerId, sha256(plain), opts.sandbox ?? false, opts.rateLimitPerMinute ?? 600, opts.keyActive ?? true]);
  return { customerId, keyId, secret: plain, token: `${keyId}:${plain}` };
}

const search = (key?: string, body: object = {}) => api("POST", "/api/v1/search", { key, body: { ...STAY, ...body } });
const quotePath = (quoteId: string) => "/api/v1/quotes/" + encodeURIComponent(quoteId);
const walk = (node: any, fn: (key: string | null, value: any) => void, key: string | null = null): void => {
  fn(key, node);
  if (Array.isArray(node)) node.forEach(item => walk(item, fn, key));
  else if (node && typeof node === "object") for (const [k, v] of Object.entries(node)) walk(v, fn, k);
};

/** Asserts that no DMC, supplier, contract, rate-plan or agency identity appears in a response body. */
function assertNoIdentity(payload: any, w: World, contractId: string, label: string): void {
  walk(payload, (key, value) => {
    if (key !== null) assert.doesNotMatch(key, /supplier|owner|contract|rate_?plan|agency|dmc|source|seller|net_?price/i,
      `${label}: leaked field name ${key}`);
    if (typeof value === "string") {
      for (const forbidden of ["Gizli DMC Alpha", "Gizli Alıcı A", "Gizli Alıcı B", contractId, w.rp1, w.owner])
        assert.ok(!value.includes(forbidden), `${label}: leaked internal value ${forbidden} in ${key}`);
      assert.doesNotMatch(value, /hotelbeds|supplier/i, `${label}: leaked supplier text in ${key}`);
    }
  });
}

// ---------------------------------------------------------------- S4-006e
test("S4-006e a disabled customer account answers 401 even when its key row is still active", { skip }, async () => {
  const w = await seedWorld();
  const disabled = await addCustomer({ agencyId: w.buyerA, products: [{ hotelId: w.h1, markupPercent: 0 }], customerActive: false });
  const live = await addCustomer({ agencyId: w.buyerA, products: [{ hotelId: w.h1, markupPercent: 0 }] });

  const s = await search(disabled.token);
  assert.equal(s.status, 401, s.raw);
  assert.equal(s.body?.code, "INVALID_API_KEY");
  assert.equal(s.body?.retryable, false);
  assert.equal(typeof s.body?.requestId, "string");

  const q = await api("GET", quotePath("q3.aaaaaaaaaaaaaaaa.bbbbbbbbbbbbbbbb.cccccccccccccccc"), { key: disabled.token });
  assert.equal(q.status, 401, q.raw);
  assert.equal(q.body?.code, "INVALID_API_KEY");

  const ok = await search(live.token);
  assert.equal(ok.status, 200, ok.raw);
});

// ---------------------------------------------------------------- S4-006f
test("S4-006f the limit is per key and also guards the quote route; another key stays usable", { skip }, async () => {
  const w = await seedWorld();
  const tight = await addCustomer({ agencyId: w.buyerA, products: [{ hotelId: w.h1, markupPercent: 0 }], rateLimitPerMinute: 1 });
  const other = await addCustomer({ agencyId: w.buyerB, products: [{ hotelId: w.h2, markupPercent: 0 }], rateLimitPerMinute: 1 });

  const first = await search(tight.token);
  assert.equal(first.status, 200, first.raw);

  const overSearch = await search(tight.token);
  assert.equal(overSearch.status, 429, overSearch.raw);
  assert.equal(overSearch.body?.code, "RATE_LIMITED");
  assert.equal(overSearch.body?.retryable, true);
  assert.ok(Number(overSearch.headers.get("retry-after")) >= 1);

  const overQuote = await api("GET", quotePath(first.body.offers[0].quoteId), { key: tight.token });
  assert.equal(overQuote.status, 429, overQuote.raw);
  assert.equal(overQuote.body?.code, "RATE_LIMITED");
  assert.ok(Number(overQuote.headers.get("retry-after")) >= 1, "Retry-After is required on the quote route too");

  const otherKey = await search(other.token);
  assert.equal(otherKey.status, 200, otherKey.raw);
  assert.equal(otherKey.body.offers.length, 1, "one key's limit must not throttle another key");
});

// ---------------------------------------------------------------- S4-006g
test("S4-006g inside one agency each customer sees only its own products; no products answers 200 with no offers", { skip }, async () => {
  const w = await seedWorld();
  const onlyH1 = await addCustomer({ agencyId: w.buyerA, name: "Same agency, hotel 1", products: [{ hotelId: w.h1, markupPercent: 0 }] });
  const onlyH2 = await addCustomer({ agencyId: w.buyerA, name: "Same agency, hotel 2", products: [{ hotelId: w.h2, markupPercent: 0 }] });
  const none = await addCustomer({ agencyId: w.buyerA, name: "Same agency, no products", products: [] });

  const a = await search(onlyH1.token);
  assert.equal(a.status, 200, a.raw);
  assert.deepEqual(a.body.offers.map((o: any) => o.hotel.id), [w.h1]);
  assert.equal(a.body.pagination.total, 1);
  assert.equal(a.body.pagination.hasMore, false);

  const b = await search(onlyH2.token);
  assert.equal(b.status, 200, b.raw);
  assert.deepEqual(b.body.offers.map((o: any) => o.hotel.id), [w.h2]);
  assert.equal(b.body.pagination.total, 1);

  const empty = await search(none.token);
  assert.equal(empty.status, 200, empty.raw);
  assert.deepEqual(empty.body.offers, []);
  assert.equal(empty.body.pagination.total, 0);
  assert.equal(empty.body.pagination.hasMore, false);
});

// ---------------------------------------------------------------- S4-007c
test("S4-007c error bodies (401, 429, 404 quote, 400 validation) carry no DMC, supplier or internal identity", { skip }, async () => {
  const w = await seedWorld();
  const customer = await addCustomer({ agencyId: w.buyerA, products: [{ hotelId: w.h1, markupPercent: 0 }] });
  const outsider = await addCustomer({ agencyId: w.buyerB, products: [{ hotelId: w.h2, markupPercent: 0 }] });
  const contractId = (await pool.query("SELECT contract_id FROM contract_rate_plans WHERE rate_plan_id=$1", [w.rp1])).rows[0].contract_id;

  const issued = await search(customer.token);
  assert.equal(issued.status, 200, issued.raw);
  const foreignQuote = await api("GET", quotePath(issued.body.offers[0].quoteId), { key: outsider.token });

  const invalid = await api("POST", "/api/v1/search", { key: customer.keyId + ":wrong-secret", body: STAY });
  const limited = await api("POST", "/api/v1/search", { key: customer.token, body: { ...STAY, limit: 0 } });
  const limitedKey = await addCustomer({ agencyId: w.buyerA, products: [{ hotelId: w.h1, markupPercent: 0 }], rateLimitPerMinute: 1 });
  assert.equal((await search(limitedKey.token)).status, 200);
  const throttled = await search(limitedKey.token);

  const bodies: [string, ApiResult][] = [
    ["401 wrong secret", invalid],
    ["404 foreign quote", foreignQuote],
    ["400 validation", limited],
    ["429 rate limit", throttled]
  ];
  assert.equal(invalid.status, 401, invalid.raw);
  assert.equal(foreignQuote.status, 404, foreignQuote.raw);
  assert.equal(foreignQuote.body?.code, "QUOTE_NOT_FOUND");
  assert.equal(limited.status, 400, limited.raw);
  assert.equal(limited.body?.code, "INVALID_PAGINATION");
  assert.equal(throttled.status, 429, throttled.raw);

  for (const [label, result] of bodies) {
    assertNoIdentity(result.body, w, contractId, label);
    assert.ok(!result.raw.includes(w.rp1) && !result.raw.includes(w.owner), `${label}: leaked id in the raw body`);
  }
});

// ---------------------------------------------------------------- S4-007d
test("S4-007d markup rounds half-up to the minor unit and applies per product on one customer", { skip }, async () => {
  const w = await seedWorld(10.10);
  const boundary = await addCustomer({ agencyId: w.buyerA, name: "Boundary 5%", products: [{ hotelId: w.h1, markupPercent: 5 }] });

  const s = await search(boundary.token);
  assert.equal(s.status, 200, s.raw);
  const offer = s.body.offers[0];
  // 10.10 x 1.05 = 10.605: half-up is 10.61 per night, not 10.60 (truncation).
  assert.deepEqual(offer.nights.map((n: any) => n.price), ["10.61", "10.61"]);
  assert.equal(offer.total, "21.22");
  assert.equal(offer.payment.total, "21.22");
  assert.equal(offer.currency, "EUR");

  const quote = await api("GET", quotePath(offer.quoteId), { key: boundary.token });
  assert.equal(quote.status, 200, quote.raw);
  assert.equal(quote.body.price.total, "21.22");

  const mixed = await seedWorld(100);
  const twoProducts = await addCustomer({
    agencyId: mixed.buyerA,
    name: "Two products, two percentages",
    products: [{ hotelId: mixed.h1, markupPercent: 10 }, { hotelId: mixed.h2, markupPercent: 25 }]
  });
  const both = await search(twoProducts.token);
  assert.equal(both.status, 200, both.raw);
  assert.equal(both.body.offers.length, 2, both.raw);
  const byHotel = new Map(both.body.offers.map((o: any) => [o.hotel.id, o]));
  assert.equal((byHotel.get(mixed.h1) as any).total, "220.00", "hotel 1 carries its own 10%");
  assert.deepEqual((byHotel.get(mixed.h1) as any).nights.map((n: any) => n.price), ["110.00", "110.00"]);
  assert.equal((byHotel.get(mixed.h2) as any).total, "250.00", "hotel 2 carries its own 25%");
  assert.deepEqual((byHotel.get(mixed.h2) as any).nights.map((n: any) => n.price), ["125.00", "125.00"]);
});
