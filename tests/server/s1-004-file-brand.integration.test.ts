import { pdfInfo } from "../helpers/pdf-info";
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
// S1-004 (BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar §S1.1): a voucher/proforma carries the BED4BOOK brand.
// Page text is pinned by DL2/DL3/J24; this file pins the PDF Info dictionary — the file properties a viewer
// or indexer shows — so neither the buyer agency nor the hidden supplier can be identified from the file.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

process.env.SESSION_SECRET ||= "s1-004-file-brand-integration-secret-32";
const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");

let server: Server, base = "", pool: any, hashPassword: (p: string) => string;
const PW = "integration-password-1";
const day = (o: number) => new Date(Date.now() + o * 86400000).toISOString().slice(0, 10);
const D1 = day(80), D2 = day(81), D3 = day(82);

const ISSUER = { legal_name: "BED4BOOK Turizm A.Ş.", address: "Antalya, TR", tax_office: "Antalya Kurumlar", tax_number: "1234567890" };
const SELLER = "Hidden Supplier DMC Ltd";
const CONTRACT_CODE = "SUP_DMC_A_2026";
const BUYER_SIDE = ["Anadolu DMC", "Anadolu Sub"];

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

/** Sub-agency booking on a DMC hotel whose contract names the hidden supplier; issuer identity is complete. */
async function seedBooking() {
  const { legal_name, address, tax_office, tax_number } = ISSUER;
  await pool.query(`INSERT INTO platform_settings(id,legal_name,address,tax_office,tax_number) VALUES (1,$1,$2,$3,$4)
    ON CONFLICT (id) DO UPDATE SET legal_name=EXCLUDED.legal_name,address=EXCLUDED.address,tax_office=EXCLUDED.tax_office,tax_number=EXCLUDED.tax_number`,
    [legal_name, address, tax_office, tax_number]);
  await pool.query("INSERT INTO users(email,password_hash,role,agency_id) VALUES ('admin@test.local',$1,'system_admin',NULL)", [hashPassword(PW)]);
  const admin = await token("admin@test.local");
  const agency = async (name: string, type: string, parent?: string) => {
    const r = await call("POST", "/api/admin/agencies", { name, type, ...(parent ? { parentAgencyId: parent } : {}) }, admin);
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body.id as string;
  };
  const MA = await agency("Anadolu DMC", "master");
  const user = async (email: string, role: string, agencyId: string) => {
    const r = await call("POST", "/api/admin/users", { email, password: PW, role, agencyId }, admin);
    assert.equal(r.status, 201, JSON.stringify(r.body));
  };
  await user("m1@test.local", "master_agency", MA);
  const m1 = await token("m1@test.local");
  // S1-257: a platform-wide creator's sub-agency always hangs off BED4BOOK, so the DMC opens its own sub.
  const sub = await call("POST", "/api/admin/agencies", { name: "Anadolu Sub", type: "sub" }, m1);
  assert.equal(sub.status, 201, JSON.stringify(sub.body));
  const SA = sub.body.id as string;
  await user("sa@test.local", "sub_agency", SA);
  const t = { m1, sa: await token("sa@test.local") };

  const hotel = await call("POST", "/api/admin/hotels", { name: "Deniz Otel", location: "Antalya / Lara", category: "5*" }, t.m1);
  assert.equal(hotel.status, 201, JSON.stringify(hotel.body));
  const room = await call("POST", `/api/admin/hotels/${hotel.body.id}/rooms`, { name: "Standart", maxAdults: 2, maxChildren: 2 }, t.m1);
  assert.equal(room.status, 201, JSON.stringify(room.body));
  const rp = await call("POST", `/api/admin/rooms/${room.body.id}/rate-plans`, { boardName: "Her Şey Dahil", currency: "EUR", ...VALID_TERMS }, t.m1);
  assert.equal(rp.status, 201, JSON.stringify(rp.body));
  await pool.query("UPDATE hotel_contracts SET code=$1, seller_legal_name=$2", [CONTRACT_CODE, SELLER]);
  const cal = await call("PUT", `/api/admin/rate-plans/${rp.body.id}/calendar`, { dateFrom: D1, dateTo: D3, price: 100, allotment: 3 }, t.m1);
  assert.equal(cal.status, 200, JSON.stringify(cal.body));
  await call("POST", "/api/admin/publications", { ratePlanId: rp.body.id, agencyId: SA, markupType: "percent", markupValue: 15 }, t.m1);
  await call("PATCH", `/api/admin/hotels/${hotel.body.id}`, { status: "active" }, t.m1);

  const found = await call("POST", "/api/agency/searches", {
    checkIn: D1, checkOut: D3, rooms: 1, adults: 2, children: 0, childAges: [],
    roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"]
  }, t.sa);
  assert.equal(found.status, 200, JSON.stringify(found.body));
  assert.equal(found.body.results.length, 1, JSON.stringify(found.body));
  const booked = await call("POST", "/api/agency/bookings", {
    quoteId: found.body.results[0].quoteId,
    guest: { firstName: "Ayşe", lastName: "Yılmaz", adults: 2, children: 0, childAges: [], email: "ayse@example.com", phone: "+90 532 000 11 22", nationality: "TR" },
    otherGuests: [{ firstName: "Mehmet", lastName: "Yılmaz", type: "adult", nationality: "TR" }],
    operationNote: "Geç giriş"
  }, t.sa, { "Idempotency-Key": randomUUID() });
  assert.equal(booked.status, 201, JSON.stringify(booked.body));
  const bookingId = booked.body.id as string;
  await pool.query("UPDATE bookings SET status='approved' WHERE id=$1", [bookingId]);
  const detail = await call("GET", `/api/agency/bookings/${bookingId}`, undefined, t.sa);
  assert.equal(detail.status, 200, JSON.stringify(detail.body));
  return { t, bookingId, bookingNo: detail.body.booking_no as string };
}

