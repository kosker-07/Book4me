// Exchange rates. EUR is the internal reference: fx_rates.eur_per_unit = how many EUR one unit is worth.
// Only fresh rates are used (FX_MAX_AGE_HOURS, default 96); a stale or missing rate means the offer is not
// evaluated. Each rate carries the fx_rate_history id that quotes and booking snapshots reference.
import type { PoolClient } from "pg";

export interface FxRate {
  currency: string; eurPerUnit: string; historyId: number | null; source: string; validAt: string;
  /** Set on a manually pinned rate: the moment the pin stops applying (annex S1.9). */
  overrideUntil?: string;
}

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
  // A pin that expires during the cache lifetime must stop applying at once; reload instead of serving it.
  const expiredPin = cachedRates && [...cachedRates.rates.values()].some(r => r.overrideUntil && Date.parse(r.overrideUntil) <= now);
  if (cachedRates && cachedRates.expiresAt > now && cachedRates.maxAgeHours === age && !expiredPin) {
    // Preserve the freshness cutoff even if it is crossed during the cache lifetime.
    const cutoff = now - age * 3600000;
    return new Map([...cachedRates.rates].filter(([code, rate]) => code === "EUR" || (rate.overrideUntil
      ? Date.parse(rate.overrideUntil) > now
      : Date.parse(rate.validAt) > cutoff && Date.parse(rate.validAt) <= now + 300000)));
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
  // Automatic and pinned rates come back in one round trip: a search refresh must stay a single query.
  const rows = (await db.query(
    `SELECT currency, eur_per_unit::text AS eur_per_unit, history_id, source, valid_at, override_until FROM (
       SELECT currency, eur_per_unit, history_id, source, valid_at, NULL::timestamptz AS override_until
         FROM fx_rates WHERE valid_at > now() - make_interval(hours => $1::int) AND valid_at <= now() + interval '5 minutes'
       UNION ALL
       -- A pin wins over the automatic rate while it is unexpired, even if the automatic rate is stale or missing.
       -- It references no fx_rate_history row, so a quote priced by a pin carries historyId null.
       SELECT currency, eur_per_unit, NULL::bigint, 'manual_override', valid_until, valid_until
         FROM fx_rate_overrides WHERE valid_until > now()
     ) AS r ORDER BY override_until NULLS FIRST`,
    [Math.ceil(fxMaxAgeHours())])).rows;
  const m = new Map<string, FxRate>([["EUR", EUR_RATE]]);
  for (const r of rows) {
    const code = String(r.currency).trim(), until = r.override_until ? new Date(r.override_until).toISOString() : null;
    m.set(code, until
      ? { currency: code, eurPerUnit: r.eur_per_unit, historyId: null, source: r.source, validAt: until, overrideUntil: until }
      : { currency: code, eurPerUnit: r.eur_per_unit, historyId: r.history_id === null ? null : Number(r.history_id),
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
