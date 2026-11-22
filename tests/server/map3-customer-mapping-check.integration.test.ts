// MAP3 (S4-016) — customer-side mapping check for outbound API customers. Real PostgreSQL, real app.
//
// S4-016: "hotels the API customer did not map or mapped wrongly are reported." The customer sends its
// own hotel-code mapping for the products opened to it; the check reports the gaps and the mistakes.
// The check is stateless: no schema, no supplier call. The customer's product list (api_customer_products)
// is the only catalogue, so nothing outside it can leak into the report.
//
// Contract used by these specs (the step-3 implementation must match):
//   POST /api/v1/mapping-check  Authorization: ApiKey <keyId>:<secret>
//   body  { mappings: [{ hotelId: uuid, customerHotelCode: string }] }
//   200   { summary: { assigned, mapped, unmapped, unknown, duplicate, conflict, ok },
//           unmapped:  [{ hotelId, name }],
//           unknown:   [{ hotelId, customerHotelCode }],
//           duplicates:[{ customerHotelCode, hotelIds }],
//           conflicts: [{ hotelId, codes }] }
//   400 VALIDATION_FAILED with details.fields when the payload is not a list of uuid + non-empty code
//   401 INVALID_API_KEY, 429 RATE_LIMITED — the same envelope as every other /api/v1 route.
// Order is deterministic: unmapped by hotelId, unknown in payload order, duplicate hotelIds and
// conflict codes sorted ascending.
// Pure core: server/outbound/mapping-check.ts exports checkCustomerMappings(products, mappings).
//
// Tables seeded directly so the specs describe the operator-managed data model of OUT1a:
//   api_customers(id, name, agency_id), api_keys(key_id, customer_id, secret_hash, ...),
//   api_customer_products(customer_id, hotel_id, markup_percent), plus agencies/hotels.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "map3-integration-secret-at-least-32-chars";

let pool: any, server: Server, base = "";

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const secret = () => randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, "");

interface ApiResult { status: number; body: any; headers: Headers; raw: string }

/** Call the app with a v1 API key (`keyId:secret`) or none. */
async function api(method: string, path: string, opts: { key?: string; body?: unknown } = {}): Promise<ApiResult> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opts.key !== undefined) headers.authorization = `ApiKey ${opts.key}`;
  const res = await fetch(base + path, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
  const raw = await res.text();
  let body: any = null;
  try { body = raw ? JSON.parse(raw) : null; } catch { /* non-JSON */ }
  return { status: res.status, body, headers: res.headers, raw };
}

const check = (key?: string, mappings?: unknown) =>
  api("POST", "/api/v1/mapping-check", { key, body: { mappings } });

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
  await pool.query(`TRUNCATE agencies, users, hotels, api_keys, api_customer_products, api_customers CASCADE`);
});

const ids = () => ({ owner: randomUUID(), buyerA: randomUUID(), buyerB: randomUUID(), h1: randomUUID(), h2: randomUUID(), h3: randomUUID() });

/** A seller DMC owns three hotels. Two are opened to the API customer; h3 belongs to another product list. */
async function seedCatalogue() {
  const w = ids();
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'Gizli DMC Alfa','master',NULL),($2,'Gizli Alıcı A','master',NULL),($3,'Gizli Alıcı B','master',NULL)",
    [w.owner, w.buyerA, w.buyerB]);
  await pool.query(`INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES
    ($1,$4,'BED4BOOK Antalya Resort','Antalya','active'),
    ($2,$4,'BED4BOOK Bodrum Resort','Bodrum','active'),
    ($3,$4,'BED4BOOK Kapadokya Cave','Kapadokya','active')`,
    [w.h1, w.h2, w.h3, w.owner]);
  return w;
}

/** Operator-managed customer + key. Returns the plain token (`keyId:secret`) exactly once. */
async function addCustomer(opts: { agencyId: string; hotelIds: string[]; rateLimitPerMinute?: number }) {
  const customerId = randomUUID(), keyId = "bk_" + randomUUID().replace(/-/g, ""), plain = secret();
  await pool.query("INSERT INTO api_customers(id,name,agency_id,active) VALUES ($1,'API Müşteri Gizli', $2, true)", [customerId, opts.agencyId]);
  for (const hotelId of opts.hotelIds)
    await pool.query("INSERT INTO api_customer_products(customer_id,hotel_id,markup_percent) VALUES ($1,$2,0)", [customerId, hotelId]);
  await pool.query("INSERT INTO api_keys(key_id,customer_id,secret_hash,sandbox,rate_limit_per_minute,active) VALUES ($1,$2,$3,false,$4,true)",
    [keyId, customerId, sha256(plain), opts.rateLimitPerMinute ?? 600]);
  return { customerId, keyId, token: `${keyId}:${plain}` };
}

