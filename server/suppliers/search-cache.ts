// S4-021 — analysis-selected supplier offer cache.
// Only hotel-dates with demand are cached; every other hotel-date is queried live.
// Demand comes from query_log (searches + look-to-book sales) and is scoped per region,
// so a key never carries an agency id and two agencies share one entry.
import type { Pool } from "pg";

export type CacheKeyInput = {
  regionId: string;
  hotelId: string;
  checkIn: string;
  checkOut: string;
  rooms: number;
  adults: number;
  children: number;
};

export type SelectionInput = {
  regionId: string;
  now: Date;
  windowDays: number;
  limit: number;
};

export type CachedOffer = { offer: unknown; storedAt: number };

const POPULAR_REFRESH_MS = 5 * 60_000;
const BASE_REFRESH_MS = 15 * 60_000;

export function cacheKey(k: CacheKeyInput): string {
  return [k.regionId, k.hotelId, k.checkIn, k.checkOut, k.rooms, k.adults, k.children].join("|");
}

/** Most demanded hotel-dates of a region first, one key per hotel-date. */
export async function selectCachedHotelDates(pool: Pool, { regionId, now, windowDays, limit }: SelectionInput): Promise<string[]> {
  const since = new Date(now.getTime() - windowDays * 86_400_000);
  const { rows } = await pool.query<{
    hotel_id: string; check_in: string; check_out: string;
    rooms: number; adults: number; children: number; demand: number;
  }>(
    `SELECT hotel_id::text AS hotel_id, check_in::text AS check_in, check_out::text AS check_out,
            rooms, adults, children, (count(*) + count(booked_booking_id))::int AS demand
       FROM query_log
      WHERE region_id = $1 AND hotel_id IS NOT NULL AND created_at >= $2
        AND check_in IS NOT NULL AND check_out IS NOT NULL
        AND rooms IS NOT NULL AND adults IS NOT NULL
      GROUP BY hotel_id, check_in, check_out, rooms, adults, children
      ORDER BY demand DESC, hotel_id, check_in
      LIMIT $3`,
    [regionId, since, limit]);
  return rows.map(r => cacheKey({
    regionId, hotelId: r.hotel_id, checkIn: r.check_in, checkOut: r.check_out,
    rooms: r.rooms, adults: r.adults, children: r.children
  }));
}

/** Selected + fresh -> cache; unselected or stale -> one live supplier call, then store. */
export async function resolveSupplierOffer<T>(args: {
  key: string;
  selection: ReadonlySet<string>;
  store: Map<string, CachedOffer>;
  supplier: () => Promise<T>;
  now: Date;
  ttlMs: number;
}): Promise<{ offer: T; source: "cache" | "live" }> {
  const { key, selection, store, supplier, now, ttlMs } = args;
  if (selection.has(key)) {
    const hit = store.get(key);
    if (hit && now.getTime() - hit.storedAt < ttlMs)
      return { offer: hit.offer as T, source: "cache" };
  }
  const offer = await supplier();
  store.set(key, { offer, storedAt: now.getTime() });
  return { offer, source: "live" };
}

/** Popular entries (low rank) refresh sooner; later ranks back off. */
export function refreshIntervalMs(rank: number): number {
  if (rank <= 0) return POPULAR_REFRESH_MS;
  return Math.min(BASE_REFRESH_MS + rank * 60_000, 6 * 60 * 60_000);
}
