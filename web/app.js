import {
  api,
  download,
  signIn,
  signOut,
  restoreSession,
  session,
  resetSession,
  errText,
} from "./service.js";
import { exportControl } from "./export-control.js";
import { t, setLanguage, getLanguage, hydrateLanguage, saveLanguage } from "./i18n.js";
import { ownAccessCard } from "./users-permissions.js";
import { renderDepartmentLanding, isDepartmentRoute, departmentOfRoute, v1Modules } from "./departments.js";
import { crmPipeline, crmReminders } from "./crm.js";
import { customer360Panel, customer360Screen } from "./customer360.js";
import { renderSupport, casesCard } from "./support.js";
import { createFilterPanel, resetState, fromParams, toParams, matches, sortOffers, factsOf, FILTER_PARAMS } from "./search-filters.js";
import { contractImport } from "./contract-import.js";
import { transferContracts, transferSearchPanel, transferFlightCard } from "./transfer.js";
import { transferOps } from "./transfer-ops.js";
import { inventoryTabs } from "./inventory.js";
import { specialOfferSeal } from "./seal.js";
import { roomType, roomLabel } from "./room-name.js";
import { rowMenu } from "./row-menu.js";
import { moduleMatrix } from "./module-prices.js";
import { tourContracts, tourFilterPanel } from "./tours.js";
import { initDateFields } from "./date-fields.js";
import { markupControls, markupSoon, hideNetState, priceLines } from "./customer-markup.js";
import { usersPermissions, OPERATOR_DEPARTMENT_IDS, departmentLabel } from "./users-permissions.js";
import { statementScreen } from "./statement.js";
import { announcementsScreen, mountAnnouncementInbox } from "./announcements.js";
import { runSecondStep, securityCard } from "./second-factor.js";
import { renderDmcContractSign } from "./dmc-contract-sign.js";
import { openDmcForm, dmcOnboardingDetail } from "./dmc-onboarding.js";
import { renderDmcManagement } from "./dmc-management.js";
import { renderDmcDocuments } from "./dmc-account.js";
import { renderAuditLog } from "./audit-log.js";
import { dmcSubagencies, dmcApprovals } from "./dmc-panel.js";
import { reports, integrations, labelled, input } from "./reports.js";
import { aiCenter, createAgentDrawer } from "./ai-center.js";
import { agents as aiAgents, agentIcon } from "./ai-agent-icons.js";
import { renderQueryLog } from "./query-log.js";
import { queryLimits } from "./query-limits.js";
import { listFilter } from "./list-filter.js";
import { devRequestViews } from "./dev-requests.js";
import { tourOps } from "./tour-ops.js";
import { attachTourSearch } from "./tour-search.js";
import { finance } from "./finance.js";
import { renderDashboard } from "./dashboard.js";
const applyTranslations = () => {
  for (const e of document.querySelectorAll("[data-i18n]"))
    e.textContent = t(e.dataset.i18n);
  for (const e of document.querySelectorAll("[data-i18n-label]"))
    e.setAttribute("aria-label", t(e.dataset.i18nLabel));
  const languageSelect = document.getElementById("headerLangSelect"); // UI-S130-1 (#1541, S1-348): ONE language dropdown, in the top bar
  if (languageSelect) languageSelect.value = getLanguage();
};
setLanguage();
const $ = (id) => document.getElementById(id),
  node = (tag, text, cls) => {
    const n = document.createElement(tag);
    if (text !== undefined) n.textContent = String(text);
    if (cls) n.className = cls;
    return n;
  };
const el = (tag, props = {}, children = []) => {
  const n = node(tag, props.text, props.cls);
  for (const [k, v] of Object.entries(props)) {
    if (k === "text" || k === "cls" || v === undefined) continue;
    if (k === "testid") n.dataset.testid = v;
    else if (k === "onClick") n.addEventListener("click", v);
    else if (k === "onChange") n.addEventListener("change", v);
    else n[k] = v;
  }
  for (const c of children) n.append(c);
  return n;
};
const btn = (label, fn, primary = false, testid) =>
  el("button", {
    text: label,
    cls: primary ? "primary" : "ghost",
    type: "button",
    testid,
    onClick: fn,
  });
const field = (label, name, type = "text", value = "", testid, opts = {}) =>
  el("label", {}, [
    node("span", label),
    el(type === "textarea" ? "textarea" : "input", {
      name,
      type: type === "textarea" ? undefined : type,
      value,
      testid,
      placeholder: opts.placeholder,
      required: opts.required ?? !["search", "number"].includes(type),
    }),
  ]);
const tf = (key, vars = {}) =>
  t(key).replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
const card = (title, content) =>
  el("section", { cls: "card" }, [node("h2", title), content]);
const wrap = (...children) => el("div", {}, children);
const show = (id, yes) => $(id).classList.toggle("hidden", !yes);
const view = () => $("view");
const clear = () => {
  document.body.classList.remove("hs-page");
  view().classList.remove("hs-stage");
  view().replaceChildren();
};
let toastTimer = 0;
const message = (s) => {
  const t = $("toast");
  clearTimeout(toastTimer);
  t.classList.remove("toast-ok");
  t.textContent = s;
  show("toast", !!s);
};
// UI-COMPACT-1 (#1412): "Kaydedildi" is a small bottom-right note that leaves after ~2 s and never covers content; errors keep using message().
const saved = (s) => {
  message(s);
  const t = $("toast");
  t.classList.add("toast-ok");
  toastTimer = setTimeout(() => { if (t.textContent === s) message(""); }, 2000);
};
function roleName(role) {
  const key = "role." + role;
  const label = t(key);
  return label === key ? role : label;
}
const dateTR = (s) =>
  typeof s === "string" && /^\d{4}-\d\d-\d\d/.test(s)
    ? s.slice(8, 10) + "." + s.slice(5, 7) + "." + s.slice(0, 4)
    : String(s ?? "");
const money = (value, currency) =>
  String(value ?? "—") + " " + String(currency ?? "");
// #1577 step 6 (S1-373): search results show numbers and money in the user's format (TR 301,17 EUR; EN 301.17 EUR) and board names, not codes
const NUMBER_LOCALES = { tr: "tr-TR", en: "en-GB", ar: "ar-u-nu-latn", ru: "ru-RU" };
const moneyLocal = (value, currency) => { const n = Number(value); if (value === null || value === undefined || value === "" || !Number.isFinite(n)) return "—";
  return new Intl.NumberFormat(NUMBER_LOCALES[getLanguage()] ?? "en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n).replace(/[\u200e\u200f\u061c]/g, "") + " " + String(currency ?? ""); };
const BOARD_CODES = ["RO", "BB", "HB", "FB", "AI", "UAI"];
const boardName = (value) => { const code = String(value ?? "").trim().toUpperCase(); return BOARD_CODES.includes(code) ? t("board." + code) : String(value ?? ""); };
const today = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
};
const plus = (d, n) => {
  const v = new Date(d + "T12:00:00Z");
  v.setUTCDate(v.getUTCDate() + n);
  return v.toISOString().slice(0, 10);
};
const nights = (a, b) =>
  Math.round(
    (Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000,
  );
const navAgency = [
  ["search", "Search"],
  ["soon-my-products", "My Products"],
  ["bookings", "Reservations"],
  ["statement", "Account statement"],
  ["soon-balance", "Finance"],
  ["my-requests", "Requests"], // #1131: any user sees what it asked for
  ["account", "Account"],
];
const navAdmin = [
  ["dashboard", "Panel"],
  ["search", "Arama"],
  ["bookings", "Rezervasyonlar"],
  ["hotels", "Oteller"],
  ["contract-import", "Sözleşme yükle"],
  ["transfer-contracts", "Transfer sözleşmesi yükle"],
  ["tour-contracts", "Tur yükle"],
  ["markets", "Pazarlar"],
  ["agencies", "Acenteler ve kullanıcılar"],
  ["currencies", "Para birimleri ve kurlar"],
  ["account", "Hesabım"],
  ["transfer-ops", "Transfer operasyonu"],
  ["tour-ops", "Tur operasyonu"],
  ["soon-flight", "Uçak · Yakında"],
  ["finance", "Cari"],
  ["reports", "Raporlar"],
  ["soon-rebooking", "Rebooking · Yakında"],
  ["soon-h2h", "Entegrasyonlar / H2H · Yakında"],
  ["soon-brand", "Platform markası · Yakında"],
];
// UI-S130-1 (#1541): the operator menu follows S1.30 §2 (it wins over #1207 B.1): Panel · Yönetim · Ürün · Dağıtım ve Fiyatlandırma · Rezervasyon ·
// Operasyon · Charter (muted) · Finans · Ticari · İK · Entegrasyonlar · Raporlar. No job in two menus: transfer / tour loading live under Operasyon
// only, module prices under Finans, "Acenteler ve kullanıcılar" left the menu (DMCs: Ticari -> DMC Yönetimi; users: Yönetim -> Kullanıcılar ve yetkiler).
const operatorDepartments = [
  ["dashboard", "Panel"],
  ["management", "Management", ["users-permissions", "platform-settings", "account", "ai-center", "dev-requests", "my-requests", "audit-log", "soon-brand"]],
  ["product-contracts", "Product", ["hotels", "contract-import", "markets"]],
  ["distribution-pricing", "Distribution & Pricing", ["distribution"]],
  ["reservations", "Reservations", ["bookings", "search", "support"]],
  ["operations", "Operations", ["transfer-contracts", "tour-contracts", "transfer-ops", "tour-ops"]],
  ["soon-flight", "Charter", [], "soon"],
  ["finance", "Finance", ["finance", "statement", "currencies", "module-prices"]],
  ["commercial", "Commercial", ["dmc-management", "crm-pipeline", "crm-reminders", "crm-360", "announcements"]], // DMC Management (#896) first, then the CRM screens
  ["soon-hr", "HR", [], "soon"],
  ["integrations", "Integrations", ["integrations", "query-log", "query-limits"]],
  ["reports", "Reports", ["reports"]],
];
// UI-S130-1: screens that left the menu but whose job has no other home yet stay reachable (from their owning screen and existing links), never from
// a second menu entry. "agencies" holds the create-user / create-agency forms; Yönetim -> Kullanıcılar ve yetkiler links to it.
const operatorHiddenRoutes = new Set(["agencies"]);
// S1.30 §2 entries that have no screen yet: shown muted at the end of their department, never a dead screen
const mutedEntries = { commercial: ["soon-legal", "soon-my-commercial"] };
// UI-S130-1 (#1541): the DMC panel uses the same screens and the same rule (S1.30 §3.1): "My Products" holds hotels, hotel contract upload; transfer / tour
// loading sits under Operasyon with the operations boards
const dmcDepartments = [
  ["dashboard", "Dashboard"],
  ["management", "Management", ["account", "ai-center", "my-requests", "audit-log", "announcements"]], // a DMC announces to its own sub-agencies from Management (no CRM needed)
  ["my-products", "My Products", ["hotels", "contract-import"]],
  ["reservations", "Reservations", ["bookings", "search", "support"]],
  ["operations", "Operations", ["transfer-contracts", "tour-contracts", "transfer-ops", "tour-ops"]],
  ["finance", "Finance", ["finance", "statement", "dmc-approvals"]],
  ["dmc-subagencies", "My Sub-agencies", ["dmc-subagencies"]],
  ["commercial", "Commercial", ["crm-pipeline", "crm-reminders", "crm-360"]],
  ["reports", "Reports", ["reports"]],
];
const dmcRouteModules = {
  hotels: "hotel",
  "contract-import": "hotel",
  "transfer-contracts": "transfer",
  "tour-contracts": "tour",
  statement: "finance",
  bookings: "reservations",
  search: "reservations",
  support: "reservations",
  "transfer-ops": "transfer",
  "tour-ops": "tour",
  finance: "finance",
  "dmc-approvals": "finance",
  "crm-pipeline": "crm",
  "crm-reminders": "crm",
  "crm-360": "crm",
  reports: "reports",
};
let dmcModules = {};
let canLoadProducts = false;
let page = "",
  bookingRows = [],
  offers = [],
  searchRequest = null,
  searchRooms = [{ adults: 2, ages: [] }],
  quote = null,
  bookingKey = null,
  selectedBooking = null;
const isAgency = () => session.user?.role === "sub_agency";
const bookingBase = () =>
  isAgency() ? "/api/agency/bookings" : "/api/backoffice/bookings";
// Marketplace distribution rules (operator only): which seller DMC's hotels are open or closed to which buyer DMC's sub-agencies.
async function distribution() {
  if (!isOperator()) {
    view().append(
      card(
        "Yetki gerekli",
        node("p", "Bu işlem için platform yöneticisi yetkisi gerekir."),
      ),
    );
    return;
  }
  const [rulesData, agenciesData, hotelsData] = await Promise.all([
    api("/api/admin/distribution-rules"),
    api("/api/admin/agencies"),
    api("/api/backoffice/hotels"),
  ]);
  const rules = rulesData.items || [],
    masters = (agenciesData.items || []).filter((a) => a.type === "master"),
    hotels = hotelsData.items || [];
  view().append(
    card(
      t("l10n.howDoesItWork"),
      wrap(
        node(
          "p",
          t("l10n.aRuleOpensOrCloses"),
        ),
        node(
          "p",
          t("l10n.ifAPublicationWasOpened"),
        ),
      ),
    ),
  );
  const list = el("div", { cls: "scroll", testid: "dist-rules-list" }),
    table = el("table", { cls: "list" }),
    head = el("tr");
  for (const x of [
    "Satıcı DMC",
    "Alıcı",
    "Otel",
    "Karar",
    "Platform kârı %",
    t("l10n.status"),
    "Not",
    "İşlem",
  ])
    head.append(node("th", x));
  table.append(head);
  const patch = async (id, body) => {
    try {
      await api("/api/admin/distribution-rules/" + encodeURIComponent(id), {
        method: "PATCH",
        body,
      });
      await go("distribution");
    } catch (e) {
      fail(e);
    }
  };
  for (const r of rules) {
    const tr = el("tr", { testid: "dist-rule-row" });
    for (const x of [
      r.seller_name,
      r.buyer_name || "Tüm DMC'ler",
      r.hotel_name || "Tüm oteller",
      r.effect === "allow" ? "Açık" : "Kapalı",
      r.effect === "allow" ? String(r.platform_margin_percent ?? 0) : "—",
      r.active ? "Aktif" : "Pasif",
      r.note || "—",
    ])
      tr.append(node("td", x));
    const remove = btn(
      "Sil",
      async () => {
        if (remove.dataset.armed !== "1") {
          remove.dataset.armed = "1";
          remove.textContent = "Silmek için tekrar basın";
          return;
        }
        try {
          await api(
            "/api/admin/distribution-rules/" + encodeURIComponent(r.id),
            { method: "DELETE" },
          );
          await go("distribution");
        } catch (e) {
          fail(e);
        }
      },
      false,
      "dist-rule-delete",
    );
    tr.append(
      el("td", {}, [
        btn(
          r.active ? "Pasifleştir" : "Etkinleştir",
          () => patch(r.id, { active: !r.active }),
          false,
          "dist-rule-toggle",
        ),
        btn(
          r.effect === "allow" ? "Kapalı yap" : "Açık yap",
          () =>
            patch(r.id, { effect: r.effect === "allow" ? "deny" : "allow" }),
          false,
          "dist-rule-effect-toggle",
        ),
        remove,
      ]),
    );
    table.append(tr);
  }
  list.append(
    rules.length
      ? table
      : node(
          "p",
          t("l10n.thereAreNoDistributionRules"),
        ),
  );
  view().append(card(t("l10n.distributionRulesCount").replace("{n}", rules.length), list));
  if (masters.length < 2) {
    view().append(
      card(
        t("l10n.newRule"),
        node("p", t("l10n.atLeastTwoDmcsAre")),
      ),
    );
    return;
  }
  const option = (v, t) => el("option", { value: v, text: t });
  const seller = el(
    "select",
    { name: "sellerAgencyId", testid: "dist-rule-seller", required: true },
    masters.map((a) => option(a.id, a.name + (a.active ? "" : " (pasif)"))),
  );
  const buyer = el("select", {
    name: "buyerAgencyId",
    testid: "dist-rule-buyer",
  });
  const hotel = el("select", { name: "hotelId", testid: "dist-rule-hotel" });
  const effect = el("select", { name: "effect", testid: "dist-rule-effect" }, [
    option("allow", "Açık (satışa aç)"),
    option("deny", "Kapalı (satışa kapat)"),
  ]);
  const margin = el("input", {
    name: "platformMarginPercent",
    type: "number",
    min: "0",
    max: "100",
    step: "0.001",
    value: "0",
    testid: "dist-rule-margin",
  });
  const note = el("input", {
    name: "note",
    type: "text",
    maxLength: 500,
    testid: "dist-rule-note",
  });
  const refill = () => {
    buyer.replaceChildren(
      option("", "Tüm DMC'ler"),
      ...masters
        .filter((a) => a.id !== seller.value)
        .map((a) => option(a.id, a.name)),
    );
    hotel.replaceChildren(
      option("", "Tüm oteller"),
      ...hotels
        .filter((h) => h.owner_agency_id === seller.value)
        .map((h) => option(h.id, h.name)),
    );
  };
  seller.addEventListener("change", refill);
  refill();
  const labeled = (text, control) =>
    el("label", {}, [node("span", text), control]);
  const form = el("form", { testid: "dist-rule-form" }, [
    labeled("Satıcı DMC", seller),
    labeled("Alıcı DMC", buyer),
    labeled("Otel", hotel),
    labeled("Karar", effect),
    labeled("Platform kârı (%)", margin),
    labeled("Not (isteğe bağlı)", note),
    el("button", {
      text: "Kuralı kaydet",
      type: "submit",
      cls: "primary",
      testid: "dist-rule-save",
    }),
  ]);
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const raw = formValues(form);
    try {
      await api("/api/admin/distribution-rules", {
        method: "POST",
        body: {
          sellerAgencyId: raw.sellerAgencyId,
          buyerAgencyId: raw.buyerAgencyId || null,
          hotelId: raw.hotelId || null,
          effect: raw.effect,
          ...(raw.effect === "allow"
            ? { platformMarginPercent: Number(raw.platformMarginPercent) }
            : {}),
          note: raw.note || "",
        },
      });
      message("Kural kaydedildi.");
      await go("distribution");
    } catch (e) {
      fail(e);
    }
  };
  view().append(card(t("l10n.newRule"), form));
}
function hotelDeleteReason(e) {
  if (e && e.code === "HOTEL_NOT_EMPTY") {
    const parts = [];
    if (e.contracts) parts.push(e.contracts + " kontrat");
    if (e.inventoryDays) parts.push(e.inventoryDays + " envanter günü");
    if (e.publications) parts.push(e.publications + " yayın");
    if (e.bookings) parts.push(e.bookings + " rezervasyon");
    if (!parts.length && e.status)
      return (
        'Otel silinemez: durum "' +
        e.status +
        '". Yalnızca taslak/pasif ve boş otel silinebilir.'
      );
    return "Otel silinemez, önce kaldırın: " + parts.join(", ");
  }
  return errText(e);
}
function fail(e) {
  if (e.status === 401) {
    resetSession();
    setAuth(false);
    message("Oturum sona erdi. Yeniden giriş yapın.");
    return;
  }
  message(errText(e));
}
const atlas = aiAgents.find(agent => agent.id === "owner-assistant");
const atlasTrigger = $("aiAssistBtn");
const departmentTrigger = $("departmentAgentBtn");
const screenAgents = new Map([
  ["bookings", "DESK"], ["booking-detail", "DESK"],
  ["finance", "LEDGER"], ["soon-balance", "LEDGER"], ["statement", "LEDGER"],
  ["distribution", "YIELD"], ["hotels", "YIELD"], ["hotel-detail", "YIELD"],
  ["integrations", "LINK"], ["search", "SCOUT"],
  ["contract-detail", "GUARD"], ["dmc-approvals", "GUARD"],
]);
atlasTrigger.innerHTML = agentIcon(atlas, undefined, "header-atlas-frame");
document.body.append(atlasTrigger);
const atlasBadge = document.createElement("span");
atlasBadge.className = "atlas-pending-badge";
atlasBadge.hidden = true;
atlasBadge.setAttribute("aria-hidden", "true");
atlasTrigger.append(atlasBadge);
const atlasDidBadge = document.createElement("span"); // #1127: how many automatic actions can still be undone (the feed's "can be undone" count)
atlasDidBadge.className = "atlas-did-badge";
atlasDidBadge.hidden = true;
atlasDidBadge.dataset.testid = "atlas-did-badge";
atlasDidBadge.setAttribute("aria-hidden", "true");
atlasTrigger.append(atlasDidBadge);
let atlasDrawer;
let departmentDrawer;
let capabilityCheck = 0;
let enabledAgents = new Set();

function setAgentVisible(trigger, visible) {
  trigger.hidden = !visible;
  trigger.classList.toggle("hidden", !visible);
}

function departmentAgent(screenId) {
  if (screenId === "search" && !isOperator()) return;
  return aiAgents.find(agent => agent.name === screenAgents.get(screenId));
}

function renderAgentTriggers() {
  const showAtlas = session.user?.role === "system_admin" && enabledAgents.has(atlas.id);
  setAgentVisible(atlasTrigger, showAtlas);
  if (!showAtlas) atlasDrawer?.close({ preserve: true });
  else if (!atlasTrigger.classList.contains("ai-chat-open")) openAtlas(true);

  const agent = departmentAgent($("pageTitle").dataset.screenId);
  const visible = Boolean(agent && enabledAgents.has(agent.id));
  setAgentVisible(departmentTrigger, visible);
  if (!visible) {
    departmentDrawer?.close();
    return;
  }
  departmentTrigger.setAttribute("aria-label", agent.name);
  departmentTrigger.innerHTML = agentIcon(agent, undefined, "department-agent-frame");
}

async function refreshAgentCapabilities() {
  const check = ++capabilityCheck;
  const user = session.user;
  // /api/ai/agents is operator-only (DMC and sub-agency would just get a 404 on every page)
  const data = ["system_admin", "back_office"].includes(session.user?.role) ? await api("/api/ai/agents").catch(() => null) : null; // S1-191 (tech-lead decision, #1210): the operator roles read the agent list (server/ai/center-routes.ts lets them); a DMC / sub-agency never asks (it would get a 404)
  if (check !== capabilityCheck || session.user !== user) return;
  enabledAgents = new Set(data?.configured === true
    ? (data.items ?? []).filter(item => item.enabled === true && item.locked !== true && item.state !== "locked").map(item => item.id)
    : []);
  renderAgentTriggers();
  atlasBadge.hidden = true;
  atlasDidBadge.hidden = true;
  atlasTrigger.setAttribute("aria-label", "ATLAS");
  if (user?.role !== "system_admin" || !enabledAgents.has(atlas.id)) return;
  const approvals = await api("/api/ai/approvals?state=pending").catch(() => null);
  if (check !== capabilityCheck || session.user !== user) return;
  const pending = approvals?.items ?? [];
  atlasBadge.hidden = pending.length === 0;
  atlasBadge.textContent = pending.length > 99 ? "99+" : String(pending.length);
  const critical = pending.some(item => item.risk === "high");
  atlasBadge.classList.toggle("critical", critical);
  if (pending.length) atlasTrigger.setAttribute("aria-label", `ATLAS · ${t("ai.pending")} · ${pending.length}`);
  const did = await api("/api/ai/atlas/undo?state=available").catch(() => null); // 404 until the server of #1172 is merged: no badge
  if (check !== capabilityCheck || session.user !== user) return;
  const done = did?.items?.length ?? 0;
  atlasDidBadge.hidden = done === 0;
  atlasDidBadge.textContent = done > 99 ? "99+" : String(done);
  if (done) atlasTrigger.setAttribute("aria-label", `${atlasTrigger.getAttribute("aria-label")} · ${t("atl.badge").replace("{n}", done)}`);
}

function assistantContext() {
  const { screenId, recordId } = $("pageTitle").dataset;
  if (!screenId) return;
  const context = { screenId };
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(recordId)) {
    context.recordId = recordId;
  }
  return context;
}

