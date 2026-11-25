// S1-096 — the scheduled ECB refresh writes the rates; a failing source keeps the last rates and warns.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");

let pool: any;
const ECB_DATE = "2030-01-04";
const REFRESHED_AT = Date.parse(`${ECB_DATE}T16:30:00Z`);
const ecbXml = (cubes: string) => `<?xml version="1.0" encoding="UTF-8"?>
<!-- TEST FIXTURE in the ECB eurofxref-daily.xml format. Rates are made up for tests. -->
<gesmes:Envelope xmlns:gesmes="http://www.gesmes.org/xml/2002-08-01" xmlns="http://www.ecb.int/vocabulary/2002-08-01/eurofxref">
  <Cube><Cube time='${ECB_DATE}'>${cubes}</Cube></Cube>
</gesmes:Envelope>`;
const GOOD_XML = ecbXml("<Cube currency='USD' rate='1.2500'/><Cube currency='GBP' rate='0.8000'/>");

const historyCount = async () => Number((await pool.query("SELECT count(*)::int AS n FROM fx_rate_history")).rows[0].n);
const usd = async () => (await pool.query(
  "SELECT eur_per_unit::text AS eur_per_unit, source, history_id FROM fx_rates WHERE currency = 'USD'")).rows[0];

/** Polls the worker until the predicate holds, so a 10 ms interval is enough and no fixed sleep is needed. */
async function until(fn: () => boolean, what: string, timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (fn()) return;
    await new Promise(r => setTimeout(r, 10));
  }
  throw new Error(`timed out waiting for ${what}`);
}

before(async () => { if (!skip) ({ pool } = await import("../../server/db")); });
after(async () => { if (!skip) await pool.end(); });
beforeEach(async () => {
  if (skip) return;
  const { stopFxRefreshWorker } = await import("../../server/fx-scheduler");
  stopFxRefreshWorker();
  // A tick that was already in flight when the previous test stopped the worker can still
  // write its rows after the next fixture reset. Under load that shows up as a duplicate
  // fx_rates row, so let the straggler drain before the tables are truncated.
  await new Promise(r => setTimeout(r, 100));
  await pool.query("TRUNCATE fx_rates, fx_rate_history CASCADE");
  await pool.query(`INSERT INTO currencies(code, name, minor_units, active) VALUES
      ('USD', 'US Dollar', 2, true), ('GBP', 'Pound', 2, true)
    ON CONFLICT (code) DO UPDATE SET active = true`);
  await pool.query("INSERT INTO fx_rates(currency, eur_per_unit, source, valid_at) VALUES ('USD', '0.50000000', 'OLD SOURCE', now() - interval '2 days') ON CONFLICT (currency) DO UPDATE SET eur_per_unit = EXCLUDED.eur_per_unit, source = EXCLUDED.source, valid_at = EXCLUDED.valid_at");
});
/** The fixture insert above records one history row through the trigger. */
const baselineHistory = async () => 1;

test("S1-096 (a) the scheduled tick imports the ECB rates from a mocked source", { skip }, async () => {
  const { startFxRefreshWorker, stopFxRefreshWorker, lastFxRefresh } = await import("../../server/fx-scheduler");
  const warnings: string[] = [];
  try {
    startFxRefreshWorker(pool, 10, { fetchXml: async () => GOOD_XML, now: REFRESHED_AT, warn: m => warnings.push(m) });
    await until(() => lastFxRefresh() !== null, "the first scheduled tick");
    const result = lastFxRefresh()!;
    assert.equal(result.ok, true);
    assert.deepEqual([...result.imported].sort(), ["GBP", "USD"]);
    assert.deepEqual(warnings, []);
    const rate = await usd();
    assert.equal(rate.eur_per_unit, "0.80000000", "stores the inverse of 'units per EUR' with 8 decimals");
    assert.equal(rate.source, `ECB ${ECB_DATE}`);
    assert.ok(rate.history_id, "the trigger records a history row");
  } finally { stopFxRefreshWorker(); }
});

