// Date × room stop-sale rows (S1-021). The admin route and the operator's K1 action write the same rows,
// so the input rules and the SQL live here; each caller keeps its own transaction and audit entry.
import { randomUUID } from "node:crypto";
import { httpError } from "./http";
import { isCalendarDate, UUID_RE } from "./validation";

type Sql = { query: (sql: string, params?: any[]) => Promise<any> };

export interface StopSaleInput { roomId: string | null; fromDate: string; toDate: string; reason: string }

/** Inclusive range with an optional room; a missing room means every room of the hotel. */
export function stopSaleInput(roomId: unknown, fromDate: unknown, toDate: unknown, reason: unknown): StopSaleInput {
  if (!isCalendarDate(fromDate) || !isCalendarDate(toDate) || String(toDate) < String(fromDate))
    throw httpError(400, "INVALID_DATE_RANGE");
  if (typeof reason !== "string" || !reason.trim() || reason.trim().length > 500)
    throw httpError(400, "STOP_SALE_REASON_REQUIRED");
  if (roomId !== undefined && roomId !== null && (typeof roomId !== "string" || !UUID_RE.test(roomId)))
    throw httpError(400, "INVALID_ROOM");
  return { roomId: (roomId as string | undefined) || null, fromDate: fromDate as string, toDate: toDate as string, reason: reason.trim() };
}

/** Insert one stop-sale row. A room, when given, must belong to this hotel; the caller owns the transaction. */
export async function insertStopSale(db: Sql, hotelId: string, input: StopSaleInput, createdBy: string | null) {
  if (input.roomId) {
    const room = await db.query("SELECT 1 FROM rooms WHERE id = $1 AND hotel_id = $2", [input.roomId, hotelId]);
    if (!room.rowCount) throw httpError(404, "NOT_FOUND");
  }
  const id = randomUUID();
  const row = (await db.query(
    `INSERT INTO hotel_stop_sales(id, hotel_id, room_id, from_date, to_date, reason, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [id, hotelId, input.roomId, input.fromDate, input.toDate, input.reason, createdBy])).rows[0];
  return { ...row, from_date: input.fromDate, to_date: input.toDate };
}

/** Ids of every stop sale of a hotel; the operator's undo keeps its own rows apart by comparing two of these. */
export async function stopSaleIds(db: Sql, hotelId: string): Promise<string[]> {
  return (await db.query("SELECT id FROM hotel_stop_sales WHERE hotel_id = $1", [hotelId])).rows.map((r: any) => String(r.id));
}

export async function deleteStopSales(db: Sql, ids: string[]): Promise<void> {
  if (!ids.length) return;
  await db.query("DELETE FROM hotel_stop_sales WHERE id = ANY($1::uuid[])", [ids]);
}
