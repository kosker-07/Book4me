import { getLanguage, t } from "./i18n.js";

const reports = {
  demand: ["date", "hotelId", "searches", "rooms"],
  "lost-demand": ["date", "regionId", "searches", "zeroResultSearches"],
  "look-to-book": ["agencyId", "actorKind", "searches", "bookings", "lookToBook"],
};
const label = (key) => t("queryAnalytics." + key);

export const queryAnalyticsPath = (scope, report = "demand") =>
  `/api/${scope}/query-analytics/${report}`;

export async function renderQueryAnalytics({ root, el, node, api, scope, onAccess }) {
  const screen = node("section", undefined, "query-analytics");
  const tabs = el("div", { cls: "row query-analytics-tabs", role: "tablist" });
  tabs.setAttribute("aria-label", t("nav.query-analytics"));
  const form = el("form", { cls: "card" }, [
    el("div", { cls: "fields" }, ["from", "to"].map((name) =>
      el("label", {}, [node("span", t("queryLog." + name)), el("input", { name, type: "date" })]),
    )),
    el("button", { type: "submit", cls: "primary", text: t("queryLog.apply") }),
  ]);
  const panel = el("div", { id: "query-analytics-panel", role: "tabpanel" });
  const output = node("div");
  output.setAttribute("aria-live", "polite");
  panel.append(form, output);
  screen.append(tabs, panel);
  root.append(screen);

  const number = new Intl.NumberFormat(getLanguage());
  let active = "demand";
  let filters = new URLSearchParams();
  let request = 0;
  const buttons = Object.keys(reports).map((report) => {
    const button = el("button", {
      id: "query-analytics-" + report, type: "button", cls: "ghost",
      role: "tab", text: label(report), onClick: () => select(report),
    });
    button.setAttribute("aria-controls", panel.id);
    tabs.append(button);
    return button;
  });

  tabs.addEventListener("keydown", (event) => {
    const index = buttons.indexOf(event.target);
    const direction = getComputedStyle(tabs).direction === "rtl" ? -1 : 1;
    let next;
    if (event.key === "Home") next = 0;
    else if (event.key === "End") next = buttons.length - 1;
    else if (event.key === "ArrowRight") next = index + direction;
    else if (event.key === "ArrowLeft") next = index - direction;
    else return;
    event.preventDefault();
    const button = buttons[(next + buttons.length) % buttons.length];
    button.focus();
    button.click();
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    filters = new URLSearchParams([...new FormData(form)].filter(([, value]) => value));
    void load();
  });

  function select(report) {
    active = report;
    const selectedId = "query-analytics-" + active;
    for (const button of buttons) {
      const selected = button.id === selectedId;
      button.setAttribute("aria-selected", String(selected));
      button.tabIndex = selected ? 0 : -1;
      button.className = selected ? "primary" : "ghost";
    }
    panel.setAttribute("aria-labelledby", selectedId);
    return load();
  }

  function cell(key, value) {
    if (value == null || value === "") return "—";
    if (typeof value === "number") return number.format(value);
    if (key === "actorKind") {
      const actorKey = "queryLog." + value;
      const translated = t(actorKey);
      return translated === actorKey ? value : translated;
    }
    return value;
  }

  function table(report, items) {
    const columns = reports[report];
    const header = el("tr", {}, columns.map((key) => el("th", { scope: "col", text: label(key) })));
    const rows = items.map((item) =>
      el("tr", {}, columns.map((key) => node("td", cell(key, item[key])))),
    );
    const scroll = el("div", { cls: "scroll", tabIndex: 0 }, [
      el("table", { cls: "list" }, [el("thead", {}, [header]), el("tbody", {}, rows)]),
    ]);
    scroll.setAttribute("aria-label", label(report));
    return scroll;
  }

  async function load() {
    const current = ++request;
    const report = active;
    output.replaceChildren(node("p", label("loading"), "empty"));
    try {
      const suffix = filters.size ? "?" + filters : "";
      const { items } = await api(queryAnalyticsPath(scope, report) + suffix);
      if (current !== request || !screen.isConnected) return;
      onAccess(true);
      output.replaceChildren(items.length ? table(report, items) : node("p", label("empty"), "empty"));
    } catch (error) {
      if (current !== request || !screen.isConnected) return;
      if (error.status === 403) onAccess(false);
      if (error.status === 403 && error.code === "ADDON_REQUIRED") {
        const notice = node("p", label("addon"), "notice");
        notice.setAttribute("role", "status");
        screen.replaceChildren(notice);
        return;
      }
      const key = error.status === 400 && error.code === "INVALID_DATE_RANGE" ? "invalid" : "failed";
      const alert = node("p", label(key), "danger");
      alert.setAttribute("role", "alert");
      output.replaceChildren(alert);
    }
  }

  await select(active);
}
