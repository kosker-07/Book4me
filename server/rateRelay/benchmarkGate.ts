// RR4 (RR-S1-08): pure benchmark gate. No DB, no routes, no ledger.
// A DMC sees the benchmark only when the operator enabled it for that DMC (default OFF).
// The view compares the SAME hotel only, with the operator margin included in every price, and
// exposes nothing but the caller's own rank, the best price and the currency.
import type { FxRate } from "../fx";
import { convertMinor, parseMinor } from "../pricing";

const EUR_DIGITS = 2;

export interface BenchmarkEntry {
  hotelId: string;
  dmcId: string;
  /** Net amount in the entry currency, in minor units of `digits`. */
  netMinor: number;
  currency: string;
  digits?: number;
  /** Operator margin added on top of the net amount, in percent (2 decimals). */
  operatorMarginPct?: number;
}

export interface BenchmarkFx {
  rates: ReadonlyMap<string, FxRate>;
  capturedAt: string;
}

export interface BenchmarkInput {
  enabled?: boolean;
  hotelId: string;
  ownDmcId: string;
  entries: readonly BenchmarkEntry[];
  fx?: BenchmarkFx | null;
}

export type BenchmarkView =
  | { visible: false }
  | { visible: true; ownRank: number | null; bestPrice: number | null; currency: string | null };

const HIDDEN: BenchmarkView = Object.freeze({ visible: false }) as BenchmarkView;

function validEntry(e: BenchmarkEntry): boolean {
  if (!e || typeof e.hotelId !== "string" || e.hotelId === "") return false;
  if (typeof e.dmcId !== "string" || e.dmcId === "") return false;
  if (!Number.isSafeInteger(e.netMinor) || e.netMinor < 0) return false;
  if (typeof e.currency !== "string" || e.currency === "") return false;
  if (e.digits !== undefined && !(Number.isInteger(e.digits) && e.digits >= 0 && e.digits <= 4)) return false;
  return true;
}

function eurPerUnit(currency: string, fx: BenchmarkFx | null | undefined): string | number | null {
  if (currency === "EUR") return 1;
  const rate = fx?.rates?.get(currency);
  if (!rate) return null;
  const value = Number(rate.eurPerUnit);
  return Number.isFinite(value) && value > 0 ? rate.eurPerUnit : null;
}

/** Margin is applied in the entry currency, then converted to EUR minor units (half-up). */
function comparableEurMinor(e: BenchmarkEntry, fx: BenchmarkFx | null | undefined): number | null {
  const marginPct = e.operatorMarginPct ?? 0;
  if (!Number.isFinite(marginPct) || marginPct < 0) return null;
  const rate = eurPerUnit(e.currency, fx);
  if (rate === null) return null;
  const basisPoints = BigInt(parseMinor(marginPct, 2));
  const digits = e.digits ?? 2;
  const withMargin = Number((2n * BigInt(e.netMinor) * (10000n + basisPoints) + 10000n) / 20000n);
  return convertMinor(withMargin, digits, rate, EUR_DIGITS, 1);
}

export function buildBenchmarkView(input: BenchmarkInput): BenchmarkView {
  if (input?.enabled !== true) return HIDDEN;

  const sameHotel = input.entries.filter((e) => validEntry(e) && e.hotelId === input.hotelId);
  let best: number | null = null;
  let ownBest: number | null = null;
  for (const entry of sameHotel) {
    const price = comparableEurMinor(entry, input.fx);
    if (price === null) continue;
    if (best === null || price < best) best = price;
    if (entry.dmcId === input.ownDmcId && (ownBest === null || price < ownBest)) ownBest = price;
  }

  if (best === null) return { visible: true, ownRank: null, bestPrice: null, currency: null };
  let ownRank: number | null = null;
  if (ownBest !== null) {
    ownRank = 1;
    for (const entry of sameHotel) {
      const price = comparableEurMinor(entry, input.fx);
      if (price !== null && price < ownBest) ownRank += 1;
    }
  }
  return { visible: true, ownRank, bestPrice: best, currency: "EUR" };
}

export function validateImmediateDiscount(pct: unknown): boolean {
  return typeof pct === "number" && Number.isFinite(pct) && pct > 0 && pct < 100;
}
