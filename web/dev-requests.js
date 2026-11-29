// UI-DEV-REQ (#1131, S1.20 / S1-177..179): the development request box. Requester side (any user: own requests and their state) and owner side
// (Management > Development requests: every tenant, decide, filter, download).
// Built on the REAL routes of server PR #537 (feature/ai6-dev-request-box, server/ai/dev-requests.ts):
//   GET  /api/ai/dev-requests            -> { items: [{ id, module, what, why, state: pending|approved|rejected, docs_pr_required, decision_reason, requested_by, tenant_id, created_at, decided_at }] }
//                                           (a DMC / sub-agency gets only its own tenant, the operator gets all)
//   GET  /api/ai/dev-requests/report     -> operator only: { total, by_module: [{ module, count }], by_requester: [{ requested_by, email, count }] }  (404 for others)
//   POST /api/ai/dev-requests/:id/decision  body { decision: "approve"|"reject", reason? }  reject needs a reason 1..1000 (REASON_REQUIRED); 409 ALREADY_DECIDED
// DEV-REQ-2 (Jarvis-L2) is not on the server yet: class (platform / DMC-specific), count, ATLAS summary, offer with price and the states under_review / queued /
// waiting_owner / offer / done show ONLY when the data carries them; the "offer with price" action stays muted and says so. Nothing is invented.
import { t, getLanguage } from "./i18n.js";
import { listFilter } from "./list-filter.js";

const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = String(text); if (cls) n.className = cls; return n; };
const tid = (node, id) => { node.dataset.testid = id; return node; };
const code = (e) => e?.code || e?.error || e?.message || "ERROR";
const tr = (key, fallback) => { const v = t(key); return v === key ? fallback : v; };
const errorText = (e) => tr("dr.error." + code(e), t("dr.error.generic"));
const nil = (v) => v === null || v === undefined || v === "";
const when = (iso, withTime = true) => { try { return new Date(iso).toLocaleString(getLanguage() === "ar" ? "ar-u-nu-latn" : getLanguage(), withTime ? { dateStyle: "short", timeStyle: "short" } : { dateStyle: "short" }); } catch { return String(iso ?? ""); } };
const stateLabel = (s) => tr("dr.state." + s, s);
// module ids come from the assistants: show a label (a known menu / department name, else the id made readable), never the raw id
const moduleLabel = (id) => { for (const k of ["mod.", "nav.", "department."]) { const v = t(k + id); if (v !== k + id) return v; } return String(id ?? "").replace(/[-_]+/g, " ").replace(/^./, (c) => c.toUpperCase()); };
// pending is "received" for the requester; approved means queued behind a docs PR (R1)
const stateChip = (r) => { const chip = make("span", stateLabel(r.state), "chip" + (r.state === "rejected" ? " chip-bad" : "")); chip.dataset.testid = "dr-state"; chip.dataset.state = r.state; return chip; };

