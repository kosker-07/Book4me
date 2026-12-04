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

// A deterministic worksheet with three periods on the same room: unanswered, priced, and closed.
function doublePriceWorkbook(firstDay = "2027-01-01", firstDouble = ""): Buffer {
  const date = (offset: number) => new Date(Date.parse(firstDay + "T00:00:00Z") + offset * 86_400_000).toISOString().slice(0, 10);
  const dot = (offset: number) => date(offset).split("-").reverse().join(".");
  const rows = [
    ["HOTEL NAME", "Exact Period Test Hotel"], ["CURRENCY", "EUR"], ["REGION", "ANTALYA"],
    ["", date(0), date(2), date(4)],
    ["", date(1), date(3), date(5)],
    ["STANDARD DOUBLE", "", "", "", "Maximum accommodation in room: 2 Adults + 1 CHD + 1 infant"],
    ["SINGLE", "75", "90", "1000"], ["DOUBLE", firstDouble, "1000", "2000"], ["ALLOTMENT", "3", "3", "3"],
    ["2 Adults + 1 Child (3-11) + 1 Infant (0-2)", "650", "1150", ""],
    ["FAMILY SUITE", "", "", "", "Maximum accommodation in room: 4 Adults + 2 CHD"],
    ["SINGLE", "170", "180", ""], ["DOUBLE", "850", "950", ""], ["ALLOTMENT", "2", "2", ""],
    ["GRAND SIX SUITE", "", "", "", "Maximum accommodation in room: 6 Adults"],
    ["4 PAX", "1220", "1250", ""], ["5 PAX", "1320", "1350", ""], ["6 PAX", "1420", "1450", ""], ["ALLOTMENT", "2", "2", ""],
    ["EB10"], [`HOTEL WILL BE CLOSED ${dot(4)} - ${dot(5)}`],
  ];
  return workbookFromRows(rows);
}

function workbookFromRows(rows: string[][], merges: string[] = []): Buffer {
  const member = (path: string, value: string) => {
    const name = Buffer.from(path), body = Buffer.from(value), header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0); header.writeUInt16LE(20, 4);
    header.writeUInt32LE(body.length, 18); header.writeUInt32LE(body.length, 22); header.writeUInt16LE(name.length, 26);
    return Buffer.concat([header, name, body]);
  };
  const sheet = `<worksheet><sheetData>${rows.map((row, r) => `<row r="${r + 1}">${row.map((value, c) => value
    ? `<c r="${String.fromCharCode(65 + c)}${r + 1}" t="inlineStr"><is><t>${value}</t></is></c>` : "").join("")}</row>`).join("")}</sheetData>${merges.length ? `<mergeCells>${merges.map(range=>`<mergeCell ref="${range}"/>`).join("")}</mergeCells>` : ""}</worksheet>`;
  return Buffer.concat([
    member("xl/workbook.xml", '<workbook><sheets><sheet name="Rates" r:id="rId1"/></sheets></workbook>'),
    member("xl/worksheets/sheet1.xml", sheet),
  ]);
}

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

interface World { dmcA: string; dmcB: string; subA: string; platformOwner: string; t: Record<"admin" | "masterA" | "masterB" | "subA", string> }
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
  w = { dmcA, dmcB, subA, platformOwner, t };
});
const terms = { cancellationPolicy: VALID_TERMS.cancellationPolicy, paymentTerms: VALID_TERMS.paymentTerms };
const count = async (sql: string, params: unknown[] = []) => Number((await pool.query(sql, params)).rows[0].n);

test("X4 preview writes nothing but the preview; confirm creates hotel, rooms, rate plans with terms, contract and nightly inventory", async () => {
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

const capacitiesFor = (pre: { body: any }, index: number, capacity = { adults: 2, children: 2, infants: 1 }) => {
  const hotel = pre.body.hotels[index];
  return hotel.capacityMissing.map((name: string) => ({ hotel: hotel.name, name, ...capacity }));
};
const confirmOk = (pre: { body: any }, token: string, body: object) =>
  call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, token, body);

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

  // The stored hint can be absent in a preview created before the capacity feature.
  const stored = (await pool.query("SELECT preview FROM contract_imports WHERE id=$1", [pre.body.importId])).rows[0].preview;
  delete stored.capacityMissing;
  await pool.query("UPDATE contract_imports SET preview=$2 WHERE id=$1", [pre.body.importId, JSON.stringify(stored)]);
  const stale = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA, { ...terms, hotels: [0] });
  assert.equal(stale.status, 400, JSON.stringify(stale.body));
  assert.equal(stale.body.error, "ROOM_CAPACITY_REQUIRED");
  assert.equal(await count("SELECT count(*) AS n FROM hotels"), 0, "stale preview cannot bypass capacity");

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
  assert.equal(refused.body.error, "CONTRACT_UNRESOLVED");
  assert.equal(refused.body.open.questions, pre.body.open.questions);
  assert.ok(refused.body.questions.some((q: { code: string }) => /KONTENJAN|ALLOTMENT/.test(q.code)));
  assert.equal(await count("SELECT count(*) AS n FROM hotels"), 0, "a refused confirm writes nothing");
});

