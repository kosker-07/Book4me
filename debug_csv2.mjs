import { pool } from './server/db.js';
import { issueSession } from './server/security.js';

async function main() {
  // Get the sub agency user token
  const user = await pool.query("SELECT id FROM users WHERE email = 'exp-subA@test.local'");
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
  const { createApp } = await import('./server/app.ts');
  const { createServer } = await import('node:http');
  const app = await createApp();
  const server = createServer(app);
  await new Promise(resolve => server.listen(0, resolve));
  const port = server.address().port;
  console.log('Server on port:', port);
  
  // Make request
  const { default: fetch } = await import('node-fetch');
  const res = await fetch(`http://localhost:${port}/api/agency/bookings?status=approved&format=csv`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  
  console.log('Status:', res.status);
  console.log('Headers:', Object.fromEntries(res.headers.entries()));
  
  const buf = await res.buffer();
  console.log('Body length:', buf.length);
  console.log('Body (first 500 chars):', buf.toString('utf8').substring(0, 500));
  
  server.close();
}

main().catch(console.error);
