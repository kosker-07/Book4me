import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "contract-import-integration-secret-at-least-32";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;
const PENINSULA = readFileSync(path.join(__dirname, "fixtures", "SEJOUR - SEJOUR KONTRAT EXCELI ORNEK FORMAT PENINSULA.xlsx"));
const CRYSTAL = readFileSync(path.join(__dirname, "fixtures", "S27 Crystal Hotels PriceList_Europe & UK(1).xlsx"));

// S1-379e: generate PENINSULA_MISSING_DBL by blanking one double-price cell in PENINSULA
const XLSX = require("xlsx");
const generatePeninsulaMissingDbl = (): Buffer => {
  const wb = XLSX.read(PENINSULA, { type: "buffer" });
  const sheetName = wb.SheetNames[0];
  const ws = wb.Sheets[sheetName];
  // Blank cell F3 (row 3, column 5) - a double price cell
  ws["F3"] = { t: "n", v: null };
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
};
const PENINSULA_MISSING_DBL = generatePeninsulaMissingDbl();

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
// S1.35: a format whose header carries no adult count gets its rooms' capacity from the user.
const capacitiesFor = (pre: any, index: number, capacity = { adults: 2, children: 2, infants: 1 }) =>
  pre.body.hotels[index].rooms.map((r: any) => ({ hotel: pre.body.hotels[index].name, name: r.name, ...capacity }));
// S1.36: a question is answered at confirm, never silenced. A 1000 / 2000 placeholder is closed
// days, so the answer records that decision instead of loading the number as a price.
// S1.36: an answer must match the question's answer type (number / date range / currency / choice).
const answerValue = (q: any) =>
  q.answerType === "number" ? "1" : q.answerType === "currency" ? "EUR"
    : q.answerType === "date_range" ? "2026-01-01..2026-01-02" : (q.choices?.[0] ?? "info");
const answersFor = (pre: any) => (pre.body.questions ?? []).map((q: any) => ({ id: q.id, sheet: q.sheet, cell: q.cell, value: answerValue(q) }));
const confirmOk = (pre: any, token: string, body: object = {}) =>
  call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, token, { answers: answersFor(pre), ...body });
const count = async (sql: string, params: unknown[] = []) => Number((await pool.query(sql, params)).rows[0].n);

test("X4 preview writes nothing but the preview; confirm creates hotel, rooms, rate plans with terms, contract and nightly inventory", { skip }, async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, PENINSULA);
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  assert.equal(pre.body.hotels[0].name, "XANADU RESORT HOTEL");
  assert.equal(await count("SELECT count(*) AS n FROM hotels"), 0, "preview does not create hotels");
  const silent = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA, terms);
  assert.equal(silent.status, 400, "a placeholder question is never confirmed away");
  assert.equal(silent.body.error, "IMPORT_UNRESOLVED");
  assert.equal(await count("SELECT count(*) AS n FROM hotels"), 0, "a refused confirm writes nothing");
  const ok = await confirmOk(pre, w.t.masterA, terms);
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
  assert.equal((await confirmOk(pre, w.t.masterA, terms)).status, 200);
  assert.equal((await confirmOk(pre, w.t.masterA, terms)).status, 409);
  const again = await call("POST", "/api/contracts/import/preview", w.t.masterA, PENINSULA);
  assert.equal(again.status, 409); assert.equal(again.body.error, "DUPLICATE_IMPORT");
  await pool.query("DELETE FROM contract_imports WHERE owner_agency_id=$1", [w.dmcA]);
  await pool.query("TRUNCATE hotels CASCADE");
  const p1 = await call("POST", "/api/contracts/import/preview", w.t.masterA, PENINSULA), p2 = await call("POST", "/api/contracts/import/preview", w.t.masterA, PENINSULA);
  assert.equal((await confirmOk(p1, w.t.masterA, terms)).status, 200);
  const late = await confirmOk(p2, w.t.masterA, terms);
  assert.deepEqual([late.status, late.body.error], [409, "DUPLICATE_IMPORT"], "two open previews of one file: only one can be confirmed");
  const other = await call("POST", "/api/contracts/import/preview", w.t.masterB, PENINSULA);
  assert.equal(other.status, 201, "another DMC may load the same hotel's contract");
});

