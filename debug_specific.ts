import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

process.env.SESSION_SECRET ||= "export-integration-secret-at-least-32-chars";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;

async function request(method: string, path: string, token: string, body?: unknown) {
  const r = await fetch(base + path, {
    method,
    headers: { authorization: "Bearer " + token, "content-type": "application/json", "Idempotency-Key": randomUUID() },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const type = r.headers.get("content-type") ?? "";
  const buf = Buffer.from(await r.arrayBuffer());
  return { status: r.status, type, headers: r.headers, buf, json: type.includes("json") ? JSON.parse(buf.toString("utf8")) : null };
}

async function setup() {
  ({ pool } = await import("../../server/db"));
  ({ hashPassword, issueSession } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings, booking_status_history,
    booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups, fx_rate_history, proforma_counters, query_log CASCADE`);
  
  const id = () => randomUUID();
  const a = id(), b = id(), subA = id(), subB = id(), h = id(), r = id(), p = id();
  for (const [agencyId, name, type, parent] of [[a, "Alpha DMC", "master", null], [b, "Bravo DMC", "master", null], [subA, "Alpha Sub", "sub", a], [subB, "Bravo Sub", "sub", b]] as const)
    await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,$2,$3,$4)", [agencyId, name, type, parent]);
  await pool.query("UPDATE agencies SET credit_limit_eur = 5000 WHERE id = $1", [subA]);
  const t: Record<string, string> = {};
  for (const [key, role, agencyId] of [["admin", "system_admin", null], ["office", "back_office", null], ["masterA", "master_agency", a], ["masterB", "master_agency", b], ["subA", "sub_agency", subA], ["subB", "sub_agency", subB]] as const) {
    const uid = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [uid, `exp-${key}@test.local`, hashPassword("integration-password-1"), role, agencyId]);
    t[key] = issueSession({ sub: uid, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  }
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Report Hotel','Antalya','active')", [h, a]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Double')", [r, h]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
    [p, r, JSON.stringify({cancellationPolicy: {type: "free_until", daysBefore: 2, penaltyPercent: 0}}), JSON.stringify({type: "full_prepay", dueDaysBefore: 3})]);
  await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,9),($1,$3,100,9)", [p, "2025-02-10", "2025-02-11"]);
  await request("POST", "/api/admin/publications", t.admin!, { ratePlanId: p, agencyId: subA, markupType: "percent", markupValue: 10 });
  await request("POST", "/api/admin/distribution-rules", t.admin!, { sellerAgencyId: a, buyerAgencyId: b, effect: "allow", platformMarginPercent: 0 });
  for (const token of [t.subA!, t.subB!]) {
    const s = await request("POST", "/api/agency/searches", token, { checkIn: "2025-02-10", checkOut: "2025-02-12", rooms: 1, adults: 2, children: 0, childAges: [], roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"] });
    const bk = await request("POST", "/api/agency/bookings", token, { quoteId: s.json.results[0].quoteId, guest: { firstName: "Test", lastName: "Guest", adults: 2, children: 0, childAges: [], email: "g@test.local", phone: "+905551112233", nationality: "TR" }, otherGuests: [{ firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" }], operationNote: "Late arrival" });
  }
  return { a, b, t };
}

function csvRows(body: string): string[][] {
  const out: string[][] = [];
  for (const line of body.replace(/^\uFEFF/, "").split("\r\n")) {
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
  return out;
}

async function main() {
  await setup();
  
  const w = await setup();
  const all = await request("GET", "/api/agency/bookings", w.t.subA!);
  console.log("All bookings:", all.json.items.length);
  console.log("First booking:", all.json.items[0]);

  const no = all.json.items[0].booking_no;
  await pool.query("UPDATE bookings SET status = 'cancelled' WHERE booking_no = $1", [no]);
  console.log("Updated booking to cancelled");

  const json = await request("GET", "/api/agency/bookings?status=approved", w.t.subA!);
  console.log("JSON with status=approved:", json.json.items.length);

  const csv = await request("GET", "/api/agency/bookings?status=approved&format=csv", w.t.subA!);
  console.log("CSV status:", csv.status);
  console.log("CSV body (raw):", JSON.stringify(csv.buf.toString("utf8")));
  console.log("CSV body (formatted):");
  console.log(csv.buf.toString("utf8"));
  console.log("CSV body length:", csv.buf.length);

  const rows = csvRows(csv.buf.toString("utf8"));
  console.log("Parsed CSV rows:", rows);
  console.log("Header row:", rows[0]);
  console.log("Header row booking_no index:", rows[0]?.indexOf("booking_no"));
  console.log("Data rows:", rows.slice(1));

  const dataRows = rows.slice(1);
  const mapped = dataRows.map(r => r[rows[0]!.indexOf("booking_no")]);
  console.log("Mapped:", mapped);

  console.log("JSON items:", json.json.items);
  console.log("Expected:", json.json.items.map((x: any) => x.booking_no).sort());
  console.log("Actual:", mapped.sort());
  
  server.close(); 
  await pool.end();
}

main().catch(console.error);
