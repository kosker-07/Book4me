import { pool } from "../../server/db";
import { LOAD_CANDIDATES_FLEX_SQL } from "../../server/app";

async function main() {
  const agencyId = process.argv[2] || '';
  const checkIn = process.argv[3] || '';
  const checkOut = process.argv[4] || '';
  const rooms = Number(process.argv[5] || '2');
  const flexDays = Number(process.argv[6] || '3');
  
  const nights = (Date.parse(checkOut) - Date.parse(checkIn)) / 86400000;
  const plan = await pool.query("EXPLAIN (ANALYZE, BUFFERS, VERBOSE, FORMAT TEXT) " + LOAD_CANDIDATES_FLEX_SQL,
    [agencyId, checkIn, checkOut, nights, rooms, flexDays]);
  console.log((plan.rows as { "QUERY PLAN": string }[]).map(r => r["QUERY PLAN"]).join("\n"));
}
main().then(() => pool.end()).catch(async e => { console.error(e); await pool.end(); process.exitCode = 1; });