function openAtlas(restore = false) {
  if (atlasTrigger.hidden || !assistantContext()) return;
  const user = session.user;
  const storageKey = user?.id ? "bed4book.atlas." + JSON.stringify([user.agencyId, user.id]) : undefined;
  atlasDrawer ??= createAgentDrawer({
    parent: document.body, id: "header-atlas-drawer", api, message, errText, floating: true,
  });
  atlasDrawer.open(atlas, atlasTrigger, {
    context: assistantContext, prompts: ["ai.prompt.ATLAS", "ai.prompt.ATLAS.alerts", "ai.prompt.ATLAS.salesExcel", "ai.prompt.ATLAS.arrivalsPdf"], storageKey, restore,
  });
}
atlasTrigger.setAttribute("aria-expanded", "false");
atlasTrigger.addEventListener("click", () => openAtlas());

departmentTrigger.addEventListener("click", () => {
  const context = assistantContext();
  if (departmentTrigger.hidden || !context) return;
  const agent = departmentAgent(context.screenId);
  if (!agent || !enabledAgents.has(agent.id)) return;
  departmentDrawer ??= createAgentDrawer({
    parent: document.body, id: "department-agent-drawer", api, message, errText,
  });
  departmentDrawer.open(agent, departmentTrigger, { context, prompts: ["ai.prompt." + agent.name] });
});

let dmcContractLanding = false;
const isDmcContractGate = (error) =>
  error.status === 403 && ["DMC_PANEL_CLOSED", "DMC_CONTRACT_OUT_OF_TERM"].includes(error.code);

async function showAuthenticatedApp() {
  dmcModules = {};
  dmcContractLanding = false;
  canLoadProducts = false;
  hydrateLanguage();
  try {
    const profile = await api("/api/me");
    hydrateLanguage(profile.language);
    canLoadProducts = isAgency() && profile.canLoadProducts === true;
    // UI-PROFILE-1 (#1544): /api/me (#985) carries the operator's departments and visible modules; after a page reload the session alone does not,
    // so the menu (S1-014 / S1-321) and the profile read them from here too. Name / e-mail are taken only when the server sends them.
    if (session.user && Array.isArray(profile.departments)) Object.assign(session.user, { departments: profile.departments, modules: Array.isArray(profile.modules) ? profile.modules : [] });
    if (session.user) for (const k of ["name", "email"]) if (typeof profile[k] === "string" && profile[k]) session.user[k] = profile[k];
  } catch (error) {
    if (error.status === 401) {
      fail(error);
      return;
    }
  }
  if (isDmc()) {
    try {
      await api("/api/me");
      const permissions = await api("/api/dmc/permissions");
      dmcModules = permissions.modules || {};
    } catch (error) {
      if (isDmcContractGate(error)) dmcContractLanding = true;
      else if (error.status === 401) {
        fail(error);
        return;
      }
    }
    // TODO(#405): Add DMC contract review and signing when the DMC-scoped read endpoint lands.
  }
  setAuth(true);
  // the header bell is the announcement box (S1-019) for RECEIVERS only: system_admin sends and never receives, so it does not read /api/announcements
  // (#1140 review 1, the rule of #1210 @e8c3cbea)
  if (!dmcContractLanding) { void refreshAgentCapabilities(); if (session.user?.role !== "system_admin") void mountAnnouncementInbox({ api }); }
  return openLocation();
}
function setAuth(ok) {
  document.body.classList.toggle("app-stage", !!ok && !dmcContractLanding);
  document.body.classList.toggle("dmc-landing", !!ok && dmcContractLanding); // a closed DMC sees the completion screen alone, no menu column
  applyTranslations();
  document.body.classList.toggle("department-session", !!ok && departments().length > 0);
  show("login", !ok);
  show("app", ok);
  show("userMenu", ok);
  if (!ok) {
    hydrateLanguage();
    $("userMenuPanel").hidden = true;
    $("userMenuToggle").setAttribute("aria-expanded", "false");
    $("userMenuStatus").textContent = "";
  }
  applyTranslations();
  show("headerNav", ok && !dmcContractLanding);
  $("menuToggle").classList.toggle("hidden", !ok || dmcContractLanding);
  if (ok && !dmcContractLanding) nav();
  else {
    capabilityCheck++;
    enabledAgents.clear();
    atlasBadge.hidden = true;
    atlasTrigger.setAttribute("aria-label", "ATLAS");
    renderAgentTriggers();
  }
}
const isOperator = () =>
  ["system_admin", "back_office"].includes(session.user?.role);
const isDmc = () => session.user?.role === "master_agency";
const departments = () => {
  if (isOperator()) {
    // S1-014: a back_office user sees only the departments it is a member of (from /api/me); an unassigned department is not shown.
    const own = session.user?.role === "back_office" && Array.isArray(session.user?.departments) ? new Set(session.user.departments) : null;
    // UI-PROFILE-1 (#1544, S1-321): page-level filtering waits for the server: /api/me (#985) sends module names in each department template's own
    // vocabulary, with no page mapping, so pages are filtered by department membership only (never guessed); the pages are listed in the PR
    return own ? operatorDepartments.filter(([id]) => id === "dashboard" || own.has(id.replace(/^soon-/, ""))) : operatorDepartments;
  }
  if (isAgency()) {
    return navAgency.filter(([id]) => id !== "soon-my-products" || canLoadProducts);
  }
  if (isDmc()) {
    const enabled = (route) => {
      const module = dmcRouteModules[route];
      return !module || dmcModules[module] === true;
    };
    return dmcDepartments
      .map(([id, label, routes, soon]) => [id, label, routes?.filter(enabled), soon])
      .filter(([id, , routes]) => routes ? routes.length > 0 : enabled(id));
  }
  return [];
};
// Platform operator screens sit after "Acenteler ve kullanıcılar": company details (system admin only) and marketplace distribution.
function adminNav() {
  const extra = [];
  if (session.user?.role === "system_admin")
    extra.push(
      ["platform-settings", t("l10n.companyDetails")],
      ["module-prices", t("nav.module-prices")],
      ["query-log", "Sorgu kayıtları"],
      ["query-limits", t("nav.query-limits")],
      ["dmc-management", "DMC yönetimi"],
      ["integrations", "Entegrasyonlar"],
    );
  if (isOperator())
    extra.push(
      ["distribution", "Pazar yeri dağıtımı"],
    );
  if (isOperator()) extra.push(["users-permissions", "Kullanıcılar ve yetkiler"]);
  if (isOperator() || isDmc()) extra.push(["statement", "Hesap ekstresi"], ["announcements", "Duyurular"]);
  if (isOperator() || isDmc()) extra.push(["ai-center", "AI Center"], ["audit-log", "Denetim kaydı"], ["support", "Destek"]);
  if (isOperator()) extra.push(["dev-requests", t("nav.dev-requests")]); // #1131: owner side of the development request box
  if (isOperator() || isDmc()) extra.push(["my-requests", t("nav.my-requests")]); // #1131: requester side, for any user (S1.20)
  // CRM (S1.21): the operator always; a DMC only when the operator switched the module on (S1-190)
  if (isOperator() || (isDmc() && dmcModules.crm === true))
    extra.push(["crm-pipeline", "Satış hattı"], ["crm-reminders", "Hatırlatma kuralları"], ["crm-360", "Müşteri 360"]);
  if (isDmc())
    extra.push(
      ["dmc-subagencies", "Alt acentelerim"],
      ["dmc-approvals", "Kredi onayları"],
    );
  return [...navAdmin.slice(0, 7), ...extra, ...navAdmin.slice(7)];
}
// Items that only say "Yakında" do nothing: they are not shown (owner report 25 Nov). Groups left empty disappear with them.
const placeholder = (items, id) => /Yakında/.test(items.get(id) ?? "");
function navigation() {
  const all = new Map(isAgency() ? navAgency : adminNav());
  const items = new Map([...all].filter(([id]) => !placeholder(all, id)));
  // Departments the specification defines (S1.2) stay in the menu even when none of their screens is built yet:
  // they are shown muted and not clickable ("soon"); no dead placeholder screens are reachable.
  const groups = departments()
    .filter(([id, , routes, soon]) => soon || (!placeholder(all, id) && (routes || items.has(id))))
    .map(([id, label, routes, soon]) => {
      const kept = routes?.filter((route) => items.has(route));
      const onlyPlaceholders = Boolean(routes?.length) && !kept.length && routes.every((route) => placeholder(all, route));
      return [id, label, kept, soon || onlyPlaceholders ? "soon" : undefined];
    })
    .filter(([, , routes, soon]) => soon || !routes || routes.length > 0);
  return { items, groups };
}
const detailRoutes = new Map([
  ["booking-detail", { parent: "bookings", render: renderBookingDetail }],
  ["dmc-detail", { parent: "dmc-management", render: async (id) => {
    const host = view(); // #959 review 1: the node of THIS page, captured before the await
    await dmcOnboardingDetail({ id, api, el, node, card, view, btn, field, go });
    // the user may have left while the DMC loaded: never append the CRM card to another screen
    const params = new URLSearchParams(location.search);
    if (!host.isConnected || params.get("page") !== "dmc-detail" || params.get("id") !== String(id)) return;
    // UI-CRM-2: the account's CRM area (same component as Commercial -> Customer 360)
    host.append(card(t("crm2.panelTitle"), customer360Panel({ api, account: { id }, open: () => go("crm-360", "pushState", null, new URLSearchParams({ account: id })) })));
  } }],
  ["hotel-detail", { parent: "hotels", render: renderHotelDetail }],
  ["contract-detail", { parent: "hotels", render: renderContractDetail }],
  ["hotel", { parent: "search", render: renderHotelPage }], // UI-SEARCH-HOTEL-1 (#1557): one hotel and its room options, in its own tab
]);
function openLocation() {
  if (dmcContractLanding) {
    const title = $("pageTitle");
    title.textContent = "";
    delete title.dataset.screenId;
    delete title.dataset.recordId;
    clear();
    // #896: the contract, then the account steps (gates and the four documents) on the same closed-panel screen
    const host = view();
    return renderDmcContractSign({ view: host, api, el, fail }).then(() => renderDmcDocuments({ view: host, api, agencyId: session.user?.agencyId }));
  }
  const params = new URLSearchParams(location.search);
  const requested = params.get("page");
  const detail = detailRoutes.get(requested);
  const recordId = detail ? params.get("id") : null;
  const route = detail?.parent ?? requested;
  const { items, groups } = navigation();
  const allowed = groups.length
    ? groups.some(([id, , routes]) => routes ? routes.includes(route) : id === route)
      || (isOperator() && operatorHiddenRoutes.has(route) && items.has(route))
      || ((isOperator() || isDmc()) && isDepartmentRoute(route) && groups.some(([id]) => id === departmentOfRoute(route)))
    : items.has(route);
  const start = isAgency() ? "search" : "dashboard";
  // UI-PROFILE-1 (#1544, owner 29 Nov: every user has a profile in Hesabım): the account page is open to every signed-in user, whatever the departments
  if (route === "account" && session.user) return go("account", "replaceState");
  // UI-PROFILE-1 (#1544, S1-321): an operator page the user has no permission for says "no access" at its own address (the menu does not offer it)
  if (!allowed && isOperator() && operatorDepartments.some(([, , routes]) => routes?.includes(route))) {
    page = route; nav(); clear();
    $("pageTitle").textContent = t("profile.noAccessTitle");
    view().append(el("section", { cls: "card", testid: "no-access" }, [node("h2", t("profile.noAccessTitle")), node("p", t("profile.noAccess"), "muted")]));
    return;
  }
  // #1133 review 1 (S1-321): opening users and permissions without the right shows the page's own no-access state (usersPermissions gates itself),
  // instead of silently landing on the dashboard
  if (!allowed && (route === "users-permissions" || route === "announcements") && !detail) return go(route, "replaceState"); // #1140 review 5: announcements gates itself too
  if (!allowed || (detail && !recordId)) return go(start, "replaceState");
  // Customer 360 keeps ?account= on a direct load (the link from the account screen and a bookmark both use it)
  const keep = route === "crm-360" && params.has("account") ? new URLSearchParams({ account: params.get("account") }) : undefined;
  return go(requested, "replaceState", recordId,
    route === "bookings" && !isAgency() ? bookingFilters(params) : keep);
}
function navLabel(id, fallback) {
  const key = id.startsWith("nav.") || id.startsWith("department.") ? id : "nav." + id;
  const label = t(key);
  return label === key ? fallback : label;
}
const NAV_ICONS = {
  support: '<path d="M4 13a8 8 0 0 1 16 0v4a2 2 0 0 1-2 2h-2v-6h4M4 13v4a2 2 0 0 0 2 2h2v-6H4"/>',
  "audit-log": '<path d="M6 3h9l3 3v15H6zM9 11h6M9 15h6M9 7h3"/>',
  "dmc-management": '<path d="M3 21V8l9-5 9 5v13M9 21v-6h6v6M3 21h18"/>',
  "crm-pipeline": '<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="10" rx="1.5"/><rect x="17" y="4" width="4" height="6" rx="1.5"/>',
  "crm-reminders": '<path d="M6 17h12l-1.5-2V11a4.5 4.5 0 0 0-9 0v4L6 17zM10 20a2 2 0 0 0 4 0"/>',
  "crm-360": '<circle cx="12" cy="8" r="3.5"/><path d="M4.5 20c0-4 3.4-6.5 7.5-6.5s7.5 2.5 7.5 6.5"/>',
  commercial: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>',
  flight: '<path d="M2 16l20-6-20-6 3 6-3 6zM5 10h8"/>',
  hr: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17.5" cy="9" r="2.4"/><path d="M16.5 14.2c2.6.2 4.5 2.2 4.5 4.8"/>',
  dashboard: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  bookings: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  hotels: '<path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 11h4a1 1 0 0 1 1 1v9M2 21h20M8 8h3M8 12h3M8 16h3"/>',
  statement: '<path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6M9 13h8M9 17h8"/>',
  announcements: '<path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/>',
  "module-prices": '<path d="M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
  "users-permissions": '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M16 11h6"/>',
  "tour-ops": '<path d="M12 21s-6-5.2-6-10a6 6 0 0 1 12 0c0 4.8-6 10-6 10z"/><circle cx="12" cy="11" r="2.2"/>',
  "transfer-ops": '<path d="M3 13l2-5a2 2 0 0 1 2-1h10a2 2 0 0 1 2 1l2 5v4h-2M3 13v4h2M3 13h18"/><circle cx="7.5" cy="17" r="1.5"/><circle cx="16.5" cy="17" r="1.5"/>',
  "tour-contracts": '<path d="M12 21s-6-5.3-6-10a6 6 0 0 1 12 0c0 4.7-6 10-6 10z"/><circle cx="12" cy="11" r="2.2"/>',
  "transfer-contracts": '<path d="M3 13l2-5a2 2 0 0 1 2-1h10a2 2 0 0 1 2 1l2 5v4h-2M3 13v4h2M3 13h18"/><circle cx="7.5" cy="17" r="1.5"/><circle cx="16.5" cy="17" r="1.5"/>',
  "contract-import": '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M12 17v-6m-3 3 3-3 3 3"/>',
  markets: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  agencies: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>',
  currencies: '<circle cx="12" cy="12" r="9"/><path d="M14.8 9a3.2 3.2 0 0 0-5.6 1c0 3 5.6 1.5 5.6 4.5a3.2 3.2 0 0 1-5.6 1M12 6.5v1.2m0 8.6v1.2"/>',
  account: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>',
  finance: '<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18M16 15h2"/>',
  reports: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  "platform-settings": '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  "dev-requests": '<path d="M4 5h16v11H8l-4 4zM8 9h8M8 12h5"/>',
  "my-requests": '<path d="M4 5h16v11H8l-4 4zM8 9h8M8 12h5"/>',
  "query-limits": '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/><path d="M3 8h18" stroke-dasharray="2 3"/>',
  "query-log": '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  integrations: '<path d="M9 7V3m6 4V3M7 7h10v4a5 5 0 0 1-10 0zM12 16v5"/>',
  distribution: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="m8.2 10.8 7.6-3.6m-7.6 6 7.6 3.6"/>',
  "ai-center": '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
  "dmc-subagencies": '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>',
  "dmc-approvals": '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  "my-products": '<path d="M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8"/>',
  management: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>',
  reservations: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  "product-contracts": '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  "distribution-pricing": '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="m8.2 10.8 7.6-3.6m-7.6 6 7.6 3.6"/>',
  operations: '<path d="M3 16V6a1 1 0 0 1 1-1h10v11M14 9h4l3 3v4h-7M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm10 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4z"/>',
};
function navIcon(id) {
  const holder = node("span", undefined, "nav-ico");
  holder.setAttribute("aria-hidden", "true");
  const key = id.replace(/^soon-/, "");
  holder.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'
    + (NAV_ICONS[id] ?? NAV_ICONS[key] ?? '<circle cx="12" cy="12" r="2.5"/>') + "</svg>";
  return holder;
}
function navButton(id, label, testid = "nav-" + id) {
  const button = btn("", () => go(id), false, testid);
  button.replaceChildren(navIcon(id), node("span", label, "nav-label"));
  button.title = label;
  button.classList.toggle("active", id === page);
  if (id === page) button.setAttribute("aria-current", "page");
  return button;
}
function departmentScreen(department) {
  const { items } = navigation();
  renderDepartmentLanding({
    view,
    department,
    available: (route) => items.has(route),
    open: (route, tab) => { pendingInventoryTab = tab ?? null; return go(route); },
    isSystemAdmin: session.user?.role === "system_admin",
    dmc: isDmc(),
  });
}
function nav() {
  const root = $("navItems");
  const expanded = new Set(
    [...root.querySelectorAll("details[open]")].map((group) => group.dataset.testid),
  );
  root.replaceChildren();
  const { items, groups } = navigation();
  if (!groups.length) {
    for (const [id, label] of items) root.append(navButton(id, navLabel(id, label)));
    return;
  }
  // the first department that lists a route is its home (Management for agencies); the same route elsewhere is only a shortcut
  const homeOf = new Map();
  for (const [id, , routes] of groups) for (const route of routes ?? []) if (!homeOf.has(route)) homeOf.set(route, id);

  for (const [id, label, routes, soon] of groups) {
    if (soon && (isOperator() || isDmc())) {
      // a department without a built screen still has its landing page (the list of its modules)
      const landing = "department-" + id;
      const pendingV1 = v1Modules(id, isDmc());
      if (pendingV1.length) {
        // V1 module without a screen (Transfers): shown dimmed as the first entry of its department
        const testid = "nav-department-" + id;
        const group = el("details", { cls: "nav-department", testid });
        const summary = node("summary");
        const groupLabel = navLabel("department." + id, label);
        summary.append(navIcon(id), node("span", groupLabel, "nav-label"));
        summary.classList.toggle("active", page === landing);
        group.open = page === landing || document.body.classList.contains("sidebar-rail");
        summary.addEventListener("click", (event) => { event.preventDefault(); if (page === landing) group.open = !group.open; else go(landing); });
        group.append(summary);
        for (const module of pendingV1) {
          const row = el("div", { cls: "nav-pending", testid: "nav-pending-" + module.id });
          row.setAttribute("aria-disabled", "true");
          row.title = t("dept.v1Soon");
          row.append(node("span", t("mod." + module.id), "nav-label"), node("span", " · " + t("dept.v1Soon"), "sr-only"));
          group.append(row);
        }
        root.append(group);
        continue;
      }
      const row = btn("", () => go(landing), false, "nav-department-" + id);
      row.classList.add("nav-department-link");
      row.replaceChildren(navIcon(id), node("span", navLabel("department." + id, label), "nav-label"));
      row.classList.toggle("active", page === landing);
      if (page === landing) row.setAttribute("aria-current", "page");
      root.append(row);
      continue;
    }
    if (soon) {
      const row = el("div", { cls: "nav-department nav-soon-dept", testid: "nav-department-" + id });
      row.setAttribute("aria-disabled", "true");
      const rowLabel = navLabel("department." + id, label);
      row.title = t("nav.notConnected");
      // not hover-only: the explanation is also real text for keyboard, touch and screen reader users
      row.append(navIcon(id), node("span", rowLabel, "nav-label"), node("span", " · " + t("nav.notConnected"), "sr-only"));
      root.append(row);
      continue;
    }
    if (!routes) {
      const labelKey = id === "dashboard" && isOperator() ? id : "department." + id;
      root.append(navButton(id, navLabel(labelKey, label)));
      continue;
    }
    const testid = "nav-department-" + id;
    const group = el("details", { cls: "nav-department", testid });
    const summary = node("summary");
    const groupLabel = navLabel("department." + id, label);
    summary.append(navIcon(id), node("span", groupLabel, "nav-label"));
    summary.title = groupLabel;
    const landing = "department-" + id;
    const active = routes.some((route) => route === page && homeOf.get(route) === id) || page === landing;
    summary.classList.toggle("active", active);
    group.open = active || expanded.has(testid) || document.body.classList.contains("sidebar-rail");
    if (isOperator() || isDmc()) {
      // operator and DMC: the department row opens its landing page; on the landing page itself it folds / unfolds the group
      summary.addEventListener("click", (event) => {
        event.preventDefault();
        if (page === landing) group.open = !group.open;
        else go(landing);
      });
    }
    group.append(summary);
    for (const route of routes) {
      const shared = homeOf.get(route) !== id; // a route listed in two departments is highlighted only where it lives
      const testid = id === "commercial" ? "nav-commercial-" + route : undefined;
      const text = navLabel(route, items.get(route));
      const row = navButton(route, text, testid);
      if (shared) { row.classList.remove("active"); row.removeAttribute("aria-current"); }
      group.append(row);
    }
    if (isOperator()) for (const muted of mutedEntries[id] ?? []) {
      const row = el("div", { cls: "nav-pending", testid: "nav-muted-" + muted });
      row.setAttribute("aria-disabled", "true");
      row.title = t("dept.v1Soon");
      row.append(node("span", t("nav." + muted), "nav-label"), node("span", " · " + t("dept.v1Soon"), "sr-only"));
      group.append(row);
    }
    root.append(group);
  }
}
function setAssistantContext(screenId, recordId) {
  const context = $("pageTitle").dataset;
  context.screenId = screenId;
  if (recordId == null) delete context.recordId;
  else context.recordId = recordId;
}
// MARKUP-2 (#1144): "Hide net price" is remembered per user; the last searched location lets the results redraw when the switch changes
let hideNetStore = null, lastSearchLocation = "", searchScroll = 0; // UI-HOTEL-FIX-1: the last search of this session survives opening a hotel and Back
const hideNet = () => (hideNetStore ??= hideNetState(session.user?.userId ?? session.user?.id));
let pendingInventoryTab = null; // set by a department module that opens a hotel on one inventory tab (#1207)
async function go(route, historyMethod = "pushState", recordId = null, filters) {
  const detail = detailRoutes.get(route);
  const id = detail?.parent ?? route;
  const url = new URL(location.href);
  const record = recordId == null ? null : String(recordId);
  url.searchParams.set("page", route);
  if (record === null) url.searchParams.delete("id");
  else url.searchParams.set("id", record);
  for (const key of ["status", "from", "to", "account"]) {
    if (filters?.has(key)) url.searchParams.set(key, filters.get(key));
    else url.searchParams.delete(key);
  }
  if (url.href !== location.href) history[historyMethod](null, "", url);
  if (page === "search") searchScroll = window.scrollY;
  page = id;
  // tapping a department row on a phone opens its group inside the drawer (the landing page renders behind it); any other
  // navigation closes the drawer
  if (!isDepartmentRoute(id)) {
    $("sidebar").classList.remove("open");
    $("menuToggle").setAttribute("aria-expanded", "false");
  }
  nav();
  clear();
  const titleElement = $("pageTitle");
  const refreshingDetail = detail &&
    titleElement.dataset.screenId === route && titleElement.dataset.recordId === record;
  if (!refreshingDetail) message("");
  const fallbackTitle =
    (isAgency() ? navAgency : adminNav()).find((x) => x[0] === id)?.[1] ||
    { voucher: "Voucher ve proforma", support: "Destek" }[id] ||
    id;
  const department = departments().find(([route]) => route === id)?.[1];
  const landing = isDepartmentRoute(id) ? departmentOfRoute(id) : null;
  const title = landing
    ? navLabel("department." + landing, departments().find(([route]) => route === landing)?.[1] ?? landing)
    : department
      ? navLabel("department." + id, department)
      : navLabel(id, fallbackTitle);
  departmentDrawer?.close();
  setAssistantContext(route, record);
  renderAgentTriggers();
  titleElement.textContent = title;
  try {
    if (detail) return await detail.render(record);
    if (id === "finance")
      return await finance({ view, api, session, message, errText, download });
    if (id === "ai-center")
      return await aiCenter({ view, api, message, session, errText, onAgentChange: refreshAgentCapabilities, go });
    if (id === "reports")
      return await reports({
        view,
        card,
        btn,
        api,
        message,
        errText,
        download,
        session,
      });
    if (id === "dev-requests" && isOperator()) return await devRequestViews({ api, message, go }).owner(view(), { canDecide: true, userId: session.user?.id ?? "me" });
    if (id === "my-requests") return await devRequestViews({ api, message, go }).mine(view(), { userId: session.user?.id ?? "me", operator: isOperator() });
    if (id === "query-limits" && session.user?.role === "system_admin") return await queryLimits({ view, api, message });
    if (id === "query-log" && session.user?.role === "system_admin")
      return await renderQueryLog({ root: view(), el, node, btn, api, download });
    if (id === "integrations")
      return await integrations({ view, card, btn, api, message, errText });
    if (id === "audit-log") return await renderAuditLog({ view, api, role: session.user?.role, go, download });
    if (id === "dmc-management")
      return await renderDmcManagement({ view, api, go, openForm: (host) => openDmcForm({ api, el, node, card, view: host, field, go }) });
    if (id === "dmc-subagencies")
      return await dmcSubagencies({ view, card, btn, api, message, errText, download });
    if (id === "dmc-approvals")
      return await dmcApprovals({ view, card, btn, api, message, errText });
    if (isDepartmentRoute(id) && (isOperator() || isDmc())) return departmentScreen(departmentOfRoute(id));
    if (id === "crm-pipeline") return await crmPipeline({ view, api, session, message, download });
    if (id === "crm-reminders") return await crmReminders({ view, api, session, message });
    if (id === "crm-360") return await customer360Screen({ view, api, session, go });
    if (id === "support") return renderSupport({ view });
    if (id.startsWith("soon-")) return soon(title);
    if (id === "account") return account();
    if (id === "search") return search();
    if (id === "bookings") return await bookings(filters);
    if (id === "dashboard") return await dashboard();
    if (id === "hotels") return await hotels();
    if (id === "transfer-contracts") return await transferContracts({ view, api, message });
    if (id === "tour-contracts") return await tourContracts({ view, api, message });
    if (id === "transfer-ops") return await transferOps({ view, api, message, download, session });
    if (id === "tour-ops") return await tourOps({ view, api, message, download, session });
    if (id === "module-prices" && session.user?.role === "system_admin") return await moduleMatrix({ view, api, message, go });
    if (id === "users-permissions") return await usersPermissions({ view, api, session, message, go });
    if (id === "statement") return await statementScreen({ view, api, session, message, download });
    if (id === "announcements") return await announcementsScreen({ view, api, session, message });
    if (id === "contract-import")
      return await contractImport({
        view,
        card,
        btn,
        api,
        message,
        session,
        errText,
      });
    if (id === "markets") return await markets();
    if (id === "currencies") return await currencies();
    if (id === "agencies") return await agencies();
    if (id === "platform-settings") return await platformSettings();
    if (id === "distribution") return await distribution();
    return soon(title);
  } catch (e) {
    fail(e);
    view().append(node("div", t("l10n.dataLoadFailed"), "card empty"));
  }
}
async function platformSettings() {
  if (session.user?.role !== "system_admin") return;
  const data = await api("/api/admin/platform-settings");
  const fields = [
    ["legal_name", t("l10n.companyName")],
    ["address", "Adres"],
    ["tax_office", "Vergi dairesi"],
    ["tax_number", t("l10n.taxNumber")],
    ["phone", "Telefon"],
    ["email", "E-posta"],
  ];
  const form = el(
    "form",
    {},
    fields.map(([key, label]) =>
      field(
        label,
        key,
        key === "address" ? "textarea" : key === "email" ? "email" : "text",
        data[key] || "",
      ),
    ),
  );
  for (const input of form.querySelectorAll("input,textarea"))
    input.required = false;
  form.append(el("button", { text: t("l10n.save"), cls: "primary", type: "submit" }));
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    try {
      await api("/api/admin/platform-settings", {
        method: "PUT",
        body: Object.fromEntries(new FormData(form)),
      });
      message("Şirket bilgileri kaydedildi.");
    } catch (err) {
      fail(err);
    }
  };
  view().append(card(t("l10n.companyDetails"), form));
}
function soon(name) {
  view().append(
    card(
      name,
      wrap(
        node(
          "p",
          "Bu modül için kullanılabilir API veya tamamlanmış arayüz henüz bulunmuyor.",
        ),
        node("span", "Yakında", "chip"),
      ),
    ),
  );
}
// UI-PROFILE-1 (#1544): the profile is one click away for every user, from the header user menu
$("userMenuProfile")?.addEventListener("click", () => { $("userMenuPanel").hidden = true; $("userMenuToggle")?.setAttribute("aria-expanded", "false"); go("account"); });
$("menuToggle").onclick = () => {
  const open = $("sidebar").classList.toggle("open");
  $("menuToggle").setAttribute("aria-expanded", String(open));
};
applyTranslations();
{
  const select = $("headerLangSelect"); // the one language control (owner 29 Nov): the choice is saved to the profile (PATCH /api/me/language) as before
  select.addEventListener("change", async () => {
    const language = select.value;
    if (language === getLanguage()) return;
    const status = $("userMenuStatus");
    status.textContent = "";
    select.disabled = true;
    try {
      await saveLanguage(language, api);
      applyTranslations();
      await openLocation();
    } catch (error) {
      select.value = getLanguage();
      if (error.status === 401) fail(error);
      else { status.textContent = t("top.languageError"); message(t("top.languageError")); }
    } finally {
      select.disabled = false;
    }
  });
}
// "Remember me" keeps the e-mail address in this browser only (never the password); "Forgot password" explains who resets it (no self-service route exists)
{
  const form = $("loginForm"), remembered = (() => { try { return localStorage.getItem("b4b-remember-email") || ""; } catch { return ""; } })();
  if (remembered) { form.elements.namedItem("email").value = remembered; form.elements.namedItem("remember").checked = true; }
  const forgot = form.querySelector("[data-testid=login-forgot]"), help = $("loginForgotHelp");
  forgot.addEventListener("click", () => { help.hidden = !help.hidden; forgot.setAttribute("aria-expanded", String(!help.hidden)); });
}
$("loginForm").onsubmit = async (e) => {
  e.preventDefault();
  message("");
  const form = e.currentTarget,
    f = new FormData(form);
  try {
    // S1.12: when the server asks for a second factor, the login form gives way to the second step (code, recovery code, first-time enrolment)
    await signIn(f.get("email"), f.get("password"), (challenge) => {
      form.hidden = true;
      return runSecondStep({ api, host: form.parentElement, email: f.get("email"), ...challenge });
    });
    form.hidden = false;
    try { if (f.get("remember")) localStorage.setItem("b4b-remember-email", String(f.get("email"))); else localStorage.removeItem("b4b-remember-email"); } catch { /* storage blocked: nothing is remembered */ }
    form.reset();
    await showAuthenticatedApp();
  } catch (err) {
    form.hidden = false;
    if (err.code === "CANCELLED") { form.querySelector("input[name=password]").value = ""; return; }
    if (err.code === "INVALID_2FA_CHALLENGE") { form.querySelector("input[name=password]").value = ""; message(t("otp.error.INVALID_2FA_CHALLENGE")); return; }
    // Sign-in verifies the user via /api/me, which is itself gated during onboarding.
    if (isDmcContractGate(err) && await restoreSession() && isDmc()) {
      form.reset();
      await showAuthenticatedApp();
      return;
    }
    message(errText(err));
  }
};
$("logout").onclick = async () => {
  await signOut();
  setAuth(false);
  clear();
};
async function account() {
  const form = el("form", {}, [
    field(t("l10n.currentPassword"), "currentPassword", "password"),
    field(t("l10n.newPasswordAtLeast12"), "newPassword", "password"),
    field(t("account.newPasswordAgain"), "newPasswordAgain", "password"), // S1-350 (#1577 step 5): typed twice, checked here, never sent
    el("button", { text: t("l10n.changePassword"), cls: "primary", type: "submit" }),
  ]);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    if (String(f.get("newPassword")).length < 12)
      return message("Yeni şifre en az 12 karakter olmalı.");
    if (f.get("newPassword") !== f.get("newPasswordAgain")) return message(t("account.passwordMismatch"));
    try {
      await api("/api/auth/change-password", {
        method: "POST",
        body: { currentPassword: f.get("currentPassword"), newPassword: f.get("newPassword") },
      });
      await signOut();
      setAuth(false);
      message("Şifre değiştirildi. Yeniden giriş yapın.");
    } catch (err) {
      fail(err);
    }
  };
  view().append(profileCard(), card(t("l10n.accountSecurity"), form));
  // #891 Account -> Security (#1592, on #1158's routes): the authenticator app for the roles the server asks it of (S1.12)
  if (["system_admin", "back_office", "master_agency"].includes(session.user?.role)) view().append(securityCard({ api, email: session.user?.email }));
}
// UI-PROFILE-1 (#1544, owner decision 29 Nov): the profile shows ONLY identity (name, e-mail, role), language, department(s) and the user's own effective
// permissions, read-only. /api/me (#985) carries role, language, departments and visible modules; name and e-mail come from the sign-in answer when the
// server sends them there, otherwise the field says the server does not send it yet (never guessed).
function profileCard() {
  const user = session.user ?? {};
  const facts = el("dl", { cls: "contract-facts", testid: "profile-facts" });
  const missing = "—"; // S1-371 (#1577 step 4): an empty value is "—", never a developer note
  const languageName = (() => { try { return new Intl.DisplayNames([getLanguage()], { type: "language" }).of(getLanguage()); } catch { return getLanguage(); } })();
  for (const [label, value, testid] of [[t("profile.name"), user.name || user.fullName, "profile-name"], [t("profile.email"), user.email, "profile-email"],
    [t("profile.role"), roleName(user.role), "profile-role"], [t("profile.language"), languageName, "profile-language"]]) {
    const dd = node("dd", value || missing, value ? undefined : "muted small"); dd.dataset.testid = testid;
    facts.append(node("dt", label), dd);
  }
  const access = ownAccessCard(session); access.classList.remove("card");
  return el("section", { cls: "card", testid: "profile" }, [node("h2", t("profile.title")), facts, access]);
}
function bookingFilters(source) {
  const filters = new URLSearchParams();
  for (const key of ["status", "from", "to"]) {
    const value = source.get(key);
    if (value) filters.set(key, value);
  }
  return filters;
}