const hotelIds = (list: any[]): string[] => list.map(item => item.hotelId).sort();
const walk = (node: any, fn: (key: string | null, value: any) => void, key: string | null = null): void => {
  fn(key, node);
  if (Array.isArray(node)) node.forEach(item => walk(item, fn, key));
  else if (node && typeof node === "object") for (const [k, v] of Object.entries(node)) walk(v, fn, k);
};

// ---------------------------------------------------------------- S4-016a
test("S4-016a hotels opened to the customer without a mapping are reported as unmapped", { skip }, async () => {
  const w = await seedCatalogue();
  const customer = await addCustomer({ agencyId: w.buyerA, hotelIds: [w.h1, w.h2] });

  const res = await check(customer.token, []);
  assert.equal(res.status, 200, res.raw);
  assert.deepEqual(res.body.summary, { assigned: 2, mapped: 0, unmapped: 2, unknown: 0, duplicate: 0, conflict: 0, ok: false });
  assert.deepEqual(hotelIds(res.body.unmapped), [w.h1, w.h2].sort());
  assert.deepEqual(res.body.unmapped.map((item: any) => item.name).sort(), ["BED4BOOK Antalya Resort", "BED4BOOK Bodrum Resort"]);
  assert.deepEqual(res.body.unknown, []);
  assert.deepEqual(res.body.duplicates, []);
  assert.deepEqual(res.body.conflicts, []);
});

// ---------------------------------------------------------------- S4-016b
test("S4-016b a mapping to a hotel outside the customer's products is unknown and does not count as mapped", { skip }, async () => {
  const w = await seedCatalogue();
  const customer = await addCustomer({ agencyId: w.buyerA, hotelIds: [w.h1, w.h2] });

  const res = await check(customer.token, [
    { hotelId: w.h1, customerHotelCode: "ANT-1" },
    { hotelId: w.h3, customerHotelCode: "KAP-9" }
  ]);
  assert.equal(res.status, 200, res.raw);
  assert.deepEqual(res.body.summary, { assigned: 2, mapped: 1, unmapped: 1, unknown: 1, duplicate: 0, conflict: 0, ok: false });
  assert.deepEqual(res.body.unknown, [{ hotelId: w.h3, customerHotelCode: "KAP-9" }]);
  assert.deepEqual(hotelIds(res.body.unmapped), [w.h2]);
});

// ---------------------------------------------------------------- S4-016c
test("S4-016c one customer code on two hotels is reported as a duplicate mapping", { skip }, async () => {
  const w = await seedCatalogue();
  const customer = await addCustomer({ agencyId: w.buyerA, hotelIds: [w.h1, w.h2] });

  const res = await check(customer.token, [
    { hotelId: w.h1, customerHotelCode: "SAME-CODE" },
    { hotelId: w.h2, customerHotelCode: "SAME-CODE" }
  ]);
  assert.equal(res.status, 200, res.raw);
  assert.equal(res.body.summary.duplicate, 1);
  assert.equal(res.body.summary.mapped, 2);
  assert.equal(res.body.summary.ok, false);
  assert.deepEqual(res.body.duplicates, [{ customerHotelCode: "SAME-CODE", hotelIds: [w.h1, w.h2].sort() }]);
});

// ---------------------------------------------------------------- S4-016d
test("S4-016d one hotel with two different customer codes is reported as a conflicting mapping", { skip }, async () => {
  const w = await seedCatalogue();
  const customer = await addCustomer({ agencyId: w.buyerA, hotelIds: [w.h1, w.h2] });

  const res = await check(customer.token, [
    { hotelId: w.h1, customerHotelCode: "ANT-1" },
    { hotelId: w.h1, customerHotelCode: "ANT-2" },
    { hotelId: w.h2, customerHotelCode: "BOD-1" }
  ]);
  assert.equal(res.status, 200, res.raw);
  assert.equal(res.body.summary.conflict, 1);
  assert.equal(res.body.summary.ok, false);
  assert.deepEqual(res.body.conflicts, [{ hotelId: w.h1, codes: ["ANT-1", "ANT-2"] }]);
});

// ---------------------------------------------------------------- S4-016e
test("S4-016e a complete, consistent mapping reports ok true with no gaps", { skip }, async () => {
  const w = await seedCatalogue();
  const customer = await addCustomer({ agencyId: w.buyerA, hotelIds: [w.h1, w.h2] });

  const res = await check(customer.token, [
    { hotelId: w.h1, customerHotelCode: "ANT-1" },
    { hotelId: w.h2, customerHotelCode: "BOD-1" }
  ]);
  assert.equal(res.status, 200, res.raw);
  assert.deepEqual(res.body.summary, { assigned: 2, mapped: 2, unmapped: 0, unknown: 0, duplicate: 0, conflict: 0, ok: true });
  assert.deepEqual(res.body.unmapped, []);
  assert.deepEqual(res.body.unknown, []);
  assert.deepEqual(res.body.duplicates, []);
  assert.deepEqual(res.body.conflicts, []);
});

