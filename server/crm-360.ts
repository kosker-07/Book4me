// CRM1 (S1-180, S1-181; spec S1.21 §1): customer 360 read side + churn-risk alert.
// Read-only aggregation over existing tables (bookings, ledger_lines, query_log, agencies).
// Money leaves this module in minor units as integer/decimal strings; no floats touch money.
import { Router } from "express";
import { audit, authenticate, httpError, isPlatformWide, roles } from "./http";
import { pool, withTransaction } from "./db";
import { h } from "./admin-routes";

export const CRM_CHURN_WINDOW_DAYS = 30;
export const CRM_CHURN_MIN_DROP_PERCENT = 50;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 86400000;

/** Four-decimal ratio for percentages shown next to counts. */
const ratio4 = (numerator: number, denominator: number) => {
  if (!denominator) return "0.0000";
  return (numerator / denominator).toFixed(4);
};

const money = (value: unknown) => String(value ?? "0");

type Db = { query: (...args: any[]) => Promise<any> };

interface Window {
  currentStart: Date;
  currentEnd: Date;
  previousStart: Date;
}

const windowOf = (now = new Date()): Window => ({
  currentStart: new Date(now.getTime() - CRM_CHURN_WINDOW_DAYS * DAY_MS),
  currentEnd: now,
  previousStart: new Date(now.getTime() - 2 * CRM_CHURN_WINDOW_DAYS * DAY_MS),
});

const scopeOf = (auth: { role: any; agencyId: string | null }) =>
  isPlatformWide(auth.role) ? null : auth.agencyId;

/** A customer is a sub-agency; a DMC sees only the sub-agencies under it. */
async function customer(db: Db, agencyId: string, dmcId: string | null) {
  const row = (await db.query(
    `SELECT a.id, a.name, a.parent_agency_id,
            COALESCE(a.credit_limit_eur, p.credit_limit_eur) AS credit_limit_eur
       FROM agencies a
       LEFT JOIN agencies p ON p.id = a.parent_agency_id
      WHERE a.id = $1 AND a.type = 'sub' AND ($2::uuid IS NULL OR a.parent_agency_id = $2)`,
    [agencyId, dmcId])).rows[0];
  if (!row) throw httpError(404, "CUSTOMER_NOT_FOUND");
  return row;
}

async function figures(db: Db, agencyId: string, w: Window) {
  const booking = (await db.query(
    `SELECT
       COALESCE(SUM(total * 100) FILTER (WHERE status = 'approved' AND created_at >= $2), 0)::bigint AS turnover,
       COALESCE(SUM(total * 100) FILTER (WHERE status = 'approved' AND created_at >= $4 AND created_at < $2), 0)::bigint AS previous_turnover,
       COUNT(*) FILTER (WHERE created_at >= $2)::int AS booking_count,
       COUNT(*) FILTER (WHERE status = 'cancelled' AND created_at >= $2)::int AS cancelled_count,
       (SELECT currency FROM bookings WHERE agency_id = $1 ORDER BY created_at DESC LIMIT 1) AS currency
     FROM bookings
     WHERE agency_id = $1 AND created_at >= $4 AND created_at < $3`,
    [agencyId, w.currentStart, w.currentEnd, w.previousStart])).rows[0];

  const searches = (await db.query(
    `SELECT
       COUNT(*) FILTER (WHERE created_at >= $2)::int AS current_count,
       COUNT(*) FILTER (WHERE created_at >= $2 AND booked_booking_id IS NOT NULL)::int AS converted_count,
       COUNT(*) FILTER (WHERE created_at >= $2 AND zero_result)::int AS lost_count,
       COUNT(*) FILTER (WHERE created_at >= $4 AND created_at < $2)::int AS previous_count
     FROM query_log
     WHERE agency_id = $1 AND created_at >= $4 AND created_at < $3`,
    [agencyId, w.currentStart, w.currentEnd, w.previousStart])).rows[0];

  const ledger = (await db.query(
    `SELECT COALESCE(SUM(ll.debit - ll.credit), 0) AS net
       FROM ledger_lines ll JOIN ledger_entries le ON le.id = ll.entry_id
      WHERE ll.party_agency_id = $1 AND le.posted_at >= $2 AND le.posted_at < $3`,
    [agencyId, w.currentStart, w.currentEnd])).rows[0];

  return {
    turnoverMinor: money(booking.turnover),
    previousTurnoverMinor: money(booking.previous_turnover),
    currency: booking.currency || "EUR",
    bookingCount: booking.booking_count,
    cancelledCount: booking.cancelled_count,
    searchCount: searches.current_count,
    convertedSearchCount: searches.converted_count,
    lostDemandCount: searches.lost_count,
    previousSearchCount: searches.previous_count,
    ledgerNetMinor: money(ledger.net),
  };
}

const percentDrop = (previous: string, current: string) => {
  const before = Number(previous);
  if (before <= 0) return 0;
  return ((before - Number(current)) / before) * 100;
};

