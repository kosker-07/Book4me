import { pool } from './server/db.js';

// First, let's see what agencies and bookings exist
const agencies = await pool.query('SELECT id, name, type FROM agencies');
console.log('Agencies:', agencies.rows);

const bookings = await pool.query('SELECT id, booking_no, status, agency_id FROM bookings');
console.log('Bookings:', bookings.rows);
