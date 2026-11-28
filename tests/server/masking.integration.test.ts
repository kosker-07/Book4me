// S1-121 (SEC1): guest personal fields are masked in list responses and CSV/exports. The detail screen shows
// full values only for an operator or the booking tenant's own admin; every other caller gets masked values there
// too. This file is the red spec for step 1. Contract the implementation must satisfy:
//
//   server/masking.ts exports pure helpers:
//     maskEmail("ali@example.com")            -> "a***@e***.com"
//     maskPhone("+90 555 111 22 33")          -> "*** *** ** 33"
//     maskDocument("U12345678")               -> "*** 5678"        (last 4 digits/characters)
//     maskDateOfBirth("1985-04-12")           -> "1985-**-**"     (year only)
//     maskGuestPii({ email, phone, documentNumber, dateOfBirth, ...rest }) applies all four, keeps the rest.
//   Every helper is deterministic, pure, null-safe, and idempotent (masking a mask returns the same string).
//
//   GET /api/backoffice/bookings        returns guest_email/guest_phone, masked for every role (lists never show
//                                       full personal data, even for an operator).
//   GET /api/agency/bookings            never contains the raw e-mail/phone.
//   GET /api/reports/sales.csv          carries guest_email/guest_phone columns, masked.
//   GET /api/backoffice/bookings/:id    full values for system_admin and the owning master_agency.
//   GET /api/agency/bookings/:id        masked for a sub_agency user (no right to full personal data).
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const DB_URL = process.env.DATABASE_URL;
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "integration-test-secret-at-least-32-chars";
if (!DB_URL && process.env.CI) throw new Error("DATABASE_URL is required for integration tests in CI.");
const skip = DB_URL ? false : "DATABASE_URL not set; integration tests skipped locally";

