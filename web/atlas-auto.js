// UI-ATLAS-AUTO (#1127, S2 A3a): the AI Center's "ATLAS did" feed with undo, the owner's policy settings and the emergency stop.
// Built on the real server routes of PR #1172 (feature/atlas-auto-1, server/ai/center-routes.ts):
//   GET  /api/ai/atlas/policy                -> { items: [{ id, action_class: K1|K2|K3, enabled, max_pct_change|null, max_actions_per_day|null, contract_only, set_by, set_at }] }
//   PUT  /api/ai/atlas/policy/:class         body: any of { enabled, max_pct_change (0..100], max_actions_per_day (int >= 1), contract_only } -> the row; 400 INVALID_INPUT | POLICY_CLASS_NOT_AUTOMATIC
//   POST /api/ai/atlas/emergency-stop        -> { disabled: n }
//   GET  /api/ai/atlas/undo?state=available|undone|refused -> { items: [{ id, approval_id, action, state, undo_result, created_at, undone_at }] } (newest first, 100)
//   POST /api/ai/atlas/undo/:id              -> { state: "undone" } ; 409 { error: DEPENDENT_BOOKINGS | NO_UNDO_HANDLER, bookingIds }
// Classes: K1 operations (stop-sale, cases), K2 allotment and release, K3 price / promotion / plan inside the owner's limits.
// Credit, money, finance, refunds never become automatic: shown as "always asks you", not switchable.
// The feed rows carry no before -> after and no "why" yet: that part stays muted and says so (as ordered: parts without an endpoint stay muted).
import { t, getLanguage } from "./i18n.js";
import { toCsv, downloadCsv } from "./list-filter.js";

const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = String(text); if (cls) n.className = cls; return n; };
const tid = (node, id) => { node.dataset.testid = id; return node; };
const code = (e) => e?.code || e?.error || e?.message || "ERROR";
const tr = (key, fallback) => { const v = t(key); return v === key ? fallback : v; };
const errorText = (e) => tr("atl.error." + code(e), t("atl.error.generic"));
const nil = (v) => v === null || v === undefined;
const when = (iso) => { try { return new Date(iso).toLocaleString(getLanguage() === "ar" ? "ar-u-nu-latn" : getLanguage(), { dateStyle: "short", timeStyle: "short" }); } catch { return String(iso ?? ""); } };
const field = (label, control) => { const l = make("label"); l.append(make("span", label), control); return l; };
export const CLASSES = ["K1", "K2", "K3"];
const DEFAULT_ON = { K1: true, K2: true, K3: false }; // server defaults of setAtlasPolicy when no row exists yet

