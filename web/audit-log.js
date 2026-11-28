// UI-AUDIT-1 (#884): Management -> Audit log on GET /api/admin/audit (operator) and GET /api/dmc/audit (DMC; scoped by the server, S1.3).
// Filters: from / to, user, action, record type; paging (limit <= 100, offset). The API has no CSV, no user names and no department column, so none is shown
// (gaps on #753). Before / after is shown for every entry that has it (S1-017); secret-looking fields are never shown, only that they exist.
import { t, getLanguage } from "./i18n.js";
import { exportControl } from "./export-control.js";

const make = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = String(text);
  if (cls) node.className = cls;
  return node;
};
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ""));
const SECRET = /pass(word)?|secret|token|hash|api.?key|authorization|cookie|otp|credential|private|signature|iban/i;
const SCREENS = { hotel: "hotel-detail", contract: "contract-detail", booking: "booking-detail" };
export const isSecretKey = (key) => SECRET.test(key);

const show = (value) => {
  if (value === null || value === undefined) return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
};
// the changed fields only: field | before | after; secret-looking fields are named but never shown
export function changes(before, after) {
  const a = before && typeof before === "object" ? before : {};
  const b = after && typeof after === "object" ? after : {};
  const rows = [];
  for (const key of [...new Set([...Object.keys(a), ...Object.keys(b)])]) {
    if (JSON.stringify(a[key]) === JSON.stringify(b[key])) continue;
    const secret = isSecretKey(key);
    rows.push({ key, secret, before: secret ? null : a[key], after: secret ? null : b[key] });
  }
  return rows;
}

