import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { grantAllDepartments } from "./fixtures/operator-departments";
import { VALID_TERMS } from "./fixtures/rate-plan-terms";

// Destructive fixtures: CI supplies a disposable PostgreSQL database.
const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "j16b-tenant-test-secret-at-least-32";
let pool: any, server: Server, base = "";
const ids = { a: randomUUID(), b: randomUUID(), a1: randomUUID(), a2: randomUUID(), b1: randomUUID(),
  hotel: randomUUID(), room: randomUUID(), plan: randomUUID() };
const tokens: Record<string, string> = {};
let approvedId: string, approvalId: string;
const date = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
async function call(method: string, path: string, token: string, body?: unknown) {
  const response = await fetch(base + path, { method,
    headers: { authorization: "Bearer " + token, "content-type": "application/json", ...(path === "/api/agency/bookings" ? { "Idempotency-Key": randomUUID() } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body) });
  const raw = await response.text();
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { parsed = raw; }
  return { status: response.status, body: parsed };
}
before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });
beforeEach(async () => {
  if (skip) return;
  const { hashPassword } = await import("../../server/security");
  await pool.query("TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings CASCADE");
  for (const [id, name, type, parent] of [
    [ids.a,"DMC A","master",null], [ids.b,"DMC B","master",null],
    [ids.a1,"Sub A1","sub",ids.a], [ids.a2,"Sub A2","sub",ids.a],
    [ids.b1,"Sub B1","sub",ids.b]
  ]) await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,$2,$3,$4)",[id,name,type,parent]);
  for (const [name,agency,role] of [
    ["a",ids.a,"master_agency"], ["b",ids.b,"master_agency"],
    ["a1",ids.a1,"sub_agency"], ["a2",ids.a2,"sub_agency"], ["b1",ids.b1,"sub_agency"],
    ["operator",null,"back_office"], ["admin",null,"system_admin"]
  ]) {
    const email = name + "@j16b.local";
    await pool.query("INSERT INTO users(email,password_hash,role,agency_id) VALUES($1,$2,$3,$4)",
      [email,hashPassword("j16b-password-123"),role,agency]);
    const login = await call("POST","/api/auth/login","",{email,password:"j16b-password-123"});
    assert.equal(login.status,200,JSON.stringify(login));
    tokens[name] = (login.body as {token:string}).token;
  }
  await grantAllDepartments(pool);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'J16b Hotel','Antalya','active')",[ids.hotel,ids.a]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES($1,$2,'Standard',2,0)",[ids.room,ids.hotel]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES($1,$2,'AI','EUR',$3::jsonb,$4::jsonb)",
    [ids.plan,ids.room,JSON.stringify(VALID_TERMS.cancellationPolicy),JSON.stringify(VALID_TERMS.paymentTerms)]);
  for (const n of [30,31]) await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES($1,$2,100,5)",[ids.plan,date(n)]);
  await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value) VALUES($1,$2,$3,'percent',10)",[ids.a1,ids.hotel,ids.plan]);
  const search = await call("POST","/api/agency/searches",tokens.a1,{
    checkIn:date(30),checkOut:date(32),rooms:1,adults:2,children:0,childAges:[],
    roomOccupancies:[{adults:2,children:0,childAges:[]}],nationalities:["TR"]});
  assert.equal(search.status,200,JSON.stringify(search));
  const quotes = (search.body as any).results;
  assert.ok(quotes.length > 0,"J16b owner quote exists");
  const guest = {firstName:"Tenant",lastName:"Owner",adults:2,children:0,childAges:[],
    email:"tenant@example.com",phone:"+90 555 111 22 33",nationality:"TR"};
  const book = await call("POST","/api/agency/bookings",tokens.a1,{
    quoteId:quotes[0].quoteId,guest,operationNote:"J16b fixture booking",otherGuests:[{firstName:"Other",lastName:"Guest",type:"adult",nationality:"TR"}]});
  assert.equal(book.status,201,JSON.stringify(book));
  approvedId = (book.body as any).id;
  assert.ok(approvedId);
  await pool.query("UPDATE bookings SET status='approved' WHERE id=$1",[approvedId]);
  // Existing voucher/proforma routes must be functional for the owner.
  await pool.query(`INSERT INTO platform_settings(id, legal_name, address, tax_office, tax_number)
    VALUES (1, 'Test Issuer', 'Antalya, TR', 'Antalya', '1234567890')
    ON CONFLICT (id) DO UPDATE SET legal_name = EXCLUDED.legal_name, address = EXCLUDED.address,
      tax_office = EXCLUDED.tax_office, tax_number = EXCLUDED.tax_number`);
  const voucher = await call("GET",`/api/agency/bookings/${approvedId}/voucher`,tokens.a1);
  assert.equal(voucher.status,200,"owner voucher");
  await pool.query("UPDATE bookings SET status='pending' WHERE id=$1",[approvedId]);
  const proforma = await call("GET",`/api/agency/bookings/${approvedId}/proforma`,tokens.a1);
  assert.ok([200,201].includes(proforma.status),`owner proforma status ${proforma.status}`);
  await pool.query("UPDATE bookings SET status='approved' WHERE id=$1",[approvedId]);
  const pending = await pool.query("INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,guest_first_name,guest_last_name) SELECT $1,'J16B-CREDIT',agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,'awaiting_credit_approval',guest_first_name,guest_last_name FROM bookings WHERE id=$2 RETURNING id",[randomUUID(),approvedId]);
  approvalId = pending.rows[0].id;
});
const routes = [
  { method:"GET", path:"/api/agency/bookings/:id" },
  { method:"GET", path:"/api/backoffice/bookings/:id", backoffice:true },
  { method:"POST", path:"/api/agency/bookings/:id/cancel" },
  { method:"POST", path:"/api/agency/bookings/:id/submit" },
  { method:"GET", path:"/api/agency/bookings/:id/voucher" },
  { method:"GET", path:"/api/agency/bookings/:id/proforma" },
  { method:"POST", path:"/api/dmc/credit-approvals/:id/approve", dmc:true },
  { method:"POST", path:"/api/dmc/credit-approvals/:id/reject", dmc:true }
] as const;
for (const route of routes) test("J16 tenant 404 " + route.method + " " + route.path, {skip}, async () => {
  const target = "dmc" in route ? approvalId : approvedId;
  const ownerToken = "dmc" in route || "backoffice" in route ? tokens.a : tokens.a1;
  const attackers = "dmc" in route || "backoffice" in route ? [tokens.b] : [tokens.b1, tokens.a2];
  const url = (id:string) => route.path.replace(":id",id);
  for (const token of attackers) {
    const missing = await call(route.method,url(randomUUID()),token);
    const foreign = await call(route.method,url(target),token);
    assert.equal(foreign.status,404,JSON.stringify({route,foreign}));
    assert.deepEqual(foreign,missing,"foreign and missing must be indistinguishable");
  }
  const own = await call(route.method,url(target),ownerToken);
  assert.notEqual(own.status,404,"owner positive control must not be 404");
});