// ---------------------------------------------------------------- S4-016f
test("S4-016f a missing or wrong API key is 401 and the per-key rate limit is 429", { skip }, async () => {
  const w = await seedCatalogue();
  const customer = await addCustomer({ agencyId: w.buyerA, hotelIds: [w.h1], rateLimitPerMinute: 1 });

  const none = await check(undefined, []);
  assert.equal(none.status, 401, none.raw);
  assert.equal(none.body.code, "INVALID_API_KEY");

  const wrong = await check("bk_doesnotexist:whatever", []);
  assert.equal(wrong.status, 401, wrong.raw);
  assert.equal(wrong.body.code, "INVALID_API_KEY");

  const first = await check(customer.token, []);
  assert.equal(first.status, 200, first.raw);
  const second = await check(customer.token, []);
  assert.equal(second.status, 429, second.raw);
  assert.equal(second.body.code, "RATE_LIMITED");
  assert.ok(second.headers.get("retry-after"));
});

// ---------------------------------------------------------------- S4-016g
test("S4-016g the report never exposes DMC or supplier identity or another customer's products", { skip }, async () => {
  const w = await seedCatalogue();
  const customer = await addCustomer({ agencyId: w.buyerA, hotelIds: [w.h1, w.h2] });
  const other = await addCustomer({ agencyId: w.buyerB, hotelIds: [w.h3] });

  // The other customer cannot reach h3 through this key even if it names it.
  const res = await check(customer.token, [
    { hotelId: w.h1, customerHotelCode: "ANT-1" },
    { hotelId: w.h3, customerHotelCode: "KAP-9" }
  ]);
  assert.equal(res.status, 200, res.raw);

  const keys = new Set<string>();
  walk(res.body, (key, value) => { if (key) keys.add(key); if (typeof value === "string") {
    assert.ok(!value.includes("Gizli DMC Alfa"), "supplier/DMC name leaked: " + value);
    assert.ok(!value.includes("Gizli Alıcı B"), "other agency name leaked: " + value);
    assert.ok(!value.includes("API Müşteri Gizli"), "customer name leaked: " + value);
  } });
  for (const forbidden of ["supplier", "supplierId", "agencyId", "customerId", "rateKey", "secret_hash"])
    assert.ok(!keys.has(forbidden), "response key leaked: " + forbidden);

  // The other customer's private hotel never appears as unmapped.
  assert.ok(!JSON.stringify(res.body.unmapped).includes(w.h3));
  assert.ok(!JSON.stringify(res.body).includes(other.customerId));
});

// ---------------------------------------------------------------- S4-016h
test("S4-016h an invalid mapping payload is 400 VALIDATION_FAILED with field details", { skip }, async () => {
  const w = await seedCatalogue();
  const customer = await addCustomer({ agencyId: w.buyerA, hotelIds: [w.h1] });

  const notList = await api("POST", "/api/v1/mapping-check", { key: customer.token, body: { mappings: "nope" } });
  assert.equal(notList.status, 400, notList.raw);
  assert.equal(notList.body.code, "VALIDATION_FAILED");
  assert.ok(notList.body.details.fields.mappings);

  const badHotel = await check(customer.token, [{ hotelId: "not-a-uuid", customerHotelCode: "OK-1" }]);
  assert.equal(badHotel.status, 400, badHotel.raw);
  assert.ok(badHotel.body.details.fields["mappings[0].hotelId"]);

  const emptyCode = await check(customer.token, [{ hotelId: w.h1, customerHotelCode: "  " }]);
  assert.equal(emptyCode.status, 400, emptyCode.raw);
  assert.ok(emptyCode.body.details.fields["mappings[0].customerHotelCode"]);
});

// ---------------------------------------------------------------- S4-016i
test("S4-016i the pure checker is deterministic, de-duplicates repeated entries and ignores unrelated hotels", { skip }, async () => {
  const { checkCustomerMappings } = await import("../../server/outbound/mapping-check");
  const products = [
    { id: "h1", name: "Antalya Resort" },
    { id: "h2", name: "Bodrum Resort" }
  ];
  const report = checkCustomerMappings(products, [
    { hotelId: "h1", customerHotelCode: "A-1" },
    { hotelId: "h1", customerHotelCode: "A-1" },
    { hotelId: "other", customerHotelCode: "X-9" }
  ]);
  assert.deepEqual(report.summary, { assigned: 2, mapped: 1, unmapped: 1, unknown: 1, duplicate: 0, conflict: 0, ok: false });
  assert.deepEqual(report.unmapped, [{ hotelId: "h2", name: "Bodrum Resort" }]);
  assert.deepEqual(report.unknown, [{ hotelId: "other", customerHotelCode: "X-9" }]);
  assert.deepEqual(checkCustomerMappings(products, []), checkCustomerMappings(products, []), "deterministic");

  const complete = checkCustomerMappings(products, [
    { hotelId: "h1", customerHotelCode: "A-1" },
    { hotelId: "h2", customerHotelCode: "B-1" }
  ]);
  assert.equal(complete.summary.ok, true);
});
