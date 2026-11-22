// FX2 (annex S1.9) — manual rate pin, memory reads and audit, against real PostgreSQL with all migrations.
//   S1-097  search and pricing read rates from memory: after warm-up a search issues no fx_rates query.
//   S1-098a a manually pinned rate wins over the automatic rate.
//   S1-098b after valid_until the automatic rate is used again, without a cron job.
//   S1-098c setting and clearing a pin write audit rows.
//   S1-098d a DMC/sub-agency token gets 403; the pin is system_admin only.
//   S1-098e invalid currency, rate or validity returns 400.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const DB_URL = process.env.DATABASE_URL;
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "integration-test-secret-at-least-32-chars";
// S1-097 needs the process-local FX cache: it is bypassed when CI/NODE_ENV=test.
process.env.CI = "false";
process.env.NODE_ENV = "development";
if (!DB_URL && process.env.CI) throw new Error("DATABASE_URL is required for integration tests in CI.");
const skip = DB_URL ? false : "DATABASE_URL not set; integration tests skipped locally";

const PW = "fx2-integration-password";
const MASTER = "a0000000-0000-4000-8000-00000000f201";
const SUB = "a0000000-0000-4000-8000-00000000f202";
const HOTEL = "c0000000-0000-4000-8000-00000000f201";
const ROOM = "c1000000-0000-4000-8000-00000000f201";
const PLAN = "b0000000-0000-4000-8000-00000000f201";
const ADMIN_EMAIL = "fx2-admin@test.local", SUB_EMAIL = "fx2-sub@test.local";
const day = (o: number) => new Date(Date.now() + o * 86400000).toISOString().slice(0, 10);
const IN = day(30), OUT = day(33);
const stay = (extra: object = {}) => ({
  checkIn: IN, checkOut: OUT, rooms: 1, adults: 2, children: 0, childAges: [],
  roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"], ...extra
});

let server: Server, base = "", pool: any, hashPassword: (p: string) => string, invalidateFreshRatesCache: () => void;
let adminId = "", adminToken = "", subToken = "";
let fxRateQueries = 0;

async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await res.text();
  let json: any = null; try { json = raw ? JSON.parse(raw) : null; } catch { /* non-JSON */ }
  return { status: res.status, body: json, raw };
}

const search = (extra: object = {}, token = subToken) => call("POST", "/api/agency/searches", stay(extra), token);
const pin = (currency: string, eurPerUnit: string | number, validUntil: string, token = adminToken) =>
  call("PUT", `/api/finance/fx-overrides/${currency}`, { eurPerUnit, validUntil }, token);
const unpin = (currency: string, token = adminToken) => call("DELETE", `/api/finance/fx-overrides/${currency}`, undefined, token);

const gbpPayment = (r: any) => r.body?.results?.[0]?.payment;
const gbpFromEurPerUnit = (r: any) => r.body?.results?.[0]?.fx?.fromEurPerUnit;

