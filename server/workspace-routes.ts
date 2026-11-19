// S1.11 / S1-110a..c: one global search over bookings, tenant-scoped.
// A sub-agency sees its own bookings; a master agency sees its own and its sub-agencies' bookings; platform roles
// see everything. Supplier identity columns are never selected, so a DMC cannot receive them even by accident.
import { Router } from "express";
import { pool } from "./db";
import { authenticate, AuthedRequest, httpError, isPlatformWide, requireAgency } from "./http";

export const workspaceRouter = Router();

const MIN_QUERY = 2;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

/** A tenant's booking scope: the owning agency plus, for a master agency, its direct sub-agencies. */
function scopeOf(req: AuthedRequest) {
  if (isPlatformWide(req.auth!.role)) return { sql: "true", params: [] as unknown[] };
  if (req.auth!.role === "master_agency")
    return { sql: "(b.agency_id = $3 OR a.parent_agency_id = $3)", params: [req.auth!.agencyId] as unknown[] };
  return { sql: "b.agency_id = $3", params: [req.auth!.agencyId] as unknown[] };
}

const likePattern = (q: string) => "%" + q.replace(/[\\%_]/g, c => "\\" + c) + "%";

workspaceRouter.get("/api/search", authenticate, requireAgency, async (req: AuthedRequest, res, next) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (q.length < MIN_QUERY) throw httpError(400, "SEARCH_QUERY_TOO_SHORT");
    if (q.length > 120) throw httpError(400, "SEARCH_QUERY_TOO_LONG");
    const requested = Number(req.query.limit ?? DEFAULT_LIMIT);
    const limit = Number.isFinite(requested) && requested >= 1 ? Math.min(Math.floor(requested), MAX_LIMIT) : DEFAULT_LIMIT;

    const scope = scopeOf(req);
    const { rows } = await pool.query(
      `SELECT b.id, b.booking_no, b.status, b.check_in::text, b.check_out::text, b.room_count,
              b.total::text AS total, b.currency, b.created_at,
              b.guest_first_name, b.guest_last_name, h.name AS hotel_name
         FROM bookings b JOIN hotels h ON h.id = b.hotel_id JOIN agencies a ON a.id = b.agency_id
        WHERE ${scope.sql}
          AND (b.booking_no ILIKE $1 OR b.guest_last_name ILIKE $1 OR b.guest_first_name ILIKE $1)
        ORDER BY b.created_at DESC LIMIT $2`,
      [likePattern(q), limit, ...scope.params]);
    res.json({ items: rows, limit });
  } catch (error) { next(error); }
});