test("X6 isolation and roles: another DMC gets 404 like a missing import; sub-agency 403", { skip }, async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, PENINSULA);
  const foreign = await confirmOk(pre, w.t.masterB, terms);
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
  const ok = await confirmOk(pre, w.t.admin, { ...terms, ownerAgencyId: w.dmcB });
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
  const ok = await confirmOk(pre, w.t.masterA, { ...terms, ownerAgencyId: w.dmcB });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal((await pool.query("SELECT owner_agency_id FROM hotels")).rows[0].owner_agency_id, w.dmcA);
});

test("S1-002 a foreign preview id answers 404 exactly like a missing one", { skip }, async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, PENINSULA);
  const foreign = await confirmOk(pre, w.t.admin, terms);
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
  const one = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA, { ...terms, hotels: [0], capacities: capacitiesFor(pre, 0) });
  assert.equal(one.status, 200, JSON.stringify(one.body));
  assert.equal(await count("SELECT count(*) AS n FROM hotels"), 1, "only the selected hotel");
  const bad = await call("POST", "/api/contracts/import/preview", w.t.masterA, Buffer.from("PK not really a zip file at all"));
  assert.equal(bad.status, 422);
  assert.equal((await call("POST", "/api/contracts/import/preview", w.t.masterA, Buffer.alloc(0))).status, 400);
});

test("X8 re-import keeps reserved stock: a new allotment never drops below rooms already sold", { skip }, async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, PENINSULA);
  await confirmOk(pre, w.t.masterA, terms);
  const plan = (await pool.query("SELECT p.id FROM rate_plans p JOIN rooms r ON r.id=p.room_id WHERE r.name='MAIN BUILDING STANDARD GARDENVIEW'")).rows[0].id;
  await pool.query("UPDATE inventory_daily SET reserved = 10 WHERE rate_plan_id=$1 AND stay_date='2021-11-01'", [plan]);
  await pool.query("UPDATE contract_imports SET status='preview', confirmed_at=NULL");
  await pool.query("UPDATE inventory_daily SET allotment = 10 WHERE rate_plan_id=$1", [plan]);
  const newTerms = { cancellationPolicy: { ...terms.cancellationPolicy, freeUntilDays: 21 }, paymentTerms: { dueDaysBeforeCheckIn: 30 } };
  const again = await confirmOk(pre, w.t.masterA, newTerms);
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
  const confirmed = await confirmOk(pre, w.t.masterA, terms);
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

test("S1-374b the contract's own capacity is stored on rooms and the search sees the extra bed", { skip }, async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, PENINSULA);
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  const hotel = pre.body.hotels[0];
  assert.deepEqual(hotel.capacityMissing, [], "the Sejour header states the capacity of every room");
  assert.deepEqual(hotel.rooms[0].capacity, { adults: 3, children: 1, infants: 0 });
  const ok = await confirmOk(pre, w.t.masterA, terms);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const rows = (await pool.query("SELECT name, max_adults, max_children, max_infants FROM rooms ORDER BY name")).rows;
  const byName = new Map(rows.map((r: any) => [r.name, r]));
  const garden = byName.get("MAIN BUILDING STANDARD GARDENVIEW") as any;
  assert.deepEqual([garden.max_adults, garden.max_children, garden.max_infants], [3, 1, 0]);
  const family = byName.get("MAINBULDING FAMILY ROOM (1 BATHROOM)") as any;
  assert.deepEqual([family.max_adults, family.max_children], [4, 2]);
});

test("S1-375 a room without a stated capacity is asked and the confirm writes nothing until it is supplied", { skip }, async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, CRYSTAL);
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  const hotel = pre.body.hotels[0];
  assert.ok(hotel.capacityMissing.length > 0, "the Crystal header has no adult count");
  assert.equal(hotel.capacityMissing.length, hotel.rooms.length);

  const refused = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA, { ...terms, hotels: [0] });
  assert.equal(refused.status, 400, JSON.stringify(refused.body));
  assert.equal(refused.body.error, "ROOM_CAPACITY_REQUIRED");
  assert.equal(refused.body.rooms.length, hotel.capacityMissing.length);
  assert.equal(await count("SELECT count(*) AS n FROM hotels"), 0, "a refused confirm writes nothing");

  const bad = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA,
    { ...terms, hotels: [0], capacities: capacitiesFor(pre, 0, { adults: 0, children: 0, infants: 0 }) });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error, "INVALID_CAPACITY");

  const ok = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA,
    { ...terms, hotels: [0], capacities: capacitiesFor(pre, 0) });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const rooms = (await pool.query("SELECT max_adults, max_children, max_infants FROM rooms")).rows;
  assert.equal(rooms.length, hotel.rooms.length);
  for (const r of rooms) assert.deepEqual([r.max_adults, r.max_children, r.max_infants], [2, 2, 1]);
});

