// S1.9 / S1-108 + S1-109 — account statement (GET /api/finance/statement).
// S1-108: statement movements and the running balance agree with the ledger, one currency per page,
//         opening = pre-range net, closing = opening + in-range net, reversal cancels to zero.
// S1-109: scope (own book / own operator view / foreign book 404 / sub-agency 403) and PDF+CSV output.
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "fin-stmt-integration-secret-at-least-32";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;

async function raw(method: string, p: string, token: string) {
  return fetch(base + p, { method, headers: { authorization: "Bearer " + token } });
}
async function request(method: string, p: string, token: string, body?: unknown) {
  const r = await fetch(base + p, { method, headers: { authorization: "Bearer " + token, "content-type": "application/json", "Idempotency-Key": randomUUID() }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: (r.headers.get("content-type") ?? "").includes("json") ? await r.json() as any : null };
}
async function json(method: string, p: string, token: string) {
  const r = await raw(method, p, token);
  return { status: r.status, body: r.status === 200 ? await r.json() as any : null, headers: r.headers };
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

const iso = (d: Date) => d.toISOString();
const T0 = new Date("2026-03-01T00:00:00Z");
const D1 = iso(new Date("2026-03-10T09:00:00Z"));   // in March
const D2 = iso(new Date("2026-03-20T09:00:00Z"));   // in March
const APRIL = iso(new Date("2026-04-05T09:00:00Z")); // after the March range
const FEB = iso(new Date("2026-02-15T09:00:00Z"));   // before the March range

/** Alpha DMC owns a hotel; Bravo Sub buys through the marketplace so Alpha appears in the operator book
 *  (net credit) and Bravo Sub appears in Bravo's own book (debit). Charlie is an unrelated DMC. */
async function world() {
  const id = () => randomUUID();
  const a = id(), b = id(), c = id(), subB = id(), h = id(), r = id(), p = id();
  for (const [agencyId, name, type, parent] of [[a, "Alpha DMC", "master", null], [b, "Bravo DMC", "master", null],
    [c, "Charlie DMC", "master", null], [subB, "Bravo Sub", "sub", b]])
    await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,$2,$3,$4)", [agencyId, name, type, parent]);
  const t: Record<string, string> = {};
  for (const [key, role, agencyId] of [["admin", "system_admin", null], ["masterA", "master_agency", a],
    ["masterB", "master_agency", b], ["masterC", "master_agency", c], ["subB", "sub_agency", subB]] as const) {
    const uid = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [uid, `stmt-${key}@test.local`, hashPassword("integration-password-1"), role, agencyId]);
    t[key] = issueSession({ sub: uid, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  }
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Statement Hotel','Antalya','active')", [h, a]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Double')", [r, h]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
    [p, r, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,'2026-06-10',100,9),($1,'2026-06-11',100,9)", [p]);
  assert.equal((await request("POST", "/api/admin/distribution-rules", t.admin!, { sellerAgencyId: a, buyerAgencyId: b, effect: "allow", platformMarginPercent: 10 })).status, 201);
  return { a, b, c, subB, t };
}

/** Posts a balanced entry directly (append-only ledger), so a test can place movements on exact dates.
 *  lines: [party_kind, agency_id|null, debit, credit]. Returns the entry id. */
async function postEntry({ book = null, kind = "booking", reverses = null, currency = "EUR", description, postedAt, lines }:
  { book?: string | null; kind?: "booking" | "reversal"; reverses?: string | null; currency?: string; description: string; postedAt: string; lines: [string, string | null, number, number][] }) {
  const debit = lines.reduce((s, l) => s + l[2], 0), credit = lines.reduce((s, l) => s + l[3], 0);
  assert.equal(debit, credit, `fixture entry must balance: ${description}`);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(`INSERT INTO ledger_entries(book_owner_id, kind, reverses_id, currency, description, posted_at)
      VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [book, kind, reverses, currency, description, postedAt]);
    for (const [pk, pa, d, c] of lines)
      await client.query("INSERT INTO ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES ($1,$2,$3,$4,$5)", [rows[0].id, pk, pa, d, c]);
    await client.query("COMMIT");
    return rows[0].id;
  } finally { client.release(); }
}
/** Same rows straight from the ledger, so the endpoint is always compared to the source of truth. */
async function ledgerRows(bookId: string | null, partyId: string) {
  return (await pool.query(
    `SELECT l.id::text AS lid, to_char(e.posted_at,'YYYY-MM-DD') AS date, e.kind, e.currency, l.debit::numeric(14,2)::text AS debit, l.credit::numeric(14,2)::text AS credit
       FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id
      WHERE ${bookId === null ? "e.book_owner_id IS NULL" : "e.book_owner_id = $1"} AND l.party_agency_id = $2
      ORDER BY e.posted_at, l.id`, [bookId, partyId].filter(Boolean) as any[])).rows;
}
const sum = (rows: { debit: string; credit: string }[]) =>
  rows.reduce((s, r) => Math.round((s + Number(r.credit) - Number(r.debit)) * 100) / 100, 0);

// --- S1-108: movements and running balance agree with the ledger ------------------------------

test("S1-108a operator statement movements and running balance equal the ledger line by line", { skip }, async () => {
  const w = await world();
  await postEntry({ description: "Platform fee B-1001", postedAt: FEB, lines: [["dmc", w.a, 50, 0], ["platform_revenue", null, 0, 50]] });
  await postEntry({ description: "Marketplace sale B-1002", postedAt: D1, lines: [["dmc", w.b, 121, 0], ["dmc", w.a, 0, 110], ["platform_revenue", null, 0, 11]] });
  await postEntry({ description: "Marketplace sale B-1003", postedAt: APRIL, lines: [["dmc", w.b, 55, 0], ["dmc", w.a, 0, 50], ["platform_revenue", null, 0, 5]] });
  const s = await json("GET", "/api/finance/statement?book=operator&party=" + w.a + "&from=2026-03-01&to=2026-03-31", w.t.admin);
  assert.equal(s.status, 200, JSON.stringify(s.body));
  assert.equal(s.body.book, "operator");
  assert.equal(s.body.party.id, w.a);
  assert.equal(s.body.currency, "EUR");
  assert.equal(s.body.params.from, "2026-03-01"); assert.equal(s.body.params.to, "2026-03-31");
  const expected = await ledgerRows(null, w.a);
  assert.equal(s.body.rows.length, expected.length);
  assert.equal(s.body.rows.filter((r: any) => r.date === "2026-02-15").length, 0);
  assert.equal(s.body.rows.filter((r: any) => r.date === "2026-04-05").length, 0, "April is outside the March range");
  const want = sum(await ledgerRowsBefore(null, w.a, "2026-03-01T00:00:00Z"));
  assert.equal(s.body.opening.balance, want.toFixed(2), "opening must be the ledger net before the range");
  let b = Number(s.body.opening.balance);
  s.body.rows.forEach((row: any, i: number) => {
    assert.equal(row.id, expected[i].lid);
    assert.equal(row.date, expected[i].date);
    assert.equal(row.kind, expected[i].kind);
    assert.equal(row.currency, "EUR");
    const d = Number(row.debit), c = Number(row.credit);
    assert.ok(d === 0 || c === 0, "a movement carries a debit or a credit, never both");
    assert.equal(row.debit, expected[i].debit); assert.equal(row.credit, expected[i].credit);
    b = Math.round((b + Number(expected[i].credit) - Number(expected[i].debit)) * 100) / 100;
    assert.equal(row.balance, b.toFixed(2));
  });
  assert.equal(s.body.closing.balance, b.toFixed(2));
  assert.equal(Number(s.body.closing.balance), Math.round((Number(s.body.opening.balance) + sum(s.body.rows)) * 100) / 100);
  assert.ok(Number(s.body.closing.balance) !== 0);
});
async function ledgerRowsBefore(bookId: string | null, partyId: string, beforeIso: string) {
  const where = bookId === null ? "e.book_owner_id IS NULL AND l.party_agency_id = $1 AND e.posted_at < $2"
    : "e.book_owner_id = $1 AND l.party_agency_id = $2 AND e.posted_at < $3";
  const params = bookId === null ? [partyId, beforeIso] : [bookId, partyId, beforeIso];
  return (await pool.query(
    `SELECT l.debit::numeric(14,2)::text AS debit, l.credit::numeric(14,2)::text AS credit
       FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id WHERE ${where}`, params as any[])).rows;
}

test("S1-108b open range keeps the opening non-zero, full history equals the ledger total", { skip }, async () => {
  const w = await world();
  await postEntry({ book: w.b, description: "Sale B-2001", postedAt: FEB, lines: [["sub", w.subB, 300, 0], ["dmc", w.b, 0, 300]] });
  await postEntry({ book: w.b, description: "Sale B-2002", postedAt: D1, lines: [["sub", w.subB, 250, 0], ["dmc", w.b, 0, 250]] });
  const ranged = await json("GET", "/api/finance/statement?from=2026-03-01&to=2026-03-31", w.t.masterB);
  assert.equal(ranged.status, 200, JSON.stringify(ranged.body));
  assert.equal(ranged.body.book, w.b);
  assert.equal(ranged.body.party.id, w.b, "a DMC reading without ?party= sees its own account");
  assert.equal(ranged.body.rows.length, 1);
  assert.equal(ranged.body.opening.balance, "300.00");
  assert.equal(ranged.body.closing.balance, "550.00");
  const all = await json("GET", "/api/finance/statement", w.t.masterB);
  assert.equal(all.status, 200);
  assert.equal(all.body.rows.length, 2);
  const rows = await ledgerRows(w.b, w.b);
  assert.equal(all.body.closing.balance, sum(rows).toFixed(2));
  assert.equal(all.body.opening.balance, "0.00");
});

test("S1-108c reversal cancels the booking line and the balance returns to the opening", { skip }, async () => {
  const w = await world();
  const e = await postEntry({ description: "Marketplace sale B-3001", postedAt: D1, lines: [["dmc", w.b, 121, 0], ["dmc", w.a, 0, 110], ["platform_revenue", null, 0, 11]] });
  const before = await json("GET", "/api/finance/statement?book=operator&party=" + w.a, w.t.admin);
  assert.equal(before.body.rows.length, 1);
  assert.equal(before.body.closing.balance, "110.00");
  await postEntry({ kind: "reversal", reverses: e, description: "Reversal (cancelled): Marketplace sale B-3001", postedAt: D2, lines: [["dmc", w.b, 0, 121], ["dmc", w.a, 110, 0], ["platform_revenue", null, 11, 0]] });
  const after = await json("GET", "/api/finance/statement?book=operator&party=" + w.a, w.t.admin);
  assert.equal(after.body.rows.length, 2);
  assert.equal(after.body.rows[1].kind, "reversal");
  assert.equal(after.body.rows[1].debit, "110.00");
  assert.equal(after.body.rows[1].reversesId, e);
  assert.equal(after.body.rows[1].balance, "0.00");
  assert.equal(after.body.closing.balance, "0.00");
  assert.equal(after.body.closing.balance, after.body.opening.balance, "the party owes nothing after the reversal");
});

test("S1-108d one currency per page; other currencies get their own page", { skip }, async () => {
  const w = await world();
  await postEntry({ description: "EUR sale B-4001", postedAt: D1, lines: [["dmc", w.a, 0, 110], ["dmc", w.b, 110, 0]] });
  const eur = await json("GET", "/api/finance/statement?book=operator&party=" + w.a, w.t.admin);
  assert.equal(eur.status, 200);
  assert.equal(eur.body.currency, "EUR");
  assert.equal(eur.body.rows.length, 1, "the USD lines must not appear on the EUR page");
  assert.equal(eur.body.rows.every((r: any) => r.currency === "EUR"), true);
  assert.equal(Number(eur.body.closing.balance), 110);
  await postEntry({ currency: "USD", description: "USD sale B-4002", postedAt: D2, lines: [["dmc", w.a, 0, 120], ["dmc", w.b, 120, 0]] });
  const usd = await json("GET", "/api/finance/statement?book=operator&party=" + w.a + "&currency=USD", w.t.admin);
  assert.equal(usd.status, 200); assert.equal(usd.body.currency, "USD");
  assert.equal(usd.body.rows.length, 1);
  assert.equal(Number(usd.body.closing.balance), 120);
  assert.equal(usd.body.rows.every((r: any) => r.currency === "USD"), true);
  assert.notEqual(usd.body.closing.balance, eur.body.closing.balance, "amounts are never summed across currencies");
});

test("S1-108e empty period still reports the opening carried in and out unchanged", { skip }, async () => {
  const w = await world();
  await postEntry({ description: "Platform fee B-5001", postedAt: FEB, lines: [["dmc", w.a, 50, 0], ["platform_revenue", null, 0, 50]] });
  const s = await json("GET", "/api/finance/statement?book=operator&party=" + w.a + "&from=2026-03-01&to=2026-03-31", w.t.admin);
  assert.equal(s.status, 200);
  assert.deepEqual(s.body.rows, []);
  assert.equal(s.body.opening.balance, "-50.00");
  assert.equal(s.body.closing.balance, "-50.00");
  assert.equal(s.body.closing.balance, s.body.opening.balance, "an empty period carries the balance through");
});

// --- S1-109: scope ----------------------------------------------------------------------------

test("S1-109a scope: own book 200, foreign book and foreign party 404 like a missing id, sub 403", { skip }, async () => {
  const w = await world();
  await postEntry({ book: w.b, description: "Sale B-6001", postedAt: D1, lines: [["sub", w.subB, 250, 0], ["dmc", w.b, 0, 250]] });
  assert.equal((await json("GET", "/api/finance/statement", w.t.masterB)).status, 200);
  const foreign = await json("GET", "/api/finance/statement?book=" + w.a, w.t.masterB);
  const missing = await json("GET", "/api/finance/statement?book=" + randomUUID(), w.t.masterB);
  assert.equal(foreign.status, 404); assert.deepEqual(foreign.body, missing.body);
  const foreignParty = await json("GET", "/api/finance/statement?party=" + w.a, w.t.masterB);
  const missingParty = await json("GET", "/api/finance/statement?party=" + randomUUID(), w.t.masterB);
  assert.equal(foreignParty.status, 404); assert.deepEqual(foreignParty.body, missingParty.body);
  const sub = await json("GET", "/api/finance/statement", w.t.subB);
  assert.equal(sub.status, 403); assert.equal(sub.body.error, "FORBIDDEN");
  const foreignOperator = await json("GET", "/api/finance/statement?book=operator&party=" + w.a, w.t.masterB);
  assert.equal(foreignOperator.status, 404, "a DMC must not read another party of the operator book");
  const json404 = await json("GET", "/api/finance/statement?book=" + w.a + "&format=pdf", w.t.masterB);
  assert.equal(json404.status, 404, "a failed scope check never returns a PDF");
  const other = await json("GET", "/api/finance/statement", w.t.masterC);
  assert.deepEqual(other.body.rows, [], "an unrelated DMC sees an empty own statement");
});

test("S1-109b operator can read a DMC book, a sub account in it and the operator book", { skip }, async () => {
  const w = await world();
  await postEntry({ book: w.b, description: "Sale B-7001", postedAt: D1, lines: [["sub", w.subB, 250, 0], ["dmc", w.b, 0, 250]] });
  const dmc = await json("GET", "/api/finance/statement?book=" + w.b, w.t.admin);
  assert.equal(dmc.status, 200); assert.equal(dmc.body.book, w.b); assert.equal(dmc.body.party.id, w.b);
  assert.equal(dmc.body.rows[0].credit, "250.00");
  const sub = await json("GET", "/api/finance/statement?book=" + w.b + "&party=" + w.subB, w.t.admin);
  assert.equal(sub.status, 200); assert.equal(sub.body.party.id, w.subB); assert.equal(sub.body.party.type, "sub");
  assert.equal(sub.body.rows[0].debit, "250.00");
  assert.equal(sub.body.closing.balance, "-250.00", "the sub-agency owes its DMC");
  const foreignSub = await json("GET", "/api/finance/statement?book=" + w.b + "&party=" + w.a, w.t.admin);
  assert.equal(foreignSub.status, 404, "a party must hold a line inside the requested book");
  assert.equal((await json("GET", "/api/finance/statement?book=operator", w.t.masterA)).status, 200);
  const subScoped = await json("GET", "/api/finance/statement?book=" + w.b + "&party=" + w.subB, w.t.subB);
  assert.equal(subScoped.status, 403, "a sub-agency never reaches the statement endpoint");
});

// --- S1-109: CSV -------------------------------------------------------------------------------

test("S1-109c CSV downloads with BOM, CRLF, verbatim ledger amounts and the running balance", { skip }, async () => {
  const w = await world();
  const e = await postEntry({ description: "Marketplace sale B-8001", postedAt: D1, lines: [["dmc", w.b, 121, 0], ["dmc", w.a, 0, 110], ["platform_revenue", null, 0, 11]] });
  await postEntry({ kind: "reversal", reverses: e, description: "Reversal (cancelled): Marketplace sale B-8001", postedAt: D2, lines: [["dmc", w.b, 0, 121], ["dmc", w.a, 110, 0], ["platform_revenue", null, 11, 0]] });
  const r = await raw("GET", "/api/finance/statement?book=operator&party=" + w.a + "&format=csv", w.t.admin);
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type")!, /^text\/csv/);
  const cd = r.headers.get("content-disposition")!;
  assert.match(cd, /^attachment; filename="statement-[^"]+\.csv"$/);
  const text = await r.text();
  assert.ok(text.startsWith(""), "UTF-8 BOM so Excel opens Turkish and Cyrillic");
  const lines = text.slice(1).split("\r\n");
  assert.equal(lines[0], "Date,Reference,Description,Kind,Debit,Credit,Balance,Currency");
  const data = lines.slice(1).filter(Boolean);
  assert.equal(data.length, 2);
  const [, , desc1, kind1, debit1, credit1, balance1] = data[0].split(",");
  assert.equal(desc1, '"Marketplace sale B-8001"');
  assert.equal(kind1, "booking"); assert.equal(debit1, "0.00"); assert.equal(credit1, "110.00"); assert.equal(balance1, "110.00");
  const [, , desc2, kind2, debit2, credit2, balance2] = data[1].split(",");
  assert.equal(desc2, '"Reversal (cancelled): Marketplace sale B-8001"');
  assert.equal(kind2, "reversal"); assert.equal(debit2, "110.00"); assert.equal(credit2, "0.00"); assert.equal(balance2, "0.00");
  assert.equal(lines.at(-2), "Closing balance,,,,0.00,,0.00,EUR", "closing row carries the net totals");
  assert.equal(data.length, (await json("GET", "/api/finance/statement?book=operator&party=" + w.a, w.t.admin)).body.rows.length);
});

test("S1-109d CSV is locale-independent and quotes separators inside the description", { skip }, async () => {
  const w = await world();
  await pool.query("UPDATE agencies SET document_language = 'tr' WHERE id = $1", [w.a]);
  await postEntry({ description: 'Sale "Alpha, Beta"; ref 7', postedAt: D1, currency: "EUR", lines: [["dmc", w.a, 0, 1234.5], ["dmc", w.b, 1234.5, 0]] });
  const r = await raw("GET", "/api/finance/statement?book=operator&party=" + w.a + "&format=csv", w.t.admin);
  const text = await r.text();
  assert.ok(text.includes('"Sale ""Alpha, Beta""; ref 7"'), "doubled quotes, wrapped field");
  assert.ok(text.includes(",0.00,1234.50,1234.50,EUR"), "dot decimal separator regardless of the document language");
  assert.ok(!text.includes("1.234,50"));
});

// --- S1-109: PDF -------------------------------------------------------------------------------

test("S1-109e PDF attachment renders the same rows and balances as the JSON page", { skip }, async () => {
  const w = await world();
  const e = await postEntry({ description: "Marketplace sale B-9001", postedAt: D1, lines: [["dmc", w.b, 121, 0], ["dmc", w.a, 0, 110], ["platform_revenue", null, 0, 11]] });
  await postEntry({ kind: "reversal", reverses: e, description: "Reversal (cancelled): Marketplace sale B-9001", postedAt: D2, lines: [["dmc", w.b, 0, 121], ["dmc", w.a, 110, 0], ["platform_revenue", null, 11, 0]] });
  const view = await json("GET", "/api/finance/statement?book=operator&party=" + w.a, w.t.admin);
  const r = await raw("GET", "/api/finance/statement?book=operator&party=" + w.a + "&format=pdf", w.t.admin);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-type"), "application/pdf");
  assert.match(r.headers.get("content-disposition")!, /^attachment; filename="statement-[^"]+\.pdf"$/);
  const bytes = Buffer.from(await r.arrayBuffer());
  assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
  assert.ok(bytes.length > 5000, "a rendered statement is never an empty file");
  const { extractPdfText } = await import("../helpers/pdf-text");
  const { rows } = extractPdfText(bytes);
  const text = rows.map(r => r.map(c => c.str).join(" ")).join("\n");
  assert.ok(/%B\b/i.test(text), "the EUR symbol must render, not a blank box");
  for (const want of [view.body.opening.balance, view.body.closing.balance, "110.00"]) {
    assert.ok(text.includes(want), `PDF must show ${want}`);
  }
  assert.ok(text.includes(view.body.party.name), "the statement is addressed to the party");
  assert.ok(text.includes("2026-01-01") && text.includes("9999-12-31"), "PDF prints the requested period");
});

test("S1-109f PDF uses the agency document language for its labels", { skip }, async () => {
  const w = await world();
  await postEntry({ description: "Sale B-10001", postedAt: D1, lines: [["dmc", w.a, 0, 110], ["dmc", w.b, 110, 0]] });
  const en = await raw("GET", "/api/finance/statement?book=operator&party=" + w.a + "&format=pdf", w.t.admin);
  const { extractPdfText } = await import("../helpers/pdf-text");
  const enText = extractPdfText(Buffer.from(await en.arrayBuffer())).rows.map(r => r.map(c => c.str).join(" ")).join("\n");
  assert.match(enText, /Opening balance/);
  assert.match(enText, /Closing balance/);
  await pool.query("UPDATE agencies SET document_language = 'tr' WHERE id = $1", [w.a]);
  const tr = await raw("GET", "/api/finance/statement?book=operator&party=" + w.a + "&format=pdf", w.t.admin);
  const trText = extractPdfText(Buffer.from(await tr.arrayBuffer())).rows.map(r => r.map(c => c.str).join(" ")).join("\n");
  assert.match(trText, /Açılış bakiyesi/);
  assert.match(trText, /Kapaniş bakiyesi|Kapanış bakiyesi/);
  assert.ok(!/Opening balance/.test(trText), "the Turkish statement must not print English labels");
});

// --- input validation ---------------------------------------------------------------------------

test("S1-109g statement validates the range and rejects unknown parties and malformed parameters", { skip }, async () => {
  const w = await world();
  const ok = ["", "from=2000-01-01&to=2099-12-31", "from=2026-01-01", "to=2026-12-31", "format=json", "currency=usd&book=operator&party=" + w.a];
  for (const q of ok) assert.equal((await json("GET", "/api/finance/statement?" + q, w.t.admin)).status, 200, q || "no query");
  const bad = ["from=2026-12-31&to=2026-01-01", "from=2026-02-30", "to=not-a-date", "from=2026-13-01",
    "currency=EURR", "currency=%27", "format=xml", "book=not-a-uuid", "party=not-a-uuid"];
  for (const q of bad) {
    const r = await json("GET", "/api/finance/statement?" + q, w.t.admin);
    assert.equal(r.status, 400, q); assert.equal(r.body.error, "INVALID_INPUT", q);
  }
  for (const q of bad) {
    const r = await raw("GET", "/api/finance/statement?" + q + "&format=pdf", w.t.admin);
    assert.equal(r.status, 400, "pdf " + q);
  }
  const unknownParty = await json("GET", "/api/finance/statement?party=" + randomUUID(), w.t.admin);
  assert.equal(unknownParty.status, 404);
  const noSuch = await json("GET", "/api/finance/statement?book=operator&party=" + w.c, w.t.admin);
  assert.equal(noSuch.status, 404, "Charlie has no line in the operator book");
});

test("S1-109h pagination never splits a movement and last page repeats the closing balance", { skip }, async () => {
  const w = await world();
  for (let i = 0; i < 5; i++)
    await postEntry({ description: `Marketplace sale P-000${i}`, postedAt: new Date(Date.UTC(2026, 2, 1 + i, 9)).toISOString(),
      lines: [["dmc", w.b, 121, 0], ["dmc", w.a, 0, 110], ["platform_revenue", null, 0, 11]] });
  const all = await json("GET", "/api/finance/statement?book=operator&party=" + w.a, w.t.admin);
  assert.equal(all.body.rows.length, 5);
  assert.equal(all.body.meta.total, 5);
  assert.equal(all.body.meta.count, 5);
  const p1 = await json("GET", "/api/finance/statement?book=operator&party=" + w.a + "&limit=2&offset=0", w.t.admin);
  const p2 = await json("GET", "/api/finance/statement?book=operator&party=" + w.a + "&limit=2&offset=2", w.t.admin);
  const p3 = await json("GET", "/api/finance/statement?book=operator&party=" + w.a + "&limit=2&offset=4", w.t.admin);
  assert.equal(p1.body.rows.length, 2); assert.equal(p2.body.rows.length, 2); assert.equal(p3.body.rows.length, 1);
  assert.equal(p1.body.closing.balance, all.body.closing.balance, "closing is the whole period, not the page");
  assert.deepEqual([...p1.body.rows, ...p2.body.rows, ...p3.body.rows].map(r => r.id), all.body.rows.map(r => r.id));
  const ids = new Set(all.body.rows.map(r => r.id));
  assert.equal(ids.size, 5, "no movement is duplicated or dropped across pages");
  const expected = await ledgerRows(null, w.a);
  const balOf = new Map(all.body.rows.map(r => [r.id, Number(r.balance)]));
  let running = Number(all.body.opening.balance);
  for (const row of expected) {
    running = Math.round((running + Number(row.credit) - Number(row.debit)) * 100) / 100;
    if (balOf.has(row.lid)) assert.equal(balOf.get(row.lid), running, "page balance equals the unpaginated balance");
  }
  const last = await json("GET", "/api/finance/statement?book=operator&party=" + w.a + "&limit=2&offset=4", w.t.admin);
  assert.equal(last.body.rows.at(-1).balance, all.body.closing.balance);
  assert.equal(last.body.rows.at(-1).balance, last.body.closing.balance, "the last page ends on the closing balance");
  assert.equal(p1.body.rows[0].balance, all.body.rows[0].balance);
});

// --- audit ---------------------------------------------------------------------------------------

test("S1-109i a generated statement is audited with its parameters, formats and scope errors are not", { skip }, async () => {
  const w = await world();
  await postEntry({ description: "Marketplace sale A-1", postedAt: D1, lines: [["dmc", w.b, 121, 0], ["dmc", w.a, 0, 110], ["platform_revenue", null, 0, 11]] });
  const before = Number((await pool.query("SELECT count(*)::int AS n FROM audit_logs WHERE action = 'finance.statement.generate'")).rows[0].n);
  assert.equal((await raw("GET", "/api/finance/statement?book=operator&party=" + w.a + "&from=2026-03-01&to=2026-03-31&format=pdf", w.t.admin)).status, 200);
  assert.equal((await raw("GET", "/api/finance/statement?book=operator&party=" + w.a + "&format=csv", w.t.admin)).status, 200);
  assert.equal((await raw("GET", "/api/finance/statement?book=" + w.a + "&format=pdf", w.t.masterB)).status, 404);
  assert.equal((await raw("GET", "/api/finance/statement?from=2026-12-31&to=2026-01-01", w.t.admin)).status, 400);
  const rows = (await pool.query("SELECT actor_id, agency_id, action, entity_type, entity_id, details FROM audit_logs WHERE action = 'finance.statement.generate' ORDER BY id")).rows;
  assert.equal(rows.length, before + 2, "only the two generated statements are audited");
  const [pdf, csv] = rows;
  assert.equal(pdf.action, "finance.statement.generate");
  assert.equal(pdf.entity_type, "finance_statement");
  assert.equal(pdf.entity_id, w.a);
  assert.equal(pdf.agency_id, w.a, "the audit row stays inside the party's tenant scope");
  assert.equal(pdf.details.book, "operator");
  assert.equal(pdf.details.format, "pdf");
  assert.equal(pdf.details.from, "2026-03-01");
  assert.equal(pdf.details.to, "2026-03-31");
  assert.equal(pdf.details.count, 1);
  assert.equal(pdf.details.currency, "EUR");
  assert.equal(csv.details.format, "csv");
  assert.equal(csv.details.from, null, "an open range is recorded as open");
  const admin = (await pool.query("SELECT id FROM users WHERE role = 'system_admin'")).rows[0].id;
  assert.equal(pdf.actor_id, admin);
});
