// Exchange rates. EUR is the internal reference: fx_rates.eur_per_unit = how many EUR one unit is worth.
// Only fresh rates are used (FX_MAX_AGE_HOURS, default 96); a stale or missing rate means the offer is not
// evaluated. Each rate carries the fx_rate_history id that quotes and booking snapshots reference.
import type { PoolClient } from "pg";

export interface FxRate { currency: string; eurPerUnit: string; historyId: number | null; source: string; validAt: string }

/** Default 96 h: the ECB publishes no rates on weekends and TARGET holidays (e.g. Good Friday + Easter Monday),
 *  so a shorter window would exclude every non-EUR offer on those days. Configurable via FX_MAX_AGE_HOURS. */
export const fxMaxAgeHours = () => {
  const v = Number(process.env.FX_MAX_AGE_HOURS ?? 96);
  return Number.isFinite(v) && v > 0 ? v : 96;
};

/** EUR has no row: its rate is 1 by definition and it references no history row. */
export const EUR_RATE: FxRate = { currency: "EUR", eurPerUnit: "1", historyId: null, source: "reference", validAt: "" };

// Search-only, process-local 60-second FX cache. Booking revalidation continues to query the DB.
let cachedRates: { expiresAt: number; maxAgeHours: number; rates: Map<string, FxRate> } | null = null;
let inflightRates: Promise<Map<string, FxRate>> | null = null;
export function invalidateFreshRatesCache(): void { cachedRates = null; inflightRates = null; }
export async function loadCachedFreshRates(db: { query: PoolClient["query"] }): Promise<Map<string, FxRate>> {
  // Integration tests mutate fx_rates directly between cases; never cache their shared DB state.
  if (process.env.CI === "true" || process.env.NODE_ENV === "test") return loadFreshRates(db);
  const now = Date.now(), age = fxMaxAgeHours();
  if (cachedRates && cachedRates.expiresAt > now && cachedRates.maxAgeHours === age) {
    // Preserve the freshness cutoff even if it is crossed during the cache lifetime.
    const cutoff = now - age * 3600000;
    return new Map([...cachedRates.rates].filter(([code, rate]) => code === "EUR" || (Date.parse(rate.validAt) > cutoff && Date.parse(rate.validAt) <= now + 300000)));
  }
  if (inflightRates) return inflightRates;
  const pending = loadFreshRates(db).then(rates => {
    if (inflightRates === pending) cachedRates = { expiresAt: Date.now() + 60000, maxAgeHours: age, rates };
    return rates;
  }).finally(() => { if (inflightRates === pending) inflightRates = null; });
  inflightRates = pending;
  return pending;
}

export async function loadFreshRates(db: { query: PoolClient["query"] }): Promise<Map<string, FxRate>> {
  const rows = (await db.query(
    `SELECT currency, eur_per_unit::text AS eur_per_unit, history_id, source, valid_at
       FROM fx_rates WHERE valid_at > now() - make_interval(hours => $1::int) AND valid_at <= now() + interval '5 minutes'`,
    [Math.ceil(fxMaxAgeHours())])).rows;
  const m = new Map<string, FxRate>([["EUR", EUR_RATE]]);
  for (const r of rows) {
    const code = String(r.currency).trim();
    m.set(code, { currency: code, eurPerUnit: r.eur_per_unit, historyId: r.history_id === null ? null : Number(r.history_id),
                  source: r.source, validAt: new Date(r.valid_at).toISOString() });
  }
  return m;
}

/** Number map used by the comparison (pricing.priceCandidate). */
export const comparisonRates = (rates: Map<string, FxRate>) =>
  new Map([...rates].filter(([c]) => c !== "EUR").map(([c, r]) => [c, Number(r.eurPerUnit)]));

// ---- ECB daily reference rates (https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml) ----------
// The ECB publishes "1 EUR = x units"; BED4BOOK stores the inverse (EUR per unit), rounded to 8 decimals.
export interface ParsedRates { date: string; rates: { currency: string; eurPerUnit: string }[] }