const withFilters = (path, filters) => filters?.size ? path + "?" + filters : path;

async function dashboard() {
  // a shortcut exists only for what the menu offers this user (same rule openLocation applies), so a switched-off DMC module has none
  const { groups } = navigation();
  const offered = new Set(groups.flatMap(([id, , routes, soon]) => soon ? [] : routes ?? [id]));
  await renderDashboard({
    view, api, go, download, errText, message,
    can: (route) => offered.has(route),
    openAtlas: () => openAtlas(),
    atlasAvailable: () => !atlasTrigger.hidden,
    watchAtlas: (callback) => {
      const observer = new MutationObserver(callback);
      observer.observe(atlasTrigger, { attributes: true, attributeFilter: ["hidden"] });
      return () => observer.disconnect();
    },
    role: session.user?.role,
  });
}
function columnPicker(list, table, columns) {
  const user = session.user;
  const storageKey = user?.id
    ? "bed4book.columns." + JSON.stringify([user.agencyId, user.id, list])
    : null;
  let hidden = new Set();
  if (storageKey) {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey));
      if (Array.isArray(stored)) hidden = new Set(stored);
    } catch {
      // Keep the default columns when storage is unavailable.
    }
  }

  // #1284 REJ-FIX: the filter redraws the rows, so the picker reads the table's CURRENT rows each time and keeps each row's full cell list
  // (a row seen for the first time has all its cells); the screen calls picker.apply() after every redraw.
  const allCells = new WeakMap();
  const render = () => {
    for (const row of Array.from(table.rows)) {
      if (!allCells.has(row)) allCells.set(row, Array.from(row.cells));
      row.replaceChildren(...allCells.get(row).filter((_, index) => !hidden.has(columns[index])));
    }
  };
  const picker = el("details", { cls: "column-picker" }, [
    node("summary", t("columns.choose")),
  ]);
  for (const key of columns) {
    picker.append(el("label", {}, [
      el("input", {
        type: "checkbox",
        checked: !hidden.has(key),
        onChange: ({ target }) => {
          if (target.checked) hidden.delete(key);
          else hidden.add(key);
          if (storageKey) {
            try {
              localStorage.setItem(storageKey, JSON.stringify([...hidden]));
            } catch {
              // Keep the current selection in this view.
            }
          }
          render();
        },
      }),
      node("span", t("columns." + key)),
    ]));
  }
  render();
  picker.apply = render;
  return picker;
}

async function bookings(filters) {
  const data = await api(withFilters(bookingBase(), filters));
  bookingRows = Array.isArray(data.items) ? data.items : [];
  const list = el("div", { cls: "scroll" }),
    table = el("table", { cls: "list" }),
    head = el("tr");
  const columns = ["booking", "hotel", "date", "status", "total", "actions"];
  for (const key of columns)
    head.append(node("th", key === "actions" ? "" : t("columns." + key)));
  const nameOf = (b) => b.hotel_name || (b.kind === "transfer" ? t("trf.list.name").replace("{from}", b.from_point ?? "").replace("{to}", b.to_point ?? "") : "");
  let columnsPicker = null;
  const draw = (rows) => {
    table.replaceChildren(head);
    for (const b of rows) {
      const tr = el("tr", { testid: "booking-row" });
      for (const x of [b.booking_no, nameOf(b), dateTR(b.check_in), statusTR[b.status] || b.status, money(b.total, b.currency)])
        tr.append(node("td", x));
      tr.append(el("td", {}, [btn("Detay", () => bookingDetail(b.id), false, "booking-detail")]));
      table.append(tr);
    }
    columnsPicker?.apply(); // #1284: a hidden column stays hidden after the filter redraws
  };
  draw(bookingRows);
  list.append(table);
  if (!bookingRows.length) {
    view().append(card(t("l10n.bookingRecords"), node("div", t("l10n.thereAreNoBookingsYet"), "empty")));
    return;
  }
  // #1207 part E: the shared filter panel. Only fields the rows really carry filter here; the rest are marked "server filter missing".
  const statuses = [...new Set(bookingRows.map((b) => b.status).filter(Boolean))].map((v) => [v, statusTR[v] || v]);
  let exporter = null;
  const panel = listFilter({
    id: "bk", pagination: "#1286", userId: session.user?.id ?? "me",
    dateTypes: [{ key: "check_in", label: t("lf.checkIn") }, { key: "check_out", label: t("lf.checkOut") }, { key: "created_at", label: t("lf.booked") }],
    fields: [
      { key: "status", label: t("l10n.status"), type: "select", options: statuses },
      { key: "hotel_name", label: t("columns.hotel"), type: "text", get: nameOf },
      { key: "agency", label: t("lf.agency"), type: "text", get: (b) => `${b.seller ?? ""} ${b.buyer ?? ""}` },
      { key: "region", label: t("lf.region"), type: "text", serverMissing: "#1286" },
      { key: "supplier", label: t("lf.supplier"), type: "text", serverMissing: "#1286" },
      { key: "payment", label: t("lf.payment"), type: "text", serverMissing: "#1286" },
    ],
    search: (b) => `${b.booking_no} ${nameOf(b)} ${b.seller ?? ""} ${b.buyer ?? ""}`,
    csv: { name: "bookings.csv", columns: [
      { key: "booking_no", label: t("columns.booking") }, { label: t("columns.hotel"), get: nameOf }, { label: t("columns.date"), get: (b) => String(b.check_in ?? "").slice(0, 10) },
      { label: t("columns.status"), get: (b) => statusTR[b.status] || b.status }, { label: t("columns.total"), get: (b) => `${b.total} ${String(b.currency ?? "").trim()}`.trim() }] },
    onChange: () => { draw(panel.apply(bookingRows)); exporter?.refresh(); },
    ownDownload: isAgency(), // #889: the operator side has the shared Download control below; the agency keeps the panel Download
  });
  columnsPicker = columnPicker("bookings", table, columns);
  const body = el("div", { cls: "lf-layout" }, [panel.el, wrap(columnsPicker, list)]);
  draw(panel.apply(bookingRows));
  // UI-EXPORT-1 (#889): Download of the bookings the server lists for these filters (status, check-in range). Only the operator side has the export route.
  // #889 REJ-FIX (S1-115): with a panel filter the server cannot take, CSV = the rows on screen, Excel / PDF wait (note)
  exporter = isAgency() ? null : exportControl({ path: bookingBase(), params: () => Object.fromEntries(filters ?? []), name: "bed4book-bookings", formats: ["xlsx", "csv", "pdf"], download, message, errText, testid: "bookings-export", local: { active: () => panel.isActive(), csv: () => panel.download() } });
  view().append(card(t("l10n.bookingRecords"), exporter ? wrap(exporter, body) : body));
}
export function bookingDetail(id) {
  const params = new URLSearchParams(location.search);
  const filters = !isAgency() && page === "bookings" ? bookingFilters(params) : undefined;
  return go("booking-detail", "pushState", id, filters);
}
function bookingNotesCard(booking, id) {
  const note = booking.operation_note || "";
  const content = wrap();
  const showNote = () => {
    const text = node("p", note || t("booking.notes.empty"));
    text.style.whiteSpace = "pre-wrap";
    content.replaceChildren(text);
    if (isOperator()) {
      content.append(btn(t("booking.notes.edit"), editNote));
    }
  };
  const editNote = () => {
    const maxLength = 2000;
    const input = el("textarea", {
      value: note,
      placeholder: t("booking.notes.placeholder"),
      rows: 4,
    });
    const count = node("output");
    const error = node("p", "");
    error.setAttribute("role", "alert");
    const cancel = btn(t("booking.notes.cancel"), showNote);
    const save = btn(t("booking.notes.save"), async () => {
      save.disabled = cancel.disabled = input.disabled = true;
      error.textContent = "";
      try {
        await api("/api/backoffice/bookings/" + encodeURIComponent(id) + "/note", {
          method: "PATCH",
          body: { note: input.value },
        });
        if (content.isConnected) await bookingDetail(id);
      } catch (e) {
        if (e.status === 401) fail(e);
        else error.textContent = errText(e);
      } finally {
        cancel.disabled = input.disabled = false;
        updateCount();
      }
    }, true);
    const updateCount = () => {
      const length = [...input.value.trim()].length;
      count.textContent = length + " / " + maxLength;
      save.disabled = length > maxLength;
    };
    input.addEventListener("input", updateCount);
    updateCount();
    content.replaceChildren(
      el("label", {}, [node("span", t("booking.notes.label")), input]),
      count,
      error,
      el("div", { cls: "actions" }, [save, cancel]),
    );
    input.focus();
  };
  showNote();
  return card(t("booking.notes.title"), content);
}
function bookingEventTime(date) {
  const formatter = new Intl.DateTimeFormat(getLanguage(), { dateStyle: "medium", timeStyle: "short" });
  return el("time", { dateTime: date, text: formatter.format(new Date(date)) });
}

function bookingHistory(history = []) {
  const events = history.map((event) => {
    const label = event.kind === "status"
      ? [event.from_status, event.to_status].filter(Boolean).map((status) => t("booking.status." + status)).join(" → ")
      : t(event.action === "booking.note_updated" ? "booking.notes.updated" : event.action);
    return el("li", {}, [
      node("strong", label),
      node("span", " · "),
      bookingEventTime(event.created_at),
    ]);
  });
  return el("section", { testid: "booking-history" }, [
    node("h3", t("booking.history")),
    events.length ? el("ol", {}, events) : node("p", t("booking.historyEmpty"), "muted"),
  ]);
}

function bookingPayments(payments = []) {
  const section = el("section", { testid: "booking-payments" }, [node("h3", t("booking.payments"))]);
  if (!payments.length) {
    section.append(el("p", { cls: "muted", text: t("booking.paymentsEmpty"), testid: "booking-payments-empty" }));
    return section;
  }

  const formatMinor = (amount, currency) => {
    if (typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)) return "—"; // #1559: never a guessed currency
    const format = new Intl.NumberFormat(getLanguage(), { style: "currency", currency });
    return format.format(amount / 10 ** format.resolvedOptions().maximumFractionDigits);
  };
  const balances = new Map();
  const rows = payments.map(({ date, amountMinor, currency, reversal }) => {
    balances.set(currency, (balances.get(currency) ?? 0) + amountMinor);
    return el("tr", {}, [
      el("td", {}, [bookingEventTime(date)]),
      node("td", t(reversal ? "booking.reversal" : "booking.charge")),
      node("td", formatMinor(amountMinor, currency)),
    ]);
  });
  const heading = ["booking.date", "booking.paymentType", "booking.amount"]
    .map((key) => el("th", { text: t(key), scope: "col" }));
  section.append(
    el("div", { cls: "scroll" }, [
      el("table", { cls: "list" }, [el("thead", {}, [el("tr", {}, heading)]), el("tbody", {}, rows)]),
    ]),
    el("p", { testid: "booking-payment-balance" }, [
      node("strong", t("booking.balance")),
      node("span", " · " + Array.from(balances, ([currency, amount]) => formatMinor(amount, currency)).join(" · ")),
    ]),
  );
  return section;
}

