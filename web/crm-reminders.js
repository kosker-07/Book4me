import { getLanguage, t } from "./i18n.js";

const endpoint = "/api/crm/reminder-rules";
const triggers = ["contract_ending", "payment_due"];
const label = (key) => t("crmReminders." + key);

export async function renderCrmReminders({ root, el, node, btn, api }) {
  const number = new Intl.NumberFormat(getLanguage());
  const output = el("div");
  output.setAttribute("aria-live", "polite");
  const feedback = node("p", "", "danger");
  feedback.setAttribute("role", "alert");
  feedback.hidden = true;

  const trigger = el("select", { id: "crm-rule-trigger" }, triggers.map((value) =>
    el("option", { value, text: label(value) })));
  const days = el("input", { id: "crm-rule-days", type: "number", min: "1", max: "365", step: "1" });
  const daysError = node("p", label("invalidDays"), "danger");
  daysError.id = "crm-rule-days-error";
  daysError.setAttribute("role", "alert");
  daysError.hidden = true;
  days.setAttribute("aria-describedby", daysError.id);
  const add = btn(label("add"), () => openForm(), true);
  const save = el("button", { type: "submit", cls: "primary", text: label("save") });
  const cancel = btn(label("cancel"), () => closeForm());
  const form = el("form", { cls: "card", hidden: true, noValidate: true }, [
    el("div", { cls: "fields" }, [
      el("div", {}, [el("label", { htmlFor: trigger.id, text: label("trigger") }), trigger]),
      el("div", {}, [el("label", { htmlFor: days.id, text: label("days") }), days]),
    ]),
    daysError,
    el("div", { cls: "row" }, [save, cancel]),
  ]);
  root.append(el("section", { cls: "crm-reminders" }, [
    el("div", { cls: "row crm-reminders-toolbar" }, [add]),
    form, feedback, output,
  ]));

  let items = [];
  let editing;
  let opener;
  let busy = false;

  function showError(key) {
    feedback.hidden = !key;
    feedback.textContent = key ? label(key) : "";
  }

  function setDaysError(invalid) {
    daysError.hidden = !invalid;
    days.setAttribute("aria-invalid", String(invalid));
  }

  function openForm(row, source = add) {
    editing = row?.id;
    opener = source;
    trigger.value = row?.trigger ?? triggers[0];
    days.value = row?.daysBefore ?? "";
    showError();
    setDaysError(false);
    form.hidden = false;
    trigger.focus();
  }

  function closeForm() {
    editing = undefined;
    form.hidden = true;
    if (opener?.isConnected) opener.focus();
    else add.focus();
  }

  function setBusy(value) {
    busy = value;
    for (const control of [add, trigger, days, save, cancel, ...output.querySelectorAll("button")]) {
      control.disabled = value;
    }
  }

  function renderRows() {
    if (!items.length) {
      output.replaceChildren(node("p", label("empty"), "empty"));
      return;
    }
    const header = el("tr", {}, ["trigger", "days", "active", "actions"].map((key) =>
      el("th", { scope: "col", text: label(key) })));
    const rows = items.map((row) => {
      const title = label(row.trigger);
      const toggle = btn(label(row.active ? "on" : "off"), (event) =>
        mutate("PUT", row.id, { active: !row.active }, event.currentTarget));
      toggle.setAttribute("role", "switch");
      toggle.setAttribute("aria-label", label("active") + " · " + title);
      toggle.setAttribute("aria-checked", String(row.active));
      const edit = btn(label("edit"), (event) => openForm(row, event.currentTarget));
      const remove = btn(label("delete"), (event) => {
        if (window.confirm(label("confirm"))) void mutate("DELETE", row.id, undefined, event.currentTarget);
      });
      edit.setAttribute("aria-label", label("edit") + " · " + title);
      remove.setAttribute("aria-label", label("delete") + " · " + title);
      return el("tr", {}, [
        el("th", { scope: "row", text: title }),
        node("td", number.format(row.daysBefore)),
        el("td", {}, [toggle]),
        el("td", {}, [el("div", { cls: "crm-reminders-actions" }, [edit, remove])]),
      ]);
    });
    output.replaceChildren(el("table", { cls: "list crm-reminders-table" }, [
      el("thead", {}, [header]), el("tbody", {}, rows),
    ]));
  }

  async function load() {
    output.replaceChildren(node("p", label("loading"), "empty"));
    try {
      ({ items } = await api(endpoint));
      renderRows();
    } catch {
      output.replaceChildren(el("div", { cls: "row" }, [
        node("p", label("loadFailed"), "danger"),
        btn(label("retry"), refresh),
      ]));
    }
  }

  async function refresh() {
    setBusy(true);
    await load();
    setBusy(false);
  }

  async function mutate(method, id, body, source, fromForm = false) {
    if (busy) return;
    const focusLabel = source?.getAttribute("aria-label");
    showError();
    setBusy(true);
    let changed = false;
    try {
      const url = id ? endpoint + "/" + encodeURIComponent(id) : endpoint;
      const saved = await api(url, { method, body });
      if (method === "POST") items = [...items, saved];
      else if (method === "DELETE") items = items.filter((row) => row.id !== id);
      else items = items.map((row) => row.id === id ? saved : row);
      renderRows();
      changed = true;
    } catch (error) {
      if (id && error.status === 404) {
        await load();
        changed = true;
      } else {
        showError(error.status === 409 ? "duplicate" : "saveFailed");
      }
    } finally {
      setBusy(false);
      if (changed && (fromForm || editing === id)) closeForm();
      else if (changed && focusLabel) {
        const replacement = [...output.querySelectorAll("button")].find((control) =>
          control.getAttribute("aria-label") === focusLabel);
        (replacement ?? add).focus();
      }
    }
  }

  days.addEventListener("input", () => setDaysError(false));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const daysBefore = days.valueAsNumber;
    if (!Number.isInteger(daysBefore) || daysBefore < 1 || daysBefore > 365) {
      setDaysError(true);
      days.focus();
      return;
    }
    void mutate(editing ? "PUT" : "POST", editing, { trigger: trigger.value, daysBefore }, save, true);
  });

  await refresh();
}
