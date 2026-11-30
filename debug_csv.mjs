import { createServer } from 'node:http';
import { createApp } from './server/app.ts';

// Start the server
const app = await createApp();
const server = createServer(app);
await new Promise(resolve => server.listen(0, resolve));
const port = server.address().port;

async function request(method, path, token) {
  return new Promise((resolve, reject) => {
    const req = require('http').request({
      hostname: 'localhost',
      port,
      path,
      method,
      headers: { 'Authorization': `Bearer ${token}` }
    }, res => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        resolve({ 
          status: res.statusCode, 
          headers: res.headers,
          buf: Buffer.from(body),
          json: JSON.parse(body || '{}')
        });
      });
    });
    req.on('error', reject);
    req.end();
  });
}

async function main() {
  // Get the token for subA
  // First, need to find the token. Let's look at what the test uses.
  // The test uses w.t.subA!
  // Let me try to get it from the database
  import { pool } from './server/db.js';
  
  // Find the sub agency user
  const user = await pool.query("SELECT id, email FROM users WHERE email = 'exp-subA@test.local'");
  console.log('User:', user.rows);
  
  // Get the token - need to check how tests create tokens
  // Let's just run the test with more logging
}

main().catch(console.error);
