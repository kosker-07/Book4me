// G-06 (#499, cert item 3.8): Hotelbeds cancellation windows are in DESTINATION local time.
// A zone-less `from` ("2020-01-01T00:00:00") must never be read in the server's zone: on our UTC
// gate a Turkey policy that starts at 14:00 local (11:00Z) would otherwise flip 3 h late, and we
// would answer "free" while the supplier already charges. Display stays verbatim (3.8) — only the
// arithmetic changes.
//
// Do NOT share this parser with content-sync.ts `supplierTime`: a zone-less `lastUpdateTime` is
// UTC there, and a zone-less cancellation window is destination local here. Two supplier fields,
// two different rules.
export type SupplierPolicyTime = { instant: number | null; source: "offset" | "destination" | "unknown-zone" | "invalid" };

/** Destinations we actually call. Anything else stays UTC so CI never depends on the server zone. */
export const SUPPLIER_DESTINATION_ZONES: Record<string, string> = {
  PMI: "Europe/Madrid",
  AYT: "Europe/Istanbul",
};

export const destinationTimeZone = (destinationCode?: string | null): string =>
  SUPPLIER_DESTINATION_ZONES[String(destinationCode ?? "").trim().toUpperCase()] ?? "UTC";

const OFFSET = /(?:Z|[+-]\d{2}:?\d{2})$/i;
const WALL_CLOCK = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/;

/** The wall clock `en-US` shows for an instant in the zone, as numbers ready to compare. */
const wallClockOf = (parts: Intl.DateTimeFormatPart[]) => {
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value])) as Record<string, string>;
  const number = (type: Intl.DateTimeFormatPartTypes) => Number(values[type]);
  return [number("year"), number("month"), number("day"), number("hour") % 24, number("minute"), number("second")];
};

/**
 * Read a supplier policy window as a UTC instant.
 * An explicit offset in the string always wins; otherwise the wall clock is destination local
 * time. The offset search walks one hour at a time, so DST transitions need no special case
 * and no new dependency. Returns null only for an unparseable value.
 */
export const parseSupplierLocal = (from: unknown, timeZone = "UTC"): SupplierPolicyTime => {
  const raw = String(from ?? "").trim();
  if (!raw) return { instant: null, source: "invalid" };
  if (OFFSET.test(raw)) {
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) ? { instant: parsed, source: "offset" } : { instant: null, source: "invalid" };
  }
  const wall = WALL_CLOCK.exec(raw);
  if (!wall) return { instant: null, source: "invalid" };

  const zone = String(timeZone ?? "").trim() || "UTC";
  const naive = Date.parse(`${raw}Z`);
  if (!Number.isFinite(naive)) return { instant: null, source: "invalid" };
  if (zone === "UTC") return { instant: naive, source: "destination" };

  let unknownZone = true;
  try {
    Intl.DateTimeFormat("en-US", { timeZone: zone }).format(new Date(naive));
    unknownZone = false;
  } catch {
    unknownZone = true;
  }
  if (unknownZone) return { instant: naive, source: "unknown-zone" };

  const format = new Intl.DateTimeFormat("en-US", {
    timeZone: zone, hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
  const wanted = [Number(wall[1]), Number(wall[2]), Number(wall[3]), Number(wall[4]), Number(wall[5]), Number(wall[6] ?? "0")];
  const matches = (candidate: number) => {
    const parts = format.formatToParts(new Date(candidate));
    // A day-period marker means the formatter ignored hourCycle, so its hour is not comparable.
    if (parts.some((part) => part.type === "literal" && /[AP]M/i.test(part.value))) return false;
    const got = wallClockOf(parts);
    return got.every((value, index) => value === wanted[index]);
  };

  // Walk one hour at a time: the wall clock repeats an hour when a zone steps back and skips an
  // hour when it steps forward, so a fixed offset would be wrong twice a year.
  for (let step = 0; step <= 72; step += 1) {
    const forward = naive + step * 3_600_000;
    if (matches(forward)) return { instant: forward, source: "destination" };
    const backward = naive - step * 3_600_000;
    if (matches(backward)) return { instant: backward, source: "destination" };
  }
  return { instant: naive, source: "unknown-zone" };
};

/**
 * Fee that applies now: the last policy band whose `from` has passed. Nothing passed means free.
 * `timeZone` decides how a zone-less `from` becomes an instant; display code must never use this.
 */
export const feeAt = (policy: unknown[], now: number, timeZone = "UTC") => {
  const entries = policy.filter((entry) => entry && typeof entry === "object") as Record<string, any>[];
  const currency = entries[0]?.currency ?? "EUR";
  const applicable = entries.filter((entry) => {
    const { instant } = parseSupplierLocal(entry?.from, timeZone);
    return instant !== null && instant <= now && Number.isFinite(Number(entry?.amount));
  });
  if (!applicable.length) return { free: true, fee: { amount: "0.00", currency } };
  const entry = applicable[applicable.length - 1]!;
  const amount = Number(entry.amount);
  return amount > 0
    ? { free: false, fee: { amount: String(entry.amount), currency: entry.currency ?? currency } }
    : { free: true, fee: { amount: "0.00", currency: entry.currency ?? currency } };
};
