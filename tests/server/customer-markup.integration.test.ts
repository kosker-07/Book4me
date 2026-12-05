import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

// S1.24b: the agency's own customer markup (owner decision, 26 Nov 2026).
// Server-side only: the agency types a percentage, the server prices the guest and keeps the money chain at net.
const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "markup-customer-integration-secret-at-least-32";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;
async function request(method: string, p: string, token: string, body?: unknown) {
  const r = await fetch(base + p, { method, headers: { authorization: "Bearer " + token, "content-type": "application/json", "Idempotency-Key": randomUUID() }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: (r.headers.get("content-type") ?? "").includes("json") ? await r.json() as any : null };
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
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings, booking_status_history,
    booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups, fx_rate_history, proforma_counters,
    email_outbox, user_customer_markup CASCADE`);
});
const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const checkIn = day(40), mid = day(41), checkOut = day(42);

async function world(opts: { markupPercent?: number; prices?: number[] } = {}) {
  const markupPercent = opts.markupPercent ?? 10;
  const prices = opts.prices ?? [100, 100];
  const id = () => randomUUID();
  const a = id(), subA = id(), other = id();
  for (const [agencyId, name, type, parent] of [[a, "DMC A", "master", null], [subA, "Sub A", "sub", a], [other, "Sub Other", "sub", a]])
    await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,$2,$3,$4)", [agencyId, name, type, parent]);
  const t: Record<string, string> = {};
  for (const [key, role, agencyId] of [["masterA", "master_agency", a], ["subA", "sub_agency", subA], ["subOther", "sub_agency", other],
    ["backoffice", "back_office", null], ["operator", "system_admin", null]] as const) {
    const uid = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [uid, `cm-${key}@test.local`, hashPassword("integration-password-1"), role, agencyId]);
    t[key] = issueSession({ sub: uid, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  }
  const h = id(), r = id(), plan = id();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Hotel One','Antalya','active')", [h, a]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Double')", [r, h]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
    [plan, r, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,$3,9),($1,$4,$5,9)",
    [plan, checkIn, prices[0], mid, prices[1]]);
  await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES ($1,$2,$3,'percent',$4)", [subA, h, plan, markupPercent]);
  return { a, subA, other, t, hotel: h, plan };
}

const searchBody = (extra: Record<string, unknown> = {}) => ({ checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
  roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"], ...extra });
async function search(token: string, extra: Record<string, unknown> = {}) {
  const r = await request("POST", "/api/agency/searches", token, searchBody(extra));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.results as any[];
}
const guest = (email = "guest@test.local") => ({ firstName: "Test", lastName: "Guest", adults: 2, children: 0, childAges: [], email, phone: "+905551112233", nationality: "TR" });
const otherGuests = [{ firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" }];
async function book(token: string, body: Record<string, unknown>) {
  return request("POST", "/api/agency/bookings", token, { guest: guest(), otherGuests, operationNote: "Arrival after 18:00", ...body });
}

test("S1-270 customer markup is 0-100 with at most two decimals; only the agency's own users may set it", { skip }, async () => {
  const w = await world();
  for (const customerMarkupPct of [100.01, -0.01, 101, 15.555, "15", null]) {
    const r = await request("POST", "/api/agency/searches", w.t.subA, searchBody({ customerMarkupPct }));
    assert.equal(r.status, 400, JSON.stringify(customerMarkupPct));
    assert.equal(r.body.fields?.customerMarkupPct !== undefined || r.body.error === "VALIDATION_FAILED", true, JSON.stringify(r.body));
  }
  for (const customerMarkupPct of [0, 100, 12.34]) {
    const offers = await search(w.t.subA, { customerMarkupPct });
    assert.ok(offers.length >= 1);
    assert.equal(offers[0].customerMarkupPct, customerMarkupPct);
  }
  // The operator is the parent level: it cannot buy at somebody else's customer price.
  const op = await request("POST", "/api/agency/searches", w.t.operator, searchBody({ agencyId: w.subA, customerMarkupPct: 15 }));
  assert.equal(op.status, 403, JSON.stringify(op.body));
  assert.deepEqual(await request("POST", "/api/agency/searches", w.t.operator, searchBody({ agencyId: w.subA })).then(r => r.status), 200);
});

test("S1-271 customer price = net x (1 + pct), rounded half-up on the minor unit", { skip }, async () => {
  const w = await world({ markupPercent: 0, prices: [50, 50.01] });   // net total 100.01
  let offers = await search(w.t.subA);
  assert.equal(offers[0].total, "100.01");
  const priced = await search(w.t.subA, { customerMarkupPct: 50 });   // 150.015 -> 150.02
  assert.equal(priced[0].total, "100.01", "net price unchanged");
  assert.equal(priced[0].customerPrice, "150.02", JSON.stringify(priced[0]));
  offers = await search(w.t.subA, { customerMarkupPct: 15 });          // 115.0115 -> 115.01
  assert.equal(offers[0].customerPrice, "115.01");
  offers = await search(w.t.subA, { customerMarkupPct: 0 });
  assert.equal(offers[0].customerPrice, "100.01");
  assert.equal((await search(w.t.subA))[0].customerPrice, undefined, "no field filled: no customer price");
});

test("S1-273 credit, ledger and booking total stay at the net price; the booking stores pct and customer price", { skip }, async () => {
  const w = await world();                                             // net 220.00, sale markup 10 %
  const [offer] = await search(w.t.subA, { customerMarkupPct: 15 });
  assert.equal(offer.total, "220.00");
  assert.equal(offer.customerPrice, "253.00");
  const booked = await book(w.t.subA, { quoteId: offer.quoteId });
  assert.equal(booked.status, 201, JSON.stringify(booked.body));
  assert.equal(booked.body.total, "220.00", "the agency pays the net price");
  assert.equal(booked.body.customerPrice, "253.00");
  assert.equal(booked.body.customerMarkupPct, 15);
  const row = (await pool.query("SELECT total::text AS total, customer_markup_pct::text AS pct, customer_price::text AS price FROM bookings WHERE id=$1", [booked.body.id])).rows[0];
  assert.deepEqual(row, { total: "220.00", pct: "15.00", price: "253.00" });
  // Approving the booking posts the money chain; it must use the net price, never the customer price.
  const approved = await request("PATCH", `/api/backoffice/bookings/${booked.body.id}/status`, w.t.backoffice, { status: "approved" });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  const ledger = (await pool.query(
    `SELECT coalesce(sum(l.debit),0)::text AS debit FROM ledger_entries e JOIN ledger_lines l ON l.entry_id=e.id
      WHERE e.booking_id=$1 AND l.party_kind='sub'`, [booked.body.id])).rows[0];
  assert.equal(ledger.debit, "220.00", "the money chain never sees the agency profit");
  const detail = await request("GET", `/api/agency/bookings/${booked.body.id}`, w.t.subA);
  assert.equal(detail.status, 200);
  assert.equal(detail.body.customerPrice, "253.00");
  assert.equal(detail.body.customerMarkupPct, 15);
  const list = await request("GET", "/api/agency/bookings", w.t.subA);
  const item = list.body.items.find((i: any) => i.id === booked.body.id);
  assert.deepEqual([item.customerPrice, item.customerMarkupPct], ["253.00", 15]);
});

test("S1-273b a booking cannot change the percentage signed in the quote", { skip }, async () => {
  const w = await world();
  const [offer] = await search(w.t.subA, { customerMarkupPct: 15 });
  const conflict = await book(w.t.subA, { quoteId: offer.quoteId, customerMarkupPct: 5 });
  assert.equal(conflict.status, 409, JSON.stringify(conflict.body));
  assert.equal(conflict.body.error, "CUSTOMER_MARKUP_MISMATCH");
  assert.equal(Number((await pool.query("SELECT count(*) AS n FROM bookings")).rows[0].n), 0);
  assert.equal((await book(w.t.subA, { quoteId: offer.quoteId, customerMarkupPct: 15 })).status, 201);
});

test("S1-274 parent levels (back office, DMC, operator) never receive the agency customer markup", { skip }, async () => {
  const w = await world();
  const [offer] = await search(w.t.subA, { customerMarkupPct: 15 });
  const booked = await book(w.t.subA, { quoteId: offer.quoteId });
  assert.equal(booked.status, 201, JSON.stringify(booked.body));
  const leaky = (json: unknown) => /customerPrice|customerMarkupPct|customer_price|customer_markup/.test(JSON.stringify(json));
  for (const token of [w.t.backoffice, w.t.masterA]) {
    const list = await request("GET", "/api/backoffice/bookings", token);
    assert.equal(list.status, 200, JSON.stringify(list.body));
    assert.equal(leaky(list.body), false, "list leaks the customer markup");
    const detail = await request("GET", `/api/backoffice/bookings/${booked.body.id}`, token);
    assert.equal(detail.status, 200, JSON.stringify(detail.body));
    assert.equal(leaky(detail.body), false, "detail leaks the customer markup");
  }
  const audit = await pool.query("SELECT after FROM audit_logs WHERE entity_id=$1", [booked.body.id]);
  assert.equal(leaky(audit.rows), false, "audit rows leak the customer markup");
});

test("S1-275 user last value and the agency default are remembered", { skip }, async () => {
  const w = await world();
  assert.deepEqual((await request("GET", "/api/agency/markup-settings", w.t.subA)).body, { userPct: null, defaultPct: null });
  await search(w.t.subA, { customerMarkupPct: 18 });
  assert.equal((await request("GET", "/api/agency/markup-settings", w.t.subA)).body.userPct, 18, "the search remembers the user's value");
  assert.equal((await request("PUT", "/api/agency/markup-settings", w.t.subA, { userPct: 7 })).status, 200);
  assert.deepEqual((await request("GET", "/api/agency/markup-settings", w.t.subA)).body, { userPct: 7, defaultPct: null });
  assert.equal((await request("PUT", "/api/agency/markup-settings", w.t.subA, { defaultPct: 12 })).status, 200);
  assert.deepEqual((await request("GET", "/api/agency/markup-settings", w.t.subA)).body, { userPct: 7, defaultPct: 12 });
  assert.deepEqual((await request("GET", "/api/agency/markup-settings", w.t.subOther)).body, { userPct: null, defaultPct: null },
    "S1-274b: a sibling sub-agency never inherits another sub-agency's default");
  assert.deepEqual((await request("GET", "/api/agency/markup-settings", w.t.masterA)).body, { userPct: null, defaultPct: null },
    "S1-274b: the parent DMC default stays unchanged");
  assert.equal(Number((await pool.query("SELECT customer_markup_default_pct FROM agencies WHERE id=$1", [w.a])).rows[0].customer_markup_default_pct ?? 0), 0,
    "S1-274b: the sub-agency default is stored on its own row, never the parent");
  for (const body of [{ defaultPct: 100.01 }, { userPct: 1.234 }, { userPct: -1 }, {}, { pct: 5 }]) {
    assert.equal((await request("PUT", "/api/agency/markup-settings", w.t.subA, body)).status, 400, JSON.stringify(body));
  }
});

test("S1-276b a credit-approval booking mails the guest only after approval, once", { skip }, async () => {
  const w = await world();
  await pool.query("UPDATE agencies SET credit_limit_eur = 100 WHERE id = $1", [w.subA]);
  const [offer] = await search(w.t.subA, { customerMarkupPct: 15 });
  const waiting = await book(w.t.subA, { quoteId: offer.quoteId });
  assert.equal(waiting.status, 201, JSON.stringify(waiting.body));
  assert.equal(waiting.body.status, "awaiting_credit_approval");
  assert.equal(Number((await pool.query("SELECT count(*) AS n FROM email_outbox")).rows[0].n), 0, "no guest mail before approval");
  const approved = await request("POST", `/api/dmc/credit-approvals/${waiting.body.id}/approve`, w.t.masterA);
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  const mails = (await pool.query("SELECT tenant_id, to_address, subject, html, text_body FROM email_outbox")).rows;
  assert.equal(mails.length, 1, JSON.stringify(mails));
  assert.equal(mails[0].to_address, "guest@test.local");
  assert.equal(mails[0].tenant_id, w.a);
  assert.match(mails[0].text_body, /253\.00 EUR/);
  assert.doesNotMatch(mails[0].text_body, /220\.00/);
  assert.equal((await request("POST", `/api/dmc/credit-approvals/${waiting.body.id}/approve`, w.t.masterA)).status, 404);
  assert.equal(Number((await pool.query("SELECT count(*) AS n FROM email_outbox")).rows[0].n), 1, "the same idempotency key: still one mail");
  const [second] = await search(w.t.subA, { customerMarkupPct: 15 });
  const rejected = await book(w.t.subA, { quoteId: second.quoteId });
  assert.equal(rejected.body.status, "awaiting_credit_approval");
  assert.equal((await request("POST", `/api/dmc/credit-approvals/${rejected.body.id}/reject`, w.t.masterA)).status, 200);
  assert.equal(Number((await pool.query("SELECT count(*) AS n FROM email_outbox")).rows[0].n), 1, "a rejected booking never mails the guest");
});

test("S1-276 the guest confirmation e-mail carries the customer price only", { skip }, async () => {
  const w = await world();
  const [offer] = await search(w.t.subA, { customerMarkupPct: 15 });
  const booked = await book(w.t.subA, { quoteId: offer.quoteId });
  assert.equal(booked.status, 201, JSON.stringify(booked.body));
  const mails = (await pool.query("SELECT tenant_id, to_address, kind, subject, html, text_body FROM email_outbox")).rows;
  assert.equal(mails.length, 1, JSON.stringify(mails));
  assert.equal(mails[0].to_address, "guest@test.local");
  assert.equal(mails[0].tenant_id, w.a, "sent with the agency tenant's own mail settings");
  assert.match(mails[0].text_body, /253\.00 EUR/);
  assert.doesNotMatch(mails[0].text_body, /220\.00/, "the net price never reaches the guest");
  assert.doesNotMatch(mails[0].text_body + mails[0].html, /33\.00|markup|profit/i);
  assert.equal(mails[0].kind, "booking_received", "pending booking sends booking_received not booking_confirmation");
  // A booking sold at the plain net price sends no customer-price document.
  const [plain] = await search(w.t.subA);
  assert.equal((await book(w.t.subA, { quoteId: plain.quoteId })).status, 201);
  assert.equal(Number((await pool.query("SELECT count(*) AS n FROM email_outbox")).rows[0].n), 1);
});

test("S1-273c a pending booking at the plain net price sends no guest mail", { skip }, async () => {
  const w = await world();
  const [offer] = await search(w.t.subA);  // plain net price, no customerMarkupPct
  const booked = await book(w.t.subA, { quoteId: offer.quoteId });
  assert.equal(booked.status, 201, JSON.stringify(booked.body));
  assert.equal(booked.body.status, "pending", "no credit limit: booking goes straight to pending");
  assert.equal(Number((await pool.query("SELECT count(*) AS n FROM email_outbox")).rows[0].n), 0, "plain net pending booking sends no mail");
});
