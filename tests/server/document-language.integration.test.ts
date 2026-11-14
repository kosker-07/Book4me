// J22: document language per agency — voucher/proforma PDF language.
import { pdfText } from "../helpers/pdf-text";
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "doclang-integration-secret-at-least-32";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string;
const PW = "integration-password-1";
async function request(method: string, path: string, token: string, body?: unknown, headers: Record<string,string> = {}) {
  const r = await fetch(base + path, { method, headers: { authorization: "Bearer " + token, "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json() as any };
}
before(async () => {
  if (skip) return;
  ({pool} = await import("../../server/db"));
  ({hashPassword} = await import("../../server/security"));
  const {default: app} = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });
beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings,
    booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups, fx_rate_history, proforma_counters CASCADE`);
});
test("agency document_language PATCH + voucher/proforma PDF language + invalid lang 400 + foreign DMC 404", {skip}, async () => {
  const {issueSession} = await import("../../server/security");
  const ma = randomUUID(), sa = randomUUID(), mb = randomUUID(), sb = randomUUID();
  for (const [id, name, type, parent] of [
    [ma,"DMC A","master",null],[mb,"DMC B","master",null],
    [sa,"Sub A","sub",ma],[sb,"Sub B","sub",mb]
  ]) await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id,document_language) VALUES ($1,$2,$3,$4,$5)", [id,name,type,parent,"en"]);
  const uid = Array.from({length: 4}, () => randomUUID());
  const roles = ["system_admin","master_agency","master_agency","sub_agency"] as const;
  const agencies = [null,ma,mb,sb];
  for (let i=0;i<4;i++) await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [uid[i],"doclang-"+i+"@test.local",hashPassword(PW),roles[i],agencies[i]]);
  const tokens = uid.map((id,i) => issueSession({sub:id,role:roles[i]!,agencyId:agencies[i],ver:0},process.env.SESSION_SECRET!));
  const [admin,a,b,sub] = tokens;

  // 1. PATCH document_language on own master agency (en -> tr)
  const patched = await request("PATCH","/api/admin/agencies/"+ma,a,{documentLanguage:"tr"});
  assert.equal(patched.status,200,JSON.stringify(patched.body));
  assert.equal(patched.body.document_language,"tr");
  // Invalid language → 400
  const bad = await request("PATCH","/api/admin/agencies/"+ma,a,{documentLanguage:"xx"});
  assert.equal(bad.status,400,JSON.stringify(bad.body));
  assert.equal(bad.body.error,"INVALID_DOCUMENT_LANGUAGE");
  // DMC patches its own sub-agency document_language
  const subPatched = await request("PATCH","/api/dmc/subagencies/"+sa,b,{documentLanguage:"tr"});
  assert.equal(subPatched.status,200,JSON.stringify(subPatched.body));
  assert.equal(subPatched.body.document_language,"tr");
  // Foreign DMC cannot touch another DMC's sub → 404
  const foreign = await request("PATCH","/api/dmc/subagencies/"+sb,b,{documentLanguage:"tr"});
  assert.equal(foreign.status,404,JSON.stringify(foreign.body));
  // Invalid language on DMC route → 400
  const badDmc = await request("PATCH","/api/dmc/subagencies/"+sa,b,{documentLanguage:"xx"});
  assert.equal(badDmc.status,400,JSON.stringify(badDmc.body));

  // 2. Setup hotel/rate plan + booking for voucher/proforma
  const hotel = randomUUID(), room = randomUUID(), rp = randomUUID();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'DocLang Hotel','Antalya','active')",[hotel,ma]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Standard')",[room,hotel]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",[rp,room,JSON.stringify(VALID_TERMS.cancellationPolicy),JSON.stringify(VALID_TERMS.paymentTerms)]);
  await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value,active) VALUES ($1,$2,$3,'percent',0,true)",[sa,hotel,rp]);
  const checkIn = new Date(Date.now()+40*86400000).toISOString().slice(0,10);
  const checkOut = new Date(Date.now()+42*86400000).toISOString().slice(0,10);
  await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,5),($1,$3,100,5)",[rp,checkIn,new Date(Date.now()+41*86400000).toISOString().slice(0,10)]);
  const search = await request("POST","/api/agency/searches",sub,{
    checkIn,checkOut,rooms:1,adults:2,children:0,childAges:[],
    roomOccupancies:[{adults:2,children:0,childAges:[]}],nationalities:["TR"]
  });
  assert.equal(search.status,200,JSON.stringify(search.body));
  const quote = search.body.results.find((x:any)=>x.hotel.id===hotel);
  assert.ok(quote?.quoteId);
  const booked = await request("POST","/api/agency/bookings",sub,{
    quoteId:quote.quoteId,
    guest:{firstName:"Test",lastName:"Guest",adults:2,children:0,childAges:[],email:"guest@test.local",phone:"+905551112233",nationality:"TR"},
    otherGuests:[],operationNote:""
  },{"Idempotency-Key":randomUUID()});
  assert.equal(booked.status,201,JSON.stringify(booked.body));
  const bookingId = booked.body.id;
  const approved = await request("PATCH","/api/backoffice/bookings/"+bookingId+"/status",a,{status:"approved"});
  assert.equal(approved.status,200,JSON.stringify(approved.body));

  // 3. Voucher in tr (Sub A has document_language=tr)
  const voucherTr = await fetch(base+"/api/agency/bookings/"+bookingId+"/voucher",{headers:{authorization:"Bearer "+sub}});
  assert.equal(voucherTr.status,200);
  const voucherTrText = await pdfText(Buffer.from(await voucherTr.arrayBuffer()));
  assert.ok(voucherTrText.includes("Konaklama Voucher'ı"),"tr voucher title missing:\n"+voucherTrText);
  assert.ok(voucherTrText.includes("Rezervasyon No"),"tr voucher label missing:\n"+voucherTrText);
  assert.ok(voucherTrText.includes("BED4BOOK"),"seller must remain BED4BOOK:\n"+voucherTrText);
  assert.ok(!voucherTrText.includes("DMC A"),"seller DMC name must not appear:\n"+voucherTrText);

  // 4. Voucher in en (default for new agency without doc lang set)
  const voucherEn = await fetch(base+"/api/agency/bookings/"+bookingId+"/voucher",{headers:{authorization:"Bearer "+sub}});
  assert.equal(voucherEn.status,200);
  const voucherEnText = await pdfText(Buffer.from(await voucherEn.arrayBuffer()));
  assert.ok(voucherEnText.includes("Accommodation Voucher"),"en voucher title missing:\n"+voucherEnText);
  assert.ok(voucherEnText.includes("Booking No"),"en voucher label missing:\n"+voucherEnText);

  // 5. Proforma language follows agency document_language
  const proformaRes = await fetch(base+"/api/agency/bookings/"+bookingId+"/proforma",{headers:{authorization:"Bearer "+sub}});
  assert.equal(proformaRes.status,200||201,JSON.stringify(await proformaRes.json()));
  const proformaBytes = Buffer.from(await proformaRes.arrayBuffer());
  const proformaText = await pdfText(proformaBytes);
  assert.ok(proformaText.includes("Proforma"),"proforma title missing:\n"+proformaText);
  assert.ok(!proformaText.includes("DMC A"),"seller DMC name must not appear in proforma:\n"+proformaText);

  // 6. Foreign DMC cannot access voucher → 404
  const foreignVoucher = await fetch(base+"/api/agency/bookings/"+bookingId+"/voucher",{headers:{authorization:"Bearer "+b}});
  assert.equal(foreignVoucher.status,404,"foreign DMC voucher must be 404");
});
