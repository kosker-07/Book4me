// S4-011 / S4-012 / S4-013 (S4.11–S4.13): supplier hotel mapping.
//
// A supplier hotel is mapped to one canonical hotel:
//   - a GIATA or JP code that matches a hotel maps directly (no scoring, no review);
//   - without a code the name+city score decides: high score auto-matches, mid score waits in the
//     operator review queue, low score stays unmatched.
// A hotel with a pending (or not yet confirmed) supplier mapping is not sellable: it never appears in
// search and a booking for it is refused. Every pending match produces one operator notice per day;
// the notice is flagged urgent once the match is overdue; it stops once the match is approved or rejected.
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "map1-mapping-integration-secret-at-least-32";

let pool: any, server: Server, base: string;
let hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;

async function request(method: string, p: string, token: string, body?: unknown) {
  const r = await fetch(base + p, {
    method,
    headers: { authorization: "Bearer " + token, "content-type": "application/json", "Idempotency-Key": randomUUID() },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await r.text();
  return { status: r.status, body: (r.headers.get("content-type") ?? "").includes("json") ? JSON.parse(raw) : raw };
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
  await pool.query(`TRUNCATE email_outbox, mapping_notices, supplier_hotels, agencies, users, hotels, rooms, rate_plans, inventory_daily,
    agency_hotel_sales, bookings, booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates,
    login_attempts, vouchers, market_groups, fx_rate_history, proforma_counters CASCADE`);
});

const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const checkIn = day(40), mid = day(41), checkOut = day(42);

async function world() {
  const id = () => randomUUID();
  const a = id(), b = id(), sub = id();
  for (const [agencyId, name, type, parent] of [[a, "Seller A", "master", null], [b, "Seller B", "master", null], [sub, "Buyer Sub", "sub", b]])
    await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,$2,$3,$4)", [agencyId, name, type, parent]);
  const uid = id();
  await pool.query("INSERT INTO users(id,email,password_hash,role) VALUES ($1,$2,$3,'system_admin')",
    [uid, "map1-admin@test.local", hashPassword("integration-password-1")]);
  const token = issueSession({ sub: uid, role: "system_admin", agencyId: null, ver: 0 }, process.env.SESSION_SECRET!);
  const r = await request("POST", "/api/admin/distribution-rules", token,
    // Distribution rules target master DMCs; the sub agency inherits its parent's rules.
    { sellerAgencyId: a, buyerAgencyId: b, effect: "allow", platformMarginPercent: 0 });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return { a, sub, token };
}

async function hotel(owner: string, name: string, location: string, price: number) {
  const h = randomUUID(), r = randomUUID(), p = randomUUID();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,$3,$4,'active')", [h, owner, name, location]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Deluxe Room')", [r, h]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'AI','EUR',$3::jsonb,$4::jsonb)",
    [p, r, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,$4,9),($1,$3,$4,9)", [p, checkIn, mid, price]);
  return h;
}

async function offers(token: string) {
  const r = await request("POST", "/api/agency/searches", token, {
    checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
    roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"]
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.results as any[];
}

async function buyerToken(agencyId: string) {
  const uid = randomUUID();
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,'sub_agency',$4)",
    [uid, `map1-buyer-${uid}@test.local`, hashPassword("integration-password-1"), agencyId]);
  return issueSession({ sub: uid, role: "sub_agency", agencyId, ver: 0 }, process.env.SESSION_SECRET!);
}

const supplier = (over: Record<string, unknown>) => ({
  supplierId: "mock-hb", supplierHotelCode: randomUUID().slice(0, 8),
  name: "Rixos Premium Belek", location: "Belek", countryCode: "TR",
  giataCode: null, jpCode: null, ...over
});

test("S4-011a a supplier hotel with a matching GIATA or JP code maps directly", { skip }, async () => {
  const w = await world();
  const h = await hotel(w.a, "Rixos Premium Belek", "Belek", 100);
  await pool.query("UPDATE hotels SET giata_code = $2 WHERE id = $1", [h, "GIATA-1234"]);
  const E = await import("../../server/mapping/engine");
  const M = await import("../../server/mapping/service");

  assert.equal(E.decideMatch({ score: 0, codeMatch: true }), "matched", "a code hit never needs review");

  const byGiata = await M.matchSupplierHotel(pool, supplier({ giataCode: "GIATA-1234", name: "Rixos Prem. Belek" }));
  assert.equal(byGiata.status, "matched");
  assert.equal(byGiata.method, "code");
  assert.equal(byGiata.hotelId, h);

  await pool.query("UPDATE hotels SET jp_code = $2 WHERE id = $1", [h, "JP-77"]);
  const byJp = await M.matchSupplierHotel(pool, supplier({ jpCode: "JP-77" }));
  assert.equal(byJp.status, "matched");
  assert.equal(byJp.hotelId, h);
});