test("S1-004a voucher file metadata carries the BED4BOOK brand only", { skip }, async () => {
  const { t, bookingId, bookingNo } = await seedBooking();
  const res = await call("GET", `/api/agency/bookings/${bookingId}/voucher`, undefined, t.sa);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const info = await pdfInfo(res.buf);
  assert.equal(info.Author, "BED4BOOK", `voucher Author must be the brand, got ${JSON.stringify(info)}`);
  assert.ok((info.Title ?? "").includes("BED4BOOK"), `voucher Title must carry the brand, got ${JSON.stringify(info)}`);
  assert.ok((info.Title ?? "").includes(bookingNo), `voucher Title must carry the booking number, got ${JSON.stringify(info)}`);
  assert.ok((info.Keywords ?? "").includes("BED4BOOK"), `voucher Keywords must carry the brand, got ${JSON.stringify(info)}`);
  const all = JSON.stringify(info);
  for (const secret of [...BUYER_SIDE, SELLER, CONTRACT_CODE])
    assert.ok(!all.includes(secret), `voucher file properties must not name "${secret}": ${all}`);
});

test("S1-004b proforma file metadata carries the BED4BOOK brand only", { skip }, async () => {
  const { t, bookingId } = await seedBooking();
  const res = await call("GET", `/api/agency/bookings/${bookingId}/proforma`, undefined, t.sa);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const info = await pdfInfo(res.buf);
  assert.equal(info.Author, "BED4BOOK", `proforma Author must be the brand, got ${JSON.stringify(info)}`);
  assert.ok((info.Keywords ?? "").includes("BED4BOOK"), `proforma Keywords must carry the brand, got ${JSON.stringify(info)}`);
  const all = JSON.stringify(info);
  for (const secret of [...BUYER_SIDE, SELLER, CONTRACT_CODE])
    assert.ok(!all.includes(secret), `proforma file properties must not name "${secret}": ${all}`);
});
