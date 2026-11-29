// UI-QUERY-LIMIT (#1195, S4.15 / S4-050..055): Integrations > Query limits. Operator only; a DMC or agency sees nothing of it (the API answers 404 to any other role).
// Contract (lead, #1195 comment; server #1194): GET|PUT /api/operator/integrations/limits -> { suppliers: [{ supplier, perMinute, daily, allowRegions[], denyRegions[], allowHotels[],
// denyHotels[], cacheFirst, usage: { minute, today, pct } }] }; PUT sends one supplier (same shape, no usage), 400 INVALID_LIMIT; history: GET /api/operator/audit?entity=supplier_limits
// -> rows { at, actor: { kind: user|atlas, name }, before, after }. The Clients tab is parked (S4.3 API clients are V2): nothing is rendered for it, no placeholder tab.
// Unknown usage is shown as "no data", never as 0. The client computes nothing but the bar width of the percentage the server sent.
import { t, getLanguage } from "./i18n.js";
import { listFilter } from "./list-filter.js";
import { exportControl } from "./export-control.js";
const PAGE_SIZE = 25; // #1222 REJ-FIX (S1-323): the history is paged

const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = String(text); if (cls) n.className = cls; return n; };
const code = (e) => e?.code || e?.message || "ERROR";
const tr = (key, fallback) => { const v = t(key); return v === key ? fallback : v; };
const errorText = (e) => tr("ql.error." + code(e), t("ql.error.generic"));
const list = (text) => String(text ?? "").split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
const join = (arr) => (Array.isArray(arr) ? arr.join(", ") : "");
const num = (v) => (v === null || v === undefined ? "" : String(v));
const intOrNull = (text) => { const s = String(text).trim(); if (s === "") return null; const v = Number(s); return Number.isInteger(v) && v >= 0 ? v : NaN; };
export const FIELDS = ["perMinute", "daily", "allowRegions", "denyRegions", "allowHotels", "denyHotels", "cacheFirst"];

// the bar for one usage figure: width = the server's percentage, the 80 % mark is a fixed tick (the warning threshold of S4-055)
export function usageBar(pct, testid) {
  const wrap = make("div", undefined, "ql-bar"); wrap.dataset.testid = testid;
  if (pct === null || pct === undefined || !Number.isFinite(Number(pct))) { wrap.classList.add("is-empty"); wrap.append(make("span", t("ql.noData"), "ql-bar-text")); return wrap; }
  const p = Math.max(0, Math.min(100, Number(pct)));
  const fill = make("div", undefined, "ql-fill" + (p >= 100 ? " is-full" : p >= 80 ? " is-warn" : "")); fill.style.width = p + "%"; fill.setAttribute("role", "progressbar"); fill.setAttribute("aria-valuenow", String(p)); fill.setAttribute("aria-valuemin", "0"); fill.setAttribute("aria-valuemax", "100");
  const mark = make("i", undefined, "ql-mark"); mark.setAttribute("aria-hidden", "true");
  wrap.append(fill, mark, make("span", p + "%", "ql-bar-text"));
  return wrap;
}

