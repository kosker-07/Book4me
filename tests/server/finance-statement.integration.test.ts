// S1.9 / S1-108 + S1-109 — account statement (GET /api/finance/statement).
// S1-108: movements and the running balance agree with the ledger, one currency per page,
//         opening = pre-range net, closing = opening + in-range net, reversal cancels to zero.
// S1-109: scope (own book / operator view / foreign book 404), PDF+CSV output and the download audit.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "finance-statement-integration-secret-32";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;

const P = "31d1f000-0000-4000-8000-";
const A = `${P}00000000000a`, B = `${P}00000000000b`, C = `${P}00000000000c`, SUB = `${P}00000000000d`;
const FEB = `${P}00000000e001`, D1 = `${P}00000000e002`, D2 = `${P}00000000e003`, APR = `${P}00000000e004`;
const users = { admin: `${P}000000000010`, bo: `${P}000000000011`, masterB: `${P}000000000012`, subB: `${P}000000000013` };
let t: Record<string, string> = {};

async function request(method: string, p: string, who = "admin") {
  const r = await fetch(base + p, { method, headers: { authorization: "Bearer " + t[who!], "content-type": "application/json", "Idempotency-Key": randomUUID() } });
  const type = r.headers.get("content-type") ?? "";
  return { status: r.status, headers: r.headers, body: type.includes("json") ? await r.json() as any : null, res: r };
}
const get = (p: string, who = "admin") => request("GET", p, who);
const json = async (p: string, who = "admin") => { const r = await get(p, who); return { status: r.status, body: r.body }; };

type Entry = { id: string; date?: string; kind?: string; currency?: string; description?: string | null; reverses?: string | null; book?: string | null;
  lines: { kind?: string; party?: string | null; debit?: number; credit?: number }[] };
const postEntry = async (e: Entry) => {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("INSERT INTO ledger_entries(id, kind, currency, posted_at, description, reverses_id, book_owner_id) VALUES ($1,$2,$3,$4,$5,$6,$7)",
      [e.id, e.kind ?? "booking", e.currency ?? "EUR", e.date ?? "2026-03-01", e.description ?? "", e.reverses ?? null, e.book ?? null]);
    for (const l of e.lines) {
      await c.query("INSERT INTO ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES ($1,$2,$3,$4,$5)",
        [e.id, l.kind ?? "dmc", l.party ?? null, l.debit ?? 0, l.credit ?? 0]);
    }
    await c.query("COMMIT");
  } finally { c.release(); }
};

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
  await pool.query(`TRUNCATE ledger_lines, ledger_entries, audit_logs, users, agencies RESTART IDENTITY CASCADE`);
  for (const [id, type, name, parent, lang] of [
    [A, "master", "Alpha DMC", null, "en"],
    [B, "master", "Beta DMC", null, "en"],
    [C, "master", "Gamma DMC", null, "en"],
    [SUB, "sub", "Beta Sub", B, "tr"]
  ] as const) {
    await pool.query("INSERT INTO agencies(id, type, name, parent_agency_id, document_language) VALUES ($1,$2,$3,$4,$5)", [id, type, name, parent, lang]);
  }
  t = {};
  for (const [key, id, email, role, agency] of [
    ["admin", users.admin, "admin@stmt.test", "system_admin", null],
    ["bo", users.bo, "bo@stmt.test", "back_office", null],
    ["masterB", users.masterB, "beta@stmt.test", "master_agency", B],
    ["subB", users.subB, "sub@stmt.test", "sub_agency", SUB]
  ] as const) {
    await pool.query("INSERT INTO users(id, email, password_hash, role, agency_id) VALUES ($1,$2,$3,$4,$5)", [id, email, hashPassword("integration-password-1"), role, agency]);
    t[key] = issueSession({ sub: id, role, agencyId: agency, ver: 0 }, process.env.SESSION_SECRET!);
  }
  // Alpha owes the operator 50 from February: every page must carry it in as the opening.
  await postEntry({ id: FEB, date: "2026-02-10", kind: "booking",
    lines: [{ party: A, debit: 50 }, { kind: "platform_revenue", credit: 50 }] });
  // March sale: the operator pays Alpha 110, so the balance goes from -50 to +60.
  await postEntry({ id: D1, date: "2026-03-01", description: "Marketplace sale B-1002",
    lines: [{ party: A, credit: 110 }, { kind: "platform_revenue", debit: 110 }] });
  // April is outside the March window and must not change the March closing.
  await postEntry({ id: APR, date: "2026-04-05", lines: [{ party: A, credit: 50 }, { kind: "platform_revenue", debit: 50 }] });
});

