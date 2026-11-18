// J13d diagnostic: run the EXACT loadCandidates SQL with PostgreSQL planner statistics.
// Usage: DATABASE_URL=... npx tsx infra/scripts/explain-candidates.ts <agency-uuid> <YYYY-MM-DD> <YYYY-MM-DD> <rooms>
// Read-only; does not mutate data. Run against representative seeded data.
import { pool } from "../../server/db";
import { LOAD_CANDIDATES_SQL } from "../../server/app";

/** EXPLAINs the product's candidate query (same text, same params: agency, check-in, check-out, rooms, nights). */
export async function explainCandidates(
  db: { query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }> },
  agencyId: string, checkIn: string, checkOut: string, rooms: number
): Promise<string[]> {
  const nights = (Date.parse(checkOut) - Date.parse(checkIn)) / 86400000;
  if (!Number.isInteger(nights) || nights < 1) throw new Error("Invalid stay dates");
  const plan = await db.query("EXPLAIN (ANALYZE, BUFFERS, VERBOSE, FORMAT TEXT) " + LOAD_CANDIDATES_SQL,
    [agencyId, checkIn, checkOut, rooms, nights]);
  return (plan.rows as { "QUERY PLAN": string }[]).map(r => r["QUERY PLAN"]);
}

async function main() {
  const [agencyId, checkIn, checkOut, roomsArg] = process.argv.slice(2);
  const rooms = Number(roomsArg);
  if (!agencyId || !/^\d{4}-\d{2}-\d{2}$/.test(checkIn ?? "") || !/^\d{4}-\d{2}-\d{2}$/.test(checkOut ?? "")
      || !Number.isInteger(rooms) || rooms < 1) {
    throw new Error("Usage: explain-candidates.ts <agency-uuid> <YYYY-MM-DD> <YYYY-MM-DD> <rooms>");
  }
  console.log((await explainCandidates(pool, agencyId, checkIn, checkOut, rooms)).join("\n"));
}

if (require.main === module) {
  main().then(() => pool.end()).catch(async e => {
    console.error(e);
    await pool.end();
    process.exitCode = 1;
  });
}
