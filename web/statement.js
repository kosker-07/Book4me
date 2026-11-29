// UI-FIN-ANN (#887) part 1: Finance -> Account statement (spec S1.9, S1-108 / S1-109). API: GET /api/finance/statement of feature/fin-stmt-1-statement
// (query party, book, from, to, currency, format=json|csv|pdf). A DMC picks one of its own sub-agencies, a sub-agency sees only its own statement, the operator picks a party.
// Without the endpoint the screen says "not connected yet"; nothing is invented. The payment monitor of the Finance landing (#880) has no readable contract yet: muted.
import { t, getLanguage } from "./i18n.js";

const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = String(text); if (cls) n.className = cls; return n; };
const field = (label, control) => { const l = make("label"); l.append(make("span", label), control); return l; };
const code = (e) => e?.code || e?.message || "ERROR";
// #1140 review 6: dates day-first like the rest of the line (the same locales as web/date-fields.js: TR 31.12.2026, EN / AR 31/12/2026, RU 31.12.2026)
const LOCALES = { tr: "tr-TR", en: "en-GB", ar: "ar-u-nu-latn", ru: "ru-RU" };
export const dayFirst = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? "")); if (!m) return String(iso ?? "");
  return new Intl.DateTimeFormat(LOCALES[getLanguage()] ?? LOCALES.en, { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))).replace(/[\u200e\u200f\u061c]/g, "");
};
const tr = (prefix, key, fallback) => { const k = prefix + key; const v = t(k); return v === k ? (fallback ?? key) : v; };

export async function statementScreen({ view, api, session, message, download }) {
  const role = session.user?.role;
  const page = make("section", undefined, "stmt-page"); page.dataset.testid = "statement";
  view().append(page);
  const say = (e) => message(tr("stmt.error.", code(e), t("stmt.error.generic")));
  // parties: a DMC its own sub-agencies, the operator every agency, a sub-agency only itself
  let parties = [];
  if (role !== "sub_agency") {
    try {
      const data = await api(role === "master_agency" ? "/api/dmc/subagencies" : "/api/admin/agencies");
      parties = (data.items ?? []).map((a) => ({ id: a.id, name: a.name }));
    } catch { /* the empty state below says so */ }
  }
  const form = make("form", undefined, "pkg-form stmt-form"); form.dataset.testid = "statement-form";
  let party = null;
  if (role !== "sub_agency") {
    party = make("select"); party.dataset.testid = "stmt-party";
    for (const p of parties) { const o = make("option", p.name); o.value = p.id; party.append(o); }
    if (!parties.length) { const o = make("option", t("stmt.noParties")); o.value = ""; party.append(o); }
    form.append(field(t("stmt.party"), party));
  }
  const from = make("input"); from.type = "date"; from.dataset.testid = "stmt-from";
  const to = make("input"); to.type = "date"; to.dataset.testid = "stmt-to";
  const currency = make("input"); currency.type = "text"; currency.maxLength = 3; currency.placeholder = "EUR"; currency.dataset.testid = "stmt-currency";
  currency.pattern = "[A-Za-z]{3}";
  const show = make("button", t("stmt.show"), "primary"); show.type = "submit"; show.dataset.testid = "stmt-show";
  form.append(field(t("stmt.from"), from), field(t("stmt.to"), to), field(t("stmt.currency"), currency), show);
  const out = make("div"); out.dataset.testid = "stmt-result";
  // payment monitor (#880): muted until its contract is merged
  const monitor = make("section", undefined, "card"); monitor.dataset.testid = "stmt-monitor";
  monitor.append(make("h2", t("stmt.monitor")), make("p", t("stmt.monitorSoon"), "crm-note"));
  page.append(form, out, monitor);

  const query = (format) => {
    const q = new URLSearchParams();
    if (party && party.value) q.set("party", party.value);
    if (from.value) q.set("from", from.value);
    if (to.value) q.set("to", to.value);
    if (currency.value.trim()) q.set("currency", currency.value.trim().toUpperCase());
    if (format) q.set("format", format);
    return q;
  };
  form.addEventListener("submit", async (e) => {
    e.preventDefault(); message(""); out.replaceChildren();
    if (party && !party.value) { out.append(make("p", t("stmt.noParties"), "crm-note")); return; }
    // #1140 review 3 (S1-115): the query of the rows on screen is kept; the CSV / PDF use it, not the form as it is at click time
    const shown = query();
    let data;
    try { data = await api("/api/finance/statement?" + shown); }
    catch (err) { if (code(err) === "NOT_FOUND") { out.append(make("p", t("stmt.notFound"), "crm-note")); return; } say(err); out.append(make("p", t("stmt.notConnected"), "crm-note")); return; }
    // UI-STMT-FIX-1 (#1559): an account without a currency yet (empty account) is never formatted with a guessed currency: balances show "—"
    const cur = typeof data.currency === "string" && /^[A-Z]{3}$/.test(data.currency) ? data.currency : null;
    const money = (v) => cur ? new Intl.NumberFormat(undefined, { style: "currency", currency: cur }).format(Number(v)) : "—";
    out.append(make("h2", [data.party?.name, cur].filter(Boolean).join(" · ") || t("nav.statement")));
    const table = make("table", undefined, "list"); const head = make("tr");
    for (const c of ["date", "ref", "description", "debit", "credit", "balance"]) head.append(make("th", t("stmt.col." + c)));
    table.append(head);
    const open = make("tr", undefined, "stmt-opening"); open.dataset.testid = "stmt-opening";
    open.append(make("td", ""), make("td", ""), make("td", t("stmt.opening")), make("td", ""), make("td", ""), make("td", money(data.opening?.balance ?? 0)));
    table.append(open);
    for (const r of data.rows ?? []) {
      const row = make("tr"); row.dataset.testid = "stmt-row";
      row.append(make("td", dayFirst(String(r.date ?? "").slice(0, 10))), make("td", r.ref), make("td", r.description), make("td", r.debit && Number(r.debit) ? money(r.debit) : ""), make("td", r.credit && Number(r.credit) ? money(r.credit) : ""), make("td", money(r.balance)));
      table.append(row);
    }
    const close = make("tr", undefined, "stmt-closing"); close.dataset.testid = "stmt-closing";
    close.append(make("td", ""), make("td", ""), make("td", t("stmt.closing")), make("td", ""), make("td", ""), make("td", money(data.closing?.balance ?? 0)));
    table.append(close);
    const scroll = make("div", undefined, "scroll"); scroll.append(table); out.append(scroll);
    if (!(data.rows ?? []).length) out.append(make("p", t("stmt.noRows"), "crm-note"));
    const bar = make("div", undefined, "stmt-downloads");
    for (const fmt of ["csv", "pdf"]) {
      const b = make("button", t("stmt.download." + fmt), "ghost"); b.type = "button"; b.dataset.testid = "stmt-download-" + fmt;
      b.addEventListener("click", async () => { try { const q = new URLSearchParams(shown); q.set("format", fmt); await download("/api/finance/statement?" + q, "statement-" + (cur || "account") + "." + fmt); } catch (err) { say(err); } });
      bar.append(b);
    }
    out.append(bar);
  });
  if (role === "sub_agency" || parties.length) form.requestSubmit();
}
