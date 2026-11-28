// TR2b (S1.23 / S1-200..S1-203): transfer contract form route and Excel import route.
// Purposes: prove that a bad form writes nothing, that a preview writes only the staged preview,
// that a confirm stores exactly the valid rows with the cancellation type the uploader chose, and
// that a DMC without Transfer scope or another DMC's contract is refused.
// The pure rules already live in tr2a-transfer-contracts.test.ts; this file is HTTP + database.
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "tr2b-transfer-route-secret-at-least-32";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;

async function call(method: string, p: string, token: string, body?: Buffer | object) {
  const isFile = Buffer.isBuffer(body);
  const r = await fetch(base + p, {
    method,
    headers: { authorization: "Bearer " + token, "content-type": isFile ? "application/octet-stream" : "application/json", "x-file-name": "transfers.xlsx" },
    body: body === undefined ? undefined : isFile ? body : JSON.stringify(body)
  });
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

const count = async (sql: string, params: unknown[] = []) => Number((await pool.query(sql, params)).rows[0].n);
const transfers = () => count("SELECT count(*) AS n FROM transfer_contracts");
const products = () => count("SELECT count(*) AS n FROM transfer_products");

async function seedAgency(id: string, name: string, type: string, parent: string | null, services: string[]) {
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id,contract_services) VALUES ($1,$2,$3,$4,$5)", [id, name, type, parent, services]);
}
async function seedDmcContract(agencyId: string, services: string[]) {
  await pool.query(
    `INSERT INTO dmc_contracts(id,agency_id,version,starts_on,ends_on,services,currencies)
     VALUES ($1,$2,1,'2026-01-01','2028-12-31',$3,ARRAY['EUR'])`, [randomUUID(), agencyId, services]);
}

beforeEach(async () => {
  if (skip) return;
  await pool.query("TRUNCATE transfer_products, transfer_contracts, contract_imports, dmc_contracts, agencies, users, audit_logs CASCADE");
  const dmcA = randomUUID(), dmcB = randomUUID(), subA = randomUUID(), platformOwner = randomUUID();
  await seedAgency(dmcA, "Alpha DMC", "master", null, ["hotel", "transfer"]);
  await seedDmcContract(dmcA, ["Hotel", "Transfer"]);
  await seedAgency(dmcB, "Bravo DMC", "master", null, ["hotel", "transfer"]);
  await seedDmcContract(dmcB, ["Hotel", "Transfer"]);
  await seedAgency(subA, "Alpha Sub", "sub", dmcA, []);
  // S1.26 / OWN-2: the operator uploads as the BED4BOOK owner record, seeded here as migration 153 does.
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id,is_platform_owner) VALUES ($1,'BED4BOOK','master',NULL,true)", [platformOwner]);
  const t = {} as World["t"];
  for (const [key, role, agency] of [["admin", "system_admin", null], ["masterA", "master_agency", dmcA], ["masterB", "master_agency", dmcB], ["subA", "sub_agency", subA]] as const) {
    const uid = randomUUID();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)",
      [uid, `tr2b-${key}@test.local`, hashPassword("integration-password-1"), role, agency]);
    t[key] = issueSession({ sub: uid, role, agencyId: agency, ver: 0 }, process.env.SESSION_SECRET!);
  }
  w = { dmcA, dmcB, platformOwner, t };
});

// ---------------------------------------------------------------------------------------------
// Minimal OOXML workbook: stored (uncompressed) zip members, inline strings.
// ---------------------------------------------------------------------------------------------
function member(name: string, body: string): Buffer {
  const n = Buffer.from(name), b = Buffer.from(body), h = Buffer.alloc(30);
  h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(b.length, 18); h.writeUInt32LE(b.length, 22); h.writeUInt16LE(n.length, 26);
  return Buffer.concat([h, n, b]);
}
const xmlRow = (n: number, values: string[]) => '<row r="' + n + '">' +
  values.map((v, i) => '<c r="' + String.fromCharCode(65 + i) + n + '" t="inlineStr"><is><t>' + v + '</t></is></c>').join("") + '</row>';
