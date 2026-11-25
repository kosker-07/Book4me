// FL1c — S1-151: Excel upload of a flight contract. Valid rows load, invalid rows are listed and never
// published ("geçerli satırlar yüklenir, hatalı satırlar listelenir ve yayına çıkmaz").
// Standard template = the F1 field list of § S1.17 (uçuş no, rota, tarih-saat, uçak tipi ve kapasite,
// bagaj kg, sınıf, net fiyat, para birimi, release, iptal koşulu). One header row, one flight per row.
// Routes: POST /api/flights/import/preview, GET /api/flights/imports, POST /api/flights/import/:id/confirm.
// RED SPEC: these routes do not exist at base or on PR #551; see docs/analysis/FL1_151_152_spec.md.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { issueSession } from "../../server/security";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "flight-import-secret-at-least-32-chars";

let db: Pool, server: any, base: string;
let agencyA: string, agencyB: string, dmcA: string, dmcB: string, packageId: string;

const req = async (path: string, token: string, method = "GET", body?: unknown) => {
  const isFile = Buffer.isBuffer(body);
  const r = await fetch(base + path, {
    method,
    headers: {
      authorization: "Bearer " + token,
      "content-type": isFile ? "application/octet-stream" : "application/json",
      "x-requested-with": "bed4book",
      "x-file-name": "flights.xlsx"
    },
    body: body === undefined ? undefined : isFile ? body : JSON.stringify(body)
  });
  const raw = await r.text();
  let parsed: any = null;
  try { parsed = raw ? JSON.parse(raw) : null; } catch { parsed = raw; }
  return { status: r.status, body: parsed };
};

// ---- minimal xlsx: one stored (uncompressed) entry per part, no central directory (grid-reader reads local headers)
const member = (name: string, body: string): Buffer => {
  const n = Buffer.from(name), b = Buffer.from(body), h = Buffer.alloc(30);
  h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(b.length, 18); h.writeUInt32LE(b.length, 22);
  h.writeUInt16LE(n.length, 26);
  return Buffer.concat([h, n, b]);
};
const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const col = (i: number) => String.fromCharCode(65 + i);
const xmlRow = (r: number, values: (string | number | null)[]) =>
  `<row r="${r}">` + values.map((v, i) => v === null || v === ""
    ? ""
    : `<c r="${col(i)}${r}" t="inlineStr"><is><t>${esc(String(v))}</t></is></c>`).join("") + `</row>`;