test("S1-108a operator statement movements and running balance equal the ledger line by line", { skip }, async () => {
  const { status, body } = await json(`/api/finance/statement?book=operator&party=${A}&from=2026-03-01&to=2026-03-31`);
  assert.equal(status, 200);
  assert.equal(body.book, "operator");
  assert.equal(body.party.id, A);
  assert.equal(body.currency, "EUR");
  assert.equal(body.params.from, "2026-03-01");
  assert.equal(body.opening.balance, "50.00");
  assert.equal(body.closing.balance, "-60.00");
  assert.equal(body.rows.length, 1);
  const ledger = (await pool.query(
    `SELECT e.kind, l.credit::numeric(14,2)::text AS credit FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id
      WHERE e.book_owner_id IS NULL AND l.party_agency_id = $1 AND e.posted_at = '2026-03-01'`, [A])).rows;
  assert.equal(body.rows[0].kind, ledger[0].kind);
  assert.equal(body.rows[0].credit, ledger[0].credit);
  assert.equal(body.rows[0].balance, "-60.00");
});

test("S1-108b range narrows the page; the opening carries everything before it in", { skip }, async () => {
  const ranged = await json(`/api/finance/statement?book=operator&party=${A}&from=2026-03-01&to=2026-03-31`);
  assert.equal(ranged.status, 200);
  assert.equal(ranged.body.opening.balance, "50.00");
  assert.equal(ranged.body.closing.balance, "-60.00");
  const full = await json(`/api/finance/statement?book=operator&party=${A}`);
  assert.equal(full.status, 200);
  assert.equal(full.body.opening.balance, "0.00");
  assert.equal(full.body.closing.balance, "-110.00");
  assert.equal(full.body.rows.length, 3);
});

test("S1-108c reversal cancels the booking line and the balance returns to the opening", { skip }, async () => {
  await postEntry({ id: D2, date: "2026-03-20", kind: "reversal", reverses: D1,
    lines: [{ party: A, debit: 110 }, { kind: "platform_revenue", credit: 110 }] });
  const { status, body } = await json(`/api/finance/statement?book=operator&party=${A}&from=2026-03-01&to=2026-03-31`);
  assert.equal(status, 200);
  assert.equal(body.rows.length, 2);
  assert.equal(body.rows[1].kind, "reversal");
  assert.equal(body.rows[1].reversesId, D1);
  assert.equal(body.rows[0].balance, "-60.00");
  assert.equal(body.rows[1].balance, "50.00");   // back to the February opening
  assert.equal(body.closing.balance, "50.00");
});

test("S1-108d one currency per page; other currencies get their own page", { skip }, async () => {
  await postEntry({ id: `${P}00000000e010`, date: "2026-03-02", currency: "USD",
    lines: [{ party: A, credit: 120 }, { kind: "platform_revenue", debit: 120 }] });
  const eur = await json(`/api/finance/statement?book=operator&party=${A}`);
  assert.equal(eur.status, 200);
  assert.equal(eur.body.currency, "EUR");
  assert.equal(eur.body.closing.balance, "-110.00");
  assert.ok(eur.body.rows.every(r => r.currency === "EUR"));
  const usd = await json(`/api/finance/statement?book=operator&party=${A}&currency=usd`);
  assert.equal(usd.status, 200);
  assert.equal(usd.body.currency, "USD");
  assert.equal(usd.body.rows.length, 1);
  assert.equal(usd.body.closing.balance, "-120.00");
});

