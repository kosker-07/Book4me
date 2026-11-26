// J22: document language per agency — voucher/proforma PDF language.
// DL1: PATCH + validation. DL2: voucher language. DL3: proforma language + seller hidden.
import { pdfText } from "../helpers/pdf-text";
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import { ratePlanTermsText } from "../../server/rate-plan-terms";
import { renderVoucher } from "../../server/voucher";
import { t } from "../../server/documents-i18n";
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
async function pdfBytes(token: string, path: string): Promise<Buffer> {
  const r = await fetch(base + path, { headers: { authorization: "Bearer " + token } });
  return Buffer.from(await r.arrayBuffer());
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
  // J24: proforma issuance requires a complete BED4BOOK issuer identity.
  await pool.query("INSERT INTO platform_settings(id,legal_name,address,tax_office,tax_number) VALUES (1,'BED4BOOK Turizm A.Ş.','Antalya, TR','Antalya Kurumlar','1234567890') ON CONFLICT (id) DO UPDATE SET legal_name=EXCLUDED.legal_name,address=EXCLUDED.address,tax_office=EXCLUDED.tax_office,tax_number=EXCLUDED.tax_number");
});
test("DL1 agency document_language PATCH + validation", {skip}, async () => {
  const {issueSession} = await import("../../server/security");
  const ma = randomUUID(), sa = randomUUID(), mb = randomUUID(), sb = randomUUID();
  for (const [id, name, type, parent] of [
    [ma,"DMC A","master",null],[mb,"DMC B","master",null],
    [sa,"Sub A","sub",ma],[sb,"Sub B","sub",mb]
  ]) await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id,document_language) VALUES ($1,$2,$3,$4,$5)", [id,name,type,parent,"en"]);
  const uid = Array.from({length: 5}, () => randomUUID());
  const roles = ["system_admin","master_agency","master_agency","sub_agency","sub_agency"] as const;
  const agencies = [null,ma,mb,sa,sb];
  for (let i=0;i<5;i++) await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [uid[i],"doclang-"+i+"@test.local",hashPassword(PW),roles[i],agencies[i]]);
  const tokens = uid.map((id,i) => issueSession({sub:id,role:roles[i]!,agencyId:agencies[i],ver:0},process.env.SESSION_SECRET!));
  const [admin,a,b,subA,subB] = tokens;

  // master patch on own agency via admin route: requires markup-only; docLanguage alone → 403 (existing rule)
  const masterOnly = await request("PATCH","/api/admin/agencies/"+ma,a,{documentLanguage:"tr"});
  assert.equal(masterOnly.status,403,JSON.stringify(masterOnly.body));
  // admin/back_office can patch any agency document_language → 200
  const patched = await request("PATCH","/api/admin/agencies/"+ma,admin,{documentLanguage:"tr"});
  assert.equal(patched.status,200,JSON.stringify(patched.body));
  assert.equal(patched.body.document_language,"tr");
  assert.equal((await request("PATCH","/api/admin/agencies/"+sa,admin,{documentLanguage:"tr"})).status,200);
  // invalid language → 400
  const bad = await request("PATCH","/api/admin/agencies/"+ma,admin,{documentLanguage:"xx"});
  assert.equal(bad.status,400,JSON.stringify(bad.body));
  assert.equal(bad.body.error,"INVALID_DOCUMENT_LANGUAGE");
  // DMC patches own sub → 200
  const subPatched = await request("PATCH","/api/dmc/subagencies/"+sb,b,{documentLanguage:"tr"});
  assert.equal(subPatched.status,200,JSON.stringify(subPatched.body));
  assert.equal(subPatched.body.document_language,"tr");
  // DMC patches foreign DMC's sub → 404, body identical to missing id
  const foreign = await request("PATCH","/api/dmc/subagencies/"+sa,b,{documentLanguage:"tr"});
  assert.equal(foreign.status,404,JSON.stringify(foreign.body));
  const missing = await request("PATCH","/api/dmc/subagencies/"+randomUUID(),b,{documentLanguage:"tr"});
  assert.equal(missing.status,404);
  assert.deepStrictEqual(foreign.body, missing.body);
  // invalid language on DMC route → 400
  const badDmc = await request("PATCH","/api/dmc/subagencies/"+sb,b,{documentLanguage:"xx"});
  assert.equal(badDmc.status,400,JSON.stringify(badDmc.body));
  assert.equal(badDmc.body.error,"INVALID_DOCUMENT_LANGUAGE");
});
test("DL2 voucher language follows document_language", {skip}, async () => {
  const {issueSession} = await import("../../server/security");
  const ma = randomUUID(), sa = randomUUID();
  for (const [id, name, type, parent] of [
    [ma,"DMC A","master",null],[sa,"Sub A","sub",ma]
  ]) await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id,document_language) VALUES ($1,$2,$3,$4,$5)", [id,name,type,parent,"en"]);
  const uid = Array.from({length: 3}, () => randomUUID());
  const roles = ["system_admin","master_agency","sub_agency"] as const;
  const agencies = [null,ma,sa];
  for (let i=0;i<3;i++) await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [uid[i],"doclang-"+i+"@test.local",hashPassword(PW),roles[i],agencies[i]]);
  const tokens = uid.map((id,i) => issueSession({sub:id,role:roles[i]!,agencyId:agencies[i],ver:0},process.env.SESSION_SECRET!));
  const [admin,a,subA] = tokens;

  const hotel = randomUUID(), room = randomUUID(), rp = randomUUID();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'DocLang Hotel','Antalya','active')",[hotel,ma]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Standard')",[room,hotel]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",[rp,room,JSON.stringify(VALID_TERMS.cancellationPolicy),JSON.stringify(VALID_TERMS.paymentTerms)]);
  await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value,active) VALUES ($1,$2,$3,'percent',0,true)",[sa,hotel,rp]);
  const checkIn = new Date(Date.now()+40*86400000).toISOString().slice(0,10);
  const checkOut = new Date(Date.now()+42*86400000).toISOString().slice(0,10);
  await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,5),($1,$3,100,5)",[rp,checkIn,new Date(Date.now()+41*86400000).toISOString().slice(0,10)]);
  const search = await request("POST","/api/agency/searches",subA,{
    checkIn,checkOut,rooms:1,adults:2,children:0,childAges:[],
    roomOccupancies:[{adults:2,children:0,childAges:[]}],nationalities:["TR"]
  });
  assert.equal(search.status,200,JSON.stringify(search.body));
  const quote = search.body.results.find((x:any)=>x.hotel.id===hotel);
  assert.ok(quote?.quoteId);
  const booked = await request("POST","/api/agency/bookings",subA,{
    quoteId:quote.quoteId,
    guest:{firstName:"Test",lastName:"Guest",adults:2,children:0,childAges:[],email:"guest@test.local",phone:"+905551112233",nationality:"TR"},
    otherGuests:[{firstName:"Second",lastName:"Guest",type:"adult",nationality:"TR"}],operationNote:"Late arrival"
  },{"Idempotency-Key":randomUUID()});
  assert.equal(booked.status,201,JSON.stringify(booked.body));
  const bookingId = booked.body.id;
  const approved = await request("PATCH","/api/backoffice/bookings/"+bookingId+"/status",a,{status:"approved"});
  assert.equal(approved.status,200,JSON.stringify(approved.body));

  // default is en → voucher has EN strings
  let voucher = await pdfBytes(subA, "/api/agency/bookings/"+bookingId+"/voucher");
  let voucherText = await pdfText(voucher);
  assert.ok(voucherText.includes("Accommodation Voucher"),"en voucher title missing:\n"+voucherText);
  assert.ok(voucherText.includes("Booking No"),"en voucher label missing:\n"+voucherText);

  // set tr → voucher has TR strings
  const patchTr = await request("PATCH","/api/admin/agencies/"+sa,a,{documentLanguage:"tr"});
  assert.equal(patchTr.status,200,JSON.stringify(patchTr.body));
  voucher = await pdfBytes(subA, "/api/agency/bookings/"+bookingId+"/voucher");
  voucherText = await pdfText(voucher);
  assert.ok(voucherText.includes("Konaklama Voucher'ı"),"tr voucher title missing:\n"+voucherText);
  assert.ok(voucherText.includes("Rezervasyon No"),"tr voucher label missing:\n"+voucherText);
  assert.ok(voucherText.includes("BED4BOOK"),"seller must remain BED4BOOK:\n"+voucherText);
  assert.ok(!voucherText.includes("DMC A"),"seller DMC name must not appear:\n"+voucherText);
});
test("DL3 proforma language + seller hidden", {skip}, async () => {
  const {issueSession} = await import("../../server/security");
  const ma = randomUUID(), sa = randomUUID();
  for (const [id, name, type, parent] of [
    [ma,"DMC A","master",null],[sa,"Sub A","sub",ma]
  ]) await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id,document_language) VALUES ($1,$2,$3,$4,$5)", [id,name,type,parent,"en"]);
  const uid = Array.from({length: 3}, () => randomUUID());
  const roles = ["system_admin","master_agency","sub_agency"] as const;
  const agencies = [null,ma,sa];
  for (let i=0;i<3;i++) await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [uid[i],"doclang-"+i+"@test.local",hashPassword(PW),roles[i],agencies[i]]);
  const tokens = uid.map((id,i) => issueSession({sub:id,role:roles[i]!,agencyId:agencies[i],ver:0},process.env.SESSION_SECRET!));
  const [admin,a,subA] = tokens;

  const hotel = randomUUID(), room = randomUUID(), rp = randomUUID();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'DocLang Hotel','Antalya','active')",[hotel,ma]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Standard')",[room,hotel]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",[rp,room,JSON.stringify(VALID_TERMS.cancellationPolicy),JSON.stringify(VALID_TERMS.paymentTerms)]);
  await pool.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value,active) VALUES ($1,$2,$3,'percent',0,true)",[sa,hotel,rp]);
  const checkIn = new Date(Date.now()+40*86400000).toISOString().slice(0,10);
  const checkOut = new Date(Date.now()+42*86400000).toISOString().slice(0,10);
  await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,5),($1,$3,100,5)",[rp,checkIn,new Date(Date.now()+41*86400000).toISOString().slice(0,10)]);
  const search = await request("POST","/api/agency/searches",subA,{
    checkIn,checkOut,rooms:1,adults:2,children:0,childAges:[],
    roomOccupancies:[{adults:2,children:0,childAges:[]}],nationalities:["TR"]
  });
  assert.equal(search.status,200,JSON.stringify(search.body));
  const quote = search.body.results.find((x:any)=>x.hotel.id===hotel);
  assert.ok(quote?.quoteId);
  const booked = await request("POST","/api/agency/bookings",subA,{
    quoteId:quote.quoteId,
    guest:{firstName:"Test",lastName:"Guest",adults:2,children:0,childAges:[],email:"guest@test.local",phone:"+905551112233",nationality:"TR"},
    otherGuests:[{firstName:"Second",lastName:"Guest",type:"adult",nationality:"TR"}],operationNote:"Late arrival"
  },{"Idempotency-Key":randomUUID()});
  assert.equal(booked.status,201,JSON.stringify(booked.body));
  const bookingId = booked.body.id;
  const approved = await request("PATCH","/api/backoffice/bookings/"+bookingId+"/status",a,{status:"approved"});
  assert.equal(approved.status,200,JSON.stringify(approved.body));

  // proforma first issue in en → 201, assert EN label
  let proformaRes = await fetch(base+"/api/agency/bookings/"+bookingId+"/proforma",{headers:{authorization:"Bearer "+subA}});
  assert.equal(proformaRes.status,201,"proforma first issue must be 201, got "+proformaRes.status);
  let proformaText = await pdfText(Buffer.from(await proformaRes.arrayBuffer()));
  assert.ok(proformaText.includes("Contract amount"),"proforma EN label missing:\n"+proformaText);
  assert.ok(!proformaText.includes("DMC A"),"seller DMC name must not appear in proforma:\n"+proformaText);

  // switch agency to tr → Back Office reissue → assert TR label on the new version
  const patchTr = await request("PATCH","/api/admin/agencies/"+sa,a,{documentLanguage:"tr"});
  assert.equal(patchTr.status,200,JSON.stringify(patchTr.body));
  const reissue = await fetch(base+"/api/backoffice/bookings/"+bookingId+"/proforma/reissue", {
    method: "POST",
    headers: { authorization: "Bearer " + admin, "content-type": "application/json" },
    body: JSON.stringify({ reason: "document language changed to tr" }),
  });
  assert.equal(reissue.status,201,"proforma reissue must be 201, got "+reissue.status);
  proformaText = await pdfText(Buffer.from(await reissue.arrayBuffer()));
  assert.ok(proformaText.includes("Kontrat tutarı"),"proforma TR label missing:\n"+proformaText);
  assert.ok(!proformaText.includes("DMC A"),"seller DMC name must not appear in proforma:");
});

