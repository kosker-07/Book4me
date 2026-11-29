// S4.5/S4.14: Hotelbeds CONTENT API sync (step 2 of the content-sync task, mutation M87).
// Paged /hotel-content-api/1.0/hotels, 1000 hotels per page, incremental via lastUpdateTime = the newest
// supplier_hotels.last_update already stored. Storage is supplier-only: no mapping to our hotels (the
// Hotelbeds test environment forbids mapping). Missing credentials disable the job instead of retrying.
// HB-CERT #499 G-05: startHotelbedsContentSyncWorker schedules the sync weekly and server/app.ts calls it,
// so cert item 5 ("content persisted on our side, refreshed at least weekly") actually runs.
import { gunzipSync } from "node:zlib";
import { pool } from "../../db";
import { HotelbedsError, HOTELBEDS_TEST_BASE_URL, hotelbedsSignature, type FetchLike } from "./client";

const SUPPLIER = "hotelbeds";
const PAGE_SIZE = 1000;
const CONTENT_ROOT = "/hotel-content-api/1.0";
const PRODUCTION_HOST = "api.hotelbeds.com";
const TIMEOUT_MS = 60_000;
const DEFAULT_DESTINATIONS = ["PMI", "AYT"];
const UPSERT_CHUNK = 200;

export interface ContentSyncEnv {
  HOTELBEDS_API_KEY?: string;
  HOTELBEDS_SECRET?: string;
}

export interface ContentSyncSql {
  query: (text: string, values?: readonly unknown[]) => Promise<{ rows: any[] }>;
}

export interface ContentSyncOptions {
  env: ContentSyncEnv;
  fetch: FetchLike;
  sql: ContentSyncSql;
  now?: () => number;
  /** Test destinations the search uses. Default PMI + AYT. */
  destinations?: string[];
  baseUrl?: string;
}

export type ContentSyncResult =
  | { status: "ok"; pages: number; hotels: number; updated: number }
  | { status: "disabled"; reason: string };

interface SupplierHotel {
  supplier_hotel_code: string;
  name: string;
  destination_code: string | null;
  category_code: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  images: unknown[];
  last_update: Date;
}

interface SupplierCode {
  kind: "room" | "board" | "category" | "destination";
  code: string;
  name: string | null;
}

const text = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  const raw = typeof value === "object" ? (value as { content?: unknown }).content : value;
  return raw === null || raw === undefined ? null : String(raw);
};

const number = (value: unknown): number | null => {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

/** Supplier lastUpdateTime has no zone; the Content API means UTC. */
const supplierTime = (value: unknown): Date => {
  const raw = String(value ?? "");
  const parsed = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(raw) ? raw : `${raw}Z`);
  if (Number.isNaN(parsed.getTime())) throw new HotelbedsError("REQUEST", "contentSync", `unreadable lastUpdateTime ${raw}`);
  return parsed;
};

const toHotel = (raw: any): SupplierHotel => ({
  supplier_hotel_code: String(raw.code),
  name: text(raw.name) ?? "",
  destination_code: raw.destinationCode ? String(raw.destinationCode) : null,
  category_code: raw.categoryCode ? String(raw.categoryCode) : null,
  address: text(raw.address),
  latitude: number(raw.coordinates?.latitude),
  longitude: number(raw.coordinates?.longitude),
  images: Array.isArray(raw.images) ? raw.images : [],
  last_update: supplierTime(raw.lastUpdateTime),
});