const id = (prefix: string, n: number) => `${prefix}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const M1 = id("a", 1), M2 = id("a", 2), SA = id("a", 3), SB = id("a", 4);
const H1 = id("c", 1), R1 = id("d", 1), RP1 = id("b", 1), B1 = id("e", 1);
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

const RAW_EMAIL = "ali@example.com", RAW_PHONE = "+90 555 111 22 33";
const MASKED_EMAIL = "a***@e***.com", MASKED_PHONE = "*** *** ** 33";

let server: Server, base = "", pool: any, hashPassword: (p: string) => string;
const tok: Record<string, string> = {};

async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await res.text();
  let json: any = null;
  try { json = raw ? JSON.parse(raw) : null; } catch { /* non-JSON (CSV) */ }
  return { status: res.status, body: json, raw };
}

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
    booking_status_history, booking_nights, booking_guests, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers,
    market_groups, fx_rate_history, proforma_counters, booking_price_snapshots, supplier_bookings CASCADE`);
  await pool.query(`INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'Master One','master',NULL),($2,'Master Two','master',NULL),($3,'Sub A','sub',$1),($4,'Sub B','sub',$2)`,
    [M1, M2, SA, SB]);
  const pw = hashPassword("integration-password-1");
  const users: [string, string, string | null][] = [
    ["admin", "system_admin", null], ["bo", "back_office", null], ["m1", "master_agency", M1], ["a", "sub_agency", SA]
  ];
  for (const [name, role, agency] of users)
    await pool.query("INSERT INTO users(email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4)", [`${name}@test.local`, pw, role, agency]);
  await pool.query(`INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Hotel One','Antalya','active')`, [H1, M1]);
  await pool.query(`INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,'Double',2,2)`, [R1, H1]);
  await pool.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'AI','EUR',$3::jsonb,$4::jsonb)`,
    [RP1, R1, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  await pool.query(`INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,
      guest_first_name,guest_last_name,guest_email,guest_phone)
    VALUES ($1,'B-SEC1-1',$2,$3,$4,$5::date,$6::date,1,300,'EUR','approved','Ali','Veli',$7,$8)`,
    [B1, SA, H1, RP1, day(30), day(32), RAW_EMAIL, RAW_PHONE]);
  for (const [name] of users) {
    const r = await call("POST", "/api/auth/login", { email: `${name}@test.local`, password: "integration-password-1" });
    assert.equal(r.status, 200, `login ${name}`);
    tok[name] = r.body.token;
  }
});

// S1-121e: the shared helper is pure and idempotent. It is imported dynamically so the other cases still run.
test("S1-121e masking helpers are pure, null-safe and idempotent", { skip }, async () => {
  const m = await import("../../server/masking");
  assert.equal(m.maskEmail(RAW_EMAIL), MASKED_EMAIL);
  assert.equal(m.maskPhone(RAW_PHONE), MASKED_PHONE);
  assert.equal(m.maskDocument("U12345678"), "*** 5678");
  assert.equal(m.maskDateOfBirth("1985-04-12"), "1985-**-**");
  for (const fn of [m.maskEmail, m.maskPhone, m.maskDocument, m.maskDateOfBirth]) {
    assert.equal(fn(null), null);
    assert.equal(fn(undefined), null);
    assert.equal(fn(""), null);
  }
  assert.equal(m.maskEmail(MASKED_EMAIL), MASKED_EMAIL);
  assert.equal(m.maskPhone(MASKED_PHONE), MASKED_PHONE);
  assert.equal(m.maskDocument("*** 5678"), "*** 5678");
  assert.equal(m.maskDateOfBirth("1985-**-**"), "1985-**-**");
  const guest = { email: RAW_EMAIL, phone: RAW_PHONE, documentNumber: "U12345678", dateOfBirth: "1985-04-12", firstName: "Ali" };
  const once = m.maskGuestPii(guest);
  assert.deepEqual(once, { email: MASKED_EMAIL, phone: MASKED_PHONE, documentNumber: "*** 5678", dateOfBirth: "1985-**-**", firstName: "Ali" });
  assert.deepEqual(m.maskGuestPii(once), once);
  assert.deepEqual(guest, { email: RAW_EMAIL, phone: RAW_PHONE, documentNumber: "U12345678", dateOfBirth: "1985-04-12", firstName: "Ali" });
});

// S1-121a: list responses carry masked values, even for an operator.
test("S1-121a backoffice bookings list returns masked e-mail and phone", { skip }, async () => {
  const r = await call("GET", "/api/backoffice/bookings", undefined, tok.admin);
  assert.equal(r.status, 200, r.raw);
  const row = r.body.items.find((b: any) => b.id === B1);
  assert.ok(row, "seeded booking missing from the list");
  assert.equal(row.guest_email, MASKED_EMAIL);
  assert.equal(row.guest_phone, MASKED_PHONE);
  assert.ok(!r.raw.includes(RAW_EMAIL), "raw e-mail leaked in the list response");
  assert.ok(!r.raw.includes(RAW_PHONE), "raw phone leaked in the list response");
});

// S1-121a (guard): the agency list must not expose raw personal data to a sub-agency.
test("S1-121a2 agency bookings list never contains the raw e-mail or phone", { skip }, async () => {
  const r = await call("GET", "/api/agency/bookings", undefined, tok.a);
  assert.equal(r.status, 200, r.raw);
  assert.ok(!r.raw.includes(RAW_EMAIL), "raw e-mail leaked in the agency list");
  assert.ok(!r.raw.includes(RAW_PHONE), "raw phone leaked in the agency list");
});

// S1-121b: the CSV export carries the contact columns but masked.
test("S1-121b sales CSV exports masked e-mail and phone, never the raw value", { skip }, async () => {
  const r = await call("GET", "/api/reports/sales.csv", undefined, tok.admin);
  assert.equal(r.status, 200, r.raw);
  assert.ok(r.raw.includes("guest_email"), "CSV must carry a guest_email column");
  assert.ok(r.raw.includes("guest_phone"), "CSV must carry a guest_phone column");
  assert.ok(r.raw.includes(MASKED_EMAIL), "CSV must contain the masked e-mail");
  assert.ok(!r.raw.includes(RAW_EMAIL), "raw e-mail leaked in the CSV export");
  assert.ok(!r.raw.includes(RAW_PHONE), "raw phone leaked in the CSV export");
});

// S1-121c: the back-office detail keeps full values for an operator and the owning DMC admin.
test("S1-121c backoffice detail shows full values to an authorised role", { skip }, async () => {
  for (const who of ["admin", "bo", "m1"]) {
    const r = await call("GET", `/api/backoffice/bookings/${B1}`, undefined, tok[who]);
    assert.equal(r.status, 200, `${who}: ${r.raw}`);
    assert.equal(r.body.guest_email, RAW_EMAIL, `${who} must see the full e-mail`);
    assert.equal(r.body.guest_phone, RAW_PHONE, `${who} must see the full phone`);
  }
});

// S1-121d: a caller without the right gets masked values on detail too.
test("S1-121d agency detail masks values for a sub-agency user", { skip }, async () => {
  const r = await call("GET", `/api/agency/bookings/${B1}`, undefined, tok.a);
  assert.equal(r.status, 200, r.raw);
  assert.equal(r.body.guest_email, MASKED_EMAIL);
  assert.equal(r.body.guest_phone, MASKED_PHONE);
  assert.ok(!r.raw.includes(RAW_EMAIL), "raw e-mail leaked on the agency detail");
  assert.ok(!r.raw.includes(RAW_PHONE), "raw phone leaked on the agency detail");
});
