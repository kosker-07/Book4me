// CRM-UI-1 (#859): Commercial -> CRM screens on the APIs that already exist: sales pipeline (GET/POST /api/crm/opportunities,
// PATCH /api/crm/opportunities/:id) and reminder rules (GET/POST/PUT/DELETE /api/crm/reminder-rules). Missing server pieces
// (customer 360, cases, satisfaction) are listed, never faked.
// Design basis (ui-ux-pro-max searches, see the PR): no drag-only moves (WCAG 2.5.7) -> a button moves a card; status is never colour
// alone -> stalled items carry text; "lost" needs a reason -> a dialog with a required reason; errors sit next to their field.
import { exportControl } from "./export-control.js";
import { t } from "./i18n.js";
// #807 REJ-FIX (S1-115): every list has a Download. A CSV built in the page writes formula-looking cells with a leading apostrophe.
const csvCell = (v) => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
function saveCsv(name, header, rows) {
  const text = "\ufeff" + [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const STAGES = ["lead", "meeting", "offer", "agreement", "active_customer", "lost"];
const NEXT_STAGE = { lead: "meeting", meeting: "offer", offer: "agreement", agreement: "active_customer" };
const LOST_REASONS = ["price", "no_product", "competitor", "no_answer", "other"];
const TRIGGERS = ["contract_ending", "payment_due"];

const make = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = String(text);
  if (cls) node.className = cls;
  return node;
};
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ""));
const crmError = (error) => {
  const key = "crm.err." + (error?.code ?? "generic");
  const text = t(key);
  return text === key ? t("crm.err.generic") : text;
};
const button = (label, onClick, cls = "ghost sm", testid) => {
  const node = make("button", label, cls);
  node.type = "button";
  if (testid) node.dataset.testid = testid;
  node.addEventListener("click", onClick);
  return node;
};
// a labelled field with its own inline error (ui-ux-pro-max: error below the input, tied with aria-describedby)
function field(label, control, { required = false, hint } = {}) {
  const wrap = make("label", undefined, "crm-field");
  const caption = make("span", label + (required ? " (" + t("crm.required") + ")" : ""));
  const error = make("span", undefined, "crm-error");
  error.id = "crm-err-" + Math.random().toString(36).slice(2, 8);
  error.setAttribute("role", "alert");
  control.setAttribute("aria-describedby", error.id);
  if (required) control.required = true;
  wrap.append(caption, control);
  if (hint) wrap.append(make("span", hint, "crm-hint"));
  wrap.append(error);
  return { wrap, control, setError: (text) => { error.textContent = text ?? ""; control.setAttribute("aria-invalid", text ? "true" : "false"); } };
}
function dialog({ title, body, confirmLabel, onConfirm }) {
  const box = make("dialog", undefined, "confirm-dialog crm-dialog");
  const heading = make("h2", title);
  heading.id = "crm-dialog-title";
  box.setAttribute("aria-labelledby", heading.id);
  const form = make("form");
  form.method = "dialog";
  form.noValidate = true; // inline errors, not the browser tooltip
  const actions = make("div", undefined, "row-actions");
  const cancel = button(t("crm.cancel"), () => box.close(), "ghost sm");
  const confirm = make("button", confirmLabel, "ghost sm danger");
  confirm.type = "submit";
  actions.append(cancel, confirm);
  form.append(body, actions);
  box.append(heading, form);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (await onConfirm()) box.close();
  });
  box.addEventListener("close", () => box.remove());
  document.body.append(box);
  box.showModal();
  return box;
}