export function devRequestViews({ api, message, go }) {
  const say = (e) => message(errorText(e));
  const load = async () => { const d = await api("/api/ai/dev-requests"); return Array.isArray(d) ? d : (d?.items ?? []); };

  // ---------- requester: own requests and their state (any user), with the shared filter and Download (S1-115) ----------
  async function mine(root, { userId = "me", operator = false } = {}) {
    const title = () => make("h2", t("dr.myTitle"));
    root.replaceChildren(title(), make("p", t("dr.myIntro"), "crm-note"), make("p", t("aip.loading"), "crm-note"));
    let items;
    try { items = await load(); }
    catch (e) { root.replaceChildren(title(), tid(make("p", e?.status === 404 ? t("dr.notConnected") : errorText(e), "crm-note"), "dr-muted")); return; }
    if (operator) items = items.filter((r) => String(r.requested_by) === String(userId)); // the operator's screen for everything is "Development requests"; here only what this user asked
    root.replaceChildren(title(), make("p", t("dr.myIntro"), "crm-note"));
    if (!items.length) { root.append(tid(make("p", t("dr.noMine"), "crm-note"), "dr-empty")); return; }
    const table = tid(make("table", undefined, "list"), "dr-mine"); const head = make("tr");
    for (const k of ["when", "module", "what", "state", "reason"]) head.append(make("th", t("dr.col." + k)));
    const draw = (rows) => {
      table.replaceChildren(head);
      for (const r of rows) {
        const row = tid(make("tr"), "dr-row"); const state = make("td"); state.append(stateChip(r));
        if (r.state === "approved" && r.docs_pr_required) state.append(make("div", t("dr.docsFirst"), "small muted"));
        row.append(make("td", when(r.created_at)), make("td", moduleLabel(r.module)), make("td", r.what), state, make("td", r.state === "rejected" ? (nil(r.decision_reason) ? "—" : r.decision_reason) : "—"));
        table.append(row);
      }
    };
    const panel = listFilter({
      id: "drm", userId, dateTypes: [{ key: "created_at", label: t("dr.col.when") }],
      fields: [{ key: "state", label: t("dr.col.state"), type: "select", options: [...new Set(items.map((r) => r.state))].map((v) => [v, stateLabel(v)]) }, { key: "module", label: t("dr.col.module"), type: "select", options: [...new Set(items.map((r) => r.module))].sort().map((v) => [v, moduleLabel(v)]) }],
      search: (r) => `${r.module} ${moduleLabel(r.module)} ${r.what} ${r.why}`,
      csv: { name: "my-requests.csv", columns: [{ label: t("dr.col.when"), get: (r) => when(r.created_at) }, { label: t("dr.col.module"), get: (r) => moduleLabel(r.module) }, { label: t("dr.col.what"), get: (r) => r.what }, { label: t("dr.col.why"), get: (r) => r.why }, { label: t("dr.col.state"), get: (r) => stateLabel(r.state) }, { label: t("dr.col.reason"), get: (r) => r.decision_reason ?? "" }] },
      onChange: () => draw(panel.apply(items)),
    });
    const scroll = make("div", undefined, "scroll"); scroll.append(table);
    const layout = make("div", undefined, "lf-layout"); layout.append(panel.el, scroll); root.append(layout); draw(panel.apply(items));
  }

  // ---------- owner: all tenants, decide, filter, download ----------
  async function owner(root, { canDecide = true, userId = "me" } = {}) {
    root.replaceChildren(make("h2", t("dr.ownerTitle")), make("p", t("dr.ownerIntro"), "crm-note"), make("p", t("aip.loading"), "crm-note"));
    let items;
    try { items = await load(); }
    catch (e) { root.replaceChildren(make("h2", t("dr.ownerTitle")), tid(make("p", e?.status === 404 ? t("dr.notConnected") : errorText(e), "crm-note"), "dr-muted")); return; }
    root.replaceChildren(make("h2", t("dr.ownerTitle")), make("p", t("dr.ownerIntro"), "crm-note"));
    // the operator report: requests per module (the "count" of the lead's list until DEV-REQ-2 adds its own)
    const reportBox = tid(make("div", undefined, "dr-report"), "dr-report"); root.append(reportBox);
    const names = new Map(); // requester id -> e-mail (the operator report carries it)
    try { const rep = await api("/api/ai/dev-requests/report"); if (rep) {
      for (const x of rep.by_requester ?? []) if (x.requested_by && x.email) names.set(x.requested_by, x.email);
      reportBox.append(make("strong", t("dr.reportTotal").replace("{n}", rep.total ?? items.length)));
      const ul = make("ul", undefined, "dr-modules"); for (const m of rep.by_module ?? []) ul.append(make("li", `${moduleLabel(m.module)}: ${m.count}`)); reportBox.append(ul);
    } } catch { /* the report is optional: the list works without it */ }
    const who = (r) => r.requested_by_email ?? names.get(r.requested_by) ?? r.requested_by ?? "—";
    if (!items.length) { root.append(tid(make("p", t("dr.noAll"), "crm-note"), "dr-empty")); return; }
    // DEV-REQ-2 columns exist only when the data carries them
    const has = (k) => items.some((r) => !nil(r[k]));
    const cols = ["when", "module", ...(has("class") ? ["class"] : []), "what", ...(has("count") ? ["count"] : []), ...(has("atlas_summary") ? ["summary"] : []), "state", "actions"]; // the requester sits under the request text: one column less keeps the table inside its card
    const table = tid(make("table", undefined, "list"), "dr-owner"); const head = make("tr"); for (const k of cols) head.append(make("th", k === "actions" ? "" : t("dr.col." + k)));
    const draw = (rows) => {
      table.replaceChildren(head);
      for (const r of rows) {
        const row = tid(make("tr"), "dr-row"); row.dataset.id = r.id;
        const state = make("td"); state.append(stateChip(r)); if (!nil(r.decision_reason)) state.append(make("div", r.decision_reason, "small muted"));
        const cell = { when: () => make("td", when(r.created_at, false)), module: () => make("td", moduleLabel(r.module)), class: () => make("td", tr("dr.class." + r.class, r.class ?? "—")), what: () => { const td = make("td"); td.append(make("strong", r.what), make("div", r.why, "small muted"), make("div", t("dr.col.requester") + ": " + who(r), "small muted")); return td; },
          count: () => make("td", nil(r.count) ? "—" : r.count), summary: () => make("td", r.atlas_summary ?? "—"), state: () => state, actions: () => actions(r, row) };
        for (const k of cols) row.append(cell[k]()); table.append(row);
      }
    };
    const actions = (r, row) => {
      const td = make("td", undefined, "dr-actions");
      if (r.state === "pending" && canDecide) {
        const approve = tid(make("button", t("dr.approve"), "primary sm"), "dr-approve"); approve.type = "button";
        const reject = tid(make("button", t("dr.reject"), "ghost sm danger"), "dr-reject"); reject.type = "button";
        const offer = tid(make("button", t("dr.offer"), "ghost sm"), "dr-offer"); offer.type = "button"; offer.disabled = true; offer.title = t("dr.offerMuted"); // no endpoint yet (DEV-REQ-2)
        const err = tid(make("p", undefined, "mk-error"), "dr-error"); err.setAttribute("role", "alert");
        const decide = async (decision, reason) => {
          err.textContent = "";
          try { const out = await api("/api/ai/dev-requests/" + encodeURIComponent(r.id) + "/decision", { method: "POST", body: decision === "reject" ? { decision, reason } : { decision } }); message(t(decision === "reject" ? "dr.rejected" : "dr.approved")); Object.assign(r, out ?? {}); redraw(); }
          catch (e) { err.textContent = errorText(e); say(e); if (code(e) === "ALREADY_DECIDED") { try { items = await load(); redraw(); } catch { /* keep the screen */ } } }
        };
        approve.addEventListener("click", () => decide("approve"));
        reject.addEventListener("click", () => {
          const reason = tid(make("textarea"), "dr-reason"); reason.maxLength = 1000; reason.rows = 2; reason.setAttribute("aria-label", t("dr.reason"));
          const yes = tid(make("button", t("dr.rejectConfirm"), "danger sm"), "dr-reject-confirm"); yes.type = "button";
          const no = tid(make("button", t("atl.cancel"), "ghost sm"), "dr-reject-cancel"); no.type = "button";
          td.replaceChildren(make("label", undefined, "dr-reason-box"), err); td.firstChild.append(make("span", t("dr.reason")), reason); td.append(yes, no);
          no.addEventListener("click", () => redraw());
          yes.addEventListener("click", () => { if (!reason.value.trim()) { err.textContent = t("dr.error.REASON_REQUIRED"); return; } decide("reject", reason.value.trim()); }); // refused here: nothing sent without a reason
        });
        td.append(approve, reject, offer, err);
      } else if (r.state === "approved" && r.docs_pr_required) td.append(make("span", t("dr.docsFirst"), "small muted"));
      return td;
    };
    const stateOptions = [...new Set(items.map((r) => r.state))].map((v) => [v, stateLabel(v)]);
    const moduleOptions = [...new Set(items.map((r) => r.module))].sort().map((v) => [v, moduleLabel(v)]);
    const panel = listFilter({
      id: "dr", userId,
      dateTypes: [{ key: "created_at", label: t("dr.col.when") }],
      fields: [{ key: "state", label: t("dr.col.state"), type: "select", options: stateOptions }, { key: "module", label: t("dr.col.module"), type: "select", options: moduleOptions },
        ...(has("class") ? [{ key: "class", label: t("dr.col.class"), type: "select", options: [["platform", t("dr.class.platform")], ["dmc", t("dr.class.dmc")]] }] : [])],
      search: (r) => `${r.module} ${r.what} ${r.why} ${r.requested_by ?? ""}`,
      csv: { name: "development-requests.csv", columns: [{ label: t("dr.col.when"), get: (r) => when(r.created_at) }, { label: t("dr.col.module"), get: (r) => moduleLabel(r.module) }, { label: t("dr.col.what"), get: (r) => r.what }, { label: t("dr.col.why"), get: (r) => r.why }, { label: t("dr.col.state"), get: (r) => stateLabel(r.state) }, { label: t("dr.col.reason"), get: (r) => r.decision_reason ?? "" }, { label: t("dr.col.requester"), get: who }] },
      onChange: () => redraw(),
    });
    const redraw = () => draw(panel.apply(items));
    const scroll = make("div", undefined, "scroll"); scroll.append(table);
    const layout = make("div", undefined, "lf-layout"); layout.append(panel.el, scroll); root.append(layout); redraw();
  }
  return { mine, owner };
}
