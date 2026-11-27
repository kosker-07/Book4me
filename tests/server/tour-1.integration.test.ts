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

interface World { dmc: string; other: string; noTour: string; pkg: string; hotel: string; t: { dmc: string; other: string; noTour: string } }
async function seed(): Promise<World> {
  const id = () => randomUUID();
  const w: World = { dmc: id(), other: id(), noTour: id(), pkg: id(), hotel: id(), t: {} as World["t"] };
  await pool.query("INSERT INTO department_permissions(role,module) VALUES('master_agency','tour') ON CONFLICT DO NOTHING");
  await pool.query("INSERT INTO packages(id,name) VALUES($1,'Tour package')", [w.pkg]);
  await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'tour',true)", [w.pkg]);
  await pool.query(
    `INSERT INTO agencies(id,name,type,contract_services,package_id) VALUES
       ($1,'Tour DMC','master','{tour}',$4),($2,'Other DMC','master','{tour}',$4),($3,'No-Tour DMC','master','{hotel}',$4)`,
    [w.dmc, w.other, w.noTour, w.pkg]);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'Tour Pickup Hotel','Antalya','active')", [w.hotel, w.dmc]);
  for (const [key, agencyId] of [["dmc", w.dmc], ["other", w.other], ["noTour", w.noTour]] as const) {
    const userId = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'master_agency',$4)", [userId, `tour-${key}@test.local`, hashPassword(PW), agencyId]);
    w.t[key] = issueSession({ sub: userId, role: "master_agency", agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  }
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
