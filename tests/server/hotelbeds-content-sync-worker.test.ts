// HB-CERT #499 G-05 — the Hotelbeds content sync must actually RUN.
// Before G-05, createHotelbedsContentSync existed but nothing called it, so cert item 5
// ("content must be persisted on our side and refreshed at least weekly") was false.
//
// Contract the worker must satisfy (server/suppliers/hotelbeds/content-sync.ts):
//   createHotelbedsContentSync({ env, fetch, sql, now })
//     -> { run(): Promise<{ status: "ok", pages, hotels, updated } | { status: "disabled", reason }> }
//     // callable factory; .run() performs one paged incremental sync.
//   startHotelbedsContentSyncWorker(intervalMs = 7 days, deps = {})
//     // scheduler registered by server/app.ts. Runs once at startup, then on the interval,
//     // and unref()s its timer so importing the app never blocks a test process.
//     // A second call is a no-op: one timer per process.
//     // process.env.HOTELBEDS_CONTENT_SYNC = "off" disables it without a code change.
//   stopHotelbedsContentSyncWorker()  // test hook: forget the timer so a later start() works.
//
// CI never reaches Hotelbeds: the sync runs against an injected SQL stub and a fetch that
// would throw. Real paging, incremental storage and SQL are covered by
// tests/server/hotelbeds-content-sync.integration.test.ts.
import test, { afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  createHotelbedsContentSync,
  startHotelbedsContentSyncWorker,
  stopHotelbedsContentSyncWorker,
} from "../../server/suppliers/hotelbeds/content-sync";

const PAGE = 1000;
const DAY = 24 * 60 * 60 * 1000;
const CRED = { HOTELBEDS_API_KEY: "k", HOTELBEDS_SECRET: "s" };

const hotel = (code: number) => ({
  code,
  name: { content: `Hotel ${code}` },
  categoryCode: "4EST",
  destinationCode: "PMI",
  lastUpdateTime: "2026-11-01T00:00:00",
  rooms: [{ roomCode: "DBL.ST", roomType: "Double Standard" }],
});

/** One short page: the sync ends after it and never asks for a second page. */
const onePage = () => new Response(JSON.stringify({
  hotels: [hotel(9001), hotel(9002)],
  categories: [{ code: "4EST", name: "Four Star" }],
  boards: [{ code: "BB", boardName: "Bed and Breakfast" }],
  destinations: [{ code: "PMI" }],
}), { status: 200, headers: { "content-type": "application/json" } });

const emptyPage = () => new Response(JSON.stringify({ hotels: [] }), {
  status: 200, headers: { "content-type": "application/json" },
});

function sqlStub(handler: (text: string) => { rows: any[] } = () => ({ rows: [] })) {
  const queries: string[] = [];
  const sql = { query: async (text: string) => { queries.push(text); return handler(text); } };
  return { sql, queries };
}

/** The newest supplier_hotels.last_update the sync reads back as its incremental cursor. */
const withStored = (newest: Date) => (text: string) =>
  /max\(last_update\)/i.test(text) ? { rows: [{ newest }] } : { rows: [] };

/** fetch that proves the worker never reaches the supplier when it must not. */
const forbiddenFetch = (async () => {
  throw new Error("the content sync must not call Hotelbeds without credentials");
}) as unknown as typeof fetch;

/** A worker harness: fake intervals, counting fetch, stubbed SQL. */
function harness(deps: { fetch?: typeof fetch; stored?: Date } = {}) {
  const stub = sqlStub(deps.stored ? withStored(deps.stored) : undefined);
  let calls = 0;
  const inner = deps.fetch ?? ((async () => onePage()) as typeof fetch);
  const fetch = (async (url: any, init?: any) => { calls++; return inner(url, init); }) as unknown as typeof fetch;
  return {
    ...stub,
    fetch,
    calls: () => calls,
    deps: { env: CRED, sql: stub.sql as never, fetch },
  };
}

/**
 * mock.timers.tick() is synchronous but sync.run() awaits fetch and SQL, so the tick only
 * queues microtasks. Yield to the real event loop a few times so the whole run() chain
 * settles before the next assertion reads the call counter. Only setInterval is mocked,
 * so setImmediate stays real.
 */
const settle = async () => { for (let i = 0; i < 4; i++) await new Promise((done) => setImmediate(done)); };

/** Advance the fake clock and let the run started by that tick finish. */
const tickAndSettle = async (ms: number) => { mock.timers.tick(ms); await settle(); };

afterEach(async () => {
  stopHotelbedsContentSyncWorker();
  await settle();
  mock.timers.reset();
  delete process.env.HOTELBEDS_CONTENT_SYNC;
});

// ---------------------------------------------------------------- createHotelbedsContentSync

test("G-05-1 without credentials the sync reports disabled and never calls the supplier", async () => {
  const { sql, queries } = sqlStub();
  const sync = createHotelbedsContentSync({ env: {}, fetch: forbiddenFetch, sql, now: () => 0 });
  const result = await sync.run();
  assert.equal(result.status, "disabled");
  assert.match(String(result.reason), /HOTELBEDS_API_KEY|HOTELBEDS_SECRET/);
  assert.equal(queries.length, 0, "a disabled sync must not read the database either");
});

