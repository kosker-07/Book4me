// Private test clock for deterministic contract-health expiry checks via HTTP.
// Not exposed through any route; only tests may import and adjust it.
let _now: number | null = null;

export function testClockNow(): number {
  return _now ?? Date.now();
}

export function setTestClock(ms: number | null): void {
  _now = ms;
}

export function testClockDateStr(): string {
  return new Date(testClockNow()).toISOString().slice(0, 10);
}