const HEADER = ["from", "to", "vehicle", "capacity", "price", "currency", "valid from", "valid to"];
function workbook(rows: string[][]): Buffer {
  const sheet = '<worksheet><sheetData>' + rows.map((values, i) => xmlRow(i + 1, values)).join("") + '</sheetData></worksheet>';
  const wb = '<workbook><sheets><sheet name="Transfers" sheetId="1" r:id="rId1"/></sheets></workbook>';
  return Buffer.concat([member("xl/workbook.xml", wb), member("xl/worksheets/sheet1.xml", sheet)]);
}
const VALID_ROWS = [
  ["AYT", "BELEK", "VIP Van", "6", "45.00", "EUR", "2027-01-01", "2027-12-31"],
  ["AYT", "KEMER", "Minibus", "14", "60.00", "EUR", "2027-01-01", "2027-12-31"],
  ["AYT", "SIDE", "Minibus", "14", "70.00", "EUR", "2027-06-01", "2027-08-31"]
];
const BAD_ROW = ["AYT", "", "Minibus", "14", "70.00", "EUR", "2027-06-01", "2027-08-31"];
const BOOK = () => workbook([HEADER, ...VALID_ROWS, BAD_ROW]);

const formBody = (over: Record<string, unknown> = {}) => ({
  code: "TR-AYT-1", name: "Antalya transfers 2027", currency: "EUR", cancellationType: "cancellable",
  cancellationPolicy: { freeUntilDays: 2 }, validFrom: "2027-01-01", validTo: "2027-12-31",
  products: [
    { from: "AYT", to: "BELEK", vehicleType: "VIP Van", capacity: 6, priceMinor: 4500, validFrom: "2027-01-01", validTo: "2027-12-31" },
    { from: "AYT", to: "KEMER", vehicleType: "Minibus", capacity: 14, priceMinor: 6000, validFrom: "2027-03-01", validTo: "2027-09-30" }
  ],
  ...over
});

// ---------------------------------------------------------------------------------------------
// S1-200: transfer contract form. A missing required field answers 400 and nothing is written.
// ---------------------------------------------------------------------------------------------
test("S1-200 a the form creates the contract and every product with its capacity, price and validity", { skip }, async () => {
  const r = await call("POST", "/api/admin/transfers/contracts", w.t.masterA, formBody());
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const c = (await pool.query("SELECT owner_agency_id, code, currency, cancellation_type, status, valid_from::text, valid_to::text FROM transfer_contracts")).rows;
  assert.equal(c.length, 1);
  assert.deepEqual(c[0], { owner_agency_id: w.dmcA, code: "TR-AYT-1", currency: "EUR", cancellation_type: "cancellable", status: "draft", valid_from: "2027-01-01", valid_to: "2027-12-31" });
  const p = (await pool.query("SELECT from_point, to_point, vehicle_type, capacity, price_minor::text, valid_from::text, valid_to::text FROM transfer_products ORDER BY to_point")).rows;
  assert.deepEqual(p, [
    { from_point: "AYT", to_point: "BELEK", vehicle_type: "VIP Van", capacity: 6, price_minor: "4500", valid_from: "2027-01-01", valid_to: "2027-12-31" },
    { from_point: "AYT", to_point: "KEMER", vehicle_type: "Minibus", capacity: 14, price_minor: "6000", valid_from: "2027-03-01", valid_to: "2027-09-30" }
  ]);
  assert.equal(await count("SELECT count(*) AS n FROM audit_logs WHERE action='transfer_contract.created'"), 1);
});

test("S1-200 b a missing required field answers 400 with the field named and writes nothing", { skip }, async () => {
  const cases: [string, Record<string, unknown>][] = [
    ["name", { name: "" }],
    ["currency", { currency: "" }],
    ["cancellationType", { cancellationType: "flexible" }],
    ["validFrom", { validFrom: "2027-02-30" }],
    ["products", { products: [] }],
    ["products[0].capacity", { products: [{ from: "AYT", to: "BELEK", vehicleType: "VIP Van", capacity: 0, priceMinor: 4500, validFrom: "2027-01-01", validTo: "2027-12-31" }] }],
    ["products[0].validTo", { products: [{ from: "AYT", to: "BELEK", vehicleType: "VIP Van", capacity: 6, priceMinor: 4500, validFrom: "2027-06-01", validTo: "2027-05-01" }] }]
  ];
  for (const [field, over] of cases) {
    const r = await call("POST", "/api/admin/transfers/contracts", w.t.masterA, formBody(over));
    assert.equal(r.status, 400, field + ": " + JSON.stringify(r.body));
    assert.equal(r.body.error, "INVALID_TRANSFER_CONTRACT", field);
    assert.ok(r.body.fields?.[field], field + " is named in fields");
  }
  assert.equal(await transfers(), 0, "a rejected form never writes a contract");
  assert.equal(await products(), 0, "a rejected form never writes a product");
});