test("S1-377d a cell the reader could not map blocks the confirm with its own error", { skip }, async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, FIVE[0]!);
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  const stored = (await pool.query("SELECT preview FROM contract_imports WHERE id=$1", [pre.body.importId])).rows[0].preview;
  stored.unread = [{ sheet: "RHBLK", cell: "Z9", value: "7 NIGHTS MIN" }];
  await pool.query("UPDATE contract_imports SET preview=$2 WHERE id=$1", [pre.body.importId, JSON.stringify(stored)]);
  const refused = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA, terms);
  assert.equal(refused.status, 400, JSON.stringify(refused.body));
  assert.equal(refused.body.error, "CONTRACT_UNRESOLVED");
  assert.equal(refused.body.open.unread, 1);
  assert.equal(refused.body.unread[0].cell, "Z9");
  assert.equal(await count("SELECT count(*) AS n FROM hotels"), 0);
});

test("S1-379e an answered MISSING_DOUBLE_PRICE writes the room with the answered price", { skip }, async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, doublePriceWorkbook());
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  const questions = pre.body.questions as { id: string; code: string; room: string; from?: string; to?: string }[];
  const missing = questions.filter(q => q.code === "MISSING_DOUBLE_PRICE");
  assert.deepEqual(missing.map(q => [q.room, q.from, q.to]), [["STANDARD DOUBLE", "2027-01-01", "2027-01-02"]]);
  assert.ok(!questions.some(q => q.code === "PLACEHOLDER_PRICE"), "an explicitly resolved closed range is not an open question");
  const expectedFamilyCell = { from: "2027-01-03", to: "2027-01-04", combination: { label: "2 Adults + 1 Child (3-11) + 1 Infant (0-2)" },
    amount: "1150.00", currency: "EUR", source: { sheet: "Rates", cell: "C10" } };
  const previewRoom = pre.body.hotels[0].rooms.find((r: { name: string }) => r.name === "STANDARD DOUBLE");
  assert.deepEqual(previewRoom.prices.find((p: { source: { cell: string } }) => p.source.cell === "C10"), expectedFamilyCell);
  assert.ok(pre.body.hotels[0].rooms.some((r: { name: string; prices: unknown[] }) => r.name === "FAMILY SUITE" && r.prices.length));
  const reread = await call("GET", `/api/contracts/import/${pre.body.importId}`, w.t.masterA);
  assert.equal(reread.status, 200);
  assert.deepEqual(reread.body.hotels[0].rooms.find((r: { name: string }) => r.name === "STANDARD DOUBLE").prices, previewRoom.prices);
  assert.equal(await count("SELECT count(*) AS n FROM rooms"), 0);
  const answers = questions.map(q => ({ id: q.id, value: q.code === "MISSING_DOUBLE_PRICE" ? "500,25" : "0" }));
  const ok = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA, { ...terms, answers });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const room = (await pool.query("SELECT id, name FROM rooms WHERE name = $1", [missing[0]!.room])).rows[0];
  assert.ok(room, "the answered room is written");
  const meta = (await pool.query("SELECT import_meta FROM rate_plans WHERE room_id = $1", [room.id])).rows[0].import_meta;
  assert.deepEqual(meta.priceCells.find((p: { source: { cell: string } }) => p.source.cell === "C10"), expectedFamilyCell);
  const nights = (await pool.query(`SELECT stay_date::text AS day, price::text AS price, allotment
    FROM inventory_daily JOIN rate_plans ON rate_plans.id=inventory_daily.rate_plan_id
    WHERE rate_plans.room_id=$1 ORDER BY stay_date`, [room.id])).rows;
  assert.deepEqual(nights, [
    { day: "2027-01-01", price: "500.25", allotment: 3 }, { day: "2027-01-02", price: "500.25", allotment: 3 },
    { day: "2027-01-03", price: "1000.00", allotment: 3 }, { day: "2027-01-04", price: "1000.00", allotment: 3 },
  ], "answer applies to its exact range; valid 1000 stays, explicitly closed range is not written");
});

