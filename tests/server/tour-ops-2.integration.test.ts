// TOUR-OPS-2 (#1240, S1.29 §6): guide voucher sale and guide cash held on a departure.
// Rules under test:
//  - S1-091a/b: a voucher sold on a departure is recorded and audited, a duplicate voucher number
//               is refused, and no ledger entry is written for the sale.
//  - S1-091c: the Tour module gate and tenant scope still hold (foreign departure is 404).
//  - S1-092a/b: the departure sheet can be mailed to the tour supplier; no contact is a 409.
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "tour-ops-2-secret-at-least-32-bytes-long";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;
const PW = "integration-password-1";

async function call(method: string, p: string, token: string, body?: unknown) {
  const r = await fetch(base + p, {
    method,
    headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const type = r.headers.get("content-type") ?? "";
  return { status: r.status, body: type.includes("json") ? await r.json() as any : await r.text() as string };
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
  dmc: string; other: string; noTour: string; pkg: string; hotel: string; guide: string;
  tour: string; dep: string; otherDep: string; booking: string;
  t: Record<"dmc" | "noTour", string>;
}
let w: World;

beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE tour_guide_vouchers, tour_guide_cash, tour_guide_cash_balances, tour_supplier_contacts,
    tour_ops_status_history, tour_ops_assignments, tour_departures, tour_bookings, tours,
    booking_price_snapshots, bookings, ledger_lines, ledger_entries, agencies, users, hotels,
    transfer_crew, packages, package_modules, agency_module_toggles, audit_logs, email_outbox CASCADE`);
  await pool.query("INSERT INTO department_permissions(role,module) VALUES('master_agency','tour') ON CONFLICT DO NOTHING");
  const id = () => randomUUID();
  w = { dmc: id(), other: id(), noTour: id(), pkg: id(), hotel: id(), guide: id(), tour: id(),
    dep: id(), otherDep: id(), booking: id(), t: {} as World["t"] };
  await pool.query("INSERT INTO packages(id,name) VALUES($1,'Tour package')", [w.pkg]);
  await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'tour',true)", [w.pkg]);
  await pool.query(`INSERT INTO agencies(id,name,type,contract_services,package_id) VALUES
       ($1,'Tour Ops DMC','master','{tour}',$4),($2,'Other Tour DMC','master','{tour}',$4),
       ($3,'No-Tour DMC','master','{hotel}',$4)`, [w.dmc, w.other, w.noTour, w.pkg]);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'Belek Resort','Belek','active')",
    [w.hotel, w.dmc]);
  await pool.query(`INSERT INTO transfer_crew(id,owner_agency_id,role,name,phone) VALUES($1,$2,'greeter','Mehmet Rehber','+90 555 1')`,
    [w.guide, w.dmc]);
  await pool.query(`INSERT INTO tours(id,owner_agency_id,name,region,kind,duration_minutes,start_time,languages,sale_open)
      VALUES($1,$2,'Old Town Walk','Belek','half_day',240,'09:00'::time,'{TR,EN}',true)`, [w.tour, w.dmc]);
  await pool.query("INSERT INTO tour_departures(id,tour_id,depart_date,capacity,sale_open) VALUES($1,$2,'2027-03-10',10,true)",
    [w.dep, w.tour]);
  const otherTour = id();
  await pool.query(`INSERT INTO tours(id,owner_agency_id,name,region,kind,duration_minutes,start_time,languages,sale_open)
      VALUES($1,$2,'Foreign Tour','Belek','half_day',120,'09:00'::time,'{TR}',true)`, [otherTour, w.other]);
  await pool.query("INSERT INTO tour_departures(id,tour_id,depart_date,capacity,sale_open) VALUES($1,$2,'2027-03-10',10,true)",
    [w.otherDep, otherTour]);
  await pool.query(`INSERT INTO bookings(id,booking_no,agency_id,kind,total,currency,status,room_count,
      guest_first_name,guest_last_name,guest_email)
    VALUES($1,'TO2-' || $2,$3,'tour',120.00,'EUR','approved',1,'Ada','Yilmaz','ada@example.com')`,
    [w.booking, w.booking.slice(0, 8), w.dmc]);
  await pool.query(`INSERT INTO tour_bookings(booking_id,tour_id,departure_id,tour_date,pax_adult,pax_child,pax_infant,
      currency,net_minor,pickup_hotel_id,pickup_time)
    VALUES($1,$2,$3,'2027-03-10',2,1,0,'EUR',12000,$4,'08:15')`, [w.booking, w.tour, w.dep, w.hotel]);
  const t = {} as World["t"];
  for (const [key, agency] of [["dmc", w.dmc], ["noTour", w.noTour]] as const) {
    const uid = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'master_agency',$4)",
      [uid, `tour-ops-2-${key}@test.local`, hashPassword(PW), agency]);
    t[key] = issueSession({ sub: uid, role: "master_agency", agencyId: agency, ver: 0 }, process.env.SESSION_SECRET!);
  }
  w.t = t;
});

const ledgerCount = async (bookingId: string) => {
  const r = await pool.query("SELECT count(*)::int AS n FROM ledger_entries WHERE booking_id = $1", [bookingId]);
  return r.rows[0].n as number;
};

test("S1-091a a voucher sold on a departure is recorded, audited and writes no ledger entry", { skip }, async () => {
  const before = await ledgerCount(w.booking);
  const r = await call("POST", `/api/tour-ops/departures/${w.dep}/vouchers`, w.t.dmc,
    { voucherNo: "V-1001", amountMinor: 4500, currency: "EUR", guideId: w.guide, note: "Old town entry" });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.voucher.voucherNo, "V-1001");
  assert.equal(r.body.voucher.amountMinor, "4500");
  const rows = await pool.query("SELECT voucher_no, amount_minor, currency, departure_id FROM tour_guide_vouchers WHERE owner_agency_id = $1", [w.dmc]);
  assert.equal(rows.rowCount, 1);
  assert.equal(rows.rows[0].departure_id, w.dep);
  const audits = await pool.query("SELECT action FROM audit_logs WHERE entity_id = $1", [r.body.voucher.id]);
  assert.deepEqual(audits.rows.map((x: any) => x.action), ["tour.voucher.sold"]);
  assert.equal(await ledgerCount(w.booking), before, "the sale must not post to the ledger");
  const list = await call("GET", `/api/tour-ops/departures/${w.dep}/vouchers`, w.t.dmc);
  assert.equal(list.status, 200);
  assert.equal(list.body.vouchers.length, 1);
});

test("S1-091b a duplicate voucher number is 409 and a foreign departure is 404", { skip }, async () => {
  const first = await call("POST", `/api/tour-ops/departures/${w.dep}/vouchers`, w.t.dmc,
    { voucherNo: "V-2001", amountMinor: 1000, currency: "EUR" });
  assert.equal(first.status, 200, JSON.stringify(first.body));
  const dup = await call("POST", `/api/tour-ops/departures/${w.dep}/vouchers`, w.t.dmc,
    { voucherNo: "V-2001", amountMinor: 2000, currency: "EUR" });
  assert.equal(dup.status, 409, JSON.stringify(dup.body));
  assert.equal(dup.body.error, "VOUCHER_EXISTS");
  const foreign = await call("POST", `/api/tour-ops/departures/${w.otherDep}/vouchers`, w.t.dmc,
    { voucherNo: "V-2002", amountMinor: 1000, currency: "EUR" });
  assert.equal(foreign.status, 404, JSON.stringify(foreign.body));
});

test("S1-091c the Tour module gate still closes the voucher sale", { skip }, async () => {
  const r = await call("POST", `/api/tour-ops/departures/${w.dep}/vouchers`, w.t.noTour,
    { voucherNo: "V-3001", amountMinor: 1000, currency: "EUR" });
  assert.equal(r.status, 403, JSON.stringify(r.body));
  assert.equal(r.body.error, "TOUR_NOT_ENABLED");
});

test("S1-091c-b a role without the tour department permission is refused", { skip }, async () => {
  await pool.query("DELETE FROM department_permissions WHERE role = 'master_agency' AND module = 'tour'");
  try {
    const r = await call("POST", `/api/tour-ops/departures/${w.dep}/vouchers`, w.t.dmc,
      { voucherNo: "V-3002", amountMinor: 1000, currency: "EUR" });
    assert.equal(r.status, 403, JSON.stringify(r.body));
    assert.equal(r.body.error, "TOUR_NOT_ENABLED");
  } finally {
    await pool.query("INSERT INTO department_permissions(role,module) VALUES('master_agency','tour') ON CONFLICT DO NOTHING");
  }
});

test("S1-091d guide cash is collected, handed over and the open balance follows", { skip }, async () => {
  const before = await ledgerCount(w.booking);
  const collect = await call("POST", `/api/tour-ops/departures/${w.dep}/guide-cash`, w.t.dmc,
    { guideId: w.guide, amountMinor: 5000, currency: "EUR" });
  assert.equal(collect.status, 200, JSON.stringify(collect.body));
  const balance = await call("GET", `/api/tour-ops/guides/${w.guide}/cash-balance?currency=EUR`, w.t.dmc);
  assert.equal(balance.status, 200, JSON.stringify(balance.body));
  assert.equal(balance.body.openMinor, "5000");
  const hand = await call("POST", "/api/tour-ops/guide-cash/handovers", w.t.dmc,
    { guideId: w.guide, currency: "EUR", amountMinor: 5000, reference: "OFFICE-1" });
  assert.equal(hand.status, 200, JSON.stringify(hand.body));
  const after = await call("GET", `/api/tour-ops/guides/${w.guide}/cash-balance?currency=EUR`, w.t.dmc);
  assert.equal(after.body.openMinor, "0");
  assert.equal(await ledgerCount(w.booking), before, "guide cash must not post to the ledger");
});

test("S1-091e a hand-over cannot exceed the guide's open cash balance", { skip }, async () => {
  const collect = await call("POST", `/api/tour-ops/departures/${w.dep}/guide-cash`, w.t.dmc,
    { guideId: w.guide, amountMinor: 3000, currency: "EUR" });
  assert.equal(collect.status, 200, JSON.stringify(collect.body));
  const over = await call("POST", "/api/tour-ops/guide-cash/handovers", w.t.dmc,
    { guideId: w.guide, currency: "EUR", amountMinor: 3001, reference: "OVER" });
  assert.equal(over.status, 409, JSON.stringify(over.body));
  assert.equal(over.body.error, "HANDOVER_EXCEEDS_BALANCE");
  const balance = await call("GET", `/api/tour-ops/guides/${w.guide}/cash-balance?currency=EUR`, w.t.dmc);
  assert.equal(balance.status, 200, JSON.stringify(balance.body));
  assert.equal(balance.body.openMinor, "3000", "a refused hand-over must not change the balance");
});

test("S1-091f two concurrent hand-overs cannot spend the same guide cash twice", { skip }, async () => {
  const collect = await call("POST", `/api/tour-ops/departures/${w.dep}/guide-cash`, w.t.dmc,
    { guideId: w.guide, amountMinor: 5000, currency: "EUR" });
  assert.equal(collect.status, 200, JSON.stringify(collect.body));
  const [a, b] = await Promise.all([
    call("POST", "/api/tour-ops/guide-cash/handovers", w.t.dmc,
      { guideId: w.guide, currency: "EUR", amountMinor: 3000, reference: "RACE-A" }),
    call("POST", "/api/tour-ops/guide-cash/handovers", w.t.dmc,
      { guideId: w.guide, currency: "EUR", amountMinor: 3000, reference: "RACE-B" })
  ]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409], JSON.stringify([a.body, b.body]));
  const refused = a.status === 409 ? a : b;
  assert.equal(refused.body.error, "HANDOVER_EXCEEDS_BALANCE");
  const balance = await call("GET", `/api/tour-ops/guides/${w.guide}/cash-balance?currency=EUR`, w.t.dmc);
  assert.equal(balance.body.openMinor, "2000", "only one hand-over may leave the open balance");
  const rows = await pool.query(
    "SELECT count(*)::int AS n FROM tour_guide_cash WHERE guide_id = $1 AND kind = 'handover'", [w.guide]);
  assert.equal(rows.rows[0].n, 1, "the refused hand-over must not leave a receipt row");
});

test("S1-091g minor units above 2^53 stay exact from input to answer to hand-over", { skip }, async () => {
  const big = "9007199254740993"; // 2^53 + 1, not representable as a JS number
  const voucher = await call("POST", `/api/tour-ops/departures/${w.dep}/vouchers`, w.t.dmc,
    { voucherNo: "V-BIG", amountMinor: big, currency: "EUR" });
  assert.equal(voucher.status, 200, JSON.stringify(voucher.body));
  assert.equal(voucher.body.voucher.amountMinor, big);
  const stored = await pool.query(
    "SELECT amount_minor::text AS amount FROM tour_guide_vouchers WHERE voucher_no = 'V-BIG'");
  assert.equal(stored.rows[0].amount, big);
  const collect = await call("POST", `/api/tour-ops/departures/${w.dep}/guide-cash`, w.t.dmc,
    { guideId: w.guide, amountMinor: big, currency: "EUR" });
  assert.equal(collect.status, 200, JSON.stringify(collect.body));
  assert.equal(collect.body.entry.amountMinor, big);
  const balance = await call("GET", `/api/tour-ops/guides/${w.guide}/cash-balance?currency=EUR`, w.t.dmc);
  assert.equal(balance.body.openMinor, big);
  const hand = await call("POST", "/api/tour-ops/guide-cash/handovers", w.t.dmc,
    { guideId: w.guide, currency: "EUR", amountMinor: big, reference: "BIG" });
  assert.equal(hand.status, 200, JSON.stringify(hand.body));
  assert.equal(hand.body.handover.amountMinor, big);
  const after = await call("GET", `/api/tour-ops/guides/${w.guide}/cash-balance?currency=EUR`, w.t.dmc);
  assert.equal(after.body.openMinor, "0");
  // A JSON number above MAX_SAFE_INTEGER cannot be exact, so it is refused instead of rounded.
  const unsafe = await call("POST", "/api/tour-ops/guide-cash/handovers", w.t.dmc,
    { guideId: w.guide, currency: "EUR", amountMinor: 9007199254740992 });
  assert.equal(unsafe.status, 400, JSON.stringify(unsafe.body));
  assert.equal(unsafe.body.error, "INVALID_CASH");
});

test("S1-092a/b the departure sheet is mailed to the supplier, and a missing contact is a 409", { skip }, async () => {
  const none = await call("POST", `/api/tour-ops/departures/${w.dep}/supplier-mail`, w.t.dmc, {});
  assert.equal(none.status, 409, JSON.stringify(none.body));
  assert.equal(none.body.error, "NO_SUPPLIER_CONTACT");
  await pool.query("INSERT INTO tour_supplier_contacts(owner_agency_id,name,email) VALUES($1,'Belek Tours','ops@belektur.example')", [w.dmc]);
  const sent = await call("POST", `/api/tour-ops/departures/${w.dep}/supplier-mail`, w.t.dmc, {});
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  const mail = await pool.query("SELECT kind, to_address FROM email_outbox ORDER BY created_at DESC LIMIT 1");
  assert.equal(mail.rows[0].kind, "tour_supplier_departure");
  assert.equal(mail.rows[0].to_address, "ops@belektur.example");
  const audits = await pool.query("SELECT action FROM audit_logs WHERE entity_id = $1", [w.dep]);
  assert.ok(audits.rows.some((x: any) => x.action === "tour.supplier_mail.sent"), JSON.stringify(audits.rows));
});
