// RR3 (S1-133): pure RateRelay rebooking revenue share. No DB, no migration, no routes, no stacking
// with the RR1 bid rules. Revenue belongs to the operator: an operator's own rebooking keeps 100%,
// a rebooking triggered by a DMC splits 50/50, and an odd minor unit goes to the operator so the
// two shares always add back to the original amount.
export type RevenueShareActor = "OPERATOR" | "DMC";

export interface RevenueShareInput {
  amountMinor: number;
  currency: string;
  actor: RevenueShareActor;
}

export interface RevenueShareSplit {
  operatorMinor: number;
  dmcMinor: number;
}

export type RevenueShareErrorCode = "INVALID_AMOUNT" | "INVALID_CURRENCY" | "UNKNOWN_ACTOR";

export class RevenueShareError extends Error {
  readonly code: RevenueShareErrorCode;

  constructor(code: RevenueShareErrorCode, message: string) {
    super(message);
    this.name = "RevenueShareError";
    this.code = code;
  }
}

const DMC_DIVISOR = 2;

export function splitRebookingRevenue(input: RevenueShareInput): RevenueShareSplit {
  const amountMinor = input?.amountMinor;
  if (typeof amountMinor !== "number" || !Number.isSafeInteger(amountMinor) || amountMinor < 0) {
    throw new RevenueShareError(
      "INVALID_AMOUNT",
      `revenue share: amountMinor must be a non-negative safe integer, got ${String(amountMinor)}`,
    );
  }

  const currency = input?.currency;
  if (typeof currency !== "string" || currency.trim() === "") {
    throw new RevenueShareError("INVALID_CURRENCY", "revenue share: currency must be a non-empty string");
  }

  if (input.actor === "OPERATOR") return { operatorMinor: amountMinor, dmcMinor: 0 };

  if (input.actor === "DMC") {
    const dmcMinor = Math.floor(amountMinor / DMC_DIVISOR);
    return { operatorMinor: amountMinor - dmcMinor, dmcMinor };
  }

  throw new RevenueShareError("UNKNOWN_ACTOR", `revenue share: unknown actor ${String(input.actor)}`);
}
