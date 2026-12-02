// S4.14 (owner decision 23 Nov 2026) — Hotelbeds visibility: operator by default, opened per DMC/sub-agency.
// Tests first (R7): the implementation lands in #527 step 2. CI never calls Hotelbeds: the client is mocked.
//
// Contract the implementation must satisfy (reuse, no second mechanism):
//
//   store   marketplace_distribution_rules gains `supplier text NULL` (migration, number reserved on #60).
//           A supplier rule has seller_agency_id NULL and hotel_id NULL; the seller is the operator.
//           buyer_agency_id NULL = every DMC; a master id = that DMC and its sub-agencies; a sub id = that
//           sub-agency only. Deny always beats allow (the existing D1-D8 precedence).
//           Default with no rule = closed for every DMC and sub-agency. The operator's own search
//           (no scope) still sees supplier offers.
//
//   route   POST/PATCH /api/admin/distribution-rules accept the existing body plus
//             { supplier: "hotelbeds", buyerAgencyId?, effect, platformMarginPercent?, active?, note? }
//           and reject sellerAgencyId together with supplier. Operators only: system_admin and
//           back_office. A DMC or sub-agency user gets 403 (it can never open the supplier for itself).
//           GET lists the rule with `supplier` and seller_agency_id null. Every grant and revoke is
//           audited (distribution_rule.created / distribution_rule.updated), like other rules.
//           Effect is immediate (well inside the 1 h bound): no cache.
//
//   search  POST /api/agency/searches with `supplier_test: "hotelbeds"` adds supplier offers only when
//           the effective scope is granted. A system_admin may scope with `agencyId` (DMC or sub) or
//           leave it out (own search = granted). A sub_agency may ask for its own scope and gets offers
//           only when granted. Otherwise the flag is ignored silently: the response is byte-identical
//           to the same request without it and Hotelbeds is never called (no hint that it exists).
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import type { Pool } from "pg";
import { VALID_TERMS } from "./fixtures/rate-plan-terms";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "hotelbeds-grant-integration-secret";
delete process.env.HOTELBEDS_API_KEY;
delete process.env.HOTELBEDS_SECRET;

const PATH = "/api/agency/searches";
const RULES = "/api/admin/distribution-rules";
const DAY = 86_400_000;
const day = (n: number) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);
const stay = { checkIn: day(40), checkOut: day(42) };

let db: Pool, server: Server, base: string;
let issueSession: (payload: any, secret: string) => string;
let setHotelbedsClientForTests: (factory: (() => any) | null) => void;

let operator: string, office: string, masterA: string;
let subA1User: string, subA2User: string, subB1User: string;
let dmcA: string, dmcB: string, subA1: string, subA2: string, subB1: string;
let hotel: string, plan: string;