export function parseEcbDailyXml(xml: string): ParsedRates {
  const date = /<Cube\s+time=['"](\d{4}-\d{2}-\d{2})['"]/.exec(xml)?.[1];
  if (!date) throw new Error("ECB XML: no <Cube time=...> element");
  const rates: { currency: string; eurPerUnit: string }[] = [];
  const re = /<Cube\s+currency=['"]([A-Z]{3})['"]\s+rate=['"]([0-9.]+)['"]\s*\/>/g;
  for (let m; (m = re.exec(xml)); ) {
    const unitsPerEur = Number(m[2]);
    if (!(unitsPerEur > 0)) throw new Error(`ECB XML: invalid rate for ${m[1]}`);
    rates.push({ currency: m[1]!, eurPerUnit: (1 / unitsPerEur).toFixed(8) });
  }
  if (!rates.length) throw new Error("ECB XML: no rates found");
  return { date, rates };
}

// ---- ECB refresh into fx_rates -------------------------------------------------------------------
/** Minimal DB surface the refresh needs; `pool` satisfies it. */
export interface FxWriteDb { query(text: string, params?: unknown[]): Promise<{ rows: any[] }> }

export interface EcbRefreshResult {
  ok: boolean;
  date: string | null;
  imported: string[];
  skipped: string[];
  missing: string[];
  warnings: string[];
}

export const ECB_DAILY_URL = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";

/** Writes the parsed ECB rates in one statement: a bad currency or a DB error leaves every rate as it was.
 *  Only active, allow-listed currencies are written; history rows are recorded by the fx_rates trigger. */
export async function importEcbRates(db: FxWriteDb, xml: string, now = Date.now()): Promise<EcbRefreshResult> {
  const parsed = parseEcbDailyXml(xml); // validates every rate before anything is written
  const validAt = new Date(Math.min(Date.parse(`${parsed.date}T15:00:00Z`), now));
  const allowed = new Set<string>((await db.query("SELECT code FROM currencies WHERE active AND code <> 'EUR'")).rows
    .map((r: any) => String(r.code).trim()));
  const write = parsed.rates.filter(r => allowed.has(r.currency));
  if (write.length) {
    // UPDATE + INSERT from one unnest: a single atomic statement. ON CONFLICT DO UPDATE would fire the
    // history trigger twice per changed rate (the INSERT attempt and the UPDATE), so it is avoided here.
    await db.query(
      `WITH t(currency, eur_per_unit, source, valid_at) AS (
         SELECT * FROM unnest($1::text[], $2::numeric[], $3::text[], $4::timestamptz[])
       ), upd AS (
         UPDATE fx_rates f SET eur_per_unit = t.eur_per_unit, source = t.source, valid_at = t.valid_at
           FROM t WHERE f.currency = t.currency RETURNING f.currency
       )
       INSERT INTO fx_rates(currency, eur_per_unit, source, valid_at)
       SELECT t.currency, t.eur_per_unit, t.source, t.valid_at FROM t
        WHERE NOT EXISTS (SELECT 1 FROM fx_rates f WHERE f.currency = t.currency)`,
      [write.map(r => r.currency), write.map(r => r.eurPerUnit), write.map(() => `ECB ${parsed.date}`),
       write.map(() => validAt.toISOString())]);
  }
  const imported = write.map(r => r.currency);
  const missing = [...allowed].filter(c => !imported.includes(c)).sort();
  return { ok: true, date: parsed.date, imported, missing, skipped: parsed.rates.filter(r => !allowed.has(r.currency)).map(r => r.currency), warnings: [] };
}

/** Fetch + import. A source or parse failure keeps the last rates and reports it in `warnings` instead of throwing. */
export async function refreshEcbRates(
  db: FxWriteDb,
  opts: { fetchXml?: () => Promise<string>; now?: number } = {},
): Promise<EcbRefreshResult> {
  const failed = (warnings: string[]): EcbRefreshResult =>
    ({ ok: false, date: null, imported: [], skipped: [], missing: [], warnings });
  let xml: string;
  try {
    xml = await (opts.fetchXml ?? (async () =>
      (await fetch(ECB_DAILY_URL, { signal: AbortSignal.timeout(30_000) })).text()))();
  } catch (e) {
    return failed([`ECB fetch failed: ${e instanceof Error ? e.message : String(e)}`]);
  }
  try {
    const result = await importEcbRates(db, xml, opts.now);
    // A search may have cached the previous rate for up to 60 s; a write makes that cache stale.
    if (result.imported.length) invalidateFreshRatesCache();
    return result;
  } catch (e) {
    return failed([`ECB refresh failed: ${e instanceof Error ? e.message : String(e)}`]);
  }
}
