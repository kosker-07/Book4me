// UI-TOUR-1 part 3 (#1191, spec S1.29 §4-§6, S1-308..S1-310): Operations > Tours. The twin of the transfer operations panel (#906): Board | Resources | Downloads.
// Built on the REAL routes of branch feature/tour-ops-1 (PR #1241, server/tour-ops-routes.ts):
//   GET  /api/tour-ops/board?date&region&language&status&unassigned[&ownerAgencyId] -> { date, items: [{ departureId, tourId, tourName, region, startTime, departDate, capacity, booked, pax, status, languages,
//          guide?{id,name,phone,languages,licenceNo}, driver?{id,name,phone}, vehicle?{id,plate,capacity}, supplier?{name,contact}, pickups:[{hotel,pickupTime,pax}] }] }
//   POST /api/tour-ops/departures/:id/assign   { guideId?, driverId?, vehicleId?, supplier?:{name,contact} } -> { status, guide, driver, vehicle, supplier, warnings: GUIDE_OVERLAP|DRIVER_OVERLAP|VEHICLE_OVERLAP }; 409 CAPACITY_EXCEEDED
//   POST /api/tour-ops/departures/:id/status   { status, note? } planned > guide_assigned|cancelled; guide_assigned > started|cancelled|no_show; started > completed|no_show; 409 INVALID_TRANSITION
//   GET  /api/tour-ops/departures/:id/history  -> { items: [{ from, to, actorId, note, createdAt }] }
//   POST /api/tour-ops/departures/:id/pickup-notice -> { queued }
//   GET  /api/tour-ops/outputs/{guide-sheet,hotel-list,daily-report}.csv?date
// A platform-wide caller (operator) must name the DMC: ownerAgencyId on every call (400 OWNER_AGENCY_REQUIRED otherwise); a DMC uses its own.
// Resources are the transfer store's (a guide is a greeter row with languages + licence): GET|POST /api/transfer-ops/{crew,vehicles}.
// No endpoint, so kept muted and said so: open / close a departure, below-minimum cancel / merge.
import { t } from "./i18n.js";
import { boardTools } from "./list-filter.js";

const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = String(text); if (cls) n.className = cls; return n; };
const tid = (n, id) => { n.dataset.testid = id; return n; };
const field = (label, control) => { const l = make("label"); l.append(make("span", label), control); return l; };
const input = (name, type = "text", testid) => { const i = make("input"); i.name = name; i.type = type; if (testid) i.dataset.testid = testid; return i; };
const select = (options, testid) => { const s = make("select"); if (testid) s.dataset.testid = testid; for (const [v, label] of options) { const o = make("option", label); o.value = v; s.append(o); } return s; };
const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const code = (e) => e?.code || e?.error || e?.message || "ERROR";
const tr = (prefix, key, fallback) => { const k = prefix + key; const v = t(k); return v === k ? (fallback ?? key) : v; };
// mirror of the server's table; the server stays the judge. planned > guide_assigned happens by assigning a guide.
const NEXT = { planned: ["cancelled"], guide_assigned: ["started", "cancelled", "no_show"], started: ["completed", "no_show"], completed: [], no_show: [], cancelled: [] };
export const STATUSES = ["planned", "guide_assigned", "started", "completed", "no_show", "cancelled"];

