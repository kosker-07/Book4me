// SEARCH-PERF-1 (#1312): golden equality for the hotel search. The performance work in step 2 must not change
// the offers or the prices. This case seeds a fixed dataset, calls POST /api/agency/searches, and compares the
// response with a checked-in fixture. Regenerate on purpose with UPDATE_GOLDEN=1.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "search-perf-golden-secret-at-least-32";
process.env.NODE_ENV = process.env.NODE_ENV || "test";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "fixtures/search-perf-golden.json");

const id = (p: string, n: number) => `${p}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const MASTER = id("a", 1), SUB = id("a", 2);
const H1 = id("c", 1), H2 = id("c", 2);
const R1 = id("d", 1), R2 = id("d", 2);
const RP1 = id("b", 1), RP2 = id("b", 2), RP3 = id("b", 3);
const OFFER = id("e", 1);
const STAY = { checkIn: "2031-05-10", checkOut: "2031-05-13", rooms: 1, adults: 2, children: 0, childAges: [], roomOccupancies: [{ adults: 2, children: 0, childAges: [] }] };

let pool: any, server: Server, base = "", token = "";

async function call(method: string, path: string, body?: unknown, bearer?: string) {
  const res = await fetch(base + path, {
    method, headers: { "content-type": "application/json", ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await res.text();
  let json: any = null; try { json = raw ? JSON.parse(raw) : null; } catch { /* not json */ }
  return { status: res.status, body: json, raw };
}

/** quoteId is a signed token (short expiry), so it is the one field that is allowed to change between runs. */
const stable = (results: any[]) => results.map(r => { const { quoteId, ...rest } = r; return rest; });

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;

  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, hotel_contracts, contract_rate_plans,
    agency_hotel_sales, inventory_daily, special_offers, special_offer_rooms, bookings, booking_status_history,
    audit_logs, query_log CASCADE`);
  await pool.query("INSERT INTO agencies(id,name,type) VALUES($1,'Perf Master','master'),($2,'Perf Sub','sub')", [MASTER, SUB]);
  const { hashPassword } = await import("../../server/security");
  await pool.query("INSERT INTO users(email,password_hash,role,agency_id) VALUES('golden@perf.local',$1,'sub_agency',$2)",
    [hashPassword("golden-password-1"), SUB]);
  for (const [hotel, room, name] of [[H1, R1, "Golden Hotel One"], [H2, R2, "Golden Hotel Two"]] as const) {
    await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,$3,'Antalya','active')", [hotel, MASTER, name]);
    await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES($1,$2,'Double',2,2)", [room, hotel]);
  }
  for (const [plan, room, board] of [[RP1, R1, "AI"], [RP2, R1, "BB"], [RP3, R2, "BB"]] as const)
    await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency) VALUES($1,$2,$3,'EUR')", [plan, room, board]);
  await pool.query(`INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value)
    VALUES($1,$2,$3,'percent',12.5),($1,$2,$4,'percent',10),($1,$5,$6,'fixed',7)`, [SUB, H1, RP1, RP2, H2, RP3]);
  await pool.query(`INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment)
    SELECT p, s.d::date, 80 + (s.d::date - '2031-05-10'::date) * 5, 5
      FROM (VALUES ($1::uuid),($2),($3)) v(p), generate_series('2031-05-10'::date, '2031-05-12'::date, '1 day') s(d)`,
    [RP1, RP2, RP3]);
  await pool.query(`INSERT INTO special_offers(id,hotel_id,type,pct,min_nights,stay_from,stay_to,sale_from,sale_to)
    VALUES($1,$2,'discount',10,1,'2031-05-01','2031-06-01','2020-01-01','2035-12-31')`, [OFFER, H1]);

  const login = await call("POST", "/api/auth/login", { email: "golden@perf.local", password: "golden-password-1" });
  assert.equal(login.status, 200, login.raw);
  token = login.body.token;
});

after(async () => { if (!skip) { server.close(); await pool.end(); } });

test("SEARCH-PERF golden: search offers and prices are unchanged", { skip }, async () => {
  const searches = [
    { ...STAY, nationalities: ["TR"] },
    { ...STAY, checkIn: "2031-05-11", checkOut: "2031-05-13", nationalities: ["TR"] }
  ];
  const actual: any[] = [];
  for (const body of searches) {
    const res = await call("POST", "/api/agency/searches", body, token);
    assert.equal(res.status, 200, res.raw);
    actual.push({ request: body, results: stable(res.body.results), pagination: res.body.pagination });
  }
  if (process.env.UPDATE_GOLDEN === "1") {
    mkdirSync(dirname(FIXTURE), { recursive: true });
    writeFileSync(FIXTURE, JSON.stringify(actual, null, 2) + "\n");
  }

  assert.equal(actual[0].results.length, 3, "three published rate plans are offerable");
  assert.ok(actual[0].results.every((r: any) => r.hotel.id === H1 || r.hotel.id === H2));
  assert.deepEqual(JSON.parse(readFileSync(FIXTURE, "utf8")), actual);
});
