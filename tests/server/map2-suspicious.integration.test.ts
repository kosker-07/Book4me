// S4-014 / S4-015 (S4.14–S4.15, MAP2): suspicious mapping detection and the freeze crisis flow.
//
// A mapping is suspicious when the same external code (GIATA/JP) points at two hotels, or when the
// supplier quote deviates from our price by more than the detector limit. Freezing a mapping pulls
// its offers from sale, lists the affected bookings, and writes the fix to the audit log.
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "map2-suspicious-integration-secret-32";

let pool: any, server: Server, base: string;
let hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;

async function request(method: string, p: string, token: string, body?: unknown) {
  const r = await fetch(base + p, {
    method,
    headers: { authorization: "Bearer " + token, "content-type": "application/json" },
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
  await pool.query(`TRUNCATE mapping_alerts, email_outbox, mapping_notices, supplier_hotels, agencies, users, hotels, rooms,
    rate_plans, inventory_daily, agency_hotel_sales, bookings, booking_status_history, booking_nights, audit_logs,
    idempotency_keys, fx_rates, login_attempts, vouchers, market_groups, fx_rate_history, proforma_counters CASCADE`);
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
    [uid, "map2-admin@test.local", hashPassword("integration-password-1")]);
  const token = issueSession({ sub: uid, role: "system_admin", agencyId: null, ver: 0 }, process.env.SESSION_SECRET!);
  const r = await request("POST", "/api/admin/distribution-rules", token,
    { sellerAgencyId: a, buyerAgencyId: b, effect: "allow", platformMarginPercent: 0 });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return { a, sub, token, adminId: uid };
}

async function hotel(owner: string, name: string, location: string, price: number, giataCode: string | null = null) {
  const h = randomUUID(), r = randomUUID(), p = randomUUID();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status,giata_code) VALUES ($1,$2,$3,$4,'active',$5)",
    [h, owner, name, location, giataCode]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Deluxe Room')", [r, h]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'AI','EUR',$3::jsonb,$4::jsonb)",
    [p, r, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,$4,9),($1,$3,$4,9)", [p, checkIn, mid, price]);
  return h;
}

/** A supplier row already linked to a canonical hotel, bypassing the matching engine on purpose. */
async function supplierRow(hotelId: string | null, over: Record<string, unknown> = {}) {
  const row = {
    supplier_code: "mock-hb", supplier_hotel_code: randomUUID().slice(0, 8),
    name: "Rixos Premium Belek", location: "Belek", country_code: "TR",
    giata_code: null, jp_code: null, hotel_id: hotelId, status: hotelId ? "matched" : "unmatched",
    match_score: null, match_method: hotelId ? "code" : null, quoted_price: null, quoted_currency: "EUR", ...over
  };
  const cols = Object.keys(row);
  const { rows } = await pool.query(
    `INSERT INTO supplier_hotels(${cols.join(",")}) VALUES (${cols.map((_, i) => "$" + (i + 1)).join(",")}) RETURNING id`,
    cols.map(c => (row as any)[c]));
  return rows[0].id as string;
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
    [uid, `map2-buyer-${uid}@test.local`, hashPassword("integration-password-1"), agencyId]);
  return issueSession({ sub: uid, role: "sub_agency", agencyId, ver: 0 }, process.env.SESSION_SECRET!);
}

async function booking(agencyId: string, hotelId: string, no: string) {
  const plan = (await pool.query("SELECT id FROM rate_plans WHERE room_id IN (SELECT id FROM rooms WHERE hotel_id = $1) LIMIT 1",
    [hotelId])).rows[0].id;
  const id = randomUUID();
  await pool.query(`INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,
      guest_first_name,guest_last_name)
    VALUES($1,$2,$3,$4,$5,$6,$7,1,100,'EUR','pending','Map2','Guest')`,
    [id, no, agencyId, hotelId, plan, checkIn, checkOut]);
  return id;
}

const alerts = async (token: string) => {
  const r = await request("GET", "/api/operator/mappings/alerts", token);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.items as any[];
};

test("S4-014a the same external code linked to two hotels raises a suspicious-match alert", { skip }, async () => {
  const w = await world();
  const S = await import("../../server/mapping/suspicious");
  const a = await hotel(w.a, "Rixos Premium Belek", "Belek", 100, "GIATA-DUP");
  const b = await hotel(w.a, "Rixos Downtown", "Antalya", 120, "GIATA-DUP");
  await supplierRow(a, { giata_code: "GIATA-DUP" });
  await supplierRow(b, { giata_code: "GIATA-DUP" });

  const collisions = S.findCodeCollisions([
    { supplierHotelId: "s1", hotelId: a, giataCode: "GIATA-DUP" },
    { supplierHotelId: "s2", hotelId: b, giataCode: "GIATA-DUP" },
    { supplierHotelId: "s3", hotelId: a, giataCode: "GIATA-OK" }
  ]);
  assert.deepEqual(collisions.map(c => c.code), ["GIATA-DUP"]);

  const run = await request("POST", "/api/operator/mappings/detect", w.token, {});
  assert.equal(run.status, 200, JSON.stringify(run.body));
  assert.ok(run.body.code >= 1, JSON.stringify(run.body));

  const list = await alerts(w.token);
  const dup = list.find((x: any) => x.kind === "duplicate_code");
  assert.ok(dup, "duplicate-code alert is stored");
  assert.deepEqual([...dup.detail.hotels].sort(), [a, b].sort());
});

