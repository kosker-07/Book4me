// Finance ledger, read side. Postings happen in the database (migration 050) when a booking is approved or reversed.
// Platform roles read the operator book or any DMC's book. A DMC reads its own book in full and, from the operator
// book, only its own lines — never the counterpart DMC or BED4BOOK's margin. A sub-agency reads only its own
// statement in its parent DMC's book.
import { Router } from "express";
import { pool } from "./db";
import { AuthedRequest, authenticate, httpError, isPlatformWide, roles } from "./http";
import { h, managers } from "./admin-routes";
import { audit } from "./http";
import { formatMinor, renderStatementCsv, renderStatementPdf, statementDescription, type StatementRow } from "./statement";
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

// ---------------------------------------------------------------- S1.9 account statement (S1-108/S1-109)
// One statement per currency: a running balance must never add two currencies together.
// Scope is the balances scope: the operator book for platform roles (narrowed with ?party), the DMC's own
// book for book=own. A party that is not in the caller's visible scope answers like a missing one (S1.1).
const STATEMENT_MAX_ROWS = 5000;

// Rows are paged explicitly (limit/offset) and the running balance continues across pages: the window runs over the
// whole filtered set, so page 2 starts where page 1 ended. Amounts are integers in the currency's minor units, which
// keeps a 3-decimal ledger exact (a float plus toFixed(2) does not).
// Rows, totals and the opening all start from this same per-entry minor amount. Rounding each entry once here and
// re-rounding the raw sums elsewhere makes a sub-unit page stop reconciling (PR #1093 review, S1-108).
const statementEntries = (extra: string) => `SELECT e.id, e.kind, e.reverses_id, e.description, e.currency, e.posted_at, b.booking_no,
            (round(sum(l.debit), $4::int) * power(10::numeric, $4::int))::bigint AS debit_minor,
            (round(sum(l.credit), $4::int) * power(10::numeric, $4::int))::bigint AS credit_minor
       FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id
       LEFT JOIN bookings b ON b.id = e.booking_id
      WHERE e.book_owner_id IS NOT DISTINCT FROM $1 AND l.party_agency_id = $2 AND e.currency = $3${extra}
      GROUP BY e.id, e.kind, e.reverses_id, e.description, e.posted_at, b.booking_no, e.currency`;
const STATEMENT_IN_WINDOW = " AND ($5::date IS NULL OR e.posted_at >= $5::date) AND ($6::date IS NULL OR e.posted_at < $6::date + 1)";

const STATEMENT_LINES = `SELECT id, kind, reverses_id, description, currency, to_char(posted_at, 'YYYY-MM-DD') AS posted_date,
            booking_no, debit_minor, credit_minor,
            ($9::bigint + sum(debit_minor - credit_minor) OVER (ORDER BY posted_at, id))::bigint AS balance_minor
       FROM (${statementEntries(STATEMENT_IN_WINDOW)}) g
      ORDER BY posted_at, id LIMIT $7::int OFFSET $8::int`;

// Totals over the whole window, never the page: S1-108 binds the closing balance to the ledger, not to the page.
const STATEMENT_TOTALS = `SELECT count(*)::int AS total, coalesce(sum(debit_minor), 0)::bigint AS debit_minor,
            coalesce(sum(credit_minor), 0)::bigint AS credit_minor
       FROM (${statementEntries(STATEMENT_IN_WINDOW)}) g`;

// Opening balance for the page currency: what the party owed the book before the window, in the same minor amounts.
const STATEMENT_OPENING = `SELECT coalesce(sum(debit_minor - credit_minor), 0)::bigint AS opening
       FROM (${statementEntries(" AND e.posted_at < $5::date")}) g`;

// S1-109 scope. A sub-agency reads only its parent's book, for itself. `?book` and a foreign `?party` answer
// exactly like a missing resource; platform roles keep the operator/DMC book scope, a DMC reads its own book and,
// with ?book=operator, its own account in the operator book (S1.9 names that third party).
const statementReaders = [authenticate, roles("system_admin", "back_office", "master_agency", "sub_agency")] as const;

