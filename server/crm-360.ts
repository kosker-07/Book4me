// CRM1 (S1-180, S1-181; spec S1.21 §1): customer 360 screen + loss-risk alert.
// Read-only aggregation over existing tables: bookings, ledger_lines/ledger_entries and query_log.
// A DMC sees only its own sub-agencies and itself; another DMC's account answers 404.
// Money leaves this module in minor units as integer strings; no floats touch money.
import { Router } from "express";
import { authenticate, AuthedRequest, httpError, isPlatformWide, roles } from "./http";
import { pool } from "./db";
import { crmAllowed } from "./crm/pipeline";
import { parseMinor } from "./pricing";
import { h } from "./admin-routes";

export const RISK_WINDOW_DAYS = 30;
export const RISK_MIN_DROP_PERCENT = 50;
/** A tiny previous window is noise: 1 -> 0 searches is a 100 % drop that says nothing. */
export const RISK_MIN_PREVIOUS_SEARCHES = 5;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DAY_MS = 86_400_000;
const ratio4 = (numerator: number, denominator: number) =>
  denominator ? (numerator / denominator).toFixed(4) : "0.0000";
const minor = (value: unknown) => String(Math.round(Number(value ?? 0)));

type Db = { query: (sql: string, params?: any[]) => Promise<{ rows: any[] }> };

const access = [authenticate, roles("system_admin", "back_office", "master_agency")] as const;

async function loadCustomer(db: Db, agencyId: string) {
  return (await db.query(
    `SELECT id, name, type, parent_agency_id, credit_limit_eur::text AS credit_limit_eur
       FROM agencies WHERE id = $1`, [agencyId])).rows[0];
}

/** Fail closed when a non-platform caller has no agency: null must never reach a scope predicate or $1. */
function requireScope(auth: NonNullable<AuthedRequest["auth"]>) {
  if (!isPlatformWide(auth.role) && !auth.agencyId) throw httpError(403, "CRM_SCOPE_REQUIRED");
}

/** Tenant scope: platform roles read anything, a DMC reads itself and its own sub-agencies. */
function inScope(auth: NonNullable<AuthedRequest["auth"]>, target: any) {
  requireScope(auth);
  return isPlatformWide(auth.role)
    || target.id === auth.agencyId
    || target.parent_agency_id === auth.agencyId;
}

/** CRM is a package module: a DMC without it reads no CRM screen, same rule as the pipeline routes. */
async function requireCrm(req: AuthedRequest) {
  if (isPlatformWide(req.auth!.role)) return;
  if (!(await crmAllowed(req.auth!.agencyId, req.auth!.role, req.auth!.sub)))
    throw httpError(403, "CRM_NOT_ENABLED");
}

/** The book that holds this customer's receivable: a DMC's own book, or the parent's book for a sub-agency.
 *  The chain is never summed: an entry reversed across books would count twice. */
function bookOf(auth: NonNullable<AuthedRequest["auth"]>, target: any): string {
  requireScope(auth);
  return isPlatformWide(auth.role) ? target.parent_agency_id ?? target.id : auth.agencyId!;
}

function uuidOr404(value: unknown): string {
  const id = String(value);
  if (!UUID_RE.test(id)) throw httpError(404, "CUSTOMER_NOT_FOUND");
  return id;
}

async function visibleCustomer(db: Db, req: AuthedRequest, agencyId: string) {
  const target = await loadCustomer(db, agencyId);
  if (!target || !inScope(req.auth!, target)) throw httpError(404, "CUSTOMER_NOT_FOUND");
  return target;
}

/** Lifetime figures behind the 360 screen, in the customer's own book. */
async function customerFigures(db: Db, agencyId: string, bookId: string) {
  const bookings = (await db.query(
    `SELECT COUNT(*)::int AS booking_count,
            COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled_count,
            COALESCE(SUM(round(total * 100)) FILTER (WHERE status = 'approved' AND currency = 'EUR'), 0)::bigint AS turnover_minor,
            COUNT(*) FILTER (WHERE status = 'approved' AND currency <> 'EUR')::int AS foreign_turnover_count,
            MAX(created_at) AS last_booking_at
       FROM bookings WHERE agency_id = $1`, [agencyId])).rows[0];
  const searches = (await db.query(
    `SELECT COUNT(*)::int AS search_count,
            COUNT(*) FILTER (WHERE booked_booking_id IS NOT NULL)::int AS converted_count,
            COUNT(*) FILTER (WHERE zero_result)::int AS lost_count,
            MAX(created_at) AS last_search_at
       FROM query_log WHERE agency_id = $1`, [agencyId])).rows[0];
  // Only this book and only EUR: the ledger keeps a line per booking currency, and both sides of the
  // operator -> DMC chain can carry the same receivable. Non-EUR money is counted, never converted.
  const ledger = (await db.query(
    `SELECT COALESCE(SUM(round((ll.debit - ll.credit) * 100)) FILTER (WHERE le.currency = 'EUR'), 0)::bigint AS net,
            COUNT(*) FILTER (WHERE le.currency <> 'EUR')::int AS foreign_count
       FROM ledger_lines ll JOIN ledger_entries le ON le.id = ll.entry_id
      WHERE ll.party_agency_id = $1 AND le.book_owner_id = $2`, [agencyId, bookId])).rows[0];
  const last = [bookings.last_booking_at, searches.last_search_at]
    .filter(Boolean).map((v: any) => new Date(v).getTime());
  return {
    bookingCount: bookings.booking_count,
    cancelledCount: bookings.cancelled_count,
    turnoverMinor: minor(bookings.turnover_minor),
    foreignTurnoverCount: bookings.foreign_turnover_count,
    searchCount: searches.search_count,
    convertedSearchCount: searches.converted_count,
    lostDemandCount: searches.lost_count,
    openBalanceMinor: minor(ledger.net),
    foreignOpenBalanceCount: ledger.foreign_count,
    lastInteractionAt: last.length ? new Date(Math.max(...last)).toISOString() : null
  };
}