test("S1-378 Excel child and infant age bands return the exact family price through search and booking", { skip }, async () => {
  const day = (offset: number) => new Date(Date.now() + (30 + offset) * 86_400_000).toISOString().slice(0, 10);
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, doublePriceWorkbook(day(0)));
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  const answers = (pre.body.questions as { id: string; code: string }[]).map(q => ({ id: q.id, value: q.code === "MISSING_DOUBLE_PRICE" ? "500.25" : "0" }));
  const confirmed = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA, { ...terms, answers });
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
  const hotelId = confirmed.body.hotels[0].hotelId;
  await pool.query("UPDATE hotels SET status='active' WHERE id=$1", [hotelId]);
  await pool.query("UPDATE agencies SET platform_fee_percent=0 WHERE id=$1", [w.dmcA]);
  const rates = (await pool.query(`SELECT p.id, r.name FROM rate_plans p JOIN rooms r ON r.id=p.room_id
    WHERE r.hotel_id=$1 ORDER BY r.name`, [hotelId])).rows;
  assert.deepEqual(rates.map((r: { name: string }) => r.name), ["FAMILY SUITE", "GRAND SIX SUITE", "STANDARD DOUBLE"]);
  for (const rate of rates) {
    const publication = await call("POST", "/api/admin/publications", w.t.admin,
      { ratePlanId: rate.id, agencyId: w.subA, markupType: "percent", markupValue: 1 });
    assert.equal(publication.status, 201, JSON.stringify(publication.body));
  }
  // Explicit fixture markup keeps the contract net and displayed sell price distinct.
  const search = async (ages: number[], offset = 2, flexDays?: number, adults = 2) => {
    const g = { adults, children: ages.length, childAges: ages };
    const r = await call("POST", "/api/agency/searches", w.t.subA, { ...g, rooms: 1, roomOccupancies: [g],
      checkIn: day(offset), checkOut: day(offset + 1), nationalities: ["TR"], ...(flexDays ? { flexDays } : {}) });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body;
  };
  const pick = (data: any) => data.results.find((r: any) => r.hotel.id === hotelId && r.room.name === "STANDARD DOUBLE");
  const doubles = await search([]);
  const roomPrices = (data: any) => Object.fromEntries(data.results
    .filter((r: any) => r.hotel.id === hotelId).map((r: any) => [r.room.name, [r.total, r.currency]]));
  assert.deepEqual(roomPrices(doubles), { "FAMILY SUITE": ["959.50", "EUR"], "STANDARD DOUBLE": ["1010.00", "EUR"] });
  for (const [adults, total] of [[4, "1262.50"], [5, "1363.50"], [6, "1464.50"]] as const)
    assert.deepEqual(roomPrices(await search([], 2, undefined, adults)), { "GRAND SIX SUITE": [total, "EUR"] });
  assert.deepEqual(roomPrices(await search([], 2, undefined, 3)), {}, "there is no invented triple or double for the six-person unit");
  const family = pick(await search([7, 1], 2, 1));
  assert.deepEqual([family.total, family.currency], ["1161.50", "EUR"]);
  assert.equal(pick(await search([1, 7])).total, family.total, "child ordering does not change the price");
  assert.equal(pick(await search([3, 2])).total, family.total, "both inclusive edges are accepted");
  assert.equal(pick(await search([7, 8])), undefined, "a second older child is not the listed infant");
  assert.equal(pick(await search([12, 1])), undefined, "a child outside the contract age band is not sold");
  assert.equal(pick(await search([7, 1], 4)), undefined, "the explicitly closed period is not sold");
  const booked = await fetch(base + "/api/agency/bookings", { method: "POST", headers: {
    authorization: "Bearer " + w.t.subA, "content-type": "application/json", "Idempotency-Key": randomUUID(),
  }, body: JSON.stringify({
    quoteId: family.quoteId,
    guest: { firstName: "Test", lastName: "Guest", adults: 2, children: 2, childAges: [7, 1],
      email: "guest@test.local", phone: "+905551112233", nationality: "TR" },
    otherGuests: [
      { firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" },
      { firstName: "Child", lastName: "Guest", type: "child", age: 7, nationality: "TR" },
      { firstName: "Infant", lastName: "Guest", type: "child", age: 1, nationality: "TR" },
    ],
    operationNote: "Test arrival",
  }) });
  const result = await booked.json() as any;
  assert.equal(booked.status, 201, JSON.stringify(result));
  assert.deepEqual([result.total, result.payment.currency], ["1161.50", "EUR"]);
  const night = (await pool.query("SELECT net_price::text, sell_price::text, currency FROM booking_nights WHERE booking_id=$1", [result.id])).rows[0];
  assert.deepEqual([night.net_price, night.sell_price, night.currency.trim()], ["1150.00", "1161.50", "EUR"]);
});

test("S1-375/377 Serenity-style stock answers bind the Excel number to the chosen room and period on repeat uploads", { skip }, async () => {
  const date = (offset: number) => new Date(Date.now() + (40 + offset) * 86_400_000).toISOString().slice(0, 10);
  const stockFile = (quantity: number) => workbookFromRows([
    ["HOTEL NAME", "Repeated Stock Example"], ["CURRENCY", "EUR"], ["REGION", "ANTALYA"],
    ["", date(0), date(2)], ["", date(1), date(3)],
    ["", "", "", "KONTENJAN", String(quantity)],
    ["STANDARD", "", "", "", "Maximum accommodation in room: 2 Adults"], ["DOUBLE", "100", "110"],
    ["", "", "", "KONTENJAN", String(quantity)],
    ["GARDEN", "", "", "", "Maximum accommodation in room: 2 Adults"], ["DOUBLE", "120", "130"],
    ["", "", "", "KONTENJAN", String(quantity)],
    ["SEA VIEW", "", "", "", "Maximum accommodation in room: 2 Adults"], ["DOUBLE", "140", "150"],
    ["EB10"],
  ]);
  for (const quantity of [5, 7]) {
    const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, stockFile(quantity));
    assert.equal(pre.status, 201, JSON.stringify(pre.body));
    const questions = pre.body.questions as { id: string; code: string; answerType: string; room: string; allotment: number }[];
    assert.deepEqual(questions.map(q => [q.code, q.answerType, q.room, q.allotment]),
      ["STANDARD", "GARDEN", "SEA VIEW"].map(room => ["ALLOTMENT_WITHOUT_PERIOD", "date_range", room, quantity]));
    const uri = `/api/contracts/import/${pre.body.importId}`;
    const blocked = await call("POST", uri + "/confirm", w.t.masterA, terms);
    assert.equal(blocked.status, 400, JSON.stringify(blocked.body));
    assert.equal(blocked.body.error, "CONTRACT_UNRESOLVED");
    const before = await count("SELECT count(*) AS n FROM inventory_daily");
    const wrong = await call("POST", uri + "/confirm", w.t.masterA, {
      ...terms, answers: questions.map(q => ({ id: q.id, value: date(4) + ".." + date(5) })),
    });
    assert.equal(wrong.status, 400, JSON.stringify(wrong.body));
    assert.equal(wrong.body.error, "INVALID_ALLOTMENT_RANGE");
    assert.equal(await count("SELECT count(*) AS n FROM inventory_daily"), before, "invalid date scope writes no inventory");
    const edited = await call("PATCH", uri + "/resolve", w.t.masterA, {
      questions: questions.map(q => ({ id: q.id, answer: { from: date(0), to: date(1) } })),
    });
    assert.equal(edited.status, 200, JSON.stringify(edited.body));
    const ok = await call("POST", uri + "/confirm", w.t.masterA, terms);
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    const rows = (await pool.query(`SELECT r.name, d.stay_date::text AS day, d.allotment
      FROM inventory_daily d JOIN rate_plans p ON p.id=d.rate_plan_id JOIN rooms r ON r.id=p.room_id
      JOIN contract_rate_plans cp ON cp.rate_plan_id=p.id WHERE cp.contract_id=$1 ORDER BY r.name, d.stay_date`,
      [ok.body.hotels[0].contractId])).rows;
    assert.deepEqual(rows, ["GARDEN", "SEA VIEW", "STANDARD"].flatMap(name =>
      [quantity, quantity, 0, 0].map((allotment, offset) => ({ name, day: date(offset), allotment }))));
  }
});

