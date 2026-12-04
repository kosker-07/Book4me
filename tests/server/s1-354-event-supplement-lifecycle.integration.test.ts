// S1-354: Event supplement lifecycle proof — supplement lines stored at sale,
// voucher/proforma show them by name, later supplement edit leaves sold booking unchanged
// Required: DATABASE_URL pointing to a THROWAWAY database.
import test, { before, after, beforeEach, describe } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { pdfText } from "../helpers/pdf-text";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "event-supp-lifecycle-integration-secret-at-least-32";

let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;

async function call(method: string, path: string, token?: string, body?: unknown, headers: Record<string, string> = {}) {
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

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword, issueSession } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });

interface World {
  dmc: string; sub: string; platformOwner: string;
  hotel: string; room: string; plan: string;
  t: Record<"admin" | "master" | "sub", string>;
}
let w: World;

const STAY = { checkIn: "2030-12-30", checkOut: "2031-01-02", rooms: 1, adults: 2, children: 1, childAges: [5], roomOccupancies: [{ adults: 2, children: 1, childAges: [5] }], nationalities: ["TR"] };
const GUEST = { firstName: "Ali", lastName: "Veli", adults: 2, children: 1, childAges: [5], email: "ali@example.com", phone: "+90 555 111 22 33", nationality: "TR" };
const OTHER_GUESTS = [{ firstName: "Ayşe", lastName: "Veli", type: "adult", nationality: "TR" }, { firstName: "Can", lastName: "Veli", type: "child", age: 5, nationality: "TR" }];

async function search(token: string, overrides: object = {}) {
  return call("POST", "/api/agency/searches", token, { ...STAY, ...overrides });
}
async function book(token: string, quoteId: string, key = randomUUID(), body: object = {}) {
  return call("POST", "/api/agency/bookings", token, { quoteId, guest: GUEST, otherGuests: OTHER_GUESTS, operationNote: "Test", ...body }, { "Idempotency-Key": key });
}
async function approve(token: string, bookingId: string) {
  return call("PATCH", `/api/backoffice/bookings/${bookingId}/status`, token, { status: "approved" });
}

beforeEach(async () => {
  if (skip) return;
  await pool.query("TRUNCATE event_supplements, bookings, booking_price_snapshots, booking_nights, inventory_daily, agencies, users, hotels, rooms, rate_plans, agency_hotel_sales, audit_logs, fx_rates, idempotency_keys, vouchers, proformas, proforma_counters CASCADE");

  const dmc = randomUUID(), sub = randomUUID(), platformOwner = randomUUID();
  await pool.query(
    `INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'Event DMC','master',NULL),($2,'Event Agency','sub',$1)`,
    [dmc, sub]);
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id,is_platform_owner) VALUES ($1,'BED4BOOK','master',NULL,true)", [platformOwner]);
  const t = {} as World["t"];
  for (const [key, role, agency] of [["admin", "system_admin", null], ["master", "master_agency", dmc], ["sub", "sub_agency", sub]] as const) {
    const uid = randomUUID();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [uid, `ev-${key}@test.local`, hashPassword("integration-password-1"), role, agency]);
    t[key] = issueSession({ sub: uid, role, agencyId: agency, ver: 0 }, process.env.SESSION_SECRET!);
  }

  await pool.query("INSERT INTO platform_settings(id,legal_name,address,tax_office,tax_number) VALUES (1,'BED4BOOK Turizm A.Ş.','Antalya, TR','Antalya Kurumlar','1234567890') ON CONFLICT (id) DO UPDATE SET legal_name=EXCLUDED.legal_name,address=EXCLUDED.address,tax_office=EXCLUDED.tax_office,tax_number=EXCLUDED.tax_number");

  const hotel = randomUUID(), room = randomUUID(), plan = randomUUID();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Event Hotel','Antalya','active')", [hotel, dmc]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,'Double',2,2)", [room, hotel]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
    [plan, room, JSON.stringify({}), JSON.stringify({})]);
  const dates = ["2030-12-30", "2030-12-31", "2031-01-01"];
  for (const date of dates) {
    await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100.00,5) ON CONFLICT (rate_plan_id, stay_date) DO NOTHING", [plan, date]);
  }
  await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES ($1,$2,$3,'percent',10)", [sub, hotel, plan]);

  w = { dmc, sub, platformOwner, hotel, room, plan, t };
});

