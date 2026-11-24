// S4-021 (#587 step 1) — analysis-selected supplier offer cache, against real PostgreSQL.
// Tests first (R7): the implementation lands in step 2 in `server/suppliers/search-cache.ts`.
//
// Contract the implementation must satisfy (no new migration: selection reads the existing
// `query_log` from migration 093 and the `bookings` tables):
//
//   cacheKey({ regionId, hotelId, checkIn, checkOut, rooms, adults, children }) -> string
//     A tenant-neutral key. It must never contain an agency id, so two agencies looking at the
//     same hotel-date share one cache entry.
//
//   selectCachedHotelDates(pool, { regionId, now, windowDays, limit }) -> Promise<string[]>
//     The hotel-dates of `regionId` with the most demand in the window, most demanded first.
//     Demand = searches (query_log rows with this hotel_id/date) + sales (bookings). Only the
//     top `limit` are selected; every other hotel-date is queried live (S4-021b).
//
//   resolveSupplierOffer({ key, selection, store, supplier, now, ttlMs }) ->
//       Promise<{ offer, source: "cache" | "live" }>
//     selected + fresh store entry -> source "cache", supplier not called (S4-021a);
//     unselected or stale          -> supplier called once, result stored (S4-021b).
//
//   refreshIntervalMs(rank) -> number
//     rank 0 (most popular) refreshes sooner than a normal entry (S4-021c).
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";

const REGION = "ANTALYA-S4-021";
const OTHER_REGION = "IZMIR-S4-021";
const H1 = "d0210000-0000-4000-8000-000000000001";
const H2 = "d0210000-0000-4000-8000-000000000002";
const AGENCY_A = "a0210000-0000-4000-8000-00000000000a";
const AGENCY_B = "a0210000-0000-4000-8000-00000000000b";
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const IN = day(40);
const OUT = day(42);

let pool: any;
let cacheKey: any, selectCachedHotelDates: any, resolveSupplierOffer: any, refreshIntervalMs: any;

const keyOf = (hotelId: string, regionId = REGION) =>
  cacheKey({ regionId, hotelId, checkIn: IN, checkOut: OUT, rooms: 1, adults: 2, children: 0 });

async function logSearch(hotelId: string, regionId: string, agencyId: string) {
  await pool.query(
    `INSERT INTO query_log (id, actor_kind, agency_id, region_id, hotel_id, check_in, check_out, rooms, adults, children)
     VALUES ($1, 'sub_agency', $2, $3, $4, $5, $6, 1, 2, 0)`,
    [randomUUID(), agencyId, regionId, hotelId, IN, OUT]);
}

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ cacheKey, selectCachedHotelDates, resolveSupplierOffer, refreshIntervalMs } =
    await import("../../server/suppliers/search-cache"));
});

after(async () => { if (skip) return; await pool.end(); });

beforeEach(async () => {
  if (skip) return;
  await pool.query("DELETE FROM query_log WHERE region_id IN ($1, $2)", [REGION, OTHER_REGION]);
});

test("S4-021a a selected hotel-date is served from cache and the supplier is not called", { skip }, async () => {
  await logSearch(H1, REGION, AGENCY_A);
  const [key] = await selectCachedHotelDates(pool, { regionId: REGION, now: new Date(), windowDays: 30, limit: 10 });
  assert.ok(key, "the searched hotel-date must be selected");

  let supplierCalls = 0;
  const supplier = async () => { supplierCalls++; return { total: "999.00" }; };
  const store = new Map();

  const first = await resolveSupplierOffer({
    key, selection: new Set([key]), store, supplier, now: new Date(), ttlMs: 60_000
  });
  assert.equal(first.source, "live");
  assert.equal(supplierCalls, 1);

  const second = await resolveSupplierOffer({
    key, selection: new Set([key]), store, supplier, now: new Date(), ttlMs: 60_000
  });
  assert.equal(second.source, "cache", "a selected hotel-date within TTL must come from cache");
  assert.equal(supplierCalls, 1, "the supplier must not be called again for a fresh cached entry");
  assert.deepEqual(second.offer, { total: "999.00" });
});

test("S4-021b an unselected hotel-date is queried live", { skip }, async () => {
  await logSearch(H1, REGION, AGENCY_A);
  const selection = new Set(await selectCachedHotelDates(pool, { regionId: REGION, now: new Date(), windowDays: 30, limit: 10 }));

  const unselected = cacheKey({ regionId: REGION, hotelId: H2, checkIn: IN, checkOut: OUT, rooms: 1, adults: 2, children: 0 });
  assert.equal(selection.has(unselected), false, "a hotel-date with no demand must not be selected");

  let supplierCalls = 0;
  const r = await resolveSupplierOffer({
    key: unselected, selection, store: new Map(),
    supplier: async () => { supplierCalls++; return { total: "500.00" }; },
    now: new Date(), ttlMs: 60_000
  });
  assert.equal(r.source, "live");
  assert.equal(supplierCalls, 1);
});

test("S4-021c a popular entry refreshes more often than a normal one", { skip }, async () => {
  const popular = refreshIntervalMs(0);
  const normal = refreshIntervalMs(5);
  assert.ok(popular > 0 && normal > 0, "intervals must be positive");
  assert.ok(popular < normal, `popular interval ${popular} must be shorter than normal ${normal}`);
});

test("S4-021d selection ranks demand per region and the key is tenant-neutral", { skip }, async () => {
  // H1 searched three times, H2 once. Two different agencies searched H1: one cache entry.
  await logSearch(H1, REGION, AGENCY_A);
  await logSearch(H1, REGION, AGENCY_B);
  await logSearch(H1, REGION, AGENCY_A);
  await logSearch(H2, REGION, AGENCY_A);
  // A H2 search in another region must not leak into this region's selection.
  await logSearch(H2, OTHER_REGION, AGENCY_A);

  const ranked = await selectCachedHotelDates(pool, { regionId: REGION, now: new Date(), windowDays: 30, limit: 10 });
  assert.equal(ranked[0], keyOf(H1), "the most searched hotel-date must rank first");
  assert.ok(ranked.includes(keyOf(H2)));
  assert.equal(ranked.length, 2, "one entry per hotel-date, not per search row or agency");

  for (const key of ranked)
    assert.equal(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}/i.test(key)
      && (key.includes(AGENCY_A) || key.includes(AGENCY_B)), false,
      `cache key must not contain an agency id: ${key}`);

  // The same hotel-date selected through a different agency yields the same key.
  assert.equal(keyOf(H1), cacheKey({ regionId: REGION, hotelId: H1, checkIn: IN, checkOut: OUT, rooms: 1, adults: 2, children: 0 }));
});
