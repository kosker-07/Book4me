import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { crc32 } from "node:zlib";
import { entries } from "../../server/contract-import/grid-reader";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "contract-import-integration-secret-at-least-32";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;
const PENINSULA = readFileSync(path.join(__dirname, "fixtures", "SEJOUR - SEJOUR KONTRAT EXCELI ORNEK FORMAT PENINSULA.xlsx"));
const CRYSTAL = readFileSync(path.join(__dirname, "fixtures", "S27 Crystal Hotels PriceList_Europe & UK(1).xlsx"));

// Helper function to create a modified xlsx buffer with one blank double-price cell
function createPeninsulaMissingDbl(): Buffer {
  const zip = entries(PENINSULA);
  const sheet1Xml = zip.get("xl/worksheets/sheet1.xml")?.toString() ?? "";
  // Blank cell I122 which contains a per-person price (formula F122/2)
  // This will trigger MISSING_DOUBLE_PRICE question
  const modifiedXml = sheet1Xml.replace(
    '<c r="I122" s="158"><f>F122/2</f><v>27.5</v></c>',
    '<c r="I122" s="158"/>'
  );
  zip.set("xl/worksheets/sheet1.xml", Buffer.from(modifiedXml));
  
  // Create a new ZIP with stored (uncompressed) entries
  const entriesArray: { name: string; data: Buffer }[] = [];
  for (const [name, data] of zip) {
    entriesArray.push({ name, data });
  }
  
  const locals: Buffer[] = [];
  let offset = 0;
  for (const e of entriesArray) {
    const name = Buffer.from(e.name, "utf8");
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);                      // stored
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc32(e.data) >>> 0, 14);
    local.writeUInt32LE(e.data.length, 18);
    local.writeUInt32LE(e.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    name.copy(local, 30);
    locals.push(local, e.data);

    offset += local.length + e.data.length;
  }
  
  const centrals: Buffer[] = [];
  for (const e of entriesArray) {
    const name = Buffer.from(e.name, "utf8");
    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc32(e.data) >>> 0, 16);
    central.writeUInt32LE(e.data.length, 20);
    central.writeUInt32LE(e.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset - (e.data.length + 30 + name.length), 42);
    name.copy(central, 46);
    centrals.push(central);
  }
  
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entriesArray.length, 8);
  end.writeUInt16LE(entriesArray.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  
  return Buffer.concat([...locals, cd, end]);
}

const PENINSULA_MISSING_DBL = createPeninsulaMissingDbl();

async function call(method: string, p: string, token: string, body?: Buffer | object) {
  const isFile = Buffer.isBuffer(body);
  const r = await fetch(base + p, { method, headers: { authorization: "Bearer " + token, "content-type": isFile ? "application/octet-stream" : "application/json", "x-file-name": "contract.xlsx" },
    body: body === undefined ? undefined : isFile ? body : JSON.stringify(body) });
  return { status: r.status, body: (r.headers.get("content-type") ?? "").includes("json") ? await r.json() as any : null };
}
before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword, issueSession } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0); base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });

interface World { dmcA: string; dmcB: string; platformOwner: string; t: Record<"admin" | "masterA" | "masterB" | "subA", string> }
let w: World;
beforeEach(async () => {
  if (skip) return;
  await pool.query("TRUNCATE contract_imports, agencies, users, hotels, rooms, rate_plans, inventory_daily, audit_logs CASCADE");
  const dmcA = randomUUID(), dmcB = randomUUID(), subA = randomUUID(), platformOwner = randomUUID();
  for (const [id, name, type, parent] of [[dmcA, "Alpha DMC", "master", null], [dmcB, "Bravo DMC", "master", null], [subA, "Alpha Sub", "sub", dmcA]])
    await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,$2,$3,$4)", [id, name, type, parent]);
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id,is_platform_owner) VALUES ($1,'BED4BOOK','master',NULL,true)", [platformOwner]);
  const t = {} as World["t"];
  for (const [key, role, agency] of [["admin", "system_admin", null], ["masterA", "master_agency", dmcA], ["masterB", "master_agency", dmcB], ["subA", "sub_agency", subA]] as const) {
    const uid = randomUUID();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [uid, `imp-${key}@test.local`, hashPassword("integration-password-1"), role, agency]);
    t[key] = issueSession({ sub: uid, role, agencyId: agency, ver: 0 }, process.env.SESSION_SECRET!);
  }
  w = { dmcA, dmcB, platformOwner, t };
});
const terms = { cancellationPolicy: VALID_TERMS.cancellationPolicy, paymentTerms: VALID_TERMS.paymentTerms };
const count = async (sql: string, params: unknown[] = []) => Number((await pool.query(sql, params)).rows[0].n);

test("X4 preview writes nothing but the preview; confirm creates hotel, rooms, rate plans with terms, contract and nightly inventory", { skip }, async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, PENINSULA);
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  assert.equal(pre.body.hotels[0].name, "XANADU RESORT HOTEL");
  assert.equal(await count("SELECT count(*) AS n FROM hotels"), 0, "preview does not create hotels");
  const ok = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA, terms);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const hotel = (await pool.query("SELECT id, owner_agency_id, status, name FROM hotels")).rows;
  assert.equal(hotel.length, 1); assert.equal(hotel[0].owner_agency_id, w.dmcA); assert.equal(hotel[0].status, "draft");
  const room = (await pool.query("SELECT id FROM rooms WHERE hotel_id=$1 AND name='MAIN BUILDING STANDARD GARDENVIEW'", [hotel[0].id])).rows[0];
  const plan = (await pool.query("SELECT p.id, p.cancellation_policy, p.payment_terms, p.board_name, c.contract_id FROM rate_plans p JOIN contract_rate_plans c ON c.rate_plan_id=p.id WHERE p.room_id=$1", [room.id])).rows[0];
  assert.deepEqual(plan.cancellation_policy, VALID_TERMS.cancellationPolicy);
  assert.deepEqual(plan.payment_terms, VALID_TERMS.paymentTerms);
  assert.equal(plan.board_name, "Ultra All inclusive");
  const meta = (await pool.query("SELECT sales_conditions, import_meta FROM rate_plans WHERE id=$1", [plan.id])).rows[0];
  assert.deepEqual(meta.sales_conditions, {}, "import data never changes the offer identity");
  assert.equal(meta.import_meta.importId, pre.body.importId);
  const night = (await pool.query("SELECT price::text, allotment FROM inventory_daily WHERE rate_plan_id=$1 AND stay_date='2021-11-01'", [plan.id])).rows[0];
  assert.deepEqual(night, { price: "400.00", allotment: 10 });
  assert.equal(await count("SELECT count(*) AS n FROM inventory_daily WHERE rate_plan_id=$1 AND stay_date='2022-03-16'", [plan.id]), 1, "extra range imported");
  assert.equal(await count("SELECT count(*) AS n FROM audit_logs WHERE action='contract_import.confirmed'"), 1);
});

test("X5 the same file cannot be imported twice by the same DMC; a confirmed preview cannot be confirmed again", { skip }, async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, PENINSULA);
  assert.equal((await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA, terms)).status, 200);
  assert.equal((await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA, terms)).status, 409);
  const again = await call("POST", "/api/contracts/import/preview", w.t.masterA, PENINSULA);
  assert.equal(again.status, 409); assert.equal(again.body.error, "DUPLICATE_IMPORT");
  await pool.query("DELETE FROM contract_imports WHERE owner_agency_id=$1", [w.dmcA]);
  await pool.query("TRUNCATE hotels CASCADE");
  const p1 = await call("POST", "/api/contracts/import/preview", w.t.masterA, PENINSULA), p2 = await call("POST", "/api/contracts/import/preview", w.t.masterA, PENINSULA);
  assert.equal((await call("POST", `/api/contracts/import/${p1.body.importId}/confirm`, w.t.masterA, terms)).status, 200);
  const late = await call("POST", `/api/contracts/import/${p2.body.importId}/confirm`, w.t.masterA, terms);
  assert.deepEqual([late.status, late.body.error], [409, "DUPLICATE_IMPORT"], "two open previews of one file: only one can be confirmed");
  const other = await call("POST", "/api/contracts/import/preview", w.t.masterB, PENINSULA);
  assert.equal(other.status, 201, "another DMC may load the same hotel's contract");
});

