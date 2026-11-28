// Operator departments (spec S1.2) as areas: every department has a landing page that lists ALL of its sub-modules.
// A module with a route opens its screen; a module without one is listed as "not connected yet" (nothing is faked, no dead pages).
// The module lists come from docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md S1.2 / S1.21 (not from other products).
import { t } from "./i18n.js";

// id: i18n key suffix (mod.<id>); route: existing screen or null; adminOnly: only for system_admin
// UI-S130-1 (#1541): S1.30 §2 wins over #1207 B.1: transfer / tour loading under Operations, module prices under Finance, "users" (agencies) left Management
export const DEPARTMENT_MODULES = {
  management: [
    { id: "permissions", route: "users-permissions" },
    { id: "settings", route: "platform-settings", adminOnly: true },
    { id: "brand", route: null },
    { id: "aicenter", route: "ai-center" },
    { id: "aipkg", route: "ai-center" }, // AI module settings / usage per DMC: screen of #1200
    { id: "audit", route: "audit-log" },
    { id: "account", route: "account" },
  ],
  reservations: [
    { id: "bookings", route: "bookings" },
    { id: "search", route: "search" },
    { id: "support", route: "support" },
    { id: "voucher", route: null },
    { id: "proforma", route: null },
    { id: "rebooking", route: null },
  ],
  "product-contracts": [
    { id: "hotels", route: "hotels" },
    { id: "rooms", route: "hotels" }, // room types and meal plans are inside the hotel detail
    { id: "rateplans", route: "hotels" },
    { id: "contractimport", route: "contract-import" },
    { id: "exceptions", route: null },
    { id: "allotment", route: "hotels", tab: "calendar" }, // opens the hotel list; the chosen hotel opens on this tab (#1197)
    { id: "stopsale", route: "hotels", tab: "stop" },
    { id: "spo", route: "hotels", tab: "spo" },
    { id: "policies", route: null }, // min stay / child policy / supplements: not carried by the API yet
    { id: "cancelpolicy", route: "hotels" },
    { id: "pricelist", route: null },
    { id: "publish", route: "hotels" }, // open for sale / publish (S1.26): the hotel detail holds the publications
    { id: "contractmgmt", route: null },
    { id: "markets", route: "markets" },
  ],
  "distribution-pricing": [
    { id: "marketplace", route: "distribution" },
    { id: "visibility", route: null },
    { id: "margins", route: null },
    { id: "pricechain", route: null },
    { id: "benchmark", route: null },
  ],
  finance: [
    { id: "ledger", route: "finance" },
    { id: "collections", route: null },
    { id: "statement", route: "statement" },
    { id: "payschedule", route: null },
    { id: "fx", route: "currencies" },
    { id: "modprice", route: "module-prices", adminOnly: true },
    { id: "credit", route: null },
    { id: "invoices", route: null },
    { id: "expenses", route: null },
    { id: "refunds", route: null },
  ],
  commercial: [
    { id: "dmcmgmt", route: "dmc-management", adminOnly: true },
    { id: "licenses", route: null },
    { id: "legal", route: null },
    { id: "crmpipeline", route: "crm-pipeline" },
    { id: "crmreminders", route: "crm-reminders" },
    { id: "crm360", route: "crm-360" },
    { id: "marketing", route: null },
    { id: "announcements", route: "announcements" },
  ],
  operations: [
    { id: "transferload", route: "transfer-contracts" },
    { id: "tourload", route: "tour-contracts" },
    { id: "transfers", route: "transfer-ops", v1: true },
    { id: "tours", route: "tour-ops", v1: true },
    { id: "guiding", route: null },
    { id: "guestlists", route: null },
    { id: "suppliers", route: null },
    { id: "reminders", route: null },
  ],
  "soon-flight": [
    { id: "flightcontracts", route: null },
    { id: "flightupload", route: null },
    { id: "flightterms", route: null },
    { id: "flightsales", route: null },
    { id: "flighttrack", route: null },
    { id: "flightanalytics", route: null },
    { id: "flightcompetitor", route: null },
  ],
  "soon-hr": [
    { id: "staff", route: null },
    { id: "payroll", route: null },
    { id: "socialsec", route: null },
    { id: "bonus", route: null },
  ],
  integrations: [
    { id: "suppliers-api", route: "integrations" },
    { id: "apiclients", route: null },
    { id: "hotelmatching", route: null },
    { id: "connmonitor", route: null },
    { id: "cacherules", route: null },
    { id: "querylog", route: "query-log", adminOnly: true },
    { id: "querylimits", route: "query-limits", adminOnly: true }, // query limits (S4.15): screen of #1195
    { id: "channelxml", route: null },
  ],
  reports: [
    { id: "reports", route: "reports" },
    { id: "salesprofit", route: null },
    { id: "agencyprofit", route: null },
    { id: "demand", route: null },
    { id: "supplierperf", route: null },
    { id: "servicereports", route: null },
    { id: "aicost", route: null },
  ],
};


