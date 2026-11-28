// TOUR-1 (S1.29 §1, S1-300..302): tour product loading.
// Red spec for step 1: the routes do not exist yet, so every case answers 404/000 and fails.
// Rules under test:
//  - S1-300: a missing required field answers 400 with the field list and writes nothing; the owner
//            comes from the caller, never from the body (S1.26).
//  - S1-301: Excel preview reports bad rows and writes nothing; confirm publishes valid rows only.
//  - S1-302: a DMC without the Tour contract scope gets 403 on read and write; another DMC's tour is 404.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "tour-1-integration-secret-at-least-32";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;
const PW = "integration-password-1";
const H = (token: string, extra: Record<string, string> = {}) => ({ authorization: "Bearer " + token, "content-type": "application/json", ...extra });
async function request(method: string, path: string, token: string, body?: unknown) {
  const r = await fetch(base + path, { method, headers: H(token), body: body === undefined ? undefined : JSON.stringify(body) });
  const type = r.headers.get("content-type") ?? "";
  return { status: r.status, body: type.includes("json") ? await r.json() as any : null };
}
async function upload(path: string, token: string, file: Buffer) {
  const r = await fetch(base + path, { method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }, body: file });
  const type = r.headers.get("content-type") ?? "";
  return { status: r.status, body: type.includes("json") ? await r.json() as any : null };
}

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword, issueSession } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });
beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE tours, tour_periods, tour_pickups, tour_cancellation_terms, tour_imports,
    agencies, users, hotels, packages, package_modules, agency_module_toggles, audit_logs CASCADE`);
});

interface World { dmc: string; other: string; noTour: string; pkg: string; hotel: string; platform: string; t: { dmc: string; other: string; noTour: string; admin: string } }
async function seed(): Promise<World> {
  const id = () => randomUUID();
  const w: World = { dmc: id(), other: id(), noTour: id(), pkg: id(), hotel: id(), platform: id(), t: {} as World["t"] };
  await pool.query("INSERT INTO department_permissions(role,module) VALUES('master_agency','tour') ON CONFLICT DO NOTHING");
  await pool.query("INSERT INTO packages(id,name) VALUES($1,'Tour package')", [w.pkg]);
  await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'tour',true)", [w.pkg]);
  await pool.query(
    `INSERT INTO agencies(id,name,type,contract_services,package_id) VALUES
       ($1,'Tour DMC','master','{tour}',$4),($2,'Other DMC','master','{tour}',$4),($3,'No-Tour DMC','master','{hotel}',$4)`,
    [w.dmc, w.other, w.noTour, w.pkg]);
  await pool.query("INSERT INTO agencies(id,name,type,active,is_platform_owner) VALUES($1,'BED4BOOK','master',true,true)", [w.platform]);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'Tour Pickup Hotel','Antalya','active')", [w.hotel, w.dmc]);
  for (const [key, agencyId] of [["dmc", w.dmc], ["other", w.other], ["noTour", w.noTour]] as const) {
    const userId = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'master_agency',$4)", [userId, `tour-${key}@test.local`, hashPassword(PW), agencyId]);
    w.t[key] = issueSession({ sub: userId, role: "master_agency", agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  }
  const adminId = id();
  await pool.query("INSERT INTO users(id,email,password_hash,role) VALUES($1,$2,$3,'system_admin')", [adminId, "tour-admin@test.local", hashPassword(PW)]);
  w.t.admin = issueSession({ sub: adminId, role: "system_admin", agencyId: null, ver: 0 }, process.env.SESSION_SECRET!);
  return w;
}

const validTour = (extra: Record<string, unknown> = {}) => ({
  name: "Old Town Walk", region: "Antalya", kind: "half_day", durationMinutes: 180,
  languages: ["TR", "EN"], minPax: 2, maxPax: 20, privateTour: false,
  periods: [{ from: "2027-01-01", to: "2027-12-31", currency: "EUR", adult: 45, infant: 0, childBands: [{ minAge: 4, maxAge: 11, price: 22 }] }],
  pickups: [{ hotelId: null, region: "Antalya", time: "08:30" }],
  cancellation: [{ daysBefore: 2, feePercent: 50 }],
  ...extra
});

// A one-entry stored workbook, same encoding the contract importer test uses.
function member(name: string, body: string): Buffer {
  const n = Buffer.from(name), b = Buffer.from(body), h = Buffer.alloc(30);
  h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(b.length, 18); h.writeUInt32LE(b.length, 22); h.writeUInt16LE(n.length, 26);
  return Buffer.concat([h, n, b]);
}
const row = (n: number, values: string[]) => '<row r="' + n + '">' + values.map((v, i) => '<c r="' + String.fromCharCode(65 + i) + n + '" t="inlineStr"><is><t>' + v + '</t></is></c>').join("") + '</row>';
function workbook(rows: string[][]): Buffer {
  const xml = '<worksheet><sheetData>' + rows.map((v, i) => row(i + 1, v)).join("") + '</sheetData></worksheet>';
  return member("xl/worksheets/sheet1.xml", xml);
}
const TOUR_HEADERS = ["name", "region", "kind", "duration minutes", "languages", "min pax", "max pax", "from", "to", "currency", "adult", "infant"];
const inline = (col: string, n: number, v: string) => '<c r="' + col + n + '" t="inlineStr"><is><t>' + v + '</t></is></c>';
const numeric = (col: string, n: number, v: number) => '<c r="' + col + n + '"><v>' + v + '</v></c>';
const blankStyled = (col: string, n: number) => '<c r="' + col + n + '" s="1"/>';
const rawRow = (n: number, cells: string) => '<row r="' + n + '">' + cells + '</row>';
function workbookXml(rows: string): Buffer {
  return member("xl/worksheets/sheet1.xml", '<worksheet><sheetData>' + rows + '</sheetData></worksheet>');
}

test("S1-300a missing required field answers 400 and writes nothing", async () => {
  if (skip) return;
  const w = await seed();
  const body = validTour({ name: "" });
  const r = await request("POST", "/api/admin/tours", w.t.dmc, body);
  assert.equal(r.status, 400);
  assert.equal(r.body.error, "TOUR_INVALID");
  assert.ok(r.body.fields.name, "the failing field is named");
  const count = Number((await pool.query("SELECT count(*) FROM tours")).rows[0].count);
  assert.equal(count, 0, "no tour row was written");
});

test("S1-300b a valid tour is created and the owner comes from the caller", async () => {
  if (skip) return;
  const w = await seed();
  const r = await request("POST", "/api/admin/tours", w.t.dmc, validTour({ ownerAgencyId: w.other }));
  assert.equal(r.status, 201);
  const row = (await pool.query("SELECT owner_agency_id, name FROM tours WHERE id = $1", [r.body.tour.id])).rows[0];
  assert.equal(row.owner_agency_id, w.dmc, "the body cannot set the owner");
  assert.equal(row.name, "Old Town Walk");
  const periods = (await pool.query("SELECT count(*) FROM tour_periods WHERE tour_id = $1", [r.body.tour.id])).rows[0];
  assert.equal(Number(periods.count), 1);
});

test("S1-300c a zero duration is refused before any write", async () => {
  if (skip) return;
  const w = await seed();
  const r = await request("POST", "/api/admin/tours", w.t.dmc, validTour({ durationMinutes: 0 }));
  assert.equal(r.status, 400);
  assert.equal(Number((await pool.query("SELECT count(*) FROM tours")).rows[0].count), 0);
});

test("S1-301a Excel preview reports a bad row and writes nothing", async () => {
  if (skip) return;
  const w = await seed();
  const file = workbook([
    TOUR_HEADERS,
    ["Valid Tour", "Antalya", "half_day", "180", "TR|EN", "2", "20", "2027-01-01", "2027-12-31", "EUR", "45", "0"],
    ["", "Antalya", "full_day", "480", "EN", "1", "10", "2027-01-01", "2027-12-31", "EUR", "80", "0"]
  ]);
  const r = await upload("/api/admin/tours/import/preview", w.t.dmc, file);
  assert.equal(r.status, 201);
  assert.equal(r.body.tours.length, 2);
  assert.equal(r.body.tours[1].errors?.[0]?.field, "name");
  assert.equal(r.body.tours[0].errors.length, 0);
  assert.equal(Number((await pool.query("SELECT count(*) FROM tours")).rows[0].count), 0, "preview writes no tour");
  assert.equal(Number((await pool.query("SELECT count(*) FROM tour_imports")).rows[0].count), 1);
});

test("S1-301b confirm publishes the valid row only", async () => {
  if (skip) return;
  const w = await seed();
  const file = workbook([
    TOUR_HEADERS,
    ["Valid Tour", "Antalya", "half_day", "180", "TR|EN", "2", "20", "2027-01-01", "2027-12-31", "EUR", "45", "0"],
    ["", "Antalya", "full_day", "480", "EN", "1", "10", "2027-01-01", "2027-12-31", "EUR", "80", "0"]
  ]);
  const preview = await upload("/api/admin/tours/import/preview", w.t.dmc, file);
  const r = await request("POST", `/api/admin/tours/import/${preview.body.importId}/confirm`, w.t.dmc, {});
  assert.equal(r.status, 200);
  const names = (await pool.query("SELECT name FROM tours ORDER BY name")).rows.map((x: any) => x.name);
  assert.deepEqual(names, ["Valid Tour"], "the row without a name is not published");
});

test("S1-302a a DMC without the Tour contract scope is refused on write", async () => {
  if (skip) return;
  const w = await seed();
  const r = await request("POST", "/api/admin/tours", w.t.noTour, validTour());
  assert.equal(r.status, 403);
  assert.equal(r.body.error, "TOUR_NOT_ENABLED");
  assert.equal(Number((await pool.query("SELECT count(*) FROM tours")).rows[0].count), 0);
});

test("S1-302b another DMC's tour answers 404", async () => {
  if (skip) return;
  const w = await seed();
  const created = await request("POST", "/api/admin/tours", w.t.dmc, validTour());
  assert.equal(created.status, 201);
  const r = await request("GET", `/api/admin/tours/${created.body.tour.id}`, w.t.other);
  assert.equal(r.status, 404);
});

test("S1-300d more than 50 price periods answers 400 and writes nothing", async () => {
  if (skip) return;
  const w = await seed();
  const periods = Array.from({ length: 51 }, () => ({ from: "2027-01-01", to: "2027-01-31", currency: "EUR", adult: 45, infant: 0 }));
  const r = await request("POST", "/api/admin/tours", w.t.dmc, validTour({ periods }));
  assert.equal(r.status, 400);
  assert.equal(r.body.error, "TOUR_INVALID");
  assert.ok(r.body.fields.periods, "the period count is named");
  assert.equal(Number((await pool.query("SELECT count(*) FROM tours")).rows[0].count), 0);
});

test("S1-300e a date that does not exist is refused before any write", async () => {
  if (skip) return;
  const w = await seed();
  const r = await request("POST", "/api/admin/tours", w.t.dmc, validTour({
    periods: [{ from: "2026-02-30", to: "2026-03-31", currency: "EUR", adult: 45, infant: 0 }]
  }));
  assert.equal(r.status, 400);
  assert.equal(r.body.error, "TOUR_INVALID");
  assert.ok(r.body.fields["periods[0].from"], "30 February is not a date");
  assert.equal(Number((await pool.query("SELECT count(*) FROM tours")).rows[0].count), 0);
});

test("S1-300f update replaces the tour and its periods, and scans another owner out", async () => {
  if (skip) return;
  const w = await seed();
  const created = await request("POST", "/api/admin/tours", w.t.dmc, validTour());
  assert.equal(created.status, 201);
  const tourId = created.body.tour.id;
  const r = await request("PUT", `/api/admin/tours/${tourId}`, w.t.dmc, validTour({
    name: "Harbour Walk", periods: [{ from: "2027-02-01", to: "2027-02-28", currency: "EUR", adult: 50, infant: 0 }]
  }));
  assert.equal(r.status, 200);
  assert.equal(r.body.tour.name, "Harbour Walk");
  assert.equal((await pool.query("SELECT name FROM tours WHERE id=$1", [tourId])).rows[0].name, "Harbour Walk");
  const periods = (await pool.query("SELECT from_date::text AS from_date FROM tour_periods WHERE tour_id=$1", [tourId])).rows;
  assert.equal(periods.length, 1, "the previous period is replaced");
  assert.equal(periods[0].from_date, "2027-02-01");
  const actions = (await pool.query("SELECT action FROM audit_logs WHERE entity_id=$1", [tourId])).rows.map((x: any) => x.action);
  assert.ok(actions.includes("tour.updated"), "the change is audited");
  const denied = await request("PUT", `/api/admin/tours/${tourId}`, w.t.other, validTour({ name: "Stolen" }));
  assert.equal(denied.status, 404);
  assert.equal((await pool.query("SELECT name FROM tours WHERE id=$1", [tourId])).rows[0].name, "Harbour Walk");
});

test("S1-301c a blank styled middle cell does not shift the columns", async () => {
  if (skip) return;
  const w = await seed();
  const cells = [
    inline("A", 2, "Blank Cell Tour"), blankStyled("B", 2), inline("C", 2, "half_day"), inline("D", 2, "180"),
    inline("E", 2, "TR|EN"), inline("F", 2, "2"), inline("G", 2, "20"), inline("H", 2, "2027-01-01"),
    inline("I", 2, "2027-12-31"), inline("J", 2, "EUR"), inline("K", 2, "45"), inline("L", 2, "0")
  ].join("");
  const header = rawRow(1, TOUR_HEADERS.map((v, i) => inline(String.fromCharCode(65 + i), 1, v)).join(""));
  const file = workbookXml(header + rawRow(2, cells));
  const r = await upload("/api/admin/tours/import/preview", w.t.dmc, file);
  assert.equal(r.status, 201);
  assert.equal(r.body.tours.length, 1);
  assert.deepEqual(r.body.tours[0].errors.map((e: any) => e.field), ["region"], "only the blank region fails");
});

test("S1-301d a numeric Excel date serial becomes a calendar date on confirm", async () => {
  if (skip) return;
  const w = await seed();
  const cells = [
    inline("A", 2, "Serial Tour"), inline("B", 2, "Antalya"), inline("C", 2, "half_day"), inline("D", 2, "180"),
    inline("E", 2, "EN"), inline("F", 2, "1"), inline("G", 2, "10"), numeric("H", 2, 46388), numeric("I", 2, 46752),
    inline("J", 2, "EUR"), inline("K", 2, "45"), inline("L", 2, "0")
  ].join("");
  const header = rawRow(1, TOUR_HEADERS.map((v, i) => inline(String.fromCharCode(65 + i), 1, v)).join(""));
  const preview = await upload("/api/admin/tours/import/preview", w.t.dmc, workbookXml(header + rawRow(2, cells)));
  assert.equal(preview.status, 201);
  assert.equal(preview.body.tours[0].errors.length, 0, "the serial is a valid date");
  const r = await request("POST", `/api/admin/tours/import/${preview.body.importId}/confirm`, w.t.dmc, {});
  assert.equal(r.status, 200);
  const p = (await pool.query("SELECT from_date::text AS f, to_date::text AS t FROM tour_periods")).rows[0];
  assert.equal(p.f, "2027-01-01");
  assert.equal(p.t, "2027-12-31");
});

test("S1-301e confirm writes its audit row inside the publishing transaction", async () => {
  if (skip) return;
  const w = await seed();
  const file = workbook([
    TOUR_HEADERS,
    ["Audited Tour", "Antalya", "half_day", "180", "EN", "2", "20", "2027-01-01", "2027-12-31", "EUR", "45", "0"]
  ]);
  const preview = await upload("/api/admin/tours/import/preview", w.t.dmc, file);
  const r = await request("POST", `/api/admin/tours/import/${preview.body.importId}/confirm`, w.t.dmc, {});
  assert.equal(r.status, 200);
  const rows = (await pool.query(
    "SELECT entity_id::text AS id, after FROM audit_logs WHERE action = 'tour.import.confirmed'"
  )).rows;
  assert.equal(rows.length, 1, "exactly one audit row per confirmed import");
  assert.equal(rows[0].id, preview.body.importId);
  assert.equal(Number(rows[0].after.created), 1, "the audit row carries the same count as the response");
  const again = await request("POST", `/api/admin/tours/import/${preview.body.importId}/confirm`, w.t.dmc, {});
  assert.equal(again.status, 404, "a retry cannot publish twice");
  assert.equal(Number((await pool.query(
    "SELECT count(*) FROM audit_logs WHERE action = 'tour.import.confirmed'"
  )).rows[0].count), 1, "the refused retry writes no audit row");
});

test("S1-302c a platform-wide create cannot choose the owner: BED4BOOK holds the tour", async () => {
  if (skip) return;
  const w = await seed();
  const r = await request("POST", "/api/admin/tours", w.t.admin, validTour({ ownerAgencyId: w.dmc }));
  assert.equal(r.status, 201);
  const row = (await pool.query("SELECT owner_agency_id FROM tours WHERE id=$1", [r.body.tour.id])).rows[0];
  assert.equal(row.owner_agency_id, w.platform, "the operator loads into the platform owner row");
});

test("S1-302d a non-UUID owner filter answers 400, not a database error", async () => {
  if (skip) return;
  const w = await seed();
  const r = await request("GET", "/api/admin/tours?ownerAgencyId=not-a-uuid", w.t.admin);
  assert.equal(r.status, 400);
  assert.equal(r.body.error, "INVALID_OWNER_AGENCY");
});

// S1-307 uploader column (added by #1470 / migration 194) must load from the form and Excel too.
test("S1-300g a tour without a below-min fee stores 0", async () => {
  if (skip) return;
  const w = await seed();
  const r = await request("POST", "/api/admin/tours", w.t.dmc, validTour());
  assert.equal(r.status, 201);
  const row = (await pool.query("SELECT below_min_fee_percent FROM tours WHERE name = 'Old Town Walk'")).rows[0];
  assert.equal(Number(row.below_min_fee_percent), 0, "a missing fee defaults to 0");
});

test("S1-300h a form below-min fee above 100 answers 400 and writes nothing", async () => {
  if (skip) return;
  const w = await seed();
  const r = await request("POST", "/api/admin/tours", w.t.dmc, validTour({ belowMinFeePercent: 150 }));
  assert.equal(r.status, 400);
  assert.equal(r.body.fields?.belowMinFeePercent, "0..100");
  assert.equal(Number((await pool.query("SELECT count(*) FROM tours")).rows[0].count), 0);
});

const TOUR_HEADERS_FEE = [...TOUR_HEADERS, "below min fee %"];

test("S1-301f an out-of-range below-min fee refuses the row and confirm publishes the valid one", async () => {
  if (skip) return;
  const w = await seed();
  const file = workbook([
    TOUR_HEADERS_FEE,
    ["Fee Tour", "Antalya", "half_day", "180", "TR|EN", "2", "20", "2027-01-01", "2027-12-31", "EUR", "45", "0", "10"],
    ["Bad Fee Tour", "Antalya", "full_day", "480", "EN", "1", "10", "2027-01-01", "2027-12-31", "EUR", "80", "0", "150"]
  ]);
  const preview = await upload("/api/admin/tours/import/preview", w.t.dmc, file);
  assert.equal(preview.status, 201);
  assert.equal(preview.body.tours[0].errors.length, 0);
  assert.equal(preview.body.tours[1].errors?.[0]?.field, "belowMinFeePercent");
  const r = await request("POST", `/api/admin/tours/import/${preview.body.importId}/confirm`, w.t.dmc, {});
  assert.equal(r.status, 200);
  const rows = (await pool.query("SELECT name, below_min_fee_percent FROM tours ORDER BY name")).rows;
  assert.deepEqual(rows.map((x: any) => x.name), ["Fee Tour"], "the out-of-range row is never published");
  assert.equal(Number(rows[0].below_min_fee_percent), 10);
});

test("S1-301g a sheet without the fee column loads the tour with 0", async () => {
  if (skip) return;
  const w = await seed();
  const file = workbook([
    TOUR_HEADERS,
    ["No Fee Tour", "Antalya", "half_day", "180", "EN", "1", "10", "2027-01-01", "2027-12-31", "EUR", "45", "0"]
  ]);
  const preview = await upload("/api/admin/tours/import/preview", w.t.dmc, file);
  assert.equal(preview.status, 201);
  assert.equal(preview.body.tours[0].errors.length, 0);
  const r = await request("POST", `/api/admin/tours/import/${preview.body.importId}/confirm`, w.t.dmc, {});
  assert.equal(r.status, 200);
  const row = (await pool.query("SELECT below_min_fee_percent FROM tours WHERE name = 'No Fee Tour'")).rows[0];
  assert.equal(Number(row.below_min_fee_percent), 0);
});

// Excel stores a percent-formatted cell as a fraction (15 % -> 0.15) and marks the cell with a
// style whose numFmtId is 9/10 or a custom code containing "%".
const PERCENT_STYLES = '<styleSheet><numFmts count="1"><numFmt numFmtId="164" formatCode="0.0%"/></numFmts>' +
  '<cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="10" applyNumberFormat="1"/><xf numFmtId="164" applyNumberFormat="1"/></cellXfs></styleSheet>';
function workbookWithStyles(sheetRows: string, styles: string): Buffer {
  return Buffer.concat([
    member("xl/worksheets/sheet1.xml", '<worksheet><sheetData>' + sheetRows + '</sheetData></worksheet>'),
    member("xl/styles.xml", styles)
  ]);
}
const headerRow = (n: number, values: string[]) => rawRow(n, values.map((v, i) => inline(String.fromCharCode(65 + i), n, v)).join(""));

test("S1-301h a percent-formatted fee cell (15 %) loads as 15", async () => {
  if (skip) return;
  const w = await seed();
  const feeCells = ["Percent Fee Tour", "Antalya", "half_day", "180", "TR|EN", "2", "20", "2027-01-01", "2027-12-31", "EUR", "45", "0"]
    .map((v, i) => inline(String.fromCharCode(65 + i), 2, v)).join("") + '<c r="M2" s="1"><v>0.15</v></c>';
  const custom = ["Custom Fee Tour", "Antalya", "half_day", "180", "TR|EN", "2", "20", "2027-01-01", "2027-12-31", "EUR", "45", "0"]
    .map((v, i) => inline(String.fromCharCode(65 + i), 3, v)).join("") + '<c r="M3" s="2"><v>0.125</v></c>';
  const file = workbookWithStyles(headerRow(1, TOUR_HEADERS_FEE) + rawRow(2, feeCells) + rawRow(3, custom), PERCENT_STYLES);
  const preview = await upload("/api/admin/tours/import/preview", w.t.dmc, file);
  assert.equal(preview.status, 201);
  assert.equal(preview.body.tours.length, 2);
  assert.equal(preview.body.tours[0].errors.length, 0);
  assert.equal(preview.body.tours[1].errors.length, 0);
  const r = await request("POST", `/api/admin/tours/import/${preview.body.importId}/confirm`, w.t.dmc, {});
  assert.equal(r.status, 200);
  const rows = (await pool.query("SELECT name, below_min_fee_percent FROM tours ORDER BY name")).rows;
  assert.deepEqual(rows.map((x: any) => Number(x.below_min_fee_percent)), [12.5, 15]);
});