test("S1-200 b a duplicate (owner, code) answers 409 and keeps the first contract", { skip }, async () => {
  assert.equal((await call("POST", "/api/admin/transfers/contracts", w.t.masterA, formBody())).status, 201);
  const again = await call("POST", "/api/admin/transfers/contracts", w.t.masterA, formBody({ name: "Second attempt" }));
  assert.deepEqual([again.status, again.body.error], [409, "TRANSFER_CONTRACT_DUPLICATE"]);
  assert.equal(await transfers(), 1);
  assert.equal((await pool.query("SELECT name FROM transfer_contracts")).rows[0].name, "Antalya transfers 2027");
});

// ---------------------------------------------------------------------------------------------
// S1-201: Excel upload. Preview stages rows and writes nothing else; confirm writes only valid rows.
// ---------------------------------------------------------------------------------------------
test("S1-201 a preview lists the valid rows and the skipped row, and writes no transfer contract", { skip }, async () => {
  const r = await call("POST", "/api/transfers/import/preview", w.t.masterA, BOOK());
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.contracts.length, 1, "one currency, one planned contract");
  assert.equal(r.body.contracts[0].currency, "EUR");
  assert.equal(r.body.contracts[0].products.length, 3, "three valid rows planned");
  assert.equal(r.body.skipped.length, 1, "the bad row is listed");
  assert.equal(r.body.skipped[0].row, 5);
  assert.equal(r.body.skipped[0].code, "TO_REQUIRED");
  assert.equal(await transfers(), 0, "preview writes no transfer contract");
  assert.equal(await products(), 0, "preview writes no product");
  const imp = (await pool.query("SELECT kind, status FROM contract_imports")).rows;
  assert.deepEqual(imp, [{ kind: "transfer", status: "preview" }]);
});

test("S1-201 b confirm writes exactly the three valid products, none for the bad row, and publishes nothing", { skip }, async () => {
  const pre = await call("POST", "/api/transfers/import/preview", w.t.masterA, BOOK());
  const ok = await call("POST", `/api/transfers/import/${pre.body.importId}/confirm`, w.t.masterA, { cancellationType: "cancellable" });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(await products(), 3, "three valid rows become products");
  assert.equal(await count("SELECT count(*) AS n FROM transfer_products WHERE to_point=''"), 0, "the bad row never becomes a product");
  const c = (await pool.query("SELECT status, currency, owner_agency_id FROM transfer_contracts")).rows;
  assert.deepEqual(c, [{ status: "draft", currency: "EUR", owner_agency_id: w.dmcA }]);
  assert.equal((await pool.query("SELECT status FROM contract_imports")).rows[0].status, "confirmed");
});

test("S1-201 c the same upload cannot be confirmed twice or imported twice by one DMC", { skip }, async () => {
  const pre = await call("POST", "/api/transfers/import/preview", w.t.masterA, BOOK());
  assert.equal((await call("POST", `/api/transfers/import/${pre.body.importId}/confirm`, w.t.masterA, { cancellationType: "no_show" })).status, 200);
  const twice = await call("POST", `/api/transfers/import/${pre.body.importId}/confirm`, w.t.masterA, { cancellationType: "no_show" });
  assert.deepEqual([twice.status, twice.body.error], [409, "ALREADY_CONFIRMED"]);
  const again = await call("POST", "/api/transfers/import/preview", w.t.masterA, BOOK());
  assert.deepEqual([again.status, again.body.error], [409, "DUPLICATE_IMPORT"]);
  assert.equal(await transfers(), 1, "no second contract from a repeated file");
});

