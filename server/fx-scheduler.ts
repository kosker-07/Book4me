// S1-096 — background ECB refresh. The daily job writes the rates, a source failure keeps the last
// rates and reports a warning. The CLI (server/cli/import-ecb-rates.ts) uses the same refreshEcbRates().
import { pool } from "./db";
import { EcbRefreshResult, refreshEcbRates } from "./fx";

/** ECB publishes once per working day; a daily check is enough and re-importing the same day is a no-op
 *  (the fx_rates trigger keeps the history row when value, source and valid_at do not change). */
export const FX_REFRESH_INTERVAL_MS = 24 * 60 * 60_000;

interface Db { query(text: string, params?: unknown[]): Promise<{ rows: any[] }> }

export interface FxRefreshOptions {
  fetchXml?: () => Promise<string>;
  now?: number;
  /** Defaults to console.warn: a failed source keeps the last rate and must not stop the worker. */
  warn?: (message: string) => void;
}

let timer: NodeJS.Timeout | null = null;
let inflight = false;
let last: EcbRefreshResult | null = null;

/** Result of the most recent scheduled or manual run (null before the first one). */
export const lastFxRefresh = (): EcbRefreshResult | null => last;

export async function runFxRefresh(db: Db, opts: FxRefreshOptions = {}): Promise<EcbRefreshResult> {
  const warn = opts.warn ?? ((message: string) => console.warn(`fx refresh: ${message}`));
  const result = await refreshEcbRates(db, { fetchXml: opts.fetchXml, now: opts.now });
  last = result;
  for (const warning of result.warnings) warn(warning);
  return result;
}

/** Starts the daily job and runs one tick immediately, so a deploy heals rates that already aged out. */
export function startFxRefreshWorker(db: Db = pool, intervalMs = FX_REFRESH_INTERVAL_MS, opts: FxRefreshOptions = {}) {
  if (timer || process.env.FX_WORKER === "off") return;
  const tick = () => {
    if (inflight) return; // a slow source must not stack overlapping imports
    inflight = true;
    runFxRefresh(db, opts)
      .catch(e => console.error("fx refresh worker", e instanceof Error ? e.message : e))
      .finally(() => { inflight = false; });
  };
  timer = setInterval(tick, intervalMs);
  timer.unref();
  tick();
}

export function stopFxRefreshWorker() {
  if (timer) clearInterval(timer);
  timer = null;
  inflight = false;
  last = null;
}
