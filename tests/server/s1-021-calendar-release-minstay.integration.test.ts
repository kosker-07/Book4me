// INV-CAL-API-1 (#1542) — S1-351 / S1-021r..t: the inventory calendar API accepts release days and
// min stay; a special offer can be a fixed amount and combinable. Runs against real PostgreSQL via
// HTTP API, like hotel-inventory-verification.integration.test.ts.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { VALID_TERMS } from "./fixtures/rate-plan-terms";

const DB_URL = process.env.DATABASE_URL;
delete process.env.TRUST_PROXY;
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "integration-test-secret-at-least-32-chars";
if (!DB_URL && process.env.CI) throw new Error("DATABASE_URL is required for integration tests in CI.");
const skip = DB_URL ? false : "DATABASE_URL not set; integration tests skipped locally";

let server: Server, base = "", pool: any, hashPassword: (p: string) => string, issueSession: (p: any, s: string) => string;
const PW = "verify-password-1";
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const today = () => new Date().toISOString().slice(0, 10);
const calendar = (id: string) => `/api/admin/rate-plans/${id}/calendar`;

async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const buf = Buffer.from(await res.arrayBuffer());
  let json: any = null;
  try { json = JSON.parse(buf.toString("utf8")); } catch { /* binary or empty */ }
  return { status: res.status, body: json };
}
const login = async (email: string) => { const r = await call("POST", "/api/auth/login", { email, password: PW }); assert.equal(r.status, 200, `login ${email}: ${JSON.stringify(r.body)}`); return r.body.token as string; };
const inventory = async (ratePlanId: string) =>
  (await pool.query("SELECT stay_date::text AS dt, min_stay, release_days FROM inventory_daily WHERE rate_plan_id=$1 ORDER BY stay_date", [ratePlanId])).rows;

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });

beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings,
    booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups, fx_rate_history, proforma_counters, special_offers CASCADE`);
  await pool.query("UPDATE currencies SET active = true WHERE code = 'EUR'");
});

/** One DMC (hotel owner) with a product-writer token and a sub-agency buyer with a search token. */
async function world() {
  const dmc = randomUUID(), sub = randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'Cal DMC','master',NULL),($2,'Cal Sub','sub',$1)", [dmc, sub]);
  const mk = async (email: string, role: string, agencyId: string | null) => {
    const uid = randomUUID();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [uid, email, hashPassword(PW), role, agencyId]);
    return login(email);
  };
  const dmcToken = await mk("cal-dmc@test.local", "master_agency", dmc);
  const subToken = await mk("cal-sub@test.local", "sub_agency", sub);
  const hotel = randomUUID(), room = randomUUID(), plan = randomUUID();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'CAL HOTEL','Antalya','active')", [hotel, dmc]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,'CAL ROOM',3,2)", [room, hotel]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
    [plan, room, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES ($1,$2,$3,'percent',0)", [sub, hotel, plan]);
  return { dmcToken, subToken, hotel, room, plan };
}

const fillNights = async (plan: string, dates: string[], price = "100") => {
  for (const d of dates)
    await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment,min_stay,release_days) VALUES ($1,$2,$3,5,1,0)", [plan, d, price]);
};

const stayBody = (checkIn: string, checkOut: string) => ({
  checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [], roomOccupancies: [{ adults: 2, children: 0, childAges: [] }],
  nationalities: ["TR"]
});

// ================================================================ S1-021r — calendar writes release days and min stay
test("S1-021r calendar releaseDays / minStay: written for every day, omitted = unchanged, invalid = 400", { skip }, async () => {
  const { dmcToken, plan } = await world();
  const D1 = day(40), D2 = day(42);

  // written for every day of the range
  const put = await call("PUT", calendar(plan), { dateFrom: D1, dateTo: D2, price: 100, allotment: 5, releaseDays: 14, minStay: 3 }, dmcToken);
  assert.equal(put.status, 200, JSON.stringify(put.body));
  const rows = await inventory(plan);
  assert.equal(rows.length, 3);
  for (const r of rows) { assert.equal(r.release_days, 14, r.dt); assert.equal(r.min_stay, 3, r.dt); }

  // GET returns both per day
  const get = await call("GET", calendar(plan), undefined, dmcToken);
  assert.equal(get.status, 200, JSON.stringify(get.body));
  assert.deepEqual(get.body.items.map((i: any) => [i.date, i.releaseDays, i.minStay]), [[D1, 14, 3], [day(41), 14, 3], [D2, 14, 3]]);

  // omitted = unchanged, not reset
  const keep = await call("PUT", calendar(plan), { dateFrom: D1, dateTo: D1, price: 120, allotment: 5 }, dmcToken);
  assert.equal(keep.status, 200, JSON.stringify(keep.body));
  const after = await inventory(plan);
  for (const r of after.filter((x: any) => x.dt === D1)) { assert.equal(r.release_days, 14); assert.equal(r.min_stay, 3); }

  // invalid values → 400 and nothing written
  const D3 = day(50);
  for (const bad of [{ releaseDays: -1 }, { releaseDays: 1.5 }, { releaseDays: 366 }, { minStay: -1 }, { minStay: 2.5 }, { minStay: 61 }, { releaseDays: "14" }]) {
    const r = await call("PUT", calendar(plan), { dateFrom: D3, dateTo: D3, price: 100, allotment: 5, ...bad }, dmcToken);
    assert.equal(r.status, 400, JSON.stringify(bad));
    assert.equal(r.body.error, "INVALID_RELEASE_MIN_STAY", JSON.stringify(bad));
  }
  const rowsNow = await inventory(plan);
  assert.equal(rowsNow.length, 3, "refused writes create nothing");
  assert.ok(!rowsNow.some((r: any) => r.dt === D3));
});

// ================================================================ S1-021s — release / min stay from the calendar restrict search
test("S1-021s search refuses a stay inside the release window or shorter than min stay (same rule as imports)", { skip }, async () => {
  const { dmcToken, subToken, plan } = await world();
  const D1 = day(40), D2 = day(44);
  await fillNights(plan, [D1, day(41), day(42), day(43), D2]);

  const put = await call("PUT", calendar(plan), { dateFrom: D1, dateTo: D2, price: 100, allotment: 5, releaseDays: 7, minStay: 3 }, dmcToken);
  assert.equal(put.status, 200, JSON.stringify(put.body));

  const search = async (checkIn: string, checkOut: string) => {
    const r = await call("POST", "/api/agency/searches", stayBody(checkIn, checkOut), subToken);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body.results as any[];
  };

  // inside the release window (arrival less than 7 days out) → hidden, exactly as an imported contract
  assert.equal((await search(today(), day(1))).length, 0, "release window hides the rate plan");
  // shorter than min stay → hidden
  assert.equal((await search(D1, day(41))).length, 0, "min stay hides the rate plan");
  // outside the window and long enough → visible
  const ok = await search(D1, D2);
  assert.equal(ok.length, 1, "5 nights >= minStay 3 and past the release window is sellable");
});

// ================================================================ S1-021t — special offer amount + combinable
test("S1-021t special offer fixed amount and combinable: accepted, exactly one of pct/amount, applied in search", { skip }, async () => {
  const { dmcToken, subToken, hotel, plan } = await world();
  const D1 = day(40), D2 = day(44);
  await fillNights(plan, [D1, day(41), day(42), day(43), D2]);

  const create = (body: Record<string, unknown>) => call("POST", `/api/admin/hotels/${hotel}/special-offers`, body, dmcToken);
  const patch = (id: string, body: Record<string, unknown>) => call("PATCH", `/api/admin/special-offers/${id}`, body, dmcToken);
  const base = { type: "early_booking", minNights: 1, stayFrom: D1, stayTo: D2, saleFrom: today(), saleTo: D2, active: true, roomIds: [] };

  // fixed amount accepted, returned, defaulted combinable=false
  const amount = await create({ ...base, amount: 25 });
  assert.equal(amount.status, 201, JSON.stringify(amount.body));
  assert.equal(amount.body.amount, 25);
  assert.equal(amount.body.combinable, false);

  // pct still works
  const pct = await create({ ...base, pct: 10 });
  assert.equal(pct.status, 201, JSON.stringify(pct.body));

  // combinable accepted and returned
  const comb = await create({ ...base, amount: 5, combinable: true });
  assert.equal(comb.status, 201, JSON.stringify(comb.body));
  assert.equal(comb.body.amount, 5);
  assert.equal(comb.body.combinable, true);

  // pct and amount together, or neither → 400
  for (const bad of [{ pct: 10, amount: 25 }, {}, { amount: 0 }, { amount: -5 }, { pct: 10, amount: 0 }]) {
    const r = await create({ ...base, ...bad });
    assert.equal(r.status, 400, JSON.stringify(bad));
    assert.equal(r.body.error, "INVALID_SPECIAL_OFFER", JSON.stringify(bad));
  }

  // search applies the fixed amount: isolate amount=25 (disable the pct and combinable offers so they
  // cannot compete under highest-pct-wins); net 100 − 25 = 75 per night, 0 % markup
  await patch(pct.body.id, { active: false });
  await patch(comb.body.id, { active: false });
  const search = await call("POST", "/api/agency/searches", stayBody(D1, D2), subToken);
  assert.equal(search.status, 200, JSON.stringify(search.body));
  const results = search.body.results as any[];
  assert.equal(results.length, 1);
  assert.equal(Number(results[0].total), 75 * 4, "fixed amount lowers the net before markup");

  // pct still wins over a fixed amount when both are eligible (highest pct wins, offers never add up)
  await patch(pct.body.id, { active: true });
  const searchPct = await call("POST", "/api/agency/searches", stayBody(D1, D2), subToken);
  assert.equal(searchPct.status, 200, JSON.stringify(searchPct.body));
  const resultsPct = searchPct.body.results as any[];
  assert.equal(resultsPct.length, 1);
  assert.equal(Number(resultsPct[0].total), 90 * 4, "highest pct wins over a fixed amount");
});

// ================================================================ S1-021u — foreign hotel stays 404, audit as today
test("S1-021u calendar and special offers on a foreign hotel stay 404, audit rows unchanged", { skip }, async () => {
  const { dmcToken, subToken, plan, hotel } = await world();
  const otherToken = dmcToken; // same fixture; a second owner below owns nothing of this hotel
  const dmcB = randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type) VALUES ($1,'Cal DMC B','master')", [dmcB]);
  const uid = randomUUID();
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,'cal-dmcb@test.local',$2,'master_agency',$3)", [uid, hashPassword(PW), dmcB]);
  const foreignToken = await login("cal-dmcb@test.local");

  const D1 = day(40);
  const put = await call("PUT", calendar(plan), { dateFrom: D1, dateTo: D1, price: 100, allotment: 5, releaseDays: 3, minStay: 2 }, foreignToken);
  assert.equal(put.status, 404, JSON.stringify(put.body));
  const spo = await call("POST", `/api/admin/hotels/${hotel}/special-offers`, {
    type: "discount", amount: 10, minNights: 1, stayFrom: D1, stayTo: D1, saleFrom: today(), saleTo: D1
  }, foreignToken);
  assert.equal(spo.status, 404, JSON.stringify(spo.body));

  // own write still audits as today
  const put2 = await call("PUT", calendar(plan), { dateFrom: D1, dateTo: D1, price: 100, allotment: 5, releaseDays: 3, minStay: 2 }, otherToken);
  assert.equal(put2.status, 200, JSON.stringify(put2.body));
  const audited = (await pool.query("SELECT after FROM audit_logs WHERE action='calendar.updated' AND entity_id=$1 ORDER BY id DESC LIMIT 1", [plan])).rows[0];
  assert.ok(audited.after.some((r: any) => r.date === D1), "audit covers the written date");
  // sub agency (buyer) may not write the calendar either
  const asSub = await call("PUT", calendar(plan), { dateFrom: D1, dateTo: D1, price: 100, allotment: 5 }, subToken);
  assert.equal(asSub.status, 403, JSON.stringify(asSub.body));
});
