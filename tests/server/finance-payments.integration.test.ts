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

test("S1-105c: two concurrent collections cannot overdraw one open balance", { skip }, async () => {
  const w = await soldWorld();
  assert.equal(await balance(null, w.b), 220);
  const body = { partyId: w.b, direction: "in", amount: "220.00", currency: "EUR" };
  const [x, y] = await Promise.all([pay(w.t.admin!, body), pay(w.t.admin!, body)]);
  assert.deepEqual([x.status, y.status].sort(), [201, 409], `exactly one collection: ${JSON.stringify([x.body, y.body])}`);
  assert.equal(await balance(null, w.b), 0, "the receivable is collected once, not twice");
  const winner = x.status === 201 ? x : y;
  assert.equal((await paymentLines(winner.body.id)).length, 2, "one balanced entry only");
});

test("S1-105d: two concurrent reversals reverse the payment once", { skip }, async () => {
  const w = await soldWorld();
  const r = await pay(w.t.admin!, { partyId: w.b, direction: "in", amount: "220.00", currency: "EUR" });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const [x, y] = await Promise.all([
    request("POST", `/api/finance/payments/${r.body.id}/reverse`, w.t.admin!, { reason: "a" }),
    request("POST", `/api/finance/payments/${r.body.id}/reverse`, w.t.admin!, { reason: "b" })
  ]);
  assert.deepEqual([x.status, y.status].sort(), [200, 409], `exactly one reversal: ${JSON.stringify([x.body, y.body])}`);
  assert.equal((await paymentLines(r.body.id)).length, 4, "original entry plus one mirror entry");
  assert.equal(await balance(null, w.b), 220, "the receivable comes back once");
});

test("S1-105e: amount precision follows the currency's minor units (JPY 0, EUR 2)", { skip }, async () => {
  const w = await soldWorld();
  const eurOver = await pay(w.t.admin!, { partyId: w.b, direction: "in", amount: "10.999", currency: "EUR" });
  assert.equal(eurOver.status, 400, JSON.stringify(eurOver.body));
  assert.equal(eurOver.body.error, "INVALID_AMOUNT");
  const eurOk = await pay(w.t.admin!, { partyId: w.b, direction: "in", amount: "10.99", currency: "EUR" });
  assert.notEqual(eurOk.body?.error, "INVALID_AMOUNT", "two decimals are valid for EUR");
  const jpyOver = await pay(w.t.admin!, { partyId: w.b, direction: "in", amount: "100.5", currency: "JPY" });
  assert.equal(jpyOver.status, 400, JSON.stringify(jpyOver.body));
  assert.equal(jpyOver.body.error, "INVALID_AMOUNT");
  const jpyOk = await pay(w.t.admin!, { partyId: w.b, direction: "in", amount: "100", currency: "JPY" });
  assert.notEqual(jpyOk.body?.error, "INVALID_AMOUNT", "JPY has no decimals");
});

test("S1-106b: a DMC cannot reverse an operator-book payment", { skip }, async () => {
  const w = await soldWorld();
  const out = await pay(w.t.admin!, { partyId: w.a, direction: "out", amount: "200.00", currency: "EUR", method: "transfer" });
  assert.equal(out.status, 201, JSON.stringify(out.body));
  // masterA is the seller party on the operator book; its operator-book read scope must not allow a write.
  assert.equal((await request("POST", `/api/finance/payments/${out.body.id}/reverse?book=operator`, w.t.masterA!, {})).status, 404);
  assert.equal((await request("POST", `/api/finance/payments/${out.body.id}/reverse`, w.t.masterA!, {})).status, 404);
  assert.equal((await pool.query("SELECT state FROM payments WHERE id = $1", [out.body.id])).rows[0].state, "posted");
});

