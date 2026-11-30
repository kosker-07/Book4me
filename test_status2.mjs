import { pool } from './server/db.js';

async function main() {
  // Update booking to cancelled
  await pool.query("UPDATE bookings SET status = 'cancelled' WHERE booking_no = 'B4B-00002442'");
  console.log('Updated booking to cancelled');

  // Now query with status filter
  const all = await pool.query('SELECT b.id, b.booking_no, b.status FROM bookings b WHERE b.agency_id = $1 ORDER BY b.created_at DESC', ['e9e42784-eeb0-4bea-924b-a80f26410c30']);
  console.log('All bookings for Alpha Sub:', all.rows);

  const approved = await pool.query('SELECT b.id, b.booking_no, b.status FROM bookings b WHERE b.agency_id = $1 AND b.status = $2 ORDER BY b.created_at DESC', ['e9e42784-eeb0-4bea-924b-a80f26410c30', 'approved']);
  console.log('Approved only for Alpha Sub:', approved.rows);
}

main().catch(console.error);