test("S1-113e DMC intervention on a foreign booking matches a missing booking", { skip }, async () => {
  const intervention = (id: string) =>
    call("POST", `/api/backoffice/bookings/${id}/interventions`, tokens.b, { action: "takeover" });
  const foreign = await intervention(approvedId);
  assert.equal(foreign.status, 404);
  assert.deepEqual(foreign.body, { error: "BOOKING_NOT_FOUND" });
  assert.deepEqual(foreign, await intervention(randomUUID()));
});

test("S1-112d and f expose only the agency charge and reversal in minor units", { skip }, async () => {
  await pool.query("UPDATE bookings SET status='cancelled' WHERE id=$1", [approvedId]);
  const detail = await call("GET", `/api/agency/bookings/${approvedId}`, tokens.a1);
  assert.equal(detail.status, 200);
  const { payments } = detail.body as { payments: Record<string, unknown>[] };
  assert.ok(Array.isArray(payments), "booking detail includes payments");
  assert.deepEqual(payments.map(({ type, amountMinor, currency, reversal }) => ({
    type, amountMinor, currency, reversal,
  })), [
    { type: "booking", amountMinor: 22000, currency: "EUR", reversal: false },
    { type: "reversal", amountMinor: -22000, currency: "EUR", reversal: true },
  ]);
  assert.doesNotMatch(JSON.stringify(payments), /supplier_agency_id|seller_legal_name/);
  const pending = await call("GET", `/api/agency/bookings/${approvalId}`, tokens.a1);
  assert.equal(pending.status, 200);
  assert.deepEqual((pending.body as { payments: unknown[] }).payments, []);
});

for (const [viewer, amounts] of [
  ["a", [-22000, 500]],
  ["operator", [500]],
  ["admin", [500]],
] as const) test(`S1-112d returns only the permitted payment rows for ${viewer}`, { skip }, async () => {
  await pool.query(
    `WITH entry AS (
       INSERT INTO ledger_entries(booking_id, kind, currency, description)
       VALUES ($1, 'booking', 'EUR', 'Operator-side fixture') RETURNING id
     )
     INSERT INTO ledger_lines(entry_id, party_kind, party_agency_id, debit, credit)
     SELECT id, 'dmc', $2::uuid, 5, 0 FROM entry
     UNION ALL SELECT id, 'dmc', $3::uuid, 0, 4 FROM entry
     UNION ALL SELECT id, 'platform_revenue', NULL, 0, 1 FROM entry`,
    [approvedId, ids.a, ids.b]);
  const detail = await call("GET", `/api/backoffice/bookings/${approvedId}`, tokens[viewer]);
  assert.equal(detail.status, 200, JSON.stringify(detail));
  const { payments } = detail.body as { payments: Record<string, unknown>[] };
  assert.deepEqual(payments.map(row => row.amountMinor), amounts);
  for (const payment of payments) {
    assert.deepEqual(Object.keys(payment).sort(), ["amountMinor", "currency", "date", "reversal", "type"]);
  }
});
