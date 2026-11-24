// RR-S1-10 — decision register consistency: the closed owner decisions of 11 November 2026
// must stay identical in the RateRelay technical spec and in DMC panel § S1.13, and the
// RR gap register (docs/analysis/RR_gap.md, PR #557) must list the same set when present.
// Docs only: no database, no server import.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const RR_SPEC = "docs/BED4BOOK_Rebooking_RateRelay_Teknik_Sartname.md";
// The issue names "the S1.13 section of the project spec"; today S1.13 is published in the DMC panel
// appendix. Accept either home so the check follows the doc wherever the lead moves it.
const S113_HOMES = ["docs/BED4BOOK_Proje_Sartnamesi.md", "docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md"];
const RR_GAP = "docs/analysis/RR_gap.md";

/** Removes emphasis markers and folds all whitespace so phrases survive line wrapping and bold text. */
const flatten = (s: string) => s.replace(/\*/g, "").replace(/\s+/g, " ");

function slice(text: string, start: RegExp, end: RegExp): string {
  const m = start.exec(text);
  assert.ok(m, `missing section heading ${start}`);
  const rest = text.slice(m.index + m[0].length);
  const e = end.exec(rest);
  return flatten(e ? rest.slice(0, e.index) : rest);
}

const rrClosed = () => slice(readFileSync(RR_SPEC, "utf8"), /## Owner decisions/, /## Open decisions/);

/** Every doc that publishes an S1.13 section, as [label, section-text] pairs. */
function s113(): Array<[string, string]> {
  const found: Array<[string, string]> = [];
  for (const doc of S113_HOMES) {
    if (!existsSync(doc)) continue;
    const tree = readFileSync(doc, "utf8");
    if (!/^## S1\.13/m.test(tree)) continue;
    found.push([doc, slice(tree, /## S1\.13/, /\n## (?!S1\.13)/)]);
  }
  assert.ok(found.length > 0, "no spec publishes an S1.13 section");
  return found;
}

type Decision = { name: string; rr: RegExp; panel: RegExp };

const DECISIONS: Decision[] = [
  { name: "USD 10 eligibility against current cost and best bid", rr: /USD 10 \(or FX equivalent\)/i, panel: /en az 10 USD veya kur eşdeğeri/i },
  { name: "equal bids rejected, no tie-break", rr: /Equal bids are not accepted/i, panel: /eşit teklifler kabul edilmez/i },
  { name: "submitted bid immutable, operator-only intervention", rr: /cannot be modified or withdrawn[\s\S]*Only the operator may intervene/i, panel: /geri çekilemez\/değiştirilemez; yalnız operatör müdahale edebilir/i },
  { name: "participant anonymity on every surface", rr: /Never expose source agency[\s\S]*notifications/i, panel: /kaynak acenteyi[\s\S]*göremez/i },
  { name: "revenue 50/50 DMC-operator, 100% operator-initiated", rr: /50% DMC \/ 50% operator[\s\S]*100% operator/i, panel: /%50\/%50[\s\S]*%100 operatör/i },
  { name: "buyer-facing records unchanged", rr: /sale price, booking number and voucher remain unchanged/i, panel: /satış fiyatı, rezervasyon numarası ve voucher değişmez/i },
  { name: "benchmark is a later phase, same hotel, per-DMC enable", rr: /same hotel only[\s\S]*own rank and the best price[\s\S]*Disabled by default per DMC/i, panel: /sadece aynı otel karşılaştırılır[\s\S]*kendi sırasını ve en iyi fiyatı[\s\S]*DMC bazında etkinleştirir/i },
  { name: "price change live within one hour", rr: /go live within one hour/i, panel: /en geç 1 saat içinde canlıya yansır/i },
  { name: "same-hotel reservations group automatically", rr: /same-hotel reservations group automatically/i, panel: /aynı otel rezervasyonları otomatik gruplanır/i },
  { name: "reminders are e-mail only", rr: /reminders are email-only/i, panel: /hatırlatmalar yalnız e-posta ile gönderilir/i },
];

const FORBIDDEN: Array<{ name: string; re: RegExp }> = [
  { name: "equal bids accepted", re: /equal bids? (?:are|is) (?:accepted|valid)/i },
  { name: "equal bids accepted (TR)", re: /eşit teklifler kabul edilir/ },
  { name: "bid can be modified or withdrawn", re: /bids? (?:can|may) be (?:modified|withdrawn)/i },
  { name: "bid can be modified (TR)", re: /teklif(?:ler)? değiştirilebilir/ },
  { name: "revenue attributed to DMC", re: /100%\s*DMC|%\s*100\s*DMC/i },
  { name: "50/50 split reversed", re: /50%\s*operator\s*\/\s*50%\s*DMC|%50\s*operatör\s*\/\s*%50\s*DMC/i },
  { name: "reminders by SMS", re: /reminders?[^.]{0,60}\bSMS\b|hatırlatmalar[^.]{0,60}SMS/i },
];

const pct = (s: string) => [...s.matchAll(/(\d{1,3})\s*%|%\s*(\d{1,3})/g)].map(m => Number(m[1] ?? m[2]));
const usd = (s: string) => [...s.matchAll(/(?:USD\s*(\d+)|(\d+)\s*USD)/gi)].map(m => Number(m[1] ?? m[2]));
const unique = (xs: number[]) => [...new Set(xs)].sort((a, b) => a - b);

test("RR-S1-10 (a) both specs state every closed owner decision", () => {
  const rr = rrClosed();
  for (const d of DECISIONS) assert.match(rr, d.rr, `RR spec misses closed decision: ${d.name}`);
  for (const [doc, text] of s113())
    for (const d of DECISIONS) assert.match(text, d.panel, `${doc} § S1.13 misses closed decision: ${d.name}`);
});

test("RR-S1-10 (b) thresholds and revenue shares agree numerically", () => {
  const rr = rrClosed();
  assert.deepEqual(unique(pct(rr)), [50, 100], "RR spec revenue shares must be 50/50 and 100");
  assert.ok(usd(rr).length > 0, "RR spec must name the USD threshold");
  assert.deepEqual(unique(usd(rr)), [10], "RR spec threshold must stay USD 10");
  for (const [doc, text] of s113()) {
    assert.deepEqual(unique(pct(text)), [50, 100], `${doc} revenue shares must be 50/50 and 100`);
    assert.ok(usd(text).length > 0, `${doc} must name the USD threshold`);
    assert.deepEqual(unique(usd(text)), [10], `${doc} threshold must stay USD 10`);
  }
});

test("RR-S1-10 (c) neither spec reopens a closed decision", () => {
  for (const [doc, text] of [["RR spec", rrClosed()] as Array<[string, string]>, ...s113()]) {
    for (const f of FORBIDDEN) assert.doesNotMatch(text, f.re, `${doc} reopened a closed decision: ${f.name}`);
  }
});

test("S1-142 the register reads documentation only, never product code or a database", () => {
  const own = readFileSync("tests/server/rr9-decision-register.test.ts", "utf8");
  const bare = [...own.matchAll(/^import\s[^;]*?from\s+"([^"]+)"/gm)].map(m => m[1]).filter(s => !s.startsWith("node:"));
  assert.deepEqual(bare, [], "RR-S1-10 must import node builtins only");
});

test("RR-S1-10 (d) the RR gap register lists the same closed set when present", () => {
  if (!existsSync(RR_GAP)) return;
  const row = readFileSync(RR_GAP, "utf8").split("\n").find(l => l.trimStart().startsWith("| RR-S1-10"));
  assert.ok(row, "RR_gap.md must keep its RR-S1-10 row");
  for (const re of [/USD 10/i, /immutab/i, /anonym/i, /50\/50/i, /100%/, /buyer continuity/i, /benchmark/i, /same-hotel/i, /e-mail-only/i])
    assert.match(row!, re, `RR gap RR-S1-10 row misses ${re}`);
  assert.match(row!, /no contradiction/i);
});