test("S4-014b an extreme price deviation raises a suspicious-match alert", { skip }, async () => {
  const w = await world();
  const S = await import("../../server/mapping/suspicious");
  assert.equal(S.isExtremeDeviation(100, 140), false, "a 40% gap is normal");
  assert.equal(S.isExtremeDeviation(100, 400), true, "a 300% gap is suspicious");

  const h = await hotel(w.a, "Rixos Premium Belek", "Belek", 100);
  await supplierRow(h, { quoted_price: 400, quoted_currency: "EUR" });

  const run = await request("POST", "/api/operator/mappings/detect", w.token, {});
  assert.equal(run.status, 200, JSON.stringify(run.body));
  assert.ok(run.body.price >= 1, JSON.stringify(run.body));

  const list = await alerts(w.token);
  const alert = list.find((x: any) => x.kind === "price_deviation");
  assert.ok(alert, "price-deviation alert is stored");
  assert.equal(alert.hotelId, h);
  assert.ok(Number(alert.detail.ratio) >= S.PRICE_DEVIATION_LIMIT);

  await request("POST", "/api/operator/mappings/detect", w.token, {});
  const again = (await alerts(w.token)).filter((x: any) => x.kind === "price_deviation");
  assert.equal(again.length, 1, "re-detection does not duplicate the open alert");
});

test("S4-015a freezing a mapping withdraws its offers from sale", { skip }, async () => {
  const w = await world();
  const h = await hotel(w.a, "Rixos Premium Belek", "Belek", 100);
  const mapping = await supplierRow(h);
  const token = await buyerToken(w.sub);

  assert.equal((await offers(token)).length, 1, "hotel sells before the freeze");
  const frozen = await request("POST", `/api/operator/mappings/${mapping}/freeze`, w.token, { reason: "wrong hotel" });
  assert.equal(frozen.status, 200, JSON.stringify(frozen.body));
  assert.equal(frozen.body.status, "frozen");

  assert.deepEqual(await offers(token), [], "a frozen match hides the hotel from search");
  const M = await import("../../server/mapping/service");
  await assert.rejects(M.assertHotelSellable(pool, h), (e: any) => e.code === "MAPPING_FROZEN");
});

test("S4-015b freezing a mapping lists the affected bookings", { skip }, async () => {
  const w = await world();
  const h = await hotel(w.a, "Rixos Premium Belek", "Belek", 100);
  const mapping = await supplierRow(h);
  const b1 = await booking(w.a, h, "B4B-MAP2-1");
  await booking(w.a, h, "B4B-MAP2-2");

  const frozen = await request("POST", `/api/operator/mappings/${mapping}/freeze`, w.token, { reason: "duplicate code" });
  assert.equal(frozen.status, 200, JSON.stringify(frozen.body));
  const ids = (frozen.body.affectedBookings as any[]).map(x => x.id).sort();
  assert.deepEqual(ids, (await pool.query("SELECT id FROM bookings WHERE hotel_id = $1", [h])).rows.map((r: any) => r.id).sort());
  assert.ok(ids.includes(b1));
  assert.equal(frozen.body.affectedBookings.length, 2);
});

test("S4-015c the freeze fix is written to the audit log", { skip }, async () => {
  const w = await world();
  const h = await hotel(w.a, "Rixos Premium Belek", "Belek", 100);
  const mapping = await supplierRow(h);
  await booking(w.a, h, "B4B-MAP2-AUDIT");

  const frozen = await request("POST", `/api/operator/mappings/${mapping}/freeze`, w.token, { reason: "price deviation" });
  assert.equal(frozen.status, 200, JSON.stringify(frozen.body));

  const { rows } = await pool.query(
    "SELECT action, actor_id, after FROM audit_logs WHERE entity_type = 'supplier_hotel' AND entity_id = $1 ORDER BY created_at DESC",
    [mapping]);
  const row = rows.find((r: any) => r.action === "mapping.frozen");
  assert.ok(row, "the freeze is audited");
  assert.equal(row.actor_id, w.adminId);
  assert.equal(row.after.reason, "price deviation");
  assert.equal(row.after.affectedBookings.length, 1);
});
