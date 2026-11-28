// S1-210 residence country (DMC annex S1.24, first bullet): residence is stored apart from nationality, and
// pricing eligibility still follows the single-family nationality rule (docs/NATIONALITY_PRICING_TR.md).
// Integration tests against real PostgreSQL with all migrations applied. DATABASE_URL must point to a
// THROWAWAY database; without it the cases skip (CI makes skips a failure).
// Search and booking both reject a bad code through server/validation.ts validateResidenceCountry().
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const DB_URL = process.env.DATABASE_URL;

process.env.SESSION_SECRET = process.env.SESSION_SECRET || "integration-test-secret-at-least-32-chars";
if (!DB_URL && process.env.CI) throw new Error("DATABASE_URL is required for integration tests in CI.");
const skip = DB_URL ? false : "DATABASE_URL not set; integration tests skipped locally";

const id = (p: string, n: number) => `${p}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const M1 = id("a", 1), SA = id("a", 3);
const H1 = id("c", 1), R1 = id("d", 1), RP = id("b", 1), C1 = id("e", 1);

let server: Server, base = "", pool: any, hashPassword: (p: string) => string;
const tok: Record<string, string> = {};
const day = (o: number) => new Date(Date.now() + o * 86400000).toISOString().slice(0, 10);
const IN = day(20), N2 = day(21), OUT = day(22);
const stay = (extra: object = {}) => ({ checkIn: IN, checkOut: OUT, rooms: 1, adults: 2, children: 0, childAges: [], roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"], ...extra });

async function call(method: string, path: string, body?: unknown, token?: string, headers: Record<string, string> = {}) {
  const res = await fetch(base + path, {
    method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await res.text();
  let json: any = null; try { json = raw ? JSON.parse(raw) : null; } catch { /* not json */ }
  return { status: res.status, body: json, raw };
}
const search = (extra: object = {}) => call("POST", "/api/agency/searches", stay(extra), tok.a);
const winner = (s: any) => s.body.results.filter((r: any) => r.hotel.id === H1 && r.board === "AI")[0];

/** Books the single H1/AI winner; `extra` goes on the booking body beside the quote id. */
async function book(extra: object = {}, searchExtra: object = {}) {
  const s = await search(searchExtra);
  assert.equal(s.status, 200, s.raw);
  const w = winner(s); assert.ok(w, `expected the H1/AI winner: ${s.raw}`);
  return call("POST", "/api/agency/bookings", {
    quoteId: w.quoteId,
    guest: { firstName: "Lead", lastName: "Guest", adults: 2, children: 0, childAges: [], email: "lead@example.com", phone: "+90 555 000 11 22", nationality: "TR" },
    otherGuests: [{ firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" }],
    operationNote: "Note", ...extra
  }, tok.a, { "Idempotency-Key": randomUUID() });
}
const detail = async (bookingId: string) => (await call("GET", `/api/agency/bookings/${bookingId}`, undefined, tok.a)).body;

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
  const pw = hashPassword("integration-password-1");
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings,
      booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers,
      market_groups, fx_rate_history, proforma_counters CASCADE`);
    await c.query("UPDATE currencies SET active = true");
    await c.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'Master One','master',NULL),($2,'Sub A','sub',$1)", [M1, SA]);
    await c.query("INSERT INTO users(email,password_hash,role,agency_id) VALUES ('a@test.local',$1,'sub_agency',$2)", [pw, SA]);
    await c.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Hotel One','Antalya','active')", [H1, M1]);
    await c.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,'Double',3,2)", [R1, H1]);
    await c.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms)
      VALUES ($1,$2,'AI','EUR',$3::jsonb,$4::jsonb)`, [RP, R1, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
    // One contract, one rate plan: Turkey included, Russia excluded. The residence country must never enter this test.
    await c.query(`INSERT INTO hotel_contracts(id,hotel_id,code,name,currency,seller_legal_name,status)
      VALUES ($1,$2,'TR-RES','Turkey only','EUR','Hotel One Turizm A.Ş.','active')`, [C1, H1]);
    await c.query("UPDATE contract_rate_plans SET contract_id=$2 WHERE rate_plan_id=$1", [RP, C1]);
    await c.query("INSERT INTO contract_nationality_rules(contract_id,rule_type,country_code,market_group_id) VALUES ($1,'include','TR',NULL),($1,'exclude','RU',NULL)", [C1]);
    await c.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,5),($1,$3,100,5)", [RP, IN, N2]);
    await c.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES ($1,$2,$3,'percent',0)", [SA, H1, RP]);
    await c.query("INSERT INTO fx_rates(currency,eur_per_unit,source) VALUES ('USD',0.9,'test')");
    await c.query("COMMIT");
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
  const login = await call("POST", "/api/auth/login", { email: "a@test.local", password: "integration-password-1" });
  assert.equal(login.status, 200, login.raw);
  tok.a = login.body.token;
});

// ---------------------------------------------------------------- S1-210a residence stored apart from nationality
test("S1-210a a booking stores residence_country apart from guest_nationality", { skip }, async () => {
  const b = await book({ residenceCountry: "DE" }, { residenceCountry: "DE" });
  assert.equal(b.status, 201, b.raw);
  const d = await detail(b.body.id);
  assert.equal(d.guest_nationality, "TR", "nationality stays the passport nationality of the family");
  assert.equal(d.residence_country, "DE", "residence country is stored on its own field");
  // Every guest still carries the passport nationality; residence never overwrites it.
  assert.ok(d.guests.every((g: any) => g.nationality === "TR"), JSON.stringify(d.guests));
  const row = (await pool.query("SELECT residence_country FROM bookings WHERE id=$1", [b.body.id])).rows[0];
  assert.equal(row.residence_country, "DE");
});

// ---------------------------------------------------------------- S1-210b eligibility follows nationality only
test("S1-210b a residence that differs from nationality changes neither eligibility nor price", { skip }, async () => {
  const plain = await search();
  assert.equal(plain.status, 200, plain.raw);
  const plainWinner = winner(plain);
  assert.equal(plainWinner.total, "200.00");

  // RU is excluded by the contract, DE is not on the market list at all. As residence neither matters.
  for (const residence of ["RU", "DE"]) {
    const s = await search({ residenceCountry: residence });
    assert.equal(s.status, 200, `search with residence ${residence}: ${s.raw}`);
    const w = winner(s);
    assert.ok(w, `residence ${residence} must not filter the TR-eligible contract`);
    assert.equal(w.total, plainWinner.total, `residence ${residence} must not change the price`);
    assert.deepEqual(w.contractId, plainWinner.contractId);
  }

  // A resident of an excluded country books at the nationality price; the contract accepts TR alone.
  const b = await book({ residenceCountry: "RU" }, { residenceCountry: "RU" });
  assert.equal(b.status, 201, b.raw);
  assert.equal(b.body.total, "200.00");
  const d = await detail(b.body.id);
  assert.equal(d.guest_nationality, "TR");
  assert.equal(d.residence_country, "RU");
  assert.equal(d.priceSnapshot.contract_code, "TR-RES");
});

// ---------------------------------------------------------------- S1-210c invalid codes are rejected
test("S1-210c an invalid residence country returns 400 on search and on booking", { skip }, async () => {
  for (const bad of ["DEU", "12", "D"]) {
    const s = await search({ residenceCountry: bad });
    assert.equal(s.status, 400, `search residenceCountry ${JSON.stringify(bad)}: ${s.raw}`);
    assert.equal(s.body.fields?.residenceCountry, "INVALID_COUNTRY_CODE", s.raw);

    const b = await book({ residenceCountry: bad });
    assert.equal(b.status, 400, `booking residenceCountry ${JSON.stringify(bad)}: ${b.raw}`);
    assert.equal(b.body.fields?.residenceCountry, "INVALID_COUNTRY_CODE", b.raw);
  }
});

// ---------------------------------------------------------------- S1-210d omission keeps today's behaviour
test("S1-210d omitting residenceCountry leaves the response and the booking unchanged", { skip }, async () => {
  const withField = await search({ residenceCountry: "DE" });
  const without = await search();
  assert.equal(without.status, 200, without.raw);
  const bare = (s: any) => JSON.stringify(s.body.results.map((r: any) => ({ ...r, quoteId: undefined })));
  assert.equal(bare(without), bare(withField), "an explicit residence must not alter search results");

  const b = await book();
  assert.equal(b.status, 201, b.raw);
  const d = await detail(b.body.id);
  assert.equal(d.residence_country, null, "no residence sent -> NULL, not a default country");
  assert.equal(d.guest_nationality, "TR");
});