test("S1-201 d upload errors: empty body 400, non-zip 422, a workbook with no transfer header 422", { skip }, async () => {
  assert.equal((await call("POST", "/api/transfers/import/preview", w.t.masterA)).status, 400);
  const broken = await call("POST", "/api/transfers/import/preview", w.t.masterA, Buffer.from("broken"));
  assert.deepEqual([broken.status, broken.body.error], [422, "INVALID_XLSX"]);
  const other = await call("POST", "/api/transfers/import/preview", w.t.masterA, workbook([["hotel", "room", "price"], ["H", "R", "10"]]));
  assert.deepEqual([other.status, other.body.error], [422, "NO_TRANSFERS_FOUND"]);
  assert.equal(await transfers(), 0);
  assert.equal(await count("SELECT count(*) AS n FROM contract_imports"), 0, "a rejected upload stages nothing");
});

test("S1-201 g a transfer import stays out of the hotel list and the hotel confirm cannot see it", { skip }, async () => {
  const pre = await call("POST", "/api/transfers/import/preview", w.t.masterA, BOOK());
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  const list = await call("GET", "/api/contracts/imports", w.t.masterA);
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.items, [], "a transfer import must not appear as a hotel import");
  const viaHotel = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, w.t.masterA, {});
  assert.equal(viaHotel.status, 404, "the hotel confirm path must not reach a transfer import");
  assert.equal(await count("SELECT count(*) AS n FROM contract_imports WHERE kind='transfer' AND status='confirmed'"), 0);
});


// ---------------------------------------------------------------------------------------------
// S1-202: the cancellation type and the validity of every product are exactly what the uploader set.
// ---------------------------------------------------------------------------------------------
test("S1-202 a the confirm stores the chosen cancellation type and the sheet's validity windows unchanged", { skip }, async () => {
  const pre = await call("POST", "/api/transfers/import/preview", w.t.masterA, BOOK());
  const policy = { freeUntilDays: 3, penaltyType: "percent", penaltyValue: 50 };
  const ok = await call("POST", `/api/transfers/import/${pre.body.importId}/confirm`, w.t.masterA, { cancellationType: "partially_cancellable", cancellationPolicy: policy });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const c = (await pool.query("SELECT cancellation_type, cancellation_policy FROM transfer_contracts")).rows[0];
  assert.equal(c.cancellation_type, "partially_cancellable");
  assert.deepEqual(c.cancellation_policy, policy);
  const windows = (await pool.query("SELECT to_point, valid_from::text, valid_to::text FROM transfer_products ORDER BY to_point")).rows;
  assert.deepEqual(windows, [
    { to_point: "BELEK", valid_from: "2027-01-01", valid_to: "2027-12-31" },
    { to_point: "KEMER", valid_from: "2027-01-01", valid_to: "2027-12-31" },
    { to_point: "SIDE", valid_from: "2027-06-01", valid_to: "2027-08-31" }
  ]);
});

test("S1-202 b a missing or unknown cancellation type at confirm answers 400 and writes no product", { skip }, async () => {
  const pre = await call("POST", "/api/transfers/import/preview", w.t.masterA, BOOK());
  for (const body of [{}, { cancellationType: "flexible" }]) {
    const r = await call("POST", `/api/transfers/import/${pre.body.importId}/confirm`, w.t.masterA, body);
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.equal(r.body.error, "INVALID_TRANSFER_CONTRACT");
    assert.ok(r.body.fields?.cancellationType);
  }
  assert.equal(await transfers(), 0);
  assert.equal(await products(), 0);
  assert.equal((await pool.query("SELECT status FROM contract_imports")).rows[0].status, "preview", "a rejected confirm leaves the preview open");
});