async function clearOverrides() {
  try { await pool.query("DELETE FROM fx_rate_overrides"); } catch (e: any) { if (e.code !== "42P01") throw e; }
  invalidateFreshRatesCache();
}

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword } = await import("../../server/security"));
  ({ invalidateFreshRatesCache } = await import("../../server/fx"));
  const { default: app } = await import("../../server/app");

  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales,
    audit_logs, fx_rates, login_attempts CASCADE`);
  await clearOverrides();
  await pool.query("UPDATE currencies SET active = true WHERE code = 'GBP'");
  await pool.query("DELETE FROM fx_rates WHERE currency = 'GBP'");

  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'FX2 Master','master',NULL),($2,'FX2 Sub','sub',$1)", [MASTER, SUB]);
  adminId = "40000000-0000-4000-8000-00000000f201";
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,'system_admin',NULL),($4,$5,$3,'sub_agency',$6)",
    [adminId, ADMIN_EMAIL, hashPassword(PW), "40000000-0000-4000-8000-00000000f202", SUB_EMAIL, SUB]);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'FX2 Hotel','Antalya','active')", [HOTEL, MASTER]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,'Double',2,2)", [ROOM, HOTEL]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency) VALUES ($1,$2,'BB','GBP')", [PLAN, ROOM]);
  await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES ($1,$2,$3,'percent',10)", [SUB, HOTEL, PLAN]);
  await pool.query(`INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment)
                    SELECT $1, $2::date + g, 100, 20 FROM generate_series(0, 2) g`, [PLAN, IN]);
  // Automatic rate: 1 GBP = 1 EUR, so the offer total (net 300 + 10%) converts 1:1.
  await pool.query("INSERT INTO fx_rates(currency,eur_per_unit,source,valid_at) VALUES ('GBP',1,'test',now())");
  invalidateFreshRatesCache();

  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const login = async (email: string) => {
    const r = await call("POST", "/api/auth/login", { email, password: PW });
    assert.equal(r.status, 200, r.raw);
    return r.body.token as string;
  };
  adminToken = await login(ADMIN_EMAIL);
  subToken = await login(SUB_EMAIL);
});

after(async () => { if (skip) return; server.close(); await pool.end(); });

beforeEach(async () => { if (!skip) await clearOverrides(); });

test("S1-097 a warm search reads rates from memory and issues no fx_rates query", { skip }, async () => {
  const original = pool.query.bind(pool);
  pool.query = ((...args: any[]) => {
    const text = String(typeof args[0] === "string" ? args[0] : args[0]?.text ?? "");
    if (/\bfx_rates\b/i.test(text)) fxRateQueries++;
    return (original as any)(...args);
  }) as any;
  try {
    invalidateFreshRatesCache();
    fxRateQueries = 0;
    const cold = await search();
    assert.equal(cold.status, 200, cold.raw);
    assert.ok(gbpPayment(cold), "the GBP offer must be priced");
    const coldQueries = fxRateQueries;
    assert.ok(coldQueries >= 1, `the cold search must load the rates (saw ${coldQueries} fx_rates queries)`);

    fxRateQueries = 0;
    const warm = await search();
    assert.equal(warm.status, 200, warm.raw);
    assert.deepEqual(gbpPayment(warm), gbpPayment(cold), "the warm search must repeat the same price");
    assert.equal(fxRateQueries, 0, `the warm search must not read fx_rates from the database (saw ${fxRateQueries})`);
  } finally {
    pool.query = original as any;
  }
});

test("S1-098a a pinned rate wins over the automatic rate", { skip }, async () => {
  const before = await search({ paymentCurrency: "EUR" });
  assert.equal(before.status, 200, before.raw);
  assert.deepEqual(before.body.results[0].payment, { currency: "EUR", total: "330.00" }, "automatic 1:1 rate");

  const validUntil = new Date(Date.now() + 3600000).toISOString();
  const set = await pin("GBP", "2", validUntil);
  assert.equal(set.status, 200, set.raw);
  assert.equal(set.body.currency, "GBP");
  assert.equal(Number(set.body.eurPerUnit), 2);
  assert.equal(set.body.setBy, adminId);

  const after = await search({ paymentCurrency: "EUR" });
  assert.equal(after.status, 200, after.raw);
  assert.deepEqual(after.body.results[0].payment, { currency: "EUR", total: "660.00" }, "the pinned 2 EUR/GBP rate must price the offer");
  assert.equal(Number(gbpFromEurPerUnit(after)), 2, "the quote must name the pinned rate it was priced with");

  const list = await call("GET", "/api/finance/fx-overrides", undefined, adminToken);
  assert.equal(list.status, 200, list.raw);
  assert.deepEqual(list.body.items.map((i: any) => [i.currency, Number(i.eurPerUnit), i.active]), [["GBP", 2, true]]);
});

test("S1-098b the pin expires at read time and the automatic rate comes back", { skip }, async () => {
  const set = await pin("GBP", "2", new Date(Date.now() + 1500).toISOString());
  assert.equal(set.status, 200, set.raw);
  assert.deepEqual(gbpPayment(await search({ paymentCurrency: "EUR" })), { currency: "EUR", total: "660.00" });

  await new Promise(r => setTimeout(r, 1700));
  const expired = await search({ paymentCurrency: "EUR" });
  assert.equal(expired.status, 200, expired.raw);
  assert.deepEqual(expired.body.results[0].payment, { currency: "EUR", total: "330.00" }, "after valid_until the automatic rate must apply");
  assert.equal(Number(gbpFromEurPerUnit(expired)), 1);

  const list = await call("GET", "/api/finance/fx-overrides", undefined, adminToken);
  assert.deepEqual(list.body.items, [], "an expired pin is not active and is not listed as such");
});

test("S1-098c setting and clearing a pin write audit rows", { skip }, async () => {
  const startId = (await pool.query("SELECT coalesce(max(id),0) AS m FROM audit_logs")).rows[0].m as number;
  const validUntil = new Date(Date.now() + 3600000).toISOString();
  assert.equal((await pin("GBP", "1.5", validUntil)).status, 200);
  const cleared = await unpin("GBP");
  assert.equal(cleared.status, 200, cleared.raw);

  const rows = (await pool.query(
    "SELECT action, entity_type, entity_id FROM audit_logs WHERE actor_id = $1 AND id > $2 ORDER BY id", [adminId, startId])).rows;
  assert.deepEqual(rows.map(r => [r.action, String(r.entity_type).trim(), String(r.entity_id).trim()]),
    [["fx_override.set", "currency", "GBP"], ["fx_override.cleared", "currency", "GBP"]]);

  assert.equal((await unpin("GBP")).status, 404, "clearing a pin that does not exist is a 404");
  assert.deepEqual(gbpPayment(await search({ paymentCurrency: "EUR" })), { currency: "EUR", total: "330.00" });
});

test("S1-098d DMC/sub-agency users cannot pin or clear a rate", { skip }, async () => {
  const validUntil = new Date(Date.now() + 3600000).toISOString();
  assert.equal((await pin("GBP", "2", validUntil, subToken)).status, 403);
  assert.equal((await unpin("GBP", subToken)).status, 403);
  assert.equal((await call("GET", "/api/finance/fx-overrides", undefined, subToken)).status, 403);
  assert.equal((await pin("GBP", "2", validUntil)).status, 200, "system_admin can pin");
});

test("S1-098e invalid currency, rate or validity returns 400", { skip }, async () => {
  const validUntil = new Date(Date.now() + 3600000).toISOString();
  const cases: [string, string | number, string, string][] = [
    ["XXX", "2", validUntil, "inactive currency"],
    ["EUR", "2", validUntil, "the reference currency has no rate row"],
    ["GBP", 0, validUntil, "a zero rate"],
    ["GBP", "-1", validUntil, "a negative rate"],
    ["GBP", "abc", validUntil, "a non-numeric rate"],
    ["GBP", "2", new Date(Date.now() - 60000).toISOString(), "a validity in the past"]
  ];
  for (const [currency, rate, until, label] of cases) {
    const r = await pin(currency, rate, until);
    assert.equal(r.status, 400, `${label} must be rejected: ${r.raw}`);
  }
  const noBody = await call("PUT", "/api/finance/fx-overrides/GBP", {}, adminToken);
  assert.equal(noBody.status, 400, "a missing rate and validity must be rejected");
  const missingList = await call("GET", "/api/finance/fx-overrides", undefined, adminToken);
  assert.deepEqual(missingList.body.items, [], "rejected pins leave nothing behind");
});
