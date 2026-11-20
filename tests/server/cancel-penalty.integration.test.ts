// S4.10 (S4-034): cancellation penalty + partial refund in the append-only ledger (050).
// A late cancellation must not silently refund everything: the posted booking journal is reversed in full,
// and a separate `booking_cancel_penalty` entry charges the policy fee. Net position of every party then
// equals the penalty. Free cancellation reverses everything and posts no penalty.
// Deadlines are anchored to the hotel's local midnight (Europe/Istanbul for BED4BOOK hotels), not to UTC.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const DB_URL = process.env.DATABASE_URL;
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "integration-test-secret-at-least-32-chars";
if (!DB_URL && process.env.CI) throw new Error("DATABASE_URL is required for integration tests in CI.");
const skip = DB_URL ? false : "DATABASE_URL not set; cancel-penalty test skipped locally";

const id = (prefix: string, n: number) => `${prefix}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const M1 = id("a", 1), M2 = id("a", 2), SA = id("a", 3), SB = id("a", 4);
const H1 = id("c", 1), R1 = id("d", 1), RP1 = id("b", 1);

const POLICY = { freeUntilDays: 7, penaltyType: "percent", penaltyValue: 50, noShowPenaltyType: "nights", noShowPenaltyValue: 1 };
const TERMS = { dueDaysBeforeCheckIn: 14 };

let server: Server, base = "", pool: any, hashPassword: (p: string) => string;
const tok: Record<string, string> = {};

async function call(method: string, path: string, body?: unknown, token?: string, headers: Record<string, string> = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await res.text();
  let json: any = null;
  try { json = raw ? JSON.parse(raw) : null; } catch { /* non-JSON */ }
  return { status: res.status, body: json, raw };
}

/** Books one night for SA on H1 and returns the approved booking id. checkIn is a YYYY-MM-DD date. */
async function approvedBooking(checkIn: string) {
  const checkOut = new Date(Date.parse(checkIn) + 86400000).toISOString().slice(0, 10);
  await pool.query("DELETE FROM inventory_daily WHERE rate_plan_id=$1", [RP1]);
  await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,5)", [RP1, checkIn]);
  const search = await call("POST", "/api/agency/searches",
    { checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [], roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"] }, tok.a);
  assert.equal(search.status, 200, search.raw);
  const hit = search.body.results.find((r: any) => r.hotel.id === H1 && r.board === "AI");
  assert.ok(hit, "search returns the hotel");
  const created = await call("POST", "/api/agency/bookings", {
    quoteId: hit.quoteId,
    guest: { firstName: "Ali", lastName: "Veli", adults: 2, children: 0, childAges: [], email: "ali@example.com", phone: "+90 555 111 22 33", nationality: "TR" },
    otherGuests: [{ firstName: "Ayşe", lastName: "Veli", type: "adult", nationality: "TR" }],
    operationNote: "S4.10 lateness test"
  }, tok.a, { "Idempotency-Key": randomUUID() });
  assert.equal(created.status, 201, created.raw);
  const bookingId = created.body.id;
  const approve = await call("PATCH", `/api/backoffice/bookings/${bookingId}/status`, { status: "approved" }, tok.admin);
  assert.equal(approve.status, 200, approve.raw);
  return bookingId;
}

/** Ledger view of one booking: entries with their lines. */
async function ledger(bookingId: string) {
  const entries = (await pool.query(
    `SELECT id, kind, reverses_id, description, currency FROM ledger_entries WHERE booking_id=$1 ORDER BY posted_at, id`,
    [bookingId])).rows;
  const lines = (await pool.query(
    `SELECT l.entry_id, l.party_kind, l.party_agency_id, l.debit::text, l.credit::text
       FROM ledger_lines l JOIN ledger_entries e ON e.id = l.entry_id WHERE e.booking_id=$1`, [bookingId])).rows;
  return { entries, lines };
}

/** Net (debit - credit) per party over the whole booking journal. */
function netPerParty(lines: any[]) {
  const net = new Map<string, number>();
  for (const l of lines) {
    const key = `${l.party_kind}:${l.party_agency_id ?? "platform"}`;
    net.set(key, (net.get(key) ?? 0) + Number(l.debit) - Number(l.credit));
  }
  return net;
}

function assertBalanced(entries: any[], lines: any[]) {
  for (const e of entries) {
    const of = lines.filter(l => l.entry_id === e.id);
    const debit = of.reduce((s, l) => s + Number(l.debit), 0);
    const credit = of.reduce((s, l) => s + Number(l.credit), 0);
    assert.equal(debit, credit, `entry ${e.kind} (${e.id}) must balance: ${debit} vs ${credit}`);
  }
}

const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  if (skip) return;
  server.close();
  await pool.end();
});

beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings,
    booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups,
    fx_rate_history, proforma_counters, ledger_entries, ledger_lines CASCADE`);
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'Master One','master',NULL),($2,'Master Two','master',NULL),($3,'Sub A','sub',$1),($4,'Sub B','sub',$1)",
    [M1, M2, SA, SB]);
  const pw = hashPassword("integration-password-1");
  for (const [name, role, agency] of [["admin", "system_admin", null], ["a", "sub_agency", SA], ["b", "sub_agency", SB]] as const)
    await pool.query("INSERT INTO users(email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4)", [`${name}@test.local`, pw, role, agency]);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Hotel One','Antalya','active')", [H1, M1]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES ($1,$2,'Double',2,2)", [R1, H1]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'AI','EUR',$3::jsonb,$4::jsonb)",
    [RP1, R1, JSON.stringify(POLICY), JSON.stringify(TERMS)]);
  await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES ($1,$2,$3,'percent',10)", [SA, H1, RP1]);
  for (const name of ["admin", "a", "b"]) {
    const r = await call("POST", "/api/auth/login", { email: `${name}@test.local`, password: "integration-password-1" });
    assert.equal(r.status, 200, `login ${name}: ${r.raw}`);
    tok[name] = r.body.token;
  }
});