export async function tourOps({ view, api, message, download, session }) {
  const operator = ["system_admin", "back_office"].includes(session?.user?.role);
  const page = tid(make("section", undefined, "tops-page"), "tour-ops");
  const tabs = make("div", undefined, "product-tabs"); tabs.setAttribute("role", "tablist");
  const body = make("div", undefined, "tops-body"); page.append(tabs, body); view().append(page); // the page title is the menu label (nav.tour-ops)
  let owner = ""; // the DMC an operator works on
  let crew = [], vehicles = [];
  const say = (e) => message(tr("tro.error.", code(e), t("tro.error.generic")));
  const q = (extra = {}) => { const p = new URLSearchParams(extra); if (operator && owner) p.set("ownerAgencyId", owner); const s = p.toString(); return s ? "?" + s : ""; };
  const notConnected = () => tid(make("p", t("tro.notConnected"), "crm-note"), "tro-muted");
  const ownerPicker = async () => { // operator only: which DMC's tours
    if (!operator) return null;
    let dmcs = [];
    try { const d = await api("/api/admin/agencies"); dmcs = (Array.isArray(d) ? d : (d.items ?? d.agencies ?? [])).filter((a) => a.type === "master"); } catch { /* the picker stays empty and says so */ }
    const sel = tid(select([["", t("tro.pickDmc")], ...dmcs.map((a) => [a.id, a.name])], "tro-owner"), "tro-owner");
    sel.value = owner; sel.addEventListener("change", () => { owner = sel.value; render(current); });
    return field(t("tro.dmc"), sel);
  };
  const loadResources = async () => {
    try { crew = (await api("/api/transfer-ops/crew" + q())).items ?? []; vehicles = (await api("/api/transfer-ops/vehicles" + q())).items ?? []; return true; }
    catch { return false; }
  };

  // ---------- Board ----------
  async function board(root) {
    const date = input("date", "date", "tro-date"); date.value = today();
    const region = input("region", "text", "tro-region"), language = input("language", "text", "tro-language");
    const status = select([["", t("tops.all")], ...STATUSES.map((s) => [s, tr("tro.status.", s)])], "tro-status-filter");
    const unassigned = input("unassigned", "checkbox", "tro-unassigned");
    const bar = make("form", undefined, "tops-bar pkg-form"); tid(bar, "tro-filters");
    const go = make("button", t("tops.refresh"), "primary"); go.type = "submit";
    const picker = await ownerPicker();
    bar.append(...(picker ? [picker] : []), field(t("tops.date"), date), field(t("tops.region"), region), field(t("tro.language"), language), field(t("tops.statusLabel"), status), field(t("tops.unassigned"), unassigned), go);
    const out = tid(make("div"), "tro-board");
    // #1207 E (lead's answer (a)): the board keeps its own server-side bar; saved filters, clear-all and Download of the shown rows are added
    let shownRows = [];
    const barValues = () => ({ date: date.value, region: region.value, language: language.value, status: status.value, unassigned: unassigned.checked });
    const setBar = (v) => { date.value = v.date ?? today(); region.value = v.region ?? ""; language.value = v.language ?? ""; status.value = v.status ?? ""; unassigned.checked = !!v.unassigned; load(); };
    const tools = boardTools({ id: "tour-board", userId: session?.user?.id ?? "me", read: barValues, apply: setBar, reset: () => setBar({}), rows: () => shownRows,
      csv: { name: "tour-board.csv", columns: [{ label: t("tops.date"), get: (d) => d.departDate }, { label: t("tro.col.start"), get: (d) => d.startTime ?? "" }, { label: t("tro.col.tour"), get: (d) => d.tourName }, { label: t("tops.region"), get: (d) => d.region },
        { label: t("tro.pax"), get: (d) => `${d.pax ?? 0}/${d.capacity ?? 0}` }, { label: t("tops.statusLabel"), get: (d) => tr("tro.status.", d.status) }, { label: t("tro.guide"), get: (d) => d.guide?.name ?? "" }, { label: t("tops.driver"), get: (d) => d.driver?.name ?? "" }, { label: t("tops.vehicle"), get: (d) => d.vehicle?.plate ?? "" }, { label: t("tops.supplier"), get: (d) => d.supplier?.name ?? "" }] } });
    root.append(bar, tools, make("p", t("tro.mutedParts"), "crm-note tro-muted-note"), out);
    async function load() {
      if (operator && !owner) { out.replaceChildren(tid(make("p", t("tro.pickDmcFirst"), "crm-note"), "tro-pick-first")); return; }
      const params = { date: date.value }; if (region.value.trim()) params.region = region.value.trim(); if (language.value.trim()) params.language = language.value.trim(); if (status.value) params.status = status.value; if (unassigned.checked) params.unassigned = "true";
      let data;
      try { data = await api("/api/tour-ops/board" + q(params)); } catch (e) { out.replaceChildren(code(e) === "TOUR_NOT_ENABLED" ? tid(make("p", t("tro.error.TOUR_NOT_ENABLED"), "crm-note"), "tro-muted") : notConnected()); return; }
      await loadResources();
      out.replaceChildren();
      const items = data.items ?? [];
      shownRows = items;
      const head = tid(make("p", t("tro.count").replace("{n}", items.length).replace("{date}", data.date ?? date.value), "tro-count"), "tro-count"); out.append(head);
      if (!items.length) { out.append(make("p", t("tro.none"), "crm-note")); return; }
      const cols = make("div", undefined, "tro-cols"); for (const d of items) cols.append(card(d)); out.append(cols);
    }
    function card(d) {
      const el = tid(make("article", undefined, "card tops-job tro-dep"), "tro-dep"); el.dataset.id = d.departureId;
      el.append(make("h4", `${d.startTime ?? ""} ${d.tourName}`.trim()), make("p", [d.region, d.departDate].filter(Boolean).join(" · "), "crm-note"));
      const used = d.pax ?? 0, cap = Number(d.capacity) || 0;
      const meter = make("div", undefined, "tops-cap-row" + (cap && used > cap ? " is-over" : "")); const m = make("div", undefined, "tops-meter"); const fill = make("span"); fill.style.width = (cap ? Math.min(100, Math.round((used / cap) * 100)) : 0) + "%"; m.append(fill);
      meter.append(make("strong", t("tro.pax")), make("span", `${used}/${cap}`), m); tid(meter, "tro-capacity"); el.append(meter);
      const st = tid(make("p", tr("tro.status.", d.status), "crm-badge"), "tro-status"); st.dataset.status = d.status; el.append(st);
      // pick-up list (hotel, time, pax)
      const pk = tid(make("ul", undefined, "tro-pickups"), "tro-pickups"); for (const p of d.pickups ?? []) pk.append(make("li", `${p.hotel || "—"} · ${p.pickupTime || "—"} · ${p.pax} ${t("tro.paxShort")}`)); if (!(d.pickups ?? []).length) pk.append(make("li", t("tro.noPickups"), "muted")); el.append(pk);
      const who = tid(make("p", [d.guide ? t("tro.guide") + ": " + d.guide.name + (d.guide.languages?.length ? " (" + d.guide.languages.join(", ") + ")" : "") : "", d.driver ? t("tops.driver") + ": " + d.driver.name : "", d.vehicle ? t("tops.vehicle") + ": " + d.vehicle.plate : "", d.supplier?.name ? t("tops.supplier") + ": " + d.supplier.name : ""].filter(Boolean).join(" · ") || t("tro.unassignedLabel"), "crm-note"), "tro-assigned"); el.append(who);
      // assignment
      const af = tid(make("form", undefined, "pkg-form tops-inline"), "tro-assign");
      const opt = (list, label, name) => [["", label], ...list.map((x) => [x.id, name(x)])];
      const gs = tid(select(opt(crew.filter((c) => c.role === "greeter" && c.active !== false), t("tro.guide"), (c) => c.name + (c.languages?.length ? " (" + c.languages.join(", ") + ")" : "")), "tro-guide"), "tro-guide");
      const ds = tid(select(opt(crew.filter((c) => c.role === "driver" && c.active !== false), t("tops.driver"), (c) => c.name), "tro-driver"), "tro-driver");
      const vs = tid(select(opt(vehicles.filter((v) => v.active !== false), t("tops.vehicle"), (v) => `${v.plate} (${v.capacity})`), "tro-vehicle"), "tro-vehicle");
      gs.value = d.guide?.id ?? ""; ds.value = d.driver?.id ?? ""; vs.value = d.vehicle?.id ?? "";
      const sn = input("supplierName", "text", "tro-supplier"), sc = input("supplierContact", "text", "tro-supplier-contact"); sn.value = d.supplier?.name ?? ""; sc.value = d.supplier?.contact ?? "";
      const sub = make("button", t("tops.assign"), "ghost sm"); sub.type = "submit";
      const warn = tid(make("p", "", "crm-note"), "tro-warning"); warn.setAttribute("role", "alert");
      af.append(field(t("tro.guide"), gs), field(t("tops.driver"), ds), field(t("tops.vehicle"), vs), field(t("tops.supplier"), sn), field(t("tro.supplierContact"), sc), sub, warn);
      af.addEventListener("submit", async (e) => {
        e.preventDefault(); warn.textContent = "";
        const bodyData = { guideId: gs.value || null, driverId: ds.value || null, vehicleId: vs.value || null, supplier: sn.value.trim() ? { name: sn.value.trim(), contact: sc.value.trim() } : null };
        if (operator && owner) bodyData.ownerAgencyId = owner;
        try {
          const r = await api("/api/tour-ops/departures/" + encodeURIComponent(d.departureId) + "/assign", { method: "POST", body: bodyData });
          if ((r.warnings ?? []).length) { warn.textContent = r.warnings.map((w) => tr("tro.warn.", w)).join(" "); }
          else await load();
        } catch (err) { if (code(err) === "CAPACITY_EXCEEDED") warn.textContent = t("tro.error.CAPACITY_EXCEEDED"); else say(err); }
      });
      const fold = (label, form) => { const dt = make("details", undefined, "tops-fold"); dt.open = window.matchMedia("(min-width: 700px)").matches; dt.append(make("summary", label), form); return dt; };
      el.append(fold(t("tops.assign"), af));
      // status buttons (cancel asks first)
      const sb = tid(make("div", undefined, "tops-status"), "tro-status-buttons");
      for (const next of NEXT[d.status] ?? []) {
        const b = tid(make("button", tr("tro.statusTo.", next, tr("tro.status.", next)), next === "cancelled" ? "danger sm" : "ghost sm"), "tro-to-" + next); b.type = "button";
        b.addEventListener("click", async () => {
          if (next === "cancelled" && !b.dataset.confirm) { b.dataset.confirm = "1"; b.textContent = t("tops.confirmCancel"); return; }
          try { await api("/api/tour-ops/departures/" + encodeURIComponent(d.departureId) + "/status", { method: "POST", body: { status: next, ...(operator && owner ? { ownerAgencyId: owner } : {}) } }); await load(); } catch (err) { say(err); }
        });
        sb.append(b);
      }
      el.append(sb);
      // pick-up notice to guests (and the supplier when it is an address)
      const notice = tid(make("button", t("tro.pickupNotice"), "ghost sm"), "tro-notice"); notice.type = "button";
      notice.addEventListener("click", async () => { try { const r = await api("/api/tour-ops/departures/" + encodeURIComponent(d.departureId) + "/pickup-notice" + q(), { method: "POST", body: operator && owner ? { ownerAgencyId: owner } : {} }); message(t("tro.noticeQueued").replace("{n}", r?.queued ?? 0)); } catch (err) { say(err); } });
      el.append(notice);
      // history
      const hist = make("div"); const hb = tid(make("button", t("tro.history"), "ghost sm"), "tro-history"); hb.type = "button";
      hb.addEventListener("click", async () => { try { const r = await api("/api/tour-ops/departures/" + encodeURIComponent(d.departureId) + "/history" + q()); const ul = tid(make("ul", undefined, "tro-hist"), "tro-hist-list"); for (const h of r.items ?? []) ul.append(make("li", `${new Date(h.createdAt).toLocaleString()} · ${tr("tro.status.", h.from, h.from)} → ${tr("tro.status.", h.to, h.to)}${h.note ? " · " + h.note : ""}`)); if (!(r.items ?? []).length) ul.append(make("li", t("tro.noHistory"), "muted")); hist.replaceChildren(hb, ul); } catch (err) { say(err); } });
      hist.append(hb); el.append(hist);
      return el;
    }
    bar.addEventListener("submit", (e) => { e.preventDefault(); load(); });
    await load();
  }

  // ---------- Resources: guides (languages, licence); vehicles and drivers stay in Transfer operations ----------
  async function resources(root) {
    if (operator && !owner) { const picker = await ownerPicker(); if (picker) root.append(picker); root.append(tid(make("p", t("tro.pickDmcFirst"), "crm-note"), "tro-pick-first")); return; }
    const picker = await ownerPicker(); if (picker) root.append(picker);
    const ok = await loadResources(); if (!ok) { root.append(notConnected()); return; }
    root.append(make("h3", t("tro.guides")));
    const guides = crew.filter((c) => c.role === "greeter");
    const table = tid(make("table", undefined, "list"), "tro-guides"); const head = make("tr"); for (const k of ["name", "phone", "languages", "licence"]) head.append(make("th", t("tro.col." + k))); table.append(head);
    for (const g of guides) { const row = tid(make("tr"), "tro-guide-row"); row.append(make("td", g.name), make("td", g.phone || "—"), make("td", (g.languages ?? []).join(", ") || "—"), make("td", g.licenceNo || "—")); table.append(row); }
    if (!guides.length) root.append(make("p", t("tro.noGuides"), "crm-note")); else { const sc = make("div", undefined, "scroll"); sc.append(table); root.append(sc); }
    const form = tid(make("form", undefined, "pkg-form"), "tro-guide-form"); const name = input("name", "text", "tro-guide-name"), phone = input("phone", "text", "tro-guide-phone"), langs = input("languages", "text", "tro-guide-languages"), lic = input("licenceNo", "text", "tro-guide-licence");
    name.required = true; const add = make("button", t("tro.addGuide"), "primary"); add.type = "submit";
    form.append(field(t("tro.col.name"), name), field(t("tro.col.phone"), phone), field(t("tro.languagesHint"), langs), field(t("tro.col.licence"), lic), add);
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      try { await api("/api/transfer-ops/crew", { method: "POST", body: { role: "greeter", name: name.value.trim(), phone: phone.value.trim(), languages: langs.value.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean), licenceNo: lic.value.trim(), ...(operator && owner ? { ownerAgencyId: owner } : {}) } }); message(t("tro.guideAdded")); root.replaceChildren(); await resources(root); }
      catch (err) { say(err); }
    });
    root.append(form, make("p", t("tro.vehiclesNote"), "crm-note"));
  }

  // ---------- Downloads (S1-310) ----------
  async function downloads(root) {
    const picker = await ownerPicker(); if (picker) root.append(picker);
    const date = input("date", "date", "tro-dl-date"); date.value = today(); root.append(field(t("tops.date"), date));
    const row = make("div", undefined, "tops-bar");
    for (const [file, label] of [["guide-sheet", "tro.dl.guide"], ["hotel-list", "tro.dl.hotels"], ["daily-report", "tro.dl.daily"]]) {
      const b = tid(make("button", t(label), "ghost"), "tro-dl-" + file); b.type = "button";
      b.addEventListener("click", async () => {
        if (operator && !owner) { message(t("tro.pickDmcFirst")); return; }
        try { await download(`/api/tour-ops/outputs/${file}.csv${q({ date: date.value })}`, `tour-${file}-${date.value}.csv`); } catch (err) { say(err); }
      });
      row.append(b);
    }
    root.append(row);
  }

  const parts = [["board", board], ["resources", resources], ["downloads", downloads]];
  let current = "board";
  const buttons = new Map();
  async function render(id) {
    current = id; for (const [k, b] of buttons) { b.setAttribute("aria-selected", String(k === id)); b.tabIndex = k === id ? 0 : -1; }
    body.replaceChildren(); await parts.find(([k]) => k === id)[1](body);
  }
  for (const [id] of parts) { const b = tid(make("button", t("tro.tab." + id)), "tro-tab-" + id); b.type = "button"; b.setAttribute("role", "tab"); buttons.set(id, b); b.addEventListener("click", () => render(id)); tabs.append(b); }
  await render("board");
}
