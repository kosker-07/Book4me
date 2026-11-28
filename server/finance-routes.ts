// Finance ledger, read side. Postings happen in the database (migration 050) when a booking is approved or reversed.
// Platform roles read the operator book or any DMC's book. A DMC reads its own book in full and, from the operator
// book, only its own lines — never the counterpart DMC or BED4BOOK's margin. Sub-agencies have no access.
import { Router } from "express";
import type { PoolClient } from "pg";
import { pool, withTransaction } from "./db";
import { audit, AuthedRequest, httpError, isPlatformWide } from "./http";
import { h, managers } from "./admin-routes";
import { isCalendarDate, UUID_RE } from "./validation";
import { assertExportSize, exportFilters, exportFormat, exportRowCap, exportRows } from "./export";

export const financeRouter = Router();

interface Scope { book: string | null; onlyParty: string | null }
async function scopeOf(req: AuthedRequest): Promise<Scope> {
  const q = typeof req.query.book === "string" ? req.query.book : "";
  if (isPlatformWide(req.auth!.role)) {
    if (!q || q === "operator") return { book: null, onlyParty: null };
    if (!UUID_RE.test(q) || !(await pool.query("SELECT 1 FROM agencies WHERE id = $1 AND type = 'master'", [q])).rowCount) throw httpError(404, "NOT_FOUND");
    return { book: q, onlyParty: null };
  }
  const own = req.auth!.agencyId!;
  if (!q || q === "own") return { book: own, onlyParty: null };
  if (q === "operator") return { book: null, onlyParty: own };
  throw httpError(404, "NOT_FOUND");   // another DMC's book answers like a missing one
}
function dates(req: AuthedRequest) {
  const from = typeof req.query.from === "string" && req.query.from ? req.query.from : null;
  const to = typeof req.query.to === "string" && req.query.to ? req.query.to : null;
  if ((from && !isCalendarDate(from)) || (to && !isCalendarDate(to)) || (from && to && to < from)) throw httpError(400, "INVALID_DATE_RANGE");
  return { from, to };
}
const PARTY = `CASE WHEN l.party_kind = 'platform_revenue' THEN 'BED4BOOK revenue' ELSE pa.name END`;

const LEDGER_EXPORT_COLUMNS = ["entry_id", "kind", "reverses_id", "description", "currency", "posted_at", "booking_no", "party_kind", "party_agency_id", "party_name", "debit", "credit"];

financeRouter.get("/api/finance/ledger", ...managers, h(async (req, res) => {
  const q = req.query as Record<string, unknown>, format = exportFormat(q);
  const s = await scopeOf(req), d = dates(req);
  const rows = (await pool.query(
    `SELECT e.id AS entry_id, e.kind, e.reverses_id, e.description, e.currency, e.posted_at, b.booking_no,
            l.party_kind, l.party_agency_id, ${PARTY} AS party_name, round(l.debit, cur.minor_units)::text AS debit, round(l.credit, cur.minor_units)::text AS credit
       FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id JOIN currencies cur ON cur.code = e.currency
       LEFT JOIN agencies pa ON pa.id = l.party_agency_id LEFT JOIN bookings b ON b.id = e.booking_id
      WHERE e.book_owner_id IS NOT DISTINCT FROM $1 AND ($2::uuid IS NULL OR l.party_agency_id = $2)
        AND ($3::date IS NULL OR e.posted_at >= $3::date) AND ($4::date IS NULL OR e.posted_at < $4::date + 1)
      ORDER BY e.posted_at, e.id, l.id LIMIT ${format ? exportRowCap() + 1 : exportRowCap()}`, [s.book, s.onlyParty, d.from, d.to])).rows;
  if (format) {
    assertExportSize(rows);
    return exportRows(req, res, { name: "ledger", columns: LEDGER_EXPORT_COLUMNS,
      rows: rows.map(r => ({ ...r, currency: String(r.currency).trim() })), format, filters: exportFilters(q) });
  }
  const entries: any[] = [];
  for (const r of rows) {
    let e = entries[entries.length - 1];
    if (!e || e.id !== r.entry_id) entries.push(e = { id: r.entry_id, kind: r.kind, reversesId: r.reverses_id, description: r.description,
      currency: String(r.currency).trim(), postedAt: r.posted_at, bookingNo: r.booking_no, lines: [] });
    e.lines.push({ partyKind: r.party_kind, partyId: r.party_agency_id, party: r.party_name, debit: r.debit, credit: r.credit });
  }
  res.json({ book: s.book ?? "operator", entries });
}));

