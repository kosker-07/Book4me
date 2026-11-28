// Finance ledger, read side. Postings happen in the database (migration 050) when a booking is approved or reversed.
// Platform roles read the operator book or any DMC's book. A DMC reads its own book in full and, from the operator
// book, only its own lines — never the counterpart DMC or BED4BOOK's margin. Sub-agencies have no access.
import { Router } from "express";
import { pool } from "./db";
import { AuthedRequest, httpError, isPlatformWide } from "./http";
import { h, managers } from "./admin-routes";
import { isCalendarDate, UUID_RE } from "./validation";
import { assertExportSize, exportFilters, exportFormat, exportRowCap, exportRows } from "./export";
import { LIST_MAX_LIMIT, listPage, parseListQuery } from "./list-query";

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

// S1-111: `kind` and `currency` narrow the book. Both are shape-checked only, so a well-formed value the
// book does not use answers an empty set while a malformed one is a 400 (never a 500 from the DB).
const KIND_RE = /^[a-z][a-z0-9_]{0,40}$/, CURRENCY_RE = /^[A-Za-z]{3}$/;
function ledgerFilters(q: Record<string, unknown>) {
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const kind = text(q.kind), currency = text(q.currency);
  if (kind !== null && !KIND_RE.test(kind)) throw httpError(400, "INVALID_FILTER");
  if (currency !== null && !CURRENCY_RE.test(currency)) throw httpError(400, "INVALID_FILTER");
  return { kind, currency: currency === null ? null : currency.toUpperCase() };
}

const LEDGER_EXPORT_COLUMNS = ["entry_id", "kind", "reverses_id", "description", "currency", "posted_at", "booking_no", "party_kind", "party_agency_id", "party_name", "debit", "credit"];

financeRouter.get("/api/finance/ledger", ...managers, h(async (req, res) => {
  const q = req.query as Record<string, unknown>, format = exportFormat(q);
  const s = await scopeOf(req), d = dates(req), f = ledgerFilters(q);
  // One scope for the screen and the file: the book, the party restriction, the date range and the filters.
  const scope = `e.book_owner_id IS NOT DISTINCT FROM $1
        AND ($2::uuid IS NULL OR EXISTS (SELECT 1 FROM ledger_lines pl WHERE pl.entry_id = e.id AND pl.party_agency_id = $2))
        AND ($3::date IS NULL OR e.posted_at >= $3::date) AND ($4::date IS NULL OR e.posted_at < $4::date + 1)
        AND ($5::text IS NULL OR e.kind = $5) AND ($6::text IS NULL OR e.currency = $6)`;
  const params = [s.book, s.onlyParty, d.from, d.to, f.kind, f.currency];
  if (format) {
    const rows = (await pool.query(
      `SELECT e.id AS entry_id, e.kind, e.reverses_id, e.description, e.currency, e.posted_at, b.booking_no,
              l.party_kind, l.party_agency_id, ${PARTY} AS party_name, round(l.debit, cur.minor_units)::text AS debit, round(l.credit, cur.minor_units)::text AS credit
         FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id JOIN currencies cur ON cur.code = e.currency
         LEFT JOIN agencies pa ON pa.id = l.party_agency_id LEFT JOIN bookings b ON b.id = e.booking_id
        WHERE ${scope} AND (l.party_agency_id = $2 OR $2::uuid IS NULL)
        ORDER BY e.posted_at, e.id, l.id LIMIT ${exportRowCap() + 1}`, params)).rows;
    assertExportSize(rows);
    return exportRows(req, res, { name: "ledger", columns: LEDGER_EXPORT_COLUMNS,
      rows: rows.map(r => ({ ...r, currency: String(r.currency).trim() })), format, filters: exportFilters(q) });
  }
  const lq = parseListQuery(q, { defaultLimit: LIST_MAX_LIMIT, maxLimit: LIST_MAX_LIMIT });
  const head = (await pool.query(
    `SELECT e.id, e.kind, e.reverses_id, e.description, e.currency, e.posted_at, b.booking_no, count(*) OVER () AS total
       FROM ledger_entries e LEFT JOIN bookings b ON b.id = e.booking_id
      WHERE ${scope} ORDER BY e.posted_at, e.id LIMIT $7 OFFSET $8`, [...params, lq.limit, lq.offset])).rows;
  const ids = head.map(r => r.id);
  const lines = ids.length ? (await pool.query(
    `SELECT l.entry_id, l.party_kind, l.party_agency_id, ${PARTY} AS party_name,
            round(l.debit, cur.minor_units)::text AS debit, round(l.credit, cur.minor_units)::text AS credit
       FROM ledger_lines l JOIN ledger_entries e ON e.id = l.entry_id JOIN currencies cur ON cur.code = e.currency
       LEFT JOIN agencies pa ON pa.id = l.party_agency_id
      WHERE l.entry_id = ANY($1::uuid[]) AND ($2::uuid IS NULL OR l.party_agency_id = $2) ORDER BY l.id`, [ids, s.onlyParty])).rows : [];
  const byEntry = new Map<string, any[]>();
  for (const r of lines) byEntry.set(r.entry_id, [...(byEntry.get(r.entry_id) ?? []), r]);
  const entries = head.map(r => ({
    id: r.id, kind: r.kind, reversesId: r.reverses_id, description: r.description,
    currency: String(r.currency).trim(), postedAt: r.posted_at, bookingNo: r.booking_no,
    lines: (byEntry.get(r.id) ?? []).map(l => ({ partyKind: l.party_kind, partyId: l.party_agency_id, party: l.party_name, debit: l.debit, credit: l.credit }))
  }));
  const page = listPage(entries, Number(head[0]?.total ?? 0), lq);
  res.json({ book: s.book ?? "operator", entries: page.items, total: page.total, limit: page.limit,
    offset: page.offset, nextCursor: page.nextCursor });
}));

