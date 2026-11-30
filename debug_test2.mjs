import { pool } from './server/db.js';

async function main() {
  // Get the agency ID for the sub agency
  const subAgency = await pool.query("SELECT id FROM agencies WHERE name = 'Alpha Sub'");
  console.log('Alpha Sub ID:', subAgency.rows[0].id);
  
  // Query with status=approved (should return 0 rows)
  const result = await pool.query(
    `SELECT b.id, b.booking_no, b.status, b.check_in::text, b.check_out::text, b.room_count, b.total, b.currency, b.created_at, h.name AS hotel_name
       FROM bookings b JOIN hotels h ON h.id = b.hotel_id
      WHERE b.agency_id = $1
        AND ($2::text IS NULL OR b.status = $2)
      ORDER BY b.created_at DESC LIMIT 500`, [subAgency.rows[0].id, 'approved']);
  console.log('Query result with status=approved:', result.rows.length, 'rows');
  
  // Query with no status (should return 1 cancelled row)
  const result2 = await pool.query(
    `SELECT b.id, b.booking_no, b.status, b.check_in::text, b.check_out::text, b.room_count, b.total, b.currency, b.created_at, h.name AS hotel_name
       FROM bookings b JOIN hotels h ON h.id = b.hotel_id
      WHERE b.agency_id = $1
        AND ($2::text IS NULL OR b.status = $2)
      ORDER BY b.created_at DESC LIMIT 500`, [subAgency.rows[0].id, null]);
  console.log('Query result with no status:', result2.rows.length, 'rows');
  console.log('Rows:', result2.rows);
}

main().catch(console.error);