export const crm360Router = Router();

crm360Router.get("/api/crm/customers", ...access, h(async (req, res) => {
  requireScope(req.auth!);
  await requireCrm(req);
  const dmcId = isPlatformWide(req.auth!.role) ? null : req.auth!.agencyId;
  const rows = (await pool.query(
    `SELECT id AS "agencyId", name, parent_agency_id AS "parentAgencyId"
       FROM agencies
      WHERE ($1::uuid IS NULL OR id = $1 OR parent_agency_id = $1)
      ORDER BY name, id`, [dmcId])).rows;
  res.json({ customers: rows });
}));

crm360Router.get("/api/crm/customers/:agencyId/360", ...access, h(async (req, res) => {
  requireScope(req.auth!);
  await requireCrm(req);
  const agency = await visibleCustomer(pool, req, uuidOr404(req.params.agencyId));
  const f = await customerFigures(pool, agency.id, bookOf(req.auth!, agency));
  const creditLimitMinor = agency.credit_limit_eur === null
    ? null : minor(parseMinor(agency.credit_limit_eur, 2));
  const open = Number(f.openBalanceMinor);
  res.json({
    agencyId: agency.id,
    name: agency.name,
    parentAgencyId: agency.parent_agency_id,
    currency: "EUR",
    turnoverMinor: f.turnoverMinor,
    foreignTurnoverCount: f.foreignTurnoverCount,
    bookingCount: f.bookingCount,
    cancelledCount: f.cancelledCount,
    cancellationRate: ratio4(f.cancelledCount, f.bookingCount),
    searchCount: f.searchCount,
    convertedSearchCount: f.convertedSearchCount,
    lookToBook: ratio4(f.convertedSearchCount, f.searchCount),
    lostDemandCount: f.lostDemandCount,
    openBalanceMinor: f.openBalanceMinor,
    foreignOpenBalanceCount: f.foreignOpenBalanceCount,
    creditLimitMinor,
    creditUsageMinor: open > 0 ? String(open) : "0",
    openCaseCount: 0,
    satisfactionScore: null,
    lastInteractionAt: f.lastInteractionAt
  });
}));

async function windowFigures(db: Db, agencyId: string, from: Date, to: Date) {
  const sales = (await db.query(
    `SELECT COUNT(*)::int AS booking_count,
            COALESCE(SUM(round(total * 100)) FILTER (WHERE status = 'approved' AND currency = 'EUR'), 0)::bigint AS turnover_minor
       FROM bookings WHERE agency_id = $1 AND created_at >= $2 AND created_at < $3`,
    [agencyId, from.toISOString(), to.toISOString()])).rows[0];
  const searches = (await db.query(
    `SELECT COUNT(*)::int AS search_count
       FROM query_log WHERE agency_id = $1 AND created_at >= $2 AND created_at < $3`,
    [agencyId, from.toISOString(), to.toISOString()])).rows[0];
  return {
    bookings: sales.booking_count,
    turnoverMinor: minor(sales.turnover_minor),
    searches: searches.search_count
  };
}

const dropPercent = (previous: number, current: number) =>
  previous > 0 ? Number((((previous - current) / previous) * 100).toFixed(2)) : 0;

crm360Router.get("/api/crm/customers/:agencyId/risk", ...access, h(async (req, res) => {
  requireScope(req.auth!);
  await requireCrm(req);
  const agency = await visibleCustomer(pool, req, uuidOr404(req.params.agencyId));
  const now = Date.now();
  const currentStart = new Date(now - RISK_WINDOW_DAYS * DAY_MS);
  const previousStart = new Date(now - 2 * RISK_WINDOW_DAYS * DAY_MS);
  const current = await windowFigures(pool, agency.id, currentStart, new Date(now));
  const previous = await windowFigures(pool, agency.id, previousStart, currentStart);
  const salesDrop = dropPercent(Number(previous.turnoverMinor), Number(current.turnoverMinor));
  const searchDrop = dropPercent(previous.searches, current.searches);
  const salesAlert = salesDrop >= RISK_MIN_DROP_PERCENT;
  const searchAlert = previous.searches >= RISK_MIN_PREVIOUS_SEARCHES && searchDrop >= RISK_MIN_DROP_PERCENT;
  const reasons = [...(salesAlert ? ["sales_drop"] : []), ...(searchAlert ? ["search_drop"] : [])];
  res.json({
    agencyId: agency.id,
    windowDays: RISK_WINDOW_DAYS,
    minDropPercent: RISK_MIN_DROP_PERCENT,
    minPreviousSearches: RISK_MIN_PREVIOUS_SEARCHES,
    sales: { current, previous, dropPercent: salesDrop, alert: salesAlert },
    searches: { current: current.searches, previous: previous.searches, dropPercent: searchDrop, alert: searchAlert },
    alert: reasons.length > 0,
    reasons
  });
}));
