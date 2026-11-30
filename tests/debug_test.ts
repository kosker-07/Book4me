import { randomUUID } from "node:crypto";
import { pool } from "../server/db.js";
import { hashPassword, issueSession } from "../server/security.js";
import app from "../server/app.js";

async function main() {
  process.env.SESSION_SECRET = "export-integration-secret-at-least-32-chars";
  const id = () => randomUUID();
  const a = id(), b = id(), subA = id(), subB = id(), h = id(), r = id(), p = id();
  for (const [agencyId, name, type, parent] of [[a, "Alpha DMC", "master", null], [b, "Bravo DMC", "master", null], [subA, "Alpha Sub", "sub", a], [subB, "Bravo Sub", "sub", b]]) {
    await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,$2,$3,$4)", [agencyId, name, type, parent]);
  }
  await pool.query("UPDATE agencies SET credit_limit_eur = 5000 WHERE id = $1", [subA]);
  const t = {};
  for (const [key, role, agencyId] of [["admin", "system_admin", null], ["office", "back_office", null], ["masterA", "master_agency", a], ["masterB", "master_agency", b], ["subA", "sub_agency", subA], ["subB", "sub_agency", subB]]) {
    const uid = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [uid, "exp-" + key + "@test.local", hashPassword("integration-password-1"), role, agencyId]);
    t[key] = issueSession({ sub: uid, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  }
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Report Hotel','Antalya','active')", [h, a]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Double')", [r, h]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
    [p, r, JSON.stringify({}), JSON.stringify({})]);
  const checkIn = new Date(Date.now() + 40 * 86400000).toISOString().slice(0, 10);
  const mid = new Date(Date.now() + 41 * 86400000).toISOString().slice(0, 10);
  const checkOut = new Date(Date.now() + 42 * 86400000).toISOString().slice(0, 10);
  await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,9),($1,$3,100,9)", [p, checkIn, mid]);
  const server = app.listen(0);
  const base = "http://127.0.0.1:" + server.address().port;

  async function request(method: string, path: string, token: string, body?: unknown) {
    const r = await fetch(base + path, { method, headers: { authorization: "Bearer " + token, "content-type": "application/json", "Idempotency-Key": randomUUID() }, body: body === undefined ? undefined : JSON.stringify(body) });
    const type = r.headers.get("content-type") || "";
    const buf = Buffer.from(await r.arrayBuffer());
    return { status: r.status, type, headers: r.headers, buf, json: type.includes("json") ? JSON.parse(buf.toString("utf8")) : null };
  }

  const s = await request("POST", "/api/agency/searches", t.subA!, { checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [], roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"] });
  const bk = await request("POST", "/api/agency/bookings", t.subA!, { quoteId: s.json!.results[0].quoteId, guest: { firstName: "Test", lastName: "Guest", adults: 2, children: 0, childAges: [], email: "g@test.local", phone: "+905551112233", nationality: "TR" }, otherGuests: [{ firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" }], operationNote: "Late arrival" });
  const no = bk.json!.booking_no;

  await pool.query("UPDATE bookings SET status = 'cancelled' WHERE booking_no = $1", [no]);

  const json = await request("GET", "/api/agency/bookings?status=approved", t.subA!);
  console.log("JSON items:", JSON.stringify(json.json!.items));
  const csv = await request("GET", "/api/agency/bookings?status=approved&format=csv", t.subA!);
  console.log("CSV status:", csv.status);
  console.log("CSV body:", csv.buf.toString("utf8"));

  server.close();
  await pool.end();
}

main().catch(console.error);
