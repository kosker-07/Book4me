// S4.14 VCH-SL: the voucher supplier line is a per-supplier setting. White-label permission belongs to the
// supplier contract, so only the platform operator (system_admin) can switch it, and a voucher of a supplier
// with the setting OFF never names that supplier.
import { pdfText } from "../helpers/pdf-text";
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "voucher-supplier-line-secret-at-least-32";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string;
const PW = "integration-password-1";

async function request(method: string, path: string, token: string, body?: unknown, headers: Record<string, string> = {}) {
  const r = await fetch(base + path, { method, headers: { authorization: "Bearer " + token, "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json() as any };
}
async function voucherText(token: string, bookingId: string): Promise<string> {
  const r = await fetch(base + "/api/agency/bookings/" + bookingId + "/voucher", { headers: { authorization: "Bearer " + token } });
  assert.equal(r.status, 200, "voucher status");
  return pdfText(Buffer.from(await r.arrayBuffer()));
}

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });
beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings,
    booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups,
    fx_rate_history, proforma_counters, supplier_connections, supplier_bookings CASCADE`);
});

const SUP_A = { kind: "hotel_api", name: "Alphatravel", code: "SUP-A" };
const SUP_B = { kind: "hotel_api", name: "Bravatravel", code: "SUP-B" };

/** One DMC sells its hotel to its sub-agency; the sub books two rooms on two separate bookings. */
async function world() {
  const { issueSession } = await import("../../server/security");
  const ma = randomUUID(), sub = randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id,document_language) VALUES ($1,'DMC A','master',null,'en'),($2,'Sub A','sub',$1,'en')", [ma, sub]);
  const adminId = randomUUID(), masterId = randomUUID(), subId = randomUUID();
  await pool.query("INSERT INTO users(id,email,password_hash,role) VALUES ($1,'vchsl-admin@test.local',$2,'system_admin')", [adminId, hashPassword(PW)]);
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,'vchsl-master@test.local',$2,'master_agency',$3),($4,'vchsl-sub@test.local',$2,'sub_agency',$5)",
    [masterId, hashPassword(PW), ma, subId, sub]);
  const admin = issueSession({ sub: adminId, role: "system_admin", agencyId: null, ver: 0 }, process.env.SESSION_SECRET!);
  const master = issueSession({ sub: masterId, role: "master_agency", agencyId: ma, ver: 0 }, process.env.SESSION_SECRET!);
  const buyer = issueSession({ sub: subId, role: "sub_agency", agencyId: sub, ver: 0 }, process.env.SESSION_SECRET!);

  const hotel = randomUUID(), room = randomUUID(), rp = randomUUID();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Voucher Line Hotel','Antalya','active')", [hotel, ma]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Standard')", [room, hotel]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
    [rp, room, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value,active) VALUES ($1,$2,$3,'percent',0,true)", [sub, hotel, rp]);
  const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const checkIn = day(40), checkOut = day(42);
  await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,5),($1,$3,100,5)", [rp, checkIn, day(41)]);
  return { ma, sub, hotel, admin, master, buyer, checkIn, checkOut };
}

async function book(w: any, buyer: string) {
  const search = await request("POST", "/api/agency/searches", buyer, {
    checkIn: w.checkIn, checkOut: w.checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
    roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"]
  });
  assert.equal(search.status, 200, JSON.stringify(search.body));
  const quote = search.body.results.find((x: any) => x.hotel.id === w.hotel);
  assert.ok(quote?.quoteId, "hotel must be in the search results");
  const booked = await request("POST", "/api/agency/bookings", buyer, {
    quoteId: quote.quoteId,
    guest: { firstName: "Test", lastName: "Guest", adults: 2, children: 0, childAges: [], email: "guest@test.local", phone: "+905551112233", nationality: "TR" },
    otherGuests: [{ firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" }],
    operationNote: "Voucher supplier line test"
  }, { "Idempotency-Key": randomUUID() });
  assert.equal(booked.status, 201, JSON.stringify(booked.body));
  return booked.body.id as string;
}

/** Approve the booking and attach the supplier-side row ("which supplier sold it"). */
async function approve(w: any, bookingId: string, supplierCode: string) {
  const approved = await request("PATCH", "/api/backoffice/bookings/" + bookingId + "/status", w.admin, { status: "approved" });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  await pool.query("INSERT INTO supplier_bookings(booking_id, supplier_code, client_reference, state) VALUES ($1,$2,$3,'SUPPLIER_CONFIRMING')",
    [bookingId, supplierCode, "B4B-" + randomUUID()]);
}

async function setup() {
  const w = await world();
  const bookingA = await book(w, w.buyer);
  const bookingB = await book(w, w.buyer);
  await approve(w, bookingA, SUP_A.code);
  await approve(w, bookingB, SUP_B.code);
  return { ...w, bookingA, bookingB };
}

test("VCH-SL-1 default OFF: the voucher has no supplier line", { skip }, async () => {
  const w = await setup();
  const a = await request("POST", "/api/integrations", w.admin, SUP_A);
  assert.equal(a.status, 201, JSON.stringify(a.body));
  assert.equal(a.body.code, "sup-a", "supplier codes are stored lower-case and matched case-insensitively");
  assert.equal(a.body.voucher_supplier_line, false, "the setting must default to OFF");
  const b = await request("POST", "/api/integrations", w.admin, SUP_B);
  assert.equal(b.status, 201, JSON.stringify(b.body));

  const text = await voucherText(w.buyer, w.bookingA);
  assert.ok(!text.includes(SUP_A.name), "a supplier with the setting OFF must not be named on the voucher:\n" + text);
  assert.ok(!text.includes(SUP_B.name), "unrelated supplier must not appear:\n" + text);
  assert.ok(text.includes("Voucher Line Hotel"), "the rest of the voucher is unchanged:\n" + text);
});

test("VCH-SL-2 operator turns the line ON for supplier A only: A vouchers name A, B vouchers stay clean", { skip }, async () => {
  const w = await setup();
  const a = await request("POST", "/api/integrations", w.admin, SUP_A);
  const b = await request("POST", "/api/integrations", w.admin, SUP_B);
  assert.equal(a.status, 201); assert.equal(b.status, 201);

  const on = await request("PATCH", "/api/integrations/" + a.body.id, w.admin, { voucherSupplierLine: true });
  assert.equal(on.status, 200, JSON.stringify(on.body));
  assert.equal(on.body.voucher_supplier_line, true);
  assert.equal(on.body.status, "disabled", "switching the line must not change the connection status");

  const voucherA = await voucherText(w.buyer, w.bookingA);
  assert.ok(voucherA.includes(SUP_A.name), "supplier A has the white-label permission, its vouchers must name it:\n" + voucherA);
  const voucherB = await voucherText(w.buyer, w.bookingB);
  assert.ok(!voucherB.includes(SUP_B.name), "supplier B has no permission, its vouchers must not name it:\n" + voucherB);
  assert.ok(!voucherB.includes(SUP_A.name), "another supplier's name must not leak into B's voucher:\n" + voucherB);

  // Turning it OFF again removes the line: the setting is read at every generation.
  const off = await request("PATCH", "/api/integrations/" + a.body.id, w.admin, { voucherSupplierLine: false });
  assert.equal(off.status, 200, JSON.stringify(off.body));
  assert.ok(!(await voucherText(w.buyer, w.bookingA)).includes(SUP_A.name), "OFF must remove the supplier line");
});

test("VCH-SL-3 only the platform operator may change the setting", { skip }, async () => {
  const w = await setup();
  const a = await request("POST", "/api/integrations", w.admin, SUP_A);
  assert.equal(a.status, 201);
  for (const [name, token] of [["master_agency", w.master], ["sub_agency", w.buyer]] as const) {
    assert.equal((await request("PATCH", "/api/integrations/" + a.body.id, token, { voucherSupplierLine: true })).status, 403, name);
    assert.equal((await request("GET", "/api/integrations", token)).status, 403, name);
  }
  assert.equal((await request("PATCH", "/api/integrations/" + randomUUID(), w.admin, { voucherSupplierLine: true })).status, 404);
  assert.equal((await request("PATCH", "/api/integrations/" + a.body.id, w.admin, { voucherSupplierLine: "yes" })).status, 400);
  assert.equal((await request("PATCH", "/api/integrations/" + a.body.id, w.admin, { voucherSupplierLine: true, status: "active" })).status, 400);
});

test("VCH-SL-4 the change is audit-logged with before and after", { skip }, async () => {
  const w = await setup();
  const a = await request("POST", "/api/integrations", w.admin, SUP_A);
  assert.equal(a.status, 201);
  const on = await request("PATCH", "/api/integrations/" + a.body.id, w.admin, { voucherSupplierLine: true });
  assert.equal(on.status, 200);
  const rows = (await pool.query("SELECT actor_id, before, after FROM audit_logs WHERE action = 'integration.voucher_line_updated' AND entity_type = 'supplier_connection' AND entity_id = $1", [a.body.id])).rows;
  assert.equal(rows.length, 1, "one audit row per change");
  assert.equal(rows[0].before.voucher_supplier_line, false);
  assert.equal(rows[0].after.voucher_supplier_line, true);
});
