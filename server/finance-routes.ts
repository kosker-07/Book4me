// Finance ledger, read side. Postings happen in the database (migration 050) when a booking is approved or reversed.
// Platform roles read the operator book or any DMC's book. A DMC reads its own book in full and, from the operator
// book, only its own lines — never the counterpart DMC or BED4BOOK's margin. Sub-agencies have no access.
import { Router } from "express";
import { pool } from "./db";
import { AuthedRequest, authenticate, httpError, isPlatformWide, roles } from "./http";
import { h, managers } from "./admin-routes";
import { audit } from "./http";
import { renderStatementCsv, renderStatementPdf, statementDescription, type StatementRow } from "./statement";
import { isCalendarDate, UUID_RE } from "./validation";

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

financeRouter.get("/api/finance/ledger", ...managers, h(async (req, res) => {
  const s = await scopeOf(req), d = dates(req);
  const rows = (await pool.query(
    `SELECT e.id AS entry_id, e.kind, e.reverses_id, e.description, e.currency, e.posted_at, b.booking_no,
            l.party_kind, l.party_agency_id, ${PARTY} AS party_name, round(l.debit, cur.minor_units)::text AS debit, round(l.credit, cur.minor_units)::text AS credit
       FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id JOIN currencies cur ON cur.code = e.currency
       LEFT JOIN agencies pa ON pa.id = l.party_agency_id LEFT JOIN bookings b ON b.id = e.booking_id
      WHERE e.book_owner_id IS NOT DISTINCT FROM $1 AND ($2::uuid IS NULL OR l.party_agency_id = $2)
        AND ($3::date IS NULL OR e.posted_at >= $3::date) AND ($4::date IS NULL OR e.posted_at < $4::date + 1)
      ORDER BY e.posted_at, e.id, l.id LIMIT 5000`, [s.book, s.onlyParty, d.from, d.to])).rows;
  const entries: any[] = [];
  for (const r of rows) {
    let e = entries[entries.length - 1];
    if (!e || e.id !== r.entry_id) entries.push(e = { id: r.entry_id, kind: r.kind, reversesId: r.reverses_id, description: r.description,
      currency: String(r.currency).trim(), postedAt: r.posted_at, bookingNo: r.booking_no, lines: [] });
    e.lines.push({ partyKind: r.party_kind, partyId: r.party_agency_id, party: r.party_name, debit: r.debit, credit: r.credit });
  }
  res.json({ book: s.book ?? "operator", entries });
}));

financeRouter.get("/api/finance/balances", ...managers, h(async (req, res) => {
  const s = await scopeOf(req);
  const rows = (await pool.query(
    `SELECT l.party_kind, l.party_agency_id, ${PARTY} AS party_name, e.currency,
            round(sum(l.debit), cur.minor_units)::text AS debit, round(sum(l.credit), cur.minor_units)::text AS credit,
            round(sum(l.debit) - sum(l.credit), cur.minor_units)::text AS balance
       FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id JOIN currencies cur ON cur.code = e.currency LEFT JOIN agencies pa ON pa.id = l.party_agency_id
      WHERE e.book_owner_id IS NOT DISTINCT FROM $1 AND ($2::uuid IS NULL OR l.party_agency_id = $2)
      GROUP BY l.party_kind, l.party_agency_id, pa.name, e.currency, cur.minor_units ORDER BY party_name, e.currency`, [s.book, s.onlyParty])).rows;
  res.json({ book: s.book ?? "operator", items: rows.map(r => ({ ...r, currency: String(r.currency).trim() })) });
}));

// ---------------------------------------------------------------- S1.9 account statement (S1-108/S1-109)
// One statement per currency: a running balance must never add two currencies together.
// Scope is the balances scope: the operator book for platform roles (narrowed with ?party), the DMC's own
// book for book=own. A party that is not in the caller's visible scope answers like a missing one (S1.1).
const STATEMENT_LINES = `SELECT e.id, to_char(e.posted_at, 'YYYY-MM-DD') AS date, e.kind, e.description,
            e.currency, round(sum(l.debit), cur.minor_units)::text AS debit, round(sum(l.credit), cur.minor_units)::text AS credit,
            b.booking_no
       FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id JOIN currencies cur ON cur.code = e.currency
       LEFT JOIN bookings b ON b.id = e.booking_id
      WHERE e.book_owner_id IS NOT DISTINCT FROM $1 AND l.party_agency_id = $2
        AND ($3::date IS NULL OR e.posted_at >= $3::date) AND ($4::date IS NULL OR e.posted_at < $4::date + 1)
        AND ($5::text IS NULL OR e.currency = $5)
      GROUP BY e.id, e.kind, e.description, e.posted_at, b.booking_no, e.currency, cur.minor_units
      ORDER BY e.posted_at, e.id LIMIT 5000`;
// Opening balance: what the party owed the book before the window, per currency.
const STATEMENT_OPENING = `SELECT e.currency, round(sum(l.debit) - sum(l.credit), cur.minor_units)::text AS opening
       FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id JOIN currencies cur ON cur.code = e.currency
      WHERE e.book_owner_id IS NOT DISTINCT FROM $1 AND l.party_agency_id = $2 AND e.posted_at < $3::date
      GROUP BY e.currency, cur.minor_units`;

