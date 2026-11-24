// RR5 (S1-136, RR-S1-09): price freshness contract, pure core. No DB, no routes, no scheduler.
// A rebooking comparison may only use prices and an FX snapshot captured at most one hour ago.
// An older snapshot is REFUSED with a typed STALE_SNAPSHOT error, never silently used as if it were current.
// A future, NaN or unreadable timestamp is refused the same way: an unknown age is not a fresh age.
// The caller passes `now`, so the contract has no hidden clock and tests can use a fake one.

/** One hour: the owner's limit for a published rate change to be live in a comparison. */
export const PRICE_MAX_AGE_SECONDS = 3600;

export interface SnapshotFreshnessInput {
  /** When the price or FX snapshot was captured: ISO string, epoch milliseconds or Date. */
  capturedAt: string | number | Date;
  /** The clock used for the comparison: ISO string, epoch milliseconds or Date. Required. */
  now: string | number | Date;
}

export class StaleSnapshotError extends Error {
  readonly code = "STALE_SNAPSHOT" as const;
  /** Age in seconds when it could be measured; null for an unreadable or future timestamp. */
  readonly ageSeconds: number | null;

  constructor(ageSeconds: number | null) {
    super(ageSeconds === null
      ? "STALE_SNAPSHOT: snapshot timestamp is unreadable or in the future"
      : `STALE_SNAPSHOT: snapshot is ${ageSeconds} s old (max ${PRICE_MAX_AGE_SECONDS} s)`);
    this.name = "StaleSnapshotError";
    this.ageSeconds = ageSeconds;
  }
}

function toEpochMs(value: string | number | Date): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value;
  return typeof value === "string" ? Date.parse(value) : Number.NaN;
}

/** Age in seconds, or null when either timestamp is unreadable. */
function ageSecondsOf(input: SnapshotFreshnessInput): number | null {
  const capturedMs = toEpochMs(input?.capturedAt);
  const nowMs = toEpochMs(input?.now);
  if (!Number.isFinite(capturedMs) || !Number.isFinite(nowMs)) return null;
  return (nowMs - capturedMs) / 1000;
}

/** True only for a readable timestamp in [capturedAt, capturedAt + 3600 s]. */
export function isFresh(input: SnapshotFreshnessInput): boolean {
  const ageSeconds = ageSecondsOf(input);
  return ageSeconds !== null && ageSeconds >= 0 && ageSeconds <= PRICE_MAX_AGE_SECONDS;
}

/** Refuses a snapshot that is older than one hour, in the future, or unreadable. */
export function assertFreshSnapshot(input: SnapshotFreshnessInput): void {
  const ageSeconds = ageSecondsOf(input);
  if (ageSeconds === null) throw new StaleSnapshotError(null);
  if (ageSeconds < 0) throw new StaleSnapshotError(null);
  const tooOld = ageSeconds > PRICE_MAX_AGE_SECONDS;
  if (tooOld) throw new StaleSnapshotError(ageSeconds);
}
