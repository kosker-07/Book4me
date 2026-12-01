// S4.15 (#1194): supplier query limits (S4-050/051) and the 80 % day warning (S4-055).
// Numbers live in supplier_query_limits, counters in Postgres so they survive a restart.
export const SUPPLIER_IDS = ["hotelbeds"] as const;
export type SupplierId = (typeof SUPPLIER_IDS)[number];

export type SupplierLimits = {
  supplier: string;
  perMinute: number | null;
  perDay: number | null;
  allowRegions: string[];
  denyRegions: string[];
  allowHotels: string[];
  denyHotels: string[];
  cacheFirst: boolean;
};

type Db = { query: (sql: string, params?: any[]) => Promise<{ rows: any[] }> };

const COLUMNS = "supplier, per_minute, per_day, allow_regions, deny_regions, allow_hotels, deny_hotels, cache_first";
const toLimits = (row: any): SupplierLimits => ({
  supplier: row.supplier,
  perMinute: row.per_minute === null ? null : Number(row.per_minute),
  perDay: row.per_day === null ? null : Number(row.per_day),
  allowRegions: row.allow_regions ?? [],
  denyRegions: row.deny_regions ?? [],
  allowHotels: row.allow_hotels ?? [],
  denyHotels: row.deny_hotels ?? [],
  cacheFirst: Boolean(row.cache_first)
});

export const emptyLimits = (supplier: string): SupplierLimits => ({
  supplier, perMinute: null, perDay: null,
  allowRegions: [], denyRegions: [], allowHotels: [], denyHotels: [], cacheFirst: false
});

export async function supplierLimits(db: Db, supplier: string): Promise<SupplierLimits> {
  const row = (await db.query(`SELECT ${COLUMNS} FROM supplier_query_limits WHERE supplier = $1`, [supplier])).rows[0];
  return row ? toLimits(row) : emptyLimits(supplier);
}

export async function allSupplierLimits(db: Db): Promise<SupplierLimits[]> {
  const rows = (await db.query(`SELECT ${COLUMNS} FROM supplier_query_limits`)).rows;
  const bySupplier = new Map(rows.map((row) => [row.supplier as string, toLimits(row)]));
  return SUPPLIER_IDS.map((supplier) => bySupplier.get(supplier) ?? emptyLimits(supplier));
}

const isPositiveInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0;
const isCodeList = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length <= 500 && v.every((item) => typeof item === "string" && item.trim().length > 0 && item.length <= 32);

export type LimitPatch = {
  perMinute?: number | null; perDay?: number | null;
  allowRegions?: string[]; denyRegions?: string[]; allowHotels?: string[]; denyHotels?: string[]; cacheFirst?: boolean;
};

/** Validates a PUT body: unknown keys, wrong types and allow+deny on the same list are rejected. */
export function parseLimitPatch(body: unknown): { patch?: LimitPatch; fields?: Record<string, string> } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { fields: { body: "OBJECT_REQUIRED" } };
  const source = body as Record<string, unknown>;
  const allowed = new Set(["perMinute", "perDay", "allowRegions", "denyRegions", "allowHotels", "denyHotels", "cacheFirst"]);
  const unknown = Object.keys(source).find((key) => !allowed.has(key));
  if (unknown) return { fields: { [unknown]: "UNKNOWN_FIELD" } };
  if (Object.keys(source).length === 0) return { fields: { body: "EMPTY" } };

  const patch: LimitPatch = {};
  const fields: Record<string, string> = {};
  for (const key of ["perMinute", "perDay"] as const) {
    if (!(key in source)) continue;
    const value = source[key];
    if (value === null) patch[key] = null;
    else if (isPositiveInt(value)) patch[key] = value;
    else fields[key] = "POSITIVE_INT";
  }
  for (const key of ["allowRegions", "denyRegions", "allowHotels", "denyHotels"] as const) {
    if (!(key in source)) continue;
    const value = source[key];
    if (isCodeList(value)) patch[key] = [...new Set(value.map((item) => item.trim().toUpperCase()))];
    else fields[key] = "CODE_LIST";
  }
  if ("cacheFirst" in source) {
    if (typeof source.cacheFirst === "boolean") patch.cacheFirst = source.cacheFirst;
    else fields.cacheFirst = "BOOLEAN";
  }
  if (patch.allowRegions && patch.denyRegions) fields.lists = "ALLOW_AND_DENY_REGIONS";
  if (patch.allowHotels && patch.denyHotels) fields.lists = "ALLOW_AND_DENY_HOTELS";
  return Object.keys(fields).length ? { fields } : { patch };
}

/** An allow list replaces the opposite deny list: a stale deny entry would otherwise win in the gate. */
const withoutConflictingDeny = (patch: LimitPatch): LimitPatch => {
  const out = { ...patch };
  if (out.allowRegions && !out.denyRegions) out.denyRegions = [];
  if (out.allowHotels && !out.denyHotels) out.denyHotels = [];
  return out;
};

export async function writeSupplierLimits(db: Db, supplier: string, input: LimitPatch): Promise<SupplierLimits> {
  const patch = withoutConflictingDeny(input);
  const columns: string[] = ["supplier"];
  const values: any[] = [supplier];
  const map: Record<keyof LimitPatch, string> = {
    perMinute: "per_minute", perDay: "per_day", allowRegions: "allow_regions", denyRegions: "deny_regions",
    allowHotels: "allow_hotels", denyHotels: "deny_hotels", cacheFirst: "cache_first"
  };
  for (const key of Object.keys(patch) as (keyof LimitPatch)[]) {
    columns.push(map[key]);
    values.push(patch[key]);
  }
  const placeholders = values.map((_, index) => `$${index + 1}`).join(",");
  const updates = columns.slice(1).map((column) => `${column} = EXCLUDED.${column}`).join(", ");
  const row = (await db.query(
    `INSERT INTO supplier_query_limits(${columns.join(",")}) VALUES(${placeholders})
     ON CONFLICT (supplier) DO UPDATE SET ${updates || "updated_at = now()"}, updated_at = now()
     RETURNING ${COLUMNS}`, values)).rows[0];
  return toLimits(row);
}