test("S1-108e empty period still reports the opening carried in and out unchanged", { skip }, async () => {
  const { status, body } = await json(`/api/finance/statement?book=operator&party=${A}&from=2026-05-01&to=2026-05-31`);
  assert.equal(status, 200);
  assert.deepEqual(body.rows, []);
  assert.equal(body.opening.balance, "-110.00");
  assert.equal(body.closing.balance, "-110.00");
});

test("S1-109a scope: own book 200, another book/party 404 like a missing id, sub reads only itself", { skip }, async () => {
  const own = await json("/api/finance/statement", "masterB");
  assert.equal(own.status, 200);
  assert.equal(own.body.book, B);
  assert.deepEqual(own.body.rows, []);
  const foreignBook = await json(`/api/finance/statement?book=${A}`, "masterB");
  const missingBook = await json(`/api/finance/statement?book=${randomUUID()}`, "masterB");
  assert.equal(foreignBook.status, 404);
  assert.equal(missingBook.status, 404);
  assert.deepEqual(foreignBook.body, missingBook.body);
  const foreignParty = await json(`/api/finance/statement?party=${A}`, "masterB");
  const missingParty = await json(`/api/finance/statement?party=${randomUUID()}`, "masterB");
  assert.equal(foreignParty.status, 404);
  assert.deepEqual(foreignParty.body, missingParty.body);
  assert.equal((await get(`/api/finance/statement?book=${A}&format=pdf`, "masterB")).status, 404);
  // A sub-agency gets its own page in its parent's book, never the parent's whole book.
  const sub = await json("/api/finance/statement", "subB");
  assert.equal(sub.status, 200);
  assert.equal(sub.body.book, B);
  assert.equal(sub.body.party.id, SUB);
  assert.equal((await json(`/api/finance/statement?party=${A}`, "subB")).status, 404);
  assert.equal((await json(`/api/finance/statement?book=operator`, "subB")).status, 404);
  assert.equal((await json(`/api/finance/statement?book=${A}`, "subB")).status, 404);
});

test("S1-109b operator can read a DMC book, a sub account in it and the operator book", { skip }, async () => {
  await postEntry({ id: `${P}00000000e020`, date: "2026-06-01", kind: "booking", book: B,
    lines: [{ kind: "sub", party: SUB, debit: 250 }, { party: B, credit: 250 }] });
  const dmc = await json(`/api/finance/statement?book=${B}&party=${B}`, "admin");
  assert.equal(dmc.status, 200, JSON.stringify(dmc.body));
  assert.equal(dmc.body.book, B);
  assert.equal(dmc.body.party.id, B);
  assert.equal(dmc.body.rows[0].credit, "250.00");
  assert.equal(dmc.body.closing.balance, "-250.00");   // Beta is owed 250
  const sub = await json(`/api/finance/statement?book=${B}&party=${SUB}`, "admin");
  assert.equal(sub.status, 200);
  assert.equal(sub.body.party.type, "sub");
  assert.equal(sub.body.rows[0].debit, "250.00");
  assert.equal(sub.body.closing.balance, "250.00");     // the sub owes its DMC
  assert.equal((await json(`/api/finance/statement?book=${B}&party=${A}`, "admin")).status, 404);
  assert.equal((await json(`/api/finance/statement?book=operator&party=${A}`, "admin")).status, 200);
  // The sub can read the same row on its own page.
  const same = await json(`/api/finance/statement?book=own&party=${SUB}`, "subB");
  assert.equal(same.status, 200);
  assert.equal(same.body.book, B);
  assert.equal(same.body.rows[0].debit, "250.00");
});

