// One place for the daily calendar writes. The admin calendar route and the operator's allotment action both
// write inventory_daily through the SQL below, so a row is created and updated the same way in both paths.
import type { Db } from "./ai/store";

/** The single statement that writes price (and allotment) for every day of the given inclusive ranges. */
export function dailyRangeUpsertSql(withCombinations: boolean): string {
  return withCombinations
    ? `INSERT INTO inventory_daily(rate_plan_id, stay_date, price, allotment, occupancy_prices)
       SELECT $1, d::date, $4::numeric, $5, $6::jsonb
         FROM unnest($2::date[], $3::date[]) AS r(f, t)
       CROSS JOIN LATERAL generate_series(r.f::timestamp, r.t::timestamp, interval '1 day') AS d
       ON CONFLICT (rate_plan_id, stay_date) DO UPDATE SET price = EXCLUDED.price, allotment = EXCLUDED.allotment,
         occupancy_prices = EXCLUDED.occupancy_prices
       RETURNING stay_date`
    : `INSERT INTO inventory_daily(rate_plan_id, stay_date, price, allotment)
       SELECT $1, d::date, $4::numeric, $5
         FROM unnest($2::date[], $3::date[]) AS r(f, t)
       CROSS JOIN LATERAL generate_series(r.f::timestamp, r.t::timestamp, interval '1 day') AS d
       ON CONFLICT (rate_plan_id, stay_date) DO UPDATE SET price = EXCLUDED.price, allotment = EXCLUDED.allotment
       RETURNING stay_date`;
}

/** Nights inside the ranges whose bookings already hold more rooms than the wanted allotment. */
export async function reservedAboveAllotment(
  db: Db, ratePlanId: string, starts: string[], ends: string[], allotment: number,
): Promise<{ date: string; reserved: number }[]> {
  const rows = (await db.query(
    `SELECT stay_date::text AS date, reserved FROM inventory_daily
      WHERE rate_plan_id = $1 AND reserved > $4
        AND EXISTS (SELECT 1 FROM unnest($2::date[], $3::date[]) AS r(f, t)
                     WHERE inventory_daily.stay_date BETWEEN r.f AND r.t)
      ORDER BY stay_date`, [ratePlanId, starts, ends, allotment])).rows;
  return rows.map(r => ({ date: r.date, reserved: Number(r.reserved) }));
}

/** Days in the range that have no price yet. A price is the owner's decision, so allotment never invents one. */
export async function daysWithoutPrice(db: Db, ratePlanId: string, dateFrom: string, dateTo: string): Promise<string[]> {
  return (await db.query(
    `SELECT to_char(d, 'YYYY-MM-DD') AS date
       FROM generate_series($2::date, $3::date, interval '1 day') AS d
       LEFT JOIN inventory_daily i ON i.rate_plan_id = $1 AND i.stay_date = d::date
      WHERE i.id IS NULL ORDER BY d`, [ratePlanId, dateFrom, dateTo])).rows.map(r => r.date);
}

/** Set the allotment of one plan for an inclusive range. Prices stay exactly as they are. */
export async function applyAllotmentRange(
  db: Db, ratePlanId: string, dateFrom: string, dateTo: string, allotment: number,
): Promise<void> {
  const missing = await daysWithoutPrice(db, ratePlanId, dateFrom, dateTo);
  if (missing.length) throw new Error("NO_PRICE_FOR_DATE");
  const below = await reservedAboveAllotment(db, ratePlanId, [dateFrom], [dateTo], allotment);
  if (below.length) throw new Error("ALLOTMENT_BELOW_RESERVED");
  await db.query(
    `UPDATE inventory_daily SET allotment = $3
      WHERE rate_plan_id = $1 AND stay_date BETWEEN $2::date AND $4::date`,
    [ratePlanId, dateFrom, allotment, dateTo]);
}

export interface AllotmentSnapshot { ratePlanId: string; rows: { date: string; allotment: number }[] }

export async function captureAllotmentRange(
  db: Db, ratePlanId: string, dateFrom: string, dateTo: string,
): Promise<AllotmentSnapshot> {
  const rows = (await db.query(
    `SELECT to_char(stay_date, 'YYYY-MM-DD') AS date, allotment FROM inventory_daily
      WHERE rate_plan_id = $1 AND stay_date BETWEEN $2::date AND $3::date ORDER BY stay_date`,
    [ratePlanId, dateFrom, dateTo])).rows;
  return { ratePlanId, rows: rows.map(r => ({ date: r.date, allotment: Number(r.allotment) })) };
}

/** Put back only the nights the action captured; a later change outside that range keeps its value. */
export async function restoreAllotmentRange(db: Db, snapshot: AllotmentSnapshot | null | undefined): Promise<void> {
  const rows = snapshot?.rows ?? [];
  if (!snapshot?.ratePlanId || !rows.length) return;
  await db.query(
    `UPDATE inventory_daily i SET allotment = v.allotment
       FROM (SELECT * FROM unnest($1::date[], $2::int[]) AS t(stay_date, allotment)) v
      WHERE i.rate_plan_id = $3 AND i.stay_date = v.stay_date`,
    [rows.map(r => r.date), rows.map(r => r.allotment), snapshot.ratePlanId]);
}