async function statementTarget(req: AuthedRequest): Promise<{ book: string | null; party: string }> {
  const role = req.auth!.role;
  const qBook = typeof req.query.book === "string" ? req.query.book : "";
  const qParty = (typeof req.query.party === "string" ? req.query.party : "").trim();
  if (role === "sub_agency") {
    if ((qBook && qBook !== "own") || (qParty && qParty !== req.auth!.agencyId)) throw httpError(404, "NOT_FOUND");
    const parent = (await pool.query("SELECT parent_agency_id FROM agencies WHERE id = $1", [req.auth!.agencyId])).rows[0]?.parent_agency_id;
    if (!parent) throw httpError(404, "NOT_FOUND");
    return { book: parent, party: req.auth!.agencyId! };
  }
  if (qParty && !UUID_RE.test(qParty)) throw httpError(400, "VALIDATION_FAILED", { fields: { party: "INVALID_UUID" } });
  if (isPlatformWide(role)) {
    let book: string | null = null;
    if (qBook && qBook !== "operator") {
      if (!UUID_RE.test(qBook)) throw httpError(400, "VALIDATION_FAILED", { fields: { book: "INVALID_UUID" } });
      if (!(await pool.query("SELECT 1 FROM agencies WHERE id = $1 AND type = 'master'", [qBook])).rowCount) throw httpError(404, "NOT_FOUND");
      book = qBook;
    }
    if (!qParty) throw httpError(400, "VALIDATION_FAILED", { fields: { party: "REQUIRED" } });
    return { book, party: qParty };
  }
  const own = req.auth!.agencyId!;
  if (qBook === "operator") {
    if (qParty && qParty !== own) throw httpError(404, "NOT_FOUND");   // another party's account answers like a missing one
    return { book: null, party: own };
  }
  if (qBook && qBook !== "own") throw httpError(404, "NOT_FOUND");   // another DMC's book answers like a missing one
  return { book: own, party: qParty || own };
}

/** limit/offset are explicit and bounded; a silent row cap would hide rows and falsify the closing balance. */
function statementPage(req: AuthedRequest): { limit: number; offset: number } {
  const num = (key: string, def: number) => {
    const raw = req.query[key];
    if (raw === undefined || raw === "") return def;
    const n = typeof raw === "string" && /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : NaN;
    if (!Number.isInteger(n)) throw httpError(400, "VALIDATION_FAILED", { fields: { [key]: "OUT_OF_RANGE" } });
    return n;
  };
  const limit = num("limit", STATEMENT_MAX_ROWS), offset = num("offset", 0);
  if (limit < 1 || limit > STATEMENT_MAX_ROWS) throw httpError(400, "VALIDATION_FAILED", { fields: { limit: "OUT_OF_RANGE" } });
  return { limit, offset };
}

/** One statement per currency: the requested one, else the one that moved most in the period, never simply A-Z. */
async function defaultStatementCurrency(book: string | null, party: string, from: string | null, to: string | null) {
  const inWindow = await pool.query(
    `SELECT e.currency FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id
      WHERE e.book_owner_id IS NOT DISTINCT FROM $1 AND l.party_agency_id = $2
        AND ($3::date IS NULL OR e.posted_at >= $3::date) AND ($4::date IS NULL OR e.posted_at < $4::date + 1)
      GROUP BY e.currency ORDER BY count(*) DESC, e.currency LIMIT 1`, [book, party, from, to]);
  if (inWindow.rows[0]) return String(inWindow.rows[0].currency).trim();
  const anywhere = await pool.query(
    `SELECT e.currency FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id
      WHERE e.book_owner_id IS NOT DISTINCT FROM $1 AND l.party_agency_id = $2
      GROUP BY e.currency ORDER BY count(*) DESC, e.currency LIMIT 1`, [book, party]);
  return anywhere.rows[0] ? String(anywhere.rows[0].currency).trim() : "EUR";
}

