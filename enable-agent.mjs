import { Pool } from 'pg';
const pool = new Pool({connectionString: process.env.DATABASE_URL});
await pool.query("UPDATE ai_agents SET enabled = true WHERE id = $1", ['owner-assistant']);
const res = await pool.query('SELECT * FROM ai_agents WHERE id = $1', ['owner-assistant']);
console.log(res.rows);
await pool.end();