export async function crmPipeline({ view, api, session, message, download }) {
  const root = view();
  const canWrite = session.user?.role === "master_agency";
  const live = make("p", undefined, "crm-live");
  live.setAttribute("role", "status");
  const page = make("section", undefined, "crm-page");
  page.dataset.testid = "crm-pipeline";
  root.append(page);
  let accounts = new Map();

  async function load() {
    let data;
    try {
      data = await api("/api/crm/opportunities");
    } catch (error) {
      message(crmError(error));
      page.replaceChildren(make("p", crmError(error), "crm-empty"));
      return;
    }
    message("");
    try {
      const names = canWrite ? (await api("/api/dmc/subagencies")).items : (await api("/api/admin/agencies")).items;
      accounts = new Map((names ?? []).map((a) => [a.id, a.name]));
    } catch { /* names are a convenience; the board still works without them */ }
    draw(data.items ?? []);
  }

  function draw(items) {
    page.replaceChildren();
    if (!canWrite) page.append(make("p", t("crm.viewOnly"), "crm-note"));
    if (download) { // the server already exports the pipeline (GET /api/crm/opportunities?format=csv)
      const dl = make("button", t("crm.download"), "ghost sm"); dl.type = "button"; dl.dataset.testid = "crm-pipeline-download";
      dl.addEventListener("click", async () => { try { await download("/api/crm/opportunities?format=csv", "bed4book-crm-pipeline.csv"); } catch (error) { message(crmError(error)); } });
      page.append(dl);
    }
    if (canWrite) page.append(addForm());
    page.append(live);
    // UI-EXPORT-1 (#889): Download of the pipeline the server shows this user (the list has no filters yet, so the file is the whole visible pipeline)
    if (download) page.append(exportControl({ path: "/api/crm/opportunities", params: () => ({}), name: "bed4book-crm-pipeline", formats: ["xlsx", "csv", "pdf"], download, message, errText: crmError, testid: "crm-export" }));
    if (!items.length) page.append(make("p", t("crm.empty"), "crm-empty"));
    const board = make("div", undefined, "crm-board");
    for (const stage of STAGES) {
      const column = make("section", undefined, "crm-column");
      column.dataset.testid = "crm-column-" + stage;
      const inStage = items.filter((item) => item.stage === stage);
      column.append(make("h2", t("crm.stage." + stage) + " (" + inStage.length + ")"));
      const list = make("ul", undefined, "crm-cards");
      for (const item of inStage) list.append(card(item));
      column.append(list);
      board.append(column);
    }
    page.append(board);
  }

  function addForm() {
    const form = make("form", undefined, "crm-add");
    form.dataset.testid = "crm-add-form";
    form.noValidate = true; // our own inline errors replace the browser's tooltip (ui-ux-pro-max: error below the field)
    const name = field(t("crm.name"), make("input"), { required: true });
    name.control.maxLength = 200;
    const account = field(t("crm.account"), make("select"), { required: true });
    account.control.append(new Option("", ""));
    for (const [id, label] of accounts) account.control.append(new Option(label, id));
    const next = field(t("crm.nextStep"), make("input"));
    next.control.maxLength = 500;
    const submit = make("button", t("crm.add"), "primary");
    submit.type = "submit";
    form.append(name.wrap, account.wrap, next.wrap, submit);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      name.setError(name.control.value.trim() ? "" : t("crm.err.INVALID_OPPORTUNITY"));
      account.setError(account.control.value ? "" : t("crm.err.INVALID_OPPORTUNITY"));
      if (!name.control.value.trim() || !account.control.value) return;
      submit.disabled = true;
      try {
        await api("/api/crm/opportunities", { method: "POST", body: { name: name.control.value.trim(), accountAgencyId: account.control.value, ...(next.control.value.trim() ? { nextStep: next.control.value.trim() } : {}) } });
        await load();
      } catch (error) {
        name.setError(crmError(error));
      } finally { submit.disabled = false; }
    });
    return form;
  }

  function card(item) {
    const node = make("li", undefined, "crm-card" + (item.stalled ? " is-stalled" : ""));
    node.dataset.testid = "crm-card"; node.dataset.crmId = item.id; node.tabIndex = -1;
    node.append(make("h3", item.name));
    // #807 note: a DMC's own opportunity (its own agency id) is not in the sub-agency list: name it instead of an empty line
    node.append(make("p", accounts.get(item.accountAgencyId) ?? (item.accountAgencyId && item.accountAgencyId === session.user?.agencyId ? t("crm.ownCompany") : ""), "crm-account"));
    const owner = item.ownerId && item.ownerId === session.user?.id ? t("crm.ownerYou") : t("crm.ownerTeam");
    node.append(make("p", t("crm.owner") + " · " + owner, "crm-meta"));
    node.append(make("p", item.nextStep ? t("crm.nextStep") + " · " + item.nextStep : t("crm.noNext"), "crm-meta"));
    if (item.stage !== "lost" && item.stage !== "active_customer")
      node.append(make("p", fill(t(item.stalled ? "crm.stalled" : "crm.inStage"), { n: item.stageDays ?? 0 }), item.stalled ? "crm-badge" : "crm-meta"));
    if (item.stage === "lost") node.append(make("p", t("crm.reason." + item.lostReason) + (item.lostNote ? " · " + item.lostNote : ""), "crm-meta"));
    if (canWrite) {
      const actions = make("div", undefined, "row-actions");
      if (item.stage !== "lost") {
        actions.append(button(t("crm.editNext"), () => editNext(item), "ghost sm"));
        const next = NEXT_STAGE[item.stage];
        if (next) actions.append(button(fill(t("crm.moveTo"), { stage: t("crm.stage." + next) }), () => move(item, next), "ghost sm", "crm-move"));
        if (NEXT_STAGE[item.stage]) actions.append(button(t("crm.markLost"), () => lost(item), "ghost sm danger", "crm-lost"));
      }
      node.append(actions);
    }
    return node;
  }

  async function move(item, stage) {
    try {
      await api("/api/crm/opportunities/" + encodeURIComponent(item.id), { method: "PATCH", body: { stage } });
      await load();
      // #807 REJ-FIX: the board is redrawn, so the announcement is written AFTER the redraw (the live region is in the page again) and the keyboard
      // focus goes to the moved card in its new column instead of being lost on <body>
      live.textContent = fill(t("crm.moved"), { name: item.name, stage: t("crm.stage." + stage) });
      const card = [...page.querySelectorAll("[data-crm-id]")].find((n) => n.dataset.crmId === String(item.id));
      (card?.querySelector("button") ?? card)?.focus();
    } catch (error) { message(crmError(error)); }
  }

  function editNext(item) {
    const body = make("div");
    const next = field(t("crm.nextStep"), make("input"));
    next.control.maxLength = 500;
    next.control.value = item.nextStep ?? "";
    body.append(next.wrap);
    dialog({
      title: t("crm.editNext"), body, confirmLabel: t("crm.save"),
      onConfirm: async () => {
        try {
          await api("/api/crm/opportunities/" + encodeURIComponent(item.id), { method: "PATCH", body: { nextStep: next.control.value.trim() } });
          await load();
          return true;
        } catch (error) { next.setError(crmError(error)); return false; }
      },
    });
  }

  function lost(item) {
    const body = make("div");
    body.append(make("p", item.name));
    const reason = field(t("crm.lostReason"), make("select"), { required: true });
    reason.control.append(new Option("", ""));
    for (const key of LOST_REASONS) reason.control.append(new Option(t("crm.reason." + key), key));
    const note = field(t("crm.lostNote"), make("textarea"));
    note.control.maxLength = 2000;
    body.append(reason.wrap, note.wrap);
    dialog({
      title: t("crm.lostTitle"), body, confirmLabel: t("crm.markLost"),
      onConfirm: async () => {
        reason.setError(reason.control.value ? "" : t("crm.err.LOST_REASON_REQUIRED"));
        const noteMissing = reason.control.value === "other" && !note.control.value.trim();
        note.setError(noteMissing ? t("crm.err.NOTE_REQUIRED") : "");
        if (!reason.control.value || noteMissing) return false;
        try {
          await api("/api/crm/opportunities/" + encodeURIComponent(item.id), { method: "PATCH", body: { stage: "lost", lostReason: reason.control.value, ...(note.control.value.trim() ? { lostNote: note.control.value.trim() } : {}) } });
          live.textContent = fill(t("crm.moved"), { name: item.name, stage: t("crm.stage.lost") });
          await load();
          return true;
        } catch (error) { reason.setError(crmError(error)); return false; }
      },
    });
  }

  await load();
}

