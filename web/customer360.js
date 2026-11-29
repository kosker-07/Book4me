// UI-CRM-2 (#944): ONE customer 360 component, used in Commercial -> Customer 360 and on the account itself (DMC detail). Parts without a merged
// server endpoint (turnover ... satisfaction, timeline) are listed muted and never filled with invented values; the open opportunities are real
// (GET /api/crm/opportunities). Privacy (S1.21): the account list comes from the role's own endpoint only (operator: agencies; DMC: its own sub-agencies).
import { t } from "./i18n.js";

const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = String(text); if (cls) n.className = cls; return n; };
export const CUSTOMER_360_FIELDS = ["turnover", "profit", "bookings", "cancellation", "searches", "lookToBook", "lostDemand", "openBalance", "creditUse", "openCases", "satisfaction", "interactions", "lossRisk"];

export function customer360Panel({ api, account, open }) {
  const panel = make("section", undefined, "crm-page crm-soon c360");
  panel.dataset.testid = "crm-customer360";
  if (account.name) panel.append(make("h2", account.name));
  if (open) { const link = make("button", t("crm2.openInCrm"), "ghost sm"); link.type = "button"; link.dataset.testid = "c360-open-crm"; link.addEventListener("click", open); panel.append(link); }
  panel.append(make("p", t("crm.soon.note"), "crm-note"));
  panel.append(make("h3", t("crm.soon.fields")));
  const list = make("ul", undefined, "crm-fields");
  for (const key of CUSTOMER_360_FIELDS) list.append(make("li", t("crm.f." + key)));
  panel.append(list);
  const opportunities = make("section", undefined, "c360-opps"); opportunities.dataset.testid = "c360-opportunities";
  opportunities.append(make("h3", t("crm2.opps")));
  const body = make("div"); opportunities.append(body);
  const timeline = make("section", undefined, "c360-timeline"); timeline.dataset.testid = "c360-timeline";
  timeline.append(make("h3", t("crm2.timeline")), make("p", t("crm2.timelineSoon"), "crm-note"));
  panel.append(opportunities, timeline);
  (async () => {
    try {
      const data = await api("/api/crm/opportunities");
      const mine = (data.items ?? []).filter((o) => String(o.accountAgencyId) === String(account.id) && /* #959 review 2: ids compared as strings */ o.stage !== "lost" && o.stage !== "active_customer");
      if (!mine.length) { body.append(make("p", t("crm2.noOpps"), "crm-note")); return; }
      const ul = make("ul", undefined, "c360-list");
      for (const o of mine) { const li = make("li", undefined, "c360-opp"); li.dataset.testid = "c360-opp"; li.append(make("strong", o.name), make("span", " · " + t("crm.stage." + o.stage)), make("span", o.nextStep ? " · " + o.nextStep : "")); ul.append(li); }
      body.append(ul);
    } catch { body.append(make("p", t("crm2.oppsError"), "crm-note")); }
  })();
  return panel;
}

// Commercial -> Customer 360: pick an account, the same panel appears
export async function customer360Screen({ view, api, session, go }) {
  const root = view();
  const dmc = session.user?.role === "master_agency";
  const page = make("section", undefined, "c360-screen"); root.append(page);
  let accounts = [];
  try {
    const data = await api(dmc ? "/api/dmc/subagencies" : "/api/admin/agencies");
    accounts = (data.items ?? []).filter((a) => dmc || a.type === "master" || a.type === "sub").map((a) => ({ id: String(a.id), name: a.name })); // ids are compared as strings (a numeric id must not blank the panel)
  } catch { /* the empty state below says so */ }
  if (!accounts.length) { page.append(make("p", t("crm2.noAccounts"), "crm-note")); page.append(customer360Panel({ api, account: { id: "", name: "" } })); return; }
  const label = make("label", undefined, "c360-pick"); label.append(make("span", t("crm2.pickAccount")));
  const select = make("select"); select.dataset.testid = "c360-account";
  for (const a of accounts) { const o = make("option", a.name); o.value = a.id; select.append(o); }
  const wanted = new URLSearchParams(location.search).get("account");
  if (wanted && accounts.some((a) => String(a.id) === String(wanted))) select.value = String(wanted);
  label.append(select); page.append(label);
  const holder = make("div"); page.append(holder);
  const draw = () => holder.replaceChildren(customer360Panel({ api, account: accounts.find((a) => String(a.id) === String(select.value)) }));
  select.addEventListener("change", draw);
  draw();
}