test("S1-109c CSV downloads with BOM, CRLF, verbatim ledger amounts and the running balance", { skip }, async () => {
  const r = await request("GET", `/api/finance/statement?book=operator&party=${A}&from=2026-03-01&to=2026-03-31&format=csv`, "admin");
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type") ?? "", /text\/csv/);
  const buf = Buffer.from(await r.res.arrayBuffer());
  assert.deepEqual([...buf.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  const text = buf.subarray(3).toString("utf8");
  assert.match(text, /\r\n/);
  const lines = text.split("\r\n");
  assert.equal(lines[0], "Date,Reference,Description,Kind,Debit,Credit,Balance,Currency");
  const data = lines.slice(1).filter(Boolean);
  assert.equal(data.length, 3);                            // opening, the March sale, closing
  assert.equal(data[0], ",,Opening balance,,,,50.00,EUR");
  assert.equal(data[1], "2026-03-01,,Marketplace sale B-1002,booking,0.00,110.00,-60.00,EUR");
  assert.equal(data[2], ",,Closing balance,,,,-60.00,EUR");
});

test("S1-109d CSV stays parseable: quoted descriptions, dot decimals, no formula cells", { skip }, async () => {
  await postEntry({ id: `${P}00000000e030`, date: "2026-03-10", description: 'Sale "Alpha, Beta"; ref 7',
    lines: [{ party: A, credit: 1234.5 }, { kind: "platform_revenue", debit: 1234.5 }] });
  const r = await request("GET", `/api/finance/statement?book=operator&party=${A}&from=2026-03-10&to=2026-03-10&format=csv`, "admin");
  const text = Buffer.from(await r.res.arrayBuffer()).subarray(3).toString("utf8");
  const data = text.split("\r\n").slice(1).filter(Boolean);
  assert.equal(data[1], `2026-03-10,,"Sale ""Alpha, Beta""; ref 7",booking,0.00,1234.50,-1294.50,EUR`);
});

test("S1-109e PDF statement prints the party, the amounts and BED4BOOK as the seller", { skip }, async () => {
  const r = await request("GET", `/api/finance/statement?book=operator&party=${A}&format=pdf`, "admin");
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type") ?? "", /application\/pdf/);
  assert.match(r.headers.get("content-disposition") ?? "", /attachment; filename="statement-Alpha-DMC-EUR\.pdf"/);
  const buf = Buffer.from(await r.res.arrayBuffer());
  assert.equal(buf.subarray(0, 4).toString(), "%PDF");
  assert.ok(buf.length > 4000);
  const { pdfText } = await import("../helpers/pdf-text");
  const text = await pdfText(buf);
  for (const needle of ["Alpha DMC", "EUR", "BED4BOOK", "Opening balance", "Closing balance", "110.00"]) {
    assert.ok(text.includes(needle), `PDF text is missing ${needle}: ${text.slice(0, 400)}`);
  }
});

test("S1-109f PDF follows the party document language", { skip }, async () => {
  const r = await request("GET", `/api/finance/statement?book=operator&party=${A}&format=pdf`, "admin");
  const { pdfText } = await import("../helpers/pdf-text");
  await pool.query("UPDATE agencies SET document_language = 'tr' WHERE id = $1", [A]);
  const tr = await request("GET", `/api/finance/statement?book=operator&party=${A}&format=pdf`, "admin");
  const enText = await pdfText(Buffer.from(await r.res.arrayBuffer()));
  const trText = await pdfText(Buffer.from(await tr.res.arrayBuffer()));
  assert.ok(enText.includes("Opening balance"));
  assert.ok(trText.includes("Açılış bakiyesi"), trText.slice(0, 300));
  assert.ok(trText.includes("Kapanış bakiyesi"));
});

test("S1-109g parameter validation: 400 in the API error shape, a foreign party 404", { skip }, async () => {
  const ok = [
    `/api/finance/statement?book=operator&party=${A}&currency=EUR`,
    `/api/finance/statement?book=operator&party=${A}&currency=usd&format=json`,
    `/api/finance/statement?book=operator&party=${A}&from=2000-01-01`,
    `/api/finance/statement?book=operator&party=${A}&to=2099-12-31`
  ];
  for (const p of ok) assert.equal((await json(p, "admin")).status, 200, p);
  const bad: [string, string][] = [
    [`/api/finance/statement?book=operator&party=${A}&from=2026-03-31&to=2026-03-01`, "INVALID_DATE_RANGE"],
    [`/api/finance/statement?book=operator&party=${A}&from=2026-02-30`, "INVALID_DATE_RANGE"],
    [`/api/finance/statement?book=operator&party=${A}&to=not-a-date`, "INVALID_DATE_RANGE"],
    [`/api/finance/statement?book=operator&party=${A}&currency=EURR`, "INVALID_CURRENCY"],
    [`/api/finance/statement?book=operator&party=${A}&currency=%27`, "INVALID_CURRENCY"],
    [`/api/finance/statement?book=operator&party=${A}&format=xml`, "INVALID_FORMAT"],
    [`/api/finance/statement?book=not-a-uuid&party=${A}`, "VALIDATION_FAILED"],
    [`/api/finance/statement?book=operator&party=not-a-uuid`, "VALIDATION_FAILED"]
  ];
  for (const [p, code] of bad) {
    const { status, body } = await json(p, "admin");
    assert.equal(status, 400, p);
    assert.equal(body.error, code, p);
  }
  assert.equal((await json("/api/finance/statement", "admin")).status, 400);      // a platform caller needs ?party
  assert.equal((await json(`/api/finance/statement?book=operator&party=${randomUUID()}`, "admin")).status, 404);
  assert.equal((await json(`/api/finance/statement?book=operator&party=${C}`, "admin")).status, 404);
});

test("S1-109h downloads are audited; a refused statement writes no audit row", { skip }, async () => {
  const before = await pool.query("SELECT count(*)::int AS n FROM audit_logs WHERE action = 'finance.statement_downloaded'");
  assert.equal(before.rows[0].n, 0);
  assert.equal((await get(`/api/finance/statement?book=operator&party=${A}&format=pdf`, "admin")).status, 200);
  assert.equal((await get(`/api/finance/statement?book=operator&party=${A}&format=csv`, "admin")).status, 200);
  assert.equal((await get(`/api/finance/statement?book=operator&party=${A}&from=2026-09-01&to=2026-09-30`, "masterB")).status, 404);
  assert.equal((await get(`/api/finance/statement?book=operator&party=${A}&from=2026-09-31`, "admin")).status, 400);
  const rows = (await pool.query(`SELECT actor_id, agency_id, action, entity_type, entity_id, after FROM audit_logs
     WHERE action = 'finance.statement_downloaded' ORDER BY id`)).rows;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].actor_id, users.admin);
  assert.equal(rows[0].agency_id, null);
  assert.equal(rows[0].entity_type, "agency");
  assert.equal(rows[0].entity_id, A);
  assert.equal(rows[0].after.format, "pdf");
  assert.equal(rows[1].after.format, "csv");
  assert.equal(rows[0].after.book, "operator");
  assert.equal(rows[0].after.movements, 3);
  assert.equal(rows[0].after.currency, "EUR");
});

