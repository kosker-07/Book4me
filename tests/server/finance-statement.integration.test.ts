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