test("S1-107b: two concurrent approvals post exactly one entry", { skip }, async () => {
  const w = await soldWorld();
  const pending = await pay(w.t.admin!, { partyId: w.a, direction: "out", amount: "1500.00", currency: "EUR", prepayment: true });
  assert.equal(pending.status, 202, JSON.stringify(pending.body));
  const [x, y] = await Promise.all([
    request("POST", `/api/finance/payments/${pending.body.id}/approve`, w.t.admin!),
    request("POST", `/api/finance/payments/${pending.body.id}/approve`, w.t.admin!)
  ]);
  assert.deepEqual([x.status, y.status].sort(), [200, 409], `exactly one approval: ${JSON.stringify([x.body, y.body])}`);
  assert.equal((await paymentLines(pending.body.id)).length, 2, "one balanced entry, not two");
  assert.equal((await pool.query("SELECT state FROM payments WHERE id = $1", [pending.body.id])).rows[0].state, "posted");
});

test("S1-107d: two different pending pay-outs approved concurrently cannot overpay", { skip }, async () => {
  const w = await soldWorld();
  const original = (await pool.query("SELECT payout_approval_threshold_eur FROM platform_settings WHERE id = 1")).rows[0].payout_approval_threshold_eur;
  await pool.query("UPDATE platform_settings SET payout_approval_threshold_eur = 100 WHERE id = 1");
  try {
    // Both create checks pass: nothing is posted yet, so both see the full 200 balance.
    const first = await pay(w.t.admin!, { partyId: w.a, direction: "out", amount: "200.00", currency: "EUR" });
    const second = await pay(w.t.admin!, { partyId: w.a, direction: "out", amount: "200.00", currency: "EUR" });
    assert.equal(first.status, 202, JSON.stringify(first.body));
    assert.equal(second.status, 202, JSON.stringify(second.body));
    const [x, y] = await Promise.all([
      request("POST", `/api/finance/payments/${first.body.id}/approve`, w.t.admin!),
      request("POST", `/api/finance/payments/${second.body.id}/approve`, w.t.admin!)
    ]);
    assert.deepEqual([x.status, y.status].sort(), [200, 409], `exactly one approval: ${JSON.stringify([x.body, y.body])}`);
    assert.equal([x, y].find(r => r.status === 409)!.body.error, "PAYMENT_EXCEEDS_BALANCE");
    assert.equal(await balance(null, w.a), 0, "only one 200 pay-out is posted");
    const posted = await pool.query("SELECT count(*)::int AS n FROM payments WHERE id = ANY($1::uuid[]) AND state = 'posted'", [[first.body.id, second.body.id]]);
    assert.equal(posted.rows[0].n, 1, "the refused approval posts nothing");
  } finally {
    await pool.query("UPDATE platform_settings SET payout_approval_threshold_eur = $1 WHERE id = 1", [original]);
  }
});

test("S1-107e: an owner's rejection closes the payment; no money moves and it cannot be approved or reversed", { skip }, async () => {
  const w = await soldWorld();
  const pending = await pay(w.t.admin!, { partyId: w.a, direction: "out", amount: "1500.00", currency: "EUR", prepayment: true, reference: "DEPOSIT" });
  assert.equal(pending.status, 202, JSON.stringify(pending.body));
  const rejected = await request("POST", `/api/ai/approvals/${pending.body.approvalId}/reject`, w.t.admin!, { note: "not yet" });
  assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
  assert.equal(rejected.body.state, "rejected");
  assert.equal((await pool.query("SELECT state FROM payments WHERE id = $1", [pending.body.id])).rows[0].state, "rejected", "the payment does not wait forever");
  assert.equal((await paymentLines(pending.body.id)).length, 0, "a rejected pay-out posts nothing");
  assert.equal(await balance(null, w.a), -200, "nothing is posted");
  assert.equal((await request("POST", `/api/finance/payments/${pending.body.id}/approve`, w.t.admin!)).status, 409, "no approval after a rejection");
  assert.equal((await request("POST", `/api/finance/payments/${pending.body.id}/reverse`, w.t.admin!, {})).status, 409, "nothing to reverse");
  const actions = (await pool.query("SELECT action FROM audit_logs WHERE entity_id = $1", [pending.body.id])).rows.map((x: any) => x.action);
  assert.deepEqual(actions.slice().sort(), ["finance.payment.pending_approval", "finance.payment.rejected"]);
  assert.deepEqual((await pool.query("SELECT after FROM audit_logs WHERE entity_id = $1 AND action = 'finance.payment.rejected'", [pending.body.id])).rows[0].after,
    { reason: "rejected_by_owner" });
});

