import { pool } from './server/db.js';

async function main() {
  // Reset bookings to known state
  await pool.query("UPDATE bookings SET status = 'pending'");
  console.log('Reset bookings to pending');
  
  // Check bookings
  const bookings = await pool.query('SELECT id, booking_no, status, agency_id FROM bookings');
  console.log('Bookings:', bookings.rows);
  
  // Get the agency ID for the sub agency
  const subAgency = await pool.query("SELECT id FROM agencies WHERE name = 'Alpha Sub'");
  console.log('Alpha Sub ID:', subAgency.rows[0].id);
  
  // Get the booking for this agency
  const b = await pool.query('SELECT id, booking_no, status FROM bookings WHERE agency_id = $1', [subAgency.rows[0].id]);
  console.log('Booking for Alpha Sub:', b.rows);
  
  // Update it to cancelled
  if (b.rows.length > 0) {
    await pool.query("UPDATE bookings SET status = 'cancelled' WHERE id = $1", [b.rows[0].id]);
    console.log('Updated booking to cancelled');
  }
}

main().catch(console.error);