export async function crmReminders({ view, api, session, message }) {
  const root = view();
  const page = make("section", undefined, "crm-page");
  page.dataset.testid = "crm-reminders";
  root.append(page);
  const operator = ["system_admin", "back_office"].includes(session.user?.role);

  async function load() {
    let data;
    try { data = await api("/api/crm/reminder-rules"); } catch (error) { message(crmError(error)); page.replaceChildren(make("p", crmError(error), "crm-empty")); return; }
    message("");
    draw(data.items ?? []);
  }
  function draw(rules) {
    page.replaceChildren();
    page.append(make("p", t(operator ? "crm.reminders.introPlatform" : "crm.reminders.intro"), "crm-note"));
    page.append(addForm());
    if (!rules.length) page.append(make("p", t("crm.rule.empty"), "crm-empty"));
    else { // no server export for the rules: the rows on screen, built in the page
      const dl = make("button", t("crm.download"), "ghost sm"); dl.type = "button"; dl.dataset.testid = "crm-rules-download";
      dl.addEventListener("click", () => saveCsv("bed4book-crm-reminder-rules.csv", [t("crm.rule.trigger"), t("crm.rule.days"), t("crm.rule.state")],
        rules.map((r) => [t("crm.rule." + r.trigger), r.daysBefore, t(r.active ? "crm.rule.active" : "crm.rule.inactive")])));
      page.append(dl);
    }
    const list = make("ul", undefined, "crm-rules");
    for (const rule of rules) list.append(row(rule));
    page.append(list);
  }
  function addForm() {
    const form = make("form", undefined, "crm-add");
    form.dataset.testid = "crm-rule-form";
    form.noValidate = true; // our own inline errors replace the browser's tooltip (ui-ux-pro-max: error below the field)
    const trigger = field(t("crm.rule.trigger"), make("select"), { required: true });
    for (const key of TRIGGERS) trigger.control.append(new Option(t("crm.rule." + key), key));
    const days = field(t("crm.rule.days"), make("input"), { required: true, hint: t("crm.rule.daysHint") });
    days.control.type = "number"; days.control.min = "1"; days.control.max = "365"; days.control.value = "30";
    const submit = make("button", t("crm.rule.add"), "primary");
    submit.type = "submit";
    form.append(trigger.wrap, days.wrap, submit);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const n = Number(days.control.value);
      if (!Number.isInteger(n) || n < 1 || n > 365) { days.setError(t("crm.err.INVALID_REMINDER_RULE")); return; }
      days.setError("");
      submit.disabled = true;
      try { await api("/api/crm/reminder-rules", { method: "POST", body: { trigger: trigger.control.value, daysBefore: n } }); await load(); }
      catch (error) { days.setError(crmError(error)); }
      finally { submit.disabled = false; }
    });
    return form;
  }
  function row(rule) {
    const item = make("li", undefined, "crm-rule");
    item.dataset.testid = "crm-rule";
    item.append(make("strong", t("crm.rule." + rule.trigger)));
    item.append(make("span", fill(t("crm.rule.daysBefore"), { n: rule.daysBefore }), "crm-meta"));
    const actions = make("div", undefined, "row-actions");
    const toggle = make("button", undefined, "ai-switch");
    toggle.type = "button";
    toggle.setAttribute("role", "switch");
    toggle.setAttribute("aria-checked", String(rule.active));
    toggle.setAttribute("aria-label", t("crm.rule." + rule.trigger) + " · " + t("crm.rule.active"));
    toggle.dataset.state = rule.active ? "on" : "off";
    toggle.append(make("span", undefined, "ai-switch-track"), make("span", t(rule.active ? "crm.rule.active" : "crm.rule.inactive"), "ai-switch-label"));
    toggle.addEventListener("click", async () => {
      try { await api("/api/crm/reminder-rules/" + encodeURIComponent(rule.id), { method: "PUT", body: { active: !rule.active } }); await load(); }
      catch (error) { message(crmError(error)); }
    });
    actions.append(toggle, button(t("crm.rule.edit"), () => editDays(rule), "ghost sm"), button(t("crm.rule.delete"), () => remove(rule), "ghost sm danger"));
    item.append(actions);
    return item;
  }
  function editDays(rule) {
    const body = make("div");
    const days = field(t("crm.rule.days"), make("input"), { required: true, hint: t("crm.rule.daysHint") });
    days.control.type = "number"; days.control.min = "1"; days.control.max = "365"; days.control.value = String(rule.daysBefore);
    body.append(days.wrap);
    dialog({
      title: t("crm.rule.edit"), body, confirmLabel: t("crm.save"),
      onConfirm: async () => {
        const n = Number(days.control.value);
        if (!Number.isInteger(n) || n < 1 || n > 365) { days.setError(t("crm.err.INVALID_REMINDER_RULE")); return false; }
        try { await api("/api/crm/reminder-rules/" + encodeURIComponent(rule.id), { method: "PUT", body: { daysBefore: n } }); await load(); return true; }
        catch (error) { days.setError(crmError(error)); return false; }
      },
    });
  }
  function remove(rule) {
    const body = make("p", t("crm.rule.deleteConfirm"));
    dialog({
      title: t("crm.rule.delete"), body, confirmLabel: t("crm.rule.delete"),
      onConfirm: async () => {
        try { await api("/api/crm/reminder-rules/" + encodeURIComponent(rule.id), { method: "DELETE" }); await load(); return true; }
        catch (error) { message(crmError(error)); return false; }
      },
    });
  }
  await load();
}

// Customer 360, cases and satisfaction have no API yet: a muted panel with the fields the specification (S1.21) asks for.
const CUSTOMER_360_FIELDS = ["turnover", "profit", "bookings", "cancellation", "searches", "lookToBook", "lostDemand", "openBalance", "creditUse", "openCases", "satisfaction", "interactions", "lossRisk"];
export function crmCustomer360({ view }) {
  const page = make("section", undefined, "crm-page crm-soon");
  page.dataset.testid = "crm-customer360";
  page.append(make("p", t("crm.soon.note"), "crm-note"));
  page.append(make("h2", t("crm.soon.fields")));
  const list = make("ul", undefined, "crm-fields");
  for (const key of CUSTOMER_360_FIELDS) list.append(make("li", t("crm.f." + key)));
  page.append(list);
  view().append(page);
}