// ---------------------------------------------------------------- review fixes (PR #1093 REJECTED @ 2c5be84c)
// S1-108: the running balance must match the ledger exactly, in the currency's own minor units.
test("S1-108k KWD keeps three decimals on the opening, every movement and the closing", { skip }, async () => {
  await postEntry({ id: `${P}00000000e040`, date: "2026-02-01", currency: "KWD",
    lines: [{ party: B, debit: 1.005 }, { kind: "platform_revenue", credit: 1.005 }] });
  await postEntry({ id: `${P}00000000e041`, date: "2026-03-02", currency: "KWD",
    lines: [{ party: B, credit: 0.25 }, { kind: "platform_revenue", debit: 0.25 }] });
  await postEntry({ id: `${P}00000000e042`, date: "2026-03-03", currency: "KWD",
    lines: [{ party: B, credit: 0.5 }, { kind: "platform_revenue", debit: 0.5 }] });
  await postEntry({ id: `${P}00000000e043`, date: "2026-03-04", currency: "KWD",
    lines: [{ party: B, credit: 0.255 }, { kind: "platform_revenue", debit: 0.255 }] });
  const { status, body } = await json(`/api/finance/statement?book=operator&party=${B}&currency=KWD&from=2026-03-01&to=2026-03-31`);
  assert.equal(status, 200);
  assert.equal(body.currency, "KWD");
  assert.equal(body.opening.balance, "1.005");
  assert.equal(body.rows.length, 3);
  assert.equal(body.rows[0].debit, "0.000");
  assert.equal(body.rows[0].credit, "0.250");
  assert.deepEqual(body.rows.map((r: any) => r.balance), ["0.755", "0.255", "0.000"]);
  assert.equal(body.closing.balance, "0.000");
  const ledger = (await pool.query(
    `SELECT round(sum(l.debit) - sum(l.credit), 3)::text AS balance FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id
      WHERE e.currency = 'KWD' AND l.party_agency_id = $1 AND e.posted_at < '2026-04-01'`, [B])).rows;
  assert.equal(ledger[0].balance, body.closing.balance);
});

