import { pdfText } from "../helpers/pdf-text";
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
// J24 (PRODUCTION_READINESS §7, S1-071): a proforma may only be issued by a complete BED4BOOK issuing entity.
// The seller is the platform, never the hidden supplier DMC; an incomplete issuer identity yields 409 and no PDF.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

process.env.SESSION_SECRET ||= "j24-issuer-integration-secret-at-least-32";
const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");

let server: Server, base = "", pool: any, hashPassword: (p: string) => string;
const PW = "integration-password-1";
const day = (o: number) => new Date(Date.now() + o * 86400000).toISOString().slice(0, 10);
const D1 = day(50), D2 = day(51), D3 = day(52);

const ISSUER = { legal_name: "BED4BOOK Turizm A.Ş.", address: "Antalya, TR", tax_office: "Antalya Kurumlar", tax_number: "1234567890" };
const DMC_NAME = "Saklı Tedarikçi DMC A.Ş.";
const ISSUER_FIELDS = ["legal_name", "address", "tax_office", "tax_number"] as const;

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
const setIssuer = (values: Partial<Record<(typeof ISSUER_FIELDS)[number] | "phone" | "email", string | null>>) =>
  pool.query(`INSERT INTO platform_settings(id,legal_name,address,tax_office,tax_number,phone,email)
              VALUES (1,$1,$2,$3,$4,$5,$6)
              ON CONFLICT (id) DO UPDATE SET legal_name=EXCLUDED.legal_name,address=EXCLUDED.address,tax_office=EXCLUDED.tax_office,
                tax_number=EXCLUDED.tax_number,phone=EXCLUDED.phone,email=EXCLUDED.email`,
             [values.legal_name ?? null, values.address ?? null, values.tax_office ?? null, values.tax_number ?? null,
              values.phone ?? null, values.email ?? null]);
const counterOf = async () => (await pool.query("SELECT COALESCE(max(last_seq),0) AS c FROM proforma_counters")).rows[0].c as number;

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => { if (skip) return; server.close(); await pool.end(); });

beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings,
    booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups, fx_rate_history,
    proformas, proforma_counters CASCADE`);
  // S1.26: TRUNCATE removed the BED4BOOK owner record migration 153 seeds; restore it.
  await pool.query(`INSERT INTO agencies(name,type,parent_agency_id,active,is_platform_owner)
    SELECT 'BED4BOOK','master',NULL,true,true
    WHERE NOT EXISTS (SELECT 1 FROM agencies WHERE is_platform_owner)`);
});

/** Full catalogue + a pending booking, built through the API like the specification's journeys. */
async function seedBooking() {
  const { legal_name, address, tax_office, tax_number } = ISSUER;
  await setIssuer({ legal_name, address, tax_office, tax_number });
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
  // The supplier DMC is the hidden party on a buyer document; it must never reach the proforma.
  await pool.query("UPDATE hotel_contracts SET seller_legal_name=$1", [DMC_NAME]);
  return { t, bookingId: booked.body.id as string };
}
const proforma = (bookingId: string, token: string) => call("GET", `/api/agency/bookings/${bookingId}/proforma`, undefined, token);

test("J24-1 complete issuer identity issues a proforma naming only the BED4BOOK entity", { skip }, async () => {
  const { t, bookingId } = await seedBooking();
  const res = await proforma(bookingId, t.a);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.buf.subarray(0, 5).toString(), "%PDF-");
  const text = await pdfText(res.buf);
  for (const s of [ISSUER.legal_name, ISSUER.address, ISSUER.tax_office, ISSUER.tax_number])
    assert.ok(text.includes(s), `proforma must show issuer field "${s}"; got ${text}`);
  assert.ok(!text.includes(DMC_NAME), "the hidden supplier DMC must never appear on a proforma");
});

for (const field of ISSUER_FIELDS) {
  const n = ISSUER_FIELDS.indexOf(field) + 2;
  test(`J24-${n} missing ${field} → 409 PROFORMA_ISSUER_INCOMPLETE and no PDF`, { skip }, async () => {
    const { t, bookingId } = await seedBooking();
    await setIssuer({ ...ISSUER, [field]: null });
    const res = await proforma(bookingId, t.a);
    assert.equal(res.status, 409, res.buf.toString("utf8"));
    assert.equal(res.body?.error, "PROFORMA_ISSUER_INCOMPLETE", JSON.stringify(res.body));
    assert.deepEqual(res.body?.missing, [field]);
    assert.match(res.headers.get("content-type") ?? "", /^application\/json(;|$)/, "a refused issue must not return a PDF");
    assert.equal((await pool.query("SELECT count(*)::int AS c FROM proformas WHERE booking_id=$1", [bookingId])).rows[0].c, 0);
  });
}

test("J24-8 whitespace-only issuer fields count as missing", { skip }, async () => {
  const { t, bookingId } = await seedBooking();
  await setIssuer({ legal_name: "   ", address: " \t ", tax_office: ISSUER.tax_office, tax_number: ISSUER.tax_number });
  const res = await proforma(bookingId, t.a);
  assert.equal(res.status, 409, res.buf.toString("utf8"));
  assert.equal(res.body?.error, "PROFORMA_ISSUER_INCOMPLETE");
  assert.deepEqual(res.body?.missing, ["legal_name", "address"]);
});

test("J24-6 a refused issue does not consume a proforma number", { skip }, async () => {
  const { t, bookingId } = await seedBooking();
  assert.equal(await counterOf(), 0);
  await setIssuer({ ...ISSUER, tax_number: null });
  assert.equal((await proforma(bookingId, t.a)).status, 409);
  assert.equal(await counterOf(), 0, "the per-year counter must not advance on a refused issue");
  await setIssuer({ ...ISSUER });
  const ok = await proforma(bookingId, t.a);
  assert.equal(ok.status, 201);
  assert.equal(ok.headers.get("x-proforma-number"), `PF-${new Date().getUTCFullYear()}-000001`);
});

test("J24-7 an already-issued proforma stays downloadable after the issuer data is cleared", { skip }, async () => {
  const { t, bookingId } = await seedBooking();
  const first = await proforma(bookingId, t.a);
  assert.equal(first.status, 201);
  const sha = first.headers.get("x-proforma-sha256");
  await setIssuer({ legal_name: null, address: null, tax_office: null, tax_number: null });
  const again = await proforma(bookingId, t.a);
  assert.equal(again.status, 200, "an issued document is not withdrawn by a later settings change");
  assert.equal(again.headers.get("x-proforma-sha256"), sha);
  assert.deepEqual(again.buf, first.buf, "the stored PDF is returned unchanged");
});
