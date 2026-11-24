/** Buyer continuity guard (RR8 / S1-134, RR-S1-07).
 *
 *  A rebooking happens behind the buyer's back. Whatever the supplier price does, the buyer keeps the
 *  same sale price, the same booking number and the same voucher. This module is pure: it takes two
 *  snapshot objects and compares them in minor units, never through floats.
 */
import { formatMinor, parseMinor } from "../pricing";

export const BUYER_CONTINUITY_VIOLATION = "BUYER_CONTINUITY_VIOLATION";

/** Fields the buyer is promised, plus whatever supplier-side fields the caller carries along. */
export type BuyerContinuitySnapshot = {
  salePrice: string | number;
  currency: string;
  minorUnits: number;
  bookingNo: string;
  voucherHash: string;
} & Record<string, unknown>;

export interface BuyerFacingPayload {
  bookingNo: string;
  currency: string;
  salePrice: string;
  voucherHash: string;
  supplier: "BED4BOOK";
}

const fail = (field: string, detail: string): never => {
  const err = new Error(`${BUYER_CONTINUITY_VIOLATION}: ${field} ${detail}`) as Error & { code?: string };
  err.code = BUYER_CONTINUITY_VIOLATION;
  throw err;
};

const requireText = (value: unknown, field: string): string => {
  if (typeof value !== "string" || !value.trim()) fail(field, "is missing");
  return (value as string).trim();
};

const requireMinorUnits = (value: unknown): number => {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 3) fail("currency precision", "is invalid");
  return value as number;
};

/** Sale price in minor units (EUR cents, JPY yen). */
export function salePriceMinor(snapshot: BuyerContinuitySnapshot): number {
  if (typeof snapshot.currency !== "string" || !/^[A-Z]{3}$/.test(snapshot.currency)) fail("sale currency", "is invalid");
  return parseMinor(snapshot.salePrice, requireMinorUnits(snapshot.minorUnits));
}

interface Breach { field: string; detail: string }

const breachOf = (before: BuyerContinuitySnapshot, after: BuyerContinuitySnapshot): Breach | null => {
  const beforeMinor = salePriceMinor(before), afterMinor = salePriceMinor(after);
  if (before.currency !== after.currency || before.minorUnits !== after.minorUnits || beforeMinor !== afterMinor) {
    return { field: "sale price", detail: `changed: ${before.currency} ${formatMinor(beforeMinor, before.minorUnits)} -> ${after.currency} ${formatMinor(afterMinor, after.minorUnits)}` };
  }
  if (requireText(before.bookingNo, "booking number") !== requireText(after.bookingNo, "booking number")) {
    return { field: "booking number", detail: `changed: ${before.bookingNo} -> ${after.bookingNo}` };
  }
  const beforeHash = requireText(before.voucherHash, "voucher hash").toLowerCase();
  const afterHash = requireText(after.voucherHash, "voucher hash").toLowerCase();
  if (beforeHash !== afterHash) return { field: "voucher hash", detail: "changed" };
  return null;
};

/** Fails closed unless sale price, booking number and voucher hash are identical. Inputs are not touched. */
export function assertBuyerContinuity(before: BuyerContinuitySnapshot, after: BuyerContinuitySnapshot): void {
  const breach = breachOf(before, after);
  if (breach) fail(breach.field, breach.detail);
}

/** The only shape the buyer ever sees: no supplier, contract or net-cost fields survive. */
export function buyerFacingPayload(snapshot: BuyerContinuitySnapshot): BuyerFacingPayload {
  const minorUnits = requireMinorUnits(snapshot.minorUnits);
  return {
    bookingNo: requireText(snapshot.bookingNo, "booking number"),
    currency: snapshot.currency,
    salePrice: formatMinor(salePriceMinor(snapshot), minorUnits),
    voucherHash: requireText(snapshot.voucherHash, "voucher hash").toLowerCase(),
    supplier: "BED4BOOK",
  };
}