async function renderBookingDetail(id) {
  const b = await api(bookingBase() + "/" + encodeURIComponent(id));
  selectedBooking = b;
  clear();
  const d = el("div", {}, [
    ...[specialOfferSeal(b)].filter(Boolean),
    node("p", "Rezervasyon: " + String(b.booking_no || b.id)),
    b.kind === "transfer" ? node("p", t("trf.list.name").replace("{from}", b.from_point ?? "").replace("{to}", b.to_point ?? "") + (b.transfer_date ? " · " + dateTR(b.transfer_date) : "")) : node("p", "Otel: " + String(b.hotel_name || "")),
    node("p", "Durum: " + (statusTR[b.status] || b.status)),
    node("p", "Konaklama: " + dateTR(b.check_in) + " – " + dateTR(b.check_out)),
    ...bookingTotalLines(b),
  ]);
  if (Array.isArray(b.nights))
    for (const n of b.nights)
      d.append(
        node("p", dateTR(n.date) + " · " + money(n.sell_price, n.currency)),
      );
  if (Array.isArray(b.room_occupancies))
    b.room_occupancies.forEach((room, i) =>
      d.append(
        node(
          "p",
          t("l10n.roomLine").replace("{n}", i + 1).replace("{adults}", room.adults).replace("{children}", room.children) + (room.childAges?.length ? t("l10n.childAges").replace("{ages}", room.childAges.join(", ")) : ""),
        ),
      ),
    );
  if (Array.isArray(b.guests))
    b.guests.forEach((g) =>
      d.append(
        node(
          "p",
          "Misafir: " +
            g.first_name +
            " " +
            g.last_name +
            " · " +
            (g.nationality || ""),
        ),
      ),
    );
  if (b.priceSnapshot)
    d.append(
      node(
        "p",
        "Kontrat: " +
          (b.priceSnapshot.contract_name ||
            b.priceSnapshot.contract_code ||
            "") +
          " · Ödeme: " +
          money(
            b.priceSnapshot.payment_amount,
            b.priceSnapshot.payment_currency,
          ),
      ),
    );
  const acts = el("div", { cls: "actions" });
  acts.append(
    btn("Voucher PDF", () => pdf(id, "voucher"), false, "voucher-button"),
    btn("Proforma PDF", () => pdf(id, "proforma"), false, "proforma-button"),
  );
  if (isAgency()) {
    if (b.status === "draft")
      acts.append(
        btn(
          "Taslağı gönder",
          () => submitDraft(id),
          true,
          "submit-draft-button",
        ),
      );
    if (["draft", "pending"].includes(b.status))
      acts.append(
        btn("İptal et", () => cancelBooking(id), false, "cancel-button"),
      );
  } else {
    if (["pending", "draft", "approved"].includes(b.status)) {
      const select = el("select", { testid: "status-select" });
      for (const s of [
        "approved",
        "rejected",
        ...(session.user.role === "master_agency" ? [] : ["cancelled"]),
      ])
        select.append(el("option", { text: statusTR[s] || s, value: s }));
      acts.append(
        select,
        btn("Durumu güncelle", async () => {
          askInline(
            "Rezervasyon durumu " +
              (statusTR[select.value] || select.value) +
              " olarak değiştirilsin mi?",
            async () => {
              await api("/api/backoffice/bookings/" + id + "/status", {
                method: "PATCH",
                body: { status: select.value },
              });
              await bookingDetail(id);
            },
          );
        }),
      );
    }
    if (["system_admin", "back_office"].includes(session.user.role))
      acts.append(
        btn("Proforma yeniden düzenle", async () => {
          try {
            await api("/api/backoffice/bookings/" + id + "/proforma/reissue", {
              method: "POST",
              body: {},
            });
            message("Proforma yeniden düzenlendi.");
          } catch (e) {
            fail(e);
          }
        }),
      );
  }
  view().append(
    card(
      "Rezervasyon detayı",
      wrap(
        d,
        bookingHistory(b.history),
        bookingPayments(b.payments),
        acts,
        btn("Listeye dön", () => go("bookings", "pushState", null,
          isAgency() ? undefined : bookingFilters(new URLSearchParams(location.search)))),
      ),
    ),
    bookingNotesCard(b, id),
    ...(b.kind === "transfer" ? [transferFlightCard({ booking: b, api, message, reload: () => renderBookingDetail(id) })] : []),
    casesCard(), // UI-CRM-2: the booking's cases (muted until the cases service is merged)
  );
}
async function pdf(id, type) {
  try {
    await download(
      bookingBase() + "/" + encodeURIComponent(id) + "/" + type,
      type + "-" + id + ".pdf",
    );
  } catch (e) {
    fail(e);
  }
}
async function submitDraft(id) {
  try {
    await api("/api/agency/bookings/" + id + "/submit", {
      method: "POST",
      body: {},
    });
    bookingDetail(id);
  } catch (e) {
    fail(e);
  }
}
async function cancelBooking(id) {
  askInline("Bu rezervasyon iptal edilsin mi?", async () => {
    await api("/api/agency/bookings/" + id + "/cancel", {
      method: "POST",
      body: {},
    });
    await bookingDetail(id);
  });
  return;
  try {
    await api("/api/agency/bookings/" + id + "/cancel", {
      method: "POST",
      body: {},
    });
    bookingDetail(id);
  } catch (e) {
    fail(e);
  }
}
function selectBox(labelText, testid) {
  const label = document.createElement("label");
  const span = document.createElement("span");
  span.textContent = labelText;
  const select = document.createElement("select");
  if (testid) select.dataset.testid = testid;
  const option = document.createElement("option");
  option.value = "";
  option.textContent = labelText === "Konsept" ? t("l10n.all") : t("l10n.select");
  select.append(option);
  label.append(span, select);
  return label;
}
function packageRules() {
  return node(
    "p",
    t("l10n.theAgencySeesOnePackage"),
    "pkg-rules",
  );
}
function filterField(labelText, control) {
  const label = document.createElement("label");
  label.append(node("span", labelText), control);
  return label;
}
function packageResults() {
  const section = document.createElement("section");
  section.className = "pkg-results";
  section.setAttribute("aria-label", t("l10n.results"));
  const aside = document.createElement("aside");
  aside.setAttribute("aria-label", "Filtreler");
  const price = document.createElement("input");
  price.type = "text";
  price.placeholder = "[min – max]";
  price.setAttribute("aria-label", t("l10n.priceRange"));
  const star = document.createElement("select");
  const cancel = document.createElement("select");
  const board = document.createElement("select");
  for (const select of [star, cancel, board]) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = t("l10n.all");
    select.append(option);
  }
  aside.append(
    node("strong", "Filtreler"),
    filterField(t("l10n.priceRange"), price),
    filterField(t("l10n.stars"), star),
    filterField(t("l10n.cancellationPolicy"), cancel),
    filterField("Konsept", board),
  );
  const main = document.createElement("div");
  main.className = "pkg-result-main";
  const bar = document.createElement("div");
  bar.className = "pkg-result-bar";
  const status = node(
    "span",
    t("l10n.resultsOpenDownwardsHereAfter"),
  );
  status.dataset.pkgStatus = "";
  const sort = document.createElement("select");
  sort.setAttribute("aria-label", t("l10n.sort"));
  const sortOption = document.createElement("option");
  sortOption.textContent = "En iyi fiyat";
  sort.append(sortOption);
  const sortLabel = filterField(t("l10n.sort"), sort);
  bar.append(status, sortLabel);
  const card = document.createElement("article");
  card.className = "pkg-card";
  const photo = document.createElement("div");
  photo.className = "pkg-photo";
  photo.setAttribute("aria-hidden", "true");
  photo.textContent = t("l10n.hotelImage");
  const info = document.createElement("div");
  info.append(
    node("strong", t("l10n.hotelName")),
    node("span", t("l10n.regionBoardRoomType")),
    node("span", t("l10n.flightHotelTransferCancellationPolicy")),
  );
  const priceCol = document.createElement("div");
  priceCol.className = "pkg-price";
  const pick = document.createElement("button");
  pick.type = "button";
  pick.className = "primary";
  pick.textContent = t("l10n.choose");
  pick.disabled = true;
  pick.title = t("l10n.noPackageToChoose");
  priceCol.append(node("span", t("l10n.packagePrice")), node("strong", "[fiyat]"), pick);
  card.append(photo, info, priceCol);
  main.append(bar, card);
  section.append(aside, main);
  return section;
}
// Shared date-range picker: two months, keyboard-accessible native buttons, no fabricated availability.
function bed4bookDateRange(input, { checkIn, checkOut } = {}) {
  input.readOnly = true;
  input.placeholder = t("l10n.selectCheckInCheckOut");
  const host = input.closest("label");
  host.classList.add("b4b-date-host");
  const popup = document.createElement("div");
  popup.className = "b4b-calendar";
  popup.hidden = true;
  popup.setAttribute("role", "group");
  popup.setAttribute("aria-label", t("l10n.checkInAndCheckOut"));
  // Calendar day selection re-renders buttons; prevent the detached click target
  // from reaching the document outside-click handler and closing the popup.
  popup.addEventListener("click", event => event.stopPropagation());
  let offset = 0;
  let start = null;
  const todayDate = new Date();
  todayDate.setHours(0, 0, 0, 0);
  const iso = date => [date.getFullYear(), String(date.getMonth()+1).padStart(2,"0"), String(date.getDate()).padStart(2,"0")].join("-");
  const fmt = date => date.toLocaleDateString("tr-TR", {day:"numeric",month:"short"});
  const setRange = (from, to) => {
    input.dataset.checkin = iso(from);
    input.dataset.checkout = iso(to);
    input.value = fmt(from) + " – " + fmt(to) + " · " +
      nights(input.dataset.checkin, input.dataset.checkout) + " gece";
  };
  if (checkIn && checkOut) {
    setRange(new Date(checkIn + "T00:00:00"), new Date(checkOut + "T00:00:00"));
  }
  const render = () => {
    // Focus can shift while a selected day is being re-rendered. Avoid
    // replaceChildren on a live focused subtree (Chromium blur reentrancy).
    if (popup.contains(document.activeElement)) input.focus({preventScroll:true});
    popup.textContent = "";
    const header = document.createElement("div");
    header.className = "b4b-calendar-nav";
    const prev = document.createElement("button");
    prev.type = "button"; prev.textContent = "‹"; prev.setAttribute("aria-label","Önceki ay");
    prev.disabled = offset === 0;
    prev.onclick = () => { offset = Math.max(0,offset-1); render(); };
    const next = document.createElement("button");
    next.type = "button"; next.textContent = "›"; next.setAttribute("aria-label","Sonraki ay");
    next.onclick = () => { offset++; render(); };
    header.append(prev,node("strong",start ? "Çıkış tarihini seçin" : "Giriş tarihini seçin"),next);
    popup.append(header);
    const months = document.createElement("div"); months.className = "b4b-calendar-months";
    for(let m=0;m<2;m++){
      const monthDate = new Date(todayDate.getFullYear(),todayDate.getMonth()+offset+m,1);
      const group = document.createElement("div"); group.className = "b4b-calendar-month";
      group.append(node("strong",monthDate.toLocaleDateString("tr-TR",{month:"long",year:"numeric"})));
      const grid = document.createElement("div");grid.className="b4b-calendar-grid";
      for(const day of ["Pt","Sa","Ça","Pe","Cu","Ct","Pz"])grid.append(node("span",day));
      const first = (monthDate.getDay()+6)%7;
      for(let blank=0;blank<first;blank++)grid.append(node("span",""));
      const days = new Date(monthDate.getFullYear(),monthDate.getMonth()+1,0).getDate();
      for(let d=1;d<=days;d++){
        const date = new Date(monthDate.getFullYear(),monthDate.getMonth(),d);
        const button=document.createElement("button");button.type="button";button.textContent=String(d);
        button.disabled=date<todayDate;
        button.setAttribute("aria-label",date.toLocaleDateString("tr-TR",{day:"numeric",month:"long",year:"numeric"}));
        if(start&&date.getTime()===start.getTime())button.classList.add("selected");
        button.onclick=()=>{
          if(!start||date<=start){start=date;render();return;}
          setRange(start, date);
          popup.hidden = true;
          start = null;
          input.focus({ preventScroll: true });
          input.dispatchEvent(new Event("change", { bubbles: true }));
        };
        grid.append(button);
      }
      group.append(grid);months.append(group);
    }
    popup.append(months);
  };
  const toggle = () => { popup.hidden=!popup.hidden; if(!popup.hidden)render(); };
  // A calendar containing buttons cannot live inside a label (nested interactive controls).
  // Keep the calendar as a sibling of the field label, anchored by a positioned wrapper.
  const parent = host.parentElement;
  const anchor = document.createElement("div");
  anchor.className = "b4b-date-anchor";
  parent.insertBefore(anchor, host);
  anchor.append(host);
  anchor.append(popup);
  input.addEventListener("click",toggle);
  input.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();toggle();}if(e.key==="Escape")popup.hidden=true;});
  document.addEventListener("click",e=>{if(!anchor.contains(e.target))popup.hidden=true;});
}

// Shared input suggestions use only values entered in this browser session.
// No invented hotel, destination, airport, or supplier data.
const searchSuggestionHistory = new Map();
function attachSearchSuggestions(input, category) {
  if (!input || input.dataset.suggestionsReady) return;
  input.dataset.suggestionsReady = "true";
  input.autocomplete = "off";
  const label = input.closest("label");
  if (!label) return;
  const box = document.createElement("div");
  box.className = "b4b-suggestions";
  box.setAttribute("role", "listbox");
  box.setAttribute("aria-label", t("l10n.previousSearches"));
  box.hidden = true;
  const key = String(category || "destination");
  const saved = () => searchSuggestionHistory.get(key) || [];
  const hide = () => {box.hidden = true; box.textContent = "";};
  const show = () => {
    // Suggestions can be cleared from focus/blur handlers while Chromium
    // dispatches a click. Avoid replaceChildren reentrancy on this subtree.
    box.textContent = "";
    const q = input.value.trim().toLocaleLowerCase("tr-TR");
    const matches = saved().filter(x => x.toLocaleLowerCase("tr-TR").includes(q) && x !== input.value).slice(0, 6);
    for (const value of matches) {
      const option = document.createElement("button");
      option.type = "button";
      option.setAttribute("role", "option");
      option.textContent = value;
      option.addEventListener("mousedown", e => e.preventDefault());
      option.addEventListener("click", () => {
        input.value = value;
        input.dispatchEvent(new Event("input", {bubbles:true}));
        hide();
      });
      box.append(option);
    }
    box.hidden = matches.length === 0;
  };
  input.addEventListener("focus", show);
  input.addEventListener("input", show);
  input.addEventListener("keydown", e => {
    if (e.key === "Escape") hide();
    if (e.key === "ArrowDown" && !box.hidden) {
      e.preventDefault();
      box.querySelector("button")?.focus();
    }
  });
  input.addEventListener("change", () => {
    const value = input.value.trim().slice(0, 100);
    if (value) searchSuggestionHistory.set(key, [value, ...saved().filter(x => x !== value)].slice(0, 12));
  });
  label.classList.add("b4b-suggest-host");
  label.append(box);
  document.addEventListener("pointerdown", e => {if (!label.contains(e.target)) hide();});
}

function residenceCountryField(testid) {
  const label = field(t("l10n.countryOfResidence"), "residenceCountry", "text", "", testid);
  const input = label.querySelector("input");
  input.required = false;
  input.maxLength = 2;
  input.pattern = "[A-Za-z]{2}";
  input.autocomplete = "country";
  input.title = t("l10n.twoLetterIsoCountryCode");
  return label;
}

function stayRoomPicker(rooms, prefix, expanded = false) {
  const guests = document.createElement("details");
  guests.open = expanded;
  const guestLabel = document.createElement("summary");
  guestLabel.textContent = "Misafirler & Oda";
  const list = document.createElement("div");
  const add = document.createElement("button");
  add.type = "button";
  add.className = "ghost";
  add.dataset.testid = prefix === "pkg" ? "add-room" : "search-rooms";
  add.textContent = t("l10n.addRoom");
  const note = document.createElement("p");
  note.className = "small";
  function renderRooms() {
    // A focused child-count input can dispatch blur/change while being removed.
    // Move focus outside the room subtree before clearing it, and avoid
    // replaceChildren's re-entrant removal path in Chromium.
    if (list.contains(document.activeElement)) add.focus({ preventScroll: true });
    list.textContent = "";
    rooms.forEach((room, index) => {
      if (!Array.isArray(room.ages)) room.ages = [];
      const row = document.createElement("div");
      row.className = "room-row";
      row.dataset.testid = "room-row";
      row.append(node("span", "Oda " + (index + 1)));
      const numberField = (caption, value, min, max, kind, callback) => {
        const wrapper = document.createElement("label");
        wrapper.textContent = caption;
        const input = document.createElement("input");
        input.type = "number"; input.min = String(min); input.max = String(max);
        input.value = String(value); input.required = true;
        if (prefix === "search") input.dataset.testid = "search-" + kind + (index ? "-" + index : "");
        input.addEventListener("change", () => {
          const n = Number(input.value);
          if (!Number.isInteger(n) || n < min || n > max) return;
          callback(n);
        });
        wrapper.append(input);
        return wrapper;
      };
      row.append(numberField(t("l10n.adults"), room.adults, 1, 10, "adults", n => {room.adults=n; updateSummary();}));
      row.append(numberField(t("l10n.children"), room.ages.length, 0, 9, "children", n => {
        room.ages = Array.from({length:n},(_,i)=>room.ages[i] ?? null);
        renderRooms();
      }));
      room.ages.forEach((age,i)=>{
        const wrapper=document.createElement("label");
        wrapper.textContent="Çocuk "+(i+1)+" yaşı";
        const select=document.createElement("select");
        select.name = prefix + "-room-" + index + "-age-" + i;
        if (prefix === "search") select.dataset.testid = "search-child-age-" + index + "-" + i;
        select.required=true;
        select.append(new Option("Yaş seçin",""));
        for(let n=0;n<=17;n++)select.append(new Option(String(n),String(n)));
        select.value=age===null?"":String(age);
        select.addEventListener("change",()=>{room.ages[i]=select.value===""?null:Number(select.value);});
        wrapper.append(select);row.append(wrapper);
      });
      if (rooms.length > 1) {
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "ghost";
        remove.textContent = "Kaldır";
        remove.addEventListener("click", () => {
          rooms.splice(index, 1);
          renderRooms();
        });
        row.append(remove);
      }
      list.append(row);
    });
    updateSummary();
  }
  function updateSummary() {
    const maxed = rooms.length >= 5;
    add.disabled = maxed;
    const adults=rooms.reduce((sum,r)=>sum+r.adults,0);
    const children=rooms.reduce((sum,r)=>sum+r.ages.length,0);
    guestLabel.textContent = "Misafirler & Oda";
    note.textContent = t("l10n.roomsSummary").replace("{rooms}", rooms.length).replace("{adults}", adults).replace("{children}", children) + (maxed ? " · " + t("l10n.maxFiveRooms") : "");
  }
  add.addEventListener("click", () => {
    if (rooms.length >= 5) return;
    rooms.push({ adults: 2, ages: [] });
    renderRooms();
  });
  guests.append(guestLabel, list, add, note);
  guests.className = "compact-room-details";
  guests.addEventListener("invalid", () => { guests.open = true; }, true);
  renderRooms();
  return guests;
}

function packagesPanel() {
  const rooms = [{ adults: 2, ages: [] }];
  const panel = document.createElement("div");
  panel.id = "product-packages";
  panel.className = "hidden";
  const strip = document.createElement("section");
  strip.className = "flight-strip";
  strip.setAttribute("aria-label", t("l10n.selectedFlight"));
  strip.append(
    node("p", t("l10n.outboundDateTime")),
    node("p", t("l10n.returnDateTime")),
    node("p", t("l10n.airportDepartureArrival")),
    node("p", t("l10n.passengersNumber")),
  );
  const change = document.createElement("button");
  change.type = "button";
  change.className = "ghost";
  change.textContent = t("l10n.changeFlight");
  change.addEventListener("click", () =>
    message("Seçili uçuş yok. Uçuş listesi uydurulmaz."),
  );
  strip.append(change);
  const form = document.createElement("form");
  form.className = "pkg-form";
  form.setAttribute("aria-label", t("l10n.searchAria").replace("{what}", t("hs.tab.packages")));
  const region = field(t("l10n.regionHotel"), "region", "search", "", "pkg-region");
  attachSearchSuggestions(region.querySelector("input"), "destination");
  const dates = field(t("l10n.checkInCheckOut"), "stay", "text", "", "pkg-dates");
  dates.querySelector("input").required = false;
  dates.querySelector("input").placeholder = "Uçuş tarihlerinden";
  // Mount the field before initializing its calendar: the popup anchor needs a parent.
  form.append(dates);
  bed4bookDateRange(dates.querySelector("input"));
  const guests = stayRoomPicker(rooms, "pkg", true);
  guests.classList.add("pkg-rooms");
  const submit = document.createElement("button");
  submit.type = "submit";
  submit.className = "primary";
  submit.textContent = t("l10n.search");
  form.append(
    region,
    dates.closest(".b4b-date-anchor"),
    selectBox("Milliyet", "pkg-nationality"),
    residenceCountryField("pkg-residence"),
    selectBox("Konsept", "pkg-board"),
    selectBox("Para birimi", "pkg-currency"),
    submit,
    guests,
  );
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    message("");
    const status = panel.querySelector("[data-pkg-status]");
    if (status)
      status.textContent =
        "Paket arama servisi bağlı değil. Sonuç uydurulmaz.";
  });
  const results = packageResults();
  const filters = results.querySelector("aside");
  const searchRow = document.createElement("div");
  searchRow.className = "pkg-search-row";
  if (filters) searchRow.append(form, filters);
  else searchRow.append(form);
  panel.append(strip, searchRow, packageRules(), results);
  return panel;
}

