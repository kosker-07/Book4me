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
  const base = parseCheckOut(checkOut) + 14 * DAY_MS;
  const dayOfWeek = new Date(base).getUTCDay();
  const daysUntilFriday = (5 - dayOfWeek + 7) % 7;
  return toIso(base + daysUntilFriday * DAY_MS);
}
