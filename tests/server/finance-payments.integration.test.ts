import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "finance-payments-integration-secret-at-least-32";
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
  await pool.query(`TRUNCATE payments, ledger_lines, ledger_entries, approval_queue, approval_votes, ai_runs, agencies, users, hotels, rooms, rate_plans, inventory_daily,
    agency_hotel_sales, bookings, booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups, fx_rate_history, proforma_counters CASCADE`);
});
const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const checkIn = day(40), mid = day(41), checkOut = day(42);

/** Same world as the ledger suite: DMC A owns the hotel, sub A buys direct, sub B buys through the marketplace. */
async function world() {
  const id = () => randomUUID();
  const a = id(), b = id(), c = id(), subA = id(), subB = id(), h = id(), r = id(), p = id();
  for (const [agencyId, name, type, parent] of [[a, "Alpha DMC", "master", null], [b, "Bravo DMC", "master", null], [c, "Charlie DMC", "master", null],
    [subA, "Alpha Sub", "sub", a], [subB, "Bravo Sub", "sub", b]])
    await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,$2,$3,$4)", [agencyId, name, type, parent]);
  await pool.query("UPDATE agencies SET marketplace_markup_percent = 20 WHERE id = $1", [b]);
  await pool.query("UPDATE agencies SET platform_fee_percent = 5 WHERE id = $1", [a]);
  await pool.query("INSERT INTO fx_rates(currency, eur_per_unit, source) VALUES ('EUR', 1, 'test')");
  const t: Record<string, string> = {};
  for (const [key, role, agencyId] of [["admin", "system_admin", null], ["masterA", "master_agency", a], ["masterB", "master_agency", b], ["masterC", "master_agency", c],
    ["subA", "sub_agency", subA], ["subB", "sub_agency", subB]] as const) {
    const uid = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [uid, `pay-${key}@test.local`, hashPassword("integration-password-1"), role, agencyId]);
    t[key] = issueSession({ sub: uid, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  }
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Ledger Hotel','Antalya','active')", [h, a]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Double')", [r, h]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
    [p, r, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,9),($1,$3,100,9)", [p, checkIn, mid]);
  assert.equal((await request("POST", "/api/admin/publications", t.admin!, { ratePlanId: p, agencyId: subA, markupType: "percent", markupValue: 10 })).status, 201);
  assert.equal((await request("POST", "/api/admin/distribution-rules", t.admin!, { sellerAgencyId: a, buyerAgencyId: b, effect: "allow", platformMarginPercent: 10 })).status, 201);
  return { a, b, c, subA, subB, h, t };
}
async function book(token: string) {
  const s = await request("POST", "/api/agency/searches", token, { checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
    roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"] });
  const bk = await request("POST", "/api/agency/bookings", token, { quoteId: s.body.results[0].quoteId,
    guest: { firstName: "Test", lastName: "Guest", adults: 2, children: 0, childAges: [], email: "g@test.local", phone: "+905551112233", nationality: "TR" },
    otherGuests: [{ firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" }], operationNote: "Late arrival" });
  assert.equal(bk.status, 201, JSON.stringify(bk.body));
  return bk.body as { id: string; total: string; status: string };
}
const approveBooking = (w: any, id: string, status = "approved") => request("PATCH", `/api/backoffice/bookings/${id}/status`, w.t.admin, { status });
/** An approved marketplace sale: operator book B 220 / A 200 / margin 20; B's own book sub 264 / B 264. */
async function soldWorld() {
  const w = await world();
  const bk = await book(w.t.subB!);
  assert.equal((await approveBooking(w, bk.id)).status, 200);
  return { ...w, bk };
}
const pay = (token: string, body: unknown) => request("POST", "/api/finance/payments", token, body);
const balance = async (book: string | null, party: string) => Number((await pool.query(
  `SELECT coalesce(sum(l.debit - l.credit), 0)::text AS b FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id
    WHERE e.book_owner_id IS NOT DISTINCT FROM $1 AND l.party_agency_id = $2`, [book, party])).rows[0].b);
const paymentLines = async (paymentId: string) => (await pool.query(
  `SELECT e.kind, l.party_kind, l.party_agency_id, l.debit::text AS debit, l.credit::text AS credit
     FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id
    WHERE e.payment_id = $1 ORDER BY e.id, l.id`, [paymentId])).rows;

test("S1-104a: a DMC collects from its own sub-agency; the entry is a payment and the receivable closes", { skip }, async () => {
  const w = await soldWorld();
  assert.equal(await balance(w.b, w.subB), 264);
  const r = await pay(w.t.masterB!, { partyId: w.subB, direction: "in", amount: "264.00", currency: "EUR", method: "transfer", reference: "INV-77" });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.state, "posted");
  assert.equal(r.body.book, w.b);
  assert.equal(await balance(w.b, w.subB), 0);
  assert.deepEqual((await paymentLines(r.body.id)).map((l: any) => [l.party_kind, l.debit, l.credit]),
    [["cash", "264.00", "0"], ["sub", "0", "264.00"]]);
  const list = await request("GET", "/api/finance/payments", w.t.masterB!);
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.items.map((x: any) => [x.id, x.direction, x.state, x.party]), [[r.body.id, "in", "posted", "Bravo Sub"]]);
  const audit = (await pool.query("SELECT action FROM audit_logs WHERE entity_id = $1", [r.body.id])).rows.map((x: any) => x.action);
  assert.deepEqual(audit, ["finance.payment.created"]);
});

test("S1-104b: the operator collects from a buyer DMC and pays the seller DMC; the chain closes and the margin stays", { skip }, async () => {
  const w = await soldWorld();
  const inb = await pay(w.t.admin!, { partyId: w.b, direction: "in", amount: "220.00", currency: "EUR" });
  assert.equal(inb.status, 201, JSON.stringify(inb.body));
  assert.equal(await balance(null, w.b), 0);
  const out = await pay(w.t.admin!, { partyId: w.a, direction: "out", amount: "200.00", currency: "EUR", method: "transfer" });
  assert.equal(out.status, 201, JSON.stringify(out.body));
  assert.equal(await balance(null, w.a), 0);
  assert.deepEqual((await paymentLines(out.body.id)).map((l: any) => [l.party_kind, l.debit, l.credit]),
    [["dmc", "200.00", "0"], ["cash", "0", "200.00"]]);
  assert.equal(await balance(null, w.a) + await balance(null, w.b), 0);
  const cash = Number((await pool.query(`SELECT sum(l.debit - l.credit)::text AS b FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id
    WHERE e.book_owner_id IS NULL AND l.party_kind = 'cash'`)).rows[0].b);
  assert.equal(cash, 20, "the platform margin is the only cash left");
});

test("S1-105a: a payment above the open balance is refused; a marked prepayment is accepted as credit on account", { skip }, async () => {
  const w = await soldWorld();
  const over = await pay(w.t.admin!, { partyId: w.b, direction: "in", amount: "300.00", currency: "EUR" });
  assert.equal(over.status, 409);
  assert.equal(over.body.error, "PAYMENT_EXCEEDS_BALANCE");
  assert.equal(await balance(null, w.b), 220);
  const prepay = await pay(w.t.admin!, { partyId: w.b, direction: "in", amount: "300.00", currency: "EUR", prepayment: true });
  assert.equal(prepay.status, 201, JSON.stringify(prepay.body));
  assert.equal(await balance(null, w.b), -80, "the excess becomes a credit on account");
  const outOver = await pay(w.t.admin!, { partyId: w.a, direction: "out", amount: "1500.00", currency: "EUR", prepayment: true });
  assert.equal(outOver.status, 202, JSON.stringify(outOver.body));
});

test("S1-105b: a wrong payment is reversed by a mirror entry and cannot be edited or reversed twice", { skip }, async () => {
  const w = await soldWorld();
  const r = await pay(w.t.admin!, { partyId: w.b, direction: "in", amount: "220.00", currency: "EUR" });
  assert.equal(await balance(null, w.b), 0);
  const rev = await request("POST", `/api/finance/payments/${r.body.id}/reverse`, w.t.admin!, { reason: "wrong payer" });
  assert.equal(rev.status, 200, JSON.stringify(rev.body));
  assert.equal(rev.body.state, "reversed");
  assert.equal(await balance(null, w.b), 220, "the receivable comes back");
  assert.equal((await request("POST", `/api/finance/payments/${r.body.id}/reverse`, w.t.admin!, {})).status, 409);
  assert.equal((await paymentLines(r.body.id)).length, 4);
  await assert.rejects(pool.query("UPDATE payments SET amount = 1 WHERE id = $1", [r.body.id]), /append-only/);
  await assert.rejects(pool.query("DELETE FROM payments WHERE id = $1", [r.body.id]), /append-only/);
  assert.equal(await balance(null, w.b), 220);
});

test("S1-106: foreign books and foreign parties answer 404 identically; a sub-agency has no access", { skip }, async () => {
  const w = await soldWorld();
  const foreignBook = await pay(w.t.masterA!, { book: w.b, partyId: w.subB, direction: "in", amount: "10.00", currency: "EUR" });
  const missingBook = await pay(w.t.masterA!, { book: randomUUID(), partyId: w.subB, direction: "in", amount: "10.00", currency: "EUR" });
  assert.deepEqual([foreignBook.status, foreignBook.body], [missingBook.status, missingBook.body]);
  assert.equal(foreignBook.status, 404);
  const foreignParty = await pay(w.t.masterA!, { partyId: w.subB, direction: "in", amount: "10.00", currency: "EUR" });
  const missingParty = await pay(w.t.masterA!, { partyId: randomUUID(), direction: "in", amount: "10.00", currency: "EUR" });
  assert.deepEqual([foreignParty.status, foreignParty.body], [missingParty.status, missingParty.body]);
  assert.equal(foreignParty.status, 404);
  assert.equal((await pay(w.t.masterA!, { book: "operator", partyId: w.b, direction: "in", amount: "10.00", currency: "EUR" })).status, 404);
  assert.equal((await pay(w.t.subB!, { partyId: w.subB, direction: "in", amount: "10.00", currency: "EUR" })).status, 403);
  assert.equal((await request("GET", `/api/finance/payments?book=${w.b}`, w.t.masterA!)).status, 404);
  assert.equal((await request("GET", "/api/finance/payments", w.t.subB!)).status, 403);
  assert.equal((await request("GET", "/api/finance/payments", w.t.masterA!)).body.items.length, 0, "nothing of B leaks into A");
});

test("S1-107: an operator pay-out over the threshold waits for the owner; no money moves before the approval", { skip }, async () => {
  const w = await soldWorld();
  const pending = await pay(w.t.admin!, { partyId: w.a, direction: "out", amount: "1500.00", currency: "EUR", prepayment: true, reference: "DEPOSIT" });
  assert.equal(pending.status, 202, JSON.stringify(pending.body));
  assert.equal(pending.body.state, "pending_approval");
  assert.equal(await balance(null, w.a), -200, "nothing is posted yet");
  assert.equal((await request("GET", "/api/finance/payments", w.t.admin!)).body.items[0].state, "pending_approval");
  assert.equal((await request("POST", `/api/finance/payments/${pending.body.id}/reverse`, w.t.admin!, {})).status, 409);
  assert.equal((await request("POST", `/api/finance/payments/${pending.body.id}/approve`, w.t.masterA!)).status, 403);
  const ok = await request("POST", `/api/finance/payments/${pending.body.id}/approve`, w.t.admin!);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.state, "posted");
  assert.equal(await balance(null, w.a), 1300, "the paid-out deposit leaves the seller holding our money");
  assert.equal((await pool.query("SELECT state FROM approval_queue WHERE id = $1", [pending.body.approvalId])).rows[0].state, "approved");
  assert.equal((await request("POST", `/api/finance/payments/${pending.body.id}/approve`, w.t.admin!)).status, 409, "no double post");
  assert.equal((await paymentLines(pending.body.id)).length, 2);
});
