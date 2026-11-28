// TRF-CANCEL-1 (S1.27 §6, S1.23; S1-261 cancellation, S1-266 cancelled job).
// A sold transfer is cancelled under the uploader's condition snapshotted at sale: the shared booking
// journal is reversed and, when the transfer is already inside the penalty window, one
// `booking_cancel_penalty` entry charges the fee. The operations job follows the cancellation.
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "trf-cancel-secret-at-least-32-bytes";

let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;

async function call(method: string, path: string, token: string, body?: object) {
  const r = await fetch(base + path, {
    method,
    headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const type = r.headers.get("content-type") ?? "";
  return { status: r.status, body: type.includes("json") ? await r.json() as any : await r.text() };
}

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword, issueSession } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0); base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });

let dmcA: string, subA: string, dmcB: string;
let tSub: string, tMasterB: string, tDmcA: string;

const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** Ledger view of one booking: entries with their lines. */
async function ledger(bookingId: string) {
  const entries = (await pool.query(
    "SELECT id, kind FROM ledger_entries WHERE booking_id=$1 ORDER BY posted_at, id", [bookingId])).rows;
  const lines = (await pool.query(
    `SELECT l.entry_id, l.party_kind, l.party_agency_id, l.debit::text, l.credit::text
       FROM ledger_lines l JOIN ledger_entries e ON e.id = l.entry_id WHERE e.booking_id=$1`, [bookingId])).rows;
  return { entries, lines };
}

/** Net (debit - credit) of one party over the whole booking journal. */
function netOf(lines: any[], kind: string, agencyId: string) {
  return lines.filter(l => l.party_kind === kind && l.party_agency_id === agencyId)
    .reduce((s, l) => s + Number(l.debit) - Number(l.credit), 0);
}

interface Sale {
  bookingId: string;
  cancellationType: "no_show" | "cancellable" | "partially_cancellable";
  policy: Record<string, unknown>;
  transferDate?: string;
}

/** A sold, approved transfer of the sub-agency with the shared journal already posted for it. */
async function seedSale(sale: Sale) {
  const contractId = randomUUID(), productId = randomUUID(), bookingId = sale.bookingId || randomUUID();
  const transferDate = sale.transferDate ?? day(10);
  await pool.query(`INSERT INTO transfer_contracts(id, owner_agency_id, code, name, currency, cancellation_type, cancellation_policy)
    VALUES ($1,$2,$3,'AYT contract','EUR',$4,$5::jsonb)`,
    [contractId, dmcA, "TR-" + randomUUID().slice(0, 8).toUpperCase(), sale.cancellationType, JSON.stringify(sale.policy)]);
  await pool.query(`INSERT INTO transfer_products(id, transfer_contract_id, from_point, to_point, vehicle_type, capacity,
      price_minor, valid_from, valid_to, status)
    VALUES ($1,$2,'Belek Resort','AYT','VIP Van',6,4500,'2026-01-01','2027-12-31','active')`, [productId, contractId]);
  await pool.query(`INSERT INTO bookings(id, booking_no, agency_id, kind, total, currency, status, room_count,
      guest_first_name, guest_last_name)
    VALUES ($1,'TR-' || $3,$2,'transfer',45.00,'EUR','approved',1,'Ayse','Yilmaz')`,
    [bookingId, subA, randomUUID().slice(0, 8)]);
  await pool.query(`INSERT INTO transfer_bookings(booking_id, transfer_product_id, transfer_contract_id, direction,
      transfer_date, from_point, to_point, vehicle_type, service_class, pax_adult, cancellation_type,
      cancellation_policy, flight_number, flight_at)
    VALUES ($1,$2,$3,'departure',$4::date,'Belek Resort','AYT','VIP Van','private',2,$5,$6::jsonb,'TK2408',$7)`,
    [bookingId, productId, contractId, transferDate, sale.cancellationType, JSON.stringify(sale.policy),
      transferDate + "T08:00:00Z"]);
  // The shared booking journal as the sale posts it: the sub-agency owes the DMC the sale price.
  await pool.query(`WITH e AS (
      INSERT INTO ledger_entries(book_owner_id, booking_id, kind, currency, description)
      VALUES ($1,$2,'booking','EUR','Sale ' || $3) RETURNING id)
    INSERT INTO ledger_lines(entry_id, party_kind, party_agency_id, debit, credit)
    SELECT id, 'sub', $4, 45.00, 0 FROM e
    UNION ALL SELECT id, 'dmc', $1, 0, 45.00 FROM e`,
    [dmcA, bookingId, bookingId.slice(0, 8), subA]);
  return { bookingId, contractId, productId };
}

beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE transfer_job_status_history, transfer_ops_jobs, transfer_bookings, transfer_products,
    transfer_contracts, bookings, booking_status_history, agencies, users, ledger_entries, ledger_lines, audit_logs CASCADE`);
  dmcA = randomUUID(); subA = randomUUID(); dmcB = randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'Cancel Alpha','master',NULL),($2,'Cancel Sub','sub',$1),($3,'Cancel Bravo','master',NULL)",
    [dmcA, subA, dmcB]);
  const pw = hashPassword("integration-password-1");
  const mkUser = async (email: string, role: string, agency: string | null) => {
    const uid = randomUUID();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)",
      [uid, email, pw, role, agency]);
    return issueSession({ sub: uid, role, agencyId: agency, ver: 0 }, process.env.SESSION_SECRET!);
  };
  tSub = await mkUser("trf-cancel-sub@test.local", "sub_agency", subA);
  tMasterB = await mkUser("trf-cancel-bravo@test.local", "master_agency", dmcB);
  tDmcA = await mkUser("trf-cancel-alpha@test.local", "master_agency", dmcA);
});

// S1-261c: a no-show upload is not refundable; the shared journal is reversed in full and the fee, equal
// to the whole sale price, is posted once. Every party's net position then equals the fee.
test("S1-261c a no-show transfer is cancelled for the full price and the reverse leaves only the fee", { skip }, async () => {
  const { bookingId } = await seedSale({
    cancellationType: "no_show",
    policy: { freeUntilDays: 0, penaltyType: "percent", penaltyValue: 100 }
  });
  const r = await call("POST", `/api/transfer/bookings/${bookingId}/cancel`, tSub, {});
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.status, "cancelled");
  assert.equal(r.body.previousStatus, "approved");
  assert.equal(r.body.currency, "EUR");
  assert.equal(Number(r.body.fee), 45);

  const { entries, lines } = await ledger(bookingId);
  const kinds = entries.map((e: any) => e.kind);
  assert.ok(kinds.includes("reversal"), "the approved sale is reversed");
  assert.equal(kinds.filter((k: string) => k === "booking_cancel_penalty").length, 1, "one penalty entry");
  assert.equal(netOf(lines, "sub", subA), 45, "the sub-agency's net position is the fee");
  assert.equal(netOf(lines, "dmc", dmcA), -45, "the DMC's net position is the fee");
});

// S1-261d: cancelling before the uploader's free deadline costs nothing.
test("S1-261d a transfer cancelled before its free deadline pays no fee", { skip }, async () => {
  const { bookingId } = await seedSale({
    cancellationType: "cancellable",
    policy: { freeUntilDays: 3, penaltyType: "percent", penaltyValue: 50 },
    transferDate: day(10)
  });
  const r = await call("POST", `/api/transfer/bookings/${bookingId}/cancel`, tSub, {});
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(Number(r.body.fee), 0);
  const { entries, lines } = await ledger(bookingId);
  assert.deepEqual(entries.map((e: any) => e.kind).sort(), ["booking", "reversal"]);
  assert.equal(netOf(lines, "sub", subA), 0);
  assert.equal(netOf(lines, "dmc", dmcA), 0);
});

// S1-261e: another tenant's transfer is a missing booking, never a fee.
test("S1-261e another agency's transfer cancels as not found and stays approved", { skip }, async () => {
  const { bookingId } = await seedSale({
    cancellationType: "no_show",
    policy: { freeUntilDays: 0, penaltyType: "percent", penaltyValue: 100 }
  });
  const r = await call("POST", `/api/transfer/bookings/${bookingId}/cancel`, tMasterB, {});
  assert.equal(r.status, 404, JSON.stringify(r.body));
  assert.equal(r.body.error, "BOOKING_NOT_FOUND");
  const row = (await pool.query("SELECT status FROM bookings WHERE id=$1", [bookingId])).rows[0];
  assert.equal(row.status, "approved");
  const { entries } = await ledger(bookingId);
  assert.deepEqual(entries.map((e: any) => e.kind), ["booking"]);
});

// S1-261f: a `nights` penalty on a transfer is pinned to the equivalent percent of the sell price (migration
// 158). A transfer has no room-nights to price, so the rule is explicit rather than a silent conversion.
test("S1-261f a nights penalty on a transfer is charged as percent of the sell price", { skip }, async () => {
  const { bookingId } = await seedSale({
    cancellationType: "cancellable",
    policy: { freeUntilDays: 0, penaltyType: "nights", penaltyValue: 50 },
    transferDate: day(-10)
  });
  const r = await call("POST", `/api/transfer/bookings/${bookingId}/cancel`, tSub, {});
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.penaltyType, "nights");
  assert.equal(Number(r.body.fee), 22.5);
  const { entries } = await ledger(bookingId);
  assert.equal(entries.filter((e: any) => e.kind === "booking_cancel_penalty").length, 1);
});

// S1-261g: the caller cannot choose the cancellation moment. A past/future `at` is ignored; server time decides,
// so the quoted fee equals the one the ledger trigger posts.
test("S1-261g a caller-supplied cancellation time is ignored; the quoted fee matches the posted fee", { skip }, async () => {
  const { bookingId } = await seedSale({
    cancellationType: "cancellable",
    policy: { freeUntilDays: 3, penaltyType: "percent", penaltyValue: 50 },
    transferDate: day(10)
  });
  const at = new Date(Date.now() + 20 * 86400000).toISOString();
  const r = await call("POST", `/api/transfer/bookings/${bookingId}/cancel`, tSub, { at });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(Number(r.body.fee), 0, "inside the uploader's free window at server time");
  const { entries } = await ledger(bookingId);
  assert.deepEqual(entries.map((e: any) => e.kind).sort(), ["booking", "reversal"]);
});

// S1-261h: only the booking's own agency may cancel. A DMC cancelling its sub-agency's booking sees a missing
// booking, not a fee.
test("S1-261h a DMC cancelling its sub-agency's transfer gets 404 and nothing changes", { skip }, async () => {
  const { bookingId } = await seedSale({
    cancellationType: "no_show",
    policy: { freeUntilDays: 0, penaltyType: "percent", penaltyValue: 100 }
  });
  const r = await call("POST", `/api/transfer/bookings/${bookingId}/cancel`, tDmcA, {});
  assert.equal(r.status, 404, JSON.stringify(r.body));
  assert.equal(r.body.error, "BOOKING_NOT_FOUND");
  const row = (await pool.query("SELECT status FROM bookings WHERE id=$1", [bookingId])).rows[0];
  assert.equal(row.status, "approved");
});

// S1-261i: a transfer with no quote row is refused, never answered as a free cancellation.
test("S1-261i a transfer with no cancellation quote is refused with 409 CANCEL_QUOTE_MISSING", { skip }, async () => {
  const bookingId = randomUUID();
  await pool.query(`INSERT INTO bookings(id, booking_no, agency_id, kind, total, currency, status, room_count,
      guest_first_name, guest_last_name)
    VALUES ($1,'TR-' || $2,$3,'transfer',45.00,'EUR','approved',1,'No','Quote')`,
    [bookingId, randomUUID().slice(0, 8), subA]);
  const r = await call("POST", `/api/transfer/bookings/${bookingId}/cancel`, tSub, {});
  assert.equal(r.status, 409, JSON.stringify(r.body));
  assert.equal(r.body.error, "CANCEL_QUOTE_MISSING");
  const row = (await pool.query("SELECT status FROM bookings WHERE id=$1", [bookingId])).rows[0];
  assert.equal(row.status, "approved");
});

// S1-266e: a job completed after the route's first read must not leave a cancelled booking on a completed job.
test("S1-266e a concurrent completion blocks the cancellation with 409", { skip }, async () => {
  const { bookingId } = await seedSale({
    cancellationType: "cancellable",
    policy: { freeUntilDays: 3, penaltyType: "percent", penaltyValue: 50 }
  });
  const other = await pool.connect();
  try {
    await other.query("BEGIN");
    await other.query("SELECT 1 FROM transfer_ops_jobs WHERE transfer_booking_id=$1 FOR UPDATE", [bookingId]);
    const pending = call("POST", `/api/transfer/bookings/${bookingId}/cancel`, tSub, {});
    await sleep(300);
    await other.query("UPDATE transfer_ops_jobs SET status='completed' WHERE transfer_booking_id=$1", [bookingId]);
    await other.query("COMMIT");
    const r = await pending;
    assert.equal(r.status, 409, JSON.stringify(r.body));
    assert.equal(r.body.error, "CANCEL_NOT_ALLOWED");
    const booking = (await pool.query("SELECT status FROM bookings WHERE id=$1", [bookingId])).rows[0];
    assert.equal(booking.status, "approved");
    const job = (await pool.query("SELECT status FROM transfer_ops_jobs WHERE transfer_booking_id=$1", [bookingId])).rows[0];
    assert.equal(job.status, "completed");
  } finally {
    other.release();
  }
});

// S1-266d: the operations job follows the cancellation and records why; a performed job cannot be cancelled.
test("S1-266d cancelling closes the operations job with history; a completed job is refused", { skip }, async () => {
  const { bookingId } = await seedSale({
    cancellationType: "cancellable",
    policy: { freeUntilDays: 3, penaltyType: "percent", penaltyValue: 50 }
  });
  const job = (await pool.query("SELECT id, status FROM transfer_ops_jobs WHERE transfer_booking_id=$1", [bookingId])).rows[0];
  assert.equal(job.status, "planned");

  const r = await call("POST", `/api/transfer/bookings/${bookingId}/cancel`, tSub, { note: "Guest cancelled" });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const after = (await pool.query("SELECT status FROM transfer_ops_jobs WHERE id=$1", [job.id])).rows[0];
  assert.equal(after.status, "cancelled");
  const history = (await pool.query(
    "SELECT from_status, to_status, note FROM transfer_job_status_history WHERE job_id=$1 ORDER BY id", [job.id])).rows;
  assert.deepEqual(history.map((h: any) => [h.from_status, h.to_status]), [["planned", "cancelled"]]);

  const second = await seedSale({
    cancellationType: "cancellable",
    policy: { freeUntilDays: 3, penaltyType: "percent", penaltyValue: 50 }
  });
  await pool.query("UPDATE transfer_ops_jobs SET status='completed' WHERE transfer_booking_id=$1", [second.bookingId]);
  const refused = await call("POST", `/api/transfer/bookings/${second.bookingId}/cancel`, tSub, {});
  assert.equal(refused.status, 409, JSON.stringify(refused.body));
  assert.equal(refused.body.error, "CANCEL_NOT_ALLOWED");
  const still = (await pool.query("SELECT status FROM bookings WHERE id=$1", [second.bookingId])).rows[0];
  assert.equal(still.status, "approved");
});