// DMC panel (S1.3, S1.2b section 6): the same rule, "every department its own area with all its sub-modules".
// A route that the DMC's menu does not offer (module switched off, screen of a later task) is listed as not connected.
export const DMC_DEPARTMENT_MODULES = {
  "my-products": [
    { id: "hotels", route: "hotels" },
    { id: "rooms", route: "hotels" },
    { id: "rateplans", route: "hotels" },
    { id: "contractimport", route: "contract-import" },
    { id: "exceptions", route: null },
    { id: "allotment", route: "hotels", tab: "calendar" },
    { id: "stopsale", route: "hotels", tab: "stop" },
    { id: "spo", route: "hotels", tab: "spo" },
    { id: "policies", route: null },
    { id: "cancelpolicy", route: "hotels" },
    { id: "pricelist", route: null },
    { id: "publish", route: "hotels" },
  ],
  reservations: [
    { id: "bookings", route: "bookings" },
    { id: "search", route: "search" },
    { id: "support", route: "support" },
    { id: "voucher", route: null },
    { id: "proforma", route: null },
    { id: "rebooking", route: null },
  ],
  operations: [
    { id: "transferload", route: "transfer-contracts" },
    { id: "tourload", route: "tour-contracts" },
    { id: "transfers", route: "transfer-ops", v1: true },
    { id: "tours", route: "tour-ops", v1: true },
    { id: "guiding", route: null },
    { id: "guestlists", route: null },
    { id: "suppliers", route: null },
    { id: "reminders", route: null },
  ],
  finance: [
    { id: "ledger", route: "finance" },
    { id: "creditapprovals", route: "dmc-approvals" },
    { id: "collections", route: null },
    { id: "statement", route: "statement" },
    { id: "payschedule", route: null },
    { id: "sublimits", route: null }, // sub-agency credit limits and payment terms (S1.3)
  ],
  "dmc-subagencies": [{ id: "subagencies", route: "dmc-subagencies" }],
  commercial: [
    { id: "crmpipeline", route: "crm-pipeline" },
    { id: "crmreminders", route: "crm-reminders" },
    { id: "crm360", route: "crm-360" },
  ],
  management: [
    { id: "account", route: "account" },
    { id: "aicenter", route: "ai-center" },
    { id: "audit", route: "audit-log" },
    { id: "usersperms", route: null },
    { id: "brand", route: null }, // brand and domain (S1.5)
    { id: "announcements", route: "announcements" },
    { id: "announcementsinbox", route: null },
  ],
  reports: [{ id: "reports", route: "reports" }],
};

export const v1Modules = (department, dmc = false) => ((dmc ? DMC_DEPARTMENT_MODULES : DEPARTMENT_MODULES)[department] ?? []).filter((m) => m.v1);

// Suggestions found in the research (docs/design/shell-research.md). They are NOT in the specification: they are listed apart,
// clearly marked, never counted, never clickable, so the owner and the tech lead can decide which ones go into the spec.
// The proposal cards were removed from the product UI (owner, 27 Nov): the list lives in docs/ui-reference/dept-2/proposals.md.
export const PROPOSED_MODULES = {};

export const isDepartmentRoute = (route) => typeof route === "string" && route.startsWith("department-");
export const departmentOfRoute = (route) => route.slice("department-".length);

const make = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = String(text);
  if (cls) node.className = cls;
  return node;
};
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ""));

// Renders the landing page of one department. `available(route)` tells which routes the current role may open.
export function renderDepartmentLanding({ view, department, available, open, isSystemAdmin, dmc = false }) {
  const root = view();
  const modules = ((dmc ? DMC_DEPARTMENT_MODULES : DEPARTMENT_MODULES)[department] ?? []).filter((m) => !m.adminOnly || isSystemAdmin);
  const connected = modules.filter((m) => m.route && available(m.route));
  const pending = modules.filter((m) => !(m.route && available(m.route))).sort((a, b) => Number(!!b.v1) - Number(!!a.v1));
  // (a V1 module without a screen is listed first among the not-connected ones)
  const page = make("section", undefined, "dept-landing");
  page.dataset.testid = "department-landing";
  page.dataset.department = department;
  // the one hard fact of the first screen: how many modules are connected
  const fact = make("p", fill(t("dept.count"), { n: connected.length, total: modules.length }), "dept-fact");
  fact.dataset.testid = "department-count";
  page.append(fact);
  const section = (headingKey, list, isOpen) => {
    if (!list.length) return;
    const block = make("section", undefined, "dept-block");
    block.append(make("h2", t(headingKey)));
    const grid = make("ul", undefined, "dept-grid");
    for (const module of list) {
      const item = make("li", undefined, "dept-card" + (isOpen ? "" : " is-pending"));
      item.dataset.testid = "department-module-" + module.id;
      item.append(make("h3", t("mod." + module.id)));
      if (isOpen) {
        const button = make("button", fill(t("dept.open"), { name: t("mod." + module.id) }));
        button.type = "button";
        button.className = "ghost";
        button.addEventListener("click", () => open(module.route, module.tab));
        item.append(button);
      } else {
        item.append(make("p", t(module.v1 ? "dept.v1Soon" : "dept.notConnected"), "dept-state"));
        if (module.v1) item.dataset.v1 = "true";
      }
      grid.append(item);
    }
    block.append(grid);
    page.append(block);
  };
  section("dept.available", connected, true);
  section("dept.pending", pending, false);
  const proposals = PROPOSED_MODULES[department] ?? [];
  if (proposals.length) {
    const block = make("section", undefined, "dept-block dept-proposals");
    block.dataset.testid = "department-proposals";
    block.append(make("h2", t("dept.proposed")), make("p", t("dept.proposalNote"), "dept-state"));
    const grid = make("ul", undefined, "dept-grid");
    for (const id of proposals) {
      const item = make("li", undefined, "dept-card is-pending is-proposal");
      item.dataset.testid = "department-proposal-" + id;
      item.append(make("h3", t("prop." + id)), make("p", t("dept.proposal"), "dept-state"));
      grid.append(item);
    }
    block.append(grid);
    page.append(block);
  }
  root.append(page);
}
