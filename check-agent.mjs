import { Pool } from 'pg';
const pool = new Pool({connectionString: process.env.DATABASE_URL});
const res = await pool.query('SELECT * FROM ai_agents WHERE id = $1', ['owner-assistant']);
console.log(res.rows);
await pool.end();