test("S1.36 Excel archive returns the original bytes from history before and after approval", { skip }, async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, PENINSULA);
  assert.equal(pre.status, 201);
  const id = pre.body.importId;
  const checkDownload = async () => {
    const history = await call("GET", "/api/contracts/imports", w.t.masterA);
    assert.equal(history.status, 200);
    const item = history.body.items.find((r: { id: string }) => r.id === id);
    assert.equal(item.has_original, true);
    assert.equal("workbook" in item, false);
    const download = await fetch(base + `/api/contracts/import/${id}/original`, {
      headers: { authorization: "Bearer " + w.t.masterA },
    });
    assert.equal(download.status, 200);
    assert.match(download.headers.get("content-disposition") ?? "", /^attachment;.*contract\.xlsx/i);
    assert.match(download.headers.get("cache-control") ?? "", /no-store/);
    assert.deepEqual(Buffer.from(await download.arrayBuffer()), PENINSULA);
  };
  await checkDownload();
  assert.equal(await count("SELECT count(*) AS n FROM hotels"), 0);
  assert.equal((await call("POST", `/api/contracts/import/${id}/confirm`, w.t.masterA, terms)).status, 200);
  await checkDownload();
});

test("S1.36 legacy import history does not advertise an original it never stored", { skip }, async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, PENINSULA);
  assert.equal(pre.status, 201);
  const id = pre.body.importId;
  await pool.query("DELETE FROM contract_import_originals WHERE import_id=$1", [id]);
  const history = await call("GET", "/api/contracts/imports", w.t.masterA);
  assert.equal(history.status, 200);
  assert.equal(history.body.items.find((r: { id: string }) => r.id === id)?.has_original, false);
  assert.equal((await call("GET", `/api/contracts/import/${id}/original`, w.t.masterA)).status, 404);
});

test("S1.41 an 80% below-peer Excel price requires a separate review before any sale data is written", { skip }, async () => {
  const rows = [
    ["HOTEL NAME", "Price Review Test Hotel"], ["CURRENCY", "EUR"], ["REGION", "ANTALYA"],
    ["", "2027-04-01", "2027-04-03"],
    ...[["STANDARD ROOM", "200"], ["STANDARD ROOM GARDEN VIEW", "990"], ["STANDARD ROOM POOL VIEW", "1000"], ["STANDARD ROOM SEA VIEW", "1010"]]
      .flatMap(([name, amount]) => [[name, "", "", "Max 2 Adults"], ["ALLOTMENT", "5"], ["DOUBLE", amount]]),
  ];
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, workbookFromRows(rows));
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  const id = pre.body.importId;
  const anomaly = pre.body.priceAnomalies.find((x: { room: string }) => x.room === "STANDARD ROOM");
  assert.equal(anomaly?.reference, 1000);
  assert.equal(anomaly?.deviationPercent, -80);
  assert.deepEqual(anomaly?.price.source, { sheet: "Rates", cell: "B7" });
  assert.equal((await call("POST", `/api/contracts/import/${id}/price-review`, w.t.masterA, { approve: true })).status, 409);
  const blocked = await call("POST", `/api/contracts/import/${id}/confirm`, w.t.masterA, terms);
  assert.equal(blocked.status, 409, JSON.stringify(blocked.body));
  assert.equal(blocked.body.error, "CONTRACT_PRICE_REVIEW_REQUIRED");
  assert.equal(await count("SELECT count(*) AS n FROM inventory_daily"), 0);
  assert.equal(await count("SELECT count(*) AS n FROM hotels"), 0);
  const reviewed = await call("POST", `/api/contracts/import/${id}/price-review`, w.t.masterA, { approve: true });
  assert.equal(reviewed.status, 200, JSON.stringify(reviewed.body));
  assert.equal(await count("SELECT count(*) AS n FROM inventory_daily"), 0);
  assert.equal((await call("POST", `/api/contracts/import/${id}/confirm`, w.t.masterA, terms)).status, 200);
  assert.equal(await count("SELECT count(*) AS n FROM audit_logs WHERE action='contract_import.price_review_approved'"), 1);
  const row = (await pool.query(`SELECT d.price::text FROM inventory_daily d JOIN rate_plans p ON p.id=d.rate_plan_id
    JOIN rooms r ON r.id=p.room_id WHERE r.name='STANDARD ROOM' AND d.stay_date='2027-04-01'`)).rows[0];
  assert.equal(row?.price, "200.00", "after two explicit decisions, retain the original amount rather than auto-correcting");
});