// #243 Shared compact product shell: UI only until product-specific APIs are available.
function compactProductPanel(kind, label, fields) {
  const panel = document.createElement("section");
  panel.id = "product-" + kind;
  panel.className = "compact-product-panel hidden";
  const form = document.createElement("form");
  form.className = "compact-product-form pkg-form";
  form.setAttribute("aria-label", t("l10n.searchAria").replace("{what}", label));
  if (kind === "flights") {
    const trip = document.createElement("fieldset");
    trip.className = "compact-trip-options";
    trip.setAttribute("aria-label", t("l10n.flightType"));
    for (const [value, title] of [["roundtrip", t("l10n.roundTrip")], ["oneway", t("l10n.oneWay")]]) {
      const item = document.createElement("label");
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "flight-trip-type";
      radio.value = value;
      radio.checked = value === "roundtrip";
      item.append(radio, document.createTextNode(title));
      trip.append(item);
      radio.addEventListener("change", () => {
        const returnField = form.querySelector('[name="flights-return"]');
        if (returnField) {
          returnField.disabled = value === "oneway";
          returnField.closest("label").classList.toggle("compact-disabled", value === "oneway");
        }
      });
    }
    form.append(trip);
  }
  for (const [caption, name, type] of fields) {
    if (name === "passengers" || name === "guests") {
      const wrapper = document.createElement("details");
      wrapper.className = "compact-guest-picker";
      const summary = document.createElement("summary");
      const adults = document.createElement("input");
      adults.type = "number";
      adults.name = kind + "-" + name;
      adults.min = "1";
      adults.max = "20";
      adults.value = kind === "flights" ? "1" : "2";
      adults.required = true;
      const children = document.createElement("input");
      children.type = "number";
      children.name = kind + "-children";
      children.min = "0";
      children.max = "9";
      children.value = "0";
      const ages = document.createElement("div");
      ages.className = "compact-child-ages";
      const redraw = () => {
        const count = Math.max(0, Math.min(9, Number(children.value) || 0));
        summary.textContent = t("l10n.guestsSummary").replace("{adults}", Number(adults.value) || 0).replace("{children}", count);
        const old = [...ages.querySelectorAll("select")].map(x => x.value);
        ages.replaceChildren();
        for (let i = 0; i < count; i++) {
          const label = document.createElement("label");
          label.textContent = "Çocuk " + (i + 1) + " yaşı";
          const select = document.createElement("select");
          select.name = kind + "-child-age-" + i;
          select.required = true;
          select.append(new Option("Yaş seçin", ""));
          for (let age = 0; age <= 17; age++) select.append(new Option(String(age), String(age)));
          select.value = old[i] || "";
          label.append(select);
          ages.append(label);
        }
      };
      const row = (caption, input) => {
        const label = document.createElement("label");
        label.textContent = caption;
        label.append(input);
        return label;
      };
      adults.addEventListener("change", redraw);
      children.addEventListener("change", redraw);
      wrapper.append(summary, row(t("l10n.adults"), adults), row(t("l10n.children"), children), ages);
      redraw();
      form.append(wrapper);
    } else {
      const control = field(caption, kind + "-" + name, type || "text");
      if (type === "search" || name === "pickup" || name === "dropoff") attachSearchSuggestions(control.querySelector("input"), name === "origin" || name === "destination" ? "airport" : name === "pickup" || name === "dropoff" ? "place" : "destination");
      form.append(control);
    }
  }
  const searchButton = document.createElement("button");
  searchButton.type = "submit";
  searchButton.className = "primary";
  searchButton.textContent = t("l10n.search");
  form.append(searchButton);
  const row = document.createElement("div");
  row.className = "compact-product-row pkg-search-row";
  row.append(form);
  const results = document.createElement("div");
  results.className = "compact-product-results";
  results.setAttribute("role", "status");
  results.textContent = t("l10n.noService." + kind);
  form.addEventListener("submit", event => {
    event.preventDefault();
    results.textContent = t("l10n.searchNotConnected." + kind);
  });
  panel.append(row, results);
  return panel;
}
// Flights is shown only where Flight is switched on: operators always, a DMC when its Flight module is on, a sub-agency when the API says so.
function flightVisible() {
  if (isOperator()) return true;
  if (isDmc()) return dmcModules.flight === true;
  return session.user?.modules?.flight === true;
}
function productTabs(hotelPanel) {
  const tabs = document.createElement("div");
  tabs.className = "product-tabs";
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", t("hs.tab.aria"));
  const panels = document.createElement("div");
  // Owner decision 26 Nov (replaces spec S1.16): Hotels | Flights | Packages | Transfer | Tours. Hotels stays the default.
  const items = [
    ["hotels", t("hs.tab.hotels"), hotelPanel],
    ["flights", t("hs.tab.flights"), compactProductPanel("flights", t("hs.tab.flights"), [[t("l10n.departure"), "origin", "search"], [t("l10n.arrival"), "destination", "search"], [t("l10n.outbound"), "departure", "date"], [t("l10n.return"), "return", "date"], ["Yolcu", "passengers", "number"]])],
    ["packages", t("hs.tab.packages"), packagesPanel()],
    ["transfer", t("hs.tab.transfer"), transferSearchPanel({ api, message, openBooking: (id) => bookingDetail(id) })],
    ["tours", t("hs.tab.tours"), (() => { const panel = compactProductPanel("tours", t("hs.tab.tours"), [[t("l10n.regionTour"), "destination", "search"], ["Tur tarihi", "date", "date"], ["Katılımcı", "guests", "number"]]); panel.append(tourFilterPanel()); attachTourSearch({ panel, api, message, openBooking: (id) => bookingDetail(id) }); return panel; })()],
  ].filter(([id]) => id !== "flights" || flightVisible());
  if (isAgency()) for (const [id, , panel] of items) if (id !== "hotels") panel.append(markupSoon()); // same field, disabled, same "soon" state
  const built = items.map(([id, label, panel]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("role", "tab");
    button.textContent = label;
    button.id = "tab-" + id;
    const body =
      panel ||
      (() => {
        const empty = document.createElement("div");
        empty.className = "card hidden";
        empty.append(
          node("h2", label),
          node(
            "p",
            "Bu ürünün arama ekranı sonraki adımda. Kayıtlı veri yok.",
          ),
        );
        return empty;
      })();
    body.setAttribute("role", "tabpanel");
    body.setAttribute("aria-labelledby", button.id);
    if (id !== "hotels") body.classList.add("hidden");
    button.setAttribute("aria-selected", id === "hotels" ? "true" : "false");
    button.tabIndex = id === "hotels" ? 0 : -1;
    button.addEventListener("click", () => {
      for (const item of built) {
        const on = item.id === id;
        item.button.setAttribute("aria-selected", on ? "true" : "false");
        item.button.tabIndex = on ? 0 : -1;
        item.body.classList.toggle("hidden", !on);
      }
    });
    tabs.append(button);
    panels.append(body);
    return { id, button, body };
  });
  // keyboard order follows the visual order; the arrows mirror in right-to-left (ui-ux-pro-max: keep tab order aligned with visual order)
  tabs.addEventListener("keydown", (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key] * (document.documentElement.dir === "rtl" ? -1 : 1);
    const current = built.findIndex((item) => item.button === document.activeElement);
    if (current < 0 || (!step && event.key !== "Home" && event.key !== "End")) return;
    const next = event.key === "Home" ? 0 : event.key === "End" ? built.length - 1 : (current + step + built.length) % built.length;
    event.preventDefault();
    built[next].button.focus();
    built[next].button.click();
  });
  return el("div", {}, [tabs, panels]);
}
function search() {
  const form = el("form", { id: "searchForm" }),
    fields = el("div", { cls: "fields" });
  const loc = field(
      t("hs.location"),
      "location",
      "search",
      "",
      "search-location",
    ),
    dates = field(t("hs.dates"), "stay", "text", "", "search-dates");
  const stay = dates.querySelector("input");
  fields.append(loc, dates, residenceCountryField("search-residence"));
  loc.querySelector("input").placeholder = t("hs.locationHint");
  attachSearchSuggestions(loc.querySelector("input"), "destination");
  // UI-HOTEL-FIX-1 (#1540 item 2): Back from a hotel restores the last search of this session (form values, results, filters, scroll)
  const restoring = !!(searchRequest && offers.length && searchRequest.checkIn >= today());
  if (restoring) loc.querySelector("input").value = searchRequest.location ?? "";
  bed4bookDateRange(stay, restoring ? { checkIn: searchRequest.checkIn, checkOut: searchRequest.checkOut } : { checkIn: plus(today(), 1), checkOut: plus(today(), 4) });
  const roomDetails = stayRoomPicker(searchRooms, "search");
  const natRoot = el("div", { id: "natRoot" });
  renderNats(natRoot);
  if (restoring && searchRequest.nationalities?.[0]) natRoot.querySelector("input").value = searchRequest.nationalities[0];
  const natSummary = node("summary", t("hs.nationality") + ": " + (restoring && searchRequest.nationalities?.[0] ? searchRequest.nationalities[0] : "TR"));
  const natDetails = el("details", { cls: "compact-nationality-details" }, [natSummary, natRoot]);
  natRoot.addEventListener("input", (event) => {
    natSummary.textContent = t("hs.nationality") + ": " + (event.target.value.trim().toUpperCase() || "TR");
  });
  const submit = el("button", {
    text: t("hs.search"),
    cls: "primary",
    type: "submit",
    testid: "search-submit",
  });
  form.classList.add("hotel-compact-form");
  // #1577 step 6: "Residence country" and "Nationality" are the same kind of control: two plain short fields side by side (no folded nationality box)
  fields.append(natRoot);
  form.append(el("div", { cls: "hotel-search-toolbar" }, [fields, roomDetails, submit]));
  const mk = isAgency() ? markupControls({ api, hideNet: hideNet(), onToggle: () => { if (offers.length) renderOffers(lastSearchLocation); } }) : null; // sub-agency only
  if (mk) form.append(mk.node);
  const canSearchHotelbeds = session.user?.role === "system_admin";
  if (canSearchHotelbeds) {
    form.append(el("label", { cls: "hotelbeds-test-toggle" }, [
      el("input", { type: "checkbox", name: "supplier_test", value: "hotelbeds" }),
      node("span", t("hotelbeds.searchToggle")),
    ]));
  }
  form.onsubmit = async (e) => {
    e.preventDefault();
    message("");
    const f = new FormData(form),
      checkIn = stay.dataset.checkin,
      checkOut = stay.dataset.checkout,
      num = nights(checkIn, checkOut),
      adults = searchRooms.reduce((n, r) => n + r.adults, 0),
      childAges = searchRooms.flatMap((r) => r.ages),
      nats = [...natRoot.querySelectorAll("input")].map((x) =>
        x.value.trim().toUpperCase(),
      );
    if (checkIn < today() || !Number.isInteger(num) || num < 1 || num > 60)
      return message(t("hs.err.stay"));
    if (
      searchRooms.some(
        (r) =>
          !Number.isInteger(r.adults) ||
          r.adults < 1 ||
          r.adults + r.ages.length > 10 ||
          r.ages.some((a) => !Number.isInteger(a) || a < 0 || a > 17),
      )
    )
      return message(t("hs.err.rooms"));
    if (nats.length !== 1 || !/^[A-Z]{2}$/.test(nats[0]))
      return message(t("hs.err.nat"));
    const customerPct = mk ? mk.value() : null;
    if (Number.isNaN(customerPct)) return message(t("mk.error.MARKUP_PCT"));
    lastSearchLocation = String(f.get("location") || "");
    searchRequest = {
      checkIn,
      checkOut,
      rooms: searchRooms.length,
      adults,
      children: childAges.length,
      childAges,
      roomOccupancies: searchRooms.map((r) => ({
        adults: r.adults,
        children: r.ages.length,
        childAges: [...r.ages],
      })),
      nationalities: nats,
      location: String(f.get("location") || "")
        .trim()
        .slice(0, 100),
      limit: 50,
      page: 1,
      ...(canSearchHotelbeds && f.get("supplier_test") === "hotelbeds"
        ? { supplier_test: "hotelbeds" }
        : {}),
      ...(customerPct !== null && customerPct !== undefined ? { customerMarkupPct: customerPct } : {}),
    };
    const result = $("searchResults");
    result.replaceChildren(
      node("div", t("hs.searching"), "card"),
    );
    submit.disabled = true;
    try {
      const data = await api("/api/agency/searches", {
        method: "POST",
        body: searchRequest,
      });
      offers = Array.isArray(data.results) ? data.results : [];
      searchPagination = data.pagination || null;
      renderOffers(String(f.get("location") || ""));
    } catch (err) {
      result.replaceChildren(node("div", t("hs.failed"), "card"));
      fail(err);
    } finally {
      submit.disabled = false;
    }
  };
  document.body.classList.add("hs-page");
  view().classList.add("hs-stage");
  view().append(
    productTabs(
      el("div", { id: "product-hotels" }, [
        card(t("hs.title"), form),
        el("section", { id: "searchResults" }),
      ]),
    ),
  );
  if (restoring) {
    renderOffers(lastSearchLocation);
    requestAnimationFrame(() => window.scrollTo(0, searchScroll));
  }
}
function renderNats(root) {
  const old = root.querySelector("input")?.value || "TR";
  root.replaceChildren();
  const grid = el("div", { cls: "fields" });
  const f = field(
    t("hs.natLabel"),
    "nationality",
    "text",
    old,
    "search-nationality-0",
  );
  const inp = f.querySelector("input");
  inp.maxLength = 2;
  inp.placeholder = "TR";
  grid.append(f);
  root.append(grid);
}

let searchPagination = null;
async function loadMoreOffers() {
  if (!searchPagination?.hasMore) return;
  const next = searchPagination.page + 1;
  const data = await api("/api/agency/searches", {
    method: "POST",
    body: { ...searchRequest, page: next },
  });
  const seen = new Set(offers.map((o) => o.quoteId));
  for (const offer of data.results || [])
    if (!seen.has(offer.quoteId)) {
      offers.push(offer);
      seen.add(offer.quoteId);
    }
  searchPagination = data.pagination || null;
  renderOffers("");
}

