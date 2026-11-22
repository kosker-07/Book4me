// RR1 (RR-S1-01..03): pure RateRelay bid rules. No DB, no scheduler, no supplier calls.
// A bid wins only when it undercuts the current cost, and any best valid bid, by at least
// USD 10 converted with the captured ECB snapshot. All comparisons happen in EUR minor units;
// equal bids are rejected, so no tie-break exists.
import type { FxRate } from "../fx";
import { convertMinor } from "../pricing";

export const MIN_ADVANTAGE_USD = 10;

export interface BidAmount {
  amountMinor: number;
  currency: string;
  digits?: number;
}

/** Captured FX snapshot: EUR per currency unit, plus when it was taken. */
export interface BidFx {
  rates: ReadonlyMap<string, FxRate>;
  capturedAt: string;
}

export type BidReason =
  | "OK"
  | "AT_OR_ABOVE_CURRENT"
  | "INSUFFICIENT_IMPROVEMENT"
  | "EQUAL_TO_BEST"
  | "NOT_BETTER_THAN_BEST"
  | "INVALID_AMOUNT"
  | "MISSING_FX";

export interface BidEvaluation { eligible: boolean; reason: BidReason }

const EUR_DIGITS = 2;
const reject = (reason: BidReason): BidEvaluation => ({ eligible: false, reason });

function validMoney(m: BidAmount | null): boolean {
  return !!m && Number.isSafeInteger(m.amountMinor) && m.amountMinor >= 0
    && typeof m.currency === "string" && m.currency.length > 0
    && (m.digits === undefined || (Number.isInteger(m.digits) && m.digits >= 0 && m.digits <= 4));
}

function validSnapshot(fx: BidFx | null | undefined): fx is BidFx {
  return !!fx && typeof fx.capturedAt === "string" && fx.capturedAt.trim() !== ""
    && !!fx.rates && typeof (fx.rates as ReadonlyMap<string, FxRate>).get === "function";
}

function eurPerUnit(currency: string, fx: BidFx): number | null {
  if (currency === "EUR") return 1;
  const rate = fx.rates.get(currency);
  if (!rate) return null;
  const value = Number(rate.eurPerUnit);
  return Number.isFinite(value) && value > 0 ? value : null;
}

function toEurMinor(m: BidAmount, fx: BidFx): number | null {
  const rate = eurPerUnit(m.currency, fx);
  return rate === null ? null : convertMinor(m.amountMinor, m.digits ?? 2, rate, EUR_DIGITS, 1);
}

export function evaluateBid(
  currentCost: BidAmount, bestValid: BidAmount | null, bid: BidAmount, fx: BidFx
): BidEvaluation {
  if (!validSnapshot(fx)) return reject("MISSING_FX");
  if (!validMoney(currentCost) || !validMoney(bid) || (bestValid !== null && !validMoney(bestValid)))
    return reject("INVALID_AMOUNT");

  const usdRate = eurPerUnit("USD", fx);
  const currentEur = toEurMinor(currentCost, fx);
  const bidEur = toEurMinor(bid, fx);
  if (usdRate === null || currentEur === null || bidEur === null) return reject("MISSING_FX");

  const threshold = convertMinor(MIN_ADVANTAGE_USD * 100, 2, usdRate, EUR_DIGITS, 1);
  const advantage = currentEur - bidEur;
  if (advantage <= 0) return reject("AT_OR_ABOVE_CURRENT");
  if (advantage < threshold) return reject("INSUFFICIENT_IMPROVEMENT");

  if (bestValid !== null) {
    const bestEur = toEurMinor(bestValid, fx);
    if (bestEur === null) return reject("MISSING_FX");
    const improvement = bestEur - bidEur;
    if (improvement === 0) return reject("EQUAL_TO_BEST");
    if (improvement < 0) return reject("NOT_BETTER_THAN_BEST");
    if (improvement < threshold) return reject("INSUFFICIENT_IMPROVEMENT");
  }
  return { eligible: true, reason: "OK" };
}
