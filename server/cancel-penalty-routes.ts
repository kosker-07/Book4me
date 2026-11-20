// S4.10 (S4-034): cancellation fee simulation. A read-only quote of what a cancellation would cost right
// now, computed from the frozen booking nights and the rate plan's cancellation policy. Posting happens in
// the database when the booking status changes (migration 088), so the simulation and the charge share one
// implementation and cannot drift apart.
import { Router } from "express";
import { pool } from "./db";
import { AuthedRequest, authenticate, httpError, isPlatformWide, uuidParam } from "./http";
import { h } from "./admin-routes";

export const cancelPenaltyRouter = Router();

/** Which bookings the caller may quote. A foreign tenant sees a missing booking, never a fee. */
function scope(req: AuthedRequest) {
  const auth = req.auth!;
  if (isPlatformWide(auth.role)) return { sql: "true", params: [] as unknown[] };
  if (auth.role === "master_agency")
    return {
      sql: `(b.agency_id = $2 OR b.agency_id IN (SELECT id FROM agencies WHERE parent_agency_id = $2)
             OR EXISTS (SELECT 1 FROM hotels h WHERE h.id = b.hotel_id AND h.owner_agency_id = $2))`,
      params: [auth.agencyId] as unknown[]
    };
  return { sql: "b.agency_id = $2", params: [auth.agencyId] as unknown[] };
}

const ROLES = new Set(["sub_agency", "master_agency", "system_admin", "back_office"]);
const CANCELLABLE = new Set(["draft", "pending", "approved"]);

cancelPenaltyRouter.get("/api/bookings/:id/cancel-quote", authenticate, h(async (req, res) => {
  const auth = req.auth!;
  if (!ROLES.has(auth.role)) throw httpError(403, "FORBIDDEN");
  const bookingId = uuidParam(req, "BOOKING_NOT_FOUND");
  const atParam = typeof req.query.at === "string" && req.query.at ? String(req.query.at) : null;
  const at = atParam ? new Date(atParam) : new Date();
  if (Number.isNaN(at.getTime())) throw httpError(400, "INVALID_AT");

  const s = scope(req);
  const found = await pool.query(
    `SELECT b.id, b.booking_no, b.status FROM bookings b WHERE b.id = $1 AND ${s.sql}`, [bookingId, ...s.params]);
  if (!found.rowCount) return void res.status(404).json({ error: "BOOKING_NOT_FOUND" });

  const q = (await pool.query(
    `SELECT * FROM bed4book_cancel_quote($1, $2)`, [bookingId, at.toISOString()])).rows[0];
  if (!q) return void res.status(404).json({ error: "BOOKING_NOT_FOUND" });

  res.json({
    bookingId, bookingNo: found.rows[0].booking_no, status: found.rows[0].status,
    cancellable: CANCELLABLE.has(found.rows[0].status),
    currency: String(q.currency).trim(),
    sellPrice: Number(q.sell_total),
    freeUntilDays: q.free_until_days,
    penaltyType: q.penalty_type,
    penaltyValue: Number(q.penalty_value),
    deadline: q.deadline_text,
    at: at.toISOString(),
    fee: Number(q.fee)
  });
}));
