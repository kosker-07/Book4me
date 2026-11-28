// LOG1b query analytics (S4.6, S4-018). Reads the query_log written by LOG1a (093).
// Operator: demand, lost demand and look-to-book over every agency. DMC: the same for its own channel,
// behind the paid query_analytics_addon flag (403 ADDON_REQUIRED when it is off).
// Raw rows live 90 days (retentionDays). A daily job folds each completed *search* day into
// query_daily_summary before that day's raw rows may be purged, and every report reads raw + summary,
// so the aggregates stay complete permanently.
import { NextFunction, Response, Router } from "express";
import { pool } from "./db";
import { AuthedRequest, authenticate, httpError, roles } from "./http";
import { isCalendarDate } from "./validation";

export const QUERY_LOG_RETENTION_DAYS = 90;
const DEFAULT_RANGE_DAYS = 30;
const SENTINEL_UUID = "00000000-0000-0000-0000-000000000000";
const NO_CHECK_IN = "0001-01-01";

export type Range = { from: string; to: string };

const h = (fn: (req: AuthedRequest, res: Response) => Promise<void>) =>
  (req: AuthedRequest, res: Response, next: NextFunction) => fn(req, res).catch(next);

const dayString = (d: Date) => d.toISOString().slice(0, 10);

/** Search day in UTC; a timestamptz cast to date would follow the session time zone instead. */
const UTC_DAY = (alias = "created_at") => `(${alias} AT TIME ZONE 'UTC')::date`;

function parseDay(value: unknown): string {
  if (!isCalendarDate(value)) throw httpError(400, "INVALID_DATE_RANGE");
  return value;
}