let filterMemo = null;
function renderOffers(initial = "") {
  const root = $("searchResults");
  root.replaceChildren();
  const bar = el("div", { cls: "filters-bar" });
  const count = el("div", { cls: "count" });
  count.setAttribute("role", "status");
  count.setAttribute("aria-atomic", "true");
  bar.append(count);
  const location = field(
    t("hs.filter.location"),
    "location",
    "search",
    initial,
    "filter-location",
  );
  bar.append(location);
  // Filters and sort live in the URL and survive a new search for the same destination ("" = load more / same search).
  const destination = initial.trim().toLocaleLowerCase("tr");
  if (initial !== "" && filterMemo && filterMemo.destination !== destination) filterMemo = null;
  const state = filterMemo?.state ?? fromParams(new URLSearchParams(window.location.search));
  filterMemo = { destination: initial === "" ? filterMemo?.destination ?? destination : destination, state };
  const factsList = offers.map(factsOf);
  const factsOfOffer = new Map(offers.map((o, i) => [o, factsList[i]]));
  const sort = el("select", { testid: "sort-select" });
  const sortOptions = [["rec", "hs.sort.rec"], ["low", "hs.sort.low"], ["high", "hs.sort.high"]];
  if (factsList.some((f) => f.star !== null)) sortOptions.push(["stars", "hs.sort.stars"]);
  sortOptions.push(["name", "hs.sort.name"]);
  if (factsList.some((f) => f.dist !== null)) sortOptions.push(["distance", "hs.sort.distance"]);
  for (const [v, key] of sortOptions) sort.append(el("option", { value: v, text: t(key) }));
  if (!sortOptions.some(([v]) => v === state.sort)) state.sort = "rec";
  sort.value = state.sort;
  sort.addEventListener("change", () => { state.sort = sort.value; paint(); });
  bar.append(el("label", {}, [node("span", t("hs.sort")), sort]));
  const toggle = el("button", { type: "button", cls: "ghost filter-toggle", testid: "filter-toggle" });
  toggle.setAttribute("aria-expanded", "false");
  bar.append(toggle);
  const chips = el("div", { cls: "filter-chips" });
  chips.setAttribute("role", "group");
  chips.setAttribute("aria-label", t("hs.f.active"));
  const list = el("div");
  let panel;
  const backdrop = el("div", { cls: "filter-backdrop" });
  const setSheet = (open) => {
    panel.aside.classList.toggle("open", open);
    backdrop.classList.toggle("open", open);
    toggle.setAttribute("aria-expanded", String(open));
    if (open) panel.aside.querySelector("input,button")?.focus();
    else if (document.activeElement && panel.aside.contains(document.activeElement)) toggle.focus();
  };
  let visible = offers.length;
  panel = createFilterPanel({ offers, state, money, onChange: () => paint(), onClose: () => setSheet(false), resultCount: () => visible });
  backdrop.addEventListener("click", () => setSheet(false));
  panel.aside.addEventListener("keydown", (event) => { if (event.key === "Escape" && panel.aside.classList.contains("open")) { event.stopPropagation(); setSheet(false); } });
  toggle.addEventListener("click", () => setSheet(!panel.aside.classList.contains("open")));
  const main = el("div", { cls: "results-main" }, [bar, chips, list]);
  if (searchPagination?.hasMore)
    main.append(
      btn(
        t("hs.more"),
        async () => {
          try {
            await loadMoreOffers();
          } catch (e) {
            fail(e);
          }
        },
        false,
        "search-load-more",
      ),
    );
  root.append(el("div", { cls: "results-layout" }, [panel.aside, main]), backdrop);
  const unspecified = (x) =>
    x === null || x === undefined ? t("hs.unspecified") : policy(x);
  const tag = (text, title) => {
    const s = node("span", text, "tag");
    s.title = title ?? text;
    return s;
  };
  const stars = (c) => {
    const n = Number(c);
    return Number.isInteger(n) && n >= 1 && n <= 5 ? n : 0;
  };
  const part = (text) => node("bdi", text);
  function renderChips() {
    chips.replaceChildren();
    const items = [];
    const unit = [...new Set(offers.map((o) => o.currency).filter(Boolean))].length === 1 ? offers[0]?.currency : "";
    if (state.min !== "" || state.max !== "") items.push([(state.min || "0") + " – " + (state.max || "∞") + " " + unit, () => { state.min = ""; state.max = ""; }]);
    if (state.free) items.push([t("hs.f.free"), () => { state.free = false; }]);
    for (const key of state.boards) items.push([factsList.find((f) => f.boardKey === key)?.boardLabel || key, () => state.boards.delete(key)]);
    for (const n of [...state.stars].sort((x, y) => y - x)) items.push(["★".repeat(n), () => state.stars.delete(n)]);
    for (const v of state.types) items.push([v, () => state.types.delete(v)]);
    for (const key of state.amenities) items.push([t("hs.am." + key), () => state.amenities.delete(key)]);
    if (state.dist !== "") items.push([t("hs.f.distance") + " ≤ " + state.dist, () => { state.dist = ""; }]);
    for (const [text, remove] of items) {
      const chip = el("button", { type: "button", cls: "filter-chip", testid: "filter-chip" }, [node("span", text), node("span", "×")]);
      chip.setAttribute("aria-label", tf("hs.f.remove", { x: text }));
      chip.addEventListener("click", () => { remove(); paint(); });
      chips.append(chip);
    }
    if (items.length) {
      chips.append(btn(t("hs.f.clear"), () => { resetState(state); paint(); }, false, "filter-clear"));
    }
    chips.hidden = !items.length;
    toggle.textContent = t("hs.f.open") + (items.length ? " (" + items.length + ")" : "");
  }
  function syncUrl() {
    const url = new URL(window.location.href);
    for (const key of FILTER_PARAMS) url.searchParams.delete(key);
    for (const [key, value] of toParams(state)) url.searchParams.set(key, value);
    window.history.replaceState(window.history.state, "", url);
  }
  function paint() {
    list.replaceChildren();
    const q = location
      .querySelector("input")
      .value.trim()
      .toLocaleLowerCase("tr");
    const filtered = sortOffers(
      offers.filter(
        (o) =>
          (String(o.hotel?.name || "") + " " + String(o.hotel?.location || ""))
            .toLocaleLowerCase("tr")
            .includes(q) && matches(factsOfOffer.get(o), state, null),
      ),
      factsOfOffer,
      state.sort,
    );
    visible = filtered.length;
    sort.value = state.sort;
    count.textContent = tf("hs.countOf", { n: filtered.length, total: offers.length });
    panel.update();
    renderChips();
    syncUrl();
    if (!filtered.length) {
      list.append(
        el("div", { cls: "card empty" }, [
          node("div", t("hs.empty")),
          node("p", t("hs.emptyHint"), "small"),
        ]),
      );
      return;
    }
    // UI-SEARCH-HOTEL-1 (#1557, owner 29 Nov, S1.32 / S1-358 / S1-360): ONE compact card per hotel (all hotels, in the order of the chosen sort, i.e. the
    // hotel's best option first); the hotel's room options open inside the card. Until the server sends hotels[] (SEARCH-HOTEL-1 #1556) the options of
    // the same hotel are grouped here by hotel key; the server's grouping replaces this when it lands.
    const groups = new Map();
    for (const o of filtered) {
      const key = String(o.hotel?.groupKey ?? o.hotel?.group_key ?? o.hotel?.id ?? o.hotelId ?? o.hotel?.name ?? o.quoteId);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(o);
    }
    count.textContent = tf("hs.countHotels", { h: groups.size, n: filtered.length });
    for (const [key, options] of groups) {
      options.sort((x, y) => Number(x.total) - Number(y.total));
      list.append(hotelCard(key, options));
    }
  }
  // one hotel: photo (or placeholder), name, stars, area, the cheapest option's room + board, its TOTAL price, "Select room" and "open in a new tab"
  function hotelCard(key, options) {
    const o = options[0];
    const rating = stars(o.hotel?.category);
    const photo = el("div", { cls: "hotel-photo" + (o.hotel?.image ? "" : " is-empty"), testid: "hotel-photo" });
    if (o.hotel?.image) { const img = el("img"); img.src = o.hotel.image; img.alt = ""; img.loading = "lazy"; photo.append(img); }
    const head = el("div", { cls: "offer-head" });
    if (searchRequest.supplier_test === "hotelbeds" && options.some((x) => x.source === "supplier")) head.append(node("span", "TEST", "chip"));
    head.append(node("h2", o.hotel?.name || t("hs.unknownHotel")));
    { const seal = specialOfferSeal(o); if (seal) head.append(seal); } // S1-259: only the API flag decides
    if (rating) { const st = node("span", "★".repeat(rating), "offer-stars"); st.setAttribute("role", "img"); st.setAttribute("aria-label", tf("hs.stars", { n: rating })); head.append(st); }
    const cheapest = node("p", [o.room?.name ? roomType(o.room.name) : "", o.board ? boardName(o.board) : ""].filter(Boolean).join(" · "), "offer-room"); // S1-381, S1-373
    const main = el("div", { cls: "offer-main" }, [head, node("p", String(o.hotel?.location || t("hs.noLocation")), "offer-loc"), cheapest,
      node("p", tf("hs.optionsN", { n: options.length }), "small muted")]);
    const cust = isAgency() ? priceLines(o, { currency: o.currency, money: moneyLocal, hideNet: hideNet().get() }) : null;
    const price = el("div", { cls: "offer-side" }, [node("div", cust ? cust.main : moneyLocal(o.total, o.currency), "price"), node("p", t("hs.totalStay"), "small muted")]);
    // MARKUP-2 (#1144): customer price leads for a sub-agency; the net line and profit % go away while "Hide net price" is on
    if (cust) { const lbl = node("p", t("mk.customerPrice"), "small muted"); lbl.dataset.testid = "customer-price-label"; price.append(lbl);
      if (cust.net !== null) { const line = node("p", t("mk.net") + ": " + cust.net + (cust.pct !== null ? " · " + tf("mk.profitPct", { p: cust.pct }) : ""), "small muted"); line.dataset.testid = "net-line"; price.append(line); } }
    const expand = btn(t("hs.selectRoom"), () => toggle(), true, "hotel-select");
    expand.setAttribute("aria-expanded", "false");
    const href = hotelPageHref(key, o);
    const openNew = el("a", { cls: "ghost sm hotel-open", testid: "hotel-open", text: "↗" });
    openNew.href = href; openNew.target = "_blank"; openNew.rel = "noopener"; openNew.title = t("hs.openNewTab"); openNew.setAttribute("aria-label", t("hs.openNewTab"));
    price.append(el("div", { cls: "offer-actions" }, [expand, openNew]));
    const rooms = el("div", { cls: "hotel-rooms", testid: "hotel-rooms" }); rooms.hidden = true;
    const card = el("article", { cls: "card offer result hotel-card", testid: "result-card" }, [photo, main, price, rooms]);
    card.dataset.hotel = key;
    function toggle() {
      const open = rooms.hidden;
      if (open && !rooms.childElementCount) rooms.append(roomOptionsTable(options));
      rooms.hidden = !open; expand.setAttribute("aria-expanded", String(open));
    }
    card.addEventListener("dblclick", (e) => { if (!e.target.closest("button, a, input, select")) window.open(href, "_blank", "noopener"); });
    return card;
  }
  location.querySelector("input").addEventListener("input", paint);
  paint();
}
// the room options of one hotel: room | board | cancellation | total | book (used in the expanded card and on the hotel page)
function roomOptionsTable(options) {
  const table = el("table", { cls: "list compact", testid: "room-options" });
  const head = el("tr");
  for (const k of ["room", "board", "cancel", "total", "action"]) head.append(node("th", t("hs.col." + k)));
  table.append(el("thead", {}, [head]));
  const body = el("tbody");
  for (const o of options) {
    const days = freeCancelDays(o);
    const cancel = days === null ? policy(o.cancellationPolicy, o.currency) : days > 0 ? tf("hs.cancel.freeUntil", { n: days }) : t("hs.cancel.none"); // #1558: supplier terms as text
    const cust = isAgency() ? priceLines(o, { currency: o.currency, money: moneyLocal, hideNet: hideNet().get() }) : null;
    const tr = el("tr", { testid: "room-option" });
    tr.append(roomLabel(node("td", ""), o.room?.name || "—"), node("td", o.board ? boardName(o.board) : "—"), node("td", cancel), node("td", cust ? cust.main : moneyLocal(o.total, o.currency))); // S1-381: room type only
    const actions = el("td", { cls: "actions" });
    actions.append(btn(t("hs.detail"), () => offerDetail(o), false, "result-detail"), btn(t("hs.book"), () => bookingForm(o), true, "book-button"));
    tr.append(actions); body.append(tr);
  }
  table.append(body);
  return el("div", { cls: "scroll" }, [table]);
}
// free-cancellation days of an option, from the same rule the filters use (null when the option does not say)
function freeCancelDays(o) {
  const days = o.cancellationPolicy?.freeCancellationDays ?? o.cancellationPolicy?.freeDays ?? o.cancellationPolicy?.free_cancellation_days;
  return Number.isInteger(days) ? days : null;
}
// the hotel page (?page=hotel): shareable, survives a reload: the search and the hotel key travel in the address
function hotelPageHref(key, o) {
  const url = new URL(window.location.href);
  url.search = "";
  const p = url.searchParams;
  p.set("page", "hotel"); p.set("id", key);
  p.set("q", String(searchRequest.location || o.hotel?.name || ""));
  p.set("ci", searchRequest.checkIn); p.set("co", searchRequest.checkOut);
  p.set("occ", JSON.stringify(searchRequest.roomOccupancies ?? []));
  p.set("nat", (searchRequest.nationalities ?? ["TR"]).join(","));
  return url.href;
}
async function renderHotelPage(key) {
  const p = new URLSearchParams(window.location.search);
  let occ = []; try { occ = JSON.parse(p.get("occ") || "[]"); } catch {}
  const adults = occ.reduce((n, r) => n + (r.adults || 0), 0) || 2, childAges = occ.flatMap((r) => r.childAges ?? []);
  searchRequest = { checkIn: p.get("ci"), checkOut: p.get("co"), rooms: occ.length || 1, adults, children: childAges.length, childAges,
    roomOccupancies: occ.length ? occ : [{ adults: 2, children: 0, childAges: [] }], nationalities: (p.get("nat") || "TR").split(","), location: p.get("q") || "", limit: 50, page: 1 };
  const data = await api("/api/agency/searches", { method: "POST", body: searchRequest });
  const results = Array.isArray(data.results) ? data.results : [];
  const options = results.filter((o) => String(o.hotel?.groupKey ?? o.hotel?.group_key ?? o.hotel?.id ?? o.hotelId ?? o.hotel?.name ?? o.quoteId) === key).sort((x, y) => Number(x.total) - Number(y.total));
  if (!options.length) { view().append(el("section", { cls: "card", testid: "hotel-page" }, [node("p", t("hs.hotelGone"), "muted")])); return; }
  const o = options[0];
  $("pageTitle").textContent = o.hotel?.name || t("hs.unknownHotel");
  view().append(el("section", { cls: "card", testid: "hotel-page" }, [
    node("h2", o.hotel?.name || t("hs.unknownHotel")), node("p", String(o.hotel?.location || ""), "offer-loc"),
    node("p", dateTR(searchRequest.checkIn) + " – " + dateTR(searchRequest.checkOut), "small muted"), roomOptionsTable(options)]));
}
// UI-SEARCH-FIX-2 (#1558, S1.32 §5, S1-359): a policy is never shown as JSON. Supplier cancellation terms ([{amount, from}, ...], Hotelbeds)
// become one line in the user's language: "free until 28 Nov 23:59, then 139.99 EUR"; any other object becomes "key: value" text.
function policy(x, currency) {
  if (typeof x === "string") return x;
  if (x === null || x === undefined) return t("hs.unspecified");
  const cancel = cancelPolicyText(x, currency);
  if (cancel) return cancel;
  if (typeof x !== "object") return String(x);
  return Object.entries(x).filter(([, v]) => v !== null && v !== undefined && typeof v !== "object").map(([k, v]) => k + ": " + v).join(" · ") || t("hs.unspecified");
}
// #1567 REJ-FIX: usable steps only (an amount that is missing / null is skipped, never shown as 0), in time order; each keeps the
// supplier's own local date and time from the offset in "from" (never the browser's zone)
function cancelSteps(x) {
  const list = Array.isArray(x) ? x : Array.isArray(x?.cancellationPolicies) ? x.cancellationPolicies : null;
  return (list || [])
    .filter((c) => c && typeof c.from === "string" && c.amount !== null && c.amount !== undefined && String(c.amount).trim() !== "" && Number.isFinite(Number(c.amount)))
    .map((c) => ({ ...c, at: new Date(c.from) }))
    .filter((c) => !Number.isNaN(c.at.getTime()))
    .sort((a, b) => a.at - b.at);
}
function supplierTime(from) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(from);
  const when = m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : new Date(from).getTime();
  return new Intl.DateTimeFormat(getLanguage(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" }).format(when);
}
// the card: one line with the fee that applies now and the next step (S1.32 §5)
function cancelPolicyText(x, currency) {
  const steps = cancelSteps(x);
  if (!steps.length) return null;
  const fee = (c) => money(Number(c.amount), c.currency || currency || "");
  const now = Date.now();
  const next = steps.find((c) => c.at.getTime() > now);
  const current = [...steps].reverse().find((c) => c.at.getTime() <= now);
  if (!current) return tf("hs.cancel.untilThen", { date: supplierTime(next.from), amount: fee(next) });
  return next ? tf("hs.cancel.nowNext", { amount: fee(current), next: fee(next), date: supplierTime(next.from) }) : tf("hs.cancel.fromNow", { amount: fee(current) });
}
// the detail: every step, so the highest fee is visible
function cancelStepsList(x, currency) {
  const steps = cancelSteps(x);
  if (!steps.length) return null;
  const list = el("ul", { cls: "cancel-steps", testid: "cancel-steps" });
  if (steps[0].at.getTime() > Date.now()) list.append(node("li", tf("hs.cancel.freeUntilDate", { date: supplierTime(steps[0].from) })));
  for (const c of steps) list.append(node("li", tf("hs.cancel.step", { date: supplierTime(c.from), amount: money(Number(c.amount), c.currency || currency || "") })));
  return list;
}
// MARKUP-2: totals for a sub-agency show the customer price; the net total follows only while "Hide net price" is off
function totalLines(o, currency) {
  const cust = isAgency() ? priceLines(o, { currency, money: moneyLocal, hideNet: hideNet().get() }) : null;
  if (!cust) return [node("p", "Toplam: " + moneyLocal(o.total, currency))];
  const lines = [node("p", t("mk.customerPrice") + ": " + cust.main)]; lines[0].dataset.testid = "customer-total";
  if (cust.net !== null) { const net = node("p", t("mk.net") + ": " + cust.net + (cust.pct !== null ? " · " + tf("mk.profitPct", { p: cust.pct }) : "")); net.dataset.testid = "net-total"; lines.push(net); }
  return lines;
}
function bookingTotalLines(b) {
  const price = b.customerPrice ?? b.customer_price;
  if (!isAgency() || price === undefined || price === null) return [node("p", "Toplam: " + money(b.total, b.currency))];
  return totalLines({ total: b.total, customerPrice: price, customerMarkupPct: b.customerMarkupPct ?? b.customer_markup_pct }, b.currency);
}
function offerDetail(o) {
  clear();
  const box = el("div", {}, [
    node("h2", o.hotel?.name || "Otel"),
    ...[specialOfferSeal(o)].filter(Boolean),
    (() => { const p = node("p", "Oda: " + roomType(o.room?.name || "") + " · " + boardName(o.board || "")); p.dataset.testid = "offer-detail-room";
      if (o.room?.name && roomType(o.room.name) !== o.room.name) p.title = o.room.name; return p; })(), // S1-381: type only, the full contract text on hover
    node(
      "p",
      "İptal ve ödeme koşulları: " +
        (termsValid(o.cancellationPolicy, o.paymentTerms) ? termsText(o.cancellationPolicy, o.paymentTerms) : cancelSteps(o.cancellationPolicy).length ? "" : policy(o.cancellationPolicy, o.currency)), // #1558: supplier terms as text
    ),
    ...(termsValid(o.cancellationPolicy, o.paymentTerms) ? [] : [cancelStepsList(o.cancellationPolicy, o.currency)].filter(Boolean)), // #1567 REJ-FIX: every step on the detail
    ...totalLines(o, o.currency),
  ]);
  for (const n of o.nights || [])
    box.append(
      node(
        "p",
        dateTR(n.date) +
          " · " +
          money(n.price, o.currency) +
          (n.allRooms ? " (tüm odalar)" : " (oda başı)"),
      ),
    );
  if (o.fx) box.append(node("p", "Kur: " + policy(o.fx)));
  box.append(
    btn("Rezervasyona geç", () => bookingForm(o), true, "book-button"),
    btn("Aramaya dön", () => go("search")),
  );
  view().append(card("Teklif ayrıntıları", box));
}
function bookingForm(o) {
  quote = o;
  bookingKey = crypto.randomUUID();
  clear();
  { const seal = specialOfferSeal(o); if (seal) view().append(seal); }
  const form = el("form", {}),
    guestFields = el("div", { cls: "fields" });
  for (const [label, key, type] of [
    ["Ad", "firstName", "text"],
    ["Soyad", "lastName", "text"],
    ["E-posta", "email", "email"],
    ["Telefon", "phone", "tel"],
    ["Aile milliyeti (ISO)", "nationality", "text"],
  ])
    guestFields.append(
      field(
        label,
        key,
        type,
        key === "nationality" ? searchRequest.nationalities[0] : "",
        "guest-" + key,
      ),
    );
  const extras = el("div", { cls: "grid" });
  const other = [];
  for (let i = 1; i < searchRequest.adults; i++)
    other.push({ type: "adult", age: null });
  for (const age of searchRequest.childAges) other.push({ type: "child", age });
  other.forEach((g, i) => {
    const section = el("div", { cls: "room" }, [
      node("h3", (g.type === "adult" ? "Yetişkin " : "Çocuk ") + (i + 1)),
      field("Ad", "firstName", "text", "", "guest-other-" + i + "-firstName"),
      field("Soyad", "lastName", "text", "", "guest-other-" + i + "-lastName"),
      node("p", "Aile milliyeti aramada seçildi.", "muted"),
    ]);
    extras.append(section);
  });
  const note = field(
    "Operasyon notu",
    "operationNote",
    "textarea",
    "",
    "guest-operationNote",
  );
  const submit = el("button", {
      text: "Rezervasyonu oluştur",
      cls: "primary",
      type: "submit",
      testid: "booking-submit",
    }),
    draft = btn(
      "Taslak oluştur",
      () => {
        form.dataset.draft = "true";
        form.requestSubmit();
      },
      false,
      "submit-draft-button",
    );
  form.append(
    ...totalLines(o, o.currency),
    guestFields,
    node("h2", "Diğer misafirler"),
    extras,
    note,
    el("div", { cls: "actions" }, [submit, draft]),
  );
  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(form),
      lead = {
        firstName: f.get("firstName"),
        lastName: f.get("lastName"),
        email: f.get("email"),
        phone: f.get("phone"),
        nationality: String(f.get("nationality") || "").toUpperCase(),
        adults: searchRequest.adults,
        children: searchRequest.children,
        childAges: searchRequest.childAges,
      },
      otherGuests = [...extras.children].map((section, i) => {
        const inputs = section.querySelectorAll("input");
        return {
          ...other[i],
          firstName: inputs[0].value,
          lastName: inputs[1].value,
          nationality: lead.nationality,
        };
      });
    if (
      !/^[A-Z]{2}$/.test(lead.nationality) ||
      lead.nationality !== searchRequest.nationalities[0]
    )
      return message("Aile milliyeti aramada seçilen milliyetle aynı olmalı.");
    submit.disabled = true;
    try {
      const result = await api("/api/agency/bookings", {
        method: "POST",
        headers: { "Idempotency-Key": bookingKey },
        body: {
          quoteId: o.quoteId,
          guest: lead,
          otherGuests,
          operationNote: f.get("operationNote"),
          draft: form.dataset.draft === "true",
        },
      });
      message("Rezervasyon isteği alındı.");
      bookingKey = null;
      go("bookings");
    } catch (err) {
      fail(err);
      if (
        ["PRICE_CHANGED", "ALLOTMENT_UNAVAILABLE", "QUOTE_EXPIRED"].includes(
          err.code,
        )
      )
        message("Fiyat veya kontenjan değişti. Lütfen yeniden arama yapın.");
    } finally {
      submit.disabled = false;
      delete form.dataset.draft;
    }
  };
  view().append(card("Rezervasyon bilgileri", form));
}
const statusTR = {
  draft: "Taslak",
  pending: "Bekliyor",
  approved: "Onaylandı",
  rejected: "Reddedildi",
  cancelled: "İptal edildi",
  active: "Aktif",
  inactive: "Pasif",
};
const selectField = (label, name, options, value = "") =>
  el("label", {}, [
    node("span", label),
    el(
      "select",
      { name },
      options.map(([v, t]) =>
        el("option", {
          value: v,
          text: t,
          selected: String(v) === String(value),
        }),
      ),
    ),
  ]);
const formValues = (form) => Object.fromEntries(new FormData(form));
function editor(
  title,
  url,
  method,
  fields,
  done,
  transform = (x) => x,
  onSaveError = fail,
  beforeSend = null,
) {
  const form = el("form");
  for (const spec of fields) {
    const [label, name, type = "text", value = "", opts] = spec;
    form.append(
      type === "select"
        ? selectField(label, name, value.options, value.selected)
        : field(label, name, type, value, undefined, opts),
    );
  }
  form.append(el("button", { text: t("l10n.save"), type: "submit", cls: "primary" }));
  const send = async (raw) => {
    try {
      await api(url, { method, body: transform(raw) });
    } catch (err) {
      onSaveError(err, form);
      return;
    }
    saved("Kaydedildi.");
    try {
      await done();
    } catch (err) {
      fail(err);
    }
  };
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    message(""); // a message from the previous try (for example "enter a price") must not stay on screen after the user corrected it
    const raw = formValues(form);
    // beforeSend(raw) may stop the save with a message ({ stop }) or ask once first ({ ask }); a plain form has none
    const verdict = beforeSend ? beforeSend(raw) : null;
    if (verdict?.stop) return message(verdict.stop);
    if (verdict?.ask) return askInline(verdict.ask, () => send(raw));
    await send(raw);
  };
  return card(title, form);
}
function interventionRightsEditor(path, rights) {
  const form = el("form");
  const toggles = ["takeover", "price_correction", "penalty_waiver", "supplier_change"].map(action => {
    const input = el("input", { type: "checkbox", name: action, checked: rights[action] });
    form.append(el("label", { cls: "intervention-right" }, [input, node("span", t("intervention." + action))]));
    return input;
  });
  const save = el("button", { text: t("intervention.save"), type: "submit", cls: "primary" });
  form.append(save);
  form.onsubmit = async event => {
    event.preventDefault();
    save.disabled = true;
    try {
      await api(path, {
        method: "PUT",
        body: Object.fromEntries(toggles.map(input => [input.name, input.checked])),
      });
      if (form.isConnected) message(t("intervention.saved"));
    } catch (error) {
      if (form.isConnected) fail(error);
    } finally {
      save.disabled = false;
    }
  };
  return card(t("intervention.title"), form);
}

const numKeys =
  (...keys) =>
  (raw) => {
    for (const key of keys)
      if (raw[key] !== undefined) raw[key] = Number(raw[key]);
    return raw;
  };
