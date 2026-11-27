// Credit exposure shared by hotel, transfer and tour sales.
import type { PoolClient } from "pg";

/** True when a configured credit limit (EUR) would be exceeded by adding this booking to the sub-agency's open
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
