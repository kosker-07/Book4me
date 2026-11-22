// Finance ledger, read side. Postings happen in the database (migration 050) when a booking is approved or reversed.
// Platform roles read the operator book or any DMC's book. A DMC reads its own book in full and, from the operator
// book, only its own lines — never the counterpart DMC or BED4BOOK's margin. Sub-agencies have no access.
import { Router } from "express";
import { pool } from "./db";
import { audit, authenticate, AuthedRequest, httpError, isPlatformWide, roles } from "./http";
import { h, managers } from "./admin-routes";
import { isCalendarDate, UUID_RE } from "./validation";
import { invalidateFreshRatesCache } from "./fx";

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

// ---- Manual FX rate pin (FX2, annex S1.9) --------------------------------------------------------------
// system_admin only: a pinned rate changes what every DMC pays, so a DMC user must never set one.
// An unexpired pin wins over the automatic (ECB) rate in server/fx.ts; after valid_until the row is inert
// and the automatic rate applies again, so expiry needs no scheduled job. Both actions are audited.
const fxOperators = [authenticate, roles("system_admin")] as const;
const FX_RATE_RE = /^\d{1,10}(\.\d{1,8})?$/;
const FX_MAX_VALIDITY_MS = 366 * 86400000;

financeRouter.get("/api/finance/fx-overrides", ...fxOperators, h(async (_req, res) => {
  const rows = (await pool.query(
    `SELECT currency, eur_per_unit::text AS eur_per_unit, valid_until, set_by, created_at
       FROM fx_rate_overrides WHERE valid_until > now() ORDER BY currency`)).rows;
  res.json({ items: rows.map(r => ({
    currency: String(r.currency).trim(), eurPerUnit: r.eur_per_unit, validUntil: r.valid_until,
    setBy: r.set_by, createdAt: r.created_at, active: true
  })) });
}));

financeRouter.put("/api/finance/fx-overrides/:currency", ...fxOperators, h(async (req, res) => {
  const currency = String(req.params.currency ?? "").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency) || currency === "EUR") throw httpError(400, "INVALID_CURRENCY");
  if (!(await pool.query("SELECT 1 FROM currencies WHERE code = $1 AND active", [currency])).rowCount)
    throw httpError(400, "INVALID_CURRENCY");

  const body = req.body ?? {};
  const rateText = typeof body.eurPerUnit === "number" ? String(body.eurPerUnit)
    : typeof body.eurPerUnit === "string" ? body.eurPerUnit.trim() : "";
  if (!FX_RATE_RE.test(rateText) || !(Number(rateText) > 0)) throw httpError(400, "INVALID_FX_RATE");
  const untilMs = typeof body.validUntil === "string" ? Date.parse(body.validUntil) : NaN;
  if (!Number.isFinite(untilMs) || untilMs <= Date.now() || untilMs > Date.now() + FX_MAX_VALIDITY_MS)
    throw httpError(400, "INVALID_VALID_UNTIL");
  const validUntil = new Date(untilMs).toISOString();

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const row = (await client.query(
      `INSERT INTO fx_rate_overrides(currency, eur_per_unit, valid_until, set_by)
       VALUES ($1, $2::numeric, $3, $4)
       ON CONFLICT (currency) DO UPDATE SET eur_per_unit = EXCLUDED.eur_per_unit,
         valid_until = EXCLUDED.valid_until, set_by = EXCLUDED.set_by, created_at = now()
       RETURNING currency, eur_per_unit::text AS eur_per_unit, valid_until, set_by, created_at`,
      [currency, rateText, validUntil, req.auth!.sub])).rows[0];
    await audit(client, req.auth!.sub, null, "fx_override.set", "currency", currency,
      { after: { eurPerUnit: rateText, validUntil } });
    await client.query("COMMIT");
    invalidateFreshRatesCache();
    res.json({ currency: String(row.currency).trim(), eurPerUnit: row.eur_per_unit, validUntil: row.valid_until,
               setBy: row.set_by, createdAt: row.created_at, active: true });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}));

financeRouter.delete("/api/finance/fx-overrides/:currency", ...fxOperators, h(async (req, res) => {
  const currency = String(req.params.currency ?? "").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency) || currency === "EUR") throw httpError(400, "INVALID_CURRENCY");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const row = (await client.query("DELETE FROM fx_rate_overrides WHERE currency = $1 RETURNING currency", [currency])).rows[0];
    if (!row) throw httpError(404, "NOT_FOUND");
    await audit(client, req.auth!.sub, null, "fx_override.cleared", "currency", currency);
    await client.query("COMMIT");
    invalidateFreshRatesCache();
    res.json({ cleared: true, currency });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}));
