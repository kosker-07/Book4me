import { pool } from './server/db.js';

async function main() {
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings, booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups, fx_rate_history, proforma_counters, query_log CASCADE`);
  
  const id = () => require('node:crypto').randomUUID();
  const a = id(), subA = id(), h = id(), r = id(), p = id();
  
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,$2,$3,$4)", [a, "Alpha DMC", "master", null]);
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,$2,$3,$4)", [subA, "Alpha Sub", "sub", a]);
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)",
    [id(), "exp-subA@test.local", "hash", "sub_agency", subA]);
  
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Report Hotel','Antalya','active')", [h, a]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Double')", [r, h]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
    [p, r, JSON.stringify({reason:"",deadlineDays:30,feePercent:10}), JSON.stringify({type:"advance",percent:30,daysBefore:14})]);
  const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const checkIn = day(40), checkOut = day(42);
  await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,9),($1,$3,100,9)", [p, checkIn, day(41)]);
  
  // Insert a booking
  const bid = id();
  await pool.query(`INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,guest_first_name,guest_last_name,guest_email,guest_phone,guest_nationality,adults,children,child_ages,room_occupancies,operation_note,status) 
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)`,
    [bid, 'BK-001', subA, h, p, checkIn, checkOut, 1, 200, 'EUR', 'Test', 'Guest', 'g@test.local', '+905551112233', 'TR', 2, 0, '{}', '[{"adults":2,"children":0,"childAges":[]}]', 'Late arrival', 'approved']);
  
  // Now cancel it
  await pool.query("UPDATE bookings SET status = 'cancelled' WHERE booking_no = 'BK-001'");
  
  // Query with 0 results - status=approved
  const result = await pool.query(
    `SELECT b.id, b.booking_no, b.status, b.check_in::text, b.check_out::text, b.room_count, b.total, b.currency, b.created_at, h.name AS hotel_name
       FROM bookings b JOIN hotels h ON h.id = b.hotel_id
      WHERE b.agency_id = $1
        AND ($2::text IS NULL OR b.status = $2)
      ORDER BY b.created_at DESC LIMIT 500`, [subA, 'approved']);
  
  console.log('Rows:', result.rows.length);
  
  // Now simulate CSV output from export.ts
  const AGENCY_BOOKINGS_EXPORT_COLUMNS = ["id", "booking_no", "status", "check_in", "check_out", "room_count", "total", "currency", "created_at", "hotel_name"];
  
  const NUMERIC = /^[+-]?\d+(\.\d+)?$/;
  const csvCell = (v: unknown) => {
    let s = v === null || v === undefined ? "" : v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v);
    if (!NUMERIC.test(s) && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const body = [AGENCY_BOOKINGS_EXPORT_COLUMNS.join(","), ...result.rows.map(r => AGENCY_BOOKINGS_EXPORT_COLUMNS.map(c => csvCell(r[c])).join(","))].join("\r\n") + "\r\n";
  const fullBody = "\uFEFF" + body;
  
  console.log('\n--- CSV Output (raw bytes) ---');
  console.log(Buffer.from(fullBody, 'utf8'));
  console.log('\n--- CSV Output (string) ---');
  console.log(JSON.stringify(fullBody));
  
  // Parse it with csvRows
  const out: string[][] = [];
  for (const line of fullBody.replace(/^\uFEFF/, "").split("\r\n")) {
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
  
  console.log('\n--- Parsed Rows ---');
  console.log('Number of rows:', out.length);
  console.log('Header:', out[0]);
  if (out[0]) {
    console.log('Header booking_no index:', out[0].indexOf("booking_no"));
  }
  console.log('Data rows:', out.slice(1));
  
  await pool.end();
}

main().catch(console.error);
