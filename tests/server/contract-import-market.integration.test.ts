import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { entries } from "../../server/contract-import/grid-reader";
import { readOffers } from "../../server/contract-import/offers";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

// P5-T5 / S1-021: the Excel import reads the MARKET cell and writes one nationality include rule.
// Q4 decisions: docs/analysis/P5_hotel_product.md Step 3 Q4 (Q4-T1..T7).
const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "contract-import-market-integration-secret-32";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;

function member(name: string, body: string): Buffer {
  const n = Buffer.from(name), b = Buffer.from(body), h = Buffer.alloc(30);
  h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(b.length, 18); h.writeUInt32LE(b.length, 22); h.writeUInt16LE(n.length, 26);
  return Buffer.concat([h, n, b]);
}
const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function hotelSheet(name: string, market: string, hotelName: string) {
  return [
    ["MARKET", market],
    ["HOTEL NAME", hotelName],
    ["REGION", "ANTALYA"],
    ["", "01/12/2026", "05/12/2026"],
    ["STANDARD ROOM", "", ""],
    ["ALLOTMENT", "4", "4"],
    ["DOUBLE", "100", "100"],
  ];
}
function workbook(sheets: { name: string; rows: string[][] }[]): Buffer {
  const wb = `<workbook><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`;
  const parts = [member("xl/workbook.xml", wb)];
  sheets.forEach((s, i) => {
    const xml = `<worksheet><sheetData>${s.rows.map((values, r) =>
      `<row r="${r + 1}">${values.map((v, c) => v
        ? `<c r="${String.fromCharCode(65 + c)}${r + 1}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`
        : "").join("")}</row>`).join("")}</sheetData></worksheet>`;
    parts.push(member(`xl/worksheets/sheet${i + 1}.xml`, xml));
  });
  return Buffer.concat(parts);
}
const marketFile = (market: string, hotelName = "HOTEL " + market) =>
  workbook([{ name: "S1", rows: hotelSheet("S1", market, hotelName) }]);