async function buildStatement(req: AuthedRequest, target: { book: string | null; party: string }) {
  const s = target, d = dates(req), page = statementPage(req);
  const cur = typeof req.query.currency === "string" && req.query.currency ? req.query.currency.trim().toUpperCase() : null;
  if (cur !== null) {
    if (!/^[A-Z]{3}$/.test(cur) || !(await pool.query("SELECT 1 FROM currencies WHERE code = $1", [cur])).rowCount) throw httpError(400, "INVALID_CURRENCY");
  }
  // Visible from this book: the caller's own agency, or any party the book already has a line for.
  const p = await pool.query(
    `SELECT a.id, a.name, a.document_language, CASE WHEN a.type = 'sub' THEN 'sub' ELSE 'dmc' END AS kind
       FROM agencies a
      WHERE a.id = $1
        AND (a.id = $3::uuid OR EXISTS (SELECT 1 FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id
                     WHERE e.book_owner_id IS NOT DISTINCT FROM $2 AND l.party_agency_id = a.id))`,
    [s.party, s.book, req.auth!.agencyId]);
  if (!p.rowCount) throw httpError(404, "NOT_FOUND");          // a foreign party answers exactly like a missing one
  const head = p.rows[0];
  const currency = cur ?? await defaultStatementCurrency(s.book, head.id, d.from, d.to);
  const units = Number((await pool.query("SELECT minor_units FROM currencies WHERE code = $1", [currency])).rows[0]?.minor_units ?? 2);
  const openingMinor = d.from
    ? BigInt((await pool.query(STATEMENT_OPENING, [s.book, head.id, currency, units, d.from])).rows[0]?.opening ?? 0)
    : 0n;
  const totals = (await pool.query(STATEMENT_TOTALS, [s.book, head.id, currency, units, d.from, d.to])).rows[0];
  const rows = (await pool.query(STATEMENT_LINES,
    [s.book, head.id, currency, units, d.from, d.to, page.limit, page.offset, openingMinor.toString()])).rows;
  const movements = rows.map(r => ({
    id: r.id, date: r.posted_date, ref: r.booking_no ?? "",
    description: statementDescription(r.kind, r.description, r.booking_no, head.document_language),
    kind: r.kind, currency: String(r.currency).trim(),
    debit: formatMinor(BigInt(r.debit_minor), units), credit: formatMinor(BigInt(r.credit_minor), units),
    balance: formatMinor(BigInt(r.balance_minor), units), reversesId: r.reverses_id
  }));
  const total = Number(totals?.total ?? 0);
  const closingMinor = openingMinor + BigInt(totals?.debit_minor ?? 0) - BigInt(totals?.credit_minor ?? 0);
  const nextOffset = page.offset + movements.length;
  return {
    book: s.book ?? "operator",
    party: { id: head.id, name: head.name, type: head.kind },
    currency,
    params: { from: d.from, to: d.to, currency },
    opening: { balance: formatMinor(openingMinor, units), currency },
    rows: movements,
    closing: { balance: formatMinor(closingMinor, units), currency },
    meta: {
      total, count: movements.length, limit: page.limit, offset: page.offset,
      truncated: nextOffset < total, next: nextOffset < total ? String(nextOffset) : null
    },
    docLang: head.document_language as string,
  };
}

financeRouter.get("/api/finance/statement", ...statementReaders, h(async (req, res) => {
  const format = typeof req.query.format === "string" ? req.query.format : "";
  if (format !== "" && format !== "json" && format !== "csv" && format !== "pdf") throw httpError(400, "INVALID_FORMAT");
  const built = await buildStatement(req, await statementTarget(req));
  await sendStatement(req, res, format, built);
}));

/** One currency as JSON; CSV/PDF download of it, audited (S1-109). */
async function sendStatement(req: AuthedRequest, res: import("express").Response, format: string,
                             b: Awaited<ReturnType<typeof buildStatement>>) {
  const { docLang, ...view } = b;
  if (!format || format === "json") return res.json(view);
  // A download must be the whole statement: a partial file with the period closing would not reconcile.
  if (b.meta.offset > 0 || b.meta.truncated) throw httpError(422, "STATEMENT_TOO_LARGE", { total: b.meta.total, limit: b.meta.limit });
  const doc: import("./statement").Statement = {
    party: b.party, currency: b.currency, from: b.params.from, to: b.params.to,
    opening: b.opening.balance, movements: b.rows, closing: b.closing.balance
  };
  const tag = `${b.party.name.replace(/[^A-Za-z0-9]+/g, "-")}-${b.currency}`;
  const pdf = format === "pdf" ? await renderStatementPdf(doc, new Date(), docLang) : null;
  await audit(pool, req.auth!.sub, req.auth!.agencyId ?? null, "finance.statement_downloaded", "agency", b.party.id,
    { after: { book: b.book, format, currency: b.currency, from: b.params.from, to: b.params.to, docLang, movements: b.rows.length } });
  if (pdf) {
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="statement-${tag}.pdf"`);
    return res.send(pdf);
  }
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="statement-${tag}.csv"`);
  res.send(renderStatementCsv(doc));
}