test("S1.41 Standard and Junior Suite do not block confirmation merely because their prices differ", { skip }, async () => {
  const rows = [
    ["HOTEL NAME", "Room Category Price Test"], ["CURRENCY", "EUR"], ["REGION", "ANTALYA"],
    ["", "2027-04-01", "2027-04-03"],
    ...[["STANDARD ROOM GARDEN VIEW", "990"], ["STANDARD ROOM POOL VIEW", "1000"], ["STANDARD ROOM SEA VIEW", "1010"],
      ["JUNIOR SUITE GARDEN VIEW", "1250"], ["JUNIOR SUITE SEA VIEW", "1280"]]
      .flatMap(([name, amount]) => [[name, "", "", "Max 2 Adults"], ["ALLOTMENT", "5"], ["DOUBLE", amount]]),
  ];
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, workbookFromRows(rows));
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  assert.equal(pre.body.hotels[0]?.rooms.length, 5);
  assert.deepEqual(pre.body.priceAnomalies, []);
  const confirmed = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA, terms);
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
  const { rows: prices } = await pool.query(`SELECT r.name, d.price::text AS price FROM inventory_daily d
    JOIN rate_plans p ON p.id=d.rate_plan_id JOIN rooms r ON r.id=p.room_id
    WHERE d.stay_date='2027-04-01' AND r.name IN ('STANDARD ROOM SEA VIEW', 'JUNIOR SUITE SEA VIEW') ORDER BY r.name`);
  assert.deepEqual(prices, [{ name: "JUNIOR SUITE SEA VIEW", price: "1280.00" }, { name: "STANDARD ROOM SEA VIEW", price: "1010.00" }]);
});

test("S1.41 a reviewed workbook answer needs its own price approval and edited answers invalidate it", { skip }, async () => {
  const preview = (amount = "") => call("POST", "/api/contracts/import/preview", w.t.masterA, doublePriceWorkbook("2027-01-01", amount));
  const answer = (value: string, questions: { id: string; code: string }[]) =>
    questions.map(q => ({ id: q.id, value: q.code === "MISSING_DOUBLE_PRICE" ? value : "0" }));
  const prior = await preview("1000");
  assert.equal(prior.status, 201, JSON.stringify(prior.body));
  assert.equal((await call("POST", `/api/contracts/import/${prior.body.importId}/confirm`, w.t.masterA, {
    ...terms, answers: answer("1000", prior.body.questions),
  })).status, 200);
  const pre = await preview();
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  assert.equal(pre.body.priceAnomalies.length, 0, "the workbook left the source amount blank");
  const oldCount = await count("SELECT count(*) AS n FROM inventory_daily");
  const path = `/api/contracts/import/${pre.body.importId}`;
  const confirm = (value: string) => call("POST", path + "/confirm", w.t.masterA, { ...terms, answers: answer(value, pre.body.questions) });
  const approve = () => call("POST", path + "/price-review", w.t.masterA, { approve: true });
  const first = await confirm("200");
  assert.equal(first.status, 409, JSON.stringify(first.body));
  assert.equal(first.body.error, "CONTRACT_PRICE_REVIEW_REQUIRED");
  assert.equal(await count("SELECT count(*) AS n FROM inventory_daily"), oldCount);
  const review = await call("GET", path, w.t.masterA);
  const matched = review.body.priceAnomalies.find((a: { price: { reviewAnswerId?: string } }) => a.price.reviewAnswerId);
  assert.equal(matched.reference, 1000);
  assert.equal(matched.price.amount, "200.00");
  assert.equal((await approve()).status, 200);
  assert.equal((await confirm("250")).status, 409, "the approval for 200 cannot be reused for 250");
  assert.equal(await count("SELECT count(*) AS n FROM inventory_daily"), oldCount);
  assert.equal((await approve()).status, 200);
  const saved = await confirm("250");
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.ok(await count("SELECT count(*) AS n FROM inventory_daily") > oldCount);
});