async function call(method: string, p: string, token: string, body?: Buffer | object) {
  const isFile = Buffer.isBuffer(body);
  const r = await fetch(base + p, {
    method,
    headers: { authorization: "Bearer " + token, "content-type": isFile ? "application/octet-stream" : "application/json", "x-file-name": "contract.xlsx" },
    body: body === undefined ? undefined : isFile ? body : JSON.stringify(body),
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

interface World { dmcA: string; dmcB: string; t: Record<"admin" | "masterA" | "masterB", string> }
let w: World;
beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE contract_imports, contract_nationality_rules, market_groups, inventory_daily, rate_plans,
                    rooms, hotels, agencies, users, audit_logs CASCADE`);
  const dmcA = randomUUID(), dmcB = randomUUID();
  for (const [id, name, type] of [[dmcA, "Alpha DMC", "master"], [dmcB, "Bravo DMC", "master"]])
    await pool.query("INSERT INTO agencies(id,name,type) VALUES ($1,$2,$3)", [id, name, type]);
  const t = {} as World["t"];
  for (const [key, role, agency] of [["admin", "system_admin", null], ["masterA", "master_agency", dmcA], ["masterB", "master_agency", dmcB]] as const) {
    const uid = randomUUID();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [uid, `mkt-${key}@test.local`, hashPassword("integration-password-1"), role, agency]);
    t[key] = issueSession({ sub: uid, role, agencyId: agency, ver: 0 }, process.env.SESSION_SECRET!);
  }
  w = { dmcA, dmcB, t };
});
const terms = { cancellationPolicy: VALID_TERMS.cancellationPolicy, paymentTerms: VALID_TERMS.paymentTerms };
const count = async (sql: string, params: unknown[] = []) => Number((await pool.query(sql, params)).rows[0].n);

async function group(code: string, name: string, members: string[]) {
  const id = randomUUID();
  await pool.query("INSERT INTO market_groups(id,code,name) VALUES ($1,$2,$3)", [id, code, name]);
  for (const c of members) await pool.query("INSERT INTO market_group_members(group_id,country_code) VALUES ($1,$2)", [id, c]);
  return id;
}
async function importWorkbook(token: string, file: Buffer) {
  const pre = await call("POST", "/api/contracts/import/preview", token, file);
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  const capacities = pre.body.hotels.flatMap((h: { name: string; capacityMissing: string[] }) =>
    h.capacityMissing.map(name => ({ hotel: h.name, name, adults: 2 })));
  const ok = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, token, { ...terms, capacities });
  return { pre, ok };
}
async function rulesWithContract() {
  return (await pool.query(
    `SELECT r.id, r.rule_type, r.country_code, r.market_group_id, c.id AS contract_id, h.owner_agency_id, h.name AS hotel_name
       FROM contract_nationality_rules r JOIN hotel_contracts c ON c.id = r.contract_id JOIN hotels h ON h.id = c.hotel_id
      ORDER BY h.name`)).rows;
}
const eligibility = (token: string, contractId: string, nationalities: string) =>
  call("GET", `/api/admin/contracts/${contractId}/eligibility?nationalities=${nationalities}`, token);

test("Q4-T1 MARKET 'DE' writes one include rule for country DE; DE is eligible, FR falls to NOT_INCLUDED", { skip }, async () => {
  const { ok } = await importWorkbook(w.t.masterA, marketFile("DE"));
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const rules = await rulesWithContract();
  assert.equal(rules.length, 1);
  assert.equal(rules[0].rule_type, "include");
  assert.equal(String(rules[0].country_code).trim(), "DE");
  assert.equal(rules[0].market_group_id, null);
  const de = await eligibility(w.t.masterA, rules[0].contract_id, "DE");
  assert.equal(de.status, 200);
  assert.equal(de.body.eligible, true);
  assert.equal(de.body.matches[0].reason, "EXACT");
  const fr = await eligibility(w.t.masterA, rules[0].contract_id, "FR");
  assert.equal(fr.body.eligible, false);
  assert.equal(fr.body.matches[0].reason, "NOT_INCLUDED");
});

test("Q4-T2 a market group name writes a group rule; members are eligible, outsiders are not", { skip }, async () => {
  const gid = await group("BALKAN", "BALKAN", ["DE", "FR", "TR"]);
  const { ok } = await importWorkbook(w.t.masterA, marketFile("BALKAN"));
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const rules = await rulesWithContract();
  assert.equal(rules.length, 1);
  assert.equal(rules[0].country_code, null);
  assert.equal(rules[0].market_group_id, gid);
  const member = await eligibility(w.t.masterA, rules[0].contract_id, "FR");
  assert.equal(member.body.eligible, true);
  assert.equal(member.body.matches[0].reason, "GROUP");
  const outsider = await eligibility(w.t.masterA, rules[0].contract_id, "ES");
  assert.equal(outsider.body.eligible, false);
  assert.equal(outsider.body.matches[0].reason, "NOT_INCLUDED");
});

test("Q4-T3 an empty MARKET cell writes no rule and the general market stays", { skip }, async () => {
  const { pre, ok } = await importWorkbook(w.t.masterA, marketFile(""));
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.deepEqual(pre.body.hotels[0].errors, []);
  assert.equal(await count("SELECT count(*) AS n FROM contract_nationality_rules"), 0);
  const [contract] = (await pool.query("SELECT id FROM hotel_contracts")).rows;
  const general = await eligibility(w.t.masterA, contract.id, "DE");
  assert.equal(general.body.eligible, true);
  assert.equal(general.body.matches[0].reason, "GENERAL");
});

test("Q4-T4 an unknown MARKET cell is a row error, is not published, and other hotels still load", { skip }, async () => {
  const file = workbook([
    { name: "BAD", rows: hotelSheet("BAD", "XX", "HOTEL UNKNOWN") },
    { name: "GOOD", rows: hotelSheet("GOOD", "DE", "HOTEL GOOD") },
  ]);
  const { pre, ok } = await importWorkbook(w.t.masterA, file);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(pre.body.hotels.length, 2);
  const bad = pre.body.hotels.find((h: any) => h.name === "HOTEL UNKNOWN");
  assert.ok(bad.errors.some((e: any) => e.code === "MARKET_UNKNOWN"), JSON.stringify(bad.errors));
  const skipped = ok.body.skipped.find((s: any) => s.name === "HOTEL UNKNOWN");
  assert.equal(skipped.reason, "INVALID_MARKET");
  const hotels = (await pool.query("SELECT name FROM hotels")).rows.map((r: any) => r.name);
  assert.deepEqual(hotels, ["HOTEL GOOD"], "the invalid row is not published");
  assert.equal(await count("SELECT count(*) AS n FROM contract_nationality_rules"), 1);
});

test("Q4-T5 two DMCs importing the same file keep their own rules; neither reads the other's contract", { skip }, async () => {
  const file = marketFile("DE", "SHARED HOTEL");
  assert.equal((await importWorkbook(w.t.masterA, file)).ok.status, 200);
  assert.equal((await importWorkbook(w.t.masterB, file)).ok.status, 200);
  const rules = await rulesWithContract();
  assert.equal(rules.length, 2);
  assert.deepEqual(rules.map((r: any) => r.owner_agency_id).sort(), [w.dmcA, w.dmcB].sort());
  assert.ok(rules.every((r: any) => String(r.country_code).trim() === "DE"));
  const contractA = rules.find((r: any) => r.owner_agency_id === w.dmcA).contract_id;
  assert.equal((await eligibility(w.t.masterB, contractA, "DE")).status, 404, "another DMC's contract is invisible");
  assert.equal((await eligibility(w.t.masterA, contractA, "DE")).status, 200);
});

test("Q4-T6 country wins over a market group with the same code", { skip }, async () => {
  await group("DE", "GERMANY GROUP", ["FR"]);
  const { ok } = await importWorkbook(w.t.masterA, marketFile("DE"));
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const rules = await rulesWithContract();
  assert.equal(rules.length, 1);
  assert.equal(String(rules[0].country_code).trim(), "DE");
  assert.equal(rules[0].market_group_id, null);
  const de = await eligibility(w.t.masterA, rules[0].contract_id, "DE");
  assert.equal(de.body.matches[0].reason, "EXACT");
  const fr = await eligibility(w.t.masterA, rules[0].contract_id, "FR");
  assert.equal(fr.body.eligible, false, "the group was not used");
});

test("Q4-T7 a multi-value MARKET cell is a row error that names the allowed format", { skip }, async () => {
  const file = workbook([
    { name: "MULTI", rows: hotelSheet("MULTI", "DE,FR", "HOTEL MULTI") },
    { name: "GOOD", rows: hotelSheet("GOOD", "FR", "HOTEL FR") },
  ]);
  const { pre, ok } = await importWorkbook(w.t.masterA, file);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const multi = pre.body.hotels.find((h: any) => h.name === "HOTEL MULTI");
  const error = multi.errors.find((e: any) => e.code === "MARKET_MULTI");
  assert.ok(error, JSON.stringify(multi.errors));
  assert.match(error.message, /ISO-2/);
  assert.match(error.message, /pazar grubu/);
  assert.equal(ok.body.skipped.find((s: any) => s.name === "HOTEL MULTI").reason, "INVALID_MARKET");
  assert.deepEqual((await pool.query("SELECT name FROM hotels")).rows.map((r: any) => r.name), ["HOTEL FR"]);
});

test("Q4-T1b a re-import with a new MARKET replaces the old include rule: one FR rule", { skip }, async () => {
  const { ok } = await importWorkbook(w.t.masterA, marketFile("DE"));
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const [first] = (await pool.query("SELECT * FROM contract_imports")).rows;
  const [contract] = (await pool.query("SELECT id FROM hotel_contracts")).rows;
  // The contract code is the upload hash, so this second upload re-imports the same contract with a new
  // market. The earlier upload record is dropped because one file hash may be confirmed only once.
  await pool.query("DELETE FROM contract_imports WHERE id = $1", [first.id]);
  const preview = { ...first.preview, plans: first.preview.plans.map((p: any) => ({ ...p, market: "FR" })) };
  const second = (await pool.query(
    "INSERT INTO contract_imports(owner_agency_id, uploaded_by, file_name, file_sha256, preview) VALUES ($1,$2,$3,$4,$5) RETURNING id",
    [first.owner_agency_id, first.uploaded_by, "contract-fr.xlsx", first.file_sha256, JSON.stringify(preview)])).rows[0].id;
  const again = await call("POST", `/api/contracts/import/${second}/confirm`, w.t.masterA,
    { ...terms, capacities: [{ hotel: "HOTEL DE", name: "STANDARD ROOM", adults: 2 }] });
  assert.equal(again.status, 200, JSON.stringify(again.body));
  const rules = await rulesWithContract();
  assert.equal(rules.length, 1, "the stale DE rule is gone");
  assert.equal(String(rules[0].country_code).trim(), "FR");
  assert.equal(rules[0].contract_id, contract.id, "the same contract was reused");
  assert.equal((await eligibility(w.t.masterA, rules[0].contract_id, "FR")).body.eligible, true);
  assert.equal((await eligibility(w.t.masterA, rules[0].contract_id, "DE")).body.eligible, false);
});

test("Q4-T8 a blank second MARKET row keeps the first value", { skip }, async () => {
  const rows = hotelSheet("S1", "DE", "HOTEL BLANK");
  rows.splice(1, 0, ["MARKET", ""]);
  const { pre, ok } = await importWorkbook(w.t.masterA, workbook([{ name: "S1", rows }]));
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(pre.body.hotels[0].market, "DE");
  const rules = await rulesWithContract();
  assert.equal(rules.length, 1);
  assert.equal(String(rules[0].country_code).trim(), "DE");
});

test("S1-376 the same layout with a different hotel name creates a separate contract", { skip }, async () => {
  const first = await importWorkbook(w.t.masterA, marketFile("DE", "HOTEL ALFA"));
  const secondFile = marketFile("DE", "HOTEL BRAVO");
  const second = await importWorkbook(w.t.masterA, secondFile);
  assert.equal(first.ok.status, 200, JSON.stringify(first.ok.body));
  assert.equal(second.ok.status, 200, JSON.stringify(second.ok.body));
  assert.notEqual(first.pre.body.sha256, second.pre.body.sha256);
  assert.notEqual(first.ok.body.hotels[0].hotelId, second.ok.body.hotels[0].hotelId);
  assert.notEqual(first.ok.body.hotels[0].contractId, second.ok.body.hotels[0].contractId);
  const saved = (await pool.query(`SELECT h.name, r.name AS room, i.price::text AS price FROM hotels h
    JOIN rooms r ON r.hotel_id=h.id JOIN rate_plans p ON p.room_id=r.id
    JOIN inventory_daily i ON i.rate_plan_id=p.id WHERE i.stay_date='2026-12-01' ORDER BY h.name`)).rows;
  assert.deepEqual(saved, [
    { name: "HOTEL ALFA", room: "STANDARD ROOM", price: "100.00" },
    { name: "HOTEL BRAVO", room: "STANDARD ROOM", price: "100.00" },
  ]);
  const duplicate = await call("POST", "/api/contracts/import/preview", w.t.masterA, secondFile);
  assert.deepEqual([duplicate.status, duplicate.body.error], [409, "DUPLICATE_IMPORT"]);
});

// S1-379 (#1581): the contract's excluded markets are enforced; other conditions stay notes.
const granada = () => readFileSync(join(__dirname, "..", "fixtures", "contract-formats", "granada-okurcalar-s26-middle-east.xlsx"));
/** The reference workbook with one text replaced, rebuilt as a stored zip. */
function rewritten(from: string, to: string): Buffer {
  let hits = 0;
  const parts = [...entries(granada())].map(([name, body]) => {
    const text = body.toString();
    if (name.endsWith(".xml") && text.includes(from)) { hits++; return member(name, text.split(from).join(to)); }
    return member(name, body.toString());
  });
  assert.ok(hits > 0, "the reference text is in the workbook");
  return Buffer.concat(parts);
}
type Q = { id: string; code: string; answerType: string; choices?: string[] };
const otherAnswers = (questions: Q[]) => questions.filter(q => q.code !== "EXCLUDED_MARKET_UNKNOWN")
  .map(q => ({ id: q.id, value: q.answerType === "date_range" ? "2027-01-01..2027-01-02" : q.answerType === "currency" ? "EUR" : q.answerType === "choice" ? q.choices![0]! : "1" }));
async function confirmContract(importId: string, pre: any, extra: { id: string; value: string }[] = []) {
  const capacities = pre.hotels.flatMap((h: { name: string; capacityMissing: string[] }) =>
    h.capacityMissing.map(name => ({ hotel: h.name, name, adults: 2 })));
  return call("POST", `/api/contracts/import/${importId}/confirm`, w.t.masterA, { ...terms, capacities, answers: [...otherAnswers(pre.questions), ...extra] });
}
const excludedCodes = async () => (await rulesWithContract()).filter(r => r.rule_type === "exclude").map(r => String(r.country_code).trim()).sort();

test("S1-379 Granada: Iran and Israel are excluded and not eligible, other nationalities are", { skip }, async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, granada());
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  assert.deepEqual(pre.body.marketExclusions[0].countries, ["IL", "IR"]);
  assert.ok(!pre.body.questions.some((q: Q) => q.code === "EXCLUDED_MARKET_UNKNOWN"));
  const ok = await confirmContract(pre.body.importId, pre.body);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.deepEqual(await excludedCodes(), ["IL", "IR"]);
  const contractId = (await rulesWithContract())[0].contract_id;
  for (const code of ["IR", "IL"]) {
    const e = await eligibility(w.t.masterA, contractId, code);
    assert.equal(e.body.eligible, false, code);
    assert.equal(e.body.matches[0].reason, "EXCLUDED", code);
  }
  assert.equal((await eligibility(w.t.masterA, contractId, "SA")).body.eligible, true);
  assert.equal((await eligibility(w.t.masterA, contractId, "SA,IR")).body.eligible, false, "one excluded guest blocks the party");
});

test("S1-379 an excluded market name that does not resolve is asked and builds no rule until answered", { skip }, async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, rewritten("İSRAİL", "ATLANTİS"));
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  const asked = pre.body.questions.filter((q: Q) => q.code === "EXCLUDED_MARKET_UNKNOWN");
  assert.equal(asked.length, 1);
  assert.match(asked[0].message, /ATLANTİS/);
  const refused = await confirmContract(pre.body.importId, pre.body);
  assert.equal(refused.status, 400, JSON.stringify(refused.body));
  assert.equal(refused.body.error, "CONTRACT_UNRESOLVED");
  assert.equal(await count("SELECT count(*) AS n FROM contract_nationality_rules"), 0);
  const ok = await confirmContract(pre.body.importId, pre.body, [{ id: asked[0].id, value: "NOTE" }]);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.deepEqual(await excludedCodes(), ["IR"]);
});

test("S1-379 answering the excluded-market question with a country writes that exclusion", { skip }, async () => {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, rewritten("İSRAİL", "ATLANTİS"));
  const asked = pre.body.questions.find((q: Q) => q.code === "EXCLUDED_MARKET_UNKNOWN");
  const ok = await confirmContract(pre.body.importId, pre.body, [{ id: asked.id, value: "CY" }]);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.deepEqual(await excludedCodes(), ["CY", "IR"]);
});

// S1-380 (#1581): the importer writes as rules only the conditions the pricing engine checks.
const reference = (file: string) => readFileSync(join(__dirname, "..", "fixtures", "contract-formats", `${file}.xlsx`));
const offersInDb = async () => (await pool.query(
  `SELECT s.id, s.type, s.pct::float8 AS pct, s.min_nights, s.stay_from::text, s.stay_to::text, s.sale_from::text, s.sale_to::text,
          s.combine_group, s.apply_order, s.cascades_on, s.hotel_id,
          (SELECT count(*)::int FROM special_offer_rooms r WHERE r.special_offer_id = s.id) AS rooms
     FROM special_offers s ORDER BY s.apply_order, s.pct`)).rows;
async function importReference(file: string) {
  const pre = await call("POST", "/api/contracts/import/preview", w.t.masterA, reference(file));
  assert.equal(pre.status, 201, JSON.stringify(pre.body));
  const ok = await confirmContract(pre.body.importId, pre.body);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  return { pre: pre.body, ok: ok.body };
}
const noted = (pre: any, pattern: RegExp) => pre.offerNotes.filter((n: any) => pattern.test(n.text));

test("S1-380 import Rixos: long stay 5 %/14n and 10 %/21n become rules, honeymoon stays a note", { skip }, async () => {
  const { pre, ok } = await importReference("rixos-premium-belek-s26");
  const rows = await offersInDb();
  assert.deepEqual(rows.map((r: any) => [r.type, r.pct, r.min_nights, r.combine_group, r.apply_order]),
    [["long_stay", 5, 14, "other", 2], ["long_stay", 10, 21, "other", 2]]);
  const contract = (await pool.query("SELECT valid_from::text, valid_to::text FROM hotel_contracts")).rows[0];
  for (const r of rows) {
    assert.deepEqual([r.stay_from, r.stay_to, r.sale_to], [contract.valid_from, contract.valid_to, contract.valid_to]);
    assert.equal(r.rooms, ok.hotels[0].rooms, "limited to the imported rooms");
  }
  assert.equal(noted(pre, /HONEYMOON DISCOUNT/)[0]?.reason, "NOT_CHECKED");
  assert.equal(noted(pre, /EXPEDIENT DISCOUNT/)[0]?.reason, "NOT_CHECKED");
});

test("S1-380 import Sejour: long stay 5 %/15n; EB with a 50 % prepayment stays a note; Turbo is missing", { skip }, async () => {
  const { pre, ok } = await importReference("sejour-xanadu-w2122-sample");
  const rows = await offersInDb();
  const bound = (await pool.query("SELECT DISTINCT contract_id FROM special_offers")).rows.map((r: any) => r.contract_id);
  assert.deepEqual(bound, [ok.hotels[0].contractId], "imported offers belong to the imported contract");
  assert.deepEqual(rows.map((r: any) => [r.type, r.pct, r.min_nights, r.combine_group, r.apply_order, r.stay_from, r.stay_to, r.sale_from, r.sale_to]), [
    // CHANGED on purpose (#1682 REJECTED item 1): no early_booking row, its prepayment condition is not checked.
    ["long_stay", 5, 15, "long_stay", 2, "2021-11-01", "2022-04-07", "2021-03-05", "2022-04-07"],
  ]);
  assert.equal(noted(pre, /TURBO BONUS/)[0]?.reason, "MISSING_DATES");
  assert.equal(noted(pre, /Honeymoon/)[0]?.reason, "NOT_CHECKED");
  assert.equal(noted(pre, /Age Promotion/)[0]?.reason, "NOT_CHECKED");
  assert.equal(noted(pre, /Group Promotion/)[0]?.reason, "NOT_CHECKED");
  assert.equal(noted(pre, /Early Booking/)[0]?.reason, "PAYMENT_CONDITION_NOT_CHECKED");
});

const SALE = ["44260", "44681"];
const table = (turbo: string[], eb = ["44260", "44658", "44501", "44658", "0.2"]) => new Map<number, Map<number, string>>(
  ([[1, ["Early Booking ;"]], [2, ["Booking/Sale period"]], [3, eb], [4, ["TURBO BONUS ;"]], [5, ["", "Booking/Sale period"]], [6, turbo]] as [number, string[]][])
    .map(([row, values]) => [row, new Map(values.map((v, i): [number, string] => [i + 1, v]).filter(([, v]) => v))]));

test("S1-380 Turbo is written on top of EB only when its check-in period covers the EB stay period", () => {
  const written = readOffers("S", table([...SALE, "44501", "44658", "0.04"]));
  assert.deepEqual(written.rules.map(r => [r.type, r.pct, r.applyOrder, r.onEarlyBooking, r.stayFrom, r.stayTo, r.saleTo]), [
    ["early_booking", 20, 1, false, "2021-11-01", "2022-04-07", "2022-04-07"],
    ["discount", 4, 2, true, "2021-11-01", "2022-04-07", "2022-04-30"],
  ]);
  const narrow = readOffers("S", table([...SALE, "44600", "44658", "0.04"]));
  assert.deepEqual(narrow.rules.map(r => r.type), ["early_booking"]);
  assert.equal(narrow.notes[0]?.reason, "CHECK_IN_PERIOD_NOT_CHECKED");
});

test("S1-380 an EB with a prepayment condition is only a note, and no Turbo cascades on it", () => {
  const read = readOffers("S", table([...SALE, "44501", "44658", "0.04"],
    ["44260", "44658", "44501", "44658", "0.2", "", "", "", "", "0.5"]));
  assert.deepEqual(read.rules, []);
  assert.deepEqual(read.notes.map(n => n.reason), ["PAYMENT_CONDITION_NOT_CHECKED", "NO_EARLY_BOOKING"]);
});

test("S1-380 an EB without parseable dates is missing, and Turbo is not given without it", () => {
  const read = readOffers("S", table([...SALE, "44501", "44658", "0.04"], ["44260", "", "44501", "44658", "0.2"]));
  assert.deepEqual(read.rules, []);
  assert.deepEqual(read.notes.map(n => n.reason), ["MISSING_DATES", "NO_EARLY_BOOKING"]);
});