describe("S1-354 event supplement lifecycle proof", { skip }, () => {

  test("stores supplement lines (name, amount) in price snapshot at sale", async () => {
    await pool.query(
      `INSERT INTO event_supplements(hotel_id, name, event_date, is_compulsory, adult_price, child_prices, board_basis)
       VALUES ($1, 'New Year Gala Dinner', '2030-12-31'::date, true, 150.00, '{"0_5": 0}'::jsonb, '{}')`,
      [w.hotel]);

    const s = await search(w.t.sub);
    assert.equal(s.status, 200, s.raw);
    assert.ok(s.body.results.length > 0, "no search results");
    const winner = s.body.results[0];

    const b = await book(w.t.sub, winner.quoteId);
    assert.equal(b.status, 201, b.raw);

    const snap = await pool.query(
      `SELECT event_supplement_total, event_supplements FROM booking_price_snapshots WHERE booking_id = $1`,
      [b.body.id]);
    assert.equal(snap.rows.length, 1, "no price snapshot");
    assert.equal(snap.rows[0].event_supplement_total, "300.00", "event supplement total mismatch");

    const supps = snap.rows[0].event_supplements;
    assert.ok(Array.isArray(supps), "event_supplements is not an array");
    assert.equal(supps.length, 1, "expected exactly one supplement line");
    assert.equal(supps[0].name, "New Year Gala Dinner", "supplement name not stored");
    assert.equal(supps[0].amount, 30000, "supplement amount mismatch (300 EUR in cents)");
  });

  test("voucher shows supplement names after approval", async () => {
    await pool.query(
      `INSERT INTO event_supplements(hotel_id, name, event_date, is_compulsory, adult_price, child_prices, board_basis)
       VALUES ($1, 'New Year Gala Dinner', '2030-12-31'::date, true, 150.00, '{"0_5": 0}'::jsonb, '{}')`,
      [w.hotel]);

    const s = await search(w.t.sub);
    assert.equal(s.status, 200, s.raw);
    const winner = s.body.results[0];

    const b = await book(w.t.sub, winner.quoteId);
    assert.equal(b.status, 201, b.raw);

    const ap = await approve(w.t.master, b.body.id);
    assert.equal(ap.status, 200, ap.raw);

    const v = await call("GET", `/api/agency/bookings/${b.body.id}/voucher`, w.t.sub);
    assert.equal(v.status, 200, v.raw);
    assert.equal(v.headers.get("content-type"), "application/pdf");

    const text = await pdfText(v.buf);
    assert.ok(text.includes("New Year Gala Dinner"), `voucher must show supplement name; got: ${text}`);
  });

  test("proforma shows supplement names", async () => {
    await pool.query(
      `INSERT INTO event_supplements(hotel_id, name, event_date, is_compulsory, adult_price, child_prices, board_basis)
       VALUES ($1, 'New Year Gala Dinner', '2030-12-31'::date, true, 150.00, '{"0_5": 0}'::jsonb, '{}')`,
      [w.hotel]);

    const s = await search(w.t.sub);
    assert.equal(s.status, 200, s.raw);
    const winner = s.body.results[0];

    const b = await book(w.t.sub, winner.quoteId);
    assert.equal(b.status, 201, b.raw);

    const p = await call("GET", `/api/agency/bookings/${b.body.id}/proforma`, w.t.sub);
    assert.ok(p.status === 200 || p.status === 201, `proforma expected 200/201, got ${p.status}: ${p.raw}`);

    const text = await pdfText(p.buf);
    assert.ok(text.includes("New Year Gala Dinner"), `proforma must show supplement name; got: ${text}`);
  });

  test("later supplement edit does not alter a sold booking", async () => {
    const insert = await pool.query(
      `INSERT INTO event_supplements(hotel_id, name, event_date, is_compulsory, adult_price, child_prices, board_basis)
       VALUES ($1, 'New Year Gala Dinner', '2030-12-31'::date, true, 150.00, '{"0_5": 0}'::jsonb, '{}')
       RETURNING id`,
      [w.hotel]);
    const suppId = insert.rows[0].id;

    const s = await search(w.t.sub);
    assert.equal(s.status, 200, s.raw);
    const winner = s.body.results[0];

    const b = await book(w.t.sub, winner.quoteId);
    assert.equal(b.status, 201, b.raw);

    const ap = await approve(w.t.master, b.body.id);
    assert.equal(ap.status, 200, ap.raw);

    // Edit the supplement after the booking is sold
    const upd = await call("PATCH", `/api/admin/event-supplements/${suppId}`, w.t.master, {
      name: "Updated Gala Dinner",
      adultPrice: 200.00
    });
    assert.equal(upd.status, 200, upd.raw);
    assert.equal(upd.body.name, "Updated Gala Dinner");

    // Confirm the edit landed in the event_supplements table
    const current = await pool.query("SELECT name, adult_price FROM event_supplements WHERE id = $1", [suppId]);
    assert.equal(current.rows[0].name, "Updated Gala Dinner", "supplement edit did not persist");

    // The price snapshot must still show the original supplement name and amount
    const snap = await pool.query(
      `SELECT event_supplement_total, event_supplements FROM booking_price_snapshots WHERE booking_id = $1`,
      [b.body.id]);
    assert.equal(snap.rows.length, 1);
    assert.equal(snap.rows[0].event_supplement_total, "300.00", "snapshot supplement total changed");
    const supps = snap.rows[0].event_supplements;
    assert.ok(Array.isArray(supps));
    assert.equal(supps.length, 1);
    assert.equal(supps[0].name, "New Year Gala Dinner", "snapshot supplement name changed after edit");
    assert.equal(supps[0].amount, 30000, "snapshot supplement amount changed after edit");

    // A voucher regenerated after the edit still shows the original supplement name
    const v = await call("GET", `/api/agency/bookings/${b.body.id}/voucher`, w.t.sub);
    assert.equal(v.status, 200, v.raw);
    const text = await pdfText(v.buf);
    assert.ok(text.includes("New Year Gala Dinner"), `voucher must still show original supplement name; got: ${text}`);
    assert.ok(!text.includes("Updated Gala Dinner"), `voucher must not show edited supplement name; got: ${text}`);
  });
});
