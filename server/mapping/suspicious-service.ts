// S4-014: store suspicious-match alerts. Detection is idempotent: an open alert per
// (kind, supplier hotel, hotel) is never duplicated, so the daily/operator-triggered run is safe.
import { findCodeCollisions, deviationRatio, isExtremeDeviation, type CodedMapping } from "./suspicious";

export interface Queryable {
  query: <T extends Record<string, unknown> = Record<string, unknown>>(text: string, values?: unknown[]) => Promise<{ rows: T[] }>;
}

export interface MappingAlert {
  id: string;
  kind: "duplicate_code" | "price_deviation";
  supplierHotelId: string | null;
  supplierHotelCode: string | null;
  hotelId: string | null;
  hotelName: string | null;
  detail: Record<string, unknown>;
  createdAt: Date;
}

export interface DetectRun { code: number; price: number }

const insertAlert = async (db: Queryable, kind: string, supplierHotelId: string, hotelId: string | null,
                            detail: Record<string, unknown>): Promise<boolean> => {
  const { rows } = await db.query(
    `INSERT INTO mapping_alerts(kind, supplier_hotel_id, hotel_id, detail) VALUES ($1,$2,$3,$4::jsonb)
     ON CONFLICT (kind, supplier_hotel_id, hotel_id) WHERE status = 'open' DO NOTHING
     RETURNING id`, [kind, supplierHotelId, hotelId, JSON.stringify(detail)]);
  return rows.length > 0;
};

export async function detectSuspiciousMappings(db: Queryable): Promise<DetectRun> {
  const coded = await db.query<Record<string, any>>(
    `SELECT id AS "supplierHotelId", hotel_id AS "hotelId", giata_code AS "giataCode", jp_code AS "jpCode"
     FROM supplier_hotels WHERE hotel_id IS NOT NULL AND status IN ('matched', 'pending')`);
  let code = 0;
  const mappings = coded.rows as unknown as CodedMapping[];
  for (const collision of findCodeCollisions(mappings)) {
    const byHotel = new Map<string, string>();
    for (const row of mappings) {
      if (row.giataCode === collision.code || row.jpCode === collision.code) byHotel.set(row.hotelId, row.supplierHotelId);
    }
    for (const [hotelId, supplierHotelId] of byHotel)
      if (await insertAlert(db, "duplicate_code", supplierHotelId, hotelId,
        { code: collision.code, hotels: collision.hotels, supplierHotelIds: collision.supplierHotelIds })) code++;
  }

  const quotes = await db.query<any>(
    `WITH ours AS (
       SELECT r.hotel_id, rp.currency, min(i.price) AS price
       FROM inventory_daily i JOIN rate_plans rp ON rp.id = i.rate_plan_id JOIN rooms r ON r.id = rp.room_id
       WHERE i.stay_date >= current_date
       GROUP BY r.hotel_id, rp.currency)
     SELECT sh.id, sh.hotel_id, sh.quoted_price, o.price AS benchmark
     FROM supplier_hotels sh JOIN ours o ON o.hotel_id = sh.hotel_id AND o.currency = sh.quoted_currency
     WHERE sh.status = 'matched' AND sh.quoted_price IS NOT NULL`);
  let price = 0;
  for (const row of quotes.rows) {
    const benchmark = Number(row.benchmark), quoted = Number(row.quoted_price);
    if (!isExtremeDeviation(benchmark, quoted)) continue;
    if (await insertAlert(db, "price_deviation", row.id, row.hotel_id,
      { benchmark, quoted, ratio: deviationRatio(benchmark, quoted) })) price++;
  }
  return { code, price };
}

export interface AffectedBooking {
  id: string;
  bookingNo: string;
  status: string;
  checkIn: string;
  checkOut: string;
}

export interface FreezeResult {
  id: string;
  status: "frozen";
  hotelId: string | null;
  affectedBookings: AffectedBooking[];
}

/** Bookings that still need attention once the hotel leaves sale; cancelled rows are not affected. */
export async function listAffectedBookings(db: Queryable, hotelId: string | null): Promise<AffectedBooking[]> {
  if (!hotelId) return [];
  const { rows } = await db.query<any>(
    `SELECT id, booking_no, status, check_in, check_out FROM bookings
     WHERE hotel_id = $1 AND status NOT IN ('cancelled', 'expired', 'rejected')
     ORDER BY check_in, booking_no`, [hotelId]);
  return rows.map(row => ({
    id: row.id, bookingNo: row.booking_no, status: row.status,
    checkIn: row.check_in, checkOut: row.check_out
  }));
}

/**
 * S4-015: freeze a matched/pending mapping. The hotel link stays so the affected bookings can be
 * listed; the sale gate and the search filter treat 'frozen' like an unconfirmed match.
 */
export async function freezeMapping(db: Queryable, id: string, actorId: string, reason: string | null): Promise<FreezeResult | null> {
  const { rows: [row] } = await db.query<any>(
    `UPDATE supplier_hotels SET status = 'frozen', frozen_at = now(), frozen_by = $2, frozen_reason = $3, updated_at = now()
     WHERE id = $1 AND status IN ('matched', 'pending')
     RETURNING id, hotel_id`, [id, actorId, reason]);
  if (!row) return null;
  return { id: row.id, status: "frozen", hotelId: row.hotel_id, affectedBookings: await listAffectedBookings(db, row.hotel_id) };
}

export async function listAlerts(db: Queryable, limit = 100): Promise<MappingAlert[]> {
  const { rows } = await db.query<any>(
    `SELECT a.id, a.kind, a.supplier_hotel_id, sh.supplier_hotel_code, a.hotel_id, h.name AS hotel_name,
            a.detail, a.created_at
     FROM mapping_alerts a
     LEFT JOIN supplier_hotels sh ON sh.id = a.supplier_hotel_id
     LEFT JOIN hotels h ON h.id = a.hotel_id
     WHERE a.status = 'open'
     ORDER BY a.created_at DESC, a.id LIMIT $1`, [Math.min(Math.max(limit, 1), 500)]);
  return rows.map(row => ({
    id: row.id, kind: row.kind, supplierHotelId: row.supplier_hotel_id,
    supplierHotelCode: row.supplier_hotel_code, hotelId: row.hotel_id, hotelName: row.hotel_name,
    detail: row.detail, createdAt: row.created_at
  }));
}
