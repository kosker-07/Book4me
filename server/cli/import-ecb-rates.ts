// Imports the ECB daily euro reference rates into fx_rates (history is recorded by the database trigger).
//   DATABASE_URL=... npm run fx:import-ecb                      fetches https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml
//   DATABASE_URL=... npm run fx:import-ecb -- --file rates.xml  imports a downloaded file
// Only allow-listed, active currencies are imported. The ECB does not publish every allow-listed currency
// (e.g. AED, SAR, KWD): those are listed at the end and must be entered from the approved alternative source
// through POST /api/admin/fx-rates.
import { readFileSync } from "node:fs";
import { pool } from "../db";
import { importEcbRates, refreshEcbRates } from "../fx";

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
  const args = process.argv.slice(2);
  const file = args.includes("--file") ? args[args.indexOf("--file") + 1] : undefined;
  const result = file ? await importEcbRates(pool, readFileSync(file, "utf8")) : await refreshEcbRates(pool);
  // A source failure keeps the last rates; it is reported here and makes the run exit non-zero.
  for (const w of result.warnings) console.error(w);
  if (!result.ok) { process.exitCode = 1; return; }
  console.log(`ECB ${result.date}: imported ${result.imported.length} (${result.imported.join(" ")})`);
  if (result.skipped.length) console.log(`not in the allow-list, skipped: ${result.skipped.join(" ")}`);
  if (result.missing.length) console.log(`allow-listed but not published by the ECB — enter via POST /api/admin/fx-rates: ${result.missing.join(" ")}`);
}

main().then(() => pool.end()).catch(async e => { console.error(e instanceof Error ? e.message : String(e)); await pool.end(); process.exit(1); });
