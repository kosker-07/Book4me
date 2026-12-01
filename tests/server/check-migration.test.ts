import test from "node:test";
import assert from "node:assert/strict";
import { pool } from "../../server/db";

test("check migration 198 sha", async () => {
  const result = await pool.query('SELECT checksum FROM schema_migrations WHERE version = 198');
  console.log('DB SHA:', result.rows[0]?.checksum);
  assert.ok(result.rows[0]?.checksum);
  await pool.end();
});
