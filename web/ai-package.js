// UI-AI-PKG (#1200, S2 A1 / A2 / A4): the AI Center's package, usage and provider panels. Operator: per-DMC AI settings, usage per DMC and per agent, providers. DMC: only its own quota and billable usage.
// Contract (lead, comment 7210260507 on #1200; server #1198 / #1199 build exactly this):
//   GET /api/operator/ai/dmcs -> [{ agencyId, name, enabled, package, allowedAgents[], monthlyQuota, maxTier, price: { amount, currency }, usedPct }]; PUT /api/operator/ai/dmcs/:agencyId (same fields) -> 200, 400 INVALID_AI_SETTING.
//     The price comes from the S1.6 matrix (#1187): shown read-only here with a link, never editable.
//   GET /api/operator/ai/usage?agencyId=&from=&to= -> { rows: [{ agencyId|null (platform), agent, runs, tokensIn, tokensOut, cost, billable, currency }], alerts: [{ agencyId, threshold: 80|100, at }] }. Unknown usage = null, never 0.
//   GET|PUT /api/operator/ai/providers -> [{ id, enabled, order, costRank }]. No key fields: keys stay in Railway.
//   DMC: GET /api/agency/ai/usage -> { quota, usedPct, billable, currency } ONLY (never platform cost or margin).
import { t, getLanguage } from "./i18n.js";
import { usageBar } from "./query-limits.js";

const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = String(text); if (cls) n.className = cls; return n; };
const code = (e) => e?.code || e?.message || "ERROR";
const tr = (key, fallback) => { const v = t(key); return v === key ? fallback : v; };
const errorText = (e) => tr("aip.error." + code(e), t("aip.error.generic"));
const nil = (v) => v === null || v === undefined;
const text = (v) => (nil(v) ? t("aip.noData") : String(v));
const money = (amount, currency) => { if (nil(amount)) return t("aip.noData"); try { return new Intl.NumberFormat(undefined, { style: "currency", currency: currency || "EUR" }).format(Number(amount)); } catch { return amount + " " + (currency ?? ""); } };
const list = (s) => String(s ?? "").split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
const intOrNull = (s) => { const v = String(s).trim(); if (v === "") return null; const n = Number(v); return Number.isInteger(n) && n >= 0 ? n : NaN; };
const when = (iso) => { try { return new Date(iso).toLocaleString(getLanguage() === "ar" ? "ar-u-nu-latn" : getLanguage(), { dateStyle: "short", timeStyle: "short" }); } catch { return String(iso ?? ""); } };
const tid = (node, id) => { node.dataset.testid = id; return node; };
const field = (label, control) => { const l = make("label"); l.append(make("span", label), control); return l; };

