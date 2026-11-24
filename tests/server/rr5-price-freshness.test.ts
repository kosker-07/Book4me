// RR5 (S1-136, RR-S1-09): price freshness contract, pure core.
// Owner decision: a published rate change must be live for comparison within one hour, and the FX snapshot
// used for a comparison must be captured consistently with a timestamp. A snapshot older than 3600 s is
// REFUSED with an explicit STALE_SNAPSHOT error; a future, NaN or unreadable timestamp is refused too.
// Nothing here reads the database: the caller supplies `now`, so the contract has no hidden clock.
//
// Contract implemented by server/rateRelay/freshness.ts in step 2:
//   export const PRICE_MAX_AGE_SECONDS = 3600
//   export class StaleSnapshotError extends Error { code: "STALE_SNAPSHOT"; ageSeconds: number | null }
//   export function isFresh({ capturedAt, now }): boolean
//   export function assertFreshSnapshot({ capturedAt, now }): void   // throws StaleSnapshotError
import test from "node:test";
import assert from "node:assert/strict";
import {
  PRICE_MAX_AGE_SECONDS,
  StaleSnapshotError,
  assertFreshSnapshot,
  isFresh,
  type SnapshotFreshnessInput,
} from "../../server/rateRelay/freshness";
import type { FxRate } from "../../server/fx";

const T0 = "2026-11-24T09:00:00.000Z";
const T0_MS = Date.parse(T0);
const at = (seconds: number): string => new Date(T0_MS + seconds * 1000).toISOString();

function assertStale(fn: () => void, message: string): StaleSnapshotError {
  try {
    fn();
  } catch (error) {
    assert.ok(error instanceof StaleSnapshotError, `${message}: expected StaleSnapshotError, got ${String(error)}`);
    assert.equal(error.code, "STALE_SNAPSHOT", `${message}: typed code`);
    return error;
  }
  assert.fail(`${message}: expected a STALE_SNAPSHOT error, but the call returned`);
}

test("S1-136a snapshot at exactly 3600 s is fresh", () => {
  assert.equal(PRICE_MAX_AGE_SECONDS, 3600, "one hour, in seconds");

  assert.equal(isFresh({ capturedAt: T0, now: at(0) }), true, "age 0");
  assert.equal(isFresh({ capturedAt: T0, now: at(3599) }), true, "one second below the limit");
  assert.equal(isFresh({ capturedAt: T0, now: at(3600) }), true, "exactly 3600 s is inside the limit");

  assert.doesNotThrow(() => assertFreshSnapshot({ capturedAt: T0, now: at(0) }));
  assert.doesNotThrow(() => assertFreshSnapshot({ capturedAt: T0, now: at(3600) }));

  // Epoch milliseconds and Date are accepted too, so callers need no ad-hoc parsing.
  const epoch: SnapshotFreshnessInput = { capturedAt: T0_MS, now: T0_MS + 3600 * 1000 };
  assert.equal(isFresh(epoch), true);
  assert.doesNotThrow(() => assertFreshSnapshot({ capturedAt: new Date(T0), now: new Date(T0_MS + 3600 * 1000) }));
});

test("S1-136b snapshot older than 3600 s is refused", () => {
  assert.equal(isFresh({ capturedAt: T0, now: at(3601) }), false, "3601 s is stale");
  assert.equal(isFresh({ capturedAt: T0, now: at(86_400) }), false, "one day is stale");

  const error = assertStale(
    () => assertFreshSnapshot({ capturedAt: T0, now: at(3601) }),
    "3601 s snapshot",
  );
  assert.equal(error.ageSeconds, 3601, "the refusal reports the actual age");
  assert.match(error.message, /STALE_SNAPSHOT/);

  assertStale(() => assertFreshSnapshot({ capturedAt: T0, now: at(86_400) }), "one-day-old snapshot");
});

test("S1-136c future or NaN timestamp is refused", () => {
  assertStale(() => assertFreshSnapshot({ capturedAt: at(1), now: T0 }), "captured 1 s in the future");
  assertStale(() => assertFreshSnapshot({ capturedAt: at(3600), now: T0 }), "captured 1 h in the future");
  assertStale(() => assertFreshSnapshot({ capturedAt: Number.NaN, now: T0_MS }), "NaN capturedAt");
  assertStale(() => assertFreshSnapshot({ capturedAt: "not-a-date", now: T0 }), "unreadable capturedAt");
  assertStale(() => assertFreshSnapshot({ capturedAt: T0, now: Number.NaN }), "NaN now");
  assertStale(
    () => assertFreshSnapshot({ capturedAt: T0, now: "not-a-date" }),
    "unreadable now",
  );

  assert.equal(isFresh({ capturedAt: at(1), now: T0 }), false, "future is never fresh");
  assert.equal(isFresh({ capturedAt: Number.NaN, now: T0_MS }), false, "NaN is never fresh");
});

test("S1-136d FX snapshot for evaluateBid inputs is refused when stale", () => {
  // evaluateBid (RR1) compares with a captured FX snapshot shaped { rates, capturedAt }. RR5 guards that
  // exact snapshot before any comparison, so a stale snapshot cannot reach the bid math.
  const usd: FxRate = { currency: "USD", eurPerUnit: "0.92", historyId: 7, source: "ECB", validAt: T0 };
  const fx: { rates: ReadonlyMap<string, FxRate>; capturedAt: string } = {
    rates: new Map([["USD", usd]]),
    capturedAt: T0,
  };

  assert.equal(isFresh({ capturedAt: fx.capturedAt, now: at(1800) }), true, "30-minute-old FX is usable");
  assert.doesNotThrow(() => assertFreshSnapshot({ capturedAt: fx.capturedAt, now: at(3600) }));

  assert.equal(isFresh({ capturedAt: fx.capturedAt, now: at(3601) }), false, "stale FX is rejected");
  const error = assertStale(
    () => assertFreshSnapshot({ capturedAt: fx.capturedAt, now: at(3601) }),
    "stale FX snapshot",
  );
  assert.equal(error.ageSeconds, 3601);
});

test("S1-136e a published price change is visible within the window", () => {
  // Fake clock and fake price store: the comparison reads the store and may only use a snapshot that is
  // still fresh. A change published inside the hour must be visible; an older snapshot must be refused
  // rather than quietly serving the previous value.
  const prices = new Map<string, number>([["hotel-1", 10_000]]);
  const capturedAt = T0;
  const readForComparison = (now: string): number => {
    assertFreshSnapshot({ capturedAt, now });
    return prices.get("hotel-1")!;
  };

  assert.equal(readForComparison(at(0)), 10_000, "initial price");
  prices.set("hotel-1", 9_000); // published at T0 + 0 s
  assert.equal(readForComparison(at(1)), 9_000, "change visible one second later");
  assert.equal(readForComparison(at(3599)), 9_000, "still visible just inside the hour");
  assert.equal(readForComparison(at(3600)), 9_000, "boundary of the window is still allowed");

  assertStale(() => readForComparison(at(3601)), "comparison refuses the old snapshot after one hour");
});