test("S1-107f: an expired pay-out approval closes the payment from the AI approvals path too", { skip }, async () => {
  const w = await soldWorld();
  const pending = await pay(w.t.admin!, { partyId: w.a, direction: "out", amount: "1500.00", currency: "EUR", prepayment: true });
  assert.equal(pending.status, 202, JSON.stringify(pending.body));
  await pool.query("UPDATE approval_queue SET expires_at = now() - interval '1 minute' WHERE id = $1", [pending.body.approvalId]);
  const expired = await request("POST", `/api/ai/approvals/${pending.body.approvalId}/approve`, w.t.admin!);
  assert.equal(expired.status, 200, JSON.stringify(expired.body));
  assert.equal(expired.body.state, "expired");
  assert.equal((await pool.query("SELECT state FROM approval_queue WHERE id = $1", [pending.body.approvalId])).rows[0].state, "expired");
  assert.equal((await pool.query("SELECT state FROM payments WHERE id = $1", [pending.body.id])).rows[0].state, "rejected");
  assert.equal((await paymentLines(pending.body.id)).length, 0);
  assert.equal(await balance(null, w.a), -200);
  assert.equal((await request("POST", `/api/finance/payments/${pending.body.id}/approve`, w.t.admin!)).status, 409);
});

test("S1-107g: the payment record keeps its method and reference after posting", { skip }, async () => {
  const w = await soldWorld();
  const r = await pay(w.t.admin!, { partyId: w.b, direction: "in", amount: "220.00", currency: "EUR", method: "transfer", reference: "INV-9" });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  await assert.rejects(pool.query("UPDATE payments SET method = 'cash' WHERE id = $1", [r.body.id]), /append-only/);
  await assert.rejects(pool.query("UPDATE payments SET reference = 'EDITED' WHERE id = $1", [r.body.id]), /append-only/);
  assert.deepEqual((await pool.query("SELECT method, reference FROM payments WHERE id = $1", [r.body.id])).rows[0],
    { method: "transfer", reference: "INV-9" });
});

test("S1-107h: a payment state moves only posted -> reversed or pending_approval -> posted/rejected", { skip }, async () => {
  const w = await soldWorld();
  const original = (await pool.query("SELECT payout_approval_threshold_eur FROM platform_settings WHERE id = 1")).rows[0].payout_approval_threshold_eur;
  await pool.query("UPDATE platform_settings SET payout_approval_threshold_eur = 100 WHERE id = 1");
  try {
    const posted = await pay(w.t.admin!, { partyId: w.b, direction: "in", amount: "120.00", currency: "EUR" });
    assert.equal(posted.status, 201, JSON.stringify(posted.body));
    await assert.rejects(pool.query("UPDATE payments SET state = 'pending_approval' WHERE id = $1", [posted.body.id]), /cannot move/);
    await assert.rejects(pool.query("UPDATE payments SET state = 'rejected' WHERE id = $1", [posted.body.id]), /cannot move/);
    const pending = await pay(w.t.admin!, { partyId: w.a, direction: "out", amount: "400.00", currency: "EUR", prepayment: true });
    assert.equal(pending.status, 202, JSON.stringify(pending.body));
    await assert.rejects(pool.query("UPDATE payments SET state = 'reversed' WHERE id = $1", [pending.body.id]), /cannot move/);
  } finally {
    await pool.query("UPDATE platform_settings SET payout_approval_threshold_eur = $1 WHERE id = 1", [original]);
  }
});

