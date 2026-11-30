// UI-MODPRICE (#1188 part 2, S1-054/055): operator Management -> module prices. Package x module matrix with price type, monthly amount, success fee %, currency,
// and the per-DMC override. Built on the lead's API contract (#1187): GET /api/admin/packages adds `modulePrices`; PUT /api/admin/packages/:id/module-prices;
// GET|PUT /api/admin/agencies/:id/module-prices ({ module, priceType: null } removes an override). Money is a string. system_admin only: a DMC sees nothing of this.
// No price is written here: every value comes from or goes to the API; "free" is shown as "free for now".
import { t } from "./i18n.js";

const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = String(text); if (cls) n.className = cls; return n; };
const select = (options, testid) => { const s = make("select"); if (testid) s.dataset.testid = testid; for (const [v, label] of options) { const o = make("option", label); o.value = v; s.append(o); } return s; };
const num = (testid, step) => { const i = make("input"); i.type = "number"; i.min = "0"; i.step = step; i.dataset.testid = testid; return i; };
const code = (e) => e?.code || e?.message || "ERROR";
const tr = (key, fallback) => { const v = t(key); return v === key ? fallback : v; };
const errorText = (e) => tr("mp.error." + code(e), t("mp.error.generic"));
export const PRICE_TYPES = ["free", "monthly", "success_fee", "monthly_plus_success_fee"];
const hasMonthly = (type) => type === "monthly" || type === "monthly_plus_success_fee";
const hasFee = (type) => type === "success_fee" || type === "monthly_plus_success_fee";
const moduleLabel = (m) => tr("mp.module." + m, m);

// one editable price row: module | type | monthly | success fee % | currency (| effective). `inherit` adds a "same as package" choice for the DMC override.
function priceRow(module, price, { inherit = false, effective = null, testPrefix }) {
  const tr_ = make("tr"); tr_.dataset.testid = `${testPrefix}-row-${module}`;
  const type = select([...(inherit ? [["", t("mp.inherit")]] : []), ...PRICE_TYPES.map((x) => [x, t("mp.type." + x)])], `${testPrefix}-type-${module}`);
  const monthly = num(`${testPrefix}-monthly-${module}`, "0.01"), fee = num(`${testPrefix}-fee-${module}`, "0.01"); fee.max = "100";
  const currency = make("input"); currency.maxLength = 3; currency.dataset.testid = `${testPrefix}-currency-${module}`; currency.placeholder = "EUR";
  const state = make("span", undefined, "mp-free");
  const sync = () => {
    monthly.disabled = !hasMonthly(type.value); fee.disabled = !hasFee(type.value); currency.disabled = !hasMonthly(type.value);
    if (monthly.disabled) monthly.value = ""; if (fee.disabled) fee.value = ""; if (currency.disabled) currency.value = "";
    state.textContent = type.value === "free" ? t("mp.freeNow") : "";
  };
  type.value = price?.priceType ?? (inherit ? "" : "free");
  monthly.value = price?.monthlyAmount ?? ""; fee.value = price?.successFeePct ?? ""; currency.value = price?.currency ?? "";
  type.addEventListener("change", sync); sync();
  const cell = (node) => { const td = make("td"); td.append(node); return td; };
  tr_.append(cell(make("strong", moduleLabel(module))), cell(type), cell(monthly), cell(fee), cell(currency), cell(state));
  if (effective !== null) tr_.append(cell(make("span", effective ? describe(effective) : "—", "mp-effective")));
  // read back as a Price for the PUT
  tr_.read = () => type.value === "" ? { module, priceType: null }
    : { module, priceType: type.value, monthlyAmount: hasMonthly(type.value) && monthly.value !== "" ? monthly.value : null, successFeePct: hasFee(type.value) && fee.value !== "" ? fee.value : null, currency: hasMonthly(type.value) && currency.value ? currency.value.toUpperCase() : null };
  return tr_;
}
function describe(p) {
  if (!p) return "—";
  const parts = [t("mp.type." + p.priceType)];
  if (p.monthlyAmount) parts.push(`${p.monthlyAmount} ${p.currency ?? ""}`.trim() + " / " + t("mp.month"));
  if (p.successFeePct) parts.push(p.successFeePct + "%");
  return parts.join(" · ");
}
const headRow = (extra) => { const tr_ = make("tr"); for (const k of ["module", "type", "monthly", "fee", "currency", "state", ...(extra ? ["effective"] : [])]) tr_.append(make("th", t("mp.col." + k))); return tr_; };

