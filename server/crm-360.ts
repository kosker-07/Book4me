// CRM1 (S1-180, S1-181; spec S1.21 §1): customer 360 screen + loss-risk alert.
// Read-only aggregation over existing tables: bookings, ledger_lines/ledger_entries and query_log.
// A DMC sees only its own sub-agencies and itself; another DMC's account answers 404.
// Money leaves this module in minor units as integer strings; no floats touch money.
import { Router } from "express";
import { authenticate, AuthedRequest, httpError, isPlatformWide, roles } from "./http";
import { pool } from "./db";
import { h } from "./admin-routes";

export const RISK_WINDOW_DAYS = 30;
export const RISK_MIN_DROP_PERCENT = 50;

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

/** Tenant scope: platform roles read anything, a DMC reads itself and its own sub-agencies. */
function inScope(auth: NonNullable<AuthedRequest["auth"]>, target: any) {
  return isPlatformWide(auth.role)
    || target.id === auth.agencyId
    || target.parent_agency_id === auth.agencyId;
}

async function visibleCustomer(db: Db, req: AuthedRequest, agencyId: string) {
  const target = await loadCustomer(db, agencyId);
  if (!target || !inScope(req.auth!, target)) throw httpError(404, "CUSTOMER_NOT_FOUND");
  return target;
}

/** Lifetime figures behind the 360 screen. */
async function customerFigures(db: Db, agencyId: string) {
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
  const ledger = (await db.query(
    `SELECT COALESCE(SUM(round((ll.debit - ll.credit) * 100)), 0)::bigint AS net
       FROM ledger_lines ll JOIN ledger_entries le ON le.id = ll.entry_id
      WHERE ll.party_agency_id = $1`, [agencyId])).rows[0];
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
    lastInteractionAt: last.length ? new Date(Math.max(...last)).toISOString() : null
  };
}

export const crm360Router = Router();

crm360Router.get("/api/crm/customers", ...access, h(async (req, res) => {
  const dmcId = isPlatformWide(req.auth!.role) ? null : req.auth!.agencyId;
  const rows = (await pool.query(
    `SELECT id AS "agencyId", name, parent_agency_id AS "parentAgencyId"
       FROM agencies
      WHERE ($1::uuid IS NULL OR id = $1 OR parent_agency_id = $1)
      ORDER BY name, id`, [dmcId])).rows;
  res.json({ customers: rows });
}));

crm360Router.get("/api/crm/customers/:agencyId/360", ...access, h(async (req, res) => {
  const agencyId = String(req.params.agencyId);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(agencyId))
    throw httpError(404, "CUSTOMER_NOT_FOUND");
  const agency = await visibleCustomer(pool, req, agencyId);
  const f = await customerFigures(pool, agency.id);
  const creditLimitMinor = agency.credit_limit_eur === null
    ? null : minor(Number(agency.credit_limit_eur) * 100);
  const open = Number(f.openBalanceMinor);
  res.json({
    agencyId: agency.id,
    name: agency.name,
    parentAgencyId: agency.parent_agency_id,
    currency: "EUR",
    turnoverMinor: f.turnoverMinor,
    // No cost side exists on base yet, so profit equals approved turnover.
    profitMinor: f.turnoverMinor,
    profitBasis: "turnover_no_cost_data",
    foreignTurnoverCount: f.foreignTurnoverCount,
    bookingCount: f.bookingCount,
    cancelledCount: f.cancelledCount,
    cancellationRate: ratio4(f.cancelledCount, f.bookingCount),
    searchCount: f.searchCount,
    convertedSearchCount: f.convertedSearchCount,
    lookToBook: ratio4(f.convertedSearchCount, f.searchCount),
    lostDemandCount: f.lostDemandCount,
    openBalanceMinor: f.openBalanceMinor,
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
  const agencyId = String(req.params.agencyId);
  const agency = await visibleCustomer(pool, req, agencyId);
  const now = Date.now();
  const currentStart = new Date(now - RISK_WINDOW_DAYS * DAY_MS);
  const previousStart = new Date(now - 2 * RISK_WINDOW_DAYS * DAY_MS);
  const current = await windowFigures(pool, agency.id, currentStart, new Date(now));
  const previous = await windowFigures(pool, agency.id, previousStart, currentStart);
  const salesDrop = dropPercent(Number(previous.turnoverMinor), Number(current.turnoverMinor));
  const searchDrop = dropPercent(previous.searches, current.searches);
  const salesAlert = salesDrop >= RISK_MIN_DROP_PERCENT;
  const searchAlert = searchDrop >= RISK_MIN_DROP_PERCENT;
  const reasons = [...(salesAlert ? ["sales_drop"] : []), ...(searchAlert ? ["search_drop"] : [])];
  res.json({
    agencyId: agency.id,
    windowDays: RISK_WINDOW_DAYS,
    minDropPercent: RISK_MIN_DROP_PERCENT,
    sales: { current, previous, dropPercent: salesDrop, alert: salesAlert },
    searches: { current: current.searches, previous: previous.searches, dropPercent: searchDrop, alert: searchAlert },
    alert: reasons.length > 0,
    reasons
  });
}));
