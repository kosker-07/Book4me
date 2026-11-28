// S1-096 — the ECB refresh writes rates, keeps the last rate when the source fails, and never writes partially.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");

let pool: any;

const ECB_DATE = "2030-01-04";
/** Time the refresh ran. valid_at must be the ECB publication slot (15:00Z), capped at "now". */
const REFRESHED_AT = Date.parse(`${ECB_DATE}T16:30:00Z`);
const ecbXml = (cubes: string) => `<?xml version="1.0" encoding="UTF-8"?>
<!-- TEST FIXTURE in the ECB eurofxref-daily.xml format. Rates are made up for tests. -->
<gesmes:Envelope xmlns:gesmes="http://www.gesmes.org/xml/2002-08-01" xmlns="http://www.ecb.int/vocabulary/2002-08-01/eurofxref">
  <Cube><Cube time='${ECB_DATE}'>${cubes}</Cube></Cube>
</gesmes:Envelope>`;
const GOOD_XML = ecbXml("<Cube currency='USD' rate='1.2500'/><Cube currency='JPY' rate='160.00'/><Cube currency='GBP' rate='0.8000'/>");
const ONE_BAD_RATE_XML = ecbXml("<Cube currency='USD' rate='1.2500'/><Cube currency='JPY' rate='0'/><Cube currency='GBP' rate='0.8000'/>");

const historyCount = async () => Number((await pool.query("SELECT count(*)::int AS n FROM fx_rate_history")).rows[0].n);
const usd = async () => (await pool.query(
  "SELECT eur_per_unit::text AS eur_per_unit, source, history_id, valid_at FROM fx_rates WHERE currency = 'USD'")).rows[0];

before(async () => { if (!skip) ({ pool } = await import("../../server/db")); });
after(async () => { if (!skip) await pool.end(); });
beforeEach(async () => {
  if (skip) return;
  await pool.query("TRUNCATE fx_rates, fx_rate_history CASCADE");
  await pool.query(`INSERT INTO currencies(code, name, minor_units, active) VALUES
      ('USD', 'US Dollar', 2, true), ('JPY', 'Yen', 0, true), ('GBP', 'Pound', 2, true)
    ON CONFLICT (code) DO UPDATE SET active = true`);
  // Previous rate, as left behind by an earlier successful refresh.
  await pool.query("INSERT INTO fx_rates(currency, eur_per_unit, source, valid_at) VALUES ('USD', '0.50000000', 'OLD SOURCE', now() - interval '2 days')");
});

test("S1-096 (a) a good ECB XML writes EUR-per-unit rates with 8 decimals and a history row", { skip }, async () => {
  const { refreshEcbRates } = await import("../../server/fx");
  const rowsBefore = await historyCount();

  const result = await refreshEcbRates(pool, { fetchXml: async () => GOOD_XML, now: REFRESHED_AT });

  assert.equal(result.ok, true);
  assert.equal(result.date, ECB_DATE);
  assert.deepEqual([...result.imported].sort(), ["GBP", "JPY", "USD"]);
  assert.deepEqual(result.warnings, []);

  const after = await usd();
  assert.equal(after.eur_per_unit, "0.80000000", "stores the inverse of 'units per EUR', 8 decimals");
  assert.equal(after.source, `ECB ${ECB_DATE}`);
  assert.equal(new Date(after.valid_at).toISOString(), `${ECB_DATE}T15:00:00.000Z`, "uses the ECB publication time, not the fetch time");

  const jpy = (await pool.query("SELECT eur_per_unit::text AS r FROM fx_rates WHERE currency = 'JPY'")).rows[0];
  assert.equal(jpy.r, "0.00625000");

  assert.equal(await historyCount(), rowsBefore + 3, "each written rate gets one fx_rate_history row");
  const hist = (await pool.query("SELECT eur_per_unit::text AS r FROM fx_rate_history WHERE id = $1", [after.history_id])).rows[0];
  assert.equal(hist.r, "0.80000000");
});

test("S1-096 (b) a source failure keeps the previous rate untouched and produces a warning", { skip }, async () => {
  const { refreshEcbRates } = await import("../../server/fx");
  const rowsBefore = await historyCount();

  const result = await refreshEcbRates(pool, {
    fetchXml: async () => { throw new Error("ECB source unreachable"); },
    now: REFRESHED_AT,
  });

  assert.equal(result.ok, false);
  assert.deepEqual(result.imported, []);
  assert.ok(result.warnings.some(w => /ECB source unreachable/.test(w)), "the warning must name the source failure");
  const rate = await usd();
  assert.equal(rate.eur_per_unit, "0.50000000");
  assert.equal(rate.source, "OLD SOURCE");
  assert.equal(await historyCount(), rowsBefore, "a failed refresh must not touch history");
});

test("S1-096 (b) malformed ECB XML keeps the previous rate untouched and produces a warning", { skip }, async () => {
  const { refreshEcbRates } = await import("../../server/fx");
  const rowsBefore = await historyCount();

  const result = await refreshEcbRates(pool, { fetchXml: async () => "<Cube/>", now: REFRESHED_AT });

  assert.equal(result.ok, false);
  assert.ok(result.warnings.some(w => /ECB XML/.test(w)));
  assert.equal((await usd()).eur_per_unit, "0.50000000");
  assert.equal(await historyCount(), rowsBefore);
});

test("S1-096 (c) one invalid currency means no partial write", { skip }, async () => {
  const { importEcbRates } = await import("../../server/fx");
  const rowsBefore = await historyCount();

  await assert.rejects(() => importEcbRates(pool, ONE_BAD_RATE_XML, REFRESHED_AT), /invalid rate for JPY/);

  const rate = await usd();
  assert.equal(rate.eur_per_unit, "0.50000000", "the valid USD rate must not be written when JPY is invalid");
  assert.equal(rate.source, "OLD SOURCE");
  assert.equal(await historyCount(), rowsBefore);
  const written = await pool.query("SELECT count(*)::int AS n FROM fx_rates WHERE currency IN ('JPY', 'GBP')");
  assert.equal(written.rows[0].n, 0, "no currency from the rejected batch may be written");
});
