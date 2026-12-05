import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

// S1.4 credit chain, part 2: the clauses that dmc-credit.integration.test.ts does not cover.
// S1-031 per-sub payment terms, S1-032 operator approval for an over-limit DMC request,
// S1-033/S1-034 at that level, S1-035 FX in the credit audit and concurrency.
// dmc-credit.integration.test.ts is owned by open PR #233, so these cases live in their own file.

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "credit-chain-integration-secret-at-least-32";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;
const PW = "integration-password-1";
async function request(method: string, path: string, token: string, body?: unknown, headers: Record<string, string> = {}) {
  const r = await fetch(base + path, { method, headers: { authorization: "Bearer " + token, "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const type = r.headers.get("content-type") ?? "";
  return { status: r.status, body: type.includes("json") ? await r.json() as any : null, raw: type.includes("json") ? null : Buffer.from(await r.arrayBuffer()) };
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
beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE ledger_lines, ledger_entries, agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings,
    booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups, fx_rate_history, proforma_counters CASCADE`);
  await pool.query("INSERT INTO platform_settings(id,legal_name,address,tax_office,tax_number) VALUES (1,'BED4BOOK Turizm A.Ş.','Antalya, TR','Antalya Kurumlar','1234567890') ON CONFLICT (id) DO UPDATE SET legal_name=EXCLUDED.legal_name,address=EXCLUDED.address,tax_office=EXCLUDED.tax_office,tax_number=EXCLUDED.tax_number");
});

const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const checkIn = day(40), mid = day(41), checkOut = day(42);

interface World {
  dmc: { a: string; b: string }; sub: { a: string; b: string }; plan: string; hotel: string;
  t: { admin: string; office: string; masterA: string; masterB: string; subA: string; subB: string };
  u: { admin: string; office: string; masterA: string; masterB: string; subA: string; subB: string };
}

/** DMC A owns the hotel (net 100.00 EUR/night, 2 nights). DMC B buys it through a rule. Sub A is A's own sub-agency.
 *  USD is quoted at 0.90 EUR per USD so a payment in USD exercises a real FX rate in the credit comparison. */
async function seed(): Promise<World> {
  const id = () => randomUUID();
  const w: World = { dmc: { a: id(), b: id() }, sub: { a: id(), b: id() }, plan: id(), hotel: id(), t: {} as World["t"], u: {} as World["u"] };
  for (const [agencyId, name, type, parent] of [
    [w.dmc.a, "Seller DMC Alpha", "master", null], [w.dmc.b, "Buyer DMC Bravo", "master", null],
    [w.sub.a, "Alpha Sub", "sub", w.dmc.a], [w.sub.b, "Bravo Sub", "sub", w.dmc.b]
  ]) await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,$2,$3,$4)", [agencyId, name, type, parent]);
  await pool.query("UPDATE agencies SET marketplace_markup_percent = 20 WHERE id = $1", [w.dmc.b]);
  await pool.query("UPDATE agencies SET platform_fee_percent = 5 WHERE id = $1", [w.dmc.a]);
  await pool.query("INSERT INTO fx_rates(currency,eur_per_unit,source) VALUES ('USD',0.9,'test')");
  const users: [keyof World["t"], string, string | null][] = [
    ["admin", "system_admin", null], ["office", "back_office", null], ["masterA", "master_agency", w.dmc.a], ["masterB", "master_agency", w.dmc.b],
    ["subA", "sub_agency", w.sub.a], ["subB", "sub_agency", w.sub.b]
  ];
  for (const [key, role, agencyId] of users) {
    const userId = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [userId, `chain-${key}@test.local`, hashPassword(PW), role, agencyId]);
    w.t[key] = issueSession({ sub: userId, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
    w.u[key] = userId;
  }
  const room = id();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Chain Hotel','Antalya','active')", [w.hotel, w.dmc.a]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Double')", [room, w.hotel]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
    [w.plan, room, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,9),($1,$3,100,9)", [w.plan, checkIn, mid]);
  return w;
}

const reserved = async (w: World) => Number((await pool.query("SELECT coalesce(sum(reserved),0) AS n FROM inventory_daily WHERE rate_plan_id=$1", [w.plan])).rows[0].n);
async function openDirect(w: World) {
  const r = await request("POST", "/api/admin/publications", w.t.admin, { ratePlanId: w.plan, agencyId: w.sub.a, markupType: "percent", markupValue: 10 });
  assert.equal(r.status, 201, JSON.stringify(r.body));
}
const setLimit = (w: World, value: unknown) => request("PATCH", "/api/dmc/subagencies/" + w.sub.a, w.t.masterA, { creditLimitEur: value });
const setPaymentTerms = (w: World, value: unknown, agencyId = w.sub.a, token = w.t.masterA) =>
  request("PATCH", "/api/dmc/subagencies/" + agencyId, token, { paymentTermsDays: value });
async function bookOnce(w: World, token = w.t.subA) {
  const r = await request("POST", "/api/agency/searches", token, {
    checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
    roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"], paymentCurrency: "USD"
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const quote = r.body.results.find((x: any) => x.hotel.id === w.hotel);
  assert.ok(quote?.quoteId);
  const booked = await book(token, quote.quoteId);
  assert.equal(booked.status, 201, JSON.stringify(booked.body));
  return booked.body;
}
const book = (token: string, quoteId: string) => request("POST", "/api/agency/bookings", token, {
  quoteId,
  guest: { firstName: "Test", lastName: "Guest", adults: 2, children: 0, childAges: [], email: "guest@test.local", phone: "+905551112233", nationality: "TR" },
  otherGuests: [{ firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" }], operationNote: "Arrival after 18:00"
}, { "Idempotency-Key": randomUUID() });
const ledgerRows = async (bookingId: string) => (await pool.query(
  `SELECT (SELECT count(*) FROM ledger_entries WHERE booking_id=$1) AS entries,
          (SELECT count(*) FROM ledger_lines l JOIN ledger_entries e ON e.id=l.entry_id WHERE e.booking_id=$1) AS lines`,
  [bookingId])).rows[0];
const openExposureEur = async (agencyId: string) => Number((await pool.query(
  `SELECT coalesce(sum(s.payment_amount * s.payment_eur_per_unit), 0) AS v
     FROM bookings b JOIN booking_price_snapshots s ON s.booking_id = b.id
    WHERE b.agency_id = $1 AND b.status IN ('pending','approved')`, [agencyId])).rows[0].v);

// S1.4 | S1-031: "DMC yalnızca kendi alt acenteleri için limit, ödeme koşulları ve onay yetkisini yönetir."
// The limit half is covered by dmc-credit C1/C2/C5. The payment-terms half had no field and no test.
test("S1-031b the DMC sets per-sub payment terms; values are validated and DMC-scoped", { skip }, async () => {
  const w = await seed();
  const subOf = async () => (await request("GET", "/api/dmc/subagencies", w.t.masterA)).body.items.find((x: any) => x.id === w.sub.a);

  assert.equal((await subOf()).payment_terms_days, null, "no payment terms configured by default");

  const set = await setPaymentTerms(w, 30);
  assert.equal(set.status, 200, JSON.stringify(set.body));
  assert.equal(set.body.payment_terms_days, 30);
  assert.equal((await pool.query("SELECT payment_terms_days FROM agencies WHERE id=$1", [w.sub.a])).rows[0].payment_terms_days, 30);
  assert.equal((await subOf()).payment_terms_days, 30, "the DMC reads the terms it set");

  assert.equal((await setPaymentTerms(w, "abc")).status, 400, "days must be an integer");
  assert.equal((await setPaymentTerms(w, -1)).status, 400, "days cannot be negative");
  assert.equal((await setPaymentTerms(w, 1.5)).status, 400, "days must be whole");
  assert.equal((await setPaymentTerms(w, 366)).status, 400, "days must stay within a year");

  assert.equal((await pool.query("SELECT payment_terms_days FROM agencies WHERE id=$1", [w.sub.b])).rows[0].payment_terms_days, null,
    "another DMC's sub keeps its own terms");

  const foreign = await setPaymentTerms(w, 45, w.sub.a, w.t.masterB);
  const missing = await setPaymentTerms(w, 45, randomUUID(), w.t.masterB);
  assert.deepEqual([foreign.status, foreign.body], [missing.status, missing.body], "a foreign sub answers exactly like a missing one");
  assert.equal(foreign.status, 404);
  assert.equal((await setPaymentTerms(w, 45, w.sub.a, w.t.subA)).status, 403, "a sub-agency cannot set its own terms");

  const cleared = await setPaymentTerms(w, null);
  assert.equal(cleared.status, 200);
  assert.equal(cleared.body.payment_terms_days, null);
  assert.equal((await subOf()).payment_terms_days, null);
});

// S1.4 | S1-032: "Limit aşan alt acente talebini DMC, limit aşan DMC talebini operatör onaylar veya reddeder."
// The DMC's operator-set line covers the DMC and the sub-agencies below it (its two-level credit ownership).
// A booking that keeps the sub under its own limit but pushes the DMC over the operator line needs the operator.
test("S1-032b a booking that pushes the DMC over its operator-set limit waits for operator approval", { skip }, async () => {
  const w = await seed();
  await openDirect(w);
  await pool.query("UPDATE agencies SET credit_limit_eur = 300 WHERE id = $1", [w.dmc.a]); // operator line (S1-030 route is on PR #233)
  assert.equal((await subOfLimit(w)), null, "no sub-agency limit: the DMC's line is the only gate");

  const first = await bookOnce(w);
  assert.equal(first.status, "pending", "230 <= 300 at the DMC level");

  const second = await bookOnce(w);
  assert.equal(second.status, "awaiting_credit_approval", "460 > 300: an over-limit DMC request is never auto-approved");
  assert.ok(await openExposureEur(w.sub.a) <= 300, "the waiting request adds no exposure");
  assert.equal(Number((await ledgerRows(second.id)).entries), 0, "no ledger row before approval (S1-033)");
  assert.equal(Number((await ledgerRows(second.id)).lines), 0, "no ledger line before approval (S1-033)");

  const op = await request("GET", "/api/operator/credit-approvals", w.t.admin);
  assert.equal(op.status, 200, JSON.stringify(op.body));
  assert.deepEqual(op.body.items.map((x: any) => x.id), [second.id], "the operator queue holds the over-limit DMC request");
  assert.deepEqual((await request("GET", "/api/dmc/credit-approvals", w.t.masterA)).body.items.map((x: any) => x.id), [],
    "the DMC does not decide its own over-limit request");
  assert.equal((await request("POST", `/api/dmc/credit-approvals/${second.id}/approve`, w.t.masterA)).status, 404);
  assert.equal((await request("POST", `/api/dmc/credit-approvals/${second.id}/reject`, w.t.masterA)).status, 404);

  const approved = await request("POST", `/api/operator/credit-approvals/${second.id}/approve`, w.t.admin);
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.equal(approved.body.status, "pending");
  assert.equal(await reserved(w), 4, "operator approval takes the stock");
  assert.equal(Number((await ledgerRows(second.id)).entries), 0, "credit approval is not the booking approval");
  assert.equal((await request("POST", `/api/operator/credit-approvals/${second.id}/approve`, w.t.admin)).status, 404, "already decided");
  assert.equal((await request("GET", "/api/operator/credit-approvals", w.t.admin)).body.items.length, 0);
});
const subOfLimit = async (w: World) => (await pool.query("SELECT credit_limit_eur FROM agencies WHERE id=$1", [w.sub.a])).rows[0].credit_limit_eur;

// S1.4 | S1-035: "Çoklu para biriminde limit karşılaştırması ... kur, zaman ve onaylayan audit'te saklanır."
test("S1-035a the credit approval audit stores the FX rate and valid time used for the limit comparison", { skip }, async () => {
  const w = await seed();
  await openDirect(w);
  assert.equal((await setLimit(w, 100)).status, 200);
  const waiting = await bookOnce(w);
  assert.equal(waiting.status, "awaiting_credit_approval");

  const snap = (await pool.query(
    `SELECT payment_currency, payment_amount::text AS payment_amount, payment_eur_per_unit::text AS rate, payment_fx_rate_history_id AS history_id
       FROM booking_price_snapshots WHERE booking_id = $1`, [waiting.id])).rows[0];
  assert.equal(String(snap.payment_currency).trim(), "USD", "the comparison ran on a non-EUR payment");
  const validAt = (await pool.query("SELECT valid_at FROM fx_rate_history WHERE id=$1", [snap.history_id])).rows[0].valid_at;

  assert.equal((await request("POST", `/api/dmc/credit-approvals/${waiting.id}/approve`, w.t.masterA)).status, 200);

  const rows = (await pool.query(
    "SELECT actor_id, after FROM audit_logs WHERE entity_type='booking' AND entity_id=$1 AND action='booking.credit_approved'",
    [waiting.id])).rows;
  assert.equal(rows.length, 1);
  const after = rows[0].after;
  assert.ok(after && "fxRate" in after, "credit approval audit must carry the FX rate of the comparison: " + JSON.stringify(after));
  assert.equal(Number(after.fxRate), Number(snap.rate), "the frozen payment rate, not a fresh one");
  assert.ok(after.fxValidAt, "credit approval audit must carry the FX valid time: " + JSON.stringify(after));
  assert.equal(new Date(after.fxValidAt).toISOString(), new Date(validAt).toISOString());
  assert.equal(rows[0].actor_id, w.u.masterA, "the approver is the audit actor");
  assert.equal(Number(after.creditLimitEur), 100);
  assert.ok(Number(after.exposureEur) > 100, "the audit keeps the exposure that crossed the limit");
});

// S1.4 | S1-035: "Limit kontrolü eşzamanlı taleplerde de aşılamaz."
test("S1-035b two concurrent bookings cannot both pass a limit that only fits one", { skip }, async (t) => {
  const w = await seed();
  await openDirect(w);
  assert.equal((await setLimit(w, 300)).status, 200);

  // A single app process queues same-group requests, so the outcomes alone do not
  // verify the database-level protection. Have the isolated test database witness the
  // isolation level on the actual booking inserts without changing production code.
  await pool.query(`ALTER TABLE bookings ADD CONSTRAINT s1_035b_serializable_writes
    CHECK (current_setting('transaction_isolation') = 'serializable') NOT VALID`);
  t.after(async () => {
    await pool.query("ALTER TABLE bookings DROP CONSTRAINT s1_035b_serializable_writes");
  });

  const both = await Promise.all([bookOnce(w), bookOnce(w)]);
  assert.deepEqual(both.map(b => b.status).sort(), ["awaiting_credit_approval", "pending"],
    "one fits, the other waits: " + JSON.stringify(both.map(b => b.status)));
  assert.ok(await openExposureEur(w.sub.a) <= 300, "committed open exposure never exceeds the limit");
  const waiting = both.find(b => b.status === "awaiting_credit_approval")!;
  assert.equal((await request("POST", `/api/operator/credit-approvals/${waiting.id}/approve`, w.t.admin)).status, 404,
    "a sub-agency line is the DMC's decision, not the operator's");
  assert.deepEqual((await request("GET", "/api/operator/credit-approvals", w.t.admin)).body.items.map((x: any) => x.id), [],
    "the operator queue holds only over-limit DMC requests");
  assert.equal(await reserved(w), 2, "only the accepted booking holds stock");
});
