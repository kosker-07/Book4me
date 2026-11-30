// REP-EXPORT-1 (#888) — S1-115 / S1-116 / S1-117.
// One export layer: every report and list answers `?format=csv|xlsx|pdf` from the same query and scope as the
// screen, never from a second query. CSV stays machine-clean (data only) and carries its provenance in the
// `X-Export-Name`, `X-Export-Filters`, `X-Export-User` and `X-Export-Created-At` response headers; XLSX and PDF
// carry a visible header block. Every export writes one audit row `export.downloaded`.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import { zipMember } from "../../server/contract-import/excel-reader";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "export-integration-secret-at-least-32-chars";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;

async function request(method: string, path: string, token: string, body?: unknown) {
  const r = await fetch(base + path, {
    method,
    headers: { authorization: "Bearer " + token, "content-type": "application/json", "Idempotency-Key": randomUUID() },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const type = r.headers.get("content-type") ?? "";
  const buf = Buffer.from(await r.arrayBuffer());
  return { status: r.status, type, headers: r.headers, buf, json: type.includes("json") ? JSON.parse(buf.toString("utf8")) : null };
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
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings, booking_status_history,
    booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups, fx_rate_history, proforma_counters, query_log CASCADE`);
});

const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const checkIn = day(40), mid = day(41), checkOut = day(42);
const COLS = ["booking_no", "status", "check_in", "check_out", "room_count", "created_at", "total", "currency", "hotel_name", "buyer", "seller", "total_eur"];
const AGENCY_BOOKINGS_EXPORT_COLUMNS = ["id", "booking_no", "status", "check_in", "check_out", "room_count", "total", "currency", "created_at", "hotel_name"];

/** DMC Alpha owns the hotel; Alpha Sub books it directly, Bravo Sub (DMC Bravo) books it through the marketplace. */
async function world() {
  const id = () => randomUUID();
  const a = id(), b = id(), subA = id(), subB = id(), h = id(), r = id(), p = id();
  for (const [agencyId, name, type, parent] of [[a, "Alpha DMC", "master", null], [b, "Bravo DMC", "master", null], [subA, "Alpha Sub", "sub", a], [subB, "Bravo Sub", "sub", b]] as const)
    await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,$2,$3,$4)", [agencyId, name, type, parent]);
  await pool.query("UPDATE agencies SET credit_limit_eur = 5000 WHERE id = $1", [subA]);
  const t: Record<string, string> = {};
  for (const [key, role, agencyId] of [["admin", "system_admin", null], ["office", "back_office", null], ["masterA", "master_agency", a], ["masterB", "master_agency", b], ["subA", "sub_agency", subA], ["subB", "sub_agency", subB]] as const) {
    const uid = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [uid, `exp-${key}@test.local`, hashPassword("integration-password-1"), role, agencyId]);
    t[key] = issueSession({ sub: uid, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  }
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Report Hotel','Antalya','active')", [h, a]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Double')", [r, h]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
    [p, r, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,9),($1,$3,100,9)", [p, checkIn, mid]);
  assert.equal((await request("POST", "/api/admin/publications", t.admin!, { ratePlanId: p, agencyId: subA, markupType: "percent", markupValue: 10 })).status, 201);
  assert.equal((await request("POST", "/api/admin/distribution-rules", t.admin!, { sellerAgencyId: a, buyerAgencyId: b, effect: "allow", platformMarginPercent: 0 })).status, 201);
  for (const token of [t.subA!, t.subB!]) {
    const s = await request("POST", "/api/agency/searches", token, {
      checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
      roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"]
    });
    const bk = await request("POST", "/api/agency/bookings", token, {
      quoteId: s.json.results[0].quoteId,
      guest: { firstName: "Test", lastName: "Guest", adults: 2, children: 0, childAges: [], email: "g@test.local", phone: "+905551112233", nationality: "TR" },
      otherGuests: [{ firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" }], operationNote: "Late arrival"
    });
    assert.equal(bk.status, 201, JSON.stringify(bk.json));
  }
  return { a, b, t };
}

/** Split a CSV body into rows, honouring double quotes. */
function csvRows(body: string): string[][] {
  const out: string[][] = [];
  for (const line of body.replace(/^\uFEFF/, "").split("\r\n")) {
    if (!line.trim()) continue;
    const cells: string[] = [];
    let cell = "", quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quoted) {
        if (ch === '"' && line[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') quoted = false;
        else cell += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ",") { cells.push(cell); cell = ""; }
      else cell += ch;
    }
    cells.push(cell);
    out.push(cells);
  }
  return out;
}

/** Start of the workbook as text: enough to prove the header block and the data cells are present. */
function xlsxText(buf: Buffer): string {
  const sheet = zipMember(buf, "xl/worksheets/sheet1.xml");
  assert.ok(sheet, "workbook has no xl/worksheets/sheet1.xml");
  return sheet.toString("utf8");
}

const exportsOf = async () => (await pool.query("SELECT action, entity_type, entity_id, after FROM audit_logs WHERE action = 'export.downloaded' ORDER BY created_at")).rows;

// ---------------------------------------------------------------- S1-115: same rows as the screen
test("S1-115a sales report: ?format=csv returns the filtered rows of the JSON list", { skip }, async () => {
  const w = await world();
  const json = await request("GET", "/api/reports/sales", w.t.masterA!);
  const csv = await request("GET", "/api/reports/sales?format=csv", w.t.masterA!);
  assert.equal(csv.status, 200, JSON.stringify(csv.json));
  assert.match(csv.type, /text\/csv/);
  const rows = csvRows(csv.buf.toString("utf8"));
  assert.deepEqual([...rows[0]!].sort(), [...COLS].sort());
  assert.deepEqual(rows.slice(1).map(r => r[rows[0]!.indexOf("booking_no")]).sort(), json.json.items.map((x: any) => x.booking_no).sort());
  assert.equal(csv.headers.get("x-export-name"), "sales");
  assert.equal(csv.headers.get("x-export-user"), "exp-masterA@test.local");
  assert.ok(csv.headers.get("x-export-created-at"));
});

test("S1-115b sales report: ?format=xlsx is a workbook with the same rows", { skip }, async () => {
  const w = await world();
  const json = await request("GET", "/api/reports/sales", w.t.masterA!);
  const xlsx = await request("GET", "/api/reports/sales?format=xlsx", w.t.masterA!);
  assert.equal(xlsx.status, 200, JSON.stringify(xlsx.json));
  assert.match(xlsx.type, /spreadsheetml/);
  assert.equal(xlsx.buf.subarray(0, 2).toString("latin1"), "PK");
  const text = xlsxText(xlsx.buf);
  for (const col of COLS) assert.ok(text.includes(col), `xlsx header misses ${col}`);
  for (const item of json.json.items) assert.ok(text.includes(String(item.booking_no)), `xlsx misses ${item.booking_no}`);
});

test("S1-115c sales report: ?format=pdf renders a PDF table", { skip }, async () => {
  const w = await world();
  const pdf = await request("GET", "/api/reports/sales?format=pdf", w.t.masterA!);
  assert.equal(pdf.status, 200, JSON.stringify(pdf.json));
  assert.match(pdf.type, /application\/pdf/);
  assert.equal(pdf.buf.subarray(0, 4).toString("latin1"), "%PDF");
});

test("S1-115d booking list: csv and xlsx follow the same status filter as the JSON list", { skip }, async () => {
  const w = await world();
  const all = await request("GET", "/api/backoffice/bookings", w.t.masterA!);
  assert.equal(all.json.items.length, 2);
  const no = all.json.items[0].booking_no;
  await pool.query("UPDATE bookings SET status = 'approved' WHERE booking_no = $1", [no]);

  const json = await request("GET", "/api/backoffice/bookings?status=approved", w.t.masterA!);
  const csv = await request("GET", "/api/backoffice/bookings?status=approved&format=csv", w.t.masterA!);
  assert.equal(csv.status, 200, JSON.stringify(csv.json));
  const rows = csvRows(csv.buf.toString("utf8"));
  assert.deepEqual(rows.slice(1).map(r => r[rows[0]!.indexOf("booking_no")]).sort(), json.json.items.map((x: any) => x.booking_no).sort());

  const xlsx = await request("GET", "/api/backoffice/bookings?status=approved&format=xlsx", w.t.masterA!);
  assert.equal(xlsx.buf.subarray(0, 2).toString("latin1"), "PK");
  assert.ok(xlsxText(xlsx.buf).includes(no));
});

test("S1-115e audit list: csv and xlsx carry the scoped rows of the JSON list", { skip }, async () => {
  const w = await world();
  const json = await request("GET", "/api/admin/audit", w.t.admin!);
  assert.ok(json.json.items.length > 0, "fixture writes audit rows");
  const csv = await request("GET", "/api/admin/audit?format=csv", w.t.admin!);
  assert.equal(csv.status, 200, JSON.stringify(csv.json));
  const rows = csvRows(csv.buf.toString("utf8"));
  assert.ok(rows[0]!.includes("action"));
  assert.deepEqual(rows.slice(1).map(r => r[rows[0]!.indexOf("id")]).sort(), json.json.items.map((x: any) => x.id).sort());

  const xlsx = await request("GET", "/api/admin/audit?format=xlsx", w.t.admin!);
  assert.equal(xlsx.buf.subarray(0, 2).toString("latin1"), "PK");
  assert.ok(xlsxText(xlsx.buf).includes(json.json.items[0].id));
});

test("S1-115f credit-limit list: csv carries the same credit rows as the JSON list", { skip }, async () => {
  const w = await world();
  const json = await request("GET", "/api/dmc/subagencies", w.t.masterA!);
  assert.equal(json.json.items.length, 1);
  const csv = await request("GET", "/api/dmc/subagencies?format=csv", w.t.masterA!);
  assert.equal(csv.status, 200, JSON.stringify(csv.json));
  const rows = csvRows(csv.buf.toString("utf8"));
  assert.ok(rows[0]!.includes("credit_limit_eur"), "credit column is exported");
  assert.deepEqual(rows.slice(1).map(r => r[rows[0]!.indexOf("id")]), json.json.items.map((x: any) => x.id));
});

// ---------------------------------------------------------------- S1-116: nothing leaks
test("S1-116a DMC sales export never names a foreign buyer and keeps the masking of the screen", { skip }, async () => {
  const w = await world();
  const csv = await request("GET", "/api/reports/sales?format=csv", w.t.masterB!);
  const body = csv.buf.toString("utf8");
  assert.ok(!body.includes("Alpha"), "foreign seller identity leaked");
  assert.ok(body.includes("Bravo Sub"));
  assert.ok(body.includes("Marketplace"));
  const xlsx = await request("GET", "/api/reports/sales?format=xlsx", w.t.masterB!);
  assert.ok(!xlsxText(xlsx.buf).includes("Alpha"), "foreign seller identity leaked in xlsx");
});

test("S1-116b booking-list export keeps the masked agency name of the screen", { skip }, async () => {
  const w = await world();
  const csv = await request("GET", "/api/backoffice/bookings?format=csv", w.t.masterA!);
  const rows = csvRows(csv.buf.toString("utf8"));
  const idx = rows[0]!.indexOf("agency_name");
  assert.ok(idx >= 0, "agency_name column is exported");
  assert.deepEqual(rows.slice(1).map(r => r[idx]).sort(), ["Alpha Sub", "BED4BOOK"]);
});

test("S1-116c no export file carries net, margin or platform-fee columns", { skip }, async () => {
  const w = await world();
  for (const path of ["/api/reports/sales", "/api/backoffice/bookings", "/api/finance/balances", "/api/dmc/subagencies"]) {
    const csv = await request("GET", `${path}?format=csv`, w.t.masterA!);
    const header = (csvRows(csv.buf.toString("utf8"))[0] ?? []).join(",");
    assert.ok(!/net|margin|platform_fee|commission/i.test(header), `${path} leaks a cost column: ${header}`);
  }
});

// ---------------------------------------------------------------- S1-117: permission, audit, validation
test("S1-117a a role without the export right is refused before any file is built", { skip }, async () => {
  const w = await world();
  assert.equal((await request("GET", "/api/reports/sales?format=csv", w.t.subA!)).status, 403);
  assert.equal((await request("GET", "/api/admin/audit?format=csv", w.t.masterA!)).status, 403);
  assert.equal((await request("GET", "/api/dmc/subagencies?format=csv", w.t.subA!)).status, 403);
  assert.equal((await exportsOf()).length, 0, "a refused export writes no audit row");
});

test("S1-117b every export writes one export.downloaded audit row with the format", { skip }, async () => {
  const w = await world();
  await request("GET", "/api/reports/sales?format=csv", w.t.masterA!);
  await request("GET", "/api/backoffice/bookings?format=xlsx", w.t.masterA!);
  const rows = await exportsOf();
  assert.equal(rows.length, 2, JSON.stringify(rows));
  assert.deepEqual(rows.map((r: any) => r.entity_type).sort(), ["bookings", "sales"]);
  assert.deepEqual(rows.map((r: any) => r.after?.format).sort(), ["csv", "xlsx"]);
  assert.equal(rows[0].after?.user_email, "exp-masterA@test.local");
});

test("S1-117c an unknown format is a 400, not a silent CSV", { skip }, async () => {
  const w = await world();
  const r = await request("GET", "/api/reports/sales?format=xls", w.t.masterA!);
  assert.equal(r.status, 400);
  assert.equal(r.json.error, "INVALID_EXPORT_FORMAT");
});

// ---------------------------------------------------------------- S1-115g/h/i: the remaining report and list screens
test("S1-115g query-log list: csv and xlsx carry the filtered log rows of the JSON list", { skip }, async () => {
  const w = await world();
  const id = randomUUID();
  await pool.query(`INSERT INTO query_log(id, actor_kind, agency_id, check_in, check_out, rooms, adults, children, nationalities,
      result_count, zero_result, duration_ms) VALUES ($1,'sub_agency',$2,$3,$4,1,2,0,'{TR,DE}',3,false,12)`, [id, w.a, checkIn, checkOut]);
  const json = await request("GET", "/api/admin/query-log", w.t.admin!);
  const jsonIds = json.json.items.map((x: any) => x.id).sort();
  assert.ok(jsonIds.includes(id), "fixture row is in the JSON list");

  const csv = await request("GET", "/api/admin/query-log?format=csv", w.t.admin!);
  assert.equal(csv.status, 200, JSON.stringify(csv.json));
  const rows = csvRows(csv.buf.toString("utf8"));
  assert.ok(rows[0]!.includes("actor_kind"), "log columns are exported");
  const idx = rows[0]!.indexOf("id");
  assert.deepEqual(rows.slice(1).map(r => r[idx]).sort(), jsonIds);
  const mine = rows.find(r => r[idx] === id)!;
  assert.equal(mine[rows[0]!.indexOf("nationalities")], "TR|DE", "array column stays readable");

  const xlsx = await request("GET", "/api/admin/query-log?format=xlsx", w.t.admin!);
  assert.equal(xlsx.buf.subarray(0, 2).toString("latin1"), "PK");
  assert.ok(xlsxText(xlsx.buf).includes(id));
});

test("S1-115h CRM pipeline list: csv carries the same opportunities as the JSON list", { skip }, async () => {
  const w = await world();
  const opp = randomUUID();
  await pool.query("INSERT INTO crm_opportunities(id, agency_id, account_agency_id, name, stage) VALUES ($1,$2,$3,'Renewal 2027','meeting')", [opp, w.a, w.b]);
  const json = await request("GET", "/api/crm/opportunities", w.t.admin!);
  const jsonIds = json.json.items.map((x: any) => x.id).sort();
  assert.deepEqual(jsonIds, [opp]);

  const csv = await request("GET", "/api/crm/opportunities?format=csv", w.t.admin!);
  assert.equal(csv.status, 200, JSON.stringify(csv.json));
  const rows = csvRows(csv.buf.toString("utf8"));
  assert.ok(rows[0]!.includes("stage"), "pipeline columns are exported");
  assert.deepEqual(rows.slice(1).map(r => r[rows[0]!.indexOf("id")]), [opp]);
});

test("S1-115i ledger report: csv has one row per ledger line of the book, pdf renders", { skip }, async () => {
  const w = await world();
  const entry = randomUUID();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("INSERT INTO ledger_entries(id, book_owner_id, kind, currency, description) VALUES ($1,$2,'booking','EUR','Booking approved')", [entry, w.a]);
    await client.query("INSERT INTO ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES ($1,'sub',$2,100,0),($1,'platform_revenue',NULL,0,100)", [entry, w.a]);
    await client.query("COMMIT");
  } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
  const json = await request("GET", "/api/finance/ledger", w.t.masterA!);
  assert.equal(json.json.entries.length, 1);
  assert.equal(json.json.entries[0].lines.length, 2);

  const csv = await request("GET", "/api/finance/ledger?format=csv", w.t.masterA!);
  assert.equal(csv.status, 200, JSON.stringify(csv.json));
  const rows = csvRows(csv.buf.toString("utf8"));
  assert.ok(rows[0]!.includes("debit"));
  assert.deepEqual(rows.slice(1).map(r => r[rows[0]!.indexOf("entry_id")]), [entry, entry]);

  const pdf = await request("GET", "/api/finance/ledger?format=pdf", w.t.masterA!);
  assert.equal(pdf.buf.subarray(0, 4).toString("latin1"), "%PDF");
});

// ---------------------------------------------------------------- S1-115j/k/l: a file has no page, no silent cut, no broken number
test("S1-115j audit export ignores the screen pagination: 60 filtered rows all leave the file", { skip }, async () => {
  const w = await world();
  const actor = (await pool.query("SELECT id FROM users WHERE email = 'exp-masterA@test.local'")).rows[0].id;
  await pool.query(`INSERT INTO audit_logs(actor_id, agency_id, action, entity_type, entity_id)
    SELECT $1, $2, 'bulk.audit.test', 'booking', 'bulk-' || n FROM generate_series(1, 60) n`, [actor, w.a]);
  const json = await request("GET", "/api/admin/audit?action=bulk.audit.test", w.t.admin!);
  assert.equal(json.json.items.length, 50, "the screen stays one page of 50");
  assert.equal(json.json.total, 60);

  const csv = await request("GET", "/api/admin/audit?action=bulk.audit.test&format=csv", w.t.admin!);
  assert.equal(csv.status, 200, JSON.stringify(csv.json));
  const rows = csvRows(csv.buf.toString("utf8"));
  assert.equal(rows.length - 1, 60, "the export carries every filtered row, not one page");

  const xlsx = await request("GET", "/api/admin/audit?action=bulk.audit.test&format=xlsx", w.t.admin!);
  assert.ok(xlsxText(xlsx.buf).includes("bulk-60"), "the workbook carries the page beyond 50");
});

test("S1-115k ledger export over the row cap is a 413, not a file that looks complete", { skip }, async () => {
  const w = await world();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`WITH e AS (
        INSERT INTO ledger_entries(book_owner_id, kind, currency, description)
        SELECT $1, 'booking', 'EUR', 'bulk ' || n FROM generate_series(1, 2501) n RETURNING id)
      INSERT INTO ledger_lines(entry_id, party_kind, party_agency_id, debit, credit)
      SELECT id, 'sub', $1, 1, 0 FROM e
      UNION ALL SELECT id, 'platform_revenue', NULL, 0, 1 FROM e`, [w.a]);
    await client.query("COMMIT");
  } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM ledger_lines")).rows[0].n, 5002);
  const r = await request("GET", "/api/finance/ledger?format=csv", w.t.masterA!);
  assert.equal(r.status, 413, JSON.stringify(r.json));
  assert.equal(r.json.error, "EXPORT_TOO_LARGE");
});

test("S1-115l balances CSV keeps a negative balance as a number, not a formula guard", { skip }, async () => {
  const w = await world();
  const entry = randomUUID();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("INSERT INTO ledger_entries(id, book_owner_id, kind, currency, description) VALUES ($1,$2,'booking','EUR','Negative balance')", [entry, w.a]);
    await client.query("INSERT INTO ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES ($1,'sub',$2,0,120),($1,'platform_revenue',NULL,120,0)", [entry, w.a]);
    await client.query("COMMIT");
  } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
  const csv = await request("GET", "/api/finance/balances?format=csv", w.t.masterA!);
  assert.equal(csv.status, 200, JSON.stringify(csv.json));
  const rows = csvRows(csv.buf.toString("utf8"));
  const sub = rows.find(r => r[rows[0]!.indexOf("party_kind")] === "sub")!;
  assert.equal(sub[rows[0]!.indexOf("balance")], "-120.00");
});

test("S1-115m X-Export-Filters is base64url JSON, safe for Turkish, Arabic and CR/LF filters", { skip }, async () => {
  const w = await world();
  for (const action of ["İptal işlemı", "إلغاء الحجز", "line\r\nbreak"]) {
    const csv = await request("GET", `/api/admin/audit?format=csv&action=${encodeURIComponent(action)}`, w.t.admin!);
    assert.equal(csv.status, 200, JSON.stringify(csv.json));
    assert.equal(csv.headers.get("x-export-filters-encoding"), "base64url-json");
    const raw = csv.headers.get("x-export-filters")!;
    assert.match(raw, /^[A-Za-z0-9_-]+$/, "the header carries no raw user text");
    assert.equal(JSON.parse(Buffer.from(raw, "base64url").toString("utf8")).action, action);
  }
});

test("S1-115n every export route refuses a set over the cap instead of cutting the file", { skip }, async () => {
  const w = await world();
  const entry = randomUUID();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("INSERT INTO ledger_entries(id, book_owner_id, kind, currency, description) VALUES ($1,$2,'booking','EUR','cap test')", [entry, w.a]);
    await client.query("INSERT INTO ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES ($1,'sub',$2,100,0),($1,'platform_revenue',NULL,0,100)", [entry, w.a]);
    await client.query("COMMIT");
  } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
  await pool.query("INSERT INTO crm_opportunities(id, agency_id, account_agency_id, name, stage) VALUES ($1,$2,$3,'Cap test','meeting')", [randomUUID(), w.a, w.b]);
  await pool.query("INSERT INTO query_log(id, actor_kind, result_count) VALUES ($1,'sub_agency',1)", [randomUUID()]);

  const { setExportRowCap } = await import("../../server/export");
  const routes: [string, string][] = [
    ["/api/reports/sales", w.t.masterA!],
    ["/api/backoffice/bookings", w.t.admin!],
    ["/api/dmc/subagencies", w.t.masterA!],
    ["/api/crm/opportunities", w.t.admin!],
    ["/api/admin/audit", w.t.admin!],
    ["/api/admin/query-log", w.t.admin!],
    ["/api/finance/ledger", w.t.masterA!],
    ["/api/finance/balances", w.t.masterA!]
  ];
  setExportRowCap(0);
  try {
    for (const [path, token] of routes) {
      const r = await request("GET", `${path}?format=csv`, token);
      assert.equal(r.status, 413, `${path} answered ${r.status}: ${JSON.stringify(r.json)}`);
      assert.equal(r.json.error, "EXPORT_TOO_LARGE", path);
    }
  } finally { setExportRowCap(null); }
});

// ---------------------------------------------------------------- S1-115j: agency bookings export
test("S1-115j agency bookings: ?format=csv returns the filtered rows of the JSON list", { skip }, async () => {
  const w = await world();
  const json = await request("GET", "/api/agency/bookings", w.t.subA!);
  const csv = await request("GET", "/api/agency/bookings?format=csv", w.t.subA!);
  assert.equal(csv.status, 200, JSON.stringify(csv.json));
  assert.match(csv.type, /text\/csv/);
  const rows = csvRows(csv.buf.toString("utf8"));
  assert.deepEqual([...rows[0]!].sort(), [...AGENCY_BOOKINGS_EXPORT_COLUMNS].sort());
  assert.deepEqual(rows.slice(1).map(r => r[rows[0]!.indexOf("booking_no")]).sort(), json.json.items.map((x: any) => x.booking_no).sort());
  assert.equal(csv.headers.get("x-export-name"), "agency-bookings");
  assert.equal(csv.headers.get("x-export-user"), "exp-subA@test.local");
  assert.ok(csv.headers.get("x-export-created-at"));
});

test("S1-115j agency bookings: ?format=xlsx is a workbook with the same rows", { skip }, async () => {
  const w = await world();
  const json = await request("GET", "/api/agency/bookings", w.t.subA!);
  const xlsx = await request("GET", "/api/agency/bookings?format=xlsx", w.t.subA!);
  assert.equal(xlsx.status, 200, JSON.stringify(xlsx.json));
  assert.match(xlsx.type, /spreadsheetml/);
  assert.equal(xlsx.buf.subarray(0, 2).toString("latin1"), "PK");
  const text = xlsxText(xlsx.buf);
  for (const col of AGENCY_BOOKINGS_EXPORT_COLUMNS) assert.ok(text.includes(col), `xlsx header misses ${col}`);
  for (const item of json.json.items) assert.ok(text.includes(String(item.booking_no)), `xlsx misses ${item.booking_no}`);
});

test("S1-115j agency bookings: ?format=pdf renders a PDF table", { skip }, async () => {
  const w = await world();
  const pdf = await request("GET", "/api/agency/bookings?format=pdf", w.t.subA!);
  assert.equal(pdf.status, 200, JSON.stringify(pdf.json));
  assert.match(pdf.type, /application\/pdf/);
  assert.equal(pdf.buf.subarray(0, 4).toString("latin1"), "%PDF");
});

test("S1-115j agency bookings: csv and xlsx follow the same status filter as the JSON list", async () => {
  const w = await world();
  const all = await request("GET", "/api/agency/bookings", w.t.subA!);
  assert.equal(all.json.items.length, 1);
  const no = all.json.items[0].booking_no;
  await pool.query("UPDATE bookings SET status = 'cancelled' WHERE booking_no = $1", [no]);

  const json = await request("GET", "/api/agency/bookings?status=approved", w.t.subA!);
  const csv = await request("GET", "/api/agency/bookings?status=approved&format=csv", w.t.subA!);
  assert.equal(csv.status, 200, JSON.stringify(csv.json));
  const rows = csvRows(csv.buf.toString("utf8"));
  assert.deepEqual(rows.slice(1).map(r => r[rows[0]!.indexOf("booking_no")]).sort(), json.json.items.map((x: any) => x.booking_no).sort());

  const xlsx = await request("GET", "/api/agency/bookings?status=approved&format=xlsx", w.t.subA!);
  assert.equal(xlsx.buf.subarray(0, 2).toString("latin1"), "PK");
  assert.ok(xlsxText(xlsx.buf).includes(no));
});

test("S1-115j agency bookings: export never holds another agency's rows", async () => {
  const w = await world();
  // subA has 1 booking, subB has 1 booking (different agency)
  const allA = await request("GET", "/api/agency/bookings", w.t.subA!);
  const allB = await request("GET", "/api/agency/bookings", w.t.subB!);
  assert.equal(allA.json.items.length, 1, "subA sees 1 booking");
  assert.equal(allB.json.items.length, 1, "subB sees 1 booking");
  assert.notEqual(allA.json.items[0].id, allB.json.items[0].id, "different bookings");

  // subA exports CSV - should only see its own booking
  const csvA = await request("GET", "/api/agency/bookings?format=csv", w.t.subA!);
  assert.equal(csvA.status, 200);
  const rowsA = csvRows(csvA.buf.toString("utf8"));
  assert.equal(rowsA.length, 2, "header + 1 data row for subA");
  assert.ok(rowsA[1].includes(allA.json.items[0].booking_no), "subA sees its own booking");
  assert.ok(!rowsA[1].includes(allB.json.items[0].booking_no), "subA does not see subB booking");

  // subB exports CSV - should only see its own booking
  const csvB = await request("GET", "/api/agency/bookings?format=csv", w.t.subB!);
  assert.equal(csvB.status, 200);
  const rowsB = csvRows(csvB.buf.toString("utf8"));
  assert.equal(rowsB.length, 2, "header + 1 data row for subB");
  assert.ok(rowsB[1].includes(allB.json.items[0].booking_no), "subB sees its own booking");
  assert.ok(!rowsB[1].includes(allA.json.items[0].booking_no), "subB does not see subA booking");
});

// ---------------------------------------------------------------- S1-117d: export audit for agency bookings
test("S1-117d agency bookings export writes one export.downloaded audit row with format + filters", { skip }, async () => {
  const w = await world();
  await request("GET", "/api/agency/bookings?format=csv", w.t.subA!);
  await request("GET", "/api/agency/bookings?format=xlsx&status=approved", w.t.subA!);
  const rows = await exportsOf();
  assert.equal(rows.length, 2, JSON.stringify(rows));
  assert.deepEqual(rows.map((r: any) => r.entity_type).sort(), ["agency-bookings", "agency-bookings"]);
  assert.deepEqual(rows.map((r: any) => r.after?.format).sort(), ["csv", "xlsx"]);
  assert.equal(rows[0].after?.user_email, "exp-subA@test.local");
  const filtersCsv = rows.find((r: any) => r.after?.format === "csv")!.after.filters;
  const filtersXlsx = rows.find((r: any) => r.after?.format === "xlsx")!.after.filters;
  assert.equal(filtersCsv.status, undefined);
  assert.equal(filtersXlsx.status, "approved");
});