// ---------------------------------------------------------------------------------------------
// S1-203: Transfer scope gate and tenant isolation.
// ---------------------------------------------------------------------------------------------
test("S1-203 a a DMC whose scope has hotel but not transfer cannot create a contract or upload", { skip }, async () => {
  await pool.query("TRUNCATE dmc_contracts CASCADE");
  await seedDmcContract(w.dmcA, ["Hotel"]);
  await pool.query("UPDATE agencies SET contract_services = ARRAY['hotel'] WHERE id = $1", [w.dmcA]);
  const created = await call("POST", "/api/admin/transfers/contracts", w.t.masterA, formBody());
  assert.deepEqual([created.status, created.body.error], [403, "TRANSFER_SCOPE_MISSING"]);
  const preview = await call("POST", "/api/transfers/import/preview", w.t.masterA, BOOK());
  assert.deepEqual([preview.status, preview.body.error], [403, "TRANSFER_SCOPE_MISSING"]);
  assert.equal(await transfers(), 0);
  assert.equal(await count("SELECT count(*) AS n FROM contract_imports"), 0, "a scoped-out upload stages nothing");
});

test("S1-203 b a DMC with transfer in both scope sources may create a contract and upload", { skip }, async () => {
  assert.equal((await call("POST", "/api/admin/transfers/contracts", w.t.masterA, formBody())).status, 201);
  assert.equal((await call("POST", "/api/transfers/import/preview", w.t.masterA, BOOK())).status, 201);
});

test("S1-203 c roles: sub-agency 403, platform admin uploads as the BED4BOOK owner record (S1.26 / OWN-2)", { skip }, async () => {
  assert.equal((await call("POST", "/api/admin/transfers/contracts", w.t.subA, formBody())).status, 403);
  assert.equal((await call("POST", "/api/admin/transfers/contracts", w.t.admin, formBody())).status, 201);
  const byAdmin = await call("POST", `/api/admin/transfers/contracts?ownerAgencyId=${w.dmcB}`, w.t.admin, formBody({ code: "TR-OP-2", name: "Operator load" }));
  assert.equal(byAdmin.status, 201, JSON.stringify(byAdmin.body));
  const owners = (await pool.query("SELECT DISTINCT owner_agency_id FROM transfer_contracts")).rows.map(r => r.owner_agency_id);
  assert.deepEqual(owners, [w.platformOwner], "ownerAgencyId is ignored: the operator owns what it uploads, never another DMC's record");
});

test("S1-203 d another DMC's contract and import answer exactly like a missing one (404)", { skip }, async () => {
  const pre = await call("POST", "/api/transfers/import/preview", w.t.masterA, BOOK());
  const confirmed = await call("POST", `/api/transfers/import/${pre.body.importId}/confirm`, w.t.masterA, { cancellationType: "cancellable" });
  assert.equal(confirmed.status, 200);
  const contractId = confirmed.body.contracts[0].id;

  const mine = await call("GET", `/api/admin/transfers/contracts/${contractId}`, w.t.masterA);
  assert.equal(mine.status, 200, JSON.stringify(mine.body));
  const foreign = await call("GET", `/api/admin/transfers/contracts/${contractId}`, w.t.masterB);
  const missing = await call("GET", `/api/admin/transfers/contracts/${randomUUID()}`, w.t.masterB);
  assert.deepEqual([foreign.status, foreign.body.error], [missing.status, missing.body.error]);
  assert.deepEqual([foreign.status, foreign.body.error], [404, "TRANSFER_CONTRACT_NOT_FOUND"]);
  assert.equal((await call("GET", "/api/admin/transfers/contracts", w.t.masterB)).body.items.length, 0, "another DMC lists nothing");
  assert.equal((await call("GET", "/api/transfers/imports", w.t.masterB)).body.items.length, 0, "another DMC sees no import");

  const foreignConfirm = await call("POST", `/api/transfers/import/${pre.body.importId}/confirm`, w.t.masterB, { cancellationType: "cancellable" });
  const missingConfirm = await call("POST", `/api/transfers/import/${randomUUID()}/confirm`, w.t.masterB, { cancellationType: "cancellable" });
  assert.deepEqual([foreignConfirm.status, foreignConfirm.body.error], [missingConfirm.status, missingConfirm.body.error]);
  assert.equal(foreignConfirm.status, 404, "the foreign import is not readable, not just not confirmable");
  assert.equal(await transfers(), 1, "the foreign confirm wrote nothing");
});

