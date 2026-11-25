// OUT1a — outbound API v1 (S4.3, S4-006, S4-007): API keys, per-key rate limit, per-customer
// product visibility, hidden DMC/supplier identity and customer markup. Real PostgreSQL, real app.
//
// The v1 contract used here is docs/api/bed4book-api-v1.openapi.yaml:
//   Authorization: ApiKey <keyId>:<secret>, X-Api-Key-Id echoed, errors { code, message, retryable, requestId }.
//   POST /api/v1/search -> { offers, pagination }; GET /api/v1/quotes/{quoteId} -> { quoteId, status, expiresAt, price }.
// Tables seeded directly so the specs describe the operator-managed data model:
//   api_customers(id, name, agency_id), api_keys(key_id, customer_id, secret_hash, sandbox,
//   rate_limit_per_minute, active), api_customer_products(customer_id, hotel_id, markup_percent).
// secret_hash is the lowercase hex SHA-256 of the secret; the plain secret is never stored.
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "out1a-integration-secret-at-least-32-chars";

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
async function seedWorld(): Promise<World> {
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
    await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,5),($1,$3,100,5)", [rp, CHECK_IN, NIGHT2]);
  for (const buyer of [w.buyerA, w.buyerB]) {
    await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES ($1,$2,$3,'percent',0)", [buyer, w.h1, w.rp1]);
    await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES ($1,$2,$3,'percent',0)", [buyer, w.h2, w.rp2]);
  }
  return w;
}

interface CustomerOptions {
  name?: string; agencyId: string;
  products: { hotelId: string; markupPercent: number }[];
  rateLimitPerMinute?: number; sandbox?: boolean; active?: boolean;
}

/** Operator-managed customer + API key. Returns the plain token (`keyId:secret`) exactly once, as the real API would. */
async function addCustomer(opts: CustomerOptions) {
  const customerId = randomUUID(), keyId = "bk_" + randomUUID().replace(/-/g, ""), plain = secret();
  await pool.query("INSERT INTO api_customers(id,name,agency_id,active) VALUES ($1,$2,$3,true)",
    [customerId, opts.name ?? "API Customer", opts.agencyId]);
  for (const p of opts.products)
    await pool.query("INSERT INTO api_customer_products(customer_id,hotel_id,markup_percent) VALUES ($1,$2,$3)",
      [customerId, p.hotelId, p.markupPercent]);
  await pool.query("INSERT INTO api_keys(key_id,customer_id,secret_hash,sandbox,rate_limit_per_minute,active) VALUES ($1,$2,$3,$4,$5,$6)",
    [keyId, customerId, sha256(plain), opts.sandbox ?? false, opts.rateLimitPerMinute ?? 600, opts.active ?? true]);
  return { customerId, keyId, secret: plain, token: `${keyId}:${plain}` };
}

const search = (key?: string, body: object = {}) => api("POST", "/api/v1/search", { key, body: { ...STAY, ...body } });
const quotePath = (quoteId: string) => "/api/v1/quotes/" + encodeURIComponent(quoteId);
const walk = (node: any, fn: (key: string | null, value: any) => void, key: string | null = null): void => {
  fn(key, node);
  if (Array.isArray(node)) node.forEach(item => walk(item, fn, key));
  else if (node && typeof node === "object") for (const [k, v] of Object.entries(node)) walk(v, fn, k);
};

// ---------------------------------------------------------------- S4-006a
test("S4-006a missing API key answers 401 INVALID_API_KEY on search and quote", { skip }, async () => {
  const s = await search();
  assert.equal(s.status, 401, s.raw);
  assert.equal(s.body?.code, "INVALID_API_KEY");
  assert.equal(s.body?.retryable, false);
  assert.equal(typeof s.body?.requestId, "string");

  const q = await api("GET", quotePath("q3.aaaaaaaaaaaaaaaa.bbbbbbbbbbbbbbbb.cccccccccccccccc"));
  assert.equal(q.status, 401, q.raw);
  assert.equal(q.body?.code, "INVALID_API_KEY");
  assert.equal(q.body?.retryable, false);
});

// ---------------------------------------------------------------- S4-006b
test("S4-006b malformed, unknown, wrong-secret and inactive keys answer 401; a valid key echoes its id", { skip }, async () => {
  const w = await seedWorld();
  const customer = await addCustomer({ agencyId: w.buyerA, products: [{ hotelId: w.h1, markupPercent: 0 }] });
  const inactive = await addCustomer({ agencyId: w.buyerA, products: [{ hotelId: w.h1, markupPercent: 0 }], active: false });

  for (const [label, key] of [
    ["malformed scheme", "Basic " + customer.token],
    ["no colon", "just-an-id"],
    ["unknown key id", "bk_unknown:" + customer.secret],
    ["wrong secret", customer.keyId + ":wrong-secret"],
    ["inactive key", inactive.token]
  ] as const) {
    const r = await search(key);
    assert.equal(r.status, 401, `${label}: ${r.raw}`);
    assert.equal(r.body?.code, "INVALID_API_KEY", label);
    assert.equal(r.body?.retryable, false, label);
  }

  const ok = await search(customer.token);
  assert.equal(ok.status, 200, ok.raw);
  assert.equal(ok.headers.get("x-api-key-id"), customer.keyId);
});