// ------------------------------------------------------------------ 1. late cancellation
test("S4.10 cancel inside the penalty window: full reversal plus a separate penalty entry, net = penalty", { skip }, async () => {
  const checkIn = day(3); // freeUntilDays is 7 -> already inside the penalty window
  const bookingId = await approvedBooking(checkIn);
  const posted = await ledger(bookingId);
  assert.ok(posted.entries.length > 0, "approval posts the booking journal");

  const cancel = await call("PATCH", `/api/backoffice/bookings/${bookingId}/status`, { status: "cancelled", note: "S4.10 late cancel" }, tok.admin);
  assert.equal(cancel.status, 200, cancel.raw);

  const after = await ledger(bookingId);
  const kinds = after.entries.map(e => e.kind);
  assert.ok(after.entries.length >= posted.entries.length * 2 + 1, `expected reversal(s) and one penalty entry, got ${kinds.join(",")}`);

  const reversals = after.entries.filter(e => e.kind === "reversal");
  assert.equal(reversals.length, posted.entries.length, "every posted entry is reversed exactly once");
  for (const e of posted.entries) assert.ok(reversals.some(r => r.reverses_id === e.id), `entry ${e.id} is reversed`);

  const penalties = after.entries.filter(e => e.kind === "booking_cancel_penalty");
  assert.equal(penalties.length, 1, `exactly one penalty entry, got ${penalties.length} (${kinds.join(",")})`);

  // sell price of the booking (markup included) is the base of the 50% fee
  const sell = (await pool.query(
    `SELECT coalesce(sum(sell_price * rooms),0)::numeric AS s FROM booking_nights WHERE booking_id=$1`, [bookingId])).rows[0].s;
  const fee = Number(sell) * 0.5;
  const penaltyLines = after.lines.filter(l => l.entry_id === penalties[0].id);
  const charged = penaltyLines.reduce((s, l) => s + Number(l.debit), 0);
  assert.ok(Math.abs(charged - fee) < 0.01, `penalty debit ${charged} should be the 50% fee ${fee}`);

  // net effect of the whole journal = the penalty, not zero
  const net = netPerParty(after.lines);
  const totalNet = [...net.values()].reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(totalNet) < 0.01, `a journal nets to zero overall (debits = credits): ${totalNet}`);
  assert.ok([...net.values()].some(v => Math.abs(Math.abs(v) - fee) < 0.01), `one party carries the ${fee} penalty: ${JSON.stringify([...net])}`);
  assertBalanced(after.entries, after.lines);
});

