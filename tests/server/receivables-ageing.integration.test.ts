// S1-094 receivables ageing (spec first: server/finance-ageing.ts arrives with step 2).
//
// Contract under test
//   BUCKETS            = ["0-30","31-60","61-90","90+"]
//   bucketOf(n)        -> bucket for n days overdue, null when n < 0 (not due yet)
//   report(db, {book, asOf}) -> { asOf, rows: [{ partyId, party, currency, notDue, "0-30", "31-60", "61-90", "90+", undated, total, items }] }
//     * book = null  -> operator book, only DMC balances (party_kind 'dmc'); platform revenue and sub-rows never listed
//     * book = <DMC> -> that DMC's own book, only its sub-agencies (party_kind 'sub')
//     * due date = check_in - payment_terms->>'dueDaysBeforeCheckIn' (same rule as server/booking-reminders.ts);
//       a reversed (settled) receivable disappears; amounts are decimal strings with 2 places
//   planReminders(db, {asOf, minDaysOverdue, book}) -> { queued, skipped: [{partyId, reason}] }
//     * one email_outbox row per due item, kind 'receivable_reminder', deduped by idempotency key
//     * tenant = the DMC whose book it is; recipients = the debtor's active users
//     * a DMC without verified active mail settings is skipped with reason MAIL_NOT_CONFIGURED and never
//       falls back to BED4BOOK addresses
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "receivables-ageing-integration-secret-32";
process.env.MAIL_SECRET_KEY ||= randomBytes(32).toString("base64");
process.env.MAIL_WORKER = "off"; process.env.REMINDER_WORKER = "off";

let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;
let age: any;

// The module does not exist yet (step 1 is the red spec). A variable specifier keeps tsc --noEmit green until it does.
const MODULE = "../../server/finance-ageing";

async function request(method: string, p: string, token: string, body?: unknown) {
  const r = await fetch(base + p, { method, headers: { authorization: "Bearer " + token, "content-type": "application/json", "Idempotency-Key": randomUUID() },
    body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: (r.headers.get("content-type") ?? "").includes("json") ? await r.json() as any : null };
}

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword, issueSession } = await import("../../server/security"));
  age = await import(MODULE);
  const { default: app } = await import("../../server/app");
  server = app.listen(0); base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});

after(async () => { if (!skip) { server.close(); await pool.end(); } });

beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE ledger_lines, ledger_entries, agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings,
    booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups, fx_rate_history,
    proforma_counters, email_outbox, tenant_mail_settings CASCADE`);
});

const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const plus = (date: string, n: number) => new Date(Date.parse(date + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const at = (date: string) => new Date(date + "T00:00:00Z");

const checkIn = day(40), mid = day(41), checkOut = day(42), DUE_DAYS = 14;
const dueDate = plus(checkIn, -DUE_DAYS);                       // payment term 14 days before check-in

const TERMS = {
  cancellationPolicy: { freeUntilDays: 7, penaltyType: "nights", penaltyValue: 1, noShowPenaltyType: "percent", noShowPenaltyValue: 100 },
  paymentTerms: { dueDaysBeforeCheckIn: DUE_DAYS }
};

/** DMC Alpha owns the hotel; Bravo's sub-agency buys through the marketplace at 20% markup.
 *  Operator book: Bravo owes 220.00 (net 200 + margin 20). Bravo's book: its sub-agency owes 264.00. */
async function world() {
  const id = () => randomUUID();
  const a = id(), b = id(), subA = id(), subB = id(), h = id(), r = id(), p = id();
  for (const [agencyId, name, type, parent] of [[a, "Alpha DMC", "master", null], [b, "Bravo DMC", "master", null],
    [subA, "Alpha Sub", "sub", a], [subB, "Bravo Sub", "sub", b]] as const)
    await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,$2,$3,$4)", [agencyId, name, type, parent]);
  await pool.query("UPDATE agencies SET marketplace_markup_percent = 20 WHERE id = $1", [b]);
  await pool.query("UPDATE agencies SET platform_fee_percent = 5 WHERE id = $1", [a]);
  const t: Record<string, string> = {};
  for (const [key, role, agencyId, email] of [["admin", "system_admin", null, "age-admin@test.local"], ["masterA", "master_agency", a, "age-a@test.local"],
    ["masterB", "master_agency", b, "age-b@test.local"], ["subB", "sub_agency", subB, "age-subb@test.local"]] as const) {
    const uid = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [uid, email, hashPassword("integration-password-1"), role, agencyId]);
    t[key] = issueSession({ sub: uid, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  }
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Ageing Hotel','Antalya','active')", [h, a]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Double')", [r, h]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
    [p, r, JSON.stringify(TERMS.cancellationPolicy), JSON.stringify(TERMS.paymentTerms)]);
  await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,9),($1,$3,100,9)", [p, checkIn, mid]);
  assert.equal((await request("POST", "/api/admin/publications", t.admin!, { ratePlanId: p, agencyId: subA, markupType: "percent", markupValue: 10 })).status, 201);
  assert.equal((await request("POST", "/api/admin/distribution-rules", t.admin!, { sellerAgencyId: a, buyerAgencyId: b, effect: "allow", platformMarginPercent: 10 })).status, 201);
  return { a, b, subB, t };
}

async function approvedBooking(w: any) {
  const s = await request("POST", "/api/agency/searches", w.t.subB, { checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
    roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"] });
  const bk = await request("POST", "/api/agency/bookings", w.t.subB, { quoteId: s.body.results[0].quoteId,
    guest: { firstName: "Test", lastName: "Guest", adults: 2, children: 0, childAges: [], email: "g@test.local", phone: "+905551112233", nationality: "TR" },
    otherGuests: [{ firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" }], operationNote: "Ageing" });
  assert.equal(bk.status, 201, JSON.stringify(bk.body));
  assert.equal((await request("PATCH", `/api/backoffice/bookings/${bk.body.id}/status`, w.t.admin, { status: "approved" })).status, 200);
  return bk.body as { id: string; total: string };
}

const mailSettings = (tenantId: string) => pool.query(
  `INSERT INTO tenant_mail_settings(tenant_id, credentials_enc, from_address, from_name, inbound_key, active, verified_domain)
   VALUES ($1,'enc','billing@bravo.test','Bravo DMC',$2,true,'bravo.test')`, [tenantId, "age-inbound-" + tenantId]);
const outbox = async () => (await pool.query("SELECT tenant_id, kind, to_address, subject, idempotency_key FROM email_outbox ORDER BY to_address")).rows;

test("A1 bucket boundaries: 0 and 30 in 0-30, 31 and 60 in 31-60, 61 and 90 in 61-90, 91 in 90+, not due is null", { skip }, async () => {
  const cases: [number, string | null][] = [[-1, null], [0, "0-30"], [30, "0-30"], [31, "31-60"], [60, "31-60"], [61, "61-90"], [90, "61-90"], [91, "90+"], [400, "90+"]];
  for (const [n, expected] of cases) assert.equal(age.bucketOf(n), expected, `days overdue ${n}`);
  assert.deepEqual([...age.BUCKETS], ["0-30", "31-60", "61-90", "90+"]);
});

test("A2 operator book ages DMC balances only: Bravo 220.00 in 31-60, no sub-agency and no revenue row", { skip }, async () => {
  const w = await world(); await approvedBooking(w);
  const rep = await age.report(pool, { book: null, asOf: at(plus(dueDate, 31)) });
  assert.equal(rep.asOf, plus(dueDate, 31));
  assert.equal(rep.rows.length, 1, JSON.stringify(rep.rows));
  const row = rep.rows[0];
  assert.equal(row.partyId, w.b); assert.equal(row.party, "Bravo DMC"); assert.equal(row.currency, "EUR");
  assert.deepEqual([row.notDue, row["0-30"], row["31-60"], row["61-90"], row["90+"], row.undated, row.total],
    ["0.00", "0.00", "220.00", "0.00", "0.00", "0.00", "220.00"]);
  assert.equal(row.items.length, 1);
  assert.equal(row.items[0].dueDate, dueDate);
  assert.equal(row.items[0].daysOverdue, 31);
  assert.equal(row.items[0].amount, "220.00");
});

test("A3 the same item moves buckets with asOf and stays out of the buckets while not due", { skip }, async () => {
  const w = await world(); await approvedBooking(w);
  const pick = async (asOf: string) => {
    const { rows } = await age.report(pool, { book: null, asOf: at(asOf) });
    return rows.length ? Object.fromEntries(age.BUCKETS.map((b: string) => [b, rows[0][b]]).concat([["notDue", rows[0].notDue]])) : null;
  };
  assert.deepEqual(await pick(plus(dueDate, -1)), { "0-30": "0.00", "31-60": "0.00", "61-90": "0.00", "90+": "0.00", notDue: "220.00" });
  assert.equal((await pick(dueDate))["0-30"], "220.00");
  assert.equal((await pick(plus(dueDate, 61)))["61-90"], "220.00");
  assert.equal((await pick(plus(dueDate, 91)))["90+"], "220.00");
});

test("A4 a DMC book ages only its own sub-agencies: Bravo's book lists Bravo Sub 264.00 and never Bravo itself", { skip }, async () => {
  const w = await world(); await approvedBooking(w);
  const rep = await age.report(pool, { book: w.b, asOf: at(plus(dueDate, 45)) });
  assert.deepEqual(rep.rows.map((r: any) => [r.partyId, r.party, r.currency, r["31-60"], r.total]), [[w.subB, "Bravo Sub", "EUR", "264.00", "264.00"]]);
  const alpha = await age.report(pool, { book: w.a, asOf: at(plus(dueDate, 45)) });
  assert.deepEqual(alpha.rows, [], "Alpha has no sub-agency debt: its own book stays empty");
});

test("A5 a reversal settles the receivable: the cancelled booking leaves both books", { skip }, async () => {
  const w = await world(); const bk = await approvedBooking(w);
  assert.equal((await request("PATCH", `/api/backoffice/bookings/${bk.id}/status`, w.t.admin, { status: "cancelled" })).status, 200);
  assert.deepEqual((await age.report(pool, { book: null, asOf: at(plus(dueDate, 45)) })).rows, []);
  assert.deepEqual((await age.report(pool, { book: w.b, asOf: at(plus(dueDate, 45)) })).rows, []);
});

test("A6 reminders: one outbox mail per due item above the threshold, DMC tenant, deduped on a second run", { skip }, async () => {
  const w = await world(); await approvedBooking(w); await mailSettings(w.b);
  const first = await age.planReminders(pool, { asOf: at(plus(dueDate, 45)), minDaysOverdue: 31 });
  assert.deepEqual([first.queued, first.skipped], [2, []]);
  const mails = await outbox();
  assert.deepEqual(mails.map((m: any) => [m.tenant_id, m.kind, m.to_address]), [
    [w.b, "receivable_reminder", "age-b@test.local"], [w.b, "receivable_reminder", "age-subb@test.local"]]);
  assert.equal(new Set(mails.map((m: any) => m.idempotency_key)).size, 2, "one key per due item");
  assert.match(mails[0].subject, /Bravo DMC|Outstanding|Vadesi/);
  assert.equal((await age.planReminders(pool, { asOf: at(plus(dueDate, 45)), minDaysOverdue: 31 })).queued, 0, "never twice");
  assert.equal((await outbox()).length, 2);
  assert.equal((await age.planReminders(pool, { asOf: at(plus(dueDate, 45)), minDaysOverdue: 46 })).queued, 0, "below the threshold: nothing due");
});

test("A7 a DMC without verified mail settings is skipped with MAIL_NOT_CONFIGURED and never mails from BED4BOOK", { skip }, async () => {
  const w = await world(); await approvedBooking(w);
  const warned: string[] = []; const orig = console.warn; console.warn = (...a: any[]) => { warned.push(a.join(" ")); };
  try {
    const r = await age.planReminders(pool, { asOf: at(plus(dueDate, 45)), minDaysOverdue: 31 });
    assert.equal(r.queued, 0);
    assert.deepEqual(r.skipped.map((s: any) => [s.partyId, s.reason]).sort(), [[w.subB, "MAIL_NOT_CONFIGURED"], [w.b, "MAIL_NOT_CONFIGURED"]].sort());
  } finally { console.warn = orig; }
  assert.deepEqual(await outbox(), [], "no platform-address fallback: nothing queued");
  assert.ok(warned.length >= 1, "the skip is logged with a warning");
});