test("S4-011b a code-less supplier hotel is scored; a high score auto-matches", { skip }, async () => {
  const w = await world();
  const h = await hotel(w.a, "Rixos Premium Belek", "Belek", 100);
  const E = await import("../../server/mapping/engine");
  const M = await import("../../server/mapping/service");

  const score = E.scoreHotelMatch({ name: "Rixos Premium Belek", location: "Belek" },
    { name: "RİXOS PREMIUM BELEK HOTEL", location: "Belek, Antalya" });
  assert.ok(score.score >= E.MATCH_AUTO_THRESHOLD, `expected auto score, got ${score.score}`);

  const result = await M.matchSupplierHotel(pool, supplier({ name: "RİXOS PREMIUM BELEK HOTEL", location: "Belek, Antalya" }));
  assert.equal(result.status, "matched");
  assert.equal(result.method, "score");
  assert.equal(result.hotelId, h);
});

test("S4-011c a mid score waits in the operator review queue and is approved there", { skip }, async () => {
  const w = await world();
  const h = await hotel(w.a, "Rixos Premium Belek", "Belek", 100);
  const E = await import("../../server/mapping/engine");
  const M = await import("../../server/mapping/service");

  const scored = E.scoreHotelMatch({ name: "Rixos Premium Belek", location: "Belek" },
    { name: "Rixos Premium Palace Belek", location: "Belek" });
  assert.ok(scored.score >= E.MATCH_REVIEW_THRESHOLD && scored.score < E.MATCH_AUTO_THRESHOLD,
    `expected review score, got ${scored.score}`);

  const pending = await M.matchSupplierHotel(pool, supplier({ name: "Rixos Premium Palace Belek" }));
  assert.equal(pending.status, "pending");
  assert.equal(pending.hotelId, h, "the best candidate is attached for the operator");

  const queue = await request("GET", "/api/operator/mappings/pending", w.token);
  assert.equal(queue.status, 200, JSON.stringify(queue.body));
  const item = (queue.body.items as any[]).find((x: any) => x.id === pending.id);
  assert.ok(item, "pending match is listed");
  assert.equal(item.status, "pending");
  assert.ok(Number(item.score) > 0);

  const approved = await request("POST", `/api/operator/mappings/${pending.id}/approve`, w.token, {});
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.equal(approved.body.status, "matched");
  assert.equal(approved.body.hotelId, h);
});

test("S4-012 an unconfirmed supplier hotel is not in search and cannot be sold; approving it sells it", { skip }, async () => {
  const w = await world();
  const h = await hotel(w.a, "Rixos Premium Belek", "Belek", 100);
  const token = await buyerToken(w.sub);
  const M = await import("../../server/mapping/service");
  const pending = await M.matchSupplierHotel(pool, supplier({ name: "Rixos Premium Palace Belek" }));

  assert.deepEqual(await offers(token), [], "pending mapping hides the hotel from search");
  await assert.rejects(M.assertHotelSellable(pool, h), (e: any) => e.code === "MAPPING_NOT_CONFIRMED");

  const approved = await request("POST", `/api/operator/mappings/${pending.id}/approve`, w.token, {});
  assert.equal(approved.status, 200, JSON.stringify(approved.body));

  const list = await offers(token);
  assert.equal(list.length, 1, JSON.stringify(list.map((o: any) => o.hotel.name)));
  assert.equal(list[0].hotel.id, h);
  await M.assertHotelSellable(pool, h);
});