test("S1-108l a reversal returns the page to its opening in EUR, KWD and JPY", { skip }, async () => {
  for (const [currency, amount, opening] of [["EUR", 110, "110.00"], ["KWD", 110.25, "110.250"], ["JPY", 1100, "1100"]] as const) {
    await pool.query("TRUNCATE ledger_lines, ledger_entries RESTART IDENTITY CASCADE");
    const pre = `${P}00000000${currency === "EUR" ? "e050" : currency === "KWD" ? "e051" : "e052"}`;
    const credit = `${P}00000000${currency === "EUR" ? "e060" : currency === "KWD" ? "e061" : "e062"}`;
    const back = `${P}00000000${currency === "EUR" ? "e070" : currency === "KWD" ? "e071" : "e072"}`;
    await postEntry({ id: pre, date: "2026-02-01", currency, lines: [{ party: C, debit: amount }, { kind: "platform_revenue", credit: amount }] });
    await postEntry({ id: credit, date: "2026-03-02", currency, lines: [{ party: C, credit: amount }, { kind: "platform_revenue", debit: amount }] });
    await postEntry({ id: back, date: "2026-03-20", currency, kind: "reversal", reverses: credit,
      lines: [{ party: C, debit: amount }, { kind: "platform_revenue", credit: amount }] });
    const { status, body } = await json(`/api/finance/statement?book=operator&party=${C}&currency=${currency}&from=2026-03-01&to=2026-03-31`);
    assert.equal(status, 200, currency);
    assert.equal(body.opening.balance, opening, currency);
    assert.equal(body.rows.length, 2, currency);
    assert.equal(body.rows[0].balance, currency === "JPY" ? "0" : currency === "KWD" ? "0.000" : "0.00", currency);
    assert.equal(body.rows[1].balance, opening, currency);
    assert.equal(body.closing.balance, opening, currency);
  }
});

test("S1-108n sub-unit lines reconcile: the closing equals the last running balance, on the last page too", { skip }, async () => {
  // Three 0.005 EUR lines: each entry rounds to 0.01, so opening 0.03 and closing 0.06.
  // Rounding the raw sums once instead gives 0.02 / 0.04 and the page stops reconciling (S1-108).
  for (const d of ["1", "2", "3"]) {
    await postEntry({ id: `${P}00000000e09${d}`, date: `2026-02-0${d}`, currency: "EUR",
      lines: [{ party: C, debit: 0.005 }, { kind: "platform_revenue", credit: 0.005 }] });
    await postEntry({ id: `${P}00000000e0a${d}`, date: `2026-03-0${d}`, currency: "EUR",
      lines: [{ party: C, debit: 0.005 }, { kind: "platform_revenue", credit: 0.005 }] });
  }
  const { status, body } = await json(`/api/finance/statement?book=operator&party=${C}&currency=EUR&from=2026-03-01&to=2026-03-31`);
  assert.equal(status, 200);
  assert.equal(body.opening.balance, "0.03");
  assert.deepEqual(body.rows.map((r: any) => r.balance), ["0.04", "0.05", "0.06"]);
  assert.equal(body.closing.balance, body.rows[body.rows.length - 1].balance);
  assert.equal(body.closing.balance, "0.06");

  const last = await json(`/api/finance/statement?book=operator&party=${C}&currency=EUR&from=2026-03-01&to=2026-03-31&limit=2&offset=2`);
  assert.equal(last.status, 200);
  assert.equal(last.body.rows.length, 1);
  assert.equal(last.body.rows[0].balance, last.body.closing.balance);
  assert.equal(last.body.closing.balance, "0.06");
});