test("S1-096 (b) a failing source keeps the last rate, warns, and the worker keeps ticking", { skip }, async () => {
  const { startFxRefreshWorker, stopFxRefreshWorker, lastFxRefresh } = await import("../../server/fx-scheduler");
  const warnings: string[] = [];
  let attempts = 0, ticks = 0;
  try {
    startFxRefreshWorker(pool, 10, {
      fetchXml: async () => { attempts++; throw new Error("ECB source unreachable"); },
      now: REFRESHED_AT, warn: m => { warnings.push(m); ticks++; },
    });
    await until(() => warnings.length > 0, "the failure warning");
    await until(() => attempts >= 2, "a second tick after the failure");
    const result = lastFxRefresh()!;
    assert.equal(result.ok, false);
    assert.deepEqual(result.imported, []);
    assert.ok(warnings.some(w => /ECB source unreachable/.test(w)), "the warning names the source failure");
    const rate = await usd();
    assert.equal(rate.eur_per_unit, "0.50000000", "the previous rate stays in force");
    assert.equal(rate.source, "OLD SOURCE");
    assert.equal(await historyCount(), await baselineHistory(), "a failed refresh writes no history row");
  } finally { stopFxRefreshWorker(); }
});

test("S1-096 (c) re-importing the same publication does not grow fx_rate_history", { skip }, async () => {
  const { runFxRefresh } = await import("../../server/fx-scheduler");
  const opts = { fetchXml: async () => GOOD_XML, now: REFRESHED_AT, warn: () => {} };
  assert.equal((await runFxRefresh(pool, opts)).ok, true);
  const rows = await historyCount();
  assert.equal((await runFxRefresh(pool, opts)).ok, true);
  assert.equal(await historyCount(), rows, "an unchanged daily import keeps the existing history row");
});

test("S1-096 (d) FX_WORKER=off keeps the scheduler from starting", { skip }, async () => {
  const { startFxRefreshWorker, stopFxRefreshWorker, lastFxRefresh } = await import("../../server/fx-scheduler");
  const old = process.env.FX_WORKER;
  process.env.FX_WORKER = "off";
  try {
    startFxRefreshWorker(pool, 10, { fetchXml: async () => GOOD_XML, now: REFRESHED_AT, warn: () => {} });
    await new Promise(r => setTimeout(r, 60));
    assert.equal(lastFxRefresh(), null, "no tick ran with the worker disabled");
    assert.equal(await historyCount(), await baselineHistory());
  } finally {
    stopFxRefreshWorker();
    if (old === undefined) delete process.env.FX_WORKER; else process.env.FX_WORKER = old;
  }
});

test("S1-096 (e) a refresh that writes rates drops the search cache", { skip }, async () => {
  const { runFxRefresh } = await import("../../server/fx-scheduler");
  const { loadCachedFreshRates, invalidateFreshRatesCache } = await import("../../server/fx");
  // CI makes loadCachedFreshRates bypass its 60 s cache; turn that off for this case only.
  const oldCi = process.env.CI, oldEnv = process.env.NODE_ENV;
  delete process.env.CI; delete process.env.NODE_ENV;
  try {
    invalidateFreshRatesCache();
    assert.equal((await loadCachedFreshRates(pool)).get("USD")!.eurPerUnit, "0.50000000", "the cache holds the old rate");
    assert.equal((await runFxRefresh(pool, { fetchXml: async () => GOOD_XML, warn: () => {} })).ok, true);
    assert.equal((await loadCachedFreshRates(pool)).get("USD")!.eurPerUnit, "0.80000000", "the write invalidated the cached rate");
  } finally {
    invalidateFreshRatesCache();
    if (oldCi !== undefined) process.env.CI = oldCi;
    if (oldEnv !== undefined) process.env.NODE_ENV = oldEnv;
  }
});

test("S1-096 (f) a source that never settles times out, warns, and the next tick still runs", { skip }, async () => {
  const { startFxRefreshWorker, stopFxRefreshWorker, lastFxRefresh } = await import("../../server/fx-scheduler");
  const warnings: string[] = [];
  let hang = true;
  try {
    startFxRefreshWorker(pool, 10, {
      fetchXml: () => (hang ? new Promise<string>(() => {}) : Promise.resolve(GOOD_XML)),
      warn: m => warnings.push(m),
      timeoutMs: 30,
    });
    await until(() => warnings.some(w => /timed out/.test(w)), "the timeout warning");
    hang = false;
    await until(() => lastFxRefresh()?.ok === true, "a later tick after the timeout");
    const rate = await usd();
    assert.equal(rate.eur_per_unit, "0.80000000", "the later tick imported the rates");
  } finally { stopFxRefreshWorker(); }
});
