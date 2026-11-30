import { Client } from "pg";
import { listMigrations } from "./server/migrate.ts";

async function main() {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error("DATABASE_URL not set");
    process.exit(1);
  }

  const c = new Client({ connectionString: dbUrl });
  await c.connect();

  const r = await c.query("SELECT name, sha256 FROM schema_migrations WHERE name = '198_special_offer_amount.sql';");
  console.log("Applied:", JSON.stringify(r.rows, null, 2));

  // Also compute what the current file SHA is
  const files = listMigrations();
  const f = files.find(x => x.name === '198_special_offer_amount.sql');
  if (f) {
    console.log("Current file SHA:", f.sha256);
  }

  await c.end();
}

main().catch(e => { console.error(e); process.exit(1); });