/** Standard flight template v1: header row 1, one flight per following row. */
const TEMPLATE = [
  "contract_code", "contract_name", "currency", "cancellation_type", "valid_from", "valid_to",
  "flight_no", "airline", "origin", "destination", "kind", "aircraft_type", "capacity",
  "allotment", "baggage_kg", "cabin_class", "net_fare", "release_days"
];
type Row = (string | number | null)[];
const flight = (over: Partial<Record<string, string | number | null>> = {}): Row => {
  const base: Record<string, string | number | null> = {
    contract_code: "FLX-1", contract_name: "Charter 2026", currency: "EUR", cancellation_type: "no_show",
    valid_from: "2026-01-01", valid_to: "2026-12-31", flight_no: "FL100", airline: "Test Air",
    origin: "IST", destination: "AYT", kind: "charter", aircraft_type: "A320", capacity: 180,
    allotment: 40, baggage_kg: 20, cabin_class: "Ekonomi", net_fare: "120.00", release_days: 30
  };
  const merged = { ...base, ...over };
  return TEMPLATE.map(k => (merged[k] ?? null) as string | number | null);
};
const workbook = (rows: Row[], headers: string[] = TEMPLATE): Buffer => {
  const sheetXml = `<worksheet><sheetData>${[headers as Row, ...rows].map((r, i) => xmlRow(i + 1, r)).join("")}</sheetData></worksheet>`;
  return Buffer.concat([
    member("xl/workbook.xml", `<workbook><sheets><sheet name="Flights" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    member("xl/_rels/workbook.xml.rels", `<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`),
    member("xl/worksheets/sheet1.xml", sheetXml)
  ]);
};

const openFlight = async (agencyId: string) => {
  await db.query("UPDATE agencies SET contract_services = $2 WHERE id = $1", [agencyId, ["flight"]]);
  await db.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'flight',true) ON CONFLICT (package_id,module) DO UPDATE SET enabled = true", [packageId]);
  await db.query("INSERT INTO agency_module_toggles(agency_id,module,enabled) VALUES($1,'flight',true) ON CONFLICT (agency_id,module) DO UPDATE SET enabled = true", [agencyId]);
};
const closeFlight = async (agencyId: string) => {
  await db.query("INSERT INTO agency_module_toggles(agency_id,module,enabled) VALUES($1,'flight',false) ON CONFLICT (agency_id,module) DO UPDATE SET enabled = false", [agencyId]);
};
const count = async (sql: string, params: unknown[] = []) => Number((await db.query(sql, params)).rows[0].n);
const imports = async () => count("SELECT count(*) AS n FROM contract_imports");

before(async () => {
  if (skip) return;
  db = new Pool({ connectionString: url });
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + server.address().port;
});
after(async () => { if (skip) return; await new Promise<void>(r => server.close(() => r())); await db.end(); });

beforeEach(async () => {
  if (skip) return;
  await db.query("TRUNCATE agencies, users, packages, contract_imports CASCADE");
  const secret = process.env.SESSION_SECRET!;
  packageId = randomUUID(); agencyA = randomUUID(); agencyB = randomUUID();
  const opId = randomUUID();
  await db.query("INSERT INTO packages(id,name) VALUES($1,'Flight Standard')", [packageId]);
  await db.query("INSERT INTO agencies(id,name,type,package_id) VALUES($1,'DMC A','master',$2)", [agencyA, packageId]);
  await db.query("INSERT INTO agencies(id,name,type,package_id) VALUES($1,'DMC B','master',$2)", [agencyB, packageId]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','system_admin',NULL)", [opId, opId + "@test.local"]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','master_agency',$3)", [agencyA, agencyA + "@test.local", agencyA]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','master_agency',$3)", [agencyB, agencyB + "@test.local", agencyB]);

  dmcA = issueSession({ sub: agencyA, role: "master_agency", agencyId: agencyA, ver: 0 }, secret);
  dmcB = issueSession({ sub: agencyB, role: "master_agency", agencyId: agencyB, ver: 0 }, secret);
  await openFlight(agencyA);
  await openFlight(agencyB);
});

// ---------------------------------------------------------------- S1-151a preview

test("S1-151a a valid sheet previews every flight row and publishes nothing", { skip }, async () => {
  const r = await req("/api/flights/import/preview", dmcA, "POST", workbook([
    flight(),
    flight({ flight_no: "FL200", kind: "scheduled", allotment: null, aircraft_type: "B737", capacity: 160, net_fare: "150.00", release_days: null })
  ]));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.ok(r.body.importId, "the preview answers with the import id");
  assert.deepEqual(r.body.errors, [], "no row errors");
  assert.equal(r.body.contracts.length, 1);
  assert.equal(r.body.contracts[0].fares.length, 2, "both flights sit under one contract");

  assert.equal(await count("SELECT count(*) AS n FROM flight_contracts"), 0, "preview publishes no contract");
  assert.equal(await count("SELECT count(*) AS n FROM flight_fares"), 0, "preview publishes no fare");
  const imp = (await db.query("SELECT kind, status, owner_agency_id FROM contract_imports WHERE id=$1", [r.body.importId])).rows[0];
  assert.equal(imp.kind, "flight");
  assert.equal(imp.status, "preview");
  assert.equal(imp.owner_agency_id, agencyA);
});

test("S1-151b a sheet with an unknown header set answers 400 UNSUPPORTED_FLIGHT_SHEET and writes nothing", { skip }, async () => {
  const r = await req("/api/flights/import/preview", dmcA, "POST", workbook(
    [["one", "two"]], ["hotel", "room"]
  ));
  assert.equal(r.status, 400, JSON.stringify(r.body));
  assert.equal(r.body.error, "UNSUPPORTED_FLIGHT_SHEET");
  assert.equal(await imports(), 0);
});

// ---------------------------------------------------------------- S1-151d..g row errors

const previewOne = async () => {
  const r = await req("/api/flights/import/preview", dmcA, "POST", workbook([
    flight(),
    flight({ flight_no: "FL200", kind: "scheduled", allotment: null, net_fare: "150.00" }),
    flight({ flight_no: "FL300", net_fare: null }),
    flight({ flight_no: "FL400", capacity: "many" }),
    flight({ flight_no: "FL500", cancellation_type: "refundable" }),
    flight({ flight_no: "FL600", kind: "scheduled", allotment: 10 })
  ]));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
};

test("S1-151d a row without net_fare is listed with its 1-based sheet row and other rows stay valid", { skip }, async () => {
  const body = await previewOne();
  const err = body.errors.find((e: any) => e.field === "net_fare");
  assert.ok(err, "the missing price is an error row");
  assert.equal(err.row, 4, "sheet row = header 1 + two valid rows + 1");
  assert.equal(body.contracts[0].fares.length, 2, "only the two valid flights are previewed");
});

test("S1-151e a non-numeric capacity is a row error and the rest still load", { skip }, async () => {
  const body = await previewOne();
  const err = body.errors.find((e: any) => e.field === "capacity");
  assert.ok(err, "capacity is validated as a number");
  assert.equal(err.row, 5);
});

test("S1-151f an unknown cancellation_type is a row error", { skip }, async () => {
  const body = await previewOne();
  const err = body.errors.find((e: any) => e.field === "cancellation_type");
  assert.ok(err, "only no_show / cancellable / partially_cancellable are accepted");
  assert.equal(err.row, 6);
});

test("S1-151g an allotment on a scheduled row is refused at load time (S1-152 rule)", { skip }, async () => {
  const body = await previewOne();
  const err = body.errors.find((e: any) => e.field === "allotment");
  assert.ok(err, "a scheduled flight carries no block");
  assert.equal(err.row, 7);
  assert.equal(body.errors.length, 4, "exactly the four bad rows are listed");
});

// ---------------------------------------------------------------- S1-151h/i confirm

test("S1-151h confirm writes the valid rows only and records loaded / rejected counts", { skip }, async () => {
  const pre = await previewOne();
  const r = await req(`/api/flights/import/${pre.importId}/confirm`, dmcA, "POST", {});
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(await count("SELECT count(*) AS n FROM flight_contracts"), 1);
  assert.equal(await count("SELECT count(*) AS n FROM flight_fares"), 2, "6 rows, 2 valid");
  const imp = (await db.query("SELECT status, result FROM contract_imports WHERE id=$1", [pre.importId])).rows[0];
  assert.equal(imp.status, "confirmed");
  assert.equal(Number(imp.result.loaded), 2);
  assert.equal(Number(imp.result.rejected), 4);
});

test("S1-151i a bad row never becomes a fare row", { skip }, async () => {
  const pre = await previewOne();
  await req(`/api/flights/import/${pre.importId}/confirm`, dmcA, "POST", {});
  const numbers = (await db.query("SELECT flight_no FROM flight_fares ORDER BY flight_no")).rows.map(r => r.flight_no);
  assert.deepEqual(numbers, ["FL100", "FL200"]);
  for (const bad of ["FL300", "FL400", "FL500", "FL600"]) {
    assert.equal(await count("SELECT count(*) AS n FROM flight_fares WHERE flight_no=$1", [bad]), 0, bad + " stays offline");
  }
});

// ---------------------------------------------------------------- S1-151j scope

test("S1-151j imports are scoped to the owner DMC and another DMC's import answers 404", { skip }, async () => {
  const pre = await req("/api/flights/import/preview", dmcA, "POST", workbook([flight()]));
  assert.equal(pre.status, 201, JSON.stringify(pre.body));

  const listB = await req("/api/flights/imports", dmcB);
  assert.equal(listB.status, 200);
  assert.deepEqual(listB.body.items, [], "DMC B sees no import of DMC A");

  const foreign = await req(`/api/flights/import/${pre.body.importId}/confirm`, dmcB, "POST", {});
  assert.equal(foreign.status, 404, "as if the import did not exist");
  assert.equal(await count("SELECT count(*) AS n FROM flight_fares"), 0);
});

// ---------------------------------------------------------------- S1-151k gate

test("S1-151k a DMC without the effective Flight permission gets 403 on preview, list and confirm", { skip }, async () => {
  const pre = await req("/api/flights/import/preview", dmcA, "POST", workbook([flight()]));
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  await closeFlight(agencyA);

  const preview = await req("/api/flights/import/preview", dmcA, "POST", workbook([flight()]));
  assert.equal(preview.status, 403);
  assert.equal(preview.body.error, "FLIGHT_SCOPE_MISSING");
  const list = await req("/api/flights/imports", dmcA);
  assert.equal(list.status, 403);
  const confirm = await req(`/api/flights/import/${pre.body.importId}/confirm`, dmcA, "POST", {});
  assert.equal(confirm.status, 403);
  assert.equal(await count("SELECT count(*) AS n FROM flight_contracts"), 0, "nothing is written for a closed DMC");
});
