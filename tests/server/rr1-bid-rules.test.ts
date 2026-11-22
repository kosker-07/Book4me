// RR1 (RR-S1-01..03, RR-S1-09 part): RateRelay bid rules, pure core.
// Owner decisions: a bid wins only if its comparable total cost is at least USD 10 (FX equivalent)
// below the current reservation cost; each new bid must beat the best valid bid by at least the same
// USD 10 equivalent; equal bids are rejected; submitted bids are immutable.
//
// Contract implemented by server/rateRelay/bidRules.ts in step 2:
//   export const MIN_ADVANTAGE_USD = 10
//   export function evaluateBid(currentCost, bestValid, bid, fx): { eligible, reason }
// Amounts are minor units with their currency; fx is the captured ECB snapshot (EUR per unit) and
// carries a capturedAt timestamp. All comparisons happen in EUR; a missing rate or snapshot is
// MISSING_FX, never a silent zero rate. No tie-break: equal bids are rejected.
import test from "node:test";
import assert from "node:assert/strict";
import * as bidRules from "../../server/rateRelay/bidRules";
import { evaluateBid, MIN_ADVANTAGE_USD, type BidAmount, type BidFx } from "../../server/rateRelay/bidRules";
import type { FxRate } from "../../server/fx";

const USD = (eurPerUnit: string): FxRate =>
  ({ currency: "USD", eurPerUnit, historyId: 7, source: "ECB", validAt: "2026-11-21T14:00:00.000Z" });

function snapshot(usdEurPerUnit = "1", extra: readonly FxRate[] = []): BidFx {
  const rates = new Map<string, FxRate>([["USD", USD(usdEurPerUnit)]]);
  for (const rate of extra) rates.set(rate.currency, rate);
  return { rates, capturedAt: "2026-11-22T12:00:00.000Z" };
}

const money = (amountMinor: number, currency = "EUR", digits = 2): BidAmount => ({ amountMinor, currency, digits });

test("RR-S1-01 bid must be at least USD 10 equivalent below the current cost", () => {
  const fx = snapshot("1");                       // 1 USD = 1 EUR, so USD 10 = 1000 minor
  const current = money(100000);                   // 1000.00 EUR

  assert.equal(MIN_ADVANTAGE_USD, 10);
  assert.deepEqual(evaluateBid(current, null, money(99000), fx), { eligible: true, reason: "OK" });

  assert.deepEqual(evaluateBid(current, null, money(99001), fx),
    { eligible: false, reason: "INSUFFICIENT_IMPROVEMENT" });
  assert.deepEqual(evaluateBid(current, null, money(100000), fx),
    { eligible: false, reason: "AT_OR_ABOVE_CURRENT" });
  assert.deepEqual(evaluateBid(current, null, money(100001), fx),
    { eligible: false, reason: "AT_OR_ABOVE_CURRENT" });
});

test("RR-S1-01 threshold follows the captured FX rate (USD 10 equivalent, not 10 EUR)", () => {
  const fx = snapshot("0.9");                      // 1 USD = 0.90 EUR, so USD 10 = 900 minor
  const current = money(100000);

  assert.deepEqual(evaluateBid(current, null, money(99100), fx), { eligible: true, reason: "OK" });
  assert.deepEqual(evaluateBid(current, null, money(99101), fx),
    { eligible: false, reason: "INSUFFICIENT_IMPROVEMENT" });
});

test("RR-S1-01 converts a non-EUR bid with the same captured snapshot", () => {
  const tryRate: FxRate = { currency: "TRY", eurPerUnit: "0.025", historyId: 8, source: "ECB", validAt: "2026-11-21T14:00:00.000Z" };
  const fx = snapshot("1", [tryRate]);
  // 39,600.00 TRY * 0.025 = 990.00 EUR, exactly USD 10 below 1000.00 EUR at parity.
  assert.deepEqual(evaluateBid(money(100000), null, money(3960000, "TRY"), fx),
    { eligible: true, reason: "OK" });
  // 40 minor units higher (0.40 TRY = 0.01 EUR) leaves 999 minor of advantage.
  assert.deepEqual(evaluateBid(money(100000), null, money(3960040, "TRY"), fx),
    { eligible: false, reason: "INSUFFICIENT_IMPROVEMENT" });
});

test("RR-S1-02 a new bid must beat the best valid bid by the same USD 10 equivalent", () => {
  const fx = snapshot("1");
  const current = money(100000);
  const best = money(98000);

  assert.deepEqual(evaluateBid(current, best, money(97000), fx), { eligible: true, reason: "OK" });
  assert.deepEqual(evaluateBid(current, best, money(97001), fx),
    { eligible: false, reason: "INSUFFICIENT_IMPROVEMENT" });
  assert.deepEqual(evaluateBid(current, best, money(98500), fx),
    { eligible: false, reason: "NOT_BETTER_THAN_BEST" });
});

test("RR-S1-02 equal bids are rejected, with no tie-break", () => {
  const fx = snapshot("1");
  const current = money(100000);
  const best = money(97000);
  assert.deepEqual(evaluateBid(current, best, money(97000), fx), { eligible: false, reason: "EQUAL_TO_BEST" });

  const custom = snapshot("0.9");
  assert.deepEqual(evaluateBid(current, money(98500), money(98500), custom),
    { eligible: false, reason: "EQUAL_TO_BEST" });
});

test("RR-S1-03 a submitted (frozen) bid is never mutated and no update API exists", () => {
  const fx = snapshot("1");
  const current = Object.freeze(money(100000));
  const bid = Object.freeze(money(99000));

  assert.deepEqual(evaluateBid(current, null, bid, fx), { eligible: true, reason: "OK" });
  assert.equal(current.amountMinor, 100000);
  assert.equal(bid.amountMinor, 99000);

  for (const name of ["updateBid", "amendBid", "editBid", "withdrawBid"]) {
    assert.equal((bidRules as Record<string, unknown>)[name], undefined,
      `${name} must not exist: submitted bids are immutable`);
  }
});

test("RR-S1-01/RR-S1-09 an invalid amount or a missing FX snapshot is never eligible", () => {
  const fx = snapshot("1");
  const current = money(100000);

  assert.deepEqual(evaluateBid(current, null, money(-1), fx), { eligible: false, reason: "INVALID_AMOUNT" });
  assert.deepEqual(evaluateBid(current, null, money(1.5), fx), { eligible: false, reason: "INVALID_AMOUNT" });
  assert.deepEqual(evaluateBid(money(Number.NaN), null, money(99000), fx),
    { eligible: false, reason: "INVALID_AMOUNT" });

  const noUsd: BidFx = { rates: new Map(), capturedAt: "2026-11-22T12:00:00.000Z" };
  assert.deepEqual(evaluateBid(current, null, money(99000), noUsd), { eligible: false, reason: "MISSING_FX" });

  const noTimestamp: BidFx = { rates: snapshot("1").rates, capturedAt: "" };
  assert.deepEqual(evaluateBid(current, null, money(99000), noTimestamp), { eligible: false, reason: "MISSING_FX" });

  const badRate: BidFx = { rates: new Map([["USD", USD("0")]]), capturedAt: "2026-11-22T12:00:00.000Z" };
  assert.deepEqual(evaluateBid(current, null, money(99000), badRate), { eligible: false, reason: "MISSING_FX" });
});