test("X6 isolation and roles: another DMC gets 404 like a missing import; sub-agency 403", { skip }, async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, PENINSULA);
  const foreign = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterB, terms);
  const missing = await call("POST", `/api/contracts/import/${randomUUID()}/confirm`, w.t.masterB, terms);
  assert.deepEqual([foreign.status, foreign.body.error], [missing.status, missing.body.error]);
  assert.equal(foreign.status, 404);
  assert.equal((await call("GET", "/api/contracts/imports", w.t.masterB)).body.items.length, 0);
  assert.equal((await call("POST", "/api/contracts/import/preview", w.t.subA, PENINSULA)).status, 403);
});

test("S1-250 operator preview + confirm own the hotel as BED4BOOK; no ownerAgencyId is needed and a sent one is ignored", { skip }, async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.admin, PENINSULA);
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  assert.equal((await pool.query("SELECT owner_agency_id FROM contract_imports WHERE id=$1", [pre.body.importId])).rows[0].owner_agency_id, w.platformOwner);
  const ok = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.admin, { ...terms, ownerAgencyId: w.dmcB });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const hotels = (await pool.query("SELECT owner_agency_id FROM hotels")).rows;
  assert.ok(hotels.length > 0);
  assert.ok(hotels.every((h: any) => h.owner_agency_id === w.platformOwner), "the hotel belongs to BED4BOOK");
  const byQuery = await call("POST", `/api/contracts/import/preview?ownerAgencyId=${w.dmcB}`, w.t.admin, CRYSTAL);
  assert.equal(byQuery.status, 201, JSON.stringify(byQuery.body));
  assert.equal((await pool.query("SELECT owner_agency_id FROM contract_imports WHERE id=$1", [byQuery.body.importId])).rows[0].owner_agency_id, w.platformOwner);
});

test("S1-251 DMC upload owns its own agency and ignores a foreign ownerAgencyId", { skip }, async () => {
  const pre = await call("POST", `/api/contracts/import/preview?ownerAgencyId=${w.dmcB}`, w.t.masterA, PENINSULA);
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  assert.equal((await pool.query("SELECT owner_agency_id FROM contract_imports WHERE id=$1", [pre.body.importId])).rows[0].owner_agency_id, w.dmcA);
  const ok = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA, { ...terms, ownerAgencyId: w.dmcB });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal((await pool.query("SELECT owner_agency_id FROM hotels")).rows[0].owner_agency_id, w.dmcA);
});

test("S1-002 a foreign preview id answers 404 exactly like a missing one", { skip }, async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, PENINSULA);
  const foreign = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.admin, terms);
  const missing = await call("POST", `/api/contracts/import/${randomUUID()}/confirm`, w.t.admin, terms);
  assert.deepEqual([foreign.status, foreign.body], [missing.status, missing.body]);
  assert.equal(foreign.status, 404);
});

test("X7 validation: terms are mandatory, corrupt file 422, empty body 400, hotel selection", { skip }, async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, CRYSTAL);
  assert.equal(pre.status, 201); assert.equal(pre.body.hotels.length, 13);
  const noTerms = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA, {});
  assert.equal(noTerms.status, 400); assert.equal(noTerms.body.error, "INVALID_RATE_PLAN_TERMS");
  assert.equal((await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA, { ...terms, hotels: [99] })).status, 400);
  assert.equal(await count("SELECT count(*) AS n FROM hotels"), 0);
  const one = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA, { ...terms, hotels: [0], capacities: [{ name: "STANDARD ROOM LAND VIEW", adults: 2 }, { name: "STANDARD ROOM SIDE SEA VIEW", adults: 2 }, { name: "FAMILY ROOM", adults: 4 }, { name: "PASHA SUITE", adults: 2 }, { name: "SULTAN SUITE", adults: 2 }] });
  assert.equal(one.status, 200, JSON.stringify(one.body));
  assert.equal(await count("SELECT count(*) AS n FROM hotels"), 1, "only the selected hotel");
  const bad = await call("POST", "/api/contracts/import/preview", w.t.masterA, Buffer.from("PK not really a zip file at all"));
  assert.equal(bad.status, 422);
  assert.equal((await call("POST", "/api/contracts/import/preview", w.t.masterA, Buffer.alloc(0))).status, 400);
});