export type GateDecision = {
  allowed: boolean;
  limits: SupplierLimits;
  reason?: "REGION_DENIED" | "REGION_NOT_ALLOWED" | "MINUTE_CAP" | "DAY_CAP";
  warning?: { used: number; perDay: number; recipients: ["owner", "ATLAS"] };
};

const minuteStart = (now: Date) => new Date(Math.floor(now.getTime() / 60_000) * 60_000);
const dayKey = (now: Date) => now.toISOString().slice(0, 10);

/**
 * Checks region rules, then claims a query slot for the minute and for the day. The claim is one
 * atomic INSERT .. ON CONFLICT DO UPDATE .. WHERE count < cap RETURNING count, so parallel searches
 * never overrun a cap; no returned row means the cap is reached (MINUTE_CAP / DAY_CAP) and the next
 * window rolls over. A refused query is not counted.
 */
export async function checkSupplierQuery(db: Db, supplier: string, input: { region?: string | null; now?: Date } = {}): Promise<GateDecision> {
  const limits = await supplierLimits(db, supplier);
  const region = (input.region ?? "").trim().toUpperCase();
  if (region && limits.denyRegions.includes(region)) return { allowed: false, limits, reason: "REGION_DENIED" };
  if (limits.allowRegions.length && !limits.allowRegions.includes(region))
    return { allowed: false, limits, reason: "REGION_NOT_ALLOWED" };

  const now = input.now ?? new Date();
  const minute = minuteStart(now);
  const day = dayKey(now);
  // No cap still needs a scalar for the WHERE clause; integer max keeps the row insert unconditional.
  const cap = (value: number | null) => value ?? 2_147_483_647;
  const minuteClaim = (await db.query(
    `INSERT INTO supplier_query_usage_minute(supplier, window_start, count) VALUES($1,$2,1)
     ON CONFLICT (supplier, window_start) DO UPDATE SET count = supplier_query_usage_minute.count + 1
     WHERE supplier_query_usage_minute.count < $3
     RETURNING count`, [supplier, minute, cap(limits.perMinute)])).rows[0];
  if (!minuteClaim) return { allowed: false, limits, reason: "MINUTE_CAP" };
  const dayClaim = (await db.query(
    `INSERT INTO supplier_query_usage_day(supplier, day, count) VALUES($1,$2::date,1)
     ON CONFLICT (supplier, day) DO UPDATE SET count = supplier_query_usage_day.count + 1
     WHERE supplier_query_usage_day.count < $3
     RETURNING count`, [supplier, day, cap(limits.perDay)])).rows[0];
  if (!dayClaim) {
    // A refused search must not use minute capacity, or an operator who raises the day cap during
    // the same minute still hits MINUTE_CAP from the refusals.
    await db.query(
      "UPDATE supplier_query_usage_minute SET count = count - 1 WHERE supplier = $1 AND window_start = $2 AND count > 0",
      [supplier, minute]);
    return { allowed: false, limits, reason: "DAY_CAP" };
  }
  const counted = Number(dayClaim.count);
  await db.query("DELETE FROM supplier_query_usage_minute WHERE window_start < now() - interval '2 hours'");

  let warning: GateDecision["warning"];
  if (limits.perDay !== null && counted * 5 >= limits.perDay * 4) {
    const claimed = (await db.query(
      "UPDATE supplier_query_usage_day SET warned = true WHERE supplier = $1 AND day = $2::date AND NOT warned RETURNING count",
      [supplier, day])).rows[0];
    if (claimed) warning = { used: Number(claimed.count), perDay: limits.perDay, recipients: ["owner", "ATLAS"] };
  }
  return { allowed: true, limits, ...(warning ? { warning } : {}) };
}

export type DayWarning = NonNullable<GateDecision["warning"]>;

/**
 * Delivers the 80 % day warning that the gate already claimed. A failing audit never stops the owner
 * notification, and a failing notification releases the claim so a later search that day retries.
 */
export async function deliverDayWarning(
  db: Db, supplier: string, day: string, warning: DayWarning,
  hooks: { audit: (warning: DayWarning) => Promise<unknown>; notify: (message: string) => Promise<unknown> }
): Promise<boolean> {
  try {
    await hooks.audit(warning);
  } catch (error) {
    console.error("supplier limit warning audit failed", error);
  }
  try {
    await hooks.notify(`Hotelbeds daily query cap at ${warning.used}/${warning.perDay} (80 % warning)`);
    return true;
  } catch (error) {
    console.error("supplier limit owner notification failed", error);
    try {
      await db.query("UPDATE supplier_query_usage_day SET warned = false WHERE supplier = $1 AND day = $2::date", [supplier, day]);
    } catch (releaseError) {
      console.error("supplier limit warning release failed", releaseError);
    }
    return false;
  }
}

/** Hotel allow/deny list: an empty allow list means every hotel is allowed. */
export const hotelAllowed = (limits: SupplierLimits, hotelCode: string): boolean => {
  const code = hotelCode.trim().toUpperCase();
  if (limits.denyHotels.includes(code)) return false;
  return limits.allowHotels.length === 0 || limits.allowHotels.includes(code);
};
