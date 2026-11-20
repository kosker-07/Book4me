// LOG1b query analytics (S4.6, S4-018). Reads the query_log written by LOG1a (093).
// Operator: demand, lost demand and look-to-book over every agency. DMC: the same for its own
// agency, behind the paid query_analytics_addon flag (403 ADDON_REQUIRED when it is off).
// Raw rows live 90 days (retentionDays); the daily job copies each completed day into
// query_daily_summary first, so the aggregate survives the purge permanently.
import { NextFunction, Response, Router } from "express";
import { pool } from "./db";
import { AuthedRequest, authenticate, httpError, roles } from "./http";

export const QUERY_LOG_RETENTION_DAYS = 90;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DEFAULT_RANGE_DAYS = 30;

export type Range = { from: string; to: string };

const h = (fn: (req: AuthedRequest, res: Response) => Promise<void>) =>
  (req: AuthedRequest, res: Response, next: NextFunction) => fn(req, res).catch(next);

const dayString = (d: Date) => d.toISOString().slice(0, 10);

function parseDay(value: unknown): string {
  if (typeof value !== "string" || !DATE_RE.test(value) || Number.isNaN(Date.parse(value)))
    throw httpError(400, "INVALID_DATE_RANGE");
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

/** Demand per stay date and hotel. `agencyId` narrows to one tenant; null means every agency. */
export async function demandByHotel(agencyId: string | null, { from, to }: Range) {
  const r = await pool.query(
    `SELECT check_in::text AS "date", hotel_id AS "hotelId", count(*)::int AS searches,
            COALESCE(sum(rooms), 0)::int AS rooms
       FROM query_log
      WHERE check_in BETWEEN $1::date AND $2::date AND ($3::uuid IS NULL OR agency_id = $3::uuid)
      GROUP BY check_in, hotel_id ORDER BY check_in, hotel_id`, [from, to, agencyId]);
  return { items: r.rows };
}

/** Searches that returned nothing for the requested stay date, per region. */
export async function lostDemand(agencyId: string | null, { from, to }: Range) {
  const r = await pool.query(
    `SELECT check_in::text AS "date", COALESCE(region_id, '') AS "regionId", count(*)::int AS searches,
            count(*) FILTER (WHERE zero_result)::int AS "zeroResultSearches"
       FROM query_log
      WHERE check_in BETWEEN $1::date AND $2::date AND ($3::uuid IS NULL OR agency_id = $3::uuid)
      GROUP BY check_in, COALESCE(region_id, '') ORDER BY check_in, 2`, [from, to, agencyId]);
  return { items: r.rows };
}

/** Look-to-book: searches divided by bookings that carry a booked_booking_id, per agency and actor kind. */
export async function lookToBook(agencyId: string | null, { from, to }: Range) {
  const r = await pool.query(
    `SELECT agency_id AS "agencyId", actor_kind AS "actorKind", count(*)::int AS searches,
            count(*) FILTER (WHERE booked_booking_id IS NOT NULL)::int AS bookings
       FROM query_log
      WHERE check_in BETWEEN $1::date AND $2::date AND ($3::uuid IS NULL OR agency_id = $3::uuid)
      GROUP BY agency_id, actor_kind ORDER BY agency_id NULLS FIRST, actor_kind`, [from, to, agencyId]);
  return {
    items: r.rows.map((row: any) => ({
      ...row,
      lookToBook: row.bookings === 0 ? null : round2(row.searches / row.bookings)
    }))
  };
}

/** Copies every completed day that is not summarized yet into query_daily_summary, then purges raw
 *  rows older than retentionDays. Both halves are idempotent. */
export async function runQueryAnalyticsMaintenance(
  { now = new Date(), retentionDays = QUERY_LOG_RETENTION_DAYS }: { now?: Date; retentionDays?: number } = {}
) {
  const days = await pool.query(
    `SELECT DISTINCT check_in::text AS day FROM query_log
      WHERE check_in IS NOT NULL AND check_in < $1::date
        AND NOT EXISTS (SELECT 1 FROM query_summary_days s WHERE s.day = check_in)`, [dayString(now)]);
  let summarized = 0;
  for (const { day } of days.rows) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO query_daily_summary(day, agency_id, actor_kind, region_id, hotel_id, searches, zero_result_searches, rooms, bookings)
         SELECT check_in, COALESCE(agency_id, '00000000-0000-0000-0000-000000000000'), COALESCE(actor_kind, 'agency'),
                COALESCE(region_id, ''), COALESCE(hotel_id, '00000000-0000-0000-0000-000000000000'),
                count(*)::int, count(*) FILTER (WHERE zero_result)::int,
                COALESCE(sum(rooms), 0)::int, count(*) FILTER (WHERE booked_booking_id IS NOT NULL)::int
           FROM query_log WHERE check_in = $1::date
          GROUP BY 1, 2, 3, 4, 5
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
  const cutoff = new Date(now.getTime() - retentionDays * 86_400_000);
  const purged = await pool.query("DELETE FROM query_log WHERE created_at < $1", [cutoff]);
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