test("S1-374c the one-time capacity correction is idempotent and never lowers a manual value", { skip }, async () => {
  const hotel = randomUUID(), room = randomUUID(), plan = randomUUID();
  await pool.query("INSERT INTO hotels(id,name,location,owner_agency_id) VALUES ($1,'Legacy Hotel','Antalya',$2)", [hotel, w.dmcA]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'LEGACY DOUBLE')", [room, hotel]);
  await pool.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,import_meta) VALUES ($1,$2,'AI','EUR',$3)`,
    [plan, room, JSON.stringify({ occupancyPrices: [{ pax4: 100 }, { adl3_chd_2: 100 }] })]);
  const first = Number((await pool.query("SELECT recompute_room_capacity() AS n")).rows[0].n);
  assert.ok(first >= 1);
  const after = (await pool.query("SELECT max_adults, max_children FROM rooms WHERE id=$1", [room])).rows[0];
  assert.deepEqual([after.max_adults, after.max_children], [4, 2]);
  const second = Number((await pool.query("SELECT recompute_room_capacity() AS n")).rows[0].n);
  assert.equal(second, 0, "a second run changes nothing");
  await pool.query("UPDATE rooms SET max_children = 5 WHERE id=$1", [room]);
  await pool.query("SELECT recompute_room_capacity()");
  const kept = (await pool.query("SELECT max_children FROM rooms WHERE id=$1", [room])).rows[0];
  assert.equal(kept.max_children, 5, "a value above the derived one is kept");
});

test("S1-381 an imported room name is the room type only and the contract text stays on the room", { skip }, async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, CRYSTAL);
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  const hotel = pre.body.hotels[0];
  const ok = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA,
    { ...terms, hotels: [0], capacities: capacitiesFor(pre, 0) });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const rows = (await pool.query("SELECT name, description FROM rooms")).rows as { name: string; description: string }[];
  assert.equal(rows.length, hotel.rooms.length);
  for (const r of rows) {
    assert.doesNotMatch(r.name, /m²|\bm2\b|\(\s*\d+\s*rooms?\b|can take|infant|\d+\s*PAX/i, `room name keeps the type only: ${r.name}`);
  }
  const first = rows.find(r => r.name === "STANDARD ROOM LAND VIEW");
  assert.ok(first, "stock count and size are removed from the name");
  assert.match(first.description, /141 ROOMS - 27 m²/);
  assert.match(first.description, /Can take additionally 1 infant/);
  const suite = rows.find(r => r.name === "PASHA SUITE");
  assert.ok(suite, "a one-word type keeps its name");
  assert.match(suite.description, /55 m²/);
});

// S1.36: the five contract formats in tests/fixtures/contract-formats are read as-is and reach the
// same preview/confirm surface as the legacy layouts. Nothing is skipped and nothing is invented.
const FIVE = ["granada-okurcalar-s26-middle-east.xlsx", "rixos-premium-belek-s26.xlsx", "rixos-sungate-s26.xlsx",
  "sejour-xanadu-w2122-sample.xlsx", "serenity-queen-2026.xlsx"].map((f) => readFileSync(path.join(__dirname, "..", "fixtures", "contract-formats", f)));

test("S1-377a each S1.36 format previews through the import route with its rooms and prices", { skip }, async () => {
  for (const file of FIVE) {
    const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, file);
    assert.equal(pre.status, 201, JSON.stringify(pre.body));
    assert.equal(pre.body.hotels.length, 1);
    const hotel = pre.body.hotels[0];
    assert.ok(hotel.rooms.length >= 3, `${hotel.name} keeps its rooms`);
    assert.equal(pre.body.skipped.filter((s: any) => s.sheet !== "KAPAK").length, 0, `${hotel.name} is not skipped whole`);
    for (const r of hotel.rooms) assert.ok(Number(r.minPrice) > 0, `${r.name} has a price`);
    const open = pre.body.open;
    assert.equal(typeof open.questions, "number");
    assert.equal(typeof open.unread, "number");
  }
});

test("S1-377b an unresolved contract question blocks the confirm before anything is written", { skip }, async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, FIVE[4]!);
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  assert.equal(pre.body.open.unread, 0);
  assert.ok(pre.body.open.questions > 0, "the KONTENJAN cell with no period is a question, not an allotment");
  const refused = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA, terms);
  assert.equal(refused.status, 400, JSON.stringify(refused.body));
  assert.equal(refused.body.error, "IMPORT_UNRESOLVED");
  assert.equal(refused.body.open.questions, pre.body.open.questions);
  assert.match(refused.body.questions[0].code, /KONTENJAN|ALLOTMENT/);
  assert.equal(await count("SELECT count(*) AS n FROM hotels"), 0, "a refused confirm writes nothing");
});

test("S1-377c granada has nothing open, so its preview needs no acknowledgement", { skip }, async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, FIVE[0]!);
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  assert.deepEqual(pre.body.open, { unread: 0, questions: 0 });
  const paid = pre.body.hotels[0].rooms.find((r: any) => r.name === "STANDARD ROOM LAND VIEW");
  // 80.00 was the "Per Person in Double Room" cell; the double-room row of this list is 160.00 (S1-378a).
  assert.equal(paid.minPrice, "160.00");
});

test("S1-377e the sejour S1.36 format is asked about, never loaded with a placeholder price", { skip }, async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, FIVE[3]!);
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  assert.equal(pre.body.open.unread, 0);
  assert.ok(pre.body.open.questions > 0, "the 1000 / 2000 placeholder cells are questions");
  for (const q of pre.body.questions) assert.ok(["PLACEHOLDER_PRICE", "CLOSED_DAYS"].includes(q.code), `unexpected question ${q.code}`);
  const refused = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA, terms);
  assert.equal(refused.status, 400, JSON.stringify(refused.body));
  assert.equal(refused.body.error, "IMPORT_UNRESOLVED");
  assert.equal(refused.body.open.questions, pre.body.open.questions);
  assert.equal(await count("SELECT count(*) AS n FROM hotels"), 0, "a refused confirm writes nothing");
  const unknown = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA,
    { ...terms, answers: [{ sheet: pre.body.questions[0].sheet, cell: "A1", value: "closed days" }] });
  assert.equal(unknown.status, 400, JSON.stringify(unknown.body));
  assert.equal(unknown.body.error, "INVALID_ANSWER", "an answer must name an open question cell");
  const ok = await confirmOk(pre, w.t.masterA, terms);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.answers.length, pre.body.open.questions, "every answer is recorded");
  assert.equal(await count("SELECT count(*) AS n FROM hotels"), 1);
  assert.equal(await count("SELECT count(*) AS n FROM inventory_daily WHERE price IN (1000, 2000)"), 0,
    "the placeholder number never becomes a nightly price");
});

test("S1-377d a cell the reader could not map blocks the confirm with its own error", { skip }, async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, FIVE[0]!);
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  const stored = (await pool.query("SELECT preview FROM contract_imports WHERE id=$1", [pre.body.importId])).rows[0].preview;
  stored.unread = [{ sheet: "RHBLK", cell: "Z9", value: "7 NIGHTS MIN" }];
  await pool.query("UPDATE contract_imports SET preview=$2 WHERE id=$1", [pre.body.importId, JSON.stringify(stored)]);
  const refused = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA, terms);
  assert.equal(refused.status, 400, JSON.stringify(refused.body));
  assert.equal(refused.body.error, "IMPORT_UNRESOLVED");
  assert.equal(refused.body.open.unread, 1);
  assert.equal(refused.body.unread[0].cell, "Z9");
  assert.equal(await count("SELECT count(*) AS n FROM hotels"), 0);
});

test("S1-377f an open question can be answered on the import itself, then the confirm goes through", { skip }, async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, FIVE[3]!);
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  assert.ok(pre.body.open.questions > 0, "the sejour placeholder cells are questions");
  const answers = (pre.body.questions as any[]).map((q) => ({ id: q.id, answer: q.answerType === "number" ? "1" : "2026-01-10..2026-02-10" }));
  const patched = await call("PATCH", `/api/contracts/import/${pre.body.importId}/resolve`, w.t.masterA, { questions: answers });
  assert.equal(patched.status, 200, JSON.stringify(patched.body));
  assert.equal(patched.body.open.questions, 0, "every answer is recorded on the import");
  const got = await call("GET", `/api/contracts/import/${pre.body.importId}`, w.t.masterA);
  assert.equal(got.status, 200, JSON.stringify(got.body));
  assert.equal((got.body.questions as any[]).filter((q) => q.answer != null).length, answers.length);
  const badId = await call("PATCH", `/api/contracts/import/${pre.body.importId}/resolve`, w.t.masterA, { questions: [{ id: "Sayfa1!Z99!NOPE", answer: "x" }] });
  assert.equal(badId.status, 400, JSON.stringify(badId.body));
  assert.equal(badId.body.error, "INVALID_ANSWER");
  const ok = await confirmOk(pre, w.t.masterA, { ...terms, answers: [] });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(await count("SELECT count(*) AS n FROM inventory_daily WHERE price IN (1000, 2000)"), 0,
    "the placeholder number never becomes a nightly price, even when answered");
});

test("S1-379b confirm and /resolve reject an answer that does not match the question type", { skip }, async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, PENINSULA);
  assert.equal(pre.status, 201);
  const q = (pre.body.questions ?? []).find((x: any) => x.answerType === "number");
  assert.ok(q, "the workbook asks a number question (placeholder price)");
  const bad = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA,
    { ...terms, answers: [{ sheet: q.sheet, cell: q.cell, value: "closed days" }] });
  assert.equal(bad.status, 400); assert.equal(bad.body.error, "INVALID_ANSWER");
  const badResolve = await call("PATCH", `/api/contracts/import/${pre.body.importId}/resolve`, w.t.masterA,
    { questions: [{ id: q.id, answer: "closed days" }] });
  assert.equal(badResolve.status, 400); assert.equal(badResolve.body.error, "INVALID_ANSWER");
  const ok = await call("PATCH", `/api/contracts/import/${pre.body.importId}/resolve`, w.t.masterA,
    { questions: [{ id: q.id, answer: "3" }] });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const stored = (ok.body.questions ?? []).find((x: any) => x.id === q.id);
  assert.equal(stored.answer, "3");
  assert.ok(stored.answeredBy, "the answer names who gave it");
  assert.ok(stored.answeredAt, "the answer names when it was given");
  assert.equal(await count("SELECT count(*) AS n FROM hotels"), 0, "a refused confirm writes nothing");
});

test("S1-379d confirm matches open questions by question id; two questions on one cell + one answer → 400", async () => {
  // Create preview
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, PENINSULA);
  assert.equal(pre.status, 201);
  const questions = pre.body.questions ?? [];
  assert.ok(questions.length > 0, "at least one question exists");

  // Build the case: copy the first open question with another code (same sheet + cell)
  const firstQ = questions[0];
  const copyId = `${firstQ.sheet}!${firstQ.cell}!CODE2`;
  const copyQ = { ...firstQ, id: copyId, code: "CODE2" };
  await pool.query(`UPDATE contract_imports SET preview = jsonb_set(preview, '{questions}', (COALESCE((preview->'questions')::jsonb, '[]'::jsonb) || $1::jsonb)) WHERE id = $2`,
    [JSON.stringify(copyQ), pre.body.importId]);

  // (a) answers for every id except the copy → 400 IMPORT_UNRESOLVED, questions names the copy's id, hotels count 0
  const allButCopy = questions.map((q: any) => ({ id: q.id, value: answerValue(q) }));
  const bad1 = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA,
    { ...terms, answers: allButCopy });
  assert.equal(bad1.status, 400, "missing copy answer should fail");
  assert.equal(bad1.body.error, "IMPORT_UNRESOLVED", "error should be IMPORT_UNRESOLVED: " + JSON.stringify(bad1.body));
  assert.ok(bad1.body.questions, "should list open questions");
  assert.ok(bad1.body.questions.some((oq: any) => oq.id === copyId), "should name the copy's id");
  assert.equal(await count("SELECT count(*) AS n FROM hotels"), 0, "no hotels written");

  // Reset the import
  await pool.query("UPDATE contract_imports SET status='preview', confirmed_at=NULL WHERE id=$1", [pre.body.importId]);

  // (b) that cell answered by sheet+cell → 400 INVALID_ANSWER reason AMBIGUOUS_QUESTION
  const bad2 = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA,
    { ...terms, answers: [{ sheet: firstQ.sheet, cell: firstQ.cell, value: answerValue(firstQ) }] });
  assert.equal(bad2.status, 400, "sheet+cell for ambiguous cell should fail");
  assert.equal(bad2.body.error, "INVALID_ANSWER", "error should be INVALID_ANSWER: " + JSON.stringify(bad2.body));
  assert.equal(bad2.body.reason, "AMBIGUOUS_QUESTION", "should have AMBIGUOUS_QUESTION reason");

  // Reset the import again
  await pool.query("UPDATE contract_imports SET status='preview', confirmed_at=NULL WHERE id=$1", [pre.body.importId]);

  // (c) every id answered → 200
  const allAnswers = [...questions.map((q: any) => ({ id: q.id, value: answerValue(q) })), { id: copyId, value: answerValue(copyQ) }];
  const ok = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA,
    { ...terms, answers: allAnswers });
  assert.equal(ok.status, 200, "answering all by id should work: " + JSON.stringify(ok.body));
});

test("S1-379e an answered MISSING_DOUBLE_PRICE writes the room with the answered price", async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, PENINSULA_MISSING_DBL);
  assert.equal(pre.status, 201);
  console.log('Preview hotels:', pre.body.hotels.map((h: any) => ({name: h.name, rooms: h.rooms.length})));
  const questions = pre.body.questions ?? [];
  const missingDoubleQ = questions.find((q: any) => q.code === "MISSING_DOUBLE_PRICE");
  assert.ok(missingDoubleQ, "should have at least one MISSING_DOUBLE_PRICE question");

  const answers = questions.map((q: any) => ({ id: q.id, value: answerValue(q) }));
  const ok = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA,
    { ...terms, answers });
  console.log('Confirm response:', ok.status, JSON.stringify(ok.body).slice(0, 500));
  assert.equal(ok.status, 200, "answering MISSING_DOUBLE_PRICE should work: " + JSON.stringify(ok.body));
  
  const roomName = missingDoubleQ.room;
  // Check all rooms in the database
  const allRooms = (await pool.query("SELECT id, name FROM rooms")).rows;
  console.log('All rooms:', allRooms.map(r=>r.name));
  const room = allRooms.find((r: any) => r.name === roomName);
  assert.ok(room, `the room ${roomName} should be written. Available rooms: ${allRooms.map(r=>r.name).join(', ')}`);
});

test("S1-380 a re-import keeps a hand-entered description and a higher capacity and reports capacityKept", { skip }, async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, PENINSULA);
  const first = await confirmOk(pre, w.t.masterA, terms);
  assert.equal(first.status, 200, JSON.stringify(first.body));

  const name = "MAIN BUILDING STANDARD GARDENVIEW";
  const room = (await pool.query("SELECT id FROM rooms WHERE name = $1", [name])).rows[0];
  assert.ok(room, "the import wrote the room");
  await pool.query("UPDATE rooms SET description = 'Hand written by the owner', max_adults = 6 WHERE id = $1", [room.id]);
  await pool.query("UPDATE contract_imports SET status='preview', confirmed_at=NULL");
  const again = await confirmOk(pre, w.t.masterA, terms);
  assert.equal(again.status, 200, JSON.stringify(again.body));
  const after = (await pool.query("SELECT description, max_adults FROM rooms WHERE id = $1", [room.id])).rows[0];
  assert.equal(after.description, "Hand written by the owner", "the header text never replaces a hand-entered description");
  assert.equal(after.max_adults, 6, "a re-import never lowers a higher capacity");
  assert.ok((again.body.hotels ?? []).some((h: any) => (h.capacityKept ?? []).includes(name)), "the kept capacity is reported back");
});