const BALANCE_EXPORT_COLUMNS = ["party_kind", "party_agency_id", "party_name", "currency", "debit", "credit", "balance"];

financeRouter.get("/api/finance/balances", ...managers, h(async (req, res) => {
  const q = req.query as Record<string, unknown>, format = exportFormat(q);
  const s = await scopeOf(req);
  const rows = (await pool.query(
    `SELECT l.party_kind, l.party_agency_id, ${PARTY} AS party_name, e.currency,
            round(sum(l.debit), cur.minor_units)::text AS debit, round(sum(l.credit), cur.minor_units)::text AS credit,
            round(sum(l.debit) - sum(l.credit), cur.minor_units)::text AS balance
       FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id JOIN currencies cur ON cur.code = e.currency LEFT JOIN agencies pa ON pa.id = l.party_agency_id
      WHERE e.book_owner_id IS NOT DISTINCT FROM $1 AND ($2::uuid IS NULL OR l.party_agency_id = $2)
      GROUP BY l.party_kind, l.party_agency_id, pa.name, e.currency, cur.minor_units ORDER BY party_name, e.currency${format ? ` LIMIT ${exportRowCap() + 1}` : ""}`, [s.book, s.onlyParty])).rows;
  const items = rows.map(r => ({ ...r, currency: String(r.currency).trim() }));
  if (format) return exportRows(req, res, { name: "balances", columns: BALANCE_EXPORT_COLUMNS, rows: items, format, filters: exportFilters(q) });
  res.json({ book: s.book ?? "operator", items });
}));

// ---------------------------------------------------------------------------------------------
// FIN-PAY-1 (S1.9 / S1-104..107): collections and pay-outs. A payment posts one balanced entry
// and never edits it; a wrong payment is reversed. Money out on the operator book above the
// owner-set threshold waits in approval_queue and only the owner can approve it (S1-189).
// ---------------------------------------------------------------------------------------------
const PAYMENT_COLUMNS = `p.id, p.book_owner_id AS "bookOwnerId", p.party_agency_id AS "partyId", p.direction,
  round(p.amount, cur.minor_units)::text AS amount, p.currency, p.method, p.reference, p.prepayment, p.state,
  p.entry_id AS "entryId", p.reversal_entry_id AS "reversalEntryId", p.approval_id AS "approvalId",
  p.created_at AS "createdAt", pa.name AS party`;
const AMOUNT_RE = /^\d{1,12}(?:\.(\d{1,6}))?$/;

/** Money carries at most the currency's minor units: JPY has 0 decimals, KWD has 3, most have 2. */
const parseAmount = (v: unknown, minorUnits: number): string => {
  const s = typeof v === "number" ? String(v) : typeof v === "string" ? v.trim() : "";
  const match = AMOUNT_RE.exec(s);
  if (!match || Number(s) <= 0 || (match[1]?.length ?? 0) > minorUnits) throw httpError(400, "INVALID_AMOUNT");
  return s;
};