test("S1-432 authorized existing-contract Excel preview is exact, read-only, scoped, and refuses unverified live prices", { skip }, async () => {
  const data = (amount: string, hotel = "Revision Preview Hotel") => workbookFromRows([
    ["HOTEL NAME",hotel],["CURRENCY","EUR"],["REGION","ANTALYA"],["CONCEPT","All Inclusive"],
    ["","2027-04-01","2027-04-03"],["STANDARD ROOM","","","Max 2 Adults"],["ALLOTMENT","5"],["DOUBLE",amount],
  ]);
  const source = data("1000");
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, source);
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  const approved = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA, terms);
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  const id = approved.body.hotels[0].contractId;
  const path = `/api/admin/contracts/${id}/excel-revision-preview`;
  const old = await count("SELECT count(*) AS n FROM contract_imports");
  const auditBefore = await count("SELECT count(*) AS n FROM audit_logs");
  const same = await call("POST", path, w.t.masterA, source);
  assert.equal(same.status, 200, JSON.stringify(same.body));
  assert.equal(same.body.contractId, id);
  assert.equal(same.body.readOnly, true);
  assert.deepEqual(same.body.differences, []);
  const replacement = await call("POST", path, w.t.masterA, data("1200"));
  assert.equal(replacement.status, 200, JSON.stringify(replacement.body));
  assert.deepEqual(replacement.body.differences.map((d: any) =>
    [d.kind, d.system[0].amount, d.workbook[0].amount, d.system[0].source, d.workbook[0].source]),
    [["price","1000.00","1200.00",{sheet:"Rates",cell:"B8"},{sheet:"Rates",cell:"B8"}]]);
  const wrongHotel = await call("POST", path, w.t.masterA, data("1200", "Not the selected hotel"));
  assert.equal(wrongHotel.status, 400);
  assert.equal(wrongHotel.body.error, "REVISION_HOTEL_MISMATCH");
  const foreign = await call("POST", path, w.t.masterB, source);
  const absent = await call("POST", "/api/admin/contracts/4e5e9778-4699-41a3-a1da-8ac67f7c77dd/excel-revision-preview", w.t.masterB, source);
  assert.equal(foreign.status, 404);
  assert.equal(absent.status, 404);
  assert.deepEqual(foreign.body, absent.body);
  assert.equal(await count("SELECT count(*) AS n FROM contract_imports"), old);
  assert.equal(await count("SELECT count(*) AS n FROM audit_logs"), auditBefore);
  assert.deepEqual((await pool.query("SELECT DISTINCT price::text FROM inventory_daily")).rows, [{ price: "1000.00" }]);
  await pool.query("UPDATE inventory_daily SET price = 1050 WHERE stay_date = '2027-04-01'");
  const drift = await call("POST", path, w.t.masterA, source);
  assert.equal(drift.status, 409);
  assert.equal(drift.body.error, "REVISION_LIVE_PRICE_DRIFT");
  // PostgreSQL may store the restored amount with integer scale even though its money value is unchanged.
  await pool.query("UPDATE inventory_daily SET price=1000 WHERE stay_date='2027-04-01'");
  const sameRestoredPrice = await call("POST", path, w.t.masterA, data("1200"));
  assert.equal(sameRestoredPrice.status, 200, JSON.stringify(sameRestoredPrice.body));
  assert.equal(sameRestoredPrice.body.version, replacement.body.version, "equal amounts keep the earlier review version");
  const revision = data("1200");
  const revisionName = "Sezon revizyon 2027.xlsx";
  const prepared = await fetch(base+`/api/admin/contracts/${id}/excel-revision-prepare`,{
    method:"POST",headers:{authorization:"Bearer "+w.t.masterA,"content-type":"application/octet-stream",
      "x-revision-version":replacement.body.version,
      "x-file-name":encodeURIComponent(revisionName),
      "x-revision-selection":JSON.stringify(replacement.body.differences.map((d:{rowId:string})=>d.rowId))},
    body:new Uint8Array(revision),
  });
  const review = await prepared.json() as any;
  assert.equal(prepared.status,201,JSON.stringify(review));
  assert.equal(review.needsSecond,true);
  assert.equal(review.applied,false);
  const command={revisionId:review.revisionId,version:review.version,approve:true};
  const legacy=await call("POST",`/api/contracts/import/${review.revisionId}/confirm`,w.t.masterA,terms);
  assert.equal(legacy.status,409);
  assert.equal(legacy.body.error,"REVISION_USE_SEPARATE_APPROVAL");
  const preApprove=await call("POST",`/api/admin/contracts/${id}/excel-revision-apply`,w.t.masterA,command);
  assert.equal(preApprove.status,409);
  assert.equal(preApprove.body.error,"REVISION_PRICE_REVIEW_REQUIRED");
  const second=await call("POST",`/api/admin/contracts/${id}/excel-revision-price-review`,w.t.masterA,command);
  assert.equal(second.status,200,JSON.stringify(second.body));
  assert.equal(second.body.applied,false);
  // The restored fixture intentionally uses a different decimal scale for one night.
  // Verify all three stored amounts with exact PostgreSQL numeric equality, not text equality.
  const assertNightlyPrices = async (amount: string) => {
    const checked = (await pool.query(`SELECT count(*)::int AS nights, bool_and(d.price = $2::numeric) AS exact
      FROM inventory_daily d JOIN contract_rate_plans cp ON cp.rate_plan_id = d.rate_plan_id
      WHERE cp.contract_id = $1`, [id, amount])).rows[0];
    assert.deepEqual(checked, { nights: 3, exact: true }, "all three contract nights have the exact approved amount");
  };
  await assertNightlyPrices("1000.00");
  const savedTerms=(await pool.query(`SELECT p.cancellation_policy FROM rate_plans p JOIN contract_rate_plans cp ON cp.rate_plan_id=p.id
    WHERE cp.contract_id=$1`,[id])).rows[0].cancellation_policy;
  await pool.query(`UPDATE rate_plans SET cancellation_policy=jsonb_set(cancellation_policy,'{freeUntilDays}',to_jsonb(CASE WHEN (cancellation_policy->>'freeUntilDays')::int=14 THEN 15 ELSE 14 END))
    WHERE id IN (SELECT rate_plan_id FROM contract_rate_plans WHERE contract_id=$1)`,[id]);
  const termsChanged=await call("POST",`/api/admin/contracts/${id}/excel-revision-apply`,w.t.masterA,command);
  assert.equal(termsChanged.status,409);
  assert.equal(termsChanged.body.error,"REVISION_PREVIEW_STALE");
  await assertNightlyPrices("1000.00");
  await pool.query(`UPDATE rate_plans SET cancellation_policy=$2::jsonb WHERE id IN
    (SELECT rate_plan_id FROM contract_rate_plans WHERE contract_id=$1)`,[id,JSON.stringify(savedTerms)]);
  const done=await call("POST",`/api/admin/contracts/${id}/excel-revision-apply`,w.t.masterA,command);
  assert.equal(done.status,200,JSON.stringify(done.body));
  assert.equal(done.body.updatedNights,3);
  await assertNightlyPrices("1200.00");
  const repeated=await call("POST",path,w.t.masterA,revision);
  assert.equal(repeated.status,200,JSON.stringify(repeated.body));
  assert.deepEqual(repeated.body.differences,[]);
  const replay=await call("POST",`/api/admin/contracts/${id}/excel-revision-apply`,w.t.masterA,command);
  assert.equal(replay.status,200);
  assert.equal(replay.body.replayed,true);
  assert.equal(replay.body.versionId,done.body.versionId);
  assert.equal(replay.body.updatedNights,3);
  const originalStored=await pool.query("SELECT workbook FROM contract_import_originals WHERE import_id=$1",[review.revisionId]);
  assert.deepEqual(originalStored.rows[0].workbook,revision);
  const archive = await fetch(base+`/api/contracts/import/${review.revisionId}/original`,{
    headers:{authorization:"Bearer "+w.t.masterA},
  });
  assert.equal(archive.status,200);
  assert.ok((archive.headers.get("content-disposition") ?? "").includes(`filename="${revisionName}"`));
  assert.deepEqual(Buffer.from(await archive.arrayBuffer()),revision);
  const history = await call("GET","/api/contracts/imports",w.t.masterA);
  assert.equal(history.status,200);
  const archivedRevision = history.body.items.find((item:{id:string})=>item.id===review.revisionId);
  assert.equal(archivedRevision?.file_name,revisionName);
  assert.equal(archivedRevision?.has_original,true);
});