test("G-05-2 with credentials one call stores the returned hotels and codes", async () => {
  let calls = 0;
  const fetch = (async () => { calls++; return onePage(); }) as unknown as typeof fetch;
  const { sql, queries } = sqlStub();
  const result = await createHotelbedsContentSync({ env: CRED, fetch, sql, now: () => 0, destinations: ["PMI"] }).run();
  assert.equal(result.status, "ok");
  assert.equal(calls, 1);
  assert.equal(result.hotels, 2);
  assert.ok(queries.some((text) => /INSERT INTO supplier_hotels/i.test(text)), "hotels must be stored");
  assert.ok(queries.some((text) => /INSERT INTO supplier_codes/i.test(text)), "codes must be stored");
});

test("G-05-3 the incremental cursor is UTC even when the server clock is not UTC", async () => {
  const urls: string[] = [];
  const fetch = (async (url: any) => { urls.push(String(url)); return emptyPage(); }) as unknown as typeof fetch;
  // 2026-11-01T00:00:00Z is 03:00 in Europe/Istanbul. A local-time cursor would ask for
  // 2026-11-01T03:00:00 and silently skip every hotel changed between 00:00Z and 03:00Z.
  const { sql } = sqlStub(withStored(new Date("2026-11-01T00:00:00Z")));
  await createHotelbedsContentSync({ env: CRED, fetch, sql, now: () => 0, destinations: ["PMI"] }).run();
  const cursor = new URL(urls[0]!).searchParams.get("lastUpdateTime");
  assert.equal(cursor, "2026-11-01T00:00:00", "the incremental cursor must be UTC, not server local time");
});

test("G-05-4 the page window is the Hotelbeds maximum of 1000 hotels", async () => {
  const urls: string[] = [];
  const fetch = (async (url: any) => { urls.push(String(url)); return emptyPage(); }) as unknown as typeof fetch;
  const { sql } = sqlStub();
  await createHotelbedsContentSync({ env: CRED, fetch, sql, now: () => 0, destinations: ["PMI"] }).run();
  const url = new URL(urls[0]!);
  assert.equal(url.pathname, "/hotel-content-api/1.0/hotels");
  assert.equal(url.searchParams.get("from"), "1");
  assert.equal(url.searchParams.get("to"), String(PAGE));
});

// ------------------------------------------------------- startHotelbedsContentSyncWorker

test("G-05-5 the worker runs at startup and then weekly", async () => {
  mock.timers.enable({ apis: ["setInterval"] });
  const h = harness();
  startHotelbedsContentSyncWorker(undefined, h.deps);
  await settle();
  assert.equal(h.calls(), 1, "the first run happens at startup, not one week later");

  await tickAndSettle(6 * DAY);
  assert.equal(h.calls(), 1, "six days must not trigger a second run");

  await tickAndSettle(DAY);
  assert.equal(h.calls(), 2, "one week must trigger the refresh");

  await tickAndSettle(14 * DAY);
  assert.equal(h.calls(), 4, "the refresh must repeat every week");
});

test("G-05-6 the default interval is seven days", async () => {
  mock.timers.enable({ apis: ["setInterval"] });
  const h = harness();
  startHotelbedsContentSyncWorker(undefined, h.deps);
  await settle();
  await tickAndSettle(7 * DAY - 60 * 60 * 1000);
  assert.equal(h.calls(), 1, "the interval must not be shorter than a week");
  await tickAndSettle(60 * 60 * 1000);
  assert.equal(h.calls(), 2, "the interval must be exactly a week");
});

test("G-05-7 HOTELBEDS_CONTENT_SYNC=off keeps the worker idle", async () => {
  mock.timers.enable({ apis: ["setInterval"] });
  const h = harness();
  process.env.HOTELBEDS_CONTENT_SYNC = "off";
  startHotelbedsContentSyncWorker(60_000, h.deps);
  await tickAndSettle(30 * 60_000);
  assert.equal(h.calls(), 0, "the off switch must not call the supplier");
  assert.equal(h.queries.length, 0, "the off switch must not read the database");
});

test("G-05-8 a second start does not add a second timer", async () => {
  mock.timers.enable({ apis: ["setInterval"] });
  const h = harness();
  startHotelbedsContentSyncWorker(DAY, h.deps);
  startHotelbedsContentSyncWorker(DAY, h.deps);
  await settle();
  assert.equal(h.calls(), 1, "the startup run happens once");
  await tickAndSettle(DAY);
  assert.equal(h.calls(), 2, "one tick, one run");
});

test("G-05-9 a supplier failure does not stop the schedule", async () => {
  mock.timers.enable({ apis: ["setInterval"] });
  const failing = (async () => new Response(JSON.stringify({ type: "RoomServiceError", message: "boom" }), { status: 503 })) as unknown as typeof fetch;
  const h = harness({ fetch: failing });
  const logged: string[] = [];
  const originalError = console.error;
  console.error = (...args: unknown[]) => { logged.push(args.map(String).join(" ")); };
  try {
    startHotelbedsContentSyncWorker(DAY, h.deps);
    await settle();
    await tickAndSettle(DAY);
  } finally {
    console.error = originalError;
  }
  assert.equal(h.calls(), 2, "a failed run must not cancel the following one");
  assert.ok(logged.some((line) => /content sync/i.test(line)), "the failure must be logged");
});

// ------------------------------------------------------------------------------- wiring

test("G-05-10 server/app.ts starts the content sync worker", () => {
  const app = readFileSync("server/app.ts", "utf8");
  assert.match(app, /startHotelbedsContentSyncWorker\s*\(/,
    "cert item 5 needs the sync scheduled by the API process (HB-CERT #499 G-05)");
  assert.match(app, /suppliers\/hotelbeds\/content-sync"/, "app.ts must import the worker from the supplier module");
});
