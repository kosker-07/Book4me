import { getLanguage, t } from "./i18n.js";

const PAGE_SIZE = 50;
const scopes = new Map([
  ["system_admin", "admin"],
  ["back_office", "admin"],
  ["master_agency", "dmc"],
  ["sub_agency", "agency"],
]);
const auditLabel = (key) => t("audit." + key);
const userLabel = (key) => t("managedUsers." + key);

function table(el, headings, rows) {
  return el("div", { cls: "scroll", tabIndex: 0 }, [
    el("table", { cls: "list audit-table" }, [
      el("thead", {}, [
        el("tr", {}, headings.map((text) => el("th", { scope: "col", text }))),
      ]),
      el("tbody", {}, rows),
    ]),
  ]);
}

function alert(node, text) {
  const warning = node("p", text, "danger");
  warning.setAttribute("role", "alert");
  return warning;
}

export async function renderAudit({ root, role, el, node, btn, api }) {
  const endpoint = "/api/" + scopes.get(role) + "/audit";
  const dateTime = new Intl.DateTimeFormat(getLanguage(), {
    dateStyle: "medium", timeStyle: "short", timeZone: "UTC",
  });
  const numbers = new Intl.NumberFormat(getLanguage());
  const fields = ["from", "to", "actor", "action", "entity"].map((name) => el("label", {}, [
    node("span", auditLabel(name)),
    el("input", { name, type: ["from", "to"].includes(name) ? "date" : "text", maxLength: 120 }),
  ]));
  const apply = el("button", { type: "submit", cls: "primary", text: auditLabel("apply") });
  const form = el("form", { cls: "card" }, [el("div", { cls: "fields" }, fields), apply]);
  const output = node("div");
  output.setAttribute("aria-live", "polite");
  const previous = btn(auditLabel("previous"), () => load(offset - PAGE_SIZE));
  const next = btn(auditLabel("next"), () => load(offset + PAGE_SIZE));
  const count = node("span", "", "small muted");
  const pagination = el("div", { cls: "row actions hidden" }, [previous, count, next]);
  root.append(form, el("section", { cls: "card" }, [output, pagination]));

  let offset = 0;
  let filters = new URLSearchParams();
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (apply.disabled) return;
    filters = new URLSearchParams();
    for (const [name, value] of new FormData(form)) {
      if (value.trim()) filters.set(name, value.trim());
    }
    void load(0);
  });

  function renderRow(row) {
    const entity = [row.entity_type, row.entity_id].filter(Boolean).join(" · ");
    const cells = [dateTime.format(new Date(row.created_at)), row.actor_id, row.action, entity]
      .map((value) => node("td", value || "—"));
    const changes = node("td", "—");
    if (row.before != null || row.after != null) {
      const snapshots = ["before", "after"].map((key) => el("div", {}, [
        node("strong", auditLabel(key)),
        el("pre", { dir: "ltr", text: row[key] == null ? "—" : JSON.stringify(row[key], null, 2) }),
      ]));
      changes.replaceChildren(el("details", {}, [node("summary", auditLabel("diff")), ...snapshots]));
    }
    return el("tr", {}, [...cells, changes]);
  }

  async function load(requestedOffset) {
    const query = new URLSearchParams(filters);
    query.set("limit", String(PAGE_SIZE));
    query.set("offset", String(requestedOffset));
    apply.disabled = true;
    pagination.classList.add("hidden");
    output.replaceChildren(node("p", auditLabel("loading"), "empty"));
    try {
      const { items, total } = await api(endpoint + "?" + query);
      offset = requestedOffset;
      const headings = ["time", "actor", "action", "entity", "changes"].map(auditLabel);
      output.replaceChildren(items.length
        ? table(el, headings, items.map(renderRow))
        : node("p", auditLabel("empty"), "empty"));
      count.textContent = items.length
        ? numbers.format(offset + 1) + "–" + numbers.format(offset + items.length) + " / " + numbers.format(total)
        : numbers.format(total);
      previous.disabled = offset === 0;
      next.disabled = offset + PAGE_SIZE >= total;
      pagination.classList.toggle("hidden", offset === 0 && next.disabled);
    } catch (error) {
      output.replaceChildren(alert(node, auditLabel(error.status === 400 ? "invalid" : "failed")));
    } finally {
      apply.disabled = false;
    }
  }

  await load(0);
}

export function resetPasswordButton({ root, user, scope, el, node, btn, api }) {
  return btn(userLabel("reset"), () => {
    const title = el("h2", { id: "reset-password-title", text: userLabel("reset") });
    const dialog = el("dialog", { cls: "card audit-reset-dialog" });
    dialog.setAttribute("aria-labelledby", title.id);
    const content = node("div");
    const cancel = btn(userLabel("cancel"), () => dismiss());
    const confirm = btn(userLabel("reset"), async () => {
      cancel.disabled = confirm.disabled = true;
      status.replaceChildren();
      try {
        const { temporaryPassword } = await api(
          "/api/" + scope + "/users/" + encodeURIComponent(user.id) + "/reset-password",
          { method: "POST" },
        );
        if (!dialog.isConnected || !dialog.open) return;
        if (typeof temporaryPassword !== "string" || !temporaryPassword) throw new Error("Missing temporary password");
        const close = btn(userLabel("close"), () => dismiss());
        title.textContent = userLabel("temporary");
        content.replaceChildren(
          node("p", userLabel("once")),
          el("p", {}, [el("code", { dir: "ltr", text: temporaryPassword })]),
          close,
        );
        close.focus();
      } catch (error) {
        status.replaceChildren(alert(node, userLabel(error.status === 403 ? "forbidden" : "resetFailed")));
      } finally {
        cancel.disabled = confirm.disabled = false;
      }
    }, true);
    const status = node("div");
    content.append(node("p", userLabel("confirm")), el("p", { dir: "auto", text: user.email }),
      status, el("div", { cls: "actions" }, [cancel, confirm]));
    dialog.append(title, content);
    function dismiss() {
      content.replaceChildren();
      dialog.close();
      dialog.remove();
    }
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      if (!confirm.disabled) dismiss();
    });
    root.append(dialog);
    dialog.showModal();
    cancel.focus();
  });
}

export async function renderDmcUsers({ root, el, node, btn, api }) {
  const panel = el("section", { cls: "card" }, [node("p", userLabel("loading"), "empty")]);
  panel.setAttribute("aria-live", "polite");
  root.append(panel);
  try {
    const { items } = await api("/api/dmc/users");
    const headings = ["email", "name", "agency", "actions"].map(userLabel);
    const rows = items.map((user) => el("tr", {}, [
      ...[user.email, user.name, user.agencyName].map((value) => node("td", value || "—")),
      el("td", {}, [resetPasswordButton({ root, user, scope: "dmc", el, node, btn, api })]),
    ]));
    panel.replaceChildren(rows.length ? table(el, headings, rows) : node("p", userLabel("empty"), "empty"));
  } catch (error) {
    panel.replaceChildren(alert(node, userLabel(error.status === 403 ? "usersForbidden" : "loadFailed")));
  }
}
