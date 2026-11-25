// FL1g (S1-152f/g): booking against a charter departure consumes its block. A request larger than the
// remaining block answers 409 BLOCK_OVERRUN and writes nothing; an accepted booking decrements the block in
// the same transaction that writes the booking row.
import { Router } from "express";
import { pool, withTransaction } from "./db";
import { AuthedRequest, httpError, isPlatformWide } from "./http";
import { h, managers } from "./admin-routes";
import { UUID_RE } from "./validation";
import { requireFlight } from "./flight-routes";

export const flightBookingRouter = Router();

flightBookingRouter.post("/api/flights/bookings", ...managers, h(async (req: AuthedRequest, res) => {
  await requireFlight(pool, req);
  const b = (req.body || {}) as Record<string, unknown>;
  const departureId = typeof b.departureId === "string" && UUID_RE.test(b.departureId) ? b.departureId : null;
  const seats = b.seats;
  const fields: Record<string, boolean> = {};
  if (!departureId) fields.departureId = true;
  if (!Number.isInteger(seats) || (seats as number) < 1 || (seats as number) > 900) fields.seats = true;
  if (Object.keys(fields).length) throw httpError(400, "INVALID_BOOKING", { fields });

  const result = await withTransaction(async (client) => {
    const row = (await client.query(
      `SELECT d.allotment, c.owner_agency_id
         FROM flight_departures d
         JOIN flight_fares f ON f.id = d.flight_fare_id
         JOIN flight_contracts c ON c.id = f.flight_contract_id
        WHERE d.id = $1`, [departureId])).rows[0];
    if (!row) throw httpError(404, "NOT_FOUND");
    if (!isPlatformWide(req.auth!.role) && row.owner_agency_id !== req.auth!.agencyId) throw httpError(404, "NOT_FOUND");
    if (row.allotment === null) throw httpError(409, "BLOCK_OVERRUN");

    // Conditional UPDATE instead of a row lock: the block only moves when it still covers the sale.
    const dec = await client.query(
      `UPDATE flight_departures SET allotment = allotment - $2, updated_at = now()
        WHERE id = $1 AND allotment >= $2 RETURNING allotment`, [departureId, seats]);
    if (!dec.rowCount) throw httpError(409, "BLOCK_OVERRUN");
    const left: number = dec.rows[0].allotment;
    const booking = (await client.query(
      `INSERT INTO flight_bookings(departure_id, agency_id, created_by, seats)
       VALUES($1,$2,$3,$4) RETURNING id`,
      [departureId, req.auth!.agencyId ?? row.owner_agency_id, req.auth!.sub, seats])).rows[0];
    return { bookingId: booking.id, departureId, seats, remaining: left };
  });

  res.status(201).json(result);
}));
