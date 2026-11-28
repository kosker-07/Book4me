// S1-070 marketplace privacy and S1-073 regression (docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md S1.8):
// a buyer DMC or sub-agency never learns another DMC's/supplier's identity, net cost, margin or platform fee;
// the supplier shown to the buyer and the proforma seller are BED4BOOK.
import { pdfText } from "../helpers/pdf-text";
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { once } from "node:events";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "marketplace-privacy-integration-secret-32";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;
async function request(method: string, p: string, token: string, body?: unknown, headers: Record<string, string> = {}) {
  const r = await fetch(base + p, { method, headers: { authorization: "Bearer " + token, "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const type = r.headers.get("content-type") ?? "";
  return { status: r.status, type, body: type.includes("json") ? await r.json() as any : await r.text() as any };
}
async function binary(method: string, p: string, token: string) {
  const r = await fetch(base + p, { method, headers: { authorization: "Bearer " + token } });
  return { status: r.status, type: r.headers.get("content-type") ?? "", buffer: Buffer.from(await r.arrayBuffer()) };
}
before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword, issueSession } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  await once(server, "listening");
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });
beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings, booking_status_history, supplier_connections,
    booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups, fx_rate_history, proforma_counters CASCADE`);
  await pool.query("INSERT INTO platform_settings(id,legal_name,address,tax_office,tax_number) VALUES (1,'BED4BOOK Turizm A.Ş.','Antalya, TR','Antalya Kurumlar','1234567890') ON CONFLICT (id) DO UPDATE SET legal_name=EXCLUDED.legal_name,address=EXCLUDED.address,tax_office=EXCLUDED.tax_office,tax_number=EXCLUDED.tax_number");
});
const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const checkIn = day(40), mid = day(41), checkOut = day(42);

/** DMC A owns a hotel (net 100/night). Sub A books it directly (+10%); Sub B (of DMC B) buys it through the marketplace (10% platform margin, 20% buyer markup). */
async function world() {
  const id = () => randomUUID();
  const a = id(), b = id(), subA = id(), subB = id(), h = id(), r = id(), p = id();
  for (const [agencyId, name, type, parent] of [[a, "Alpha DMC", "master", null], [b, "Bravo DMC", "master", null], [subA, "Alpha Sub", "sub", a], [subB, "Bravo Sub", "sub", b]])
    await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,$2,$3,$4)", [agencyId, name, type, parent]);
  await pool.query("UPDATE agencies SET marketplace_markup_percent = 20 WHERE id = $1", [b]);
  const t: Record<string, string> = {};
  for (const [key, role, agencyId] of [["admin", "system_admin", null], ["office", "back_office", null], ["masterA", "master_agency", a], ["masterB", "master_agency", b], ["subA", "sub_agency", subA], ["subB", "sub_agency", subB]] as const) {
    const uid = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [uid, `privacy-${key}-${uid.slice(0, 8)}@test.local`, hashPassword("integration-password-1"), role, agencyId]);
    t[key] = issueSession({ sub: uid, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  }
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Privacy Hotel','Antalya','active')", [h, a]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Double')", [r, h]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
    [p, r, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,9),($1,$3,100,9)", [p, checkIn, mid]);
  assert.equal((await request("POST", "/api/admin/publications", t.admin!, { ratePlanId: p, agencyId: subA, markupType: "percent", markupValue: 10 })).status, 201);
  assert.equal((await request("POST", "/api/admin/distribution-rules", t.admin!, { sellerAgencyId: a, buyerAgencyId: b, effect: "allow", platformMarginPercent: 10 })).status, 201);
  const booking: Record<string, string> = {};
  for (const key of ["subA", "subB"]) {
    const s = await request("POST", "/api/agency/searches", t[key]!, { checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
      roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"] });
    assert.equal(s.status, 200, JSON.stringify(s.body));
    const quote = s.body.results.find((x: any) => x.hotel.id === h);
    assert.ok(quote?.quoteId, key + " is offered the hotel");
    const bk = await request("POST", "/api/agency/bookings", t[key]!, { quoteId: quote.quoteId,
      guest: { firstName: "Test", lastName: "Guest", adults: 2, children: 0, childAges: [], email: "g@test.local", phone: "+905551112233", nationality: "TR" },
      otherGuests: [{ firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" }], operationNote: "Late arrival" }, { "Idempotency-Key": randomUUID() });
    assert.equal(bk.status, 201, key + " " + JSON.stringify(bk.body));
    booking[key] = bk.body.id;
  }
  return { a, b, subA, subB, h, p, t, booking };
}

const COST_KEYS = /^(net|netprice|netcost|netamount|cost|buyer_?cost|margin|marginn?|platform_?margin.*|platform_?fee.*|buyer_?markup.*|markup|purchase_?price|supplier.*)$/i;

/** Every object key in a JSON payload that a buyer must never receive. */
function costKeys(node: any, path = "", hits: string[] = []): string[] {
  if (Array.isArray(node)) { node.forEach((v, i) => costKeys(v, path + "[" + i + "]", hits)); return hits; }
  if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      if (COST_KEYS.test(k)) hits.push(path + "." + k);
      costKeys(v, path + "." + k, hits);
    }
  }
  return hits;
}

// S1-070: net cost, margin and platform fee never reach a buyer, on any field name.
test("P1 S1-070 buyer search and booking payloads carry no net, margin, markup, fee or supplier field", { skip }, async () => {
  const w = await world();
  const s = await request("POST", "/api/agency/searches", w.t.subB!, { checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
    roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"] });
  assert.equal(s.status, 200, JSON.stringify(s.body));
  const quote = s.body.results.find((x: any) => x.hotel.id === w.h);
  assert.ok(quote, "marketplace offer present");
  assert.equal(Number(quote.total), 264, "buyer sees its own sell price: 100 -> 110 -> 132 per night");
  assert.deepEqual(costKeys(s.body), [], "search payload leaks a cost/margin field");
  assert.equal(s.body.results.filter((x: any) => x.source === "supplier").length, 0, "no supplier result for a sub-agency");
  assert.ok(!/supplier|hotelbeds|rateKey|ownerAgency/i.test(JSON.stringify(s.body)), "no supplier trace in the buyer payload");

  const bk = await request("GET", "/api/agency/bookings/" + w.booking.subB, w.t.subB!);
  assert.equal(bk.status, 200, JSON.stringify(bk.body));
  assert.deepEqual(costKeys(bk.body), [], "booking payload leaks a cost/margin field");
  assert.ok(!JSON.stringify(bk.body).includes("Alpha"), "no trace of the seller DMC");
});

// S1-070: another DMC's booking and report rows are unreachable for a buyer DMC.
test("P2 S1-070 a DMC cannot read another DMC's booking, and its report row hides the seller", { skip }, async () => {
  const w = await world();
  // The booking detail route is sub_agency-only, so the leak to test is a sub-agency of another DMC.
  assert.equal((await request("GET", "/api/agency/bookings/" + w.booking.subA, w.t.subB!)).status, 404, "foreign booking hidden from another DMC's sub");
  assert.equal((await request("GET", "/api/agency/bookings/" + w.booking.subA, w.t.subA!)).status, 200, "own booking readable");
  const buyer = (await request("GET", "/api/reports/sales", w.t.masterB!)).body.items;
  assert.equal(buyer.length, 1);
  assert.deepEqual([buyer[0].buyer, buyer[0].seller], ["Bravo Sub", "Marketplace"]);
  assert.ok(!JSON.stringify(buyer).includes("Alpha"), "no trace of the seller DMC");
  assert.equal((await request("GET", "/api/reports/sales", w.t.subA!)).status, 403, "a sub-agency has no report access");
});

// S1-073 regression: the CSV export applies exactly the same masking as the JSON report.
test("P3 S1-073 CSV export masks foreign buyer and seller like the JSON report", { skip }, async () => {
  const w = await world();
  const csv = (await request("GET", "/api/reports/sales.csv", w.t.masterA!)) as any;
  assert.equal(csv.status, 200);
  const lines = String(csv.body).replace(/^﻿/, "").trim().split("\r\n");
  const head = lines[0].split(",");
  const buyerCol = head.indexOf("buyer"), sellerCol = head.indexOf("seller");
  const rows = lines.slice(1).map((l: string) => l.split(","));
  const buyers = rows.map(r => r[buyerCol]).sort();
  assert.deepEqual(buyers, ["Alpha Sub", "Marketplace"], "foreign buyer masked in CSV");
  assert.ok(rows.every(r => r[sellerCol] === "Own hotel"), "own hotel named in CSV");
  assert.ok(!String(csv.body).includes("Bravo"), "no trace of the buyer DMC in the seller's CSV");

  const buying = String((await request("GET", "/api/reports/sales.csv", w.t.masterB!)).body).replace(/^﻿/, "").trim().split("\r\n").slice(1);
  assert.equal(buying.length, 1);
  const b2 = buying[0].split(",");
  assert.deepEqual([b2[buyerCol], b2[sellerCol]], ["Bravo Sub", "Marketplace"]);
  assert.ok(!buying[0].includes("Alpha"), "no trace of the seller DMC in the buyer's CSV");
});

// S1-070: the proforma names BED4BOOK as the seller on both sale channels.
test("P4 S1-070 proforma seller is BED4BOOK, never the DMC behind the sale", { skip }, async () => {
  const w = await world();
  for (const key of ["subB", "subA"] as const) {
    const total = Number((await pool.query("SELECT total::text AS t FROM bookings WHERE id=$1", [w.booking[key]])).rows[0].t).toFixed(2);
    const r = await binary("GET", `/api/agency/bookings/${w.booking[key]}/proforma`, w.t[key]!);
    assert.ok(r.status === 200 || r.status === 201, key + " proforma status " + r.status);
    const text = await pdfText(r.buffer);
    assert.ok(text.includes(total), key + " proforma shows the total " + total);
    assert.ok(text.includes("BED4BOOK"), key + " proforma names BED4BOOK as the seller");
    // The buyer agency is the counterparty and may be named; the DMC behind the sale may not.
    for (const name of ["Alpha DMC", "Bravo DMC"]) assert.ok(!text.includes(name), key + " proforma leaks " + name);
    assert.ok(!/net price|net cost|margin|marj|markup|platform fee/i.test(text), key + " proforma has a cost line");
  }
});
