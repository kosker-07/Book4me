import { pool } from './server/db.js';
import { issueSession } from './server/security.js';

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
  const { default: app } = await import('./server/app.ts');
  const { createServer } = await import('node:http');
  const server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  const port = server.address().port;
  console.log('Server on port:', port);
  
  // First, get JSON to see what bookings exist
  const { default: fetch } = await import('node-fetch');
  
  const resJson = await fetch(`http://localhost:${port}/api/agency/bookings`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  console.log('JSON status:', resJson.status);
  const jsonBody = await resJson.json();
  console.log('JSON body:', JSON.stringify(jsonBody, null, 2));
  
  // Then get CSV with status filter
  const resCsv = await fetch(`http://localhost:${port}/api/agency/bookings?status=approved&format=csv`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  console.log('CSV status:', resCsv.status);
  const csvText = await resCsv.text();
  console.log('CSV body:', csvText);
  
  server.close();
}

main().catch(console.error);