test("S4-012 a direct booking of an unconfirmed-mapped hotel is refused by the sale gate", { skip }, async () => {
  const w = await world();
  const h = await hotel(w.a, "Rixos Premium Belek", "Belek", 100);
  const token = await buyerToken(w.sub);
  const M = await import("../../server/mapping/service");
  const book = (quoteId: string) => request("POST", "/api/agency/bookings", token, {
    quoteId,
    guest: { firstName: "Test", lastName: "Guest", adults: 2, children: 0, childAges: [], email: "map1-buyer@test.local", phone: "+905551112233", nationality: "TR" },
    otherGuests: [{ firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" }],
    operationNote: "Direct booking"
  });

  // Quote while the hotel is still sellable, then make the mapping pending: the quote stays signed but the
  // booking path must re-check the sale gate for a direct booking that never went through search.
  const [quoted] = await offers(token);
  assert.ok(quoted, "a sellable hotel issues a quote before the mapping is pending");
  const pending = await M.matchSupplierHotel(pool, supplier({ name: "Rixos Premium Palace Belek" }));
  assert.equal(pending.status, "pending");
  assert.equal(pending.hotelId, h);

  const refused = await book(quoted.quoteId);
  assert.equal(refused.status, 409, JSON.stringify(refused.body));
  assert.equal((refused.body as any).error, "MAPPING_NOT_CONFIRMED", "the booking path enforces the sale gate");
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM bookings")).rows[0].n, 0, "no booking row is written");

  const approved = await request("POST", `/api/operator/mappings/${pending.id}/approve`, w.token, {});
  assert.equal(approved.status, 200, JSON.stringify(approved.body));

  const [confirmed] = await offers(token);
  assert.ok(confirmed, "approving the mapping makes the hotel sellable again");
  const booked = await book(confirmed.quoteId);
  assert.equal(booked.status, 201, JSON.stringify(booked.body));
  assert.equal(booked.body.status, "pending");
});

test("S4-012 a re-sync never overrides an operator decision", { skip }, async () => {
  const w = await world();
  const h = await hotel(w.a, "Rixos Premium Belek", "Belek", 100);
  const M = await import("../../server/mapping/service");
  const input = (code: string) => supplier({ supplierHotelCode: code, name: "Rixos Premium Palace Belek" });

  const approvedCode = randomUUID().slice(0, 8);
  const first = await M.matchSupplierHotel(pool, input(approvedCode));
  const approved = await request("POST", `/api/operator/mappings/${first.id}/approve`, w.token, {});
  assert.equal(approved.status, 200, JSON.stringify(approved.body));

  const resynced = await M.matchSupplierHotel(pool, input(approvedCode));
  assert.equal(resynced.status, "matched", "a re-sync keeps the approved decision");
  assert.equal(resynced.hotelId, h);
  const kept = (await pool.query("SELECT status, hotel_id FROM supplier_hotels WHERE id = $1", [first.id])).rows[0];
  assert.deepEqual(kept, { status: "matched", hotel_id: h });

  const rejectedCode = randomUUID().slice(0, 8);
  const second = await M.matchSupplierHotel(pool, input(rejectedCode));
  const rejected = await request("POST", `/api/operator/mappings/${second.id}/reject`, w.token, { note: "wrong hotel" });
  assert.equal(rejected.status, 200, JSON.stringify(rejected.body));

  const again = await M.matchSupplierHotel(pool, input(rejectedCode));
  assert.equal(again.status, "rejected", "a re-sync keeps the rejection");
  assert.equal(again.hotelId, null);
  const stillRejected = (await pool.query("SELECT status, hotel_id FROM supplier_hotels WHERE id = $1", [second.id])).rows[0];
  assert.deepEqual(stillRejected, { status: "rejected", hotel_id: null });
  assert.deepEqual(await M.runMappingNoticeJob(pool, new Date("2026-03-10T06:00:00Z")), { created: 0, urgent: 0 },
    "a rejected match does not re-enter the notice queue");
});

test("S4-013 daily notice per pending match, urgent when overdue, stops after reject", { skip }, async () => {
  const w = await world();
  await hotel(w.a, "Rixos Premium Belek", "Belek", 100);
  const M = await import("../../server/mapping/service");
  const pending = await M.matchSupplierHotel(pool, supplier({ name: "Rixos Premium Palace Belek" }));

  const clock = new Date("2026-03-10T06:00:00Z");
  assert.deepEqual(await M.runMappingNoticeJob(pool, clock), { created: 1, urgent: 0 });
  assert.deepEqual(await M.runMappingNoticeJob(pool, new Date("2026-03-10T18:00:00Z")), { created: 0, urgent: 0 },
    "one notice per pending match per day");

  await pool.query("UPDATE supplier_hotels SET created_at = $2 WHERE id = $1", [pending.id, "2026-03-01T06:00:00Z"]);
  assert.deepEqual(await M.runMappingNoticeJob(pool, new Date("2026-03-11T06:00:00Z")), { created: 1, urgent: 1 },
    "overdue match is flagged urgent");

  const rejected = await request("POST", `/api/operator/mappings/${pending.id}/reject`, w.token, { note: "wrong hotel" });
  assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
  assert.equal(rejected.body.status, "rejected");
  assert.deepEqual(await M.runMappingNoticeJob(pool, new Date("2026-03-12T06:00:00Z")), { created: 0, urgent: 0 },
    "a rejected match stops notifying");
});

test("S4-013 an operator digest mail is queued once per day with the urgent count", { skip }, async () => {
  const w = await world();
  await hotel(w.a, "Rixos Premium Belek", "Belek", 100);
  const M = await import("../../server/mapping/service");
  const N = await import("../../server/mapping/notice-worker");
  const old = process.env.OWNER_EMAIL;
  process.env.OWNER_EMAIL = "map1-owner@test.local";
  try {
    const pending = await M.matchSupplierHotel(pool, supplier({ name: "Rixos Premium Palace Belek" }));
    await pool.query("UPDATE supplier_hotels SET created_at = '2026-03-01T06:00:00Z' WHERE id = $1", [pending.id]);
    assert.deepEqual(await N.runMappingNoticeDigest(pool, new Date("2026-03-10T06:05:00Z")), { sent: true, pending: 1, urgent: 1 });
    assert.deepEqual(await N.runMappingNoticeDigest(pool, new Date("2026-03-10T18:05:00Z")), { sent: false, pending: 1, urgent: 1 },
      "one digest per day");
    const mail = await pool.query("SELECT subject, text_body FROM email_outbox WHERE kind = 'mapping_notice'");
    assert.equal(mail.rowCount, 1, "single digest mail queued");
    assert.match(mail.rows[0].subject, /eşleşme/i);
  } finally {
    if (old === undefined) delete process.env.OWNER_EMAIL; else process.env.OWNER_EMAIL = old;
  }
});