// ---------------------------------------------------------------- S4-006c
test("S4-006c over the per-key limit answers 429 RATE_LIMITED with Retry-After", { skip }, async () => {
  const w = await seedWorld();
  const customer = await addCustomer({ agencyId: w.buyerA, products: [{ hotelId: w.h1, markupPercent: 0 }], rateLimitPerMinute: 2 });

  assert.equal((await search(customer.token)).status, 200);
  assert.equal((await search(customer.token)).status, 200);

  const limited = await search(customer.token);
  assert.equal(limited.status, 429, limited.raw);
  assert.equal(limited.body?.code, "RATE_LIMITED");
  assert.equal(limited.body?.retryable, true);
  assert.ok(Number(limited.headers.get("retry-after")) >= 1, "Retry-After header is required");
});

// ---------------------------------------------------------------- S4-006d
test("S4-006d a customer sees only its opened products; a quote belongs to the account that issued it", { skip }, async () => {
  const w = await seedWorld();
  const a = await addCustomer({ agencyId: w.buyerA, products: [{ hotelId: w.h1, markupPercent: 0 }] });
  const b = await addCustomer({ agencyId: w.buyerB, products: [{ hotelId: w.h2, markupPercent: 0 }] });

  const aSearch = await search(a.token);
  assert.equal(aSearch.status, 200, aSearch.raw);
  assert.equal(aSearch.body.offers.length, 1, aSearch.raw);
  assert.equal(aSearch.body.offers[0].hotel.id, w.h1);
  assert.equal(aSearch.body.pagination.total, 1);

  const bSearch = await search(b.token);
  assert.equal(bSearch.status, 200, bSearch.raw);
  assert.equal(bSearch.body.offers.length, 1, bSearch.raw);
  assert.equal(bSearch.body.offers[0].hotel.id, w.h2);
  assert.equal(bSearch.body.pagination.total, 1);

  const quoteId = aSearch.body.offers[0].quoteId;
  const own = await api("GET", quotePath(quoteId), { key: a.token });
  assert.equal(own.status, 200, own.raw);
  assert.equal(own.body.quoteId, quoteId);
  assert.equal(own.body.status, "valid");

  const other = await api("GET", quotePath(quoteId), { key: b.token });
  assert.equal(other.status, 404, other.raw);
  assert.equal(other.body?.code, "QUOTE_NOT_FOUND");
});

// ---------------------------------------------------------------- S4-007a
test("S4-007a search and quote responses carry no DMC, supplier, contract or rate-plan identity", { skip }, async () => {
  const w = await seedWorld();
  const customer = await addCustomer({ agencyId: w.buyerA, products: [{ hotelId: w.h1, markupPercent: 0 }] });
  const contractId = (await pool.query("SELECT contract_id FROM contract_rate_plans WHERE rate_plan_id=$1", [w.rp1])).rows[0].contract_id;

  const s = await search(customer.token);
  assert.equal(s.status, 200, s.raw);
  assert.equal(s.body.offers.length, 1, s.raw);
  const offer = s.body.offers[0];
  assert.equal(offer.hotel.id, w.h1, "the buyer-visible product id is allowed");
  assert.equal(offer.hotel.name, "BED4BOOK Antalya Resort");

  const q = await api("GET", quotePath(offer.quoteId), { key: customer.token });
  assert.equal(q.status, 200, q.raw);

  for (const payload of [s.body, q.body]) {
    walk(payload, (key, value) => {
      if (key !== null) assert.doesNotMatch(key, /supplier|owner|contract|rate_?plan|agency|dmc|source|seller|net_?price/i,
        `leaked field name ${key}`);
      if (typeof value === "string" && key !== "quoteId") {
        for (const forbidden of ["Gizli DMC Alpha", "Gizli Alıcı A", "Gizli Alıcı B", contractId, w.rp1, w.owner])
          assert.ok(!value.includes(forbidden), `leaked internal value ${forbidden} in ${key}`);
        assert.doesNotMatch(value, /hotelbeds|supplier/i, `leaked supplier text in ${key}`);
      }
    });
  }
});

// ---------------------------------------------------------------- S4-007b
test("S4-007b customer markup is applied per customer to nightly and total prices", { skip }, async () => {
  const w = await seedWorld();
  const marked = await addCustomer({ agencyId: w.buyerA, products: [{ hotelId: w.h1, markupPercent: 12.5 }] });
  const plain = await addCustomer({ agencyId: w.buyerB, products: [{ hotelId: w.h1, markupPercent: 0 }] });

  const markedSearch = await search(marked.token);
  assert.equal(markedSearch.status, 200, markedSearch.raw);
  const offer = markedSearch.body.offers[0];
  assert.equal(offer.total, "225.00");
  assert.equal(offer.currency, "EUR");
  assert.equal(offer.payment.total, "225.00");
  assert.equal(offer.payment.currency, "EUR");
  assert.deepEqual(offer.nights.map((n: any) => n.price), ["112.50", "112.50"]);

  const quote = await api("GET", quotePath(offer.quoteId), { key: marked.token });
  assert.equal(quote.status, 200, quote.raw);
  assert.equal(quote.body.price.total, "225.00");
  assert.equal(quote.body.price.currency, "EUR");
  assert.equal(quote.body.price.payment.total, "225.00");

  const plainSearch = await search(plain.token);
  assert.equal(plainSearch.status, 200, plainSearch.raw);
  assert.equal(plainSearch.body.offers[0].total, "200.00", "another customer's markup must not leak");
});