const BALANCE_EXPORT_COLUMNS = ["party_kind", "party_agency_id", "party_name", "currency", "debit", "credit", "balance"];

financeRouter.get("/api/finance/balances", ...managers, h(async (req, res) => {
  const q = req.query as Record<string, unknown>, format = exportFormat(q);
  const s = await scopeOf(req), f = ledgerFilters(q), d = dates(req);
  const lq = format ? null : parseListQuery(q, { defaultLimit: LIST_MAX_LIMIT, maxLimit: LIST_MAX_LIMIT });
  // Same scope as the ledger: the book, the party restriction, the date range and the kind/currency filters,
  // so a filtered balance is the sum of exactly the filtered lines.
  const scope = `e.book_owner_id IS NOT DISTINCT FROM $1 AND ($2::uuid IS NULL OR l.party_agency_id = $2)
        AND ($3::date IS NULL OR e.posted_at >= $3::date) AND ($4::date IS NULL OR e.posted_at < $4::date + 1)
        AND ($5::text IS NULL OR e.currency = $5) AND ($6::text IS NULL OR e.kind = $6)`;
  const params = [s.book, s.onlyParty, d.from, d.to, f.currency, f.kind];
  const rows = (await pool.query(
    `SELECT l.party_kind, l.party_agency_id, ${PARTY} AS party_name, e.currency,
            round(sum(l.debit), cur.minor_units)::text AS debit, round(sum(l.credit), cur.minor_units)::text AS credit,
            round(sum(l.debit) - sum(l.credit), cur.minor_units)::text AS balance, count(*) OVER () AS total
       FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id JOIN currencies cur ON cur.code = e.currency LEFT JOIN agencies pa ON pa.id = l.party_agency_id
      WHERE ${scope}
      GROUP BY l.party_kind, l.party_agency_id, pa.name, e.currency, cur.minor_units ORDER BY party_name, e.currency${lq ? " LIMIT $7 OFFSET $8" : ` LIMIT ${exportRowCap() + 1}`}`,
    lq ? [...params, lq.limit, lq.offset] : params)).rows;
  const items = rows.map(r => ({ party_kind: r.party_kind, party_agency_id: r.party_agency_id, party_name: r.party_name,
    currency: String(r.currency).trim(), debit: r.debit, credit: r.credit, balance: r.balance }));
  if (format) return exportRows(req, res, { name: "balances", columns: BALANCE_EXPORT_COLUMNS, rows: items, format, filters: exportFilters(q) });
  res.json({ book: s.book ?? "operator", ...listPage(items, Number(rows[0]?.total ?? 0), lq!) });
}));
