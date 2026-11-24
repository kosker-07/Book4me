// S4.5/S4.14 Hotelbeds CONTENT API sync — tests first (mocked HTTP, real throwaway PostgreSQL).
// Required: DATABASE_URL pointing to a THROWAWAY database. In CI (CI=true) a missing DATABASE_URL is a failure.
//
// Contract the sync module must satisfy (server/suppliers/hotelbeds/content-sync.ts):
//   createHotelbedsContentSync({ env, fetch, sql, now, destinations? })
//     .run() -> { status: "ok", pages, hotels, updated } | { status: "disabled", reason }
// Paging: GET /hotel-content-api/1.0/hotels?from=1&to=1000&fields=all, then from=1001&to=2000, ...
// Incremental: the request carries lastUpdateTime = the newest supplier_hotels.last_update already stored.
// Storage: supplier_hotels holds one row per supplier hotel; supplier_codes holds room/board/category/destination
// codes. No mapping to our hotels happens here (Hotelbeds forbids mapping in the test environment).
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";

const DB_URL = process.env.DATABASE_URL;
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "integration-test-secret-at-least-32-chars";
if (!DB_URL && process.env.CI) throw new Error("DATABASE_URL is required for integration tests in CI.");
const skip = DB_URL ? false : "DATABASE_URL not set; integration tests skipped locally";

const PAGE = 1000;
const KEY = "content-key", SECRET = "content-secret";
const NOW = 1_700_000_000_000;
const LAST_UPDATE = "2026-11-01T00:00:00";

let pool: any;
let sync: typeof import("../../server/suppliers/hotelbeds/content-sync");

const hotel = (code: number, destination = "PMI", extra: Record<string, unknown> = {}) => ({
  code,
  name: { content: `Hotel ${code}` },
  categoryCode: "4EST",
  destinationCode: destination,
  coordinates: { latitude: 39.5, longitude: 2.6 },
  address: { content: `Carrer ${code}` },
  images: [{ path: `https://photos.test/${code}-1.jpg` }, { path: `https://photos.test/${code}-2.jpg` }],
  lastUpdateTime: LAST_UPDATE,
  rooms: [{ roomCode: "DBL.ST", roomType: "Double Standard", characteristicCode: "DBL" }],
  boards: [{ boardCode: "BB", boardName: "Bed and Breakfast" }],
  ...extra,
});

type Call = { url: string; init: any };
function recorder(handler: (call: Call, index: number) => unknown) {
  const calls: Call[] = [];
  const fetch = async (url: any, init: any) => {
    const call = { url: String(url), init };
    calls.push(call);
    return new Response(JSON.stringify(handler(call, calls.length - 1)), { status: 200, headers: { "content-type": "application/json" } });
  };
  return { calls, fetch };
}

/** Two pages: PAGE hotels in PMI, then three in AYT, so paging stops on the short page. */
function twoPageHandler(overrides: (call: Call, index: number) => unknown = () => undefined) {
  return (call: Call, index: number) => {
    const overridden = overrides(call, index);
    if (overridden !== undefined) return overridden;
    const url = new URL(call.url);
    const from = Number(url.searchParams.get("from"));
    const hotels = from === 1
      ? Array.from({ length: PAGE }, (_, i) => hotel(1000 + i))
      : [hotel(9001, "AYT"), hotel(9002, "AYT"), hotel(9003, "AYT")];
    return { hotels, categories: [{ code: "4EST", name: "Four Star" }], boards: [{ code: "BB" }], destinations: [{ code: "PMI" }, { code: "AYT" }] };
  };
}

const syncWith = (fetch: any, extra: Record<string, unknown> = {}) => sync.createHotelbedsContentSync({
  env: { HOTELBEDS_API_KEY: KEY, HOTELBEDS_SECRET: SECRET },
  fetch,
  sql: pool,
  now: () => NOW,
  ...extra,
});

const countRows = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows.length;

before(async () => {
  if (skip) return;
  pool = (await import("../../server/db")).pool as any;
  sync = await import("../../server/suppliers/hotelbeds/content-sync");
});

after(async () => { if (pool) await pool.end(); });

beforeEach(async () => {
  if (skip) return;
  await pool.query("TRUNCATE supplier_hotels, supplier_codes");
});

test("S4.5-1 content pages are 1000 hotels wide and every page is stored", { skip }, async () => {
  const { calls, fetch } = recorder(twoPageHandler());
  const result = await syncWith(fetch).run();

  assert.equal(calls.length, 2, "a full page must be followed by the next page");
  const first = new URL(calls[0]!.url), second = new URL(calls[1]!.url);
  assert.equal(first.pathname, "/hotel-content-api/1.0/hotels");
  assert.equal(first.searchParams.get("from"), "1");
  assert.equal(first.searchParams.get("to"), String(PAGE));
  assert.equal(second.searchParams.get("from"), String(PAGE + 1));
  assert.equal(second.searchParams.get("to"), String(2 * PAGE));
  assert.equal(calls[0]!.init.headers["Api-key"], KEY);

  assert.equal(result.status, "ok");
  assert.equal(result.pages, 2);
  assert.equal(result.hotels, PAGE + 3);
  assert.equal(await countRows("SELECT 1 FROM supplier_hotels WHERE supplier_code = 'hotelbeds'"), PAGE + 3);

  const stored = (await pool.query("SELECT * FROM supplier_hotels WHERE supplier_hotel_code = '9001'")).rows[0];
  assert.equal(stored.name, "Hotel 9001");
  assert.equal(stored.destination_code, "AYT");
  assert.equal(stored.category_code, "4EST");
  assert.equal(stored.address, "Carrer 9001");
  assert.equal(Number(stored.latitude), 39.5);
  assert.deepEqual(stored.images.map((image: any) => image.path), ["https://photos.test/9001-1.jpg", "https://photos.test/9001-2.jpg"]);
  assert.equal(stored.last_update.toISOString(), `${LAST_UPDATE}.000Z`, "the supplier lastUpdateTime must be stored for the incremental run");
});