const choice = (label, name, rows, selected = "") => [
  label,
  name,
  "select",
  { options: rows, selected },
];
const askInline = (title, action) => {
  const root = el("div", { cls: "notice" }, [node("p", title)]);
  const controls = el("div", { cls: "actions" }, [
    btn(
      "Onayla",
      async () => {
        try {
          await action();
          root.remove();
        } catch (e) {
          fail(e);
        }
      },
      true,
    ),
    btn("Vazgeç", () => root.remove()),
  ]);
  root.append(controls);
  view().prepend(root);
};
function hotelStatusError(error) {
  if (!error.status) {
    message(t("hotel.statusNetworkError"));
    return;
  }
  const code =
    typeof error.code === "string" && /^[A-Z][A-Z0-9_]{0,63}$/.test(error.code)
      ? " · " + error.code
      : "";
  message(t("hotel.statusSaveError") + " (HTTP " + error.status + code + ")");
}
async function hotels() {
  const data = await api("/api/admin/hotels"),
    items = data.items || [];
  clear();
  const list = el("div", { cls: "scroll" }),
    table = el("table", { cls: "list closed-rows" }), // S1-369: closed rows fit the card; no max-content width (details wrap under the row)
    head = el("tr");
  // UI-DENSITY-1 step 2 (#1577, S1.34 / S1-369): the closed row is the hotel's name + status only; the rest (area, rooms, rate plans, publications,
  // owner) opens under the row (▸); the name opens the hotel (it keeps the old "Yönet" test id); activate / deactivate / delete sit in one "⋯" menu,
  // delete asks first and the server refuses a hotel with bookings or links (HOTEL_NOT_EMPTY, the reason is shown).
  const columns = ["hotel", "status", "actions"];
  for (const key of columns) head.append(node("th", key === "actions" ? "" : t("columns." + key)));
  const draw = (rows) => {
  table.replaceChildren(head);
  for (const h of rows) {
    const tr = el("tr", { testid: "hotel-row-" + h.id, cls: "row-closed" });
    const more = el("tr", { cls: "row-more", testid: "hotel-more-" + h.id }); more.hidden = true;
    const facts = el("dl", { cls: "row-facts" });
    for (const [label, value] of [[t("columns.location"), h.location], [t("columns.rooms"), h.room_count], [t("columns.ratePlans"), h.rate_plan_count],
      [t("columns.publications"), h.publication_count], [t("columns.owner"), h.owner_agency_name]]) facts.append(el("div", { cls: "row-fact" }, [node("dt", label), node("dd", value === null || value === undefined || value === "" ? "—" : String(value))]));
    more.append(el("td", { colspan: "3" }, [facts]));
    const caret = el("button", { type: "button", cls: "ghost sm row-caret", testid: "hotel-expand-" + h.id, text: "▸" });
    caret.setAttribute("aria-expanded", "false"); caret.setAttribute("aria-label", t("lf.more"));
    caret.addEventListener("click", () => { more.hidden = !more.hidden; caret.setAttribute("aria-expanded", String(!more.hidden)); caret.textContent = more.hidden ? "▸" : "▾"; });
    const name = el("button", { type: "button", cls: "linklike row-name", testid: "hotel-manage-" + h.id, text: h.name });
    name.title = h.name; name.addEventListener("click", () => hotelDetail(h.id));
    tr.append(el("td", {}, [el("div", { cls: "row-id" }, [caret, name])]), node("td", statusTR[h.status] || h.status)); // flex inside the cell: a flex td breaks the table layout
    const active = h.status === "active";
    const toggle = btn(t(active ? "hotel.deactivate" : "hotel.activate"), async () => {
      message("");
      try { await api("/api/admin/hotels/" + encodeURIComponent(h.id), { method: "PATCH", body: { status: active ? "inactive" : "active" } }); }
      catch (error) { hotelStatusError(error); return; }
      try { await hotels(); } catch (error) { fail(error); }
    }, false, "hotel-" + (active ? "deactivate" : "activate") + "-" + h.id);
    const del = btn("Sil", () => askInline("Otel silinsin mi? Yalnızca boş ve taslak/pasif otel silinebilir.", async () => {
      try { await api("/api/admin/hotels/" + encodeURIComponent(h.id), { method: "DELETE" }); await hotels(); }
      catch (e) { if (e.code === "HOTEL_NOT_EMPTY") { message(hotelDeleteReason(e)); return; } throw e; }
    }), false, "hotel-delete-" + h.id);
    tr.append(el("td", { cls: "row-menu-cell" }, [rowMenu([toggle, del], { label: t("lf.actions"), testid: "hotel-menu-" + h.id })])); // not ".actions": that class makes the cell a flex box with margins
    table.append(tr, more);
  }
  };
  list.append(table);
  // #1207 part E: shared filter panel. Fields the list rows do not carry are marked "server filter missing".
  const statuses = [...new Set(items.map((h) => h.status).filter(Boolean))].map((v) => [v, statusTR[v] || v]);
  const panel = listFilter({
    id: "ht", pagination: "#1286", userId: session.user?.id ?? "me",
    fields: [
      { key: "location", label: t("lf.region"), type: "text" },
      { key: "status", label: t("l10n.status"), type: "select", options: statuses },
      { key: "owner", label: t("columns.owner"), type: "text", get: (h) => h.owner_agency_name || "" },
      { key: "owner_type", label: t("lf.ownerType"), type: "text", serverMissing: "#1286" },
      { key: "stars", label: t("lf.stars"), type: "text", serverMissing: "#1286" },
      { key: "sale_target", label: t("lf.saleTarget"), type: "text", serverMissing: "#1286" },
      { key: "contract_valid", label: t("lf.contractValid"), type: "text", serverMissing: "#1286" },
      { key: "stop_sale", label: t("lf.stopSale"), type: "text", serverMissing: "#1286" },
    ],
    search: (h) => `${h.name} ${h.location ?? ""} ${h.owner_agency_name ?? ""}`,
    csv: { name: "hotels.csv", columns: [
      { key: "name", label: t("columns.hotel") }, { key: "location", label: t("columns.location") }, { label: t("columns.status"), get: (h) => statusTR[h.status] || h.status },
      { key: "room_count", label: t("columns.rooms") }, { key: "rate_plan_count", label: t("columns.ratePlans") }, { label: t("columns.owner"), get: (h) => h.owner_agency_name || "" }] },
    onChange: () => draw(panel.apply(items)),
  });
  draw(panel.apply(items));
  view().append(card("Oteller (" + items.length + ")",
    el("div", { cls: "lf-layout" }, [panel.el, list]),
  ));
  if (
    ["system_admin", "back_office", "master_agency"].includes(
      session.user?.role,
    )
  ) {
    // S1.26 (S1-250): whoever loads a product owns it; the owner is shown, never chosen (BED4BOOK for the operator, the own company for a DMC)
    const ownerText = node("p", t("own.owner") + ": " + t(isDmc() ? "own.ownerOwn" : "own.ownerBed4book"), "muted");
    ownerText.dataset.testid = "owner-readonly";
    view().append(
      card(
        t("l10n.newHotel"),
        wrap(
          ownerText,
          editor(
            t("l10n.createNewHotel"),
            "/api/admin/hotels",
            "POST",
            [
              [t("l10n.hotelName2"), "name"],
              ["Konum", "location"],
            ],
            () => hotels(),
          ),
        ),
      ),
    );
  }
}
function hotelDetail(id) {
  return go("hotel-detail", "pushState", id);
}
async function renderHotelDetail(id) {
  const h = await api("/api/admin/hotels/" + encodeURIComponent(id));
  clear();
  view().append(btn("Otellere dön", () => go("hotels")));
  view().append(
    editor(
      "Otel bilgilerini düzenle",
      "/api/admin/hotels/" + id,
      "PATCH",
      [
        [t("l10n.hotelName2"), "name", "text", h.name],
        // empty location shows a placeholder (the server may hold "-"); an empty field keeps the stored value
        ["Konum", "location", "text", h.location && h.location !== "-" ? h.location : "", { placeholder: "Şehir / bölge", required: false }],
        choice(
          t("l10n.status"),
          "status",
          [
            ["draft", "Taslak"],
            ["active", "Aktif"],
            ["inactive", "Pasif"],
          ],
          h.status,
        ),
      ],
      () => hotelDetail(id),
      (raw) => { if (!raw.location) delete raw.location; return raw; }, // an empty location leaves the stored value alone
      (error, form) => {
        const status = form.elements.namedItem("status");
        if (status.value === h.status) {
          fail(error);
          return;
        }
        status.value = h.status;
        hotelStatusError(error);
      },
    ),
  );
  const rooms = h.rooms || [],
    plans = h.ratePlans || [],
    publications = h.publications || [];
  // UI-COMPACT-1 (#1412): rooms are one row each, price plans nest under their room, actions live in a "⋯" row menu.
  const editRoom = (room) => {
    clear();
    view().append(
      editor(
        "Oda düzenle",
        "/api/admin/rooms/" + room.id,
        "PATCH",
        [
          ["Oda adı", "name", "text", room.name],
          ["Yetişkin kapasitesi", "maxAdults", "number", room.max_adults],
          ["Çocuk kapasitesi", "maxChildren", "number", room.max_children],
        ],
        () => hotelDetail(id),
        numKeys("maxAdults", "maxChildren"),
      ),
    );
  };
  const askRoomDelete = (room) =>
    askInline("Oda silinsin mi? Yalnızca fiyat planı olmayan oda silinebilir.", async () => {
      await api("/api/admin/rooms/" + encodeURIComponent(room.id), { method: "DELETE" });
      await hotelDetail(id);
    });
  const askPlanDelete = (plan) =>
    askInline("Fiyat planı silinsin mi? Yalnızca rezervasyonu olmayan plan silinebilir.", async () => {
      await api("/api/admin/rate-plans/" + encodeURIComponent(plan.id), { method: "DELETE" });
      await hotelDetail(id);
    });
  const statusChip = (on) => node("span", on ? "Aktif" : "Pasif", "chip " + (on ? "chip-ok" : "chip-off"));
  const cellText = (text, cls) => { const td = el("td", { cls }); td.append(node("span", text, "trunc")); td.firstChild.title = text; return td; };
  if (rooms.length) {
    const body = el("tbody");
    for (const room of rooms) {
      const roomRow = el("tr", { cls: "hd-room-row", testid: "room-row-" + room.id }, [
        cellText(roomType(room.name)), // S1-381: room type only; the full contract text is the title below and in the edit form
        el("td", { text: String(room.max_adults), cls: "ncol" }),
        el("td", { text: String(room.max_children), cls: "ncol" }),
        el("td", {}, [statusChip(room.active)]),
        el("td", { cls: "col-actions" }, [
          el("div", { cls: "row-actions" }, [
            btn("+ Fiyat planı", () => ratePlanCreate(id, room), false, "room-rate-add-" + room.id),
            rowMenu(
              [
                btn("Düzenle", () => editRoom(room), false, "room-edit-" + room.id),
                btn(
                  room.active ? "Pasif" : "Aktif",
                  async () => {
                    await api("/api/admin/rooms/" + encodeURIComponent(room.id), { method: "PATCH", body: { active: !room.active } });
                    await hotelDetail(id);
                  },
                  false,
                  "room-toggle-" + room.id,
                ),
                btn("Sil", () => askRoomDelete(room), false, "room-delete-" + room.id),
              ],
              { label: roomType(room.name) + " · işlemler", testid: "room-menu-" + room.id },
            ),
          ]),
        ]),
      ]);
      roomRow.firstChild.firstChild.title = room.name;
      body.append(roomRow);
      for (const plan of plans.filter((x) => x.room_id === room.id)) {
        const incomplete = !termsValid(plan.cancellation_policy, plan.payment_terms);
        const label = plan.board_name + " · " + plan.currency;
        const planRow = el("tr", { cls: "hd-plan-row", testid: "plan-row-" + plan.id }, [
          (() => { const td = cellText("↳ " + label, "plan-name"); if (incomplete) td.append(node("span", "Koşullar eksik – yayınlanamaz", "warn-inline")); return td; })(),
          el("td", { colSpan: 2 }),
          el("td", {}, [statusChip(plan.active)]),
          el("td", { cls: "col-actions" }, [
            rowMenu(
              [
                btn("Takvim", () => rateCalendar(id, plan), false, "plan-calendar-" + plan.id),
                btn("Yayınlar", () => publicationEditor(id, plan, publications), false, "plan-pubs-" + plan.id),
                btn("Düzenle", () => ratePlanEdit(id, plan), false, "plan-edit-" + plan.id),
                btn("Sil", () => askPlanDelete(plan), false, "plan-delete-" + plan.id),
              ],
              { label: label + " · işlemler", testid: "plan-menu-" + plan.id },
            ),
          ]),
        ]);
        body.append(planRow);
      }
    }
    const head = el("tr", {}, ["Oda", "Yetişkin", "Çocuk", "Durum", ""].map((x, i) => el("th", { text: x, cls: i === 4 ? "col-actions" : i === 1 || i === 2 ? "ncol" : "" })));
    view().append(card("Odalar ve fiyat planları", el("div", { cls: "scroll" }, [el("table", { cls: "list compact rooms-table", testid: "rooms-table" }, [el("thead", {}, [head]), body])])));
  }
  view().append(
    editor(
      "Yeni oda",
      "/api/admin/hotels/" + id + "/rooms",
      "POST",
      [
        ["Oda adı", "name"],
        ["Açıklama", "description"],
        ["Yetişkin kapasitesi", "maxAdults", "number", 2],
        ["Çocuk kapasitesi", "maxChildren", "number", 0],
      ],
      () => hotelDetail(id),
      numKeys("maxAdults", "maxChildren"),
    ),
  );
  const contracts = await api("/api/admin/hotels/" + id + "/contracts");
  const contractStatus = { draft: "Taslak", active: "Aktif", inactive: "Pasif", archived: "Arşiv", expired: "Süresi doldu" };
  const contractHead = el("tr", {}, ["Kontrat", "Para birimi", "Pazar kuralı", "Durum", ""].map((x, i) => el("th", { text: x, cls: i === 4 ? "col-actions" : i === 2 ? "ncol" : "" })));
  const contractRows = (contracts.items || []).map((x) =>
    el("tr", { cls: "contract-row", testid: "contract-row-" + x.id }, [
      cellText(x.name || x.code),
      el("td", { text: x.currency || "—" }),
      el("td", { text: x.rule_count === undefined ? "—" : String(x.rule_count), cls: "ncol" }),
      el("td", {}, [node("span", contractStatus[x.status] || x.status || "—", "chip " + (x.status === "active" ? "chip-ok" : "chip-off"))]),
      el("td", { cls: "col-actions" }, [btn("Kontrat yönetimi", () => contractDetail(x.id))]),
    ]),
  );
  const newContract = editor(
    "Yeni kontrat",
    "/api/admin/hotels/" + id + "/contracts",
    "POST",
    [
      ["Kod", "code"],
      ["Ad", "name"],
      ["Para birimi", "currency", "text", "EUR"],
      ["Satıcı tüzel kişi", "sellerLegalName"],
    ],
    () => hotelDetail(id),
  );
  newContract.hidden = true;
  const newContractButton = el("button", { text: "+ Yeni kontrat", cls: "primary sm", type: "button", testid: "contract-new", onClick: () => {
    newContract.hidden = !newContract.hidden;
    newContractButton.setAttribute("aria-expanded", String(!newContract.hidden));
    if (!newContract.hidden) newContract.querySelector("input")?.focus();
  } });
  newContractButton.setAttribute("aria-expanded", "false");
  view().append(
    card(
      "Kontratlar",
      el("div", {}, [
        el("div", { cls: "card-tools" }, [newContractButton]),
        contractRows.length
          ? el("div", { cls: "scroll" }, [el("table", { cls: "list compact contracts-table", testid: "contracts-table" }, [el("thead", {}, [contractHead]), el("tbody", {}, contractRows)])])
          : node("p", "Henüz kontrat yok."),
      ]),
    ),
  );
  view().append(newContract);
  // UI-COMPACT-1 (#1412): the inventory calendar is large, so it follows the rooms and contracts instead of pushing them below the fold
  // UI-INV-1 (#1185): allotment & price calendar, stop-sale, SPO / EB as tabs of the hotel detail
  view().append(inventoryTabs({ hotelId: id, rooms, plans, api, message, isSystemAdmin: session.user?.role === "system_admin", initialTab: (() => { const tab = pendingInventoryTab; pendingInventoryTab = null; return tab; })() }));
}
function termsValid(c, p) {
  return (
    !!c &&
    Number.isInteger(c.freeUntilDays) &&
    c.freeUntilDays >= 0 &&
    c.freeUntilDays <= 365 &&
    ["nights", "percent"].includes(c.penaltyType) &&
    Number.isInteger(c.penaltyValue) &&
    c.penaltyValue >= 1 &&
    c.penaltyValue <= (c.penaltyType === "nights" ? 30 : 100) &&
    ["nights", "percent"].includes(c.noShowPenaltyType) &&
    Number.isInteger(c.noShowPenaltyValue) &&
    c.noShowPenaltyValue >= 1 &&
    c.noShowPenaltyValue <= (c.noShowPenaltyType === "nights" ? 30 : 100) &&
    !!p &&
    Number.isInteger(p.dueDaysBeforeCheckIn) &&
    p.dueDaysBeforeCheckIn >= 0 &&
    p.dueDaysBeforeCheckIn <= 365
  );
}
function termsText(c, p) {
  if (!termsValid(c, p)) return "Koşullar eksik – yayınlanamaz";
  const penalty = (type, value) =>
    type === "nights" ? value + " gece" : "%" + value;
  return (
    "Girişe " +
    c.freeUntilDays +
    " gün kalana kadar ücretsiz iptal, sonrasında " +
    penalty(c.penaltyType, c.penaltyValue) +
    " ceza. No-show: " +
    penalty(c.noShowPenaltyType, c.noShowPenaltyValue) +
    ". Ödeme: girişten " +
    p.dueDaysBeforeCheckIn +
    " gün önce."
  );
}
function termsFields(c = {}, p = {}) {
  return [
    ["Ücretsiz iptal günü", "freeUntilDays", "number", c.freeUntilDays ?? 7],
    choice(
      "İptal cezası türü",
      "penaltyType",
      [
        ["nights", "Gece"],
        ["percent", "Yüzde"],
      ],
      c.penaltyType || "nights",
    ),
    ["İptal cezası değeri", "penaltyValue", "number", c.penaltyValue ?? 1],
    choice(
      "No-show cezası türü",
      "noShowPenaltyType",
      [
        ["nights", "Gece"],
        ["percent", "Yüzde"],
      ],
      c.noShowPenaltyType || "percent",
    ),
    [
      "No-show cezası değeri",
      "noShowPenaltyValue",
      "number",
      c.noShowPenaltyValue ?? 100,
    ],
    [
      "Ödeme vadesi (girişten kaç gün önce)",
      "dueDaysBeforeCheckIn",
      "number",
      p.dueDaysBeforeCheckIn ?? 14,
    ],
  ];
}
function termsBody(raw) {
  const {
    freeUntilDays,
    penaltyType,
    penaltyValue,
    noShowPenaltyType,
    noShowPenaltyValue,
    dueDaysBeforeCheckIn,
    ...rest
  } = raw;
  return {
    ...rest,
    cancellationPolicy: {
      freeUntilDays: Number(freeUntilDays),
      penaltyType,
      penaltyValue: Number(penaltyValue),
      noShowPenaltyType,
      noShowPenaltyValue: Number(noShowPenaltyValue),
    },
    paymentTerms: { dueDaysBeforeCheckIn: Number(dueDaysBeforeCheckIn) },
  };
}
async function ratePlanCreate(hotelId, room) {
  clear();
  view().append(btn("Otele dön", () => hotelDetail(hotelId)));
  const contracts =
    (await api("/api/admin/hotels/" + hotelId + "/contracts")).items || [];
  view().append(
    editor(
      "Yeni fiyat planı · " + roomType(room.name),
      "/api/admin/rooms/" + room.id + "/rate-plans",
      "POST",
      [
        ["Pansiyon", "boardName"],
        ["Para birimi", "currency", "text", "EUR"],
        choice(
          "Kontrat",
          "contractId",
          contracts.map((x) => [x.id, x.name || x.code]),
        ),
        ...termsFields(),
      ],
      () => hotelDetail(hotelId),
      (raw) => ({ ...termsBody(raw), salesConditions: {} }),
    ),
  );
}
async function ratePlanEdit(hotelId, plan) {
  clear();
  view().append(btn("Otele dön", () => hotelDetail(hotelId)));
  view().append(
    editor(
      "Fiyat planı düzenle",
      "/api/admin/rate-plans/" + plan.id,
      "PATCH",
      [
        choice(
          "Aktif",
          "active",
          [
            ["true", "Evet"],
            ["false", "Hayır"],
          ],
          String(plan.active),
        ),
        ...termsFields(plan.cancellation_policy, plan.payment_terms),
      ],
      () => hotelDetail(hotelId),
      (raw) => ({ ...termsBody(raw), active: raw.active === "true" }),
    ),
  );
}
async function rateCalendar(hotelId, plan) {
  clear();
  view().append(btn("Otele dön", () => hotelDetail(hotelId)));
  const dateFrom = plus(today(), 1),
    dateTo = plus(today(), 30);
  const data = await api(
    "/api/admin/rate-plans/" +
      plan.id +
      "/calendar?dateFrom=" +
      dateFrom +
      "&dateTo=" +
      dateTo,
  );
  view().append(
    card(
      "Mevcut fiyat ve kontenjan · " + plan.board_name,
      calendarTable(data.items || []), // UI-HOTEL-FIX-1: no JSON on a screen
    ),
  );
  view().append(
    editor(
      "Tarih aralığı güncelle",
      "/api/admin/rate-plans/" + plan.id + "/calendar",
      "PUT",
      [
        ["Başlangıç", "dateFrom", "date", dateFrom],
        ["Bitiş (dahil)", "dateTo", "date", dateTo],
        ["Gecelik net fiyat", "price", "number", "", { placeholder: "0.00" }],
        ["Kontenjan", "allotment", "number", 0],
      ],
      () => rateCalendar(hotelId, plan),
      numKeys("price", "allotment"),
      fail,
      // UI-HOTEL-FIX-1 (#1540 item 4): an empty price is never sent as 0; a real 0 asks once
      (raw) => (String(raw.price ?? "").trim() === "" ? { stop: t("cal.priceRequired") } : Number(raw.price) === 0 ? { ask: t("cal.priceZeroConfirm") } : null),
    ),
  );
}
// the stored daily prices and stock of one rate plan as a small table (date, net price, stock, reserved)
function calendarTable(items) {
  if (!items.length) return node("p", t("cal.empty"), "muted small");
  const tbl = el("table", { cls: "list compact", testid: "calendar-table" });
  const head = el("tr");
  for (const key of ["colDate", "colPrice", "colAllotment", "colReserved"]) head.append(node("th", t("cal." + key)));
  tbl.append(el("thead", {}, [head]));
  const body = el("tbody");
  for (const row of items) {
    const tr = el("tr");
    for (const value of [String(row.date ?? "").slice(0, 10), row.price, row.allotment, row.reserved ?? 0]) tr.append(node("td", value ?? "—"));
    body.append(tr);
  }
  tbl.append(body);
  return el("div", { cls: "scroll" }, [tbl]);
}
async function publicationEditor(hotelId, plan, publications) {
  clear();
  view().append(btn("Otele dön", () => hotelDetail(hotelId)));
  const rows = publications.filter((x) => x.source === "market" || x.rate_plan_id === plan.id);
  // UI-COMPACT-1 widened (#1412, S1-323): the publications of a plan are ONE compact table (no card per publication); the actions keep their test ids
  const pubTable = el("table", { cls: "list compact", testid: "publications-table" });
  const pubHead = el("tr");
  for (const key of ["target", "status", "markup", "action"]) pubHead.append(node("th", t("pub.col." + key)));
  pubTable.append(el("thead", {}, [pubHead]));
  const pubBody = el("tbody");
  for (const pub of rows) {
    const market = pub.source === "market";
    const tr = el("tr", { testid: "publication-row" });
    tr.append(
      node("td", market ? t("own.market") : pub.agency_name),
      node("td", market ? t(pub.active ? "own.marketOpen" : "own.marketClosed") : pub.active ? t("status.active") : t("status.passive")),
      node("td", market ? "—" : pub.markup_type + " " + pub.markup_value),
    );
    const actions = el("td", { cls: "actions" });
    actions.append(btn(pub.active ? "Yayını kapat" : "Yayını aç", () =>
      askInline("Yayın durumu değiştirilsin mi?", async () => {
        await api("/api/admin/publications/" + pub.id, { method: "PATCH", body: { active: !pub.active } });
        await hotelDetail(hotelId);
      }), false, market ? "market-toggle" : undefined));
    if (!market) actions.append(btn("Sil", () =>
      askInline("Yayın silinsin mi?", async () => {
        await api("/api/admin/publications/" + encodeURIComponent(pub.id), { method: "DELETE" });
        await hotelDetail(hotelId);
      }), false, "pub-delete-" + pub.id));
    tr.append(actions);
    pubBody.append(tr);
  }
  pubTable.append(pubBody);
  if (rows.length) view().append(card(t("pub.title"), el("div", { cls: "scroll" }, [pubTable])));

  const targets = (
    await api(
      "/api/admin/publication-agencies?ratePlanId=" +
        encodeURIComponent(plan.id),
    )
  ).items;
  // S1.26 (S1-252..S1-254): a DMC sells to BED4BOOK (the market, one allow rule with a margin) and to its own sub-agencies (markup);
  // the operator sells to the sub-agencies it opened itself. The server lists only legitimate targets; the BED4BOOK entry is the one that is not a sub-agency of this DMC.
  let ownSubs = targets;
  let market = null;
  if (isDmc()) {
    let mine = new Set();
    try { mine = new Set(((await api("/api/dmc/subagencies")).items ?? []).map((x) => x.id)); } catch { /* keep: every target is shown as a sub-agency */ }
    if (mine.size) { ownSubs = targets.filter((x) => mine.has(x.id)); market = targets.find((x) => !mine.has(x.id)) ?? null; }
  }
  if (market) {
    const form = el("form", { testid: "market-form", cls: "pkg-form" });
    const margin = el("input", { type: "number", name: "platformMarginPercent", min: "0", max: "100", step: "0.001", required: "true", testid: "market-margin" });
    const state = rows.find((x) => x.source === "market");
    const send = btn(t("own.marketOpenBtn"), () => {}, true, "market-open");
    send.type = "submit";
    const closedNote = node("p", t("own.marketClosedNote"), "market-closed-note muted small"); closedNote.dataset.testid = "market-closed-note"; // S1-254: new sales stop, existing bookings stay
    form.append(node("h3", t("own.market")), node("p", t(state ? (state.active ? "own.marketOpen" : "own.marketClosed") : "own.marketNever"), "muted"),
      ...(state && !state.active ? [closedNote] : []),
      el("label", {}, [node("span", t("own.margin")), margin]), send);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      try {
        await api("/api/admin/publications", { method: "POST", body: { ratePlanId: plan.id, agencyId: market.id, platformMarginPercent: Number(margin.value) } });
        await hotelDetail(hotelId);
      } catch (e) { fail(e); }
    });
    view().append(card(t("own.market"), form));
  }
  view().append(
    editor(
      t("own.ownSubs"),
      "/api/admin/publications",
      "POST",
      [
        choice(
          t("l10n.agency"),
          "agencyId",
          ownSubs.map((x) => [x.id, x.name]),
        ),
        choice("Markup türü", "markupType", [
          ["percent", "Yüzde"],
          ["fixed", "Sabit"],
        ]),
        ["Markup değeri", "markupValue", "number", 0],
      ],
      () => hotelDetail(hotelId),
      (raw) => ({
        ...raw,
        ratePlanId: plan.id,
        markupValue: Number(raw.markupValue),
      }),
    ),
  );
}
function contractDetail(id) {
  return go("contract-detail", "pushState", id);
}
// compact read view of one contract: facts as a definition list, then the rate plans and the nationality / market rules as small tables
function contractSummary(data, { deleteRule } = {}) {
  const none = "—";
  const date = (v) => (v ? String(v).slice(0, 10) : t("cd.open"));
  const status = { active: t("status.active"), inactive: t("status.passive"), draft: t("booking.status.draft") }[data.status] ?? data.status ?? none;
  const facts = [
    [t("cd.code"), data.code], [t("cd.name"), data.name], [t("cd.currency"), String(data.currency ?? "").trim()],
    [t("cd.validity"), date(data.valid_from) + " – " + date(data.valid_to)], [t("cd.seller"), data.seller_legal_name || none],
    [t("l10n.status"), status], [t("cd.default"), data.is_default ? t("cd.yes") : t("cd.no")],
    [t("cd.maxStay"), data.max_stay_nights ? data.max_stay_nights + " " + t("cd.nights") : t("cd.maxStayDefault")],
  ];
  const list = el("dl", { cls: "contract-facts", testid: "contract-facts" });
  for (const [label, value] of facts) list.append(node("dt", label), node("dd", value ?? none));
  const table = (testid, heads, rows) => {
    const tbl = el("table", { cls: "list compact", testid });
    const head = el("tr"); for (const h of heads) head.append(node("th", h));
    tbl.append(el("thead", {}, [head]));
    const body = el("tbody");
    for (const r of rows) { const tr = el("tr"); for (const cell of r) tr.append(node("td", cell ?? none)); body.append(tr); }
    tbl.append(body); return el("div", { cls: "scroll" }, [tbl]);
  };
  const plans = data.ratePlans ?? [], rules = data.nationalityRules ?? [];
  // the last cell of each rule row holds its delete button (when the screen allows it)
  const withActions = (wrap, list, action) => {
    if (!action) return wrap;
    wrap.querySelectorAll("tbody tr").forEach((tr, i) => { const cell = tr.lastElementChild; cell.textContent = ""; const b = el("button", { type: "button", cls: "ghost sm", text: "Kuralı sil", testid: "rule-delete-" + list[i].id }); b.addEventListener("click", () => action(list[i])); cell.append(b); });
    return wrap;
  };
  return el("div", { cls: "contract-view" }, [
    list,
    node("h3", t("cd.ratePlans") + " (" + plans.length + ")"),
    plans.length ? table("contract-plans", [t("cd.room"), t("cd.board"), t("cd.currency"), t("l10n.status")], plans.map((p) => [roomType(p.room_name), p.board_name, String(p.currency ?? "").trim(), p.active ? t("status.active") : t("status.passive")])) : node("p", t("cd.noPlans"), "muted small"),
    node("h3", t("cd.rules") + " (" + rules.length + ")"),
    rules.length ? withActions(table("contract-rules", [t("cd.ruleType"), t("cd.ruleTarget"), ...(deleteRule ? [t("pub.col.action")] : [])], rules.map((r) => [r.rule_type || r.ruleType, r.country_code || r.countryCode || r.market_group_id || r.marketGroupId || "", ...(deleteRule ? [""] : [])])), rules, deleteRule) : node("p", t("cd.noRules"), "muted small"),
  ]);
}
async function renderContractDetail(id) {
  const endpoint = "/api/admin/contracts/" + encodeURIComponent(id);
  const data = await api(endpoint);
  clear();
  // UI-HOTEL-FIX-1 (#1540 item 3): a compact read view, never JSON on a screen
  view().append(card(t("cd.title"), contractSummary(data, { deleteRule: (rule) => askInline("Milliyet kuralı silinsin mi?", async () => {
    await api("/api/admin/nationality-rules/" + rule.id, { method: "DELETE" });
    await contractDetail(id);
  }) }))); // UI-COMPACT-1 widened (#1412): the rules are rows of the contract view's table, each with its delete action; no card per rule

  view().append(
    editor(
      "Kontrat düzenle",
      endpoint,
      "PATCH",
      [
        ["Ad", "name", "text", data.name],
        [
          "Satıcı tüzel kişi",
          "sellerLegalName",
          "text",
          data.seller_legal_name,
        ],
        choice(
          t("l10n.status"),
          "status",
          [
            ["active", "Aktif"],
            ["inactive", "Pasif"],
            ["draft", "Taslak"],
          ],
          data.status,
        ),
      ],
      () => contractDetail(id),
    ),
  );
  const groups = (await api("/api/admin/market-groups")).items || [];
  view().append(
    editor(
      "Milliyet kuralı ekle",
      endpoint + "/nationality-rules",
      "POST",
      [
        choice("Kural", "ruleType", [
          ["include", "Dahil et"],
          ["exclude", "Hariç tut"],
        ]),
        ["Ülke kodu (ISO 2)", "countryCode"],
      ],
      () => contractDetail(id),
      (raw) => ({ ...raw, countryCode: raw.countryCode.toUpperCase() }),
    ),
  );
  view().append(
    editor(
      "Pazar grubu kuralı ekle",
      endpoint + "/nationality-rules",
      "POST",
      [
        choice("Kural", "ruleType", [
          ["include", "Dahil et"],
          ["exclude", "Hariç tut"],
        ]),
        choice(
          "Pazar grubu",
          "marketGroupId",
          groups.map((x) => [x.id, x.name]),
        ),
      ],
      () => contractDetail(id),
    ),
  );
}
async function markets() {
  const data = await api("/api/admin/market-groups");
  for (const x of data.items || []) {
    view().append(
      editor(
        x.name + " · ülkeleri düzenle",
        "/api/admin/market-groups/" + x.id + "/countries",
        "PUT",
        [
          [
            t("l10n.countryCodesCommaSeparated"),
            "countries",
            "text",
            (x.countries || []).join(","),
          ],
        ],
        () => go("markets"),
        (raw) => ({
          countries: raw.countries
            .split(",")
            .map((s) => s.trim().toUpperCase())
            .filter(Boolean),
        }),
      ),
    );
  }
  view().append(
    editor(
      t("l10n.newMarketGroup"),
      "/api/admin/market-groups",
      "POST",
      [
        ["Kod", "code"],
        ["Ad", "name"],
        [t("l10n.countryCodesCommaSeparated"), "countries"],
      ],
      () => go("markets"),
      (raw) => ({
        ...raw,
        countries: raw.countries
          .split(",")
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean),
      }),
    ),
  );
}
// UI-COMPACT-1 widened (#1412, owner 29 Nov 01:46: "3 kelime için koca satırlar; hepsini minimize et"; S1.30 §4.3-4.4, S1-323): currencies are ONE compact
// table (code, name, status, latest EUR rate, source, action) with search, a status filter, paging and Download; adding a rate stays one small form.
const PAGE_SIZE = 25;
async function currencies() {
  const [cs, fx] = await Promise.all([api("/api/admin/currencies"), api("/api/admin/fx-rates")]);
  const currencyRows = cs.items || [];
  const latest = new Map();
  for (const r of fx.items || []) if (!latest.has(r.currency)) latest.set(r.currency, r); // the API lists the newest rate first
  const statusText = (x) => (x.active ? t("status.active") : t("status.passive"));
  const rateOf = (x) => latest.get(x.code)?.eur_per_unit ?? (x.code === "EUR" ? "1" : "");
  const table = el("table", { cls: "list compact", testid: "currencies-table" });
  const head = el("tr");
  for (const key of ["code", "name", "status", "rate", "source", "action"]) head.append(node("th", t("cur.col." + key)));
  table.append(el("thead", {}, [head]));
  const body = el("tbody");
  table.append(body);
  let page = 0, shown = [];
  const pager = el("div", { cls: "lf-pager", testid: "currencies-pager" });
  const prev = el("button", { type: "button", cls: "ghost sm", text: "‹", testid: "currencies-prev" });
  const next = el("button", { type: "button", cls: "ghost sm", text: "›", testid: "currencies-next" });
  const count = node("span", "", "muted small");
  pager.append(prev, count, next);
  const draw = () => {
    const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
    page = Math.min(page, pages - 1);
    body.replaceChildren();
    for (const x of shown.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)) {
      const tr = el("tr", { testid: "currency-row" });
      const action = el("button", { type: "button", cls: "ghost sm", text: x.active ? t("cur.deactivate") : t("cur.activate"), testid: "currency-toggle-" + x.code });
      action.addEventListener("click", () => askInline(t("cur.confirm"), async () => {
        await api("/api/admin/currencies/" + x.code, { method: "PATCH", body: { active: !x.active } });
        await go("currencies");
      }));
      for (const value of [x.code, x.name, statusText(x), rateOf(x), latest.get(x.code)?.source ?? ""]) tr.append(node("td", value === "" ? "—" : value));
      const cell = el("td"); cell.append(action); tr.append(cell);
      body.append(tr);
    }
    count.textContent = t("cur.page").replace("{page}", String(page + 1)).replace("{pages}", String(pages)).replace("{n}", String(shown.length));
    prev.disabled = page === 0; next.disabled = page >= pages - 1;
  };
  prev.addEventListener("click", () => { page -= 1; draw(); });
  next.addEventListener("click", () => { page += 1; draw(); });
  const panel = listFilter({
    id: "cur", userId: session.user?.id ?? "me",
    fields: [{ key: "active", label: t("cur.col.status"), type: "select", options: [["true", t("status.active")], ["false", t("status.passive")]], match: (x, v) => String(!!x.active) === v }],
    search: (x) => `${x.code} ${x.name}`,
    csv: { name: "bed4book-currencies.csv", columns: [{ key: "code", label: t("cur.col.code") }, { key: "name", label: t("cur.col.name") }, { label: t("cur.col.status"), get: statusText }, { label: t("cur.col.rate"), get: rateOf }, { label: t("cur.col.source"), get: (x) => latest.get(x.code)?.source ?? "" }] },
    onChange: () => { page = 0; shown = panel.apply(currencyRows); draw(); },
  });
  shown = panel.apply(currencyRows);
  draw();
  view().append(card(t("cur.title"), el("div", { cls: "lf-layout" }, [panel.el, el("div", {}, [el("div", { cls: "scroll" }, [table]), pager])])));
  view().append(
    editor(
      t("cur.addRate"),
      "/api/admin/fx-rates",
      "POST",
      [
        choice(t("cur.col.code"), "currency", currencyRows.filter((x) => x.code !== "EUR").map((x) => [x.code, x.code])),
        [t("cur.col.rate"), "eurPerUnit", "number", 1],
        [t("cur.col.source"), "source"],
      ],
      () => go("currencies"),
      (raw) => ({ source: raw.source, rates: [{ currency: raw.currency, eurPerUnit: Number(raw.eurPerUnit) }] }),
    ),
  );
}
// Every table.list gets a real thead and per-cell data-labels, so the stacked layout (<=640px, `table.list.stacked`)
// keeps its column names on every list screen (bookings, finance, agencies, ...), not only on some of them.
function labelStackedTables() {
  for (const table of document.querySelectorAll("#view table.list")) {
    let head = table.tHead?.rows[0] ?? [...table.rows].find((row) => row.querySelector("th") && !row.querySelector("td"));
    if (!head) continue;
    if (!table.tHead) table.createTHead().append(head);
    const names = [...head.cells].map((cell) => cell.textContent.trim());
    for (const row of table.rows) {
      if (row.parentElement.tagName === "THEAD") continue;
      [...row.cells].forEach((cell, index) => {
        const name = names[index] ?? "";
        if (cell.dataset.label !== name) cell.dataset.label = name;
        cell.classList.toggle("no-label", !name);
      });
    }
    table.classList.add("stacked");
  }
}
const stackedHost = document.getElementById("view");
if (stackedHost) new MutationObserver(() => requestAnimationFrame(labelStackedTables)).observe(stackedHost, { childList: true, subtree: true });
// List pages (#721): real thead/tbody grid, compact row buttons, status chips.
const hasPermission = (name) => Array.isArray(session.user?.permissions) && session.user.permissions.includes(name);
const rowBtn = (label, fn, kind = "") =>
  el("button", { text: label, cls: ("ghost sm " + kind).trim(), type: "button", onClick: fn });