test("S1-448 approved price revision changes new searches while existing booking and a failed archive stay unchanged", { skip }, async () => {
  const { compareContractRevision } = await import("../../server/contract-import/revision-diff");
  const { identifyRevisionChange, revisionPreviewVersion, revisionSelectionVersion } = await import("../../server/contract-import/revision-approval");
  const { commitApprovedExcelPrices } = await import("../../server/contract-import/revision-transaction");
  const { withTransaction } = await import("../../server/db");
  const { audit } = await import("../../server/http");
  const day = (offset: number) => new Date(Date.now() + (30 + offset) * 86_400_000).toISOString().slice(0,10);
  const start=day(0), end=day(1), hotel="Revision Write Scope Test", room="STANDARD ROOM", board="All Inclusive";
  const bytes = workbookFromRows([["HOTEL NAME",hotel],["CURRENCY","EUR"],["REGION","ANTALYA"],["CONCEPT",board],
    ["",start,end],[room,"","","Max 2 Adults"],["ALLOTMENT","5"],["DOUBLE","1000"]]);
  const pre=await call("POST","/api/contracts/import/preview",w.t.masterA,bytes);
  assert.equal(pre.status,201,JSON.stringify(pre.body));
  const saved=await call("POST",`/api/contracts/import/${pre.body.importId}/confirm`,w.t.masterA,terms);
  assert.equal(saved.status,200,JSON.stringify(saved.body));
  const { hotelId, contractId } = saved.body.hotels[0];
  await pool.query("UPDATE hotels SET status='active' WHERE id=$1",[hotelId]);
  await pool.query("UPDATE agencies SET platform_fee_percent=0 WHERE id=$1",[w.dmcA]);
  const plan=(await pool.query("SELECT rate_plan_id AS id FROM contract_rate_plans WHERE contract_id=$1",[contractId])).rows[0];
  const publication=await call("POST","/api/admin/publications",w.t.admin,{ratePlanId:plan.id,agencyId:w.subA,markupType:"percent",markupValue:1});
  assert.equal(publication.status,201,JSON.stringify(publication.body));
  const guest = {adults:2,children:0,childAges:[]};
  const search=async()=>{
    const r=await call("POST","/api/agency/searches",w.t.subA,{...guest,rooms:1,roomOccupancies:[guest],
      checkIn:start,checkOut:end,nationalities:["TR"]});
    assert.equal(r.status,200,JSON.stringify(r.body));
    const offer=r.body.results.find((x:any)=>x.hotel.id===hotelId&&x.room.name===room);
    assert.ok(offer);
    return offer;
  };
  const original=await search();
  assert.equal(original.total,"1010.00");
  const booked=await fetch(base+"/api/agency/bookings",{method:"POST",headers:{authorization:"Bearer "+w.t.subA,
    "content-type":"application/json","Idempotency-Key":randomUUID()},body:JSON.stringify({
      quoteId:original.quoteId,guest:{firstName:"Test",lastName:"Guest",...guest,email:"guest@test.local",phone:"+905551112233",nationality:"TR"},
      otherGuests:[{firstName:"Second",lastName:"Guest",type:"adult",nationality:"TR"}],
      operationNote:"Excel revision regression fixture"
    })});
  const booking=await booked.json() as any;
  assert.equal(booked.status,201,JSON.stringify(booking));
  const readBooking=async()=>(await pool.query("SELECT to_jsonb(b) AS snapshot FROM booking_nights b WHERE booking_id=$1 ORDER BY stay_date",[booking.id])).rows;
  const frozen=await readBooking();
  assert.ok(frozen.length);
  const oldRate={room,board,from:start,to:end,combination:"DOUBLE",amount:"1000.00",currency:"EUR",source:{sheet:"Rates",cell:"B8"}};
  const newRate={...oldRate,amount:"1200.00",source:{sheet:"Revised",cell:"D8"}};
  const snapshot={contractId,workbookHash:"fixture-workbook",differences:compareContractRevision([oldRate],[newRate]),unresolvedCount:0};
  const ids=snapshot.differences.map(identifyRevisionChange);
  const approval={approve:true,contractId,previewVersion:revisionPreviewVersion(snapshot),selectedRowIds:ids};
  const actor=(await pool.query("SELECT id FROM users WHERE agency_id=$1 AND role='master_agency' LIMIT 1",[w.dmcA])).rows[0].id;
  const scope={contractId,ownerAgencyId:w.dmcA,actorId:actor};
  const deps=(archiveFails:boolean)=>({
    transaction: withTransaction,
    loadAuthorizedSnapshot:async(tx:import("pg").PoolClient)=>{
      const {rows:inventory}=await tx.query(`SELECT $1::text AS "contractId", d.rate_plan_id AS "ratePlanId",
        $2::text AS room, $3::text AS board, 'EUR' AS currency, d.stay_date::text AS date,
        d.price::text AS price, d.occupancy_prices AS occupancy FROM inventory_daily d WHERE rate_plan_id=$4`,
        [contractId,room,board,plan.id]);
      return {snapshot,inventory,effectiveFrom:start,separatelyApprovedVersion:revisionSelectionVersion(snapshot,ids)};
    },
    archiveAndAudit:async(tx:import("pg").PoolClient, data:{changes:readonly {before:unknown;after:unknown}[]})=>{
      if(archiveFails) throw Error("fixture archive failed");
      const versionId=randomUUID();
      await audit(tx,actor,w.dmcA,"contract.revision.test","hotel_contract",contractId,{ targetAgencyId:w.dmcA,
        after:{versionId,changes:data.changes} });
      return {versionId};
    },
  });
  await assert.rejects(commitApprovedExcelPrices(deps(true),scope,approval),/fixture archive failed/);
  assert.equal((await search()).total,"1010.00", "an archival error rolls back all nightly writes");
  assert.deepEqual(await readBooking(),frozen);
  assert.equal((await commitApprovedExcelPrices(deps(false),scope,approval)).updatedNights,2);
  assert.equal((await search()).total,"1212.00", "only new searches see the approved amount");
  assert.deepEqual(await readBooking(),frozen, "the existing booking retains its exact night and conditions snapshot");
});