test("S4.5-2 rooms, boards, categories and destinations land in supplier_codes once", { skip }, async () => {
  const { fetch } = recorder(twoPageHandler());
  await syncWith(fetch).run();

  const rows = (await pool.query("SELECT kind, code, supplier_code, our_code FROM supplier_codes WHERE supplier_code = 'hotelbeds' ORDER BY kind, code")).rows;
  const kinds = new Set(rows.map((row: any) => row.kind));
  assert.deepEqual([...kinds].sort(), ["board", "category", "destination", "room"]);
  assert.equal(rows.filter((row: any) => row.code === "DBL.ST" && row.kind === "room").length, 1, "a room code is stored once, not once per hotel");
  assert.equal(rows.filter((row: any) => row.kind === "destination").length, 2);
  assert.ok(rows.every((row: any) => row.our_code === null), "no mapping to our codes in the test environment");
});

test("S4.5-3 the second run asks only for updates and touches only changed hotels", { skip }, async () => {
  const first = recorder(twoPageHandler());
  await syncWith(first.fetch).run();
  const before = (await pool.query("SELECT supplier_hotel_code, name, last_update::text AS last_update FROM supplier_hotels WHERE supplier_hotel_code IN ('9001','9002') ORDER BY 1")).rows;

  const second = recorder((call) => {
    const url = new URL(call.url);
    assert.equal(url.searchParams.get("lastUpdateTime"), LAST_UPDATE, "the incremental run must start from the newest stored last_update");
    return { hotels: [hotel(9001, "AYT", { name: { content: "Hotel 9001 renamed" }, lastUpdateTime: "2026-11-19T00:00:00" })] };
  });
  const result = await syncWith(second.fetch).run();

  assert.equal(second.calls.length, 1, "a short page ends paging");
  assert.equal(result.updated, 1);
  assert.equal(await countRows("SELECT 1 FROM supplier_hotels"), PAGE + 3, "no duplicate rows");

  const after9001 = (await pool.query("SELECT name FROM supplier_hotels WHERE supplier_hotel_code = '9001'")).rows[0];
  const after9002 = (await pool.query("SELECT name, last_update::text AS last_update FROM supplier_hotels WHERE supplier_hotel_code = '9002'")).rows[0];
  const before9002 = before.find((row: any) => row.supplier_hotel_code === "9002");
  assert.equal(after9001.name, "Hotel 9001 renamed");
  assert.equal(after9002.name, "Hotel 9002");
  assert.equal(after9002.last_update, before9002.last_update, "an unchanged hotel must not be rewritten");
});

test("S4.5-4 missing credentials disable the job instead of retrying forever", { skip }, async () => {
  const { calls, fetch } = recorder(twoPageHandler());
  const disabled = sync.createHotelbedsContentSync({ env: {}, fetch, sql: pool, now: () => NOW });

  for (let run = 0; run < 3; run += 1) {
    const result = await disabled.run();
    assert.equal(result.status, "disabled");
    assert.match(String(result.reason), /HOTELBEDS_API_KEY|HOTELBEDS_SECRET/);
  }
  assert.equal(calls.length, 0, "a disabled job must not call the supplier");
  assert.equal(await countRows("SELECT 1 FROM supplier_hotels"), 0);
});

// HB-CERT G-02 (#499): the content sync shares the client host allowlist, so the production hosts
// and any unrelated host must be refused at construction, before a request can carry our key.
for (const base of [
  "https://api.hotelbeds.com",
  "https://api-mtls.hotelbeds.com",
  "https://api-secure.hotelbeds.com",
  "https://api.test.hotelbeds.com.attacker.example",
]) {
  test(`HB-CERT G-02 content sync refuses ${base}`, { skip }, async () => {
    const { calls, fetch } = recorder(twoPageHandler());
    assert.throws(() => syncWith(fetch, { baseUrl: base }), (e: any) => /not an allowed Hotelbeds test host/.test(String(e.message)));
    assert.equal(calls.length, 0);
    assert.equal(await countRows("SELECT 1 FROM supplier_hotels"), 0);
  });
}

test("HB-CERT G-02 content sync allows the sandbox hosts", { skip }, async () => {
  for (const base of ["https://api.test.hotelbeds.com", "https://api-mtls.test.hotelbeds.com"]) {
    const { calls, fetch } = recorder(() => ({ hotels: [hotel(4242)], categories: [], boards: [], destinations: [] }));
    assert.doesNotThrow(() => syncWith(fetch, { baseUrl: base }));
    await syncWith(fetch, { baseUrl: base }).run();
    assert.ok(calls[0]!.url.startsWith(`${base}/`), calls[0]!.url);
  }
});