export function aiPackageViews({ api, message, go }) {
  const say = (e) => message(errorText(e));
  let dmcCache = [];

  // ---------- per-DMC settings ----------
  async function dmcs(root) {
    root.replaceChildren(make("p", t("aip.loading"), "crm-note"));
    let items;
    try { items = await api("/api/operator/ai/dmcs"); }
    catch (e) { root.replaceChildren(tid(make("p", e?.status === 404 ? t("aip.notConnected") : errorText(e), "crm-note"), "aip-muted")); return; }
    items = Array.isArray(items) ? items : (items?.items ?? []); dmcCache = items;
    root.replaceChildren();
    const head = make("div", undefined, "aip-head"); head.append(make("p", t("aip.dmcsIntro"), "crm-note"));
    const audit = make("button", t("aip.auditLink")); audit.type = "button"; audit.className = "ghost"; audit.dataset.testid = "aip-audit"; audit.addEventListener("click", () => go?.("audit-log")); head.append(audit); root.append(head);
    if (!items.length) { root.append(make("p", t("aip.noDmc"), "crm-note")); return; }
    for (const d of items) root.append(dmcCard(d));
  }
  function dmcCard(d) {
    const box = make("form", undefined, "aip-dmc card"); box.dataset.testid = "aip-dmc-" + d.agencyId; box.addEventListener("submit", (e) => e.preventDefault());
    box.append(make("h3", d.name));
    const quota = make("div", undefined, "aip-quota"); quota.append(make("span", t("aip.usedQuota")), usageBar(d.usedPct, "aip-pct-" + d.agencyId)); box.append(quota);
    const grid = make("div", undefined, "ql-fields");
    const on = make("input"); on.type = "checkbox"; on.checked = !!d.enabled; on.dataset.testid = "aip-enabled-" + d.agencyId; const onLabel = make("label", undefined, "ql-cache"); onLabel.append(on, make("span", t("aip.enabled"))); grid.append(onLabel);
    const pkg = make("input"); pkg.value = d.package ?? ""; pkg.dataset.testid = "aip-package-" + d.agencyId; pkg.autocomplete = "off"; grid.append(field(t("aip.package"), pkg));
    const agents = make("input"); agents.value = (d.allowedAgents ?? []).join(", "); agents.dataset.testid = "aip-agents-" + d.agencyId; agents.autocomplete = "off"; grid.append(field(t("aip.allowedAgents"), agents));
    const quotaIn = make("input"); quotaIn.type = "number"; quotaIn.min = "0"; quotaIn.step = "1"; quotaIn.value = nil(d.monthlyQuota) ? "" : d.monthlyQuota; quotaIn.dataset.testid = "aip-quota-" + d.agencyId; grid.append(field(t("aip.monthlyQuota"), quotaIn));
    const tier = make("input"); tier.value = d.maxTier ?? ""; tier.dataset.testid = "aip-tier-" + d.agencyId; tier.autocomplete = "off"; grid.append(field(t("aip.maxTier"), tier));
    // the price is the matrix's (#1187): read-only, with the link
    const price = make("div", undefined, "aip-price"); price.dataset.testid = "aip-price-" + d.agencyId; price.append(make("span", t("aip.price")), make("strong", d.price ? money(d.price.amount, d.price.currency) : t("aip.noData")));
    const link = make("button", t("aip.priceLink")); link.type = "button"; link.className = "ghost sm"; link.dataset.testid = "aip-price-link"; link.addEventListener("click", () => go?.("module-prices")); price.append(link); grid.append(price);
    box.append(grid, make("p", t("aip.priceNote"), "crm-note"));
    const err = make("p", undefined, "mk-error"); err.setAttribute("role", "alert"); err.dataset.testid = "aip-error-" + d.agencyId;
    const save = make("button", t("aip.save")); save.type = "button"; save.className = "primary"; save.dataset.testid = "aip-save-" + d.agencyId;
    save.addEventListener("click", async () => {
      err.textContent = ""; const q = intOrNull(quotaIn.value); if (Number.isNaN(q)) { err.textContent = t("aip.error.INVALID_AI_SETTING"); return; }
      const body = { agencyId: d.agencyId, name: d.name, enabled: on.checked, package: pkg.value.trim() || null, allowedAgents: list(agents.value), monthlyQuota: q, maxTier: tier.value.trim() || null, price: d.price ?? null, usedPct: d.usedPct ?? null };
      try { const out = await api("/api/operator/ai/dmcs/" + encodeURIComponent(d.agencyId), { method: "PUT", body }); message(t("aip.saved")); box.replaceWith(dmcCard({ ...d, ...body, ...(out && typeof out === "object" ? out : {}) })); }
      catch (e) { err.textContent = errorText(e); say(e); }
    });
    box.append(err, save); return box;
  }

  // ---------- usage ----------
  async function usage(root) {
    root.replaceChildren(make("p", t("aip.loading"), "crm-note"));
    if (!dmcCache.length) { try { const x = await api("/api/operator/ai/dmcs"); dmcCache = Array.isArray(x) ? x : (x?.items ?? []); } catch { /* the filter then lists only "all" */ } }
    root.replaceChildren();
    const bar = make("form", undefined, "aip-filter pkg-form"); bar.dataset.testid = "aip-filter"; bar.addEventListener("submit", (e) => e.preventDefault());
    const sel = make("select"); sel.dataset.testid = "aip-usage-dmc"; const all = make("option", t("aip.allDmcs")); all.value = ""; sel.append(all); for (const d of dmcCache) { const o = make("option", d.name); o.value = d.agencyId; sel.append(o); }
    const from = make("input"); from.type = "date"; from.dataset.testid = "aip-from"; const to = make("input"); to.type = "date"; to.dataset.testid = "aip-to";
    const go_ = make("button", t("aip.apply")); go_.type = "submit"; go_.className = "primary"; go_.dataset.testid = "aip-apply";
    bar.append(field(t("aip.dmc"), sel), field(t("aip.from"), from), field(t("aip.to"), to), go_); root.append(bar);
    const out = make("div"); out.dataset.testid = "aip-usage-result"; root.append(out);
    const nameOf = (id) => dmcCache.find((d) => d.agencyId === id)?.name ?? id;
    async function load() {
      out.replaceChildren(make("p", t("aip.loading"), "crm-note"));
      const q = new URLSearchParams(); if (sel.value) q.set("agencyId", sel.value); if (from.value) q.set("from", from.value); if (to.value) q.set("to", to.value);
      let data; try { data = await api("/api/operator/ai/usage" + (q.toString() ? "?" + q : "")); } catch (e) { out.replaceChildren(make("p", e?.status === 404 ? t("aip.notConnected") : errorText(e), "crm-note")); return; }
      const rows = data?.rows ?? [], alerts = data?.alerts ?? [];
      out.replaceChildren();
      // per DMC: the quota bar with the 80 / 100 % marks (the server's usedPct) and the alert list
      const shown = dmcCache.filter((d) => !sel.value || d.agencyId === sel.value);
      if (shown.length) { const quotas = make("div", undefined, "aip-quotas"); quotas.append(make("h3", t("aip.quotaBars"))); for (const d of shown) { const row = make("div", undefined, "aip-quota"); row.append(make("span", d.name), usageBar(d.usedPct, "aip-quota-" + d.agencyId)); quotas.append(row); } out.append(quotas); }
      const al = make("div", undefined, "aip-alerts"); al.dataset.testid = "aip-alerts"; al.append(make("h3", t("aip.alerts")));
      if (!alerts.length) al.append(make("p", t("aip.noAlerts"), "crm-note")); else { const ul = make("ul"); for (const a of alerts) { const li = make("li"); li.dataset.testid = "aip-alert"; li.append(make("span", t("aip.threshold").replace("{n}", a.threshold), a.threshold >= 100 ? "chip chip-bad" : "chip"), " " + nameOf(a.agencyId) + " · " + when(a.at)); ul.append(li); } al.append(ul); }
      out.append(al);
      out.append(table(t("aip.perDmc"), rows.filter((r) => !nil(r.agencyId)), true, "aip-rows"));
      out.append(table(t("aip.platform"), rows.filter((r) => nil(r.agencyId)), false, "aip-platform")); // platform ATLAS usage is shown apart
    }
    function table(title, rows, withDmc, testid) {
      const wrap = make("div"); wrap.dataset.testid = testid; wrap.append(make("h3", title));
      if (!rows.length) { wrap.append(make("p", t("aip.noRows"), "crm-note")); return wrap; }
      const tbl = make("table", undefined, "list"); const head = make("tr");
      for (const k of [...(withDmc ? ["dmc"] : []), "agent", "runs", "tokensIn", "tokensOut", "cost", "billable"]) head.append(make("th", t("aip.col." + k)));
      tbl.append(head);
      for (const r of rows) { const tr_ = make("tr"); const cells = [...(withDmc ? [nameOf(r.agencyId)] : []), r.agent, text(r.runs), text(r.tokensIn), text(r.tokensOut), money(r.cost, r.currency), money(r.billable, r.currency)]; for (const c of cells) tr_.append(make("td", c)); tbl.append(tr_); }
      const scroll = make("div", undefined, "scroll"); scroll.append(tbl); wrap.append(scroll); return wrap;
    }
    bar.addEventListener("submit", load); await load();
  }

  // ---------- providers ----------
  async function providers(root) {
    root.replaceChildren(make("p", t("aip.loading"), "crm-note"));
    let items; try { items = await api("/api/operator/ai/providers"); } catch (e) { root.replaceChildren(tid(make("p", e?.status === 404 ? t("aip.notConnected") : errorText(e), "crm-note"), "aip-muted")); return; }
    items = (Array.isArray(items) ? items : (items?.items ?? [])).map((x) => ({ ...x })); items.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    root.replaceChildren(make("p", t("aip.providersIntro"), "crm-note"));
    const ul = make("ul", undefined, "inv-list"); ul.dataset.testid = "aip-providers";
    const draw = () => {
      ul.replaceChildren();
      items.forEach((p, i) => {
        const li = make("li", undefined, "inv-row"); li.dataset.testid = "aip-provider-" + p.id;
        const on = make("input"); on.type = "checkbox"; on.checked = !!p.enabled; on.dataset.testid = "aip-prov-enabled-" + p.id; on.addEventListener("change", () => { p.enabled = on.checked; });
        const lab = make("label", undefined, "ql-cache"); lab.append(on, make("span", p.id));
        const rank = make("span", t("aip.costRank").replace("{n}", text(p.costRank)), "small muted"); rank.dataset.testid = "aip-rank-" + p.id;
        const up = make("button", "↑"); up.type = "button"; up.className = "ghost sm"; up.disabled = i === 0; up.setAttribute("aria-label", t("aip.moveUp")); up.dataset.testid = "aip-up-" + p.id; up.addEventListener("click", () => { [items[i - 1], items[i]] = [items[i], items[i - 1]]; draw(); });
        const down = make("button", "↓"); down.type = "button"; down.className = "ghost sm"; down.disabled = i === items.length - 1; down.setAttribute("aria-label", t("aip.moveDown")); down.dataset.testid = "aip-down-" + p.id; down.addEventListener("click", () => { [items[i + 1], items[i]] = [items[i], items[i + 1]]; draw(); });
        li.append(make("strong", String(i + 1)), lab, rank, up, down); ul.append(li);
      });
    };
    draw();
    const save = make("button", t("aip.saveProviders")); save.type = "button"; save.className = "primary"; save.dataset.testid = "aip-save-providers";
    save.addEventListener("click", async () => { try { await api("/api/operator/ai/providers", { method: "PUT", body: items.map((p, i) => ({ id: p.id, enabled: !!p.enabled, order: i + 1, costRank: p.costRank ?? null })) }); message(t("aip.saved")); } catch (e) { say(e); } });
    root.append(ul, save);
  }

  // ---------- DMC: its own quota and billable usage only ----------
  async function own(root) {
    let d; try { d = await api("/api/agency/ai/usage"); } catch (e) { if (e?.status === 404) return; root.append(tid(make("p", errorText(e), "crm-note"), "aip-own-error")); return; }
    const card = make("section", undefined, "aip-own card"); card.dataset.testid = "aip-own"; card.append(make("h3", t("aip.ownTitle")));
    const row = make("div", undefined, "aip-quota"); row.append(make("span", t("aip.usedQuota") + (nil(d?.quota) ? "" : " · " + d.quota)), usageBar(d?.usedPct, "aip-own-pct")); card.append(row);
    card.append(make("p", t("aip.billable") + ": " + (nil(d?.billable) ? t("aip.noData") : money(d.billable, d.currency)), "aip-billable")); card.lastChild.dataset.testid = "aip-own-billable";
    root.append(card);
  }
  return { dmcs, usage, providers, own };
}
