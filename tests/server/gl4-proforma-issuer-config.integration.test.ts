import { pdfText } from "../helpers/pdf-text";
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
// GL4 (PRODUCTION_READINESS §7): the proforma issuer identity has two verified entry points — the
// platform_settings row written by PUT /api/admin/platform-settings and the PROFORMA_ISSUER_* deployment
// environment. The database wins per field; a legally incomplete identity blocks issuance with 409.
import test, { before, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

process.env.SESSION_SECRET ||= "gl4-issuer-config-integration-secret-32";
const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");

let server: Server, base = "", pool: any, hashPassword: (p: string) => string;
const PW = "integration-password-1";
const day = (o: number) => new Date(Date.now() + o * 86400000).toISOString().slice(0, 10);
const D1 = day(50), D2 = day(51), D3 = day(52);

const DB_ISSUER = { legal_name: "BED4BOOK Turizm A.Ş.", address: "Antalya, TR", tax_office: "Antalya Kurumlar", tax_number: "1234567890" };
const ENV_ISSUER = { legal_name: "BED4BOOK Dijital Hizmetler Ltd. Şti.", address: "İstanbul, TR", tax_office: "Beşiktaş", tax_number: "9876543210" };

const ENV_KEYS = {
  legal_name: "PROFORMA_ISSUER_LEGAL_NAME",
  address: "PROFORMA_ISSUER_ADDRESS",
  tax_office: "PROFORMA_ISSUER_TAX_OFFICE",
  tax_number: "PROFORMA_ISSUER_TAX_NUMBER",
  phone: "PROFORMA_ISSUER_PHONE",
  email: "PROFORMA_ISSUER_EMAIL"
} as const;
const savedEnv: Record<string, string | undefined> = {};
const clearIssuerEnv = () => { for (const key of Object.values(ENV_KEYS)) delete process.env[key]; };
const setIssuerEnv = (values: Partial<Record<keyof typeof ENV_KEYS, string>>) => {
  clearIssuerEnv();
  for (const [field, key] of Object.entries(ENV_KEYS)) {
    const value = values[field as keyof typeof ENV_KEYS];
    if (value !== undefined) process.env[key] = value;
  }
};

async function call(method: string, path: string, body?: unknown, token?: string, headers: Record<string, string> = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const buf = Buffer.from(await res.arrayBuffer());
  let json: any = null;
  try { json = JSON.parse(buf.toString("utf8")); } catch { /* binary or empty */ }
  return { status: res.status, body: json, buf, headers: res.headers };
}
const token = async (email: string) => {
  const r = await call("POST", "/api/auth/login", { email, password: PW });
  assert.equal(r.status, 200, `login ${email}: ${JSON.stringify(r.body)}`);
  return r.body.token as string;
};
/** Writes the issuer row with exactly the given fields; any other field is cleared. Idempotent. */
const setIssuerRow = (values: Partial<typeof DB_ISSUER>) =>
  pool.query(`INSERT INTO platform_settings(id,legal_name,address,tax_office,tax_number,phone,email)
              VALUES (1,$1,$2,$3,$4,NULL,NULL)
              ON CONFLICT (id) DO UPDATE SET legal_name=EXCLUDED.legal_name,address=EXCLUDED.address,tax_office=EXCLUDED.tax_office,
                tax_number=EXCLUDED.tax_number,phone=EXCLUDED.phone,email=EXCLUDED.email`,
             [values.legal_name ?? null, values.address ?? null, values.tax_office ?? null, values.tax_number ?? null]);

before(async () => {
  for (const key of Object.values(ENV_KEYS)) savedEnv[key] = process.env[key];
  clearIssuerEnv();
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
  if (skip) return;
  server.close(); await pool.end();
});

beforeEach(async () => {
  if (skip) return;
  clearIssuerEnv();
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings,
    booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups, fx_rate_history,
    proformas, proforma_counters CASCADE`);
  // S1.26: TRUNCATE removed the BED4BOOK owner record migration 153 seeds; restore it.
  await pool.query(`INSERT INTO agencies(name,type,parent_agency_id,active,is_platform_owner)
    SELECT 'BED4BOOK','master',NULL,true,true
    WHERE NOT EXISTS (SELECT 1 FROM agencies WHERE is_platform_owner)`);
});
afterEach(() => clearIssuerEnv());

/** Full catalogue + a pending booking, built through the API like the specification's journeys. */
async function seedBooking() {
  await pool.query("INSERT INTO users(email,password_hash,role,agency_id) VALUES ('admin@test.local',$1,'system_admin',NULL)", [hashPassword(PW)]);
  const admin = await token("admin@test.local");
  const agency = async (name: string, type: string, parent?: string, actor = admin) => {
    const r = await call("POST", "/api/admin/agencies", { name, type, ...(parent ? { parentAgencyId: parent } : {}) }, actor);
    assert.equal(r.status, 201, JSON.stringify(r.body)); return r.body.id as string;
  };
  const M1 = await agency("Ana Acente", "master");
  const user = async (email: string, role: string, agencyId: string | null) => {
    const r = await call("POST", "/api/admin/users", { email, password: PW, role, agencyId }, admin);
    assert.equal(r.status, 201, JSON.stringify(r.body));
  };
  await user("m1@test.local", "master_agency", M1);
  // S1-257: the DMC opens its own sub-agency; the operator cannot parent one under a DMC.
  const SA = await agency("Alt Acente", "sub", undefined, await token("m1@test.local"));
  await user("a@test.local", "sub_agency", SA);
  const t = { admin, m1: await token("m1@test.local"), a: await token("a@test.local") };

  const hotel = await call("POST", "/api/admin/hotels", { name: "Deniz Otel", location: "Antalya / Lara", category: "5*" }, t.m1);
  assert.equal(hotel.status, 201, JSON.stringify(hotel.body));
  const room = await call("POST", `/api/admin/hotels/${hotel.body.id}/rooms`, { name: "Standart", maxAdults: 2, maxChildren: 2 }, t.m1);
  assert.equal(room.status, 201, JSON.stringify(room.body));
  const rp = await call("POST", `/api/admin/rooms/${room.body.id}/rate-plans`, { boardName: "Her Şey Dahil", currency: "EUR", ...VALID_TERMS }, t.m1);
  assert.equal(rp.status, 201, JSON.stringify(rp.body));
  const cal = await call("PUT", `/api/admin/rate-plans/${rp.body.id}/calendar`, { dateFrom: D1, dateTo: D3, price: 100, allotment: 3 }, t.m1);
  assert.equal(cal.status, 200, JSON.stringify(cal.body));
  await call("POST", "/api/admin/publications", { ratePlanId: rp.body.id, agencyId: SA, markupType: "percent", markupValue: 15 }, t.m1);
  await call("PATCH", `/api/admin/hotels/${hotel.body.id}`, { status: "active" }, t.m1);

  const found = await call("POST", "/api/agency/searches", {
    checkIn: D1, checkOut: D3, rooms: 1, adults: 2, children: 0, childAges: [],
    roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"]
  }, t.a);
  assert.equal(found.status, 200, JSON.stringify(found.body));
  assert.equal(found.body.results.length, 1, JSON.stringify(found.body));
  const booked = await call("POST", "/api/agency/bookings", {
    quoteId: found.body.results[0].quoteId,
    guest: { firstName: "Ayşe", lastName: "Yılmaz", adults: 2, children: 0, childAges: [], email: "ayse@example.com", phone: "+90 532 000 11 22", nationality: "TR" },
    otherGuests: [{ firstName: "Mehmet", lastName: "Yılmaz", type: "adult", nationality: "TR" }],
    operationNote: "Geç giriş"
  }, t.a, { "Idempotency-Key": randomUUID() });
  assert.equal(booked.status, 201, JSON.stringify(booked.body));
  return { t, bookingId: booked.body.id as string };
}
const proforma = (bookingId: string, token: string) => call("GET", `/api/agency/bookings/${bookingId}/proforma`, undefined, token);
const counterOf = async () => (await pool.query("SELECT COALESCE(max(last_seq),0) AS c FROM proforma_counters")).rows[0].c as number;

test("GL4-1 a complete PROFORMA_ISSUER_* environment issues a proforma when the settings row is empty", { skip }, async () => {
  await setIssuerRow({});
  const { t, bookingId } = await seedBooking();
  setIssuerEnv(ENV_ISSUER);
  const res = await proforma(bookingId, t.a);
  assert.equal(res.status, 201, res.buf.toString("utf8"));
  assert.equal(res.buf.subarray(0, 5).toString(), "%PDF-");
  const text = await pdfText(res.buf);
  for (const value of Object.values(ENV_ISSUER)) assert.ok(text.includes(value), `proforma must show env issuer value "${value}"; got ${text}`);
});

test("GL4-2 an env identity missing one required field still blocks with 409 and consumes no number", { skip }, async () => {
  await setIssuerRow({});
  const { t, bookingId } = await seedBooking();
  setIssuerEnv({ legal_name: ENV_ISSUER.legal_name, address: ENV_ISSUER.address, tax_office: ENV_ISSUER.tax_office });
  const res = await proforma(bookingId, t.a);
  assert.equal(res.status, 409, res.buf.toString("utf8"));
  assert.equal(res.body?.error, "PROFORMA_ISSUER_INCOMPLETE", JSON.stringify(res.body));
  assert.deepEqual(res.body?.missing, ["tax_number"]);
  assert.equal(await counterOf(), 0);
  assert.equal((await pool.query("SELECT count(*)::int AS c FROM proformas WHERE booking_id=$1", [bookingId])).rows[0].c, 0);
});

test("GL4-3 the platform_settings row wins over the environment field by field", { skip }, async () => {
  await setIssuerRow(DB_ISSUER);
  const { t, bookingId } = await seedBooking();
  setIssuerEnv(ENV_ISSUER);
  const res = await proforma(bookingId, t.a);
  assert.equal(res.status, 201, res.buf.toString("utf8"));
  const text = await pdfText(res.buf);
  for (const value of Object.values(DB_ISSUER)) assert.ok(text.includes(value), `proforma must show the stored issuer value "${value}"`);
  for (const value of Object.values(ENV_ISSUER)) assert.ok(!text.includes(value), `env value "${value}" must not override a saved settings row`);
});

test("GL4-4 an incomplete settings row is completed by the environment fallback", { skip }, async () => {
  await setIssuerRow({ legal_name: DB_ISSUER.legal_name });
  const { t, bookingId } = await seedBooking();
  setIssuerEnv({ address: ENV_ISSUER.address, tax_office: ENV_ISSUER.tax_office, tax_number: ENV_ISSUER.tax_number });
  const res = await proforma(bookingId, t.a);
  assert.equal(res.status, 201, res.buf.toString("utf8"));
  const text = await pdfText(res.buf);
  for (const value of [DB_ISSUER.legal_name, ENV_ISSUER.address, ENV_ISSUER.tax_office, ENV_ISSUER.tax_number])
    assert.ok(text.includes(value), `proforma must show "${value}"`);
});

test("GL4-5 whitespace-only env values count as missing", { skip }, async () => {
  await setIssuerRow({});
  const { t, bookingId } = await seedBooking();
  setIssuerEnv({ legal_name: "   ", address: " \t ", tax_office: " ", tax_number: "  " });
  const res = await proforma(bookingId, t.a);
  assert.equal(res.status, 409, res.buf.toString("utf8"));
  assert.deepEqual(res.body?.missing, ["legal_name", "address", "tax_office", "tax_number"]);
});
