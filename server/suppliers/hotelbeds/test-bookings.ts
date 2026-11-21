// S4-050 (#285): the 24 h auto-cancel of Hotelbeds TEST bookings.
// The owner must never keep paying for a forgotten test booking, so a CONFIRMED row older than 24 h is
// cancelled at the supplier and marked CANCELLED. The supplier call is never retried; a row that fails
// stays CONFIRMED and is picked up by the next run.
import { pool } from "../../db";
import { audit } from "../../http";
import type { HotelbedsClient } from "./client";
import { resolveHotelbedsClient } from "./smoke-routes";

const TABLE = "supplier_test_bookings";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface AutoCancelResult { checked: number; cancelled: number }

export async function runHotelbedsTestBookingAutoCancel(
  options: { client?: HotelbedsClient; now?: number } = {},
): Promise<AutoCancelResult> {
  const now = options.now ?? Date.now();
  const client = options.client ?? resolveHotelbedsClient();
  const counts = await pool.query<{ total: string }>(
    `SELECT count(*)::text AS total FROM ${TABLE} WHERE supplier = 'hotelbeds' AND state = 'CONFIRMED'`);
  const checked = Number(counts.rows[0]?.total ?? 0);
  if (!client || checked === 0) return { checked, cancelled: 0 };

  const cutoff = new Date(now - MAX_AGE_MS).toISOString();
  const { rows } = await pool.query(
    `SELECT id, supplier_reference, created_by, created_at FROM ${TABLE}
      WHERE supplier = 'hotelbeds' AND state = 'CONFIRMED' AND created_at <= $1
      ORDER BY created_at, id LIMIT 200`, [cutoff]);

  let cancelled = 0;
  for (const row of rows) {
    if (!row.supplier_reference) continue;
    try {
      const outcome = await client.cancel(row.supplier_reference);
      if (outcome.state !== "CANCELLED") continue;
      const updated = await pool.query(
        `UPDATE ${TABLE} SET state = 'CANCELLED', cancelled_at = now(), cancel_reason = 'AUTO_CANCEL_24H'
          WHERE id = $1 AND state = 'CONFIRMED' RETURNING id, client_reference, supplier_reference, state, created_at`,
        [row.id]);
      if (!updated.rowCount) continue;
      cancelled++;
      // The operator who opened the test booking is the audit actor: the job acts on their behalf.
      await audit(pool, row.created_by, null, "supplier.hotelbeds.test_booking.auto_cancel", "supplier", "hotelbeds",
        { after: { testBooking: updated.rows[0] } });
    } catch (error) {
      console.error("hotelbeds test booking auto-cancel failed", (error as Error)?.message ?? error);
    }
  }
  return { checked, cancelled };
}

let timer: NodeJS.Timeout | null = null;
export function startHotelbedsTestBookingWorker(intervalMs = 60 * 60_000) {
  if (timer || process.env.HOTELBEDS_TEST_BOOKING_WORKER === "off") return;
  const tick = () => {
    runHotelbedsTestBookingAutoCancel().catch((error) =>
      console.error("hotelbeds test booking worker", (error as Error)?.message ?? error));
  };
  tick();
  timer = setInterval(tick, intervalMs);
  timer.unref();
}
