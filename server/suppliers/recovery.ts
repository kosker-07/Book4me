import { releaseInventory } from "../booking-transition";
import {
  digest,
  transitionSupplierBooking,
  type SupplierAdapter,
  type SupplierDb
} from "./booking-state";

// S4-028/029: a submit that timed out stays SUPPLIER_UNKNOWN and is never resent. This job settles it by
// asking the supplier for our client reference. Found -> CONFIRMED. Not found after the window -> FAILED,
// the operator queue gets one exception, and the booking is rejected with its allotment released.
export const RECOVERY_WINDOW_MS = 15 * 60_000;

type Queryable = Pick<SupplierDb, "query">;

/** Runs the settle step on one connection when the caller is a Pool, so FAILED + exception + rejection
 *  commit together. A killed job can then never leave a FAILED row with a live booking. */
async function inTransaction<T>(db: SupplierDb, work: (q: Queryable) => Promise<T>): Promise<T> {
  const connect = (db as { connect?: () => Promise<any> }).connect;
  if (typeof connect !== "function") return work(db);
  const client = await connect.call(db);
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export interface RecoveryResult {
  polled: number;
  confirmed: number;
  failed: number;
}

/** One pass over SUPPLIER_UNKNOWN rows. `now` and `windowMs` exist so a test can move the clock. */
export async function recoverSupplierBookings(db: SupplierDb, opts: {
  adapters: Record<string, SupplierAdapter>;
  now?: Date;
  windowMs?: number;
}): Promise<RecoveryResult> {
  const now = opts.now ?? new Date();
  const windowMs = opts.windowMs ?? RECOVERY_WINDOW_MS;
  const rows = (await db.query(
    `SELECT id, booking_id, supplier_code, client_reference, created_at
       FROM supplier_bookings WHERE state = 'SUPPLIER_UNKNOWN' ORDER BY created_at`
  )).rows;
  const result: RecoveryResult = { polled: 0, confirmed: 0, failed: 0 };

  for (const row of rows) {
    const adapter = opts.adapters[row.supplier_code];
    if (!adapter) continue;
    result.polled += 1;

    let found: { supplierRef: string } | null;
    try {
      found = await adapter.findByClientReference(row.client_reference);
    } catch {
      // A supplier that is still down keeps the row unknown; the next pass retries the lookup only.
      await db.query(
        "UPDATE supplier_bookings SET last_polled_at = $2 WHERE id = $1 AND state = 'SUPPLIER_UNKNOWN'",
        [row.id, now]
      );
      continue;
    }

    if (found) {
      const from = await inTransaction(db, q => transitionSupplierBooking(q, {
        id: row.id,
        from: ["SUPPLIER_UNKNOWN"],
        to: "CONFIRMED",
        supplierRef: found!.supplierRef,
        rawDigest: digest(found),
        reason: "RECOVERY_CONFIRMED"
      }));
      if (from) {
        await db.query("UPDATE supplier_bookings SET last_polled_at = $2 WHERE id = $1", [row.id, now]);
        result.confirmed += 1;
      }
      continue;
    }

    if (now.getTime() - new Date(row.created_at).getTime() < windowMs) {
      await db.query(
        "UPDATE supplier_bookings SET last_polled_at = $2 WHERE id = $1 AND state = 'SUPPLIER_UNKNOWN'",
        [row.id, now]
      );
      continue;
    }

    const failed = await inTransaction(db, async q => {
      const from = await transitionSupplierBooking(q, {
        id: row.id,
        from: ["SUPPLIER_UNKNOWN"],
        to: "FAILED",
        reason: "CLIENT_REFERENCE_NOT_FOUND",
        detail: { clientReference: row.client_reference }
      });
      if (!from) return false;
      await q.query(
        `INSERT INTO supplier_exceptions(supplier_booking_id, reason, detail)
         VALUES ($1,'CLIENT_REFERENCE_NOT_FOUND',$2::jsonb)
         ON CONFLICT (supplier_booking_id, reason) DO NOTHING`,
        [row.id, JSON.stringify({ clientReference: row.client_reference })]
      );
      await q.query("UPDATE supplier_bookings SET last_polled_at = $2 WHERE id = $1", [row.id, now]);
      const rejected = await q.query(
        `WITH prev AS (
           SELECT id, status FROM bookings WHERE id = $1 AND status IN ('pending','approved') FOR UPDATE
         )
         UPDATE bookings b SET status = 'rejected', updated_at = now()
           FROM prev WHERE b.id = prev.id
         RETURNING b.id, prev.status AS previous_status`,
        [row.booking_id]
      );
      if ((rejected.rowCount ?? 0) === 1) {
        await q.query(
          `INSERT INTO booking_status_history(booking_id, from_status, to_status, actor_id, note)
           VALUES ($1, $2, 'rejected', NULL, 'system: supplier recovery — client reference not found')`,
          [row.booking_id, rejected.rows[0].previous_status]
        );
        await releaseInventory(q as any, row.booking_id);
      }
      return true;
    });
    if (failed) result.failed += 1;
  }

  return result;
}
