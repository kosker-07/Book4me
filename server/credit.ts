// Shared credit-limit rule for every sale that writes a booking_price_snapshots row.
// Hotel and transfer sales must use this one query so the two can never drift apart (S1-261).
import type { PoolClient } from "pg";

/** True when a configured credit limit (EUR) would be exceeded by adding this sale to the agency's open
 *  exposure (pending + approved bookings, valued at their frozen payment amount and EUR rate). No limit: false. */
export async function creditExceeded(client: Pick<PoolClient, "query">, agencyId: string, paymentAmount: string, paymentEurPerUnit: string) {
  const r = await client.query(
    `SELECT coalesce((SELECT sum(s.payment_amount * s.payment_eur_per_unit)
                        FROM bookings b JOIN booking_price_snapshots s ON s.booking_id = b.id
                       WHERE b.agency_id = a.id AND b.status IN ('pending', 'approved')), 0)
            + ($2::numeric * $3::numeric) > a.credit_limit_eur AS over
       FROM agencies a WHERE a.id = $1`, [agencyId, paymentAmount, paymentEurPerUnit]);
  return r.rows[0]?.over === true;
}
