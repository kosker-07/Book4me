// S1-213: one maximum-stay rule for search, booking and drafts.
// The default is 21 nights. A hotel contract may override it (max_stay_nights), but no stay may
// exceed the absolute ceiling of 60 nights, which validateStay also enforces on the request itself.

/** Maximum stay when the contract sets no override. */
export const DEFAULT_MAX_STAY_NIGHTS = 21;

/** Absolute ceiling for a stay, whatever the contract says. */
export const ABSOLUTE_MAX_STAY_NIGHTS = 60;

/** The effective maximum stay for one offer: the contract's own limit, clamped to the absolute ceiling.
 *  A missing or unusable contract limit falls back to the 21-night default. */
export function effectiveMaxStayNights(contractMaxStayNights?: number | string | null): number {
  if (contractMaxStayNights === null || contractMaxStayNights === undefined) return DEFAULT_MAX_STAY_NIGHTS;
  const value = typeof contractMaxStayNights === "string" ? Number(contractMaxStayNights.trim() || NaN) : Number(contractMaxStayNights);
  if (!Number.isFinite(value) || value < 1) return DEFAULT_MAX_STAY_NIGHTS;
  return Math.min(Math.floor(value), ABSOLUTE_MAX_STAY_NIGHTS);
}