export function createHotelbedsContentSync(options: ContentSyncOptions) {
  const baseUrl = (options.baseUrl ?? HOTELBEDS_TEST_BASE_URL).replace(/\/+$/, "");
  if (baseUrl.includes(PRODUCTION_HOST)) {
    throw new Error("Hotelbeds content sync: the production URL is not allowed, use the test environment");
  }
  const now = options.now ?? Date.now;
  const destinations = options.destinations ?? DEFAULT_DESTINATIONS;

  async function readJson(res: Response): Promise<Record<string, any>> {
    if (res.headers.get("content-encoding") === "gzip") {
      return JSON.parse(gunzipSync(Buffer.from(await res.arrayBuffer())).toString("utf8"));
    }
    return res.json() as Promise<Record<string, any>>;
  }

  async function page(from: number, lastUpdateTime: string | null): Promise<Record<string, any>> {
    const params = new URLSearchParams({ from: String(from), to: String(from + PAGE_SIZE - 1), fields: "all" });
    if (destinations.length > 0) params.set("destinationCode", destinations.join(","));
    if (lastUpdateTime) params.set("lastUpdateTime", lastUpdateTime);
    const key = options.env.HOTELBEDS_API_KEY!;
    let res: Response;
    try {
      res = await options.fetch(`${baseUrl}${CONTENT_ROOT}/hotels?${params}`, {
        method: "GET",
        headers: {
          "Api-key": key,
          "X-Signature": hotelbedsSignature(key, options.env.HOTELBEDS_SECRET!, Math.floor(now() / 1000)),
          Accept: "application/json",
          "Accept-Encoding": "gzip",
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      const name = (err as { name?: string } | null)?.name;
      throw new HotelbedsError("UNAVAILABLE", "contentSync", name === "TimeoutError" || name === "AbortError" ? "request timed out" : "network failure");
    }
    if (!res.ok) {
      // 400-class is our request, 500-class is the supplier. The next scheduled run retries either way.
      throw new HotelbedsError(res.status >= 500 ? "UNAVAILABLE" : "REQUEST", "contentSync", `HTTP ${res.status}`, res.status);
    }
    try {
      return await readJson(res);
    } catch {
      throw new HotelbedsError("UNKNOWN", "contentSync", "unreadable response body", res.status);
    }
  }

  async function newestStoredUpdate(): Promise<string | null> {
    const { rows } = await options.sql.query(
      "SELECT max(last_update) AS newest FROM supplier_hotels WHERE supplier_code = $1",
      [SUPPLIER]
    );
    const newest = rows[0]?.newest;
    if (!newest) return null;
    const date = newest instanceof Date ? newest : new Date(newest);
    return date.toISOString().slice(0, 19);
  }

  async function storeHotels(hotels: SupplierHotel[]): Promise<number> {
    let written = 0;
    for (let start = 0; start < hotels.length; start += UPSERT_CHUNK) {
      const chunk = hotels.slice(start, start + UPSERT_CHUNK);
      const values: unknown[] = [];
      const tuples = chunk.map((hotel, index) => {
        const base = index * 11;
        values.push(
          SUPPLIER, hotel.supplier_hotel_code, hotel.name, hotel.destination_code, hotel.category_code,
          hotel.address, hotel.latitude, hotel.longitude, JSON.stringify(hotel.images), hotel.last_update, new Date()
        );
        return `($${base + 1},$${base + 2},$${base + 3},$${base + 4},$${base + 5},$${base + 6},$${base + 7},$${base + 8},$${base + 9}::jsonb,$${base + 10},$${base + 11})`;
      });
      const { rows } = await options.sql.query(
        `INSERT INTO supplier_hotels
           (supplier_code, supplier_hotel_code, name, destination_code, category_code, address,
            latitude, longitude, images, last_update, updated_at)
         VALUES ${tuples.join(",")}
         ON CONFLICT (supplier_code, supplier_hotel_code) DO UPDATE SET
           name = EXCLUDED.name,
           destination_code = EXCLUDED.destination_code,
           category_code = EXCLUDED.category_code,
           address = EXCLUDED.address,
           latitude = EXCLUDED.latitude,
           longitude = EXCLUDED.longitude,
           images = EXCLUDED.images,
           last_update = EXCLUDED.last_update,
           updated_at = EXCLUDED.updated_at
         WHERE supplier_hotels.last_update < EXCLUDED.last_update
         RETURNING 1`,
        values
      );
      written += rows.length;
    }
    return written;
  }

  async function storeCodes(codes: SupplierCode[]): Promise<void> {
    for (let start = 0; start < codes.length; start += UPSERT_CHUNK) {
      const chunk = codes.slice(start, start + UPSERT_CHUNK);
      const values: unknown[] = [];
      const tuples = chunk.map((entry, index) => {
        const base = index * 4;
        values.push(SUPPLIER, entry.kind, entry.code, entry.name);
        return `($${base + 1},$${base + 2},$${base + 3},$${base + 4})`;
      });
      await options.sql.query(
        `INSERT INTO supplier_codes (supplier_code, kind, code, name)
         VALUES ${tuples.join(",")}
         ON CONFLICT (supplier_code, kind, code) DO UPDATE SET name = COALESCE(EXCLUDED.name, supplier_codes.name)`,
        values
      );
    }
  }

  function codesOf(data: Record<string, any>, hotels: any[]): SupplierCode[] {
    const seen = new Map<string, SupplierCode>();
    const add = (kind: SupplierCode["kind"], code: unknown, name: unknown) => {
      if (code === null || code === undefined || code === "") return;
      const id = `${kind}:${String(code)}`;
      if (!seen.has(id)) seen.set(id, { kind, code: String(code), name: text(name) });
    };
    for (const entry of data.categories ?? []) add("category", entry.code, entry.name);
    for (const entry of data.boards ?? []) add("board", entry.code, entry.name);
    for (const entry of data.destinations ?? []) add("destination", entry.code, entry.name);
    for (const raw of hotels) {
      for (const room of raw.rooms ?? []) add("room", room.roomCode, room.roomType);
    }
    return [...seen.values()];
  }

  async function run(): Promise<ContentSyncResult> {
    const { HOTELBEDS_API_KEY: apiKey, HOTELBEDS_SECRET: secret } = options.env;
    if (!apiKey || !secret) {
      return { status: "disabled", reason: "HOTELBEDS_API_KEY and HOTELBEDS_SECRET are required" };
    }
    const lastUpdateTime = await newestStoredUpdate();
    let pages = 0, total = 0, updated = 0;
    for (let from = 1; ; from += PAGE_SIZE) {
      const data = await page(from, lastUpdateTime);
      pages += 1;
      const rawHotels: any[] = Array.isArray(data.hotels) ? data.hotels : [];
      total += rawHotels.length;
      await storeCodes(codesOf(data, rawHotels));
      updated += await storeHotels(rawHotels.map(toHotel));
      if (rawHotels.length < PAGE_SIZE) break;
    }
    return { status: "ok", pages, hotels: total, updated };
  }

  return { run };
}

export type HotelbedsContentSync = ReturnType<typeof createHotelbedsContentSync>;

/** Cert item 5: "refreshed at least weekly". One week is the maximum, not a suggestion. */
export const CONTENT_SYNC_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;

export interface ContentSyncWorkerDeps {
  env?: ContentSyncEnv;
  sql?: ContentSyncSql;
  fetch?: FetchLike;
  now?: () => number;
  destinations?: string[];
  baseUrl?: string;
}

let workerTimer: NodeJS.Timeout | null = null;

/**
 * HB-CERT #499 G-05: run the content sync once at startup and then every week.
 * process.env.HOTELBEDS_CONTENT_SYNC = "off" keeps it idle without a code change; a second
 * call is a no-op so an imported app never stacks timers. The timer is unref'ed, so the
 * worker alone never keeps a process alive.
 */
export function startHotelbedsContentSyncWorker(
  intervalMs = CONTENT_SYNC_INTERVAL_MS,
  deps: ContentSyncWorkerDeps = {},
): void {
  if (workerTimer || process.env.HOTELBEDS_CONTENT_SYNC === "off") return;
  const sync = createHotelbedsContentSync({
    env: deps.env ?? process.env,
    sql: deps.sql ?? pool,
    fetch: deps.fetch ?? ((url, init) => fetch(url, init)),
    now: deps.now,
    destinations: deps.destinations,
    baseUrl: deps.baseUrl,
  });
  const tick = () => {
    sync.run().then(
      (result) => console.log("hotelbeds content sync", JSON.stringify(result)),
      // A failed run must not cancel the following one; the next tick retries the whole page set.
      (error) => console.error("hotelbeds content sync worker", (error as Error)?.message ?? error),
    );
  };
  tick();
  workerTimer = setInterval(tick, intervalMs);
  workerTimer.unref();
}

/** Test hook: forget the timer so a later start() can register a new one. */
export function stopHotelbedsContentSyncWorker(): void {
  if (workerTimer) clearInterval(workerTimer);
  workerTimer = null;
}