test("S1-107i: a crash while closing a rejected pay-out rolls the approval back, so both writes land together", { skip }, async () => {
  const w = await soldWorld();
  const pending = await pay(w.t.admin!, { partyId: w.a, direction: "out", amount: "1500.00", currency: "EUR", prepayment: true });
  assert.equal(pending.status, 202, JSON.stringify(pending.body));
  const { decideApproval } = await import("../../server/ai/approvals");
  const admin = (await pool.query("SELECT id FROM users WHERE email = 'pay-admin@test.local'")).rows[0].id;
  // A pooled handle that dies on the payment write: without one transaction the queue row stays 'rejected'
  // while the payment waits in 'pending_approval' forever.
  const crashing = {
    query: (sql: string, params?: any[]) => pool.query(sql, params),
    connect: async () => {
      const client = await pool.connect();
      return {
        query: (sql: string, params?: any[]) =>
          /UPDATE payments SET state = 'rejected'/.test(sql) ? Promise.reject(new Error("simulated crash")) : client.query(sql, params),
        release: () => client.release()
      };
    }
  };
  await assert.rejects(decideApproval(crashing as any, pending.body.approvalId, admin, "reject"), /simulated crash/);
  assert.equal((await pool.query("SELECT state FROM approval_queue WHERE id = $1", [pending.body.approvalId])).rows[0].state, "pending", "the rejection rolls back with the payment close");
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM approval_votes WHERE approval_id = $1", [pending.body.approvalId])).rows[0].n, 0, "the vote rolls back too");
  assert.equal((await pool.query("SELECT state FROM payments WHERE id = $1", [pending.body.id])).rows[0].state, "pending_approval");
  // The same decision goes through once the write succeeds, on the real pool.
  assert.equal((await decideApproval(pool, pending.body.approvalId, admin, "reject")).state, "rejected");
  assert.equal((await pool.query("SELECT state FROM payments WHERE id = $1", [pending.body.id])).rows[0].state, "rejected");
  assert.equal((await pool.query("SELECT state FROM approval_queue WHERE id = $1", [pending.body.approvalId])).rows[0].state, "rejected");
});

test("S1-107c: an approval re-checks the open balance and refuses an expired approval", { skip }, async () => {
  const w = await soldWorld();
  const original = (await pool.query("SELECT payout_approval_threshold_eur FROM platform_settings WHERE id = 1")).rows[0].payout_approval_threshold_eur;
  await pool.query("UPDATE platform_settings SET payout_approval_threshold_eur = 100 WHERE id = 1");
  try {
    // Two pending pay-outs of 200 against a party the operator owes 200. Both pass the create check.
    const first = await pay(w.t.admin!, { partyId: w.a, direction: "out", amount: "200.00", currency: "EUR" });
    const second = await pay(w.t.admin!, { partyId: w.a, direction: "out", amount: "200.00", currency: "EUR" });
    assert.equal(first.status, 202, JSON.stringify(first.body));
    assert.equal(second.status, 202, JSON.stringify(second.body));
    assert.equal(await balance(null, w.a), -200, "nothing is posted yet");
    assert.equal((await request("POST", `/api/finance/payments/${first.body.id}/approve`, w.t.admin!)).status, 200);
    assert.equal(await balance(null, w.a), 0);
    const late = await request("POST", `/api/finance/payments/${second.body.id}/approve`, w.t.admin!);
    assert.equal(late.status, 409, JSON.stringify(late.body));
    assert.equal(late.body.error, "PAYMENT_EXCEEDS_BALANCE");
    assert.equal((await paymentLines(second.body.id)).length, 0, "the refused approval posts nothing");
    // An expired approval is refused before any money moves.
    const third = await pay(w.t.admin!, { partyId: w.a, direction: "out", amount: "150.00", currency: "EUR", prepayment: true });
    assert.equal(third.status, 202, JSON.stringify(third.body));
    await pool.query("UPDATE approval_queue SET expires_at = now() - interval '1 minute' WHERE id = $1", [third.body.approvalId]);
    const expired = await request("POST", `/api/finance/payments/${third.body.id}/approve`, w.t.admin!);
    assert.equal(expired.status, 409, JSON.stringify(expired.body));
    assert.equal(expired.body.error, "APPROVAL_EXPIRED");
    assert.equal((await paymentLines(third.body.id)).length, 0);
    assert.equal((await pool.query("SELECT state FROM payments WHERE id = $1", [third.body.id])).rows[0].state, "rejected", "the expired payment leaves pending_approval");
  } finally {
    await pool.query("UPDATE platform_settings SET payout_approval_threshold_eur = $1 WHERE id = 1", [original]);
  }
});