/** from/to default to the last 30 days; bad input answers 400 INVALID_DATE_RANGE like the query log. */
export function parseRange(query: Record<string, unknown>, now = new Date()): Range {
  const to = query.to === undefined ? dayString(now) : parseDay(query.to);
  if (query.from === undefined) {
    const d = new Date(`${to}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - (DEFAULT_RANGE_DAYS - 1));
    return { from: dayString(d), to };
  }
  const from = parseDay(query.from);
  if (from > to) throw httpError(400, "INVALID_DATE_RANGE");
  return { from, to };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

// Raw rows are read directly until their search day is retired, so a booking linked to them later
// still counts. A summarized day is read through the summary only; the summary normalizes its
// sentinel ids/dates back to NULL so both sources share one shape.
const FACTS = `facts AS (
  SELECT check_in, agency_id, actor_kind, COALESCE(region_id, '') AS region_id, hotel_id,
         1 AS searches, CASE WHEN zero_result THEN 1 ELSE 0 END AS zero_result_searches,
         COALESCE(rooms, 0) AS rooms, CASE WHEN booked_booking_id IS NOT NULL THEN 1 ELSE 0 END AS bookings
    FROM query_log
   WHERE ${UTC_DAY()} NOT IN (SELECT day FROM query_summary_days)
  UNION ALL
  SELECT NULLIF(check_in, DATE '${NO_CHECK_IN}'), NULLIF(agency_id, '${SENTINEL_UUID}'::uuid), actor_kind,
         region_id, NULLIF(hotel_id, '${SENTINEL_UUID}'::uuid),
         searches, zero_result_searches, rooms, bookings
    FROM query_daily_summary
)`;

// $3 narrows the operator-wide view to one DMC. A DMC's channel is the DMC and its sub-agencies;
// demand for a hotel the DMC owns is its product too. Operator rows are never part of a DMC channel.
const DMC_CHANNEL = `(facts.agency_id = $3::uuid
   OR facts.agency_id IN (SELECT sa.id FROM agencies sa WHERE sa.parent_agency_id = $3::uuid))`;
const DMC_SCOPE = `($3::uuid IS NULL
   OR (facts.actor_kind <> 'operator'
       AND (${DMC_CHANNEL}
            OR facts.hotel_id IN (SELECT oh.id FROM hotels oh WHERE oh.owner_agency_id = $3::uuid))))`;
/** Look-to-book is a channel metric: the DMC and its sub-agencies, never another agency's rows. */
const DMC_LOOK_TO_BOOK_SCOPE = `($3::uuid IS NULL OR (facts.actor_kind <> 'operator' AND ${DMC_CHANNEL}))`;

/** Demand per stay date and hotel. `agencyId` narrows to one tenant channel; null means every agency. */
export async function demandByHotel(agencyId: string | null, { from, to }: Range) {
  const r = await pool.query(
    `WITH ${FACTS}
     SELECT check_in::text AS "date", hotel_id AS "hotelId",
            COALESCE(sum(searches), 0)::int AS searches, COALESCE(sum(rooms), 0)::int AS rooms
       FROM facts
      WHERE check_in BETWEEN $1::date AND $2::date AND ${DMC_SCOPE}
      GROUP BY check_in, hotel_id ORDER BY check_in, hotel_id`, [from, to, agencyId]);
  return { items: r.rows };
}

/** Searches for the requested stay date, per region, including those that returned nothing. */
export async function lostDemand(agencyId: string | null, { from, to }: Range) {
  const r = await pool.query(
    `WITH ${FACTS}
     SELECT check_in::text AS "date", region_id AS "regionId",
            COALESCE(sum(searches), 0)::int AS searches,
            COALESCE(sum(zero_result_searches), 0)::int AS "zeroResultSearches"
       FROM facts
      WHERE check_in BETWEEN $1::date AND $2::date AND ${DMC_SCOPE}
      GROUP BY check_in, region_id ORDER BY check_in, region_id`, [from, to, agencyId]);
  return { items: r.rows };
}

/** Look-to-book: searches divided by bookings that carry a booked_booking_id, per agency and actor kind. */
export async function lookToBook(agencyId: string | null, { from, to }: Range) {
  const r = await pool.query(
    `WITH ${FACTS}
     SELECT agency_id AS "agencyId", actor_kind AS "actorKind",
            COALESCE(sum(searches), 0)::int AS searches,
            COALESCE(sum(bookings), 0)::int AS bookings
       FROM facts
      WHERE check_in BETWEEN $1::date AND $2::date AND ${DMC_LOOK_TO_BOOK_SCOPE}
      GROUP BY agency_id, actor_kind ORDER BY agency_id NULLS FIRST, actor_kind`, [from, to, agencyId]);
  return {
    items: r.rows.map((row: any) => ({
      ...row,
      lookToBook: row.bookings === 0 ? null : round2(row.searches / row.bookings)
    }))
  };
}

/** Folds every fully expired search day into query_daily_summary, then purges raw rows older than
 *  retentionDays whose search day is already summarized. Both halves are idempotent.
 *  A day is summarized late, at purge time, so bookings linked to its rows during the 90-day window
 *  are still counted. Only a day whose newest row is past the cutoff qualifies: while any row of a
 *  day is retained, the day stays out of query_summary_days, because reports read a summarized day
 *  through the summary only and would stop seeing its remaining raw rows. */
export async function runQueryAnalyticsMaintenance(
  { now = new Date(), retentionDays = QUERY_LOG_RETENTION_DAYS }: { now?: Date; retentionDays?: number } = {}
) {
  const cutoff = new Date(now.getTime() - retentionDays * 86_400_000);
  const days = await pool.query(
    `WITH day_bounds AS (
       SELECT ${UTC_DAY("ql.created_at")} AS day, max(ql.created_at) AS newest
         FROM query_log ql
        GROUP BY 1
     )
     SELECT day::text AS day
       FROM day_bounds b
      WHERE b.newest < $1
        AND NOT EXISTS (SELECT 1 FROM query_summary_days s WHERE s.day = b.day)
      ORDER BY 1`, [cutoff]);
  let summarized = 0;
  for (const { day } of days.rows) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO query_daily_summary(day, check_in, agency_id, actor_kind, region_id, hotel_id,
                                         searches, zero_result_searches, rooms, bookings)
         SELECT ${UTC_DAY()}, COALESCE(check_in, DATE '${NO_CHECK_IN}'),
                COALESCE(agency_id, '${SENTINEL_UUID}'), COALESCE(actor_kind, 'agency'),
                COALESCE(region_id, ''), COALESCE(hotel_id, '${SENTINEL_UUID}'),
                count(*)::int, count(*) FILTER (WHERE zero_result)::int,
                COALESCE(sum(rooms), 0)::int, count(*) FILTER (WHERE booked_booking_id IS NOT NULL)::int
           FROM query_log WHERE ${UTC_DAY()} = $1::date
          GROUP BY 1, 2, 3, 4, 5, 6
         ON CONFLICT DO NOTHING`, [day]);
      await client.query("INSERT INTO query_summary_days(day) VALUES($1) ON CONFLICT DO NOTHING", [day]);
      await client.query("COMMIT");
      summarized++;
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  }
  const purged = await pool.query(
    `DELETE FROM query_log
      WHERE created_at < $1 AND ${UTC_DAY()} IN (SELECT day FROM query_summary_days)`, [cutoff]);
  return { summarized, purged: purged.rowCount ?? 0 };
}

let timer: NodeJS.Timeout | null = null;
export function startQueryAnalyticsWorker(intervalMs = 24 * 60 * 60_000) {
  if (timer || process.env.QUERY_ANALYTICS_WORKER === "off") return;
  const tick = () => { runQueryAnalyticsMaintenance().catch(e => console.error("query analytics worker", e?.message || e)); };
  timer = setInterval(tick, intervalMs);
  timer.unref();
}

async function addonOn(agencyId: string): Promise<boolean> {
  const r = await pool.query("SELECT query_analytics_addon FROM agencies WHERE id = $1", [agencyId]);
  return r.rows[0]?.query_analytics_addon === true;
}

const load = (fn: (agencyId: string | null, range: Range) => Promise<{ items: unknown[] }>) =>
  h(async (req, res) => {
    const agencyId = req.auth!.role === "system_admin" ? null : req.auth!.agencyId!;
    if (agencyId && !(await addonOn(agencyId))) { res.status(403).json({ error: "ADDON_REQUIRED" }); return; }
    res.json(await fn(agencyId, parseRange(req.query as Record<string, unknown>)));
  });

export const queryAnalyticsRouter = Router();
for (const [path, fn] of [["demand", demandByHotel], ["lost-demand", lostDemand], ["look-to-book", lookToBook]] as const) {
  queryAnalyticsRouter.get(`/api/admin/query-analytics/${path}`, authenticate, roles("system_admin"), load(fn));
  queryAnalyticsRouter.get(`/api/dmc/query-analytics/${path}`, authenticate, roles("master_agency"), load(fn));
}
