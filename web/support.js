// UI-CRM-2 (#944): Reservations -> Support (S1-185) and the "Cases" block of a booking. The cases service (PR #465 / #866) is not merged: both show their
// real structure muted (columns, filters, the "Open a case" action, the download) and say so; nothing is invented.
import { t } from "./i18n.js";
const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = String(text); if (cls) n.className = cls; return n; };

export function renderSupport({ view }) {
  const page = make("section", undefined, "support-page"); page.dataset.testid = "support";
  page.append(make("p", t("support.lead"), "crm-note"));
  const bar = make("div", undefined, "support-bar");
  for (const key of ["filterStatus", "filterType"]) { const l = make("label"); l.append(make("span", t("support." + key))); const s = make("select"); s.disabled = true; l.append(s); bar.append(l); }
  const download = make("button", t("support.download"), "ghost sm"); download.type = "button"; download.disabled = true; download.dataset.testid = "support-download"; download.title = t("support.downloadWhy");
  bar.append(download); page.append(bar);
  const table = make("table", undefined, "list"); const head = make("tr");
  for (const key of ["colBooking", "colAccount", "colType", "colStatus", "colRemaining", "colCheckIn"]) head.append(make("th", t("support." + key)));
  const thead = make("thead"); thead.append(head); table.append(thead); table.append(make("tbody"));
  const scroll = make("div", undefined, "scroll"); scroll.append(table); page.append(scroll);
  page.append(make("p", t("support.none"), "crm-note"));
  view().append(page);
}

export function casesCard() {
  const box = make("article", undefined, "card cases-card"); box.dataset.testid = "booking-cases";
  box.append(make("h2", t("cases.title")), make("p", t("cases.soon"), "crm-note"));
  const table = make("table", undefined, "list"); const head = make("tr");
  for (const key of ["colStatus", "colPriority", "colSla"]) head.append(make("th", t("cases." + key)));
  const thead = make("thead"); thead.append(head); table.append(thead); table.append(make("tbody"));
  const scroll = make("div", undefined, "scroll"); scroll.append(table); box.append(scroll);
  const open = make("button", t("cases.open"), "ghost"); open.type = "button"; open.disabled = true; open.dataset.testid = "case-open"; open.title = t("cases.openWhy");
  box.append(open, make("p", t("cases.openWhy"), "crm-note"), make("p", t("cases.satisfaction"), "crm-note"));
  return box;
}
