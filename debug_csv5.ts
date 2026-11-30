import { pool } from './server/db.js';
import { issueSession } from './server/security.js';
import app from './server/app.ts';
import { createServer } from 'node:http';

async function request(method: string, path: string, token: string, body?: unknown) {
  const base = `http://127.0.0.1:${port}`;
  const r = await fetch(base + path, {
    method,
    headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const type = r.headers.get("content-type") ?? "";
  const buf = Buffer.from(await r.arrayBuffer());
  return { status: r.status, type, headers: r.headers, buf, json: type.includes("json") ? JSON.parse(buf.toString("utf8")) : null };
}

function csvRows(body: string): string[][] {
  const out: string[][] = [];
  for (const line of body.replace(/^\uFEFF/, "").split("\r\n")) {
    if (!line.trim()) continue;
    const cells: string[] = [];
    let cell = "", quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quoted) {
        if (ch === '"' && line[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') quoted = false;
        else cell += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ",") { cells.push(cell); cell = ""; }
      else cell += ch;
    }
    cells.push(cell);
    out.push(cells);
  }
  return out;
}

let server: any, port: number;

async function main() {
  // Get the sub agency user token
  const user = await pool.query("SELECT id, agency_id FROM users WHERE email = 'exp-subA@test.local'");
  console.log('User:', user.rows);
  
  const secret = process.env.SESSION_SECRET;
  const token = issueSession({ 
    sub: user.rows[0].id, 
    role: 'sub_agency', 
    agencyId: user.rows[0].agency_id, 
    ver: 0 
  }, secret);
  console.log('Token:', token);
  
  // Start server
  server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  port = server.address().port;
  console.log('Server on port:', port);
  
  // First, get JSON to see what bookings exist
  const resJson = await request("GET", "/api/agency/bookings", token);
  console.log('JSON status:', resJson.status);
  console.log('JSON body:', JSON.stringify(resJson.json, null, 2));
  
  // Then get CSV with status filter
  const resCsv = await request("GET", "/api/agency/bookings?status=approved&format=csv", token);
  console.log('CSV status:', resCsv.status);
  const csvText = resCsv.buf.toString("utf8");
  console.log('CSV body (raw):', JSON.stringify(csvText));
  
  // Parse CSV
  const rows = csvRows(csvText);
  console.log('Parsed rows:', JSON.stringify(rows, null, 2));
  console.log('Header row:', rows[0]);
  console.log('Index of booking_no:', rows[0] ? rows[0].indexOf("booking_no") : 'no header');
  
  server.close();
  await pool.end();
}

main().catch(console.error);
