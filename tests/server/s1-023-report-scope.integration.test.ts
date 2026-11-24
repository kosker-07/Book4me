// S1-023: every report, dashboard and finance view answers with its own rows and nothing else.
// Three DMCs: Alpha and Bravo trade with each other's sub-agencies, Delta has no bookings at all.
// Alpha owns "Alpha Hotel", Bravo owns "Bravo Hotel". A booking is in scope for the hotel owner (seller) and for the
// buyer's parent DMC. Writes stay behind the API so the ledger postings are real.
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "s1-023-scope-integration-secret-32-chars";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;
async function request(method: string, p: string, token: string, body?: unknown) {
  const r = await fetch(base + p, { method, headers: { authorization: "Bearer " + token, "content-type": "application/json", "Idempotency-Key": randomUUID() }, body: body === undefined ? undefined : JSON.stringify(body) });
  const type = r.headers.get("content-type") ?? "";
  return { status: r.status, type, body: type.includes("json") ? await r.json() as any : await r.text() as any };
}
before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword, issueSession } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0); base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });
beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings, booking_status_history, supplier_connections,
    booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups, fx_rate_history, proforma_counters, ledger_entries, ledger_lines CASCADE`);
});
const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const checkIn = day(40), mid = day(41), checkOut = day(42);

const STAY = { checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [], roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"] };
const GUEST = { guest: { firstName: "Test", lastName: "Guest", adults: 2, children: 0, childAges: [], email: "g@test.local", phone: "+905551112233", nationality: "TR" },
  otherGuests: [{ firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" }] };

/** Alpha and Bravo each own one hotel; the sub-agencies book both hotels through publications + distribution rules. */
async function world() {
  const id = () => randomUUID();
  const a = id(), b = id(), d = id(), subA = id(), subB = id(), hA = id(), hB = id();
  for (const [agencyId, name, type, parent] of [[a, "Alpha DMC", "master", null], [b, "Bravo DMC", "master", null], [d, "Delta DMC", "master", null],
    [subA, "Alpha Sub", "sub", a], [subB, "Bravo Sub", "sub", b]])
    await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,$2,$3,$4)", [agencyId, name, type, parent]);
  const t: Record<string, string> = {};
  for (const [key, role, agencyId] of [["admin", "system_admin", null], ["masterA", "master_agency", a], ["masterB", "master_agency", b],
    ["masterD", "master_agency", d], ["subA", "sub_agency", subA], ["subB", "sub_agency", subB]] as const) {
    const uid = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [uid, `s1023-${key}@test.local`, hashPassword("integration-password-1"), role, agencyId]);
    t[key] = issueSession({ sub: uid, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  }
  const plan: Record<string, string> = {};
  for (const [hotelId, owner, name, price] of [[hA, a, "Alpha Hotel", 100], [hB, b, "Bravo Hotel", 120]] as const) {
    const room = id(), rp = id();
    await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,$3,'Antalya','active')", [hotelId, owner, name]);
    await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Double')", [room, hotelId]);
    await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
      [rp, room, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
    await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,$3,9),($1,$4,$3,9)", [rp, checkIn, price, mid]);
    plan[hotelId] = rp;
  }
  assert.equal((await request("POST", "/api/admin/publications", t.admin!, { ratePlanId: plan[hA]!, agencyId: subA, markupType: "percent", markupValue: 10 })).status, 201);
  assert.equal((await request("POST", "/api/admin/publications", t.admin!, { ratePlanId: plan[hB]!, agencyId: subB, markupType: "percent", markupValue: 0 })).status, 201);
  assert.equal((await request("POST", "/api/admin/publications", t.admin!, { ratePlanId: plan[hB]!, agencyId: subA, markupType: "percent", markupValue: 5 })).status, 201);
  assert.equal((await request("POST", "/api/admin/distribution-rules", t.admin!, { sellerAgencyId: a, buyerAgencyId: b, effect: "allow", platformMarginPercent: 0 })).status, 201);
  assert.equal((await request("POST", "/api/admin/distribution-rules", t.admin!, { sellerAgencyId: b, buyerAgencyId: a, effect: "allow", platformMarginPercent: 0 })).status, 201);

  const booking: Record<string, string> = {};
  const book = async (key: string, token: string, hotelId: string) => {
    const s = await request("POST", "/api/agency/searches", token, STAY);
    assert.equal(s.status, 200, JSON.stringify(s.body));
    const result = s.body.results.find((r: any) => r.hotel.id === hotelId);
    assert.ok(result, `${key}: the search offers the target hotel`);
    const bk = await request("POST", "/api/agency/bookings", token, { quoteId: result.quoteId, ...GUEST, operationNote: "S1-023" });
    assert.equal(bk.status, 201, JSON.stringify(bk.body));
    booking[key] = bk.body.bookingNo ?? bk.body.booking_no;
    assert.ok(booking[key], `${key}: booking number returned`);
  };
  await book("alphaOnAlpha", t.subA!, hA);
  await book("bravoOnAlpha", t.subB!, hA);
  await book("bravoOnBravo", t.subB!, hB);
  await book("alphaOnBravo", t.subA!, hB);
  return { a, b, d, subA, subB, hA, hB, t, booking };
}

const nos = (body: any) => (body.items as any[]).map(x => x.booking_no);

test("S1-023 sales report and CSV: each DMC sees its own rows, the operator sees all", { skip }, async () => {
  const w = await world();
  const all = [w.booking.alphaOnAlpha, w.booking.bravoOnAlpha, w.booking.bravoOnBravo, w.booking.alphaOnBravo];

  const op = await request("GET", "/api/reports/sales", w.t.admin!);
  assert.equal(op.status, 200);
  assert.deepEqual(nos(op.body).sort(), all.slice().sort(), "operator sees every booking");

  const a = await request("GET", "/api/reports/sales", w.t.masterA!);
  assert.equal(a.status, 200);
  assert.deepEqual(nos(a.body).sort(), [w.booking.alphaOnAlpha, w.booking.bravoOnAlpha, w.booking.alphaOnBravo].sort(),
    "Alpha sees its own hotel's bookings and its sub-agency's bookings");
  assert.ok(!JSON.stringify(a.body).includes(w.booking.bravoOnBravo!), "Bravo-only booking stays out");
  assert.ok(!JSON.stringify(a.body).includes("Bravo Sub"), "the counterpart buyer is shown as Marketplace, not by name");

  const b = await request("GET", "/api/reports/sales", w.t.masterB!);
  assert.deepEqual(nos(b.body).sort(), [w.booking.bravoOnAlpha, w.booking.bravoOnBravo, w.booking.alphaOnBravo].sort());
  assert.ok(!JSON.stringify(b.body).includes(w.booking.alphaOnAlpha!), "Alpha-only booking stays out");

  assert.deepEqual(nos((await request("GET", "/api/reports/sales", w.t.masterD!)).body), [], "a DMC without bookings sees none");

  for (const token of [w.t.subA!, w.t.subB!]) {
    assert.equal((await request("GET", "/api/reports/sales", token)).status, 403, "sub-agency has no report");
    assert.equal((await request("GET", "/api/reports/sales.csv", token)).status, 403, "sub-agency has no CSV export");
  }

  const csvA = await request("GET", "/api/reports/sales.csv", w.t.masterA!);
  assert.equal(csvA.status, 200);
  const linesA = csvA.body.replace(/^﻿/, "").trim().split("\r\n");
  assert.equal(linesA.length, 4, "header + Alpha's three rows");
  assert.ok(!csvA.body.includes(w.booking.bravoOnBravo!), "CSV carries no foreign booking");
  assert.ok(!csvA.body.includes("Bravo Sub"), "CSV carries no foreign buyer name");

  const csvOp = await request("GET", "/api/reports/sales.csv", w.t.admin!);
  assert.equal(csvOp.body.replace(/^﻿/, "").trim().split("\r\n").length, 5, "header + all four rows");
  for (const no of all) assert.ok(csvOp.body.includes(no), `operator CSV carries ${no}`);
});

test("S1-023 hotel filter cannot reach across the scope", { skip }, async () => {
  const w = await world();
  const onAlphaHotel = await request("GET", `/api/reports/sales?hotelId=${w.hA}`, w.t.masterB!);
  assert.equal(onAlphaHotel.status, 200);
  assert.deepEqual(nos(onAlphaHotel.body), [w.booking.bravoOnAlpha], "Bravo reads only the booking its sub-agency made");

  const foreign = await request("GET", `/api/reports/sales?hotelId=${w.hB}`, w.t.masterA!);
  assert.equal(foreign.status, 200, "a foreign hotel id is not an error");
  assert.deepEqual(nos(foreign.body).sort(), [w.booking.alphaOnBravo], "Alpha reads only its own sub-agency's booking");

  const none = await request("GET", `/api/reports/sales?hotelId=${w.hA}`, w.t.masterD!);
  assert.deepEqual([none.status, nos(none.body)], [200, []], "a DMC outside the booking reads nothing");
  assert.equal(none.body.totals.bookings, 0);
});

test("S1-023 finance books stay per DMC and match the operator's read of the same book", { skip }, async () => {
  const w = await world();
  const approve = async (no: string) => {
    const row = (await pool.query("SELECT id FROM bookings WHERE booking_no = $1", [no])).rows[0];
    assert.equal((await request("PATCH", `/api/backoffice/bookings/${row.id}/status`, w.t.admin!, { status: "approved" })).status, 200);
  };
  await approve(w.booking.alphaOnAlpha);
  await approve(w.booking.bravoOnBravo);

  for (const [token, own, other] of [[w.t.masterA!, w.a, w.b], [w.t.masterB!, w.b, w.a]] as const) {
    const ownLedger = await request("GET", "/api/finance/ledger", token);
    assert.equal(ownLedger.status, 200);
    assert.equal(ownLedger.body.book, own);
    const operatorRead = await request("GET", `/api/finance/ledger?book=${own}`, w.t.admin!);
    assert.deepEqual(operatorRead.body, ownLedger.body, "the operator's view of a DMC book equals the DMC's own view");
    const operatorBalances = await request("GET", `/api/finance/balances?book=${own}`, w.t.admin!);
    assert.deepEqual(operatorBalances.body, (await request("GET", "/api/finance/balances", token)).body);

    const ownBook = JSON.stringify(ownLedger.body);
    assert.ok(!ownBook.includes(other), "the other DMC's id never appears in the own book");
    const operatorOpen = await request("GET", "/api/finance/ledger?book=operator", token);
    assert.equal(operatorOpen.status, 200);
    const openJson = JSON.stringify(operatorOpen.body);
    assert.ok(!openJson.includes("revenue") && !openJson.includes(other === w.a ? "Alpha DMC" : "Bravo DMC"), "the DMC's operator view hides the margin and the counterpart");
  }

  const delta = await request("GET", "/api/finance/balances", w.t.masterD!);
  assert.deepEqual([delta.status, delta.body.items], [200, []], "a DMC with no postings has an empty book");
  for (const endpoint of ["ledger", "balances"])
    assert.equal((await request("GET", "/api/finance/" + endpoint, w.t.subB!)).status, 403, `sub-agency has no ${endpoint}`);
});