// S1-072: the cancellation/payment paragraph and the status must follow the document language.
// The paragraph is built by ratePlanTermsText(); today it ignores the language and returns Turkish only.
const TERMS_CASES = {
  en: "Free cancellation until 7 days before check-in",
  tr: "Girişten 7 gün öncesine kadar ücretsiz iptal",
  ar: "إلغاء مجاني حتى 7 يومًا قبل الوصول",
  ru: "Бесплатная отмена не позднее чем за 7 дн. до заезда",
} as const;

test("S1-072v1 cancellation/payment sentence differs per document language (EN/TR/AR/RU)", {skip}, () => {
  const { cancellationPolicy, paymentTerms } = VALID_TERMS;
  const terms = (lang: string) =>
    (ratePlanTermsText as unknown as (c: unknown, p: unknown, l: string) => string)(cancellationPolicy, paymentTerms, lang);

  for (const [lang, expected] of Object.entries(TERMS_CASES)) {
    const text = terms(lang);
    assert.ok(text.includes(expected), `${lang} terms missing ${JSON.stringify(expected)} — got ${JSON.stringify(text)}`);
  }
  // No Turkish word or character may leak into EN or RU.
  for (const lang of ["en", "ru"] as const) {
    const text = terms(lang);
    assert.doesNotMatch(text, /Giriş|iptal|Ödeme|ceza|ücretsiz/i, `${lang} terms contain Turkish: ${text}`);
    assert.doesNotMatch(text, /[çğıöşü]/i, `${lang} terms contain Turkish characters: ${text}`);
  }
  const all = (["en", "tr", "ar", "ru"] as const).map(terms);
  assert.equal(new Set(all).size, 4, "terms sentence must differ per language: " + JSON.stringify(all));
});