/** The book and party a payment may touch. A foreign or missing id answers exactly like a missing one. */
async function paymentScope(req: AuthedRequest, rawBook: unknown, partyId: unknown) {
  if (typeof partyId !== "string" || !UUID_RE.test(partyId)) throw httpError(404, "NOT_FOUND");
  const platform = isPlatformWide(req.auth!.role);
  const requested = rawBook === undefined || rawBook === null || rawBook === "" ? "own" : rawBook;
  if (requested !== "own") throw httpError(404, "NOT_FOUND");   // no cross-book writes
  const book = platform ? null : req.auth!.agencyId!;
  const party = (await pool.query("SELECT id, name, type, parent_agency_id FROM agencies WHERE id = $1", [partyId])).rows[0];
  const allowed = book === null
    ? party?.type === "master"
    : party?.type === "sub" && party.parent_agency_id === book;
  if (!allowed) throw httpError(404, "NOT_FOUND");
  return { book, party };
}

/** Debit minus credit for one party in one book and currency. Positive = the party owes the book. */
async function openBalance(client: { query: (...a: any[]) => Promise<any> }, book: string | null, partyId: string, currency: string) {
  const row = (await client.query(
    `SELECT coalesce(sum(l.debit - l.credit), 0)::text AS balance FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id
      WHERE e.book_owner_id IS NOT DISTINCT FROM $1 AND l.party_agency_id = $2 AND e.currency = $3`, [book, partyId, currency])).rows[0];
  return Number(row.balance);
}

/** Amount in EUR for the approval threshold. No rate means "treat as above" (never move money out unchecked). */
async function amountEur(client: { query: (...a: any[]) => Promise<any> }, amount: string, currency: string) {
  const rate = (await client.query("SELECT eur_per_unit::text AS r FROM fx_rates WHERE currency = $1", [currency])).rows[0];
  return rate ? Number(amount) * Number(rate.r) : null;
}

const paymentFields = (p: any) => ({ id: p.id, book: p.bookOwnerId ?? "operator", partyId: p.partyId, party: p.party ?? undefined,
  direction: p.direction, amount: p.amount, currency: p.currency, method: p.method, reference: p.reference,
  prepayment: p.prepayment, state: p.state, entryId: p.entryId, reversalEntryId: p.reversalEntryId,
  approvalId: p.approvalId, createdAt: p.createdAt });

/** Posts the balanced entry of a payment. Caller owns the transaction. */
async function postPaymentEntry(client: any, p: { id: string; book: string | null; partyId: string; direction: string;
  amount: string; currency: string }, description: string) {
  const entry = (await client.query(
    `INSERT INTO ledger_entries(book_owner_id, kind, currency, description, payment_id) VALUES ($1,'payment',$2,$3,$4) RETURNING id`,
    [p.book, p.currency, description, p.id])).rows[0].id;
  if (p.direction === "in") {
    await client.query("INSERT INTO ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES ($1,'cash',NULL,$2,0)", [entry, p.amount]);
    await client.query("INSERT INTO ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES ($1,$2,$3,0,$4)", [entry, p.book === null ? "dmc" : "sub", p.partyId, p.amount]);
  } else {
    await client.query("INSERT INTO ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES ($1,$2,$3,$4,0)", [entry, p.book === null ? "dmc" : "sub", p.partyId, p.amount]);
    await client.query("INSERT INTO ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES ($1,'cash',NULL,0,$2)", [entry, p.amount]);
  }
  return entry as string;
}

const MAX_SERIALIZATION_RETRIES = 2;
/**
 * A balance check followed by an insert is read-then-write. SERIALIZABLE makes two of them
 * conflict; the loser retries on SQLSTATE 40001 and then re-reads the committed balance.
 */
async function withSerializableRetry<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const run = () => withTransaction(async client => {
    await client.query("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE");
    return work(client);
  });
  for (let attempt = 0; ; attempt++) {
    try { return await run(); }
    catch (error) {
      if ((error as { code?: string }).code !== "40001" || attempt >= MAX_SERIALIZATION_RETRIES) throw error;
    }
  }
}

