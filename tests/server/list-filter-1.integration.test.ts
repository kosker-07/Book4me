import { VALID_TERMS } from "./fixtures/rate-plan-terms";
// LIST-FILTER-API-1 step 2: reservations filters + paging on both booking lists.
// Requires DATABASE_URL pointing to a THROWAWAY database (every test truncates).
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const DB_URL = process.env.DATABASE_URL;
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "integration-test-secret-at-least-32-chars";
process.env.NODE_ENV = process.env.NODE_ENV || "test";
if (!DB_URL && process.env.CI) throw new Error("DATABASE_URL is required for integration tests in CI.");
const skip = DB_URL ? false : "DATABASE_URL not set; integration tests skipped locally";

const id = (prefix: string, n: number) => `${prefix}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const M1 = id("a", 1), M2 = id("a", 2), SA = id("a", 3), SB = id("a", 4), SC = id("a", 5);
const H1 = id("c", 1), H2 = id("c", 2), H3 = id("c", 3), H4 = id("c", 4);
const R1 = id("d", 1), R2 = id("d", 2), R3 = id("d", 3);
const RP1 = id("b", 1), RP2 = id("b", 2), RP3 = id("b", 3);

let server: Server, base = "", pool: any, hashPassword: (p: string) => string;
const tok: Record<string, string> = {};
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await res.text();
  let json: any = null;
  try { json = raw ? JSON.parse(raw) : null; } catch { /* non-JSON */ }
  return { status: res.status, body: json, raw };
}
const nos = (r: { body: any }) => r.body.items.map((b: any) => b.booking_no);
const list = (path: string, token: string) => call("GET", path, undefined, token);

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  if (skip) return;
  server.close();
  await pool.end();
});

beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings,
    booking_status_history, booking_nights, audit_logs, idempotency_keys, login_attempts, query_log CASCADE`);
  await pool.query(`INSERT INTO agencies(id,name,type,parent_agency_id) VALUES
    ($1,'Master One','master',NULL),($2,'Master Two','master',NULL),($3,'Sub A','sub',$1),($4,'Sub B','sub',$1),($5,'Sub C','sub',$2)`,
    [M1, M2, SA, SB, SC]);
  const pw = hashPassword("integration-password-1");
  for (const [name, role, agency] of [
    ["admin", "system_admin", null], ["m1", "master_agency", M1], ["m2", "master_agency", M2],
    ["a", "sub_agency", SA], ["b", "sub_agency", SB], ["c", "sub_agency", SC]
  ] as [string, string, string | null][])
    await pool.query("INSERT INTO users(email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4)", [`${name}@test.local`, pw, role, agency]);
  await pool.query(`INSERT INTO hotels(id,owner_agency_id,name,location,status,category) VALUES
    ($1,$2,'Hotel One','Antalya','active','5'),($3,$4,'Hotel Two','Bodrum','active','4'),
    ($5,$2,'Hotel Three','Antalya','active','4'),($6,$2,'Delta Otel','İstanbul','draft','3')`,
    [H1, M1, H2, M2, H3, H4]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,'Double',2,2),($3,$4,'Double',2,2),($5,$6,'Double',2,2)", [R1, H1, R2, H2, R3, H3]);
  await pool.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES
    ($1,$4,'AI','EUR',$7::jsonb,$8::jsonb),($2,$5,'AI','EUR',$7::jsonb,$8::jsonb),($3,$6,'AI','EUR',$7::jsonb,$8::jsonb)`,
    [RP1, RP2, RP3, R1, R2, R3, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  // S1-111 step 3 fixtures: one live contract, one expired; a stop-sale on Hotel Two; Hotel One published
  // to Sub A; Hotel Two open to the whole market through a distribution rule.
  // The seeded open-ended GENERAL-EUR contract would make every hotel "contract valid"; only the two
  // explicit contracts below should count for this file.
  await pool.query(`UPDATE hotel_contracts SET status='inactive' WHERE code='GENERAL-EUR'`);
  await pool.query(`INSERT INTO hotel_contracts(hotel_id,code,name,currency,valid_from,valid_to,status) VALUES
    ($1,'C-H1','Hotel One 2026','EUR',$3::date,$4::date,'active'),
    ($2,'C-H2','Hotel Two 2025','EUR',$5::date,$6::date,'active')`,
    [H1, H2, day(-30), day(30), day(-400), day(-1)]);
  await pool.query(`INSERT INTO hotel_stop_sales(id,hotel_id,from_date,to_date,reason)
    VALUES (gen_random_uuid(),$1,$2::date,$3::date,'maintenance')`, [H2, day(-1), day(1)]);
  await pool.query(`INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value,active)
    VALUES ($1,$2,$3,'percent',5,true)`, [SA, H1, RP1]);
  await pool.query(`INSERT INTO marketplace_distribution_rules(seller_agency_id,buyer_agency_id,hotel_id,effect,active,note,platform_margin_percent)
    VALUES ($1,NULL,$2,'allow',true,'market',3)`, [M2, H2]);
  const bookings: [string, string, string, string, string, string, string, string][] = [
    // no, agency, hotel, rate plan, check-in, check-out, status, created_at
    ["B1", SA, H1, RP1, day(10), day(12), "pending", "2026-01-05T10:00:00Z"],
    ["B2", SA, H1, RP1, day(20), day(22), "approved", "2026-02-05T10:00:00Z"],
    ["B3", SA, H3, RP3, day(30), day(31), "rejected", "2026-03-05T10:00:00Z"],
    ["B4", SB, H1, RP1, day(10), day(12), "pending", "2026-01-06T10:00:00Z"],
    ["B5", SC, H2, RP2, day(40), day(41), "approved", "2026-04-05T10:00:00Z"]
  ];
  for (const [no, agency, hotel, rp, ci, co, status, created] of bookings)
    await pool.query(`INSERT INTO bookings(booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,guest_first_name,guest_last_name,created_at)
      VALUES ($1,$2,$3,$4,$5,$6,1,100,'EUR',$7,'Ali','Veli',$8)`, [no, agency, hotel, rp, ci, co, status, created]);
  for (const [name] of [["admin"], ["m1"], ["m2"], ["a"], ["b"], ["c"]]) {
    const r = await call("POST", "/api/auth/login", { email: `${name}@test.local`, password: "integration-password-1" });
    assert.equal(r.status, 200, `login ${name}`);
    tok[name] = r.body.token;
  }
});

// ------------------------------------------------------- agency list (sub-agency scope)
test("LF1-01 agency list keeps items and adds total, limit, offset, nextCursor", { skip }, async () => {
  const r = await list("/api/agency/bookings", tok.a!);
  assert.equal(r.status, 200, r.raw);
  assert.deepEqual(nos(r), ["B3", "B2", "B1"], "own rows, newest first");
  assert.equal(r.body.total, 3);
  assert.equal(r.body.limit, 500, "no paging parameter sent: legacy cap stays");
  assert.equal(r.body.offset, 0);
  assert.equal(r.body.nextCursor, null);

  const explicit = await list("/api/agency/bookings?limit=50", tok.a!);
  assert.equal(explicit.body.limit, 50, "an explicit page size wins over the legacy cap");
  assert.deepEqual(nos(explicit), ["B3", "B2", "B1"]);
});

test("LF1-02 agency paging: limit and offset walk the same ordering; nextCursor stops at the end", { skip }, async () => {
  const first = await list("/api/agency/bookings?limit=2", tok.a!);
  assert.deepEqual(nos(first), ["B3", "B2"]);
  assert.equal(first.body.total, 3);
  assert.equal(first.body.nextCursor, "2");

  const second = await list(`/api/agency/bookings?limit=2&cursor=${first.body.nextCursor}`, tok.a!);
  assert.deepEqual(nos(second), ["B1"]);
  assert.equal(second.body.total, 3);
  assert.equal(second.body.nextCursor, null);

  const byOffset = await list("/api/agency/bookings?limit=2&offset=2", tok.a!);
  assert.deepEqual(nos(byOffset), ["B1"]);

  const capped = await list("/api/agency/bookings?limit=200", tok.a!);
  assert.equal(capped.body.limit, 200);
  assert.equal((await list("/api/agency/bookings?limit=201", tok.a!)).status, 400);
});

test("LF1-03 agency filters narrow, never widen: foreign hotel or agency id returns an empty page", { skip }, async () => {
  const ownHotel = await list(`/api/agency/bookings?hotelId=${H1}`, tok.a!);
  assert.deepEqual(nos(ownHotel), ["B2", "B1"]);
  assert.equal(ownHotel.body.total, 2);

  const foreignHotel = await list(`/api/agency/bookings?hotelId=${H2}`, tok.a!);
  assert.deepEqual(foreignHotel.body.items, []);
  assert.equal(foreignHotel.body.total, 0);

  assert.equal((await list(`/api/agency/bookings?agencyId=${SA}`, tok.a!)).body.total, 3);
  const foreignAgency = await list(`/api/agency/bookings?agencyId=${SB}`, tok.a!);
  assert.deepEqual(foreignAgency.body.items, [], "another agency's rows stay out");
  assert.equal(foreignAgency.body.total, 0);
});

test("LF1-04 agency status filter takes one value or a list", { skip }, async () => {
  assert.deepEqual(nos(await list("/api/agency/bookings?status=pending", tok.a!)), ["B1"]);
  assert.deepEqual(nos(await list("/api/agency/bookings?status=pending,approved", tok.a!)), ["B2", "B1"]);
  assert.deepEqual(nos(await list("/api/agency/bookings?status=cancelled", tok.a!)), []);
});

test("LF1-05 agency dateType picks the date column: checkin (default), checkout, created", { skip }, async () => {
  const inWindow = `from=${day(10)}&to=${day(10)}`;
  assert.deepEqual(nos(await list(`/api/agency/bookings?${inWindow}`, tok.a!)), ["B1"], "default is check-in");
  assert.deepEqual(nos(await list(`/api/agency/bookings?${inWindow}&dateType=checkin`, tok.a!)), ["B1"]);
  assert.deepEqual(nos(await list(`/api/agency/bookings?from=${day(22)}&to=${day(22)}&dateType=checkout`, tok.a!)), ["B2"]);
  assert.deepEqual(nos(await list("/api/agency/bookings?from=2026-02-01&to=2026-02-28&dateType=created", tok.a!)), ["B2"]);
  assert.deepEqual(nos(await list("/api/agency/bookings?from=2026-02-01&to=2026-02-28", tok.a!)), [], "created range ignores check-in");
});

test("LF1-06 agency region matches the hotel's region case-insensitively", { skip }, async () => {
  assert.deepEqual(nos(await list("/api/agency/bookings?region=Antalya", tok.a!)), ["B3", "B2", "B1"]);
  assert.deepEqual(nos(await list("/api/agency/bookings?region=antalya", tok.a!)), ["B3", "B2", "B1"]);
  assert.deepEqual(nos(await list("/api/agency/bookings?region=Bodrum", tok.a!)), []);
});

test("LF1-07 agency sort is limited to created_at", { skip }, async () => {
  assert.deepEqual(nos(await list("/api/agency/bookings?sort=created_at", tok.a!)), ["B1", "B2", "B3"]);
  assert.deepEqual(nos(await list("/api/agency/bookings?sort=-created_at", tok.a!)), ["B3", "B2", "B1"]);
  assert.equal((await list("/api/agency/bookings?sort=total", tok.a!)).status, 400);
});

// ------------------------------------------------------- backoffice list (master scope)
test("LF1-08 backoffice list: scope first, then filters; paging envelope carries scoped total", { skip }, async () => {
  const all = await list("/api/backoffice/bookings", tok.m1!);
  assert.equal(all.status, 200, all.raw);
  assert.deepEqual(nos(all).sort(), ["B1", "B2", "B3", "B4"], "hotels of Master One only");
  assert.equal(all.body.total, 4);

  const page = await list("/api/backoffice/bookings?limit=2", tok.m1!);
  assert.equal(page.body.items.length, 2);
  assert.equal(page.body.total, 4);
  assert.equal(page.body.nextCursor, "2");

  assert.deepEqual(nos(await list("/api/backoffice/bookings?status=approved", tok.m1!)), ["B2"]);
  assert.deepEqual(nos(await list(`/api/backoffice/bookings?hotelId=${H3}`, tok.m1!)), ["B3"]);
  assert.deepEqual(nos(await list(`/api/backoffice/bookings?hotelId=${H1}&status=pending`, tok.m1!)), ["B4", "B1"]);
});

test("LF1-09 backoffice foreign ids stay empty for a master and full for the platform", { skip }, async () => {
  const foreign = await list(`/api/backoffice/bookings?hotelId=${H2}`, tok.m1!);
  assert.deepEqual(foreign.body.items, [], "Master Two's hotel rows are out of scope");
  assert.equal(foreign.body.total, 0);

  const platform = await list(`/api/backoffice/bookings?hotelId=${H2}`, tok.admin!);
  assert.deepEqual(nos(platform), ["B5"]);

  const platformAll = await list("/api/backoffice/bookings", tok.admin!);
  assert.equal(platformAll.body.total, 5);
});

test("LF1-10 backoffice dateType and region keep the old default (check-in)", { skip }, async () => {
  const ci = `from=${day(10)}&to=${day(10)}`;
  assert.deepEqual(nos(await list(`/api/backoffice/bookings?${ci}`, tok.m1!)), ["B4", "B1"]);
  assert.deepEqual(nos(await list(`/api/backoffice/bookings?from=${day(10)}&to=${day(10)}&dateType=created`, tok.m1!)), []);
  assert.deepEqual(nos(await list("/api/backoffice/bookings?from=2026-01-01&to=2026-01-31&dateType=created", tok.m1!)), ["B4", "B1"]);
  assert.deepEqual(nos(await list("/api/backoffice/bookings?region=Bodrum", tok.m1!)), [], "region cannot escape the scope");
  assert.deepEqual(nos(await list("/api/backoffice/bookings?region=Antalya", tok.m1!)), ["B3", "B2", "B4", "B1"]);
});

// ------------------------------------------------------- validation
test("LF1-11 invalid filter input is 400 INVALID_FILTER before any booking query", { skip }, async () => {
  const bad = [
    "/api/agency/bookings?status=nope",
    "/api/agency/bookings?dateType=week",
    "/api/agency/bookings?hotelId=1",
    "/api/agency/bookings?limit=0",
    "/api/agency/bookings?offset=-4",
    "/api/agency/bookings?from=2026-13-01",
    "/api/agency/bookings?from=2026-03-01&to=2026-02-01",
    "/api/backoffice/bookings?status=nope",
    "/api/backoffice/bookings?dateType=week",
    "/api/backoffice/bookings?hotelId=1",
    "/api/backoffice/bookings?region=" + "x".repeat(121)
  ];
  for (const path of bad) {
    const r = path.startsWith("/api/agency") ? await list(path, tok.a!) : await list(path, tok.m1!);
    assert.equal(r.status, 400, `${path}: ${r.raw}`);
    assert.equal(r.body.error, "INVALID_FILTER", path);
  }
});

test("LF1-12 sub-agency still cannot read the backoffice list", { skip }, async () => {
  assert.equal((await list("/api/backoffice/bookings?limit=2", tok.a!)).status, 403);
});

// ------------------------------------------------------- hotel lists (S1-111 step 3, admin + back office)
const names = (r: { body: any }) => r.body.items.map((h: any) => h.name);

test("LF1-13 admin hotel list keeps items and adds the page envelope; no paging parameter keeps the legacy cap",
  { skip }, async () => {
    const all = await list("/api/admin/hotels", tok.admin!);
    assert.equal(all.status, 200, all.raw);
    assert.deepEqual(names(all), ["Delta Otel", "Hotel One", "Hotel Three", "Hotel Two"]);
    assert.equal(all.body.total, 4);
    assert.equal(all.body.limit, 5000, "no paging parameter sent: legacy cap stays");
    assert.equal(all.body.offset, 0);
    assert.equal(all.body.nextCursor, null);

    const page = await list("/api/admin/hotels?limit=2", tok.admin!);
    assert.deepEqual(names(page), ["Delta Otel", "Hotel One"]);
    assert.equal(page.body.total, 4);
    assert.equal(page.body.limit, 2, "an explicit page size wins over the legacy cap");
    assert.equal(page.body.nextCursor, "2");
    const second = await list(`/api/admin/hotels?limit=2&cursor=${page.body.nextCursor}`, tok.admin!);
    assert.deepEqual(names(second), ["Hotel Three", "Hotel Two"]);
    assert.equal(second.body.nextCursor, null);

    const own = await list("/api/admin/hotels", tok.m1!);
    assert.deepEqual(names(own), ["Delta Otel", "Hotel One", "Hotel Three"], "a master sees own hotels only");
  });

test("LF1-14 admin hotel filters: q, region, stars, status and owner type narrow the list", { skip }, async () => {
  assert.deepEqual(names(await list("/api/admin/hotels?q=one", tok.admin!)), ["Hotel One"]);
  assert.deepEqual(names(await list("/api/admin/hotels?q=DELTA", tok.admin!)), ["Delta Otel"], "q is case-insensitive");
  assert.deepEqual(names(await list("/api/admin/hotels?q=antalya", tok.admin!)), ["Hotel One", "Hotel Three"], "q also reads location");
  assert.deepEqual(names(await list("/api/admin/hotels?region=Antalya", tok.admin!)), ["Hotel One", "Hotel Three"]);
  assert.deepEqual(names(await list("/api/admin/hotels?region=antalya", tok.admin!)), ["Hotel One", "Hotel Three"]);
  assert.deepEqual(names(await list("/api/admin/hotels?region=Bodrum&stars=4", tok.admin!)), ["Hotel Two"]);
  assert.deepEqual(names(await list("/api/admin/hotels?stars=4", tok.admin!)), ["Hotel Three", "Hotel Two"]);
  assert.deepEqual(names(await list("/api/admin/hotels?status=draft", tok.admin!)), ["Delta Otel"]);
  assert.deepEqual(names(await list("/api/admin/hotels?status=draft,active", tok.admin!)),
    ["Delta Otel", "Hotel One", "Hotel Three", "Hotel Two"]);
  assert.deepEqual(names(await list("/api/admin/hotels?ownerType=master", tok.admin!)),
    ["Delta Otel", "Hotel One", "Hotel Three", "Hotel Two"]);
  assert.deepEqual(names(await list("/api/admin/hotels?ownerType=sub", tok.admin!)), [], "every hotel is owned by a master");
});

test("LF1-15 admin contractValid and stopSale flags read today's contracts and stop-sales", { skip }, async () => {
  assert.deepEqual(names(await list("/api/admin/hotels?contractValid=true", tok.admin!)), ["Hotel One"]);
  assert.deepEqual(names(await list("/api/admin/hotels?contractValid=false", tok.admin!)),
    ["Delta Otel", "Hotel Three", "Hotel Two"], "the expired contract does not count");
  assert.deepEqual(names(await list("/api/admin/hotels?stopSale=true", tok.admin!)), ["Hotel Two"]);
  assert.deepEqual(names(await list("/api/admin/hotels?stopSale=false", tok.admin!)),
    ["Delta Otel", "Hotel One", "Hotel Three"]);
  assert.deepEqual(names(await list("/api/admin/hotels?stopSale=false&contractValid=false", tok.admin!)),
    ["Delta Otel", "Hotel Three"]);
});

test("LF1-16 openTo=market reads the market rule; openTo=<agency> reads that publication", { skip }, async () => {
  assert.deepEqual(names(await list("/api/admin/hotels?openTo=market", tok.admin!)), ["Hotel Two"]);
  assert.deepEqual(names(await list(`/api/admin/hotels?openTo=${SA}`, tok.admin!)), ["Hotel One"]);
  assert.deepEqual(names(await list(`/api/admin/hotels?openTo=${SB}`, tok.admin!)), [], "no publication to Sub B");
  assert.deepEqual(names(await list("/api/admin/hotels?openTo=market&stars=4", tok.admin!)), ["Hotel Two"]);
});

test("LF1-17 backoffice hotel list is scoped first, then filtered; foreign rows stay out", { skip }, async () => {
  const all = await list("/api/backoffice/hotels", tok.m1!);
  assert.equal(all.status, 200, all.raw);
  assert.deepEqual(names(all), ["Delta Otel", "Hotel One", "Hotel Three"]);
  assert.equal(all.body.total, 3);
  assert.equal(all.body.limit, 1000, "no paging parameter keeps the old LIMIT 1000");

  const page = await list("/api/backoffice/hotels?limit=1", tok.m1!);
  assert.deepEqual(names(page), ["Delta Otel"]);
  assert.equal(page.body.total, 3);
  assert.equal(page.body.nextCursor, "1");

  assert.deepEqual(names(await list("/api/backoffice/hotels?region=Bodrum", tok.m1!)), [], "Master Two's hotel stays out");
  assert.deepEqual(names(await list("/api/backoffice/hotels?stars=4", tok.m1!)), ["Hotel Three"]);
  assert.deepEqual(names(await list("/api/backoffice/hotels?contractValid=false", tok.m1!)), ["Delta Otel", "Hotel Three"]);
  assert.deepEqual(names(await list("/api/backoffice/hotels?stopSale=true", tok.m1!)), [], "the stop-sale sits on a foreign hotel");
  assert.deepEqual(names(await list(`/api/backoffice/hotels?openTo=${SA}`, tok.m1!)), ["Hotel One"]);

  assert.equal((await list("/api/backoffice/hotels", tok.admin!)).body.total, 4, "the platform sees every hotel");
  assert.deepEqual(names(await list("/api/backoffice/hotels?stopSale=true", tok.admin!)), ["Hotel Two"]);
});

test("LF1-18 hotel lists reject invalid filter input with 400 INVALID_FILTER; sub-agency is 403", { skip }, async () => {
  const bad = ["?status=nope", "?ownerType=dmc", "?stars=6", "?stars=4.5", "?contractValid=maybe",
    "?openTo=everyone", "?limit=201", "?q=" + "x".repeat(121), "?sort=owner_name"];
  for (const suffix of bad)
    for (const path of ["/api/admin/hotels", "/api/backoffice/hotels"]) {
      const r = await list(path + suffix, tok.admin!);
      assert.equal(r.status, 400, `${path}${suffix}: ${r.raw}`);
      assert.equal(r.body.error, "INVALID_FILTER", `${path}${suffix}`);
    }
  assert.equal((await list("/api/admin/hotels", tok.a!)).status, 403);
  assert.equal((await list("/api/backoffice/hotels", tok.a!)).status, 403);
});

// ------------------------------------------------------- review round 2 (CLAUDE on PR #1343)
const BE1 = id("e", 1), BE2 = id("e", 2), BE3 = id("e", 3);

test("LF1-19 paging over equal created_at keeps one stable order: three pages, three distinct rows",
  { skip }, async () => {
    // B6/B7/B8 carry ids e1/e2/e3 but are inserted 2, 3, 1, so heap order is not id order.
    for (const [bid, no] of [[BE2, "B7"], [BE3, "B8"], [BE1, "B6"]] as [string, string][])
      await pool.query(`INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,guest_first_name,guest_last_name,created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,1,100,'EUR','pending','Ali','Veli','2026-06-01T09:00:00Z')`,
        [bid, no, SA, H1, RP1, day(10), day(12)]);
    const seen: string[] = [];
    let path = "/api/agency/bookings?limit=1&sort=-created_at";
    for (let i = 0; i < 3; i++) {
      const r = await list(path, tok.a!);
      assert.equal(r.status, 200, r.raw);
      assert.equal(r.body.items.length, 1, `page ${i + 1} is empty: ${seen.join(",")}`);
      seen.push(r.body.items[0].booking_no);
      path = `/api/agency/bookings?limit=1&sort=-created_at&cursor=${r.body.nextCursor}`;
    }
    assert.deepEqual(seen, ["B8", "B7", "B6"], "ties break on booking id, descending; no row repeats or disappears");
    assert.equal(new Set(seen).size, 3);
  });

test("LF1-20 openTo=market matches a seller-wide allow and an active hotel deny hides one hotel",
  { skip }, async () => {
    // A rule with hotel_id NULL opens every hotel of that seller to the whole market.
    await pool.query(`INSERT INTO marketplace_distribution_rules(seller_agency_id,buyer_agency_id,hotel_id,effect,active,note,platform_margin_percent)
      VALUES ($1,NULL,NULL,'allow',true,'seller-wide',3)`, [M1]);
    assert.deepEqual(names(await list("/api/admin/hotels?openTo=market", tok.admin!)),
      ["Delta Otel", "Hotel One", "Hotel Three", "Hotel Two"], "Master One's whole stock is open");

    // Deny always beats allow: a hotel-level deny hides just that hotel.
    await pool.query(`INSERT INTO marketplace_distribution_rules(seller_agency_id,buyer_agency_id,hotel_id,effect,active,note,platform_margin_percent)
      VALUES ($1,NULL,$2,'deny',true,'close H1',3)`, [M1, H1]);
    assert.deepEqual(names(await list("/api/admin/hotels?openTo=market", tok.admin!)),
      ["Delta Otel", "Hotel Three", "Hotel Two"], "the denied hotel is out, the rest of the seller stays open");
  });
