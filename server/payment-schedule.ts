const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 24 * 60 * 60 * 1000;

function toIso(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function parseCheckOut(checkOut: string): number {
  const match = ISO_DATE.exec(checkOut);
  if (!match) throw new Error(`INVALID_CHECK_OUT_DATE: ${checkOut}`);
  const ms = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (toIso(ms) !== checkOut) throw new Error(`INVALID_CHECK_OUT_DATE: ${checkOut}`);
  return ms;
}

export function firstFridayTwoWeeksAfter(checkOut: string): string {
  return payoutDate(checkOut, null, null);
}

/**
 * S1-102: due date = first `weekday` (ISO 1..7) on or after check-out + `offsetDays`.
 * Both null keeps the platform default (14 days, Friday). The caller validates the pair first;
 * the guards here make a half-set or out-of-range override fail loudly instead of guessing.
 */
export function payoutDate(checkOut: string, offsetDays: number | null, weekday: number | null): string {
  if ((offsetDays === null) !== (weekday === null)) throw new Error("INVALID_PAYOUT_OVERRIDE: both fields are required together");
  if (offsetDays !== null && (!Number.isInteger(offsetDays) || offsetDays < 0 || offsetDays > 180))
    throw new Error(`INVALID_PAYOUT_OFFSET: ${offsetDays}`);
  if (weekday !== null && (!Number.isInteger(weekday) || weekday < 1 || weekday > 7))
    throw new Error(`INVALID_PAYOUT_WEEKDAY: ${weekday}`);

  const offset = offsetDays ?? 14;
  const target = weekday ?? 5; // Friday
  const base = parseCheckOut(checkOut) + offset * DAY_MS;
  const isoDay = new Date(base).getUTCDay() || 7; // Date#getUTCDay is 0..6 with Sunday = 0; ISO is 1..7.
  return toIso(base + ((target - isoDay + 7) % 7) * DAY_MS);
}