export async function moduleMatrix({ view, api, message, go }) {
  const page = make("section", undefined, "mp-page card"); page.dataset.testid = "module-prices";
  page.append(make("h2", t("mp.title")), make("p", t("mp.intro"), "crm-note"));
  view().append(page);
  const say = (e) => message(errorText(e));
  let packages = [];
  try { packages = (await api("/api/admin/packages")).items ?? []; }
  catch (e) { page.append(make("p", errorText(e), "crm-note")); return; }
  const priced = packages.some((p) => p.modulePrices && typeof p.modulePrices === "object");
  if (!packages.length) { page.append(make("p", t("mp.noPackages"), "crm-note")); return; }
  if (!priced) { const n = make("p", t("mp.notConnected"), "crm-note"); n.dataset.testid = "mp-not-connected"; page.append(n); }
  const modulesOf = (pkg) => [...new Set([...Object.keys(pkg.modules ?? {}), ...Object.keys(pkg.modulePrices ?? {})])].sort();
  const auditLink = (id) => { const row = make("p", undefined, "mp-audit"); row.dataset.testid = "mp-audit"; const b = make("button", t("mp.auditLink").replace("{id}", id)); b.type = "button"; b.className = "ghost"; b.addEventListener("click", () => go("audit-log")); row.append(b); return row; };

  // ---------- package matrix ----------
  const pkgSel = select(packages.map((p) => [p.id, p.name]), "mp-package");
  const pkgBox = make("div", undefined, "mp-box"); pkgBox.dataset.testid = "mp-package-box";
  const drawPackage = () => {
    pkgBox.replaceChildren();
    const pkg = packages.find((p) => p.id === pkgSel.value); if (!pkg) return;
    const table = make("table", undefined, "list"); table.append(headRow(false));
    const rows = modulesOf(pkg).map((m) => { const r = priceRow(m, pkg.modulePrices?.[m] ?? null, { testPrefix: "mp" }); const enabled = pkg.modules?.[m]; if (enabled === false) r.classList.add("mp-off"); table.append(r); return r; });
    const wrap = make("div", undefined, "mp-scroll"); wrap.append(table);
    const save = make("button", t("mp.save")); save.type = "button"; save.className = "primary"; save.dataset.testid = "mp-save"; save.disabled = !priced;
    save.addEventListener("click", async () => {
      try {
        const out = await api("/api/admin/packages/" + encodeURIComponent(pkg.id) + "/module-prices", { method: "PUT", body: { prices: rows.map((r) => r.read()) } });
        pkg.modulePrices = Object.fromEntries((out.prices ?? []).map((p) => [p.module, p])); message(t("mp.saved")); drawPackage();
        if (out.auditId) pkgBox.append(auditLink(out.auditId));
      } catch (e) { say(e); }
    });
    pkgBox.append(wrap, save);
  };
  pkgSel.addEventListener("change", drawPackage);
  const pkgLabel = make("label"); pkgLabel.append(make("span", t("mp.package")), pkgSel);
  page.append(make("h3", t("mp.byPackage")), pkgLabel, pkgBox); drawPackage();

  // ---------- per-DMC override ----------
  const dmcBox = make("div", undefined, "mp-box"); dmcBox.dataset.testid = "mp-dmc-box";
  page.append(make("h3", t("mp.byDmc")));
  let dmcs = [];
  try { dmcs = ((await api("/api/admin/agencies")).items ?? []).filter((a) => a.type === "master"); } catch { /* the list is optional here */ }
  if (!dmcs.length) { page.append(make("p", t("mp.noDmc"), "crm-note")); return; }
  const dmcSel = select(dmcs.map((a) => [a.id, a.name]), "mp-dmc");
  const dmcLabel = make("label"); dmcLabel.append(make("span", t("mp.dmc")), dmcSel);
  const drawDmc = async () => {
    dmcBox.replaceChildren(make("p", t("mp.loading"), "crm-note"));
    let data;
    try { data = await api("/api/admin/agencies/" + encodeURIComponent(dmcSel.value) + "/module-prices"); }
    catch (e) { dmcBox.replaceChildren(make("p", e?.status === 404 ? t("mp.notConnected") : errorText(e), "crm-note")); return; }
    const overrides = new Map((data.prices ?? []).map((p) => [p.module, p])), effective = new Map((data.effective ?? []).map((p) => [p.module, p]));
    const pkg = packages.find((p) => p.id === data.packageId) ?? packages[0];
    const mods = [...new Set([...modulesOf(pkg), ...overrides.keys(), ...effective.keys()])].sort();
    const table = make("table", undefined, "list"); table.append(headRow(true));
    const rows = mods.map((m) => { const r = priceRow(m, overrides.get(m) ?? null, { inherit: true, effective: effective.get(m) ?? null, testPrefix: "mpd" }); table.append(r); return r; });
    const wrap = make("div", undefined, "mp-scroll"); wrap.append(table);
    const save = make("button", t("mp.saveOverride")); save.type = "button"; save.className = "primary"; save.dataset.testid = "mpd-save";
    save.addEventListener("click", async () => {
      try {
        const out = await api("/api/admin/agencies/" + encodeURIComponent(dmcSel.value) + "/module-prices", { method: "PUT", body: { prices: rows.map((r) => r.read()) } });
        message(t("mp.saved")); await drawDmc(); if (out.auditId) dmcBox.append(auditLink(out.auditId));
      } catch (e) { say(e); }
    });
    dmcBox.replaceChildren(wrap, save);
  };
  dmcSel.addEventListener("change", drawDmc);
  page.append(dmcLabel, dmcBox); await drawDmc();
}