// ------------------------------------------------------------------ 2. free cancellation
test("S4.10 cancel outside the penalty window: full refund only, no penalty entry", { skip }, async () => {
  const bookingId = await approvedBooking(day(30));
  const posted = await ledger(bookingId);
  assert.ok(posted.entries.length > 0);

  const cancel = await call("PATCH", `/api/backoffice/bookings/${bookingId}/status`, { status: "cancelled" }, tok.admin);
  assert.equal(cancel.status, 200, cancel.raw);

  const after = await ledger(bookingId);
  assert.equal(after.entries.filter(e => e.kind === "booking_cancel_penalty").length, 0, "no penalty outside the window");
  assert.equal(after.entries.filter(e => e.kind === "reversal").length, posted.entries.length, "everything is reversed");
  for (const value of netPerParty(after.lines).values()) assert.ok(Math.abs(value) < 0.01, `every party is back to zero, got ${value}`);
  assertBalanced(after.entries, after.lines);
});

// ------------------------------------------------------------------ 3. hotel-time-zone deadline
test("S4.10 the free-cancel deadline is local midnight in the hotel time zone, not UTC", { skip }, async () => {
  const checkIn = "2026-12-20"; // freeUntilDays 7 -> free until 2026-12-13 00:00 Europe/Istanbul = 2026-12-12T21:00Z
  const bookingId = await approvedBooking(checkIn);

  const justBefore = await call("GET", `/api/bookings/${bookingId}/cancel-quote?at=2026-12-12T20:59:00Z`, undefined, tok.a);
  assert.equal(justBefore.status, 200, justBefore.raw);
  assert.equal(Number(justBefore.body.fee), 0, "23:59 local on 12 Dec is still free");

  const justAfter = await call("GET", `/api/bookings/${bookingId}/cancel-quote?at=2026-12-12T21:01:00Z`, undefined, tok.a);
  assert.equal(justAfter.status, 200, justAfter.raw);
  assert.ok(Number(justAfter.body.fee) > 0, "00:01 local on 13 Dec is inside the window");

  // UTC midnight would have made 21:01Z free, so this proves the deadline is not computed in UTC
  const atUtcMidnight = await call("GET", `/api/bookings/${bookingId}/cancel-quote?at=2026-12-13T00:01:00Z`, undefined, tok.a);
  assert.ok(Number(atUtcMidnight.body.fee) > 0);
  assert.equal(atUtcMidnight.body.deadline, "2026-12-13T00:00:00+03:00", "the quote reports the local deadline");
});

// ------------------------------------------------------------------ 4. tenant scope
test("S4.10 cancel-quote is tenant scoped: another agency gets 404, never the fee", { skip }, async () => {
  const bookingId = await approvedBooking(day(3));
  const mine = await call("GET", `/api/bookings/${bookingId}/cancel-quote`, undefined, tok.a);
  assert.equal(mine.status, 200, mine.raw);
  const other = await call("GET", `/api/bookings/${bookingId}/cancel-quote`, undefined, tok.b);
  assert.equal(other.status, 404, other.raw);
  assert.equal(other.body?.fee, undefined, "no fee leaks to a foreign tenant");
});