export async function renderAuditLog({ view, api, role, go, download, message }) {
  const endpoint = role === "master_agency" ? "/api/dmc/audit" : "/api/admin/audit";
  const root = view();
  const page = make("section", undefined, "audit");
  page.dataset.testid = "audit-log";
  root.append(page);
  page.append(make("p", t(role === "master_agency" ? "audit.scopeDmc" : "audit.scopeOperator"), "audit-muted"));

  const state = { from: "", to: "", actor: "", action: "", entity: "", limit: 50, offset: 0 };
  const form = make("form", undefined, "audit-filters");
  form.dataset.testid = "audit-filters";
  const field = (key, label, type = "text") => {
    const wrap = make("label", undefined, "audit-field");
    wrap.append(make("span", label));
    const input = make("input");
    input.type = type;
    input.name = key;
    if (type === "text") input.maxLength = 120;
    wrap.append(input);
    form.append(wrap);
    return input;
  };
  const inputs = [field("from", t("audit.from"), "date"), field("to", t("audit.to"), "date"), field("actor", t("audit.user")), field("action", t("audit.action")), field("entity", t("audit.entity"))];
  const apply = make("button", t("audit.apply"), "primary");
  apply.type = "submit";
  const reset = make("button", t("audit.reset"), "ghost");
  reset.type = "button";
  const actions = make("div", undefined, "audit-actions");
  actions.append(apply, reset);
  form.append(actions);
  const status = make("p", undefined, "audit-muted");
  status.setAttribute("role", "status");
  const results = make("div", undefined, "audit-results");
  const pager = make("nav", undefined, "audit-pager");
  pager.setAttribute("aria-label", t("audit.pages"));
  // UI-EXPORT-1 (#889): Download of every row the applied filters match (the server ignores the screen paging for a file; over the cap it answers 413)
  const exporter = download ? exportControl({ path: endpoint, params: () => ({ from: state.from, to: state.to, actor: state.actor, action: state.action, entity: state.entity }), name: "bed4book-audit", formats: ["xlsx", "csv", "pdf"], download, message: (m) => { status.textContent = m; }, testid: "audit-export" }) : null;
  page.append(form, ...(exporter ? [exporter] : []), status, results, pager);

  const formatter = () => new Intl.DateTimeFormat(getLanguage(), { dateStyle: "medium", timeStyle: "medium" });
  const params = () => {
    const query = new URLSearchParams({ limit: String(state.limit), offset: String(state.offset) });
    for (const key of ["from", "to", "actor", "action", "entity"]) if (state[key].trim()) query.set(key, state[key].trim());
    return query;
  };

  function table(items) {
    const tbl = make("table", undefined, "list stacked");
    const thead = make("thead");
    const head = make("tr");
    for (const key of ["colTime", "colUser", "colAction", "colRecordType", "colRecord", "colDetails"]) head.append(make("th", t("audit." + key)));
    thead.append(head);
    tbl.append(thead);
    const body = make("tbody");
    const format = formatter();
    for (const item of items) {
      const tr = make("tr");
      tr.dataset.testid = "audit-row";
      const cell = (key, content) => { const td = make("td"); td.dataset.label = t("audit." + key); if (content instanceof Node) td.append(content); else td.textContent = content; tr.append(td); return td; };
      const time = make("time", format.format(new Date(item.created_at)));
      time.dateTime = item.created_at;
      cell("colTime", time);
      const user = make("code", String(item.actor_id).slice(0, 8));
      user.title = item.actor_id;
      cell("colUser", user);
      cell("colAction", make("code", item.action));
      cell("colRecordType", item.entity_type);
      const screen = SCREENS[item.entity_type];
      if (screen && item.entity_id) {
        const link = make("button", String(item.entity_id).slice(0, 8), "ghost sm");
        link.type = "button";
        link.title = String(item.entity_id);
        link.addEventListener("click", () => go(screen, "pushState", item.entity_id));
        cell("colRecord", link);
      } else {
        const id = make("code", String(item.entity_id ?? "—").slice(0, 8));
        id.title = String(item.entity_id ?? "");
        cell("colRecord", id);
      }
      const diff = changes(item.before, item.after);
      const details = make("td");
      details.dataset.label = t("audit.colDetails");
      if (diff.length) {
        const box = make("details", undefined, "audit-diff");
        box.append(make("summary", fill(t("audit.changed"), { n: diff.length })));
        const inner = make("table", undefined, "list");
        const ih = make("tr");
        for (const key of ["field", "before", "after"]) ih.append(make("th", t("audit." + key)));
        const ithead = make("thead"); ithead.append(ih); inner.append(ithead);
        const ib = make("tbody");
        for (const row of diff) {
          const r = make("tr");
          r.append(make("td", row.key), make("td", row.secret ? t("audit.hidden") : show(row.before)), make("td", row.secret ? t("audit.hidden") : show(row.after)));
          ib.append(r);
        }
        inner.append(ib);
        const wrap = make("div", undefined, "scroll");
        wrap.append(inner);
        box.append(wrap);
        details.append(box);
      } else details.append(make("span", t("audit.noDetails"), "audit-muted"));
      tr.append(details);
      body.append(tr);
    }
    tbl.append(body);
    const scroll = make("div", undefined, "scroll");
    scroll.append(tbl);
    return scroll;
  }

  let revision = 0;
  async function load() {
    const current = ++revision;
    status.textContent = t("audit.loading");
    results.replaceChildren();
    pager.replaceChildren();
    try {
      const data = await api(endpoint + "?" + params());
      if (current !== revision || !page.isConnected) return;
      const items = Array.isArray(data.items) ? data.items : [];
      status.textContent = items.length ? fill(t("audit.range"), { from: state.offset + 1, to: state.offset + items.length, total: data.total ?? items.length }) : "";
      if (!items.length) {
        const empty = make("div", undefined, "audit-empty");
        empty.dataset.testid = "audit-empty";
        empty.append(make("p", t("audit.none")));
        const again = make("button", t("audit.reset"), "ghost");
        again.type = "button";
        again.addEventListener("click", () => reset.click());
        empty.append(again);
        results.append(empty);
        return;
      }
      results.append(table(items));
      const prev = make("button", t("audit.prev"), "ghost sm");
      prev.type = "button";
      prev.disabled = state.offset <= 0;
      prev.dataset.testid = "audit-prev";
      prev.addEventListener("click", () => { state.offset = Math.max(0, state.offset - state.limit); load(); });
      const next = make("button", t("audit.next"), "ghost sm");
      next.type = "button";
      next.disabled = state.offset + items.length >= (data.total ?? 0);
      next.dataset.testid = "audit-next";
      next.addEventListener("click", () => { state.offset += state.limit; load(); });
      const size = make("select");
      size.setAttribute("aria-label", t("audit.pageSize"));
      for (const n of [25, 50, 100]) { const o = make("option", String(n)); o.value = String(n); size.append(o); }
      size.value = String(state.limit);
      size.addEventListener("change", () => { state.limit = Number(size.value); state.offset = 0; load(); });
      pager.append(prev, next, size);
    } catch (error) {
      if (current !== revision) return;
      status.textContent = "";
      const fail = make("div", undefined, "audit-error");
      fail.setAttribute("role", "alert");
      fail.append(make("span", t("audit.error") + (error?.code ? " (" + error.code + ")" : "")));
      const again = make("button", t("audit.retry"), "ghost sm");
      again.type = "button";
      again.addEventListener("click", load);
      fail.append(again);
      results.append(fail);
    }
  }
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(form);
    for (const key of ["from", "to", "actor", "action", "entity"]) state[key] = String(data.get(key) ?? "");
    if (state.from && state.to && state.from > state.to) {
      inputs[1].setCustomValidity(t("audit.badRange"));
      inputs[1].reportValidity();
      inputs[1].setCustomValidity("");
      return;
    }
    state.offset = 0;
    load();
  });
  reset.addEventListener("click", () => {
    form.reset();
    Object.assign(state, { from: "", to: "", actor: "", action: "", entity: "", offset: 0 });
    load();
  });
  await load();
}