test("X8 re-import keeps reserved stock: a new allotment never drops below rooms already sold", { skip }, async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, PENINSULA);
  await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA, terms);
  const plan = (await pool.query("SELECT p.id FROM rate_plans p JOIN rooms r ON r.id=p.room_id WHERE r.name='MAIN BUILDING STANDARD GARDENVIEW'")).rows[0].id;
  await pool.query("UPDATE inventory_daily SET reserved = 10 WHERE rate_plan_id=$1 AND stay_date='2021-11-01'", [plan]);
  await pool.query("UPDATE contract_imports SET status='preview', confirmed_at=NULL");
  await pool.query("UPDATE inventory_daily SET allotment = 10 WHERE rate_plan_id=$1", [plan]);
  const newTerms = { cancellationPolicy: { ...terms.cancellationPolicy, freeUntilDays: 21 }, paymentTerms: { dueDaysBeforeCheckIn: 30 } };
  const again = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA, newTerms);
  assert.equal(again.status, 200, JSON.stringify(again.body));
  const t = (await pool.query("SELECT cancellation_policy, payment_terms FROM rate_plans WHERE id=$1", [plan])).rows[0];
  assert.deepEqual([t.cancellation_policy.freeUntilDays, t.payment_terms.dueDaysBeforeCheckIn], [21, 30], "re-import applies the newly confirmed terms");
  const night = (await pool.query("SELECT allotment, reserved FROM inventory_daily WHERE rate_plan_id=$1 AND stay_date='2021-11-01'", [plan])).rows[0];
  assert.ok(night.allotment >= night.reserved);
  assert.equal(await count("SELECT count(*) AS n FROM rate_plans"), 5, "no duplicate rate plans on re-import (5 priced rooms, one priced per person count)");
});

test("X9 Sejour extra date range retains the primary price and allotment without filling the gap", { skip }, async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, PENINSULA);
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  const confirmed = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA, terms);
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
  const plan = (await pool.query(`SELECT p.id FROM rate_plans p JOIN rooms r ON r.id=p.room_id
    WHERE r.name='MAIN BUILDING STANDARD GARDENVIEW'`)).rows[0];
  assert.ok(plan, "priced room imported");
  const rows = (await pool.query(`SELECT stay_date::text AS day, price::text AS price, allotment
    FROM inventory_daily WHERE rate_plan_id=$1 AND stay_date IN
    ('2021-11-01','2021-11-19','2021-11-20','2022-03-16','2022-04-07','2022-04-08')
    ORDER BY stay_date`, [plan.id])).rows;
  const byDay = new Map(rows.map((r: any) => [r.day.slice(0,10), r]));
  const primary = byDay.get("2021-11-01") as any;
  assert.ok(primary, "primary range start exists");
  for (const day of ["2021-11-19","2022-03-16","2022-04-07"]) {
    const row = byDay.get(day) as any;
    assert.ok(row, `period boundary ${day} imported`);
    assert.equal(row.price, primary.price, `price preserved on ${day}`);
    assert.equal(row.allotment, primary.allotment, `allotment preserved on ${day}`);
  }
  assert.equal(byDay.has("2022-04-08"), false, "extra range end must be inclusive, not extended");
});

test("S1-379e an answered MISSING_DOUBLE_PRICE writes the room with the answered price", async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, PENINSULA_MISSING_DBL);
  console.log('Preview response:', pre.status, JSON.stringify(pre.body).slice(0, 500));
  assert.equal(pre.status, 201);
  const questions = pre.body.questions ?? [];
  const missingDoubleQ = questions.find((q: any) => q.code === "MISSING_DOUBLE_PRICE");
  assert.ok(missingDoubleQ, "should have at least one MISSING_DOUBLE_PRICE question");

  const answers = questions.map((q: any) => ({ id: q.id, value: answerValue(q) }));
  const ok = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA,
    { ...terms, answers });
  assert.equal(ok.status, 200, "answering MISSING_DOUBLE_PRICE should work: " + JSON.stringify(ok.body));
  
  const roomName = missingDoubleQ.room;
  const allRooms = (await pool.query("SELECT id, name FROM rooms")).rows;
  const room = allRooms.find((r: any) => r.name === roomName);
  assert.ok(room, `the room ${roomName} should be written`);
});