const request = async (method: string, path: string, token: string, body?: unknown) => {
  const r = await fetch(base + path, {
    method,
    headers: { authorization: "Bearer " + token, "content-type": "application/json", "x-requested-with": "bed4book" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await r.text();
  const isJson = (r.headers.get("content-type") || "").includes("json");
  return { status: r.status, raw, body: isJson && raw ? JSON.parse(raw) as any : null };
};

const searchBody = (extra: Record<string, unknown> = {}) => ({
  checkIn: stay.checkIn, checkOut: stay.checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
  roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"],
  ...extra,
});

const availabilityPayload = () => ({
  hotels: {
    hotels: [{
      code: "HBT-PMI-1", name: "TEST Mallorca Bay", categoryCode: "4EST",
      destinationCode: "PMI", zoneName: "Playa de Palma",
      rooms: [{
        code: "DBL", name: "Double Room",
        rates: [{
          rateKey: "20261201|20261203|W|1|123|DBL|BB|TR|RO|1~2~0",
          rateType: "BOOKABLE", net: "200.00", boardCode: "BB", boardName: "Bed and Breakfast",
          rateClass: "NOR", rooms: 1, adults: 2, children: 0,
          cancellationPolicies: { cancelPolicy: [{ from: "2020-01-01T00:00:00", amount: "200.00", currency: "EUR" }] },
        }],
      }],
    }],
  },
});

/** Mocked Hotelbeds client: `availability` counts the calls so "no hint" can be proven. */
const installMock = () => {
  const calls: any[] = [];
  const client = {
    signatureFor: () => "signature",
    availability: async (input: any) => { calls.push(input); return availabilityPayload(); },
    checkRate: async () => { throw new Error("unexpected checkRate"); },
    book: async () => { throw new Error("unexpected book"); },
    findByClientReference: async () => { throw new Error("unexpected findByClientReference"); },
    status: async () => { throw new Error("unexpected status"); },
    bookingDetail: async () => { throw new Error("unexpected bookingDetail"); },
    cancel: async () => { throw new Error("unexpected cancel"); },
  };
  setHotelbedsClientForTests(() => client as any);
  return calls;
};

const supplierOffers = (body: any) => (body.results as any[]).filter((item: any) => item.source === "supplier");
/** quoteId is signed per request (random token), so "same response" is compared without it. */
const bareResults = (body: any) => ({
  results: (body.results as any[]).map(({ quoteId: _q, ...rest }: any) => rest),
  pagination: body.pagination,
});

const grant = (extra: Record<string, unknown>) => {
  const effect = (extra.effect as string | undefined) ?? "allow";
  return request("POST", RULES, operator, {
    supplier: "hotelbeds", effect, ...(effect === "allow" ? { platformMarginPercent: 0 } : {}), ...extra,
  });
};

before(async () => {
  if (skip) return;
  ({ pool: db } = await import("../../server/db") as any);
  ({ issueSession } = await import("../../server/security") as any);
  ({ setHotelbedsClientForTests } = await import("../../server/suppliers/hotelbeds/smoke-routes"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});

after(async () => {
  if (skip) return;
  setHotelbedsClientForTests(null);
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.end();
});

beforeEach(async () => {
  if (skip) return;
  setHotelbedsClientForTests(null);
  await db.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales,
    marketplace_distribution_rules, bookings, booking_status_history, booking_nights, audit_logs, idempotency_keys,
    fx_rates, login_attempts, vouchers, market_groups, fx_rate_history, proforma_counters CASCADE`);
  await db.query(`INSERT INTO platform_settings(id,legal_name,address,tax_office,tax_number)
    VALUES (1,'BED4BOOK Turizm A.Ş.','Antalya, TR','Antalya Kurumlar','1234567890')
    ON CONFLICT (id) DO UPDATE SET legal_name=EXCLUDED.legal_name`);
  await db.query("UPDATE platform_settings SET supplier_test_markup_percent = 0 WHERE id = 1").catch(() => undefined);

  dmcA = randomUUID(); dmcB = randomUUID();
  subA1 = randomUUID(); subA2 = randomUUID(); subB1 = randomUUID();
  hotel = randomUUID(); plan = randomUUID();
  const secret = process.env.SESSION_SECRET!;
  await db.query("INSERT INTO agencies(id,name,type) VALUES ($1,'Grant DMC A','master'),($2,'Grant DMC B','master')", [dmcA, dmcB]);
  await db.query(`INSERT INTO agencies(id,name,type,parent_agency_id) VALUES
    ($1,'Grant Sub A1','sub',$4),($2,'Grant Sub A2','sub',$4),($3,'Grant Sub B1','sub',$5)`,
    [subA1, subA2, subB1, dmcA, dmcB]);

  const users: [string, string, string | null][] = [
    ["system_admin", "operator", null],
    ["back_office", "office-user", null],
    ["master_agency", "master-a", dmcA],
    ["sub_agency", "sub-a1", subA1],
    ["sub_agency", "sub-a2", subA2],
    ["sub_agency", "sub-b1", subB1],
  ];
  const tokens: Record<string, string> = {};
  for (const [role, email, agencyId] of users) {
    const id = randomUUID();
    await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x',$3,$4)", [id, email + "@test.local", role, agencyId]);
    tokens[email] = issueSession({ sub: id, role, agencyId, ver: 0 }, secret);
  }
  operator = tokens["operator"]; office = tokens["office-user"]; masterA = tokens["master-a"];
  subA1User = tokens["sub-a1"]; subA2User = tokens["sub-a2"]; subB1User = tokens["sub-b1"];

  const room = randomUUID();
  await db.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'Grant Own Hotel','Antalya','active')", [hotel, dmcA]);
  await db.query("INSERT INTO rooms(id,hotel_id,name) VALUES($1,$2,'Double')", [room, hotel]);
  await db.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms)
    VALUES($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)`,
    [plan, room, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  await db.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES($1,$2,100,5),($1,$3,100,5)",
    [plan, stay.checkIn, day(41)]);
  // Only sub A1 has a publication, so it always has one own result to compare against.
  await db.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value,active) VALUES($1,$2,$3,'percent',0,true)",
    [subA1, hotel, plan]);
});

test("HB-GRANT-1 default closed: no grant means no supplier offers, no supplier call, no hint", { skip }, async () => {
  const calls = installMock();
  const baseline = await request("POST", PATH, operator, searchBody({ agencyId: subA1 }));
  assert.equal(baseline.status, 200, baseline.raw);
  assert.equal(supplierOffers(baseline.body).length, 0);
  assert.equal(baseline.body.results.length, 1, "own published result only");

  const asked = await request("POST", PATH, operator, searchBody({ agencyId: subA1, supplier_test: "hotelbeds" }));
  assert.equal(asked.status, 200, asked.raw);
  assert.equal(supplierOffers(asked.body).length, 0, "closed by default");
  assert.deepEqual(bareResults(asked.body), bareResults(baseline.body), "byte-identical, the flag is ignored");
  assert.equal(calls.length, 0, "Hotelbeds is never called when not granted");

  // A sub-agency asking for itself is ignored the same way.
  const subAsked = await request("POST", PATH, subA1User, searchBody({ supplier_test: "hotelbeds" }));
  assert.equal(subAsked.status, 200, subAsked.raw);
  const subPlain = await request("POST", PATH, subA1User, searchBody());
  assert.equal(supplierOffers(subAsked.body).length, 0);
  assert.deepEqual(bareResults(subAsked.body), bareResults(subPlain.body));
  assert.equal(calls.length, 0);

  // The operator's own search (no scope) is the one place that always sees the supplier.
  const own = await request("POST", PATH, operator, searchBody({ supplier_test: "hotelbeds" }));
  assert.equal(own.status, 200, own.raw);
  assert.equal(supplierOffers(own.body).length, 1, "operator sees supplier inventory by default");
  assert.equal(calls.length, 1);
});

test("HB-GRANT-2 one DMC opened by the operator: that DMC and its sub-agencies only", { skip }, async () => {
  const created = await grant({ buyerAgencyId: dmcA });
  assert.equal(created.status, 201, created.raw);
  assert.equal(created.body.supplier, "hotelbeds");
  assert.equal(created.body.seller_agency_id, null);
  assert.equal(created.body.effect, "allow");

  const listed = await request("GET", RULES, operator);
  assert.equal(listed.status, 200);
  const row = (listed.body.items as any[]).find((item) => item.id === created.body.id);
  assert.ok(row, "the rule is listed");
  assert.equal(row.supplier, "hotelbeds");
  assert.equal(Number(row.platform_margin_percent), 0, "D8: the platform margin is stored and listed");

  const margin = await request("PATCH", `${RULES}/${created.body.id}`, operator, { platformMarginPercent: 7.5 });
  assert.equal(margin.status, 200, margin.raw);
  const relisted = await request("GET", RULES, operator);
  const updated = (relisted.body.items as any[]).find((item) => item.id === created.body.id);
  assert.equal(Number(updated.platform_margin_percent), 7.5, "D8: PATCH persists the platform margin");

  installMock();
  const inA1 = await request("POST", PATH, operator, searchBody({ agencyId: subA1, supplier_test: "hotelbeds" }));
  assert.equal(inA1.status, 200, inA1.raw);
  assert.equal(supplierOffers(inA1.body).length, 1, "a sub-agency of the granted DMC sees the supplier");

  const inB1 = await request("POST", PATH, operator, searchBody({ agencyId: subB1, supplier_test: "hotelbeds" }));
  assert.equal(inB1.status, 200, inB1.raw);
  assert.equal(supplierOffers(inB1.body).length, 0, "another DMC stays closed");

  const subSelf = await request("POST", PATH, subA1User, searchBody({ supplier_test: "hotelbeds" }));
  assert.equal(subSelf.status, 200, subSelf.raw);
  assert.equal(supplierOffers(subSelf.body).length, 1, "the granted sub-agency may ask for itself");

  const subB = await request("POST", PATH, subB1User, searchBody({ supplier_test: "hotelbeds" }));
  assert.equal(subB.status, 200, subB.raw);
  assert.equal(supplierOffers(subB.body).length, 0);
});

test("HB-GRANT-3 per sub-agency: a sub-only grant does not open its siblings", { skip }, async () => {
  const created = await grant({ buyerAgencyId: subA2 });
  assert.equal(created.status, 201, created.raw);
  installMock();

  const granted = await request("POST", PATH, subA2User, searchBody({ supplier_test: "hotelbeds" }));
  assert.equal(granted.status, 200, granted.raw);
  assert.equal(supplierOffers(granted.body).length, 1);

  const sibling = await request("POST", PATH, subA1User, searchBody({ supplier_test: "hotelbeds" }));
  assert.equal(supplierOffers(sibling.body).length, 0, "a sibling sub-agency is not opened by a sub grant");

  const parentScoped = await request("POST", PATH, operator, searchBody({ agencyId: subA2, supplier_test: "hotelbeds" }));
  assert.equal(supplierOffers(parentScoped.body).length, 1);
});

test("HB-GRANT-4 a DMC or sub-agency can never open the supplier for itself", { skip }, async () => {
  const created = await grant({ buyerAgencyId: dmcA });
  assert.equal(created.status, 201, created.raw);

  for (const [who, token] of [["master", masterA], ["sub", subA1User]] as const) {
    const post = await request("POST", RULES, token, { supplier: "hotelbeds", buyerAgencyId: dmcB, effect: "allow", platformMarginPercent: 0 });
    assert.equal(post.status, 403, `${who} POST must be forbidden: ${post.raw}`);
    const patch = await request("PATCH", `${RULES}/${created.body.id}`, token, { effect: "deny" });
    assert.equal(patch.status, 403, `${who} PATCH must be forbidden: ${patch.raw}`);
  }
  // The back office is an operator role and may manage the list like system_admin.
  const officePost = await request("POST", RULES, office, { supplier: "hotelbeds", buyerAgencyId: dmcB, effect: "allow", platformMarginPercent: 0 });
  assert.equal(officePost.status, 201, officePost.raw);
});

test("HB-GRANT-5 closed wins over open and both changes are immediate", { skip }, async () => {
  const allow = await grant({ buyerAgencyId: dmcA });
  const deny = await grant({ buyerAgencyId: subA1, effect: "deny" });
  assert.equal(allow.status, 201, allow.raw);
  assert.equal(deny.status, 201, deny.raw);
  installMock();

  const closed = await request("POST", PATH, operator, searchBody({ agencyId: subA1, supplier_test: "hotelbeds" }));
  assert.equal(supplierOffers(closed.body).length, 0, "deny beats allow");
  const openSibling = await request("POST", PATH, operator, searchBody({ agencyId: subA2, supplier_test: "hotelbeds" }));
  assert.equal(supplierOffers(openSibling.body).length, 1, "the rest of the DMC stays open");

  const reopen = await request("PATCH", `${RULES}/${deny.body.id}`, operator, { active: false });
  assert.equal(reopen.status, 200, reopen.raw);
  const afterReopen = await request("POST", PATH, operator, searchBody({ agencyId: subA1, supplier_test: "hotelbeds" }));
  assert.equal(supplierOffers(afterReopen.body).length, 1, "deactivating the deny takes effect at once");

  const close = await request("PATCH", `${RULES}/${allow.body.id}`, operator, { active: false });
  assert.equal(close.status, 200, close.raw);
  const afterClose = await request("POST", PATH, operator, searchBody({ agencyId: subA2, supplier_test: "hotelbeds" }));
  assert.equal(supplierOffers(afterClose.body).length, 0, "deactivating the allow takes effect at once");
});

test("HB-GRANT-6 every grant and revoke is audited", { skip }, async () => {
  const created = await grant({ buyerAgencyId: dmcA, note: "owner decision 23 Nov" });
  assert.equal(created.status, 201, created.raw);
  await request("PATCH", `${RULES}/${created.body.id}`, operator, { active: false });

  const rows = (await db.query(
    `SELECT action, entity_type, entity_id, actor_id, after FROM audit_logs
      WHERE entity_type = 'distribution_rule' AND entity_id = $1 ORDER BY created_at`, [created.body.id])).rows;
  assert.equal(rows.length, 2, JSON.stringify(rows));
  assert.deepEqual(rows.map((row) => row.action), ["distribution_rule.created", "distribution_rule.updated"]);
  assert.equal(rows[0].after.supplier, "hotelbeds");
  assert.equal(rows[1].after.active, false);
});

test("HB-GRANT-7 an inactive buyer DMC or sub gets nothing (D7), and reactivation opens at once", { skip }, async () => {
  const created = await grant({ buyerAgencyId: dmcA });
  assert.equal(created.status, 201, created.raw);
  installMock();

  await db.query("UPDATE agencies SET active = false WHERE id = $1", [dmcA]);
  const inactiveDmc = await request("POST", PATH, operator, searchBody({ agencyId: subA1, supplier_test: "hotelbeds" }));
  assert.equal(inactiveDmc.status, 200, inactiveDmc.raw);
  assert.equal(supplierOffers(inactiveDmc.body).length, 0, "an inactive buyer DMC gets nothing");

  await db.query("UPDATE agencies SET active = true WHERE id = $1", [dmcA]);
  const back = await request("POST", PATH, operator, searchBody({ agencyId: subA1, supplier_test: "hotelbeds" }));
  assert.equal(supplierOffers(back.body).length, 1, "reactivation takes effect at once");

  // D7's other half: the sub of an inactive DMC is refused outright, never served a closed result set.
  await db.query("UPDATE agencies SET active = false WHERE id = $1", [dmcA]);
  const subOwn = await request("POST", PATH, subA1User, searchBody({ supplier_test: "hotelbeds" }));
  assert.deepEqual([subOwn.status, subOwn.body?.error], [403, "PARENT_SUSPENDED"]);
});

// S4-049 / step 3: the supplier product follows the normal sell-price chain (net + platform sell markup)
// for the operator and for a granted buyer alike, and the buyer never sees the supplier name or the net.
test("HB-GRANT-8 the price chain applies as for any other product and the buyer sees no supplier or net", { skip }, async () => {
  const created = await grant({ buyerAgencyId: dmcA });
  assert.equal(created.status, 201, created.raw);
  await db.query("UPDATE platform_settings SET supplier_test_markup_percent = 25 WHERE id = 1");
  installMock();

  const asOperator = await request("POST", PATH, operator, searchBody({ agencyId: subA1, supplier_test: "hotelbeds" }));
  const asBuyer = await request("POST", PATH, subA1User, searchBody({ supplier_test: "hotelbeds" }));
  for (const [who, res] of [["operator", asOperator], ["buyer", asBuyer]] as const) {
    assert.equal(res.status, 200, `${who}: ${res.raw}`);
    const offers = supplierOffers(res.body);
    assert.equal(offers.length, 1, who);
    const offer = offers[0];
    // Mock net is 200.00 EUR for two nights; the platform sell markup of 25% makes the shown total 250.00.
    assert.equal(offer.total, "250.00", `${who}: net + markup is the shown price`);
    assert.equal(offer.currency, "EUR");
    assert.equal(offer.nights.length, 2);
    const nightsMinor = offer.nights.reduce((sum: number, n: any) => sum + Math.round(Number(n.price) * 100), 0);
    assert.equal(nightsMinor, 25000, `${who}: the nightly split adds up to the total`);
    // Same offer shape as any marketplace result: the exact key set of the supplier offer is pinned,
    // so an unexpected new field fails instead of slipping through an allow/deny list.
    const expectedKeys = [
      "adults", "amenities", "board", "boardCode", "cancellationPolicy", "checkIn", "checkOut",
      "children", "currency", "distanceKm", "freeCancelUntil", "freeCancellation", "hotel", "nights",
      "prepayBy", "prepaymentRequired", "quoteId", "recheck", "room", "rooms", "source", "total",
    ];
    assert.deepEqual(Object.keys(offer).sort(), expectedKeys, `${who}: exact supplier offer keys`);
    // The supplier-only keys are the booking route and the occupancy echo; every other supplier key
    // must also exist on an own-inventory offer of the same response (lead decision 2 Dec).
    const ownOffer = (res.body.results as any[]).find((item) => item.source !== "supplier");
    assert.ok(ownOffer, `${who}: an own-inventory offer to compare against`);
    const ownKeys = new Set(Object.keys(ownOffer));
    for (const key of expectedKeys) {
      if (!["adults", "children", "recheck", "source"].includes(key)) {
        assert.ok(ownKeys.has(key), `${who}: the own-inventory offer also has ${key}`);
      }
    }
    assert.ok(!res.raw.toLowerCase().includes("hotelbeds"), `${who}: the supplier name never reaches a search response`);
    assert.ok(!res.raw.includes("\"net\"") && !res.raw.includes("rateKey"), `${who}: net and rateKey stay in the signed quote`);
  }
  assert.equal(asBuyer.body.results.find((item: any) => item.source === "supplier").total,
    asOperator.body.results.find((item: any) => item.source === "supplier").total, "the chain is the same for both");
});