export function atlasAutoViews({ api, message, canWrite }) {
  const say = (e) => message(errorText(e));
  let stateLine = null;

  // ---------- state line (header of the AI Center) ----------
  async function refreshState() {
    if (!stateLine) return;
    try {
      const items = (await api("/api/ai/atlas/policy")).items ?? [];
      const on = CLASSES.filter((c) => { const row = items.find((x) => x.action_class === c); return row ? row.enabled : DEFAULT_ON[c]; });
      stateLine.textContent = on.length ? t("atl.state.on").replace("{classes}", on.join(", ")) : t("atl.state.off");
      stateLine.dataset.state = on.length ? "on" : "off";
    } catch (e) { stateLine.textContent = e?.status === 404 ? t("atl.notConnected") : errorText(e); stateLine.dataset.state = "unknown"; }
  }
  function mountState(parent) {
    stateLine = tid(make("p", t("aip.loading"), "atl-state"), "atl-state"); stateLine.setAttribute("role", "status"); parent.append(stateLine); return refreshState();
  }

  // ---------- "ATLAS did" feed ----------
  async function feed(root) {
    root.replaceChildren();
    const bar = make("div", undefined, "atl-bar");
    const sel = tid(make("select"), "atl-feed-state");
    for (const [v, label] of [["", t("atl.state.all")], ["available", t("atl.state.available")], ["undone", t("atl.state.undone")], ["refused", t("atl.state.refused")]]) { const o = make("option", label); o.value = v; sel.append(o); }
    const dl = tid(make("button", t("lf.download"), "ghost"), "atl-download"); dl.type = "button"; dl.hidden = true;
    bar.append(field(t("atl.col.state"), sel), dl); root.append(bar, make("p", t("atl.detailsMissing"), "crm-note atl-muted"));
    const out = tid(make("div"), "atl-feed"); root.append(out);
    let rows = [];
    const label = (r) => tr("atl.action." + r.action, t("atl.action.other").replace("{code}", r.action));
    const stateOf = (r) => t("atl.state." + r.state);
    // undo_result is a code string or an object: always readable text, never raw JSON
    const resultText = (r) => { const v = r.undo_result; if (nil(v)) return ""; const code_ = typeof v === "string" ? v : (v.reason ?? v.state ?? v.error ?? ""); return code_ ? tr("atl.result." + code_, t("atl.result.other")) : t("atl.result.other"); };
    dl.addEventListener("click", () => downloadCsv("atlas-did.csv", toCsv(rows, [
      { label: t("atl.col.when"), get: (r) => when(r.created_at) }, { label: t("atl.col.action"), get: label }, { label: t("atl.col.state"), get: stateOf }, { label: t("atl.col.undone"), get: (r) => (nil(r.undone_at) ? "" : when(r.undone_at)) }, { label: t("atl.col.result"), get: resultText }])));
    async function load() {
      out.replaceChildren(make("p", t("aip.loading"), "crm-note"));
      let data;
      try { data = await api("/api/ai/atlas/undo" + (sel.value ? "?state=" + encodeURIComponent(sel.value) : "")); }
      catch (e) { dl.hidden = true; out.replaceChildren(tid(make("p", e?.status === 404 ? t("atl.notConnected") : errorText(e), "crm-note"), "atl-muted")); return; }
      rows = data.items ?? []; dl.hidden = !rows.length; out.replaceChildren();
      if (!rows.length) { out.append(make("p", t("atl.noActions"), "crm-note")); return; }
      const table = make("table", undefined, "list"); const head = make("tr");
      for (const k of ["when", "action", "state", "result", "undo"]) head.append(make("th", k === "undo" ? "" : t("atl.col." + k)));
      table.append(head);
      for (const r of rows) {
        const row = tid(make("tr"), "atl-row"); row.dataset.state = r.state;
        const state = make("td"); state.append(make("span", stateOf(r), "chip" + (r.state === "refused" ? " chip-bad" : "")));
        const result = make("td", resultText(r) || "—");
        const act = make("td");
        if (r.state === "available" && canWrite) act.append(undoControl(r, row, load));
        else if (r.state === "undone") act.append(make("span", nil(r.undone_at) ? t("atl.state.undone") : t("atl.undoneAt").replace("{when}", when(r.undone_at)), "small muted")); // no undone time from the server: no 1970 date
        row.append(make("td", when(r.created_at)), make("td", label(r)), state, result, act); table.append(row);
      }
      const scroll = make("div", undefined, "scroll"); scroll.append(table); out.append(scroll);
    }
    sel.addEventListener("change", load); await load();
  }
  // Undo with a confirm step (a rollback changes real data)
  function undoControl(r, row, reload) {
    const box = make("div", undefined, "atl-undo");
    const ask = tid(make("button", t("atl.undo"), "ghost sm"), "atl-undo"); ask.type = "button";
    const err = tid(make("p", undefined, "mk-error"), "atl-undo-error"); err.setAttribute("role", "alert");
    ask.addEventListener("click", () => {
      const yes = tid(make("button", t("atl.undoConfirm"), "primary sm"), "atl-undo-confirm"); yes.type = "button";
      const no = tid(make("button", t("atl.cancel"), "ghost sm"), "atl-undo-cancel"); no.type = "button";
      const q = make("span", t("atl.undoAsk"), "small"); box.replaceChildren(q, yes, no, err);
      no.addEventListener("click", () => box.replaceChildren(ask, err));
      yes.addEventListener("click", async () => {
        yes.disabled = true; err.textContent = "";
        try { await api("/api/ai/atlas/undo/" + encodeURIComponent(r.id), { method: "POST", body: {} }); message(t("atl.undone")); await reload(); }
        catch (e) {
          yes.disabled = false;
          const base = errorText(e); const ids = e?.bookingIds ?? e?.body?.bookingIds;
          err.textContent = code(e) === "DEPENDENT_BOOKINGS" && Array.isArray(ids) ? t("atl.error.DEPENDENT_BOOKINGS_N").replace("{n}", ids.length) : base; say(e);
        }
      });
    });
    box.append(ask, err); return box;
  }

  // ---------- policy (owner) and emergency stop ----------
  async function policy(root) {
    root.replaceChildren(make("p", t("aip.loading"), "crm-note"));
    let items;
    try { items = (await api("/api/ai/atlas/policy")).items ?? []; }
    catch (e) { root.replaceChildren(tid(make("p", e?.status === 404 ? t("atl.notConnected") : errorText(e), "crm-note"), "atl-muted")); return; }
    root.replaceChildren(make("p", t("atl.policyIntro"), "crm-note"));
    for (const c of CLASSES) root.append(classCard(c, items.find((x) => x.action_class === c) ?? null, root));
    // money, credit, finance: not switchable
    const never = tid(make("section", undefined, "atl-never card"), "atl-never"); never.append(make("h3", t("atl.neverTitle")), make("p", t("atl.neverText"), "crm-note"));
    const ul = make("ul"); for (const k of ["credit", "money", "finance", "refunds"]) ul.append(make("li", t("atl.never." + k))); never.append(ul); root.append(never);
    root.append(stopCard());
  }
  function classCard(c, row, root) {
    const box = tid(make("form", undefined, "atl-class card"), "atl-class-" + c); box.addEventListener("submit", (e) => e.preventDefault());
    box.append(make("h3", t("atl.class." + c)), make("p", t("atl.classHint." + c), "crm-note"));
    const grid = make("div", undefined, "ql-fields");
    const on = tid(make("input"), "atl-enabled-" + c); on.type = "checkbox"; on.checked = row ? !!row.enabled : DEFAULT_ON[c];
    const onLabel = make("label", undefined, "ql-cache"); onLabel.append(on, make("span", t("atl.enabled"))); grid.append(onLabel);
    let pct = null, perDay = null, contract = null;
    if (c === "K3") { // price actions: the limits
      pct = tid(make("input"), "atl-pct-" + c); pct.type = "number"; pct.min = "0"; pct.max = "100"; pct.step = "0.1"; pct.value = nil(row?.max_pct_change) ? "" : row.max_pct_change; grid.append(field(t("atl.maxPct"), pct));
      perDay = tid(make("input"), "atl-perday-" + c); perDay.type = "number"; perDay.min = "1"; perDay.step = "1"; perDay.value = nil(row?.max_actions_per_day) ? "" : row.max_actions_per_day; grid.append(field(t("atl.maxPerDay"), perDay));
      contract = tid(make("input"), "atl-contract-" + c); contract.type = "checkbox"; contract.checked = row ? !!row.contract_only : true;
      const cl = make("label", undefined, "ql-cache"); cl.append(contract, make("span", t("atl.contractOnly"))); grid.append(cl);
    }
    box.append(grid);
    if (c === "K3") box.append(make("p", t("atl.limitHint"), "crm-note"));
    if (row?.set_at) box.append(make("p", t("atl.setAt").replace("{when}", when(row.set_at)), "small muted"));
    const err = tid(make("p", undefined, "mk-error"), "atl-error-" + c); err.setAttribute("role", "alert");
    const save = tid(make("button", t("atl.save"), "primary"), "atl-save-" + c); save.type = "button";
    save.addEventListener("click", async () => {
      err.textContent = "";
      const body = { enabled: on.checked };
      if (c === "K3") {
        const p = pct.value.trim() === "" ? null : Number(pct.value), d = perDay.value.trim() === "" ? null : Number(perDay.value);
        if ((p !== null && (!Number.isFinite(p) || p <= 0 || p > 100)) || (d !== null && (!Number.isInteger(d) || d < 1))) { err.textContent = t("atl.error.INVALID_INPUT"); return; } // refused here: nothing is sent
        Object.assign(body, { max_pct_change: p, max_actions_per_day: d, contract_only: contract.checked });
      }
      try { const out = await api("/api/ai/atlas/policy/" + c, { method: "PUT", body }); message(t("atl.saved")); box.replaceWith(classCard(c, out, root)); await refreshState(); }
      catch (e) { err.textContent = errorText(e); say(e); }
    });
    box.append(err, save); return box;
  }
  // The emergency stop: apart from everything else, with its own confirm step
  function stopCard() {
    const box = tid(make("section", undefined, "atl-stop card"), "atl-stop"); box.append(make("h3", t("atl.stopTitle")), make("p", t("atl.stopText"), "crm-note"));
    const area = make("div", undefined, "atl-stop-actions");
    const err = tid(make("p", undefined, "mk-error"), "atl-stop-error"); err.setAttribute("role", "alert");
    const ask = tid(make("button", t("atl.stop"), "danger"), "atl-stop-btn"); ask.type = "button";
    const reset = () => area.replaceChildren(ask);
    ask.addEventListener("click", () => {
      const yes = tid(make("button", t("atl.stopConfirm"), "danger"), "atl-stop-confirm"); yes.type = "button";
      const no = tid(make("button", t("atl.cancel"), "ghost"), "atl-stop-cancel"); no.type = "button";
      area.replaceChildren(make("span", t("atl.stopAsk")), yes, no); no.addEventListener("click", reset);
      yes.addEventListener("click", async () => {
        yes.disabled = true; err.textContent = "";
        try { const out = await api("/api/ai/atlas/emergency-stop", { method: "POST", body: {} }); message(t("atl.stopped").replace("{n}", out?.disabled ?? 0)); await refreshState(); reset(); const host = box.parentElement; if (host) await policy(host); }
        catch (e) { yes.disabled = false; err.textContent = errorText(e); say(e); }
      });
    });
    reset(); box.append(area, err); return box;
  }
  return { feed, policy, mountState, refreshState };
}