export async function queryLimits({ view, api, message, download }) {
  const page = make("section", undefined, "ql-page card"); page.dataset.testid = "query-limits";
  page.append(make("h2", t("ql.title")), make("p", t("ql.intro"), "crm-note"));
  const tabs = make("div", undefined, "product-tabs"); tabs.setAttribute("role", "tablist");
  const body = make("div", undefined, "ql-body"); page.append(tabs, body); view().append(page);
  const say = (e) => message(errorText(e));
  const buttons = new Map();
  const show = (id) => { for (const [k, b] of buttons) { b.setAttribute("aria-selected", String(k === id)); b.tabIndex = k === id ? 0 : -1; } body.replaceChildren(); return ({ suppliers, history })[id](body); };

  async function suppliers(root) {
    let data;
    try { data = await api("/api/operator/integrations/limits"); }
    catch (e) { const p = make("p", e?.status === 404 ? t("ql.notConnected") : errorText(e), "crm-note"); p.dataset.testid = "ql-muted"; root.append(p); return; }
    const items = Array.isArray(data?.suppliers) ? data.suppliers : [];
    if (!items.length) { root.append(make("p", t("ql.none"), "crm-note")); return; }
    for (const s of items) root.append(card(s));
  }

  function card(s) {
    const box = make("form", undefined, "ql-supplier card"); box.dataset.testid = "ql-supplier-" + s.supplier; box.addEventListener("submit", (e) => e.preventDefault());
    box.append(make("h3", s.supplier));
    const usage = make("div", undefined, "ql-usage");
    const u = s.usage ?? {};
    usage.append(make("div", t("ql.usageToday") + (u.today === null || u.today === undefined ? "" : ": " + u.today)), usageBar(u.pct, "ql-pct-" + s.supplier),
      make("div", t("ql.usageMinute") + ": " + (u.minute === null || u.minute === undefined ? t("ql.noData") : u.minute), "small muted"));
    box.append(usage);
    const grid = make("div", undefined, "ql-fields");
    const field = (label, control) => { const l = make("label"); l.append(make("span", label), control); grid.append(l); return control; };
    const input = (name, value, testid, type = "text") => { const i = make("input"); i.type = type; i.name = name; i.value = value; i.dataset.testid = `ql-${name}-${s.supplier}`; if (type === "text") i.autocomplete = "off"; return i; };
    const perMinute = field(t("ql.perMinute"), input("perMinute", num(s.perMinute), "", "number")), daily = field(t("ql.daily"), input("daily", num(s.daily), "", "number"));
    perMinute.min = daily.min = "0"; perMinute.step = daily.step = "1";
    const allowRegions = field(t("ql.allowRegions"), input("allowRegions", join(s.allowRegions))), denyRegions = field(t("ql.denyRegions"), input("denyRegions", join(s.denyRegions)));
    const allowHotels = field(t("ql.allowHotels"), input("allowHotels", join(s.allowHotels))), denyHotels = field(t("ql.denyHotels"), input("denyHotels", join(s.denyHotels)));
    const cache = make("label", undefined, "ql-cache"); const cb = make("input"); cb.type = "checkbox"; cb.name = "cacheFirst"; cb.checked = !!s.cacheFirst; cb.dataset.testid = "ql-cacheFirst-" + s.supplier; cache.append(cb, make("span", t("ql.cacheFirst"))); grid.append(cache);
    const hint = make("p", t("ql.listHint"), "crm-note"); box.append(grid, hint);
    const err = make("p", undefined, "mk-error"); err.setAttribute("role", "alert"); err.dataset.testid = "ql-error-" + s.supplier;
    const save = make("button", t("ql.save")); save.type = "button"; save.className = "primary"; save.dataset.testid = "ql-save-" + s.supplier;
    save.addEventListener("click", async () => {
      err.textContent = "";
      const pm = intOrNull(perMinute.value), dl = intOrNull(daily.value);
      if (Number.isNaN(pm) || Number.isNaN(dl)) { err.textContent = t("ql.error.INVALID_LIMIT"); return; }
      const body = { supplier: s.supplier, perMinute: pm, daily: dl, allowRegions: list(allowRegions.value), denyRegions: list(denyRegions.value), allowHotels: list(allowHotels.value), denyHotels: list(denyHotels.value), cacheFirst: cb.checked };
      try { const out = await api("/api/operator/integrations/limits", { method: "PUT", body }); message(t("ql.saved")); const fresh = out?.supplier ? out : { ...s, ...body }; box.replaceWith(card({ ...s, ...fresh, usage: out?.usage ?? s.usage })); }
      catch (e) { err.textContent = errorText(e); say(e); }
    });
    box.append(err, save);
    return box;
  }

  async function history(root) {
    let rows;
    try { const data = await api("/api/operator/audit?entity=supplier_limits"); rows = Array.isArray(data) ? data : (data?.rows ?? data?.items ?? []); }
    catch (e) { const p = make("p", e?.status === 404 ? t("ql.notConnected") : errorText(e), "crm-note"); p.dataset.testid = "ql-muted"; root.append(p); return; }
    if (!rows.length) { root.append(make("p", t("ql.noHistory"), "crm-note")); return; }
    // #1222 REJ-FIX (S1-323 / S1-115): compact table with the shared filter panel (search, date, actor kind), paging and ONE Download control;
    // while a panel filter is on, CSV holds exactly the filtered rows and Excel waits (the #1514 rule)
    const kind = (r) => (r.actor?.kind === "atlas" ? "atlas" : "user");
    const changed = (r) => { const before = r.before ?? {}, after = r.after ?? {}; return [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((k) => k !== "usage" && JSON.stringify(before[k]) !== JSON.stringify(after[k])); };
    const table = make("table", undefined, "list compact"); table.dataset.testid = "ql-history"; const head = make("tr");
    for (const k of ["when", "who", "change"]) head.append(make("th", t("ql.col." + k)));
    const pager = make("div", undefined, "ql-pager"); pager.dataset.testid = "ql-pager";
    let page = 0, shown = [];
    const draw = () => {
      const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE)); page = Math.min(page, pages - 1);
      table.replaceChildren(head);
      for (const r of shown.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)) {
        const tr_ = make("tr"); tr_.dataset.testid = "ql-history-row";
        const who = make("td"); who.append(make("span", r.actor?.name ?? "—")); who.append(" ", make("span", t("ql.actor." + kind(r)), "chip"));
        const diff = make("td"); const keys = changed(r);
        if (!keys.length) diff.append("—");
        for (const k of keys) { const line = make("div", undefined, "ql-diff"); line.append(make("strong", tr("ql.field." + k, k)), ": ", make("span", fmt(r.before?.[k]), "ql-old"), " → ", make("span", fmt(r.after?.[k]), "ql-new")); diff.append(line); }
        tr_.append(make("td", when(r.at)), who, diff); table.append(tr_);
      }
      pager.replaceChildren();
      const prev = make("button", t("ql.prev"), "ghost sm"); prev.type = "button"; prev.dataset.testid = "ql-prev"; prev.disabled = page === 0; prev.addEventListener("click", () => { page--; draw(); });
      const next = make("button", t("ql.next"), "ghost sm"); next.type = "button"; next.dataset.testid = "ql-next"; next.disabled = page >= pages - 1; next.addEventListener("click", () => { page++; draw(); });
      const where = make("span", t("ql.page").replace("{n}", page + 1).replace("{total}", pages), "muted small"); where.dataset.testid = "ql-page";
      pager.append(prev, where, next); pager.hidden = pages < 2;
    };
    let exporter = null;
    const panel = listFilter({ id: "qlh", ownDownload: !download,
      dateTypes: [{ key: "at", label: t("ql.col.when") }],
      fields: [{ key: "actor", label: t("ql.col.who"), type: "select", options: [["user", t("ql.actor.user")], ["atlas", t("ql.actor.atlas")]], get: kind }],
      search: (r) => `${r.actor?.name ?? ""} ${changed(r).map((k) => tr("ql.field." + k, k)).join(" ")}`,
      csv: { name: "query-limit-history.csv", columns: [{ label: t("ql.col.when"), get: (r) => when(r.at) }, { label: t("ql.col.who"), get: (r) => `${r.actor?.name ?? ""} (${t("ql.actor." + kind(r))})` },
        { label: t("ql.col.change"), get: (r) => changed(r).map((k) => `${tr("ql.field." + k, k)}: ${fmt(r.before?.[k])} -> ${fmt(r.after?.[k])}`).join("; ") }] },
      onChange: () => { shown = panel.apply(rows); page = 0; draw(); exporter?.refresh(); } });
    if (download) exporter = exportControl({ path: "/api/operator/audit", params: () => ({ entity: "supplier_limits" }), name: "bed4book-query-limit-history", formats: ["xlsx", "csv"], download, message,
      errText: (e) => errorText(e), testid: "ql-history-export", local: { active: () => panel.isActive(), csv: () => panel.download() } });
    shown = panel.apply(rows); draw(); exporter?.refresh();
    const scroll = make("div", undefined, "scroll"); scroll.append(table);
    const main = make("div"); if (exporter) main.append(exporter); main.append(scroll, pager);
    const layout = make("div", undefined, "lf-layout"); layout.append(panel.el, main); root.append(layout);
  }
  const fmt = (v) => (v === null || v === undefined ? t("ql.unlimited") : Array.isArray(v) ? (v.length ? v.join(", ") : "—") : typeof v === "boolean" ? t(v ? "ql.on" : "ql.off") : String(v));
  const when = (iso) => { try { return new Date(iso).toLocaleString(getLanguage() === "ar" ? "ar-u-nu-latn" : getLanguage(), { dateStyle: "short", timeStyle: "short" }); } catch { return String(iso ?? ""); } };

  for (const [id, label] of [["suppliers", t("ql.tab.suppliers")], ["history", t("ql.tab.history")]]) {
    const b = make("button", label); b.type = "button"; b.setAttribute("role", "tab"); b.dataset.testid = "ql-tab-" + id; buttons.set(id, b); b.addEventListener("click", () => show(id)); tabs.append(b);
  }
  show("suppliers");
}