financeRouter.post("/api/finance/payments", ...managers, h(async (req, res) => {
  const body = req.body || {};
  const { book, party } = await paymentScope(req, body.book, body.partyId);
  const direction = body.direction;
  if (direction !== "in" && direction !== "out") throw httpError(400, "INVALID_DIRECTION");
  const currency = typeof body.currency === "string" ? body.currency.trim().toUpperCase() : "";
  if (!/^[A-Z]{3}$/.test(currency)) throw httpError(400, "INVALID_CURRENCY");
  const prepayment = body.prepayment === true;
  const method = body.method === undefined || body.method === null ? null : body.method;
  if (method !== null && !["transfer", "cash", "card"].includes(method)) throw httpError(400, "INVALID_METHOD");
  const reference = body.reference === undefined || body.reference === null ? null : String(body.reference).trim().slice(0, 200);

  const result = await withSerializableRetry(async client => {
    const cur = (await client.query("SELECT minor_units FROM currencies WHERE code = $1", [currency])).rows[0];
    if (!cur) throw httpError(400, "INVALID_CURRENCY");
    const amount = parseAmount(body.amount, cur.minor_units);
    const balance = await openBalance(client, book, party.id, currency);
    const available = direction === "in" ? Math.max(balance, 0) : Math.max(-balance, 0);
    if (!prepayment && Number(amount) > available + 1e-9) throw httpError(409, "PAYMENT_EXCEEDS_BALANCE");

    const needsApproval = direction === "out" && book === null && await (async () => {
      const threshold = Number((await client.query("SELECT payout_approval_threshold_eur::text AS t FROM platform_settings WHERE id = 1")).rows[0]?.t ?? 0);
      const eur = await amountEur(client, amount, currency);
      return eur === null || eur > threshold;
    })();

    const payment = (await client.query(
      `INSERT INTO payments(book_owner_id, party_agency_id, direction, amount, currency, method, reference, prepayment, state, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [book, party.id, direction, amount, currency, method, reference, prepayment, needsApproval ? "pending_approval" : "posted", req.auth!.sub])).rows[0];
    const description = `${direction === "in" ? "Collection" : "Pay-out"} ${party.name}${reference ? " (" + reference + ")" : ""}`;
    if (needsApproval) {
      const approval = (await client.query(
        `INSERT INTO approval_queue(agent_id, tenant_id, action, payload, summary, risk, amount_eur, owner_only)
         VALUES ('finance', $1, 'payment.payout', $2::jsonb, $3, 'high', $4, true) RETURNING id`,
        [book, JSON.stringify({ paymentId: payment.id, partyId: party.id, direction, amount, currency }), `Pay-out ${amount} ${currency} to ${party.name}`, await amountEur(client, amount, currency)])).rows[0];
      await client.query("UPDATE payments SET approval_id = $1 WHERE id = $2", [approval.id, payment.id]);
      await audit(client, req.auth!.sub, book, "finance.payment.pending_approval", "payment", payment.id, { after: { partyId: party.id, direction, amount, currency, approvalId: approval.id } });
      return { pending: true, id: payment.id, approvalId: approval.id };
    }
    const entry = await postPaymentEntry(client, { id: payment.id, book, partyId: party.id, direction, amount, currency }, description);
    await client.query("UPDATE payments SET entry_id = $1 WHERE id = $2", [entry, payment.id]);
    await audit(client, req.auth!.sub, book, "finance.payment.created", "payment", payment.id, { after: { partyId: party.id, direction, amount, currency } });
    return { pending: false, id: payment.id };
  });

  if (result.pending) { res.status(202).json({ id: result.id, state: "pending_approval", approvalId: result.approvalId }); return; }
  const row = (await pool.query(`SELECT ${PAYMENT_COLUMNS} FROM payments p JOIN currencies cur ON cur.code = p.currency LEFT JOIN agencies pa ON pa.id = p.party_agency_id WHERE p.id = $1`, [result.id])).rows[0];
  res.status(201).json(paymentFields(row));
}));

financeRouter.post("/api/finance/payments/:id/approve", ...managers, h(async (req, res) => {
  if (req.auth!.role !== "system_admin") throw httpError(403, "FORBIDDEN");
  if (!UUID_RE.test(String(req.params.id))) throw httpError(404, "NOT_FOUND");
  const outcome = await withSerializableRetry(async client => {
    const p = (await client.query("SELECT * FROM payments WHERE id = $1", [req.params.id])).rows[0];
    if (!p) throw httpError(404, "NOT_FOUND");
    if (p.state !== "pending_approval") throw httpError(409, "NOT_PENDING_APPROVAL");
    const approval = (await client.query("SELECT id, expires_at <= now() AS expired FROM approval_queue WHERE id = $1 AND state = 'pending' AND owner_only", [p.approval_id])).rows[0];
    if (!approval) throw httpError(409, "APPROVAL_NOT_PENDING");
    if (approval.expired) {
      // The owner's window closed. Close the payment too, in this transaction, or it waits forever.
      await client.query("UPDATE approval_queue SET state = 'expired', decided_at = now() WHERE id = $1 AND state = 'pending'", [p.approval_id]);
      await client.query("UPDATE payments SET state = 'rejected', decided_by = $2, decided_at = now() WHERE id = $1 AND state = 'pending_approval'", [p.id, req.auth!.sub]);
      await audit(client, req.auth!.sub, p.book_owner_id, "finance.payment.rejected", "payment", p.id, { after: { reason: "expired" } });
      return { expired: true as const };
    }
    // The open balance was checked when the payment was created; it can move before the owner approves.
    if (!p.prepayment) {
      const balance = await openBalance(client, p.book_owner_id, p.party_agency_id, p.currency);
      const available = p.direction === "in" ? Math.max(balance, 0) : Math.max(-balance, 0);
      if (Number(p.amount) > available + 1e-9) throw httpError(409, "PAYMENT_EXCEEDS_BALANCE");
    }
    // Claim the approval with one conditional transition: of two concurrent approvals only one
    // updates the row, and only that one posts the entry. No explicit lock is needed.
    const claimed = await client.query(
      "UPDATE approval_queue SET state = 'approved', decided_at = now(), result = $1 WHERE id = $2 AND state = 'pending' AND expires_at > now()",
      [`payment ${p.id} posted`, p.approval_id]);
    if (!claimed.rowCount) {
      const still = (await client.query("SELECT expires_at <= now() AS expired FROM approval_queue WHERE id = $1", [p.approval_id])).rows[0];
      if (!still?.expired) throw httpError(409, "APPROVAL_NOT_PENDING");
      await client.query("UPDATE approval_queue SET state = 'expired', decided_at = now() WHERE id = $1 AND state = 'pending'", [p.approval_id]);
      await client.query("UPDATE payments SET state = 'rejected', decided_by = $2, decided_at = now() WHERE id = $1 AND state = 'pending_approval'", [p.id, req.auth!.sub]);
      await audit(client, req.auth!.sub, p.book_owner_id, "finance.payment.rejected", "payment", p.id, { after: { reason: "expired" } });
      return { expired: true as const };
    }
    const entry = await postPaymentEntry(client, { id: p.id, book: p.book_owner_id, partyId: p.party_agency_id, direction: p.direction,
      amount: String(p.amount), currency: p.currency }, `Pay-out ${p.reference ? "(" + p.reference + ") " : ""}approved`);
    const posted = await client.query("UPDATE payments SET state = 'posted', entry_id = $1, decided_by = $2, decided_at = now() WHERE id = $3 AND state = 'pending_approval'", [entry, req.auth!.sub, p.id]);
    if (posted.rowCount !== 1) throw httpError(409, "NOT_PENDING_APPROVAL");
    await audit(client, req.auth!.sub, null, "finance.payment.approved", "payment", p.id, { after: { entryId: entry } });
    return { expired: false as const, row: (await client.query(`SELECT ${PAYMENT_COLUMNS} FROM payments p JOIN currencies cur ON cur.code = p.currency LEFT JOIN agencies pa ON pa.id = p.party_agency_id WHERE p.id = $1`, [p.id])).rows[0] };
  });
  if (outcome.expired) throw httpError(409, "APPROVAL_EXPIRED");
  res.json(paymentFields(outcome.row!));
}));

financeRouter.post("/api/finance/payments/:id/reverse", ...managers, h(async (req, res) => {
  if (!UUID_RE.test(String(req.params.id))) throw httpError(404, "NOT_FOUND");
  const reason = typeof req.body?.reason === "string" && req.body.reason.trim() ? req.body.reason.trim().slice(0, 200) : "correction";
  const s = await scopeOf(req);
  // A DMC may reverse only on its own book. scopeOf() lets a DMC read the operator book, but a
  // write there would reverse the operator's payment: answer like a missing one.
  if (!isPlatformWide(req.auth!.role) && s.book === null) throw httpError(404, "NOT_FOUND");
  const row = await withTransaction(async client => {
    const p = (await client.query("SELECT * FROM payments WHERE id = $1 AND book_owner_id IS NOT DISTINCT FROM $2", [req.params.id, s.book])).rows[0];
    if (!p || (s.onlyParty && p.party_agency_id !== s.onlyParty)) throw httpError(404, "NOT_FOUND");
    if (p.state === "pending_approval" || p.state === "rejected") throw httpError(409, "NOT_POSTED");
    if (p.state === "reversed") throw httpError(409, "ALREADY_REVERSED");
    const original = (await client.query("SELECT * FROM ledger_entries WHERE id = $1", [p.entry_id])).rows[0];
    const reversal = (await client.query(
      `INSERT INTO ledger_entries(book_owner_id, kind, reverses_id, currency, description, payment_id)
       VALUES ($1,'reversal',$2,$3,$4,$5) RETURNING id`, [p.book_owner_id, p.entry_id, p.currency, `Reversal (${reason}): ${original.description}`, p.id])).rows[0].id;
    await client.query(
      `INSERT INTO ledger_lines(entry_id, party_kind, party_agency_id, debit, credit)
       SELECT $1, party_kind, party_agency_id, credit, debit FROM ledger_lines WHERE entry_id = $2`, [reversal, p.entry_id]);
    // The conditional transition is the gate: of two concurrent reversals only one flips the row,
    // the other rolls back its mirror entry. No explicit lock is needed.
    const reverted = await client.query("UPDATE payments SET state = 'reversed', reversal_entry_id = $1, decided_by = $2, decided_at = now() WHERE id = $3 AND state = 'posted'", [reversal, req.auth!.sub, p.id]);
    if (reverted.rowCount !== 1) throw httpError(409, "ALREADY_REVERSED");
    await audit(client, req.auth!.sub, p.book_owner_id, "finance.payment.reversed", "payment", p.id, { after: { reversalEntryId: reversal, reason } });
    return (await client.query(`SELECT ${PAYMENT_COLUMNS} FROM payments p JOIN currencies cur ON cur.code = p.currency LEFT JOIN agencies pa ON pa.id = p.party_agency_id WHERE p.id = $1`, [p.id])).rows[0];
  });
  res.json(paymentFields(row));
}));

financeRouter.get("/api/finance/payments", ...managers, h(async (req, res) => {
  const s = await scopeOf(req);
  const rows = (await pool.query(
    `SELECT ${PAYMENT_COLUMNS} FROM payments p JOIN currencies cur ON cur.code = p.currency LEFT JOIN agencies pa ON pa.id = p.party_agency_id
      WHERE p.book_owner_id IS NOT DISTINCT FROM $1 AND ($2::uuid IS NULL OR p.party_agency_id = $2)
      ORDER BY p.created_at DESC, p.id LIMIT 5000`, [s.book, s.onlyParty])).rows;
  res.json({ book: s.book ?? "operator", items: rows.map(paymentFields) });
}));