const statusChip = (active) =>
  el("span", { cls: "chip " + (active ? "chip-ok" : "chip-off"), text: t(active ? "status.active" : "status.passive") });
// data-label lets the narrow layout (<=640px) stack each row as label/value pairs.
function labelRow(tr, keys) {
  [...tr.children].forEach((td, index) => { td.dataset.label = t(keys[index]); });
}
const AGENCY_COLS = ["agencies.col.agency", "agencies.col.type", "agencies.col.dmc", "agencies.col.status", "agencies.col.actions"];
const USER_COLS = ["agencies.col.email", "agencies.col.role", "agencies.col.agencyOf", "agencies.col.status", "agencies.col.actions"];
function tableHead(keys) {
  const tr = el("tr");
  for (const key of keys) {
    const th = node("th", t(key));
    th.scope = "col";
    if (key === "agencies.col.actions") th.className = "col-actions";
    tr.append(th);
  }
  return el("thead", {}, [tr]);
}
// "Sil" is rendered only when the API grants the permission (session.user.permissions). The server side does not exist
// yet, so today this returns [] for everyone; nothing is faked.
function deleteAction(permission, name, path) {
  if (!hasPermission(permission)) return [];
  return [rowBtn(t("action.delete"), () => {
    const dialog = el("dialog", { cls: "confirm-dialog" }, [
      node("p", t("agencies.confirmDelete").replace("{name}", name)),
      el("div", { cls: "row-actions" }, [
        rowBtn(t("action.cancel"), () => dialog.close()),
        rowBtn(t("action.delete"), async () => {
          try {
            await api(path, { method: "DELETE" });
            dialog.close();
            await go("agencies");
          } catch (e) {
            dialog.close();
            fail(e);
          }
        }, "danger"),
      ]),
    ]);
    dialog.addEventListener("close", () => dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
  }, "danger")];
}
async function agencies() {
  if (
    !["system_admin", "back_office", "master_agency"].includes(
      session.user?.role,
    )
  ) {
    view().append(
      card(
        "Yetki gerekli",
        node("p", "Bu işlem için yönetici yetkisi gerekir."),
      ),
    );
    return;
  }
  const [agenciesData, usersData] = await Promise.all([
    api("/api/admin/agencies"),
    api("/api/admin/users"),
  ]);
  const agencyRows = agenciesData.items || [],
    userRows = usersData.items || [];
  const agencyNames = new Map(agencyRows.map((a) => [a.id, a.name]));
  const agencyList = el("div", { cls: "scroll" }),
    agencyTable = el("table", { cls: "list" });
  agencyTable.append(tableHead(AGENCY_COLS));
  const agencyBody = el("tbody");
  agencyTable.append(agencyBody);
  for (const a of agencyRows) {
    const tr = el("tr");
    const typeKey = "agencies.type." + a.type;
    for (const x of [
      a.name,
      t(typeKey) === typeKey ? a.type : t(typeKey),
      a.type === "sub" ? a.parent_agency_name || t("agencies.noDmc") : "—",
    ])
      tr.append(node("td", x));
    tr.append(el("td", {}, [statusChip(a.active)]));
    tr.append(
      el("td", { cls: "col-actions" }, [el("div", { cls: "row-actions" }, [
        rowBtn(t("action.edit"), () => {
          clear();
          view().append(
            editor(
              "Acente düzenle",
              "/api/admin/agencies/" + a.id,
              "PATCH",
              [
                choice(
                  "Aktif",
                  "active",
                  [
                    ["true", "Evet"],
                    ["false", "Hayır"],
                  ],
                  String(a.active),
                ),
                ...(a.type === "master" &&
                (session.user.role === "system_admin" ||
                  session.user?.agencyId === a.id)
                  ? [
                      field(
                        "Pazar yeri DMC kârı (%)",
                        "marketplaceMarkupPercent",
                        "number",
                        a.marketplace_markup_percent ?? "0",
                      ),
                      field(
                        "Platform hizmet bedeli (%)",
                        "platformFeePercent",
                        "number",
                        a.platform_fee_percent ?? "0",
                      ),
                    ]
                  : []),
                ...(session.user.role === "system_admin" && a.type === "sub"
                  ? [
                      choice(
                        t("l10n.linkedDmc"),
                        "parentAgencyId",
                        [
                          ["", t("l10n.noDmcAssigned")],
                          ...agencyRows
                            .filter((x) => x.type === "master")
                            .map((x) => [x.id, x.name]),
                        ],
                        a.parent_agency_id || "",
                      ),
                    ]
                  : []),
              ],
              () => go("agencies"),
              (raw) => ({
                ...raw,
                active: raw.active === "true",
                ...(raw.marketplaceMarkupPercent !== undefined
                  ? { marketplaceMarkupPercent: raw.marketplaceMarkupPercent }
                  : {}),
                ...(raw.platformFeePercent !== undefined
                  ? { platformFeePercent: raw.platformFeePercent }
                  : {}),
                ...(raw.parentAgencyId !== undefined
                  ? { parentAgencyId: raw.parentAgencyId || null }
                  : {}),
              }),
            ),
          );
        }),
        rowBtn(t(a.active ? "action.deactivate" : "action.activate"), async () => {
          try {
            await api("/api/admin/agencies/" + encodeURIComponent(a.id), {
              method: "PATCH",
              body: { active: !a.active },
            });
            await go("agencies");
          } catch (e) {
            fail(e);
          }
        }, a.active ? "danger" : ""),
        ...deleteAction("agencies.delete", a.name, "/api/admin/agencies/" + encodeURIComponent(a.id)),
      ])]),
    );
    labelRow(tr, AGENCY_COLS);
    agencyBody.append(tr);
  }
  agencyList.append(agencyTable);
  view().append(
    card(
      session.user.role === "master_agency"
        ? "Alt acentelerim (" + agencyRows.length + ")"
        : "Acenteler (" + agencyRows.length + ")",
      agencyRows.length ? agencyList : node("p", "Henüz acente bulunmuyor."),
    ),
  );
  const userList = el("div", { cls: "scroll" }),
    userTable = el("table", { cls: "list" });
  userTable.append(tableHead(USER_COLS));
  const userBody = el("tbody");
  userTable.append(userBody);
  for (const u of userRows) {
    const tr = el("tr");
    for (const x of [
      u.email,
      roleName(u.role),
      agencyNames.get(u.agency_id) || t("agencies.platform"),
    ])
      tr.append(node("td", x));
    tr.append(el("td", {}, [statusChip(u.active)]));
    tr.append(
      el("td", { cls: "col-actions" }, [el("div", { cls: "row-actions" }, [
        rowBtn(t("action.edit"), async () => {
          clear();
          view().append(
            editor(
              "Kullanıcı düzenle",
              "/api/admin/users/" + u.id,
              "PATCH",
              [
                choice(
                  "Aktif",
                  "active",
                  [
                    ["true", "Evet"],
                    ["false", "Hayır"],
                  ],
                  String(u.active),
                ),
              ],
              () => go("agencies"),
              (raw) => ({ active: raw.active === "true" }),
            ),
          );
          if (session.user.role === "system_admin" &&
              ["system_admin", "back_office"].includes(u.role)) {
            const detail = view().firstElementChild;
            const path = "/api/operator/users/" + encodeURIComponent(u.id) + "/intervention-rights";
            try {
              const rights = await api(path);
              if (detail.isConnected) view().append(interventionRightsEditor(path, rights));
            } catch (error) {
              if (detail.isConnected) fail(error);
            }
          }
        }),
        ...deleteAction("users.delete", u.email, "/api/admin/users/" + encodeURIComponent(u.id)),
      ])]),
    );
    labelRow(tr, USER_COLS);
    userBody.append(tr);
  }
  userList.append(userTable);
  view().append(
    card(
      t("l10n.usersCount").replace("{n}", userRows.length),
      userRows.length ? userList : node("p", t("l10n.thereAreNoUsersYet")),
    ),
  );
  const agencyForm = el("form", {}, [
    field(t("l10n.agencyName"), "name"),
    el("label", {}, [
      node("span", t("l10n.agencyType")),
      el("select", { name: "type" }, [
        ...(session.user.role === "system_admin"
          ? [el("option", { value: "master", text: t("l10n.masterAgency") })]
          : []),
        el("option", { value: "sub", text: t("l10n.subAgency") }),
      ]),
    ]),
    ...(session.user.role === "system_admin"
      ? [
          el("label", {}, [
            node("span", t("l10n.linkedDmc")),
            el("select", { name: "parentAgencyId" }, [
              el("option", { value: "", text: t("l10n.noDmcAssigned") }),
              ...agencyRows
                .filter((a) => a.type === "master")
                .map((a) => el("option", { value: a.id, text: a.name })),
            ]),
          ]),
        ]
      : []),
    el("button", { text: t("l10n.createAgency"), cls: "primary", type: "submit" }),
  ]);
  agencyForm.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api("/api/admin/agencies", {
        method: "POST",
        body: (() => {
          const v = Object.fromEntries(new FormData(agencyForm));
          if (!v.parentAgencyId) delete v.parentAgencyId;
          return v;
        })(),
      });
      await go("agencies");
    } catch (err) {
      fail(err);
    }
  };
  view().append(card(t("l10n.newAgency"), agencyForm));
  const userForm = el("form", {}, [
    field("E-posta", "email", "email"),
    field(t("l10n.passwordAtLeast12Characters"), "password", "password"),
    el("label", {}, [
      node("span", "Rol"),
      el("select", { name: "role" }, [
        ...(session.user.role === "system_admin"
          ? ["system_admin", "back_office", "master_agency", "sub_agency"]
          : ["master_agency", "sub_agency"]
        ).map((role) => el("option", { value: role, text: roleName(role) })),
      ]),
    ]),
    el("label", {}, [
      node("span", t("l10n.agency")),
      el("select", { name: "agencyId" }, [
        el("option", { value: "", text: t("l10n.noPlatformAgency") }),
        ...agencyRows.map((a) =>
          el("option", { value: a.id, text: a.name + " (" + a.type + ")" }),
        ),
      ]),
    ]),
    // S1-018: a new operator starts with at least one department (server: DEPARTMENTS_REQUIRED)
    el("fieldset", { testid: "user-departments", hidden: true, cls: "perm-departments" }, [
      node("legend", t("perm.departments")),
      ...OPERATOR_DEPARTMENT_IDS.map((d) => el("label", { cls: "perm-check" }, [
        el("input", { type: "checkbox", name: "departments[]", value: d, testid: "user-dept-" + d }), node("span", departmentLabel(d)),
      ])),
    ]),
    el("button", { text: t("l10n.createUser"), cls: "primary", type: "submit" }),
  ]);
  const deptBox = userForm.querySelector("[data-testid=user-departments]");
  const roleSelect = userForm.querySelector("select[name=role]");
  const syncDepartments = () => { deptBox.hidden = roleSelect.value !== "back_office"; };
  roleSelect.addEventListener("change", syncDepartments);
  syncDepartments();
  userForm.onsubmit = async (e) => {
    e.preventDefault();
    const data = new FormData(userForm);
    const departments = data.getAll("departments[]");
    data.delete("departments[]");
    const body = Object.fromEntries(data);
    if (body.role === "back_office") {
      if (!departments.length) return message(t("perm.error.DEPARTMENTS_REQUIRED"));
      body.departments = departments;
    }
    if (["system_admin", "back_office"].includes(body.role))
      delete body.agencyId;
    else if (!body.agencyId) return message("Bu rol için acente seçin.");
    try {
      await api("/api/admin/users", { method: "POST", body });
      await go("agencies");
    } catch (err) {
      fail(err);
    }
  };
  view().append(card(t("l10n.newUser"), userForm));
}

function adminForm(url, method, fields, done) {
  const form = el("form");
  for (const [label, name] of fields)
    form.append(field(label, name, name === "password" ? "password" : "text"));
  form.append(el("button", { text: t("l10n.save"), cls: "primary", type: "submit" }));
  form.onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(form));
    for (const k of Object.keys(body)) if (body[k] === "") delete body[k];
    try {
      await api(url, { method, body });
      message("Kaydedildi.");
      done();
    } catch (e) {
      fail(e);
    }
  };
  return form;
}
setAuth(false);
window.addEventListener("popstate", () => {
  if (session.user && !$("app").classList.contains("hidden")) openLocation();
});
restoreSession().then((ok) => {
  if (ok) return showAuthenticatedApp();
});

// Collapsible icon rail for the sidebar (desktop width). The choice is kept in this browser only.
(() => {
  const toggle = $("sidebarCollapse");
  if (!toggle) return;
  const apply = (rail) => {
    document.body.classList.toggle("sidebar-rail", rail);
    toggle.setAttribute("aria-pressed", String(rail));
    if (rail) for (const group of document.querySelectorAll("#navItems details")) group.open = true;
  };
  let saved = false;
  try { saved = localStorage.getItem("b4b-sidebar") === "rail"; } catch {}
  apply(saved);
  toggle.addEventListener("click", () => {
    const rail = !document.body.classList.contains("sidebar-rail");
    try { localStorage.setItem("b4b-sidebar", rail ? "rail" : "open"); } catch {}
    apply(rail);
  });
})();
initDateFields(); // #1207: day-first date labels in every language