async function buildStatement(req: AuthedRequest, force?: { book: string; party: string }) {
  const s: Scope = force ? { book: force.book, onlyParty: force.party } : await scopeOf(req), d = dates(req);
  const cur = typeof req.query.currency === "string" && req.query.currency ? req.query.currency.trim().toUpperCase() : null;
  if (cur !== null) {
    if (!/^[A-Z]{3}$/.test(cur) || !(await pool.query("SELECT 1 FROM currencies WHERE code = $1", [cur])).rowCount) throw httpError(400, "INVALID_CURRENCY");
  }
  const party = force?.party ?? (typeof req.query.party === "string" && req.query.party ? req.query.party : "");
  if (!party) throw httpError(400, "VALIDATION_FAILED", { fields: { party: "REQUIRED" } });
  if (!UUID_RE.test(party)) throw httpError(400, "VALIDATION_FAILED", { fields: { party: "INVALID_UUID" } });
  // Visible from this book: the caller's own agency, a sub it owns, or any party the book already has a line for.
  const p = await pool.query(
    `SELECT a.id, a.name, a.document_language, CASE WHEN a.type = 'sub' THEN 'sub' ELSE 'dmc' END AS kind
       FROM agencies a
      WHERE a.id = $1 AND ($3::uuid IS NULL OR a.id = $3)
        AND EXISTS (SELECT 1 FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id
                     WHERE e.book_owner_id IS NOT DISTINCT FROM $2 AND l.party_agency_id = a.id)`,
    [party, s.book, s.onlyParty]);
  if (!p.rowCount) throw httpError(404, "NOT_FOUND");          // a foreign party answers exactly like a missing one
  const head = p.rows[0];
  const rows = (await pool.query(STATEMENT_LINES, [s.book, head.id, d.from, d.to, cur])).rows;
  const openingOf = new Map<string, string>();
  if (d.from) for (const r of (await pool.query(STATEMENT_OPENING, [s.book, head.id, d.from])).rows) openingOf.set(String(r.currency).trim(), r.opening);
  const q2 = (v: number) => v.toFixed(2);
  const byCurrency = new Map<string, { opening: number; run: number; movements: StatementRow[] }>();
  const acc = (c: string) => {
    if (!byCurrency.has(c)) byCurrency.set(c, { opening: Number(openingOf.get(c) ?? "0"), run: Number(openingOf.get(c) ?? "0"), movements: [] });
    return byCurrency.get(c)!;
  };
  // A currency with an opening balance is a statement even when the period has no movement: an account that
  // opens at 500,00 and closes at 500,00 is still the document the party asked for.
  for (const c of openingOf.keys()) if (cur === null || c === cur) acc(c);
  for (const r of rows) {
    const st = acc(String(r.currency).trim());
    st.run += Number(r.debit) - Number(r.credit);
    st.movements.push({ date: r.date, ref: r.booking_no ?? "",
      description: statementDescription(r.kind, r.description, r.booking_no, head.document_language),
      debit: r.debit, credit: r.credit, balance: q2(st.run) });
  }
  const statements = [...byCurrency.entries()].map(([currency, v]) => ({
    partyId: head.id, partyName: head.name, partyKind: head.kind, currency,
    from: d.from, to: d.to, opening: q2(v.opening), movements: v.movements, closing: q2(v.run)
  }));
  return { book: s.book ?? "operator", docLang: head.document_language, statements };
}

// S1-109 scope. A sub-agency has no book of its own and is excluded from `managers`, so this route lists it
// explicitly: it reads only its own DMC's book, for its own agency. `?book` and a foreign `?party` answer
// exactly like a missing resource; every other role keeps the ledger scope of scopeOf() unchanged.
const statementReaders = [authenticate, roles("system_admin", "back_office", "master_agency", "sub_agency")] as const;

async function statementScope(req: AuthedRequest): Promise<{ book: string; party: string } | null> {
  if (req.auth!.role !== "sub_agency") return null;
  const party = typeof req.query.party === "string" ? req.query.party : "";
  const book = typeof req.query.book === "string" ? req.query.book : "";
  if ((book && book !== "own") || (party && party !== req.auth!.agencyId)) throw httpError(404, "NOT_FOUND");
  const parent = (await pool.query("SELECT parent_agency_id FROM agencies WHERE id = $1", [req.auth!.agencyId])).rows[0]?.parent_agency_id;
  if (!parent) throw httpError(404, "NOT_FOUND");
  return { book: parent, party: req.auth!.agencyId! };
}

financeRouter.get("/api/finance/statement", ...statementReaders, h(async (req, res) => {
  const format = typeof req.query.format === "string" ? req.query.format : "";
  if (format !== "" && format !== "csv" && format !== "pdf") throw httpError(400, "INVALID_FORMAT");
  const { book, statements, docLang } = await buildStatement(req, (await statementScope(req)) ?? undefined);
  await sendStatement(req, res, format, book, statements, docLang);
}));

/** One statement per currency as JSON; CSV/PDF download of the first one, audited (S1-109). */
async function sendStatement(req: AuthedRequest, res: import("express").Response, format: string, book: string,
                             statements: Awaited<ReturnType<typeof buildStatement>>["statements"], docLang: string) {
  if (!format) return res.json({ book, statements });
  const one = statements[0];
  if (!one) throw httpError(404, "NOT_FOUND");
  const tag = `${one.partyName.replace(/[^A-Za-z0-9]+/g, "-")}-${one.currency}`;
  const pdf = format === "pdf" ? await renderStatementPdf(one, new Date(), docLang) : null;
  await audit(pool, req.auth!.sub, req.auth!.agencyId ?? null, "finance.statement_downloaded", "agency", one.partyId,
    { after: { format, currency: one.currency, from: one.from, to: one.to, docLang, movements: one.movements.length } });
  if (pdf) {
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="statement-${tag}.pdf"`);
    return res.send(pdf);
  }
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="statement-${tag}.csv"`);
  res.send(renderStatementCsv(one));
}
