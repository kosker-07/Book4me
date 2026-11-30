import { pool } from './server/db.js';

async function main() {
  // Reset bookings
  await pool.query("UPDATE bookings SET status = 'pending'");
  console.log('Reset bookings to pending');
  
  // Check bookings
  const bookings = await pool.query('SELECT id, booking_no, status, agency_id FROM bookings');
  console.log('Bookings:', bookings.rows);
}

main().catch(console.error);