// Every fixed text the voucher PDF prints. AR/RU must carry a real translation, not an English copy.
// `footer` is a brand-only string and stays Latin in every language by design (analysis §2).
const VOUCHER_KEYS = [
  "pdfTitleVoucher", "pdfSubjectVoucher", "headerLine", "docTitleVoucher",
  "bookingNo", "status", "statusApproved", "hotel", "location", "checkIn", "checkOut",
  "nights", "room", "board", "cancellation", "guest", "occupancy", "perRoom", "roomNo",
  "adult", "child", "nationality", "agency", "operationNote", "clientReference",
  "customerReference", "issued", "footer",
];
const BRAND_ONLY = new Set(["footer"]);

test("S1-072v2 AR/RU dictionary has every voucher key and no English copy", {skip}, () => {
  for (const lang of ["ar", "ru"] as const) {
    for (const key of VOUCHER_KEYS) {
      const value = t(lang, key);
      assert.notEqual(value, key, `${lang}.${key} is missing (fell back to the key itself)`);
      if (!BRAND_ONLY.has(key)) {
        assert.notEqual(value, t("en", key), `${lang}.${key} is still an English copy: ${JSON.stringify(value)}`);
      }
    }
  }
});

const STATUS_LABELS: [string, string][] = [
  ["draft", "Draft"],
  ["awaiting_credit_approval", "Awaiting credit approval"],
  ["pending", "Pending"],
  ["rejected", "Rejected"],
  ["cancelled", "Cancelled"],
];
const voucherFor = (status: string, docLang = "en"): any => ({
  bookingNo: "B-1", status, hotelName: "Test Hotel", hotelLocation: "Antalya",
  checkIn: "2026-12-01", checkOut: "2026-12-02", nights: 1, roomName: "Standard",
  board: "BB", rooms: 1, roomOccupancies: null,
  cancellationPolicy: VALID_TERMS.cancellationPolicy, paymentTerms: VALID_TERMS.paymentTerms,
  guestName: "Test Guest", adults: 2, children: 0, childAges: [], nationality: "TR",
  operationNote: null, agencyName: "Test Agency", issuedAt: new Date("2026-11-11T12:00:00Z"), docLang,
});

test("S1-072v3 status prints as a label, not the raw code (voucher, EN + TR)", {skip}, async () => {
  for (const [code, label] of STATUS_LABELS) {
    const text = await pdfText(await renderVoucher(voucherFor(code)));
    assert.ok(text.includes(label), `voucher ${code} must show ${JSON.stringify(label)}:\n${text}`);
    assert.ok(!new RegExp(`\\b${code}\\b`).test(text), `voucher ${code} must not show the raw code:\n${text}`);
  }
  const tr = await pdfText(await renderVoucher(voucherFor("pending", "tr")));
  assert.ok(tr.includes("Beklemede"), "TR voucher pending status must be a label:\n" + tr);
  assert.ok(!/\bpending\b/.test(tr), "TR voucher must not show the raw pending code:\n" + tr);
});
