import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "finance-ledger-integration-secret-at-least-32";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;
async function request(method: string, p: string, token: string, body?: unknown) {
  const r = await fetch(base + p, { method, headers: { authorization: "Bearer " + token, "content-type": "application/json", "Idempotency-Key": randomUUID() }, body: body === undefined ? undefined : JSON.stringify(body) });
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
beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE ledger_lines, ledger_entries, agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings, booking_status_history,
    booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups, fx_rate_history, proforma_counters CASCADE`);
});
const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const checkIn = day(40), mid = day(41), checkOut = day(42);

/** DMC A owns the hotel (net 100/night x 2). Sub A (A's own) buys direct (+10%, A's platform fee 5%). Sub B (DMC B's)
 *  buys through the marketplace (platform margin 10%, B's markup 20%). DMC C is unrelated. */
async function world() {
  const id = () => randomUUID();
  const a = id(), b = id(), c = id(), subA = id(), subB = id(), h = id(), r = id(), p = id();
  for (const [agencyId, name, type, parent] of [[a, "Alpha DMC", "master", null], [b, "Bravo DMC", "master", null], [c, "Charlie DMC", "master", null],
    [subA, "Alpha Sub", "sub", a], [subB, "Bravo Sub", "sub", b]])
    await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,$2,$3,$4)", [agencyId, name, type, parent]);
  await pool.query("UPDATE agencies SET marketplace_markup_percent = 20 WHERE id = $1", [b]);
  await pool.query("UPDATE agencies SET platform_fee_percent = 5 WHERE id = $1", [a]);
  const t: Record<string, string> = {};
  for (const [key, role, agencyId] of [["admin", "system_admin", null], ["masterA", "master_agency", a], ["masterB", "master_agency", b], ["masterC", "master_agency", c],
    ["subA", "sub_agency", subA], ["subB", "sub_agency", subB]] as const) {
    const uid = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [uid, `led-${key}@test.local`, hashPassword("integration-password-1"), role, agencyId]);
    t[key] = issueSession({ sub: uid, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  }
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Ledger Hotel','Antalya','active')", [h, a]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Double')", [r, h]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
    [p, r, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,9),($1,$3,100,9)", [p, checkIn, mid]);
  assert.equal((await request("POST", "/api/admin/publications", t.admin!, { ratePlanId: p, agencyId: subA, markupType: "percent", markupValue: 10 })).status, 201);
  assert.equal((await request("POST", "/api/admin/distribution-rules", t.admin!, { sellerAgencyId: a, buyerAgencyId: b, effect: "allow", platformMarginPercent: 10 })).status, 201);
  return { a, b, c, subA, subB, t };
}
async function book(token: string) {
  const s = await request("POST", "/api/agency/searches", token, { checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
    roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"] });
  const bk = await request("POST", "/api/agency/bookings", token, { quoteId: s.body.results[0].quoteId,
    guest: { firstName: "Test", lastName: "Guest", adults: 2, children: 0, childAges: [], email: "g@test.local", phone: "+905551112233", nationality: "TR" },
    otherGuests: [{ firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" }], operationNote: "Late arrival" });
  assert.equal(bk.status, 201, JSON.stringify(bk.body));
  return bk.body as { id: string; total: string; status: string };
}
const setStatus = (w: any, id: string, status: string) => request("PATCH", `/api/backoffice/bookings/${id}/status`, w.t.admin, { status });
const lines = async (bookingId: string) => (await pool.query(
  `SELECT e.book_owner_id, e.kind, l.party_kind, l.party_agency_id, l.debit::numeric(14,2)::text AS debit, l.credit::numeric(14,2)::text AS credit
     FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id WHERE e.booking_id = $1 ORDER BY e.kind, (e.book_owner_id IS NOT NULL), l.id`, [bookingId])).rows;


test("J8a tenant scopes, identical 404 and forbidden sub-agency on both finance endpoints", { skip }, async () => {
  const w = await world();
  const bk = await book(w.t.subB!); assert.equal((await setStatus(w, bk.id, "approved")).status, 200);
  for (const endpoint of ["balances", "ledger"]) {
    const path = "/api/finance/" + endpoint;
    const op = await request("GET", path, w.t.admin!);
    const aBook = await request("GET", path + "?book=" + w.a, w.t.admin!);
    const bBook = await request("GET", path + "?book=" + w.b, w.t.admin!);
    assert.equal(op.status, 200); assert.equal(aBook.status, 200); assert.equal(bBook.status, 200);
    const ownB = await request("GET", path, w.t.masterB!);
    assert.equal(ownB.status, 200); assert.equal(ownB.body.book, w.b);
    const bOperator = await request("GET", path + "?book=operator", w.t.masterB!);
    assert.equal(bOperator.status, 200); assert.equal(bOperator.body.book, "operator");
    const json = JSON.stringify(bOperator.body);
    assert.ok(!json.includes("Alpha DMC") && !json.includes(w.a), "seller must not leak into buyer operator view");
    const foreign = await request("GET", path + "?book=" + w.a, w.t.masterB!);
    const missing = await request("GET", path + "?book=" + randomUUID(), w.t.masterB!);
    assert.equal(foreign.status, 404); assert.deepEqual(foreign.body, missing.body);
    assert.equal((await request("GET", path, w.t.subB!)).status, 403);
  }
});

test("J8a ledger dates validate boundaries, reverse ranges and malformed dates", { skip }, async () => {
  const w = await world(); const bk = await book(w.t.subB!);
  assert.equal((await setStatus(w, bk.id, "approved")).status, 200);
  for (const q of ["from=2000-01-01&to=2099-12-31", "from=2000-01-01&to=2000-01-01", "from=2026-01-01", "to=2026-12-31"])
    assert.equal((await request("GET", "/api/finance/ledger?" + q, w.t.admin!)).status, 200, q);
  for (const q of ["from=2026-12-31&to=2026-01-01", "from=2026-02-30", "to=not-a-date", "from=2026-13-01"])
    assert.equal((await request("GET", "/api/finance/ledger?" + q, w.t.admin!)).status, 400, q);
});

/** CSV rows as cells; the ledger file has no quoted comma in these fixtures. */
function csvRows(body: string): string[][] {
  return body.replace(/^\uFEFF/, "").split("\r\n").filter(l => l.trim()).map(l => l.split(","));
}
async function fileText(p: string, token: string) {
  const r = await fetch(base + p, { headers: { authorization: "Bearer " + token } });
  return { status: r.status, text: await r.text() };
}
/** Two platform-book entries where masterA is one of several parties. */
async function platformEntries(a: string) {
  const own = randomUUID(), other = randomUUID();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("INSERT INTO ledger_entries(id, book_owner_id, kind, currency, description) VALUES ($1,NULL,'booking','EUR','Platform booking')", [own]);
    await client.query("INSERT INTO ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES ($1,'sub',$2,40,0),($1,'platform_revenue',NULL,0,40)", [own, a]);
    await client.query("INSERT INTO ledger_entries(id, book_owner_id, kind, currency, description) VALUES ($1,NULL,'ai_cost','USD','Platform AI')", [other]);
    await client.query("INSERT INTO ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES ($1,'sub',$2,5,0),($1,'ai_provider_payable',NULL,0,5)", [other, a]);
    await client.query("COMMIT");
  } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
}

test("S1-111x ledger export as masterA with book=operator returns only own-party lines", { skip }, async () => {
  const w = await world();
  await platformEntries(w.a);
  const list = await request("GET", "/api/finance/ledger?book=operator", w.t.masterA!);
  assert.equal(list.status, 200, JSON.stringify(list.body));
  assert.equal(list.body.entries.length, 2);
  const lineIds = list.body.entries.flatMap((e: any) => e.lines.map((l: any) => l.partyId));
  assert.equal(lineIds.length, 2);
  assert.ok(lineIds.every((id: string) => id === w.a), "the list must show only the caller's lines");

  const csv = await fileText("/api/finance/ledger?book=operator&format=csv", w.t.masterA!);
  assert.equal(csv.status, 200, csv.text.slice(0, 200));
  const rows = csvRows(csv.text), head = rows[0]!;
  const idAt = head.indexOf("party_agency_id"), kindAt = head.indexOf("party_kind");
  assert.ok(idAt >= 0 && kindAt >= 0, `csv header ${JSON.stringify(head)}`);
  const body = rows.slice(1);
  assert.equal(body.length, lineIds.length, "the file must carry the same rows as the list");
  assert.deepEqual(body.map(r => r[idAt]).sort(), [...lineIds].sort());
  assert.ok(body.every(r => r[kindAt] !== "platform_revenue"), "another party's line leaked into the ledger file");
});

test("S1-111y the same with kind + currency filters", { skip }, async () => {
  const w = await world();
  await platformEntries(w.a);
  const q = "book=operator&kind=booking&currency=EUR";
  const list = await request("GET", "/api/finance/ledger?" + q, w.t.masterA!);
  assert.equal(list.status, 200, JSON.stringify(list.body));
  assert.equal(list.body.entries.length, 1);
  const lineIds = list.body.entries.flatMap((e: any) => e.lines.map((l: any) => l.partyId));
  assert.deepEqual(lineIds, [w.a]);

  const csv = await fileText("/api/finance/ledger?" + q + "&format=csv", w.t.masterA!);
  assert.equal(csv.status, 200, csv.text.slice(0, 200));
  const rows = csvRows(csv.text), head = rows[0]!;
  const idAt = head.indexOf("party_agency_id"), kindAt = head.indexOf("party_kind");
  const body = rows.slice(1);
  assert.equal(body.length, lineIds.length, "the file must carry the same rows as the list");
  assert.deepEqual(body.map(r => r[idAt]).sort(), [...lineIds].sort());
  assert.ok(body.every(r => r[kindAt] !== "ai_provider_payable"), "an unfiltered kind leaked into the file");
  assert.ok(!csv.text.includes("USD"), "an unfiltered currency leaked into the file");
});

test("J8a all operator journal entries balance by currency and book", { skip }, async () => {
  const w = await world(); const bk = await book(w.t.subB!);
  assert.equal((await setStatus(w, bk.id, "approved")).status, 200);
  const rows = (await pool.query(`SELECT e.id, e.currency, sum(l.debit)::numeric AS debits, sum(l.credit)::numeric AS credits
    FROM ledger_entries e JOIN ledger_lines l ON l.entry_id=e.id GROUP BY e.id,e.currency`)).rows;
  assert.ok(rows.length >= 2);
  for (const r of rows) assert.equal(Number(r.debits), Number(r.credits), JSON.stringify(r));
});