// S1-045b: narrowing the scope after preview is effective at once, so the confirm must re-check it and
// write nothing. A staged preview that is not an object can never be planned, so it answers 409.
test("S1-203 e a scope dropped after preview refuses the confirm with 403 and writes no contract", { skip }, async () => {
  const pre = await call("POST", "/api/transfers/import/preview", w.t.masterA, BOOK());
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  await pool.query("UPDATE agencies SET contract_services = ARRAY['hotel'] WHERE id = $1", [w.dmcA]);
  const r = await call("POST", `/api/transfers/import/${pre.body.importId}/confirm`, w.t.masterA, { cancellationType: "cancellable" });
  assert.deepEqual([r.status, r.body.error], [403, "TRANSFER_SCOPE_MISSING"]);
  assert.equal(await transfers(), 0, "the refused confirm writes no contract");
  assert.equal(await products(), 0, "the refused confirm writes no product");
  assert.equal((await pool.query("SELECT status FROM contract_imports")).rows[0].status, "preview", "the preview stays open");
});

// S1-203 f / S1-045b: an operator may read every import, but the scope decision follows the OWNER record.
// A DMC-owned import whose DMC lost transfer scope must be refused even to the operator, otherwise the
// narrowed DMC still gets a contract through the operator's platform-wide read.
test("S1-203 f an operator confirming a DMC-owned import after the DMC lost transfer scope answers 403", { skip }, async () => {
  const pre = await call("POST", "/api/transfers/import/preview", w.t.masterA, BOOK());
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  await pool.query("UPDATE agencies SET contract_services = ARRAY['hotel'] WHERE id = $1", [w.dmcA]);
  await pool.query("UPDATE dmc_contracts SET services = ARRAY['Hotel'] WHERE agency_id = $1", [w.dmcA]);
  const r = await call("POST", `/api/transfers/import/${pre.body.importId}/confirm`, w.t.admin, { cancellationType: "cancellable" });
  assert.deepEqual([r.status, r.body.error], [403, "TRANSFER_SCOPE_MISSING"]);
  assert.equal(await transfers(), 0, "the operator's confirm writes no contract for a scoped-out DMC");
  assert.equal(await products(), 0, "the operator's confirm writes no product for a scoped-out DMC");
  assert.equal((await pool.query("SELECT status FROM contract_imports WHERE id = $1", [pre.body.importId])).rows[0].status, "preview", "the preview stays open");
});

// S1-203 g: the operator's own upload belongs to the BED4BOOK owner record, which has no DMC contract to
// gate on, so the owner-record exemption must keep that confirm working.
test("S1-203 g the operator's own BED4BOOK-owned upload still confirms", { skip }, async () => {
  const pre = await call("POST", "/api/transfers/import/preview", w.t.admin, BOOK());
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  const owner = (await pool.query("SELECT owner_agency_id FROM contract_imports WHERE id = $1", [pre.body.importId])).rows[0].owner_agency_id;
  assert.equal(owner, w.platformOwner);
  const r = await call("POST", `/api/transfers/import/${pre.body.importId}/confirm`, w.t.admin, { cancellationType: "cancellable" });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(await transfers(), 1);
  assert.equal((await pool.query("SELECT owner_agency_id FROM transfer_contracts")).rows[0].owner_agency_id, w.platformOwner);
});

test("S1-201 e a preview that is null or not an object answers 409 IMPORT_INVALID", { skip }, async () => {
  const uid = (await pool.query("SELECT id FROM users WHERE agency_id = $1 AND role = 'master_agency'", [w.dmcA])).rows[0].id;
  for (const [preview, sha] of [["null", "a"], ['"nope"', "b"], ["[]", "c"]] as const) {
    const id = randomUUID();
    await pool.query(
      "INSERT INTO contract_imports(id,owner_agency_id,uploaded_by,file_sha256,preview,kind) VALUES ($1,$2,$3,$4,$5::jsonb,'transfer')",
      [id, w.dmcA, uid, sha.repeat(64).slice(0, 64), preview]);
    const r = await call("POST", `/api/transfers/import/${id}/confirm`, w.t.masterA, { cancellationType: "cancellable" });
    assert.deepEqual([r.status, r.body.error], [409, "IMPORT_INVALID"], preview);
  }
  assert.equal(await transfers(), 0);
});

