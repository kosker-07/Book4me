// LOG1a (S4-017, spec S4.6, migration 093 / mutation M95): system-wide search query log.
// Recording is fire-and-forget: a failed insert is logged and never reaches the search response.
// Reading is operator-only and lives on GET /api/admin/query-log.
import { Router, Response, NextFunction } from "express";
import { pool } from "./db";
import { AuthedRequest, authenticate, httpError, roles } from "./http";
import { assertExportSize, EXPORT_MAX_ROWS, exportFilters, exportFormat, exportRows } from "./export";

export type ActorKind = "api_customer" | "sub_agency" | "dmc" | "operator";
const ACTOR_KINDS: readonly ActorKind[] = ["api_customer", "sub_agency", "dmc", "operator"];

export const actorKindOf = (role: string): ActorKind =>
  role === "sub_agency" ? "sub_agency" : role === "master_agency" ? "dmc" : "operator";

export interface QueryLogEntry {
  id: string;
  actorKind: ActorKind;
  agencyId: string | null;
  checkIn: string | null;
  checkOut: string | null;
  rooms: number | null;
  adults: number | null;
  children: number | null;
  nationalities: string[];
  resultCount: number;
  zeroResult: boolean;
  minSellPrice: string | null;
  maxSellPrice: string | null;
  sellCurrency: string | null;
  durationMs: number;
  errorCode: string | null;
}

const logFailure = (what: string) => (error: any) =>
  console.error(`QUERY_LOG_${what}_FAILED`, error?.message ?? error);

export function recordQueryLog(entry: QueryLogEntry): void {
  pool.query(
    `INSERT INTO query_log(id, actor_kind, agency_id, check_in, check_out, rooms, adults, children, nationalities,
                           result_count, zero_result, min_sell_price, max_sell_price, sell_currency, duration_ms, error_code)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
    [entry.id, entry.actorKind, entry.agencyId, entry.checkIn, entry.checkOut, entry.rooms, entry.adults, entry.children,
     entry.nationalities, entry.resultCount, entry.zeroResult, entry.minSellPrice, entry.maxSellPrice,
     entry.sellCurrency, entry.durationMs, entry.errorCode]
  ).catch(logFailure("INSERT"));
}

/** Look-to-book: links the booking to the search that produced its quote. Never overwrites an earlier link. */
export function linkQueryLogBooking(searchId: string, bookingId: string): void {
  pool.query("UPDATE query_log SET booked_booking_id=$2 WHERE id=$1 AND booked_booking_id IS NULL", [searchId, bookingId])
    .catch(logFailure("LINK"));
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const h = (fn: (req: AuthedRequest, res: Response) => Promise<void>) =>
  async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try { await fn(req, res); } catch (error) { next(error); }
  };

export async function listQueryLog(filters: {
  from: string | null; to: string | null; actorKind: ActorKind | null; zeroResult: boolean | null;
  limit: number; offset: number;
}) {
  const args = [filters.from, filters.to, filters.actorKind, filters.zeroResult];
  const where = `WHERE ($1::date IS NULL OR created_at >= $1::date)
                   AND ($2::date IS NULL OR created_at < ($2::date + INTERVAL '1 day'))
                   AND ($3::text IS NULL OR actor_kind = $3)
                   AND ($4::boolean IS NULL OR zero_result = $4)`;
  const [items, total] = await Promise.all([
    pool.query(`SELECT * FROM query_log ${where} ORDER BY created_at DESC, id DESC LIMIT $5::int OFFSET $6::int`,
      [...args, filters.limit, filters.offset]),
    pool.query(`SELECT count(*)::int AS total FROM query_log ${where}`, args)
  ]);
  return { items: items.rows, total: total.rows[0]?.total ?? 0, limit: filters.limit, offset: filters.offset };
}

export const queryLogRouter = Router();

const QUERY_LOG_EXPORT_COLUMNS = ["id", "created_at", "actor_kind", "agency_id", "region_id", "hotel_id", "check_in", "check_out",
  "rooms", "adults", "children", "nationalities", "result_count", "zero_result", "min_sell_price", "max_sell_price",
  "sell_currency", "duration_ms", "error_code", "booked_booking_id"];

queryLogRouter.get("/api/admin/query-log", authenticate, roles("system_admin"), h(async (req, res) => {
  const q = req.query;
  const format = exportFormat(q as Record<string, unknown>);
  const date = (value: unknown) => {
    if (value === undefined) return null;
    if (typeof value !== "string" || !DATE_RE.test(value) || Number.isNaN(Date.parse(value))) throw httpError(400, "INVALID_DATE_RANGE");
    return value;
  };
  const from = date(q.from), to = date(q.to);
  if (from && to && from > to) throw httpError(400, "INVALID_DATE_RANGE");

  const actorKind = q.actorKind === undefined ? null : q.actorKind;
  if (actorKind !== null && (typeof actorKind !== "string" || !ACTOR_KINDS.includes(actorKind as ActorKind)))
    throw httpError(400, "INVALID_ACTOR_KIND");

  const zeroResult = q.zeroResult === undefined ? null : q.zeroResult;
  if (zeroResult !== null && zeroResult !== "true" && zeroResult !== "false") throw httpError(400, "INVALID_ZERO_RESULT");

  const limit = q.limit === undefined ? 50 : Number(q.limit);
  const offset = q.offset === undefined ? 0 : Number(q.offset);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(offset) || offset < 0 || offset > 1_000_000)
    throw httpError(400, "INVALID_PAGINATION");

  const list = await listQueryLog({
    from, to, actorKind: actorKind as ActorKind | null,
    zeroResult: zeroResult === null ? null : zeroResult === "true",
    limit: format ? EXPORT_MAX_ROWS + 1 : limit, offset: format ? 0 : offset
  });
  if (format) { assertExportSize(list.items); return exportRows(req, res, {
    name: "query-log", columns: QUERY_LOG_EXPORT_COLUMNS,
    rows: list.items.map((r: any) => ({ ...r, nationalities: Array.isArray(r.nationalities) ? r.nationalities.join("|") : r.nationalities })),
    format, filters: exportFilters(q as Record<string, unknown>)
  }); }
  res.json(list);
}));