test("S1-108m a JPY page prints whole yen and never invents decimals", { skip }, async () => {
  await postEntry({ id: `${P}00000000e080`, date: "2026-02-01", currency: "JPY",
    lines: [{ party: C, debit: 1100 }, { kind: "platform_revenue", credit: 1100 }] });
  await postEntry({ id: `${P}00000000e081`, date: "2026-03-02", currency: "JPY",
    lines: [{ party: C, credit: 300 }, { kind: "platform_revenue", debit: 300 }] });
  await postEntry({ id: `${P}00000000e082`, date: "2026-03-05", currency: "JPY",
    lines: [{ party: C, debit: 1250 }, { kind: "platform_revenue", credit: 1250 }] });
  const { status, body } = await json(`/api/finance/statement?book=operator&party=${C}&currency=JPY&from=2026-03-01&to=2026-03-31`);
  assert.equal(status, 200);
  assert.equal(body.opening.balance, "1100");
  assert.deepEqual(body.rows.map((r: any) => [r.debit, r.credit, r.balance]), [["0", "300", "800"], ["1250", "0", "2050"]]);
  assert.equal(body.closing.balance, "2050");
});

// S1-109: scope, paging and output.
test("S1-109i the default currency is the one that moved in the period, not the alphabetically first", { skip }, async () => {
  await postEntry({ id: `${P}00000000e090`, date: "2026-01-10", currency: "EUR",
    lines: [{ party: C, credit: 5 }, { kind: "platform_revenue", debit: 5 }] });
  await postEntry({ id: `${P}00000000e091`, date: "2026-03-05", currency: "USD",
    lines: [{ party: C, credit: 7 }, { kind: "platform_revenue", debit: 7 }] });
  const { status, body } = await json(`/api/finance/statement?book=operator&party=${C}&from=2026-03-01&to=2026-03-31`);
  assert.equal(status, 200);
  assert.equal(body.currency, "USD");
  assert.equal(body.rows.length, 1);
  assert.equal(body.closing.balance, "-7.00");
});

test("S1-109j paging is explicit, the closing covers the whole period and downloads refuse a partial set", { skip }, async () => {
  for (const [i, amount] of [10, 20, 30].entries()) {
    await postEntry({ id: `${P}00000000e0${9}${i}`, date: `2026-03-0${i + 1}`, currency: "EUR",
      lines: [{ party: C, credit: amount }, { kind: "platform_revenue", debit: amount }] });
  }
  const first = await json(`/api/finance/statement?book=operator&party=${C}&from=2026-03-01&to=2026-03-31&limit=2`);
  assert.equal(first.status, 200);
  assert.equal(first.body.rows.length, 2);
  assert.equal(first.body.meta.total, 3);
  assert.equal(first.body.meta.count, 2);
  assert.equal(first.body.meta.truncated, true);
  assert.equal(first.body.meta.next, "2");
  assert.equal(first.body.rows[1].balance, "-30.00");
  assert.equal(first.body.closing.balance, "-60.00");         // the whole period, not the page
  const second = await json(`/api/finance/statement?book=operator&party=${C}&from=2026-03-01&to=2026-03-31&limit=2&offset=2`);
  assert.equal(second.status, 200);
  assert.equal(second.body.rows.length, 1);
  assert.equal(second.body.rows[0].balance, "-60.00");        // running balance continues across pages
  assert.equal(second.body.meta.truncated, false);
  assert.equal(second.body.meta.next, null);
  assert.equal(second.body.closing.balance, "-60.00");
  const full = await json(`/api/finance/statement?book=operator&party=${C}&from=2026-03-01&to=2026-03-31`);
  assert.equal(full.body.rows.length, 3);
  assert.equal(full.body.meta.truncated, false);
  const capped = await get(`/api/finance/statement?book=operator&party=${C}&from=2026-03-01&to=2026-03-31&limit=2&format=csv`, "admin");
  assert.equal(capped.status, 422);
  assert.equal(capped.body!.error, "STATEMENT_TOO_LARGE");
  assert.equal(capped.body!.total, 3);
  for (const p of ["limit=0", "limit=5001", "limit=abc", "offset=-1"]) {
    const r = await json(`/api/finance/statement?book=operator&party=${C}&${p}`);
    assert.equal(r.status, 400, p);
    assert.equal(r.body.error, "VALIDATION_FAILED", p);
  }
});