test("S1-432 historical merged cache is revalidated from original Excel without silently changing inventory", { skip }, async () => {
  const bytes=workbookFromRows([["HOTEL NAME","Historical Merge Test"],["CURRENCY","EUR"],["REGION","ANTALYA"],["CONCEPT","All Inclusive"],
    ["","2027-04-01","2027-04-03"],["STANDARD ROOM","","","Max 2 Adults"],["ALLOTMENT","5"],["DOUBLE","1000","70"]],["B8:C8"]);
  const pre=await call("POST","/api/contracts/import/preview",w.t.masterA,bytes);
  assert.equal(pre.status,201,JSON.stringify(pre.body));
  const saved=await call("POST",`/api/contracts/import/${pre.body.importId}/confirm`,w.t.masterA,terms);
  assert.equal(saved.status,200,JSON.stringify(saved.body));
  const old=(await pool.query("SELECT preview FROM contract_imports WHERE id=$1",[pre.body.importId])).rows[0].preview;
  const prices=old.plans[0].rooms[0].priceCells;
  assert.equal(prices.length,1);
  // Fixture: legacy readers kept the shadow cached value in an already-approved preview.
  prices.push({...prices[0],amount:"70.00",source:{sheet:"Rates",cell:"C8"}});
  await pool.query("UPDATE contract_imports SET preview=$2::jsonb WHERE id=$1",[pre.body.importId,JSON.stringify(old)]);
  const path=`/api/admin/contracts/${saved.body.hotels[0].contractId}/excel-revision-preview`;
  const same=await call("POST",path,w.t.masterA,bytes);
  assert.equal(same.status,200,JSON.stringify(same.body));
  assert.deepEqual(same.body.differences,[]);
  assert.deepEqual((await pool.query("SELECT DISTINCT price::text FROM inventory_daily")).rows,[{price:"1000.00"}]);
  const archive=(await pool.query("SELECT workbook FROM contract_import_originals WHERE import_id=$1",[pre.body.importId])).rows[0].workbook;
  assert.deepEqual(archive,bytes,"revalidation does not change the archived workbook");
  await pool.query("UPDATE inventory_daily SET price=70, occupancy_prices=jsonb_set(occupancy_prices,'{dbl}','70') WHERE stay_date='2027-04-01'");
  const unsafe=await call("POST",path,w.t.masterA,bytes);
  assert.equal(unsafe.status,409);
  assert.equal(unsafe.body.error,"REVISION_LIVE_PRICE_DRIFT");
  const liveAmount = (await pool.query("SELECT price FROM inventory_daily WHERE stay_date='2027-04-01'")).rows[0].price;
  assert.equal(Number(liveAmount),70,"the blocked preview must not rewrite the real mismatched amount");
});