export const crm360Router = Router();

const access = [authenticate, roles("system_admin", "back_office", "master_agency")] as const;

crm360Router.get("/api/crm/customers", ...access, h(async (req, res) => {
    const dmcId = scopeOf(req.auth!);
    const rows = (await pool.query(
      `SELECT id AS "agencyId", name, parent_agency_id AS "parentAgencyId"
         FROM agencies
        WHERE type = 'sub' AND ($1::uuid IS NULL OR parent_agency_id = $1)
        ORDER BY name`, [dmcId])).rows;
    res.json({ customers: rows });
}));

crm360Router.get("/api/crm/customers/:agencyId/360", ...access, h(async (req, res) => {
    if (!UUID_RE.test(String(req.params.agencyId))) throw httpError(404, "CUSTOMER_NOT_FOUND");
    const dmcId = scopeOf(req.auth!);
    const agency = await customer(pool, String(req.params.agencyId), dmcId);
    const w = windowOf();
    const f = await figures(pool, agency.id, w);

    // No cost side exists yet, so profit equals booked turnover (documented in the PR).
    const profitMinor = f.turnoverMinor;
    // Unsettled customer balance: booked turnover less ledger credits already applied.
    const openBalanceMinor = String(BigInt(f.turnoverMinor) - BigInt(f.ledgerNetMinor));
    const creditLimitMinor = agency.credit_limit_eur == null
      ? null : String(BigInt(Math.round(Number(agency.credit_limit_eur) * 100)));
    const turnoverDeltaPercent = Number(f.previousTurnoverMinor) > 0
      ? (((Number(f.turnoverMinor) - Number(f.previousTurnoverMinor)) / Number(f.previousTurnoverMinor)) * 100).toFixed(2)
      : null;

    res.json({
      agencyId: agency.id,
      name: agency.name,
      parentAgencyId: agency.parent_agency_id,
      currency: f.currency,
      windowDays: CRM_CHURN_WINDOW_DAYS,
      turnoverMinor: f.turnoverMinor,
      profitMinor,
      openBalanceMinor,
      creditLimitMinor,
      creditUsageMinor: openBalanceMinor,
      bookingCount: f.bookingCount,
      cancelledCount: f.cancelledCount,
      cancellationRate: ratio4(f.cancelledCount, f.bookingCount),
      searchCount: f.searchCount,
      convertedSearchCount: f.convertedSearchCount,
      lookToBook: ratio4(f.convertedSearchCount, f.searchCount),
      lostDemandCount: f.lostDemandCount,
      openCaseCount: 0,
      previous: {
        turnoverMinor: f.previousTurnoverMinor,
        searchCount: f.previousSearchCount,
      },
      turnoverDeltaPercent,
    });
}));

crm360Router.post("/api/crm/churn/scan", ...access, h(async (req, res) => {
    if (!isPlatformWide(req.auth!.role)) throw httpError(403, "FORBIDDEN");
    const w = windowOf();
    const windowStart = new Date(w.currentStart.getTime() - w.currentStart.getTimezoneOffset() * 60000)
      .toISOString().slice(0, 10);
    const windowEnd = w.currentEnd.toISOString().slice(0, 10);
    const agencies = (await pool.query("SELECT id FROM agencies WHERE type = 'sub'")).rows;
    const alerted: string[] = [];

    await withTransaction(async client => {
      for (const agency of agencies) {
        const f = await figures(client, agency.id, w);
        const salesDrop = percentDrop(f.previousTurnoverMinor, f.turnoverMinor);
        const searchDrop = percentDrop(String(f.previousSearchCount), String(f.searchCount));
        const salesHit = salesDrop >= CRM_CHURN_MIN_DROP_PERCENT;
        const searchHit = searchDrop >= CRM_CHURN_MIN_DROP_PERCENT;
        if (!salesHit && !searchHit) continue;
        const reason = salesHit ? "sales_drop" : "search_drop";
        const inserted = (await client.query(
          `INSERT INTO crm_churn_alerts
             (agency_id, reason, window_days, window_start, window_end,
              current_turnover_minor, previous_turnover_minor, current_search_count, previous_search_count)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
           ON CONFLICT (agency_id, window_days, window_start) DO NOTHING
           RETURNING agency_id`,
          [agency.id, reason, CRM_CHURN_WINDOW_DAYS, windowStart, windowEnd,
           f.turnoverMinor, f.previousTurnoverMinor, f.searchCount, f.previousSearchCount])).rows[0];
        if (!inserted) continue;
        alerted.push(agency.id);
        await audit(client, req.auth!.sub, null, "crm.churn.alert", "crm_churn_alert",
          agency.id, { after: { reason, windowDays: CRM_CHURN_WINDOW_DAYS } });
      }
    });

    res.json({ alerted, windowDays: CRM_CHURN_WINDOW_DAYS });
}));