test("S1-109k a DMC reads its own account in the operator book, never another party's", { skip }, async () => {
  await postEntry({ id: `${P}00000000e0a0`, date: "2026-02-01",
    lines: [{ party: B, debit: 50 }, { kind: "platform_revenue", credit: 50 }] });
  const own = await json("/api/finance/statement?book=operator&from=2026-03-01&to=2026-03-31", "masterB");
  assert.equal(own.status, 200);
  assert.equal(own.body.book, "operator");
  assert.equal(own.body.party.id, B);
  assert.equal(own.body.opening.balance, "50.00");
  assert.equal((await json(`/api/finance/statement?book=operator&party=${B}`, "masterB")).status, 200);
  const foreign = await json(`/api/finance/statement?book=operator&party=${A}`, "masterB");
  const missing = await json(`/api/finance/statement?book=operator&party=${randomUUID()}`, "masterB");
  assert.equal(foreign.status, 404);
  assert.deepEqual(foreign.body, missing.body);
  assert.equal((await json("/api/finance/statement?book=operator&party=not-a-uuid", "masterB")).status, 400);
});

test("S1-109l PDF columns stay inside the A4 content box, KWD prints three decimals and no amount is cut", { skip }, async () => {
  const { STATEMENT_PDF_COLUMNS } = await import("../../server/statement");
  assert.ok(STATEMENT_PDF_COLUMNS.length >= 6);
  for (const c of STATEMENT_PDF_COLUMNS) {
    assert.ok(c.x >= 50, `${c.key} starts before the left margin`);
    assert.ok(c.x + c.w <= 545.28, `${c.key} ends at ${c.x + c.w} pt, past the 545.28 pt content box`);
  }
  await postEntry({ id: `${P}00000000e0b0`, date: "2026-02-01", currency: "KWD",
    lines: [{ party: B, debit: 1.005 }, { kind: "platform_revenue", credit: 1.005 }] });
  // A nine-digit balance in bold (opening/closing) and in a row: an amount is never shortened with an ellipsis.
  await postEntry({ id: `${P}00000000e0b1`, date: "2026-02-02", currency: "KWD",
    lines: [{ party: B, debit: 123456789.123 }, { kind: "platform_revenue", credit: 123456789.123 }] });
  await postEntry({ id: `${P}00000000e0b2`, date: "2026-03-02", currency: "KWD",
    lines: [{ party: B, debit: 0.001 }, { kind: "platform_revenue", credit: 0.001 }] });
  const r = await request("GET", `/api/finance/statement?book=operator&party=${B}&currency=KWD&format=pdf&from=2026-03-01&to=2026-03-31`, "admin");
  assert.equal(r.status, 200);
  const { pdfText } = await import("../helpers/pdf-text");
  const text = await pdfText(Buffer.from(await r.res.arrayBuffer()));
  // 1.005 + 123456789.123 carried in as the (bold) opening, then one 0.001 row.
  for (const needle of ["123456790.128", "123456790.129", "KWD", "Beta", "Opening balance", "Closing balance"]) {
    assert.ok(text.includes(needle), `PDF text is missing ${needle}: ${text.slice(0, 400)}`);
  }
  assert.ok(!/\d…/.test(text), "a money amount was shortened with an ellipsis");
});
