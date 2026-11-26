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
  /** Bounds one run so a source that never settles cannot block every later tick. */
  timeoutMs?: number;
}

/** The default fetch also carries an AbortSignal; this bound covers an injected fetch as well. */
export const FX_REFRESH_TIMEOUT_MS = 30_000;

let timer: NodeJS.Timeout | null = null;
let inflight = false;
let last: EcbRefreshResult | null = null;

/** Result of the most recent scheduled or manual run (null before the first one). */
export const lastFxRefresh = (): EcbRefreshResult | null => last;

export async function runFxRefresh(db: Db, opts: FxRefreshOptions = {}): Promise<EcbRefreshResult> {
  const warn = opts.warn ?? ((message: string) => console.warn(`fx refresh: ${message}`));
  const timeoutMs = opts.timeoutMs ?? FX_REFRESH_TIMEOUT_MS;
  const timeout = (): EcbRefreshResult =>
    ({ ok: false, date: null, imported: [], skipped: [], missing: [], warnings: [`ECB refresh timed out after ${timeoutMs} ms`] });
  let timer: NodeJS.Timeout | undefined;
  const result = await Promise.race([
    refreshEcbRates(db, { fetchXml: opts.fetchXml, now: opts.now }),
    new Promise<EcbRefreshResult>(resolve => { timer = setTimeout(() => resolve(timeout()), timeoutMs); }),
  ]).finally(() => { if (timer) clearTimeout(timer); });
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
