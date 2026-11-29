// UI-TRF-2 (#906): transfer operations panel (spec S1.27 §2-§7). One screen, five tabs: Board | Resources | Pick-up times | New job | Downloads.
// Endpoints: /api/transfer-ops/* of feature/trf-sale-1. Nothing is invented: a missing endpoint shows "not connected yet"; there is no supplier list endpoint,
// so the supplier is typed per job and the suppliers screen is shown muted.
import { t } from "./i18n.js";
import { boardTools } from "./list-filter.js";
import { AIRPORT_TZ, wallTimeIso, csvButton } from "./transfer.js";

const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = String(text); if (cls) n.className = cls; return n; };
const field = (label, control) => { const l = make("label"); l.append(make("span", label), control); return l; };
const input = (name, type = "text", testid) => { const i = make("input"); i.name = name; i.type = type; if (testid) i.dataset.testid = testid; return i; };
const select = (options, testid) => { const s = make("select"); if (testid) s.dataset.testid = testid; for (const [v, label] of options) { const o = make("option", label); o.value = v; s.append(o); } return s; };
const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
// #1116 REJ-FIX (time zone): pick-up and flight times are airport-local (Europe/Istanbul per the feature/trf-sale-1 contract): shown and sent as that
// wall time whatever the dispatcher's browser zone; date and time are separate fields (no datetime-local popup, S1-349)
const hhmm = (iso) => { const d = new Date(iso); return iso && !Number.isNaN(d.getTime()) ? new Intl.DateTimeFormat("en-GB", { timeZone: AIRPORT_TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(d) : ""; };
const dayOf = (iso) => { const d = new Date(iso); return iso && !Number.isNaN(d.getTime()) ? new Intl.DateTimeFormat("en-CA", { timeZone: AIRPORT_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d) : ""; };
const timeInput = (name, testid) => { const i = input(name, "text", testid); i.inputMode = "numeric"; i.placeholder = "HH:MM"; i.pattern = "[0-2][0-9]:[0-5][0-9]"; i.maxLength = 5; i.autocomplete = "off"; return i; };
// #1116 REJ-FIX (S1-323 / S1-115): a resource list = compact table with search, 25-row paging and a Download of the matching rows
function listBlock(items, cols, { testid, label, cell, file }) {
  const PAGE = 25; let page = 0;
  const box = make("div", undefined, "tops-list"); box.dataset.testid = testid + "-list";
  const q = input("q", "search", testid + "-q"); q.placeholder = t("tops.search");
  const count = make("p", "", "muted small"); count.dataset.testid = testid + "-count";
  const table = make("table", undefined, "list compact"); const head = make("tr"); for (const c of cols) head.append(make("th", t("tops.col." + c)));
  const pager = make("div", undefined, "trf-pager"); pager.dataset.testid = testid + "-pager";
  const text = (it) => cols.map((c) => cell(it, c)).join(" ").toLocaleLowerCase();
  let dl = null;
  const draw = () => {
    const rows = items.filter((it) => text(it).includes(q.value.trim().toLocaleLowerCase())); const pages = Math.max(1, Math.ceil(rows.length / PAGE)); page = Math.min(page, pages - 1);
    table.replaceChildren(head);
    for (const it of rows.slice(page * PAGE, (page + 1) * PAGE)) { const r = make("tr"); r.dataset.testid = testid + "-row"; for (const c of cols) r.append(make("td", cell(it, c))); table.append(r); }
    count.textContent = t("tops.count").replace("{n}", rows.length).replace("{total}", items.length);
    pager.replaceChildren();
    const prev = make("button", t("trf.prev"), "ghost sm"); prev.type = "button"; prev.dataset.testid = testid + "-prev"; prev.disabled = page === 0; prev.addEventListener("click", () => { page--; draw(); });
    const next = make("button", t("trf.next"), "ghost sm"); next.type = "button"; next.dataset.testid = testid + "-next"; next.disabled = page >= pages - 1; next.addEventListener("click", () => { page++; draw(); });
    pager.append(prev, make("span", t("trf.page").replace("{n}", page + 1).replace("{total}", pages), "muted small"), next); pager.hidden = pages < 2;
    const fresh = csvButton(rows.map((it) => cols.map((c) => cell(it, c))), cols.map((c) => t("tops.col." + c)), file); fresh.dataset.testid = testid + "-download";
    if (dl) dl.replaceWith(fresh); dl = fresh;
  };
  q.addEventListener("input", () => { page = 0; draw(); });
  draw();
  const scroll = make("div", undefined, "scroll"); scroll.append(table);
  box.append(field(label, q), count, scroll, pager, dl);
  return box;
}
const code = (e) => e?.code || e?.message || "ERROR";
const tr = (prefix, key, fallback) => { const k = prefix + key; const v = t(k); return v === k ? (fallback ?? key) : v; };

// the allowed next statuses (mirror of the server's table; the server stays the judge)
const NEXT = { planned: ["vehicle_assigned", "en_route", "cancelled"], vehicle_assigned: ["en_route", "cancelled", "no_show"], en_route: ["picked_up", "no_show", "cancelled"], picked_up: ["completed", "no_show"], completed: [], no_show: [], cancelled: [] };
const STATUSES = Object.keys(NEXT);

export async function transferOps({ view, api, message, download, session }) {
  const page = make("section", undefined, "tops-page"); page.dataset.testid = "transfer-ops";
  const tabs = make("div", undefined, "product-tabs"); tabs.setAttribute("role", "tablist");
  const body = make("div", undefined, "tops-body");
  page.append(tabs, body); view().append(page);
  let vehicles = [], crew = [];
  const say = (e) => message(tr("tops.error.", code(e), t("tops.error.generic")));
  const loadResources = async () => {
    try { vehicles = (await api("/api/transfer-ops/vehicles")).items ?? []; crew = (await api("/api/transfer-ops/crew")).items ?? []; return true; }
    catch { return false; }
  };
  const notConnected = () => make("p", t("tops.notConnected"), "crm-note");

  // ---------- Board ----------
  async function board(root) {
    const date = input("date", "date", "tops-date"); date.value = today();
    const airport = input("airport", "text", "tops-airport"), region = input("region"), hotel = input("hotel");
    const type = select([["", t("tops.all")], ["private", tr("trf.class.", "private")], ["shared", tr("trf.class.", "shared")], ["vip", tr("trf.class.", "vip")]]);
    const status = select([["", t("tops.all")], ...STATUSES.map((s) => [s, tr("tops.status.", s)])], "tops-status-filter");
    const unassigned = input("unassigned", "checkbox", "tops-unassigned");
    const bar = make("form", undefined, "tops-bar pkg-form"); bar.dataset.testid = "tops-filters";
    const go = make("button", t("tops.refresh"), "primary"); go.type = "submit";
    bar.append(field(t("tops.date"), date), field(t("tops.airport"), airport), field(t("tops.region"), region), field(t("tops.hotel"), hotel), field(t("tops.type"), type),
      field(t("tops.statusLabel"), status), field(t("tops.unassigned"), unassigned), go);
    const out = make("div"); out.dataset.testid = "tops-board";
    // #1207 E (lead's answer (a)): the board keeps its own server-side bar; only the missing S1-111 / S1-115 pieces are added: saved filters, clear-all, Download of the rows shown
    let shownRows = [];
    const barValues = () => ({ date: date.value, airport: airport.value, region: region.value, hotel: hotel.value, type: type.value, status: status.value, unassigned: unassigned.checked });
    const setBar = (v) => { date.value = v.date ?? today(); airport.value = v.airport ?? ""; region.value = v.region ?? ""; hotel.value = v.hotel ?? ""; type.value = v.type ?? ""; status.value = v.status ?? ""; unassigned.checked = !!v.unassigned; load(); };
    const tools = boardTools({ id: "transfer-board", userId: session?.user?.id ?? "me", read: barValues, apply: setBar, reset: () => setBar({}), rows: () => shownRows,
      csv: { name: "transfer-board.csv", columns: [{ label: t("tops.col.guest"), get: (j) => j.guestName }, { label: t("tops.hotel"), get: (j) => j.hotel || j.region }, { label: t("tops.col.route"), get: (j) => [j.fromPoint, j.toPoint].filter(Boolean).join(" > ") },
        { label: t("tops.pax"), get: (j) => (j.paxAdult ?? 0) + (j.paxChild ?? 0) + (j.paxInfant ?? 0) }, { label: t("tops.statusLabel"), get: (j) => tr("tops.status.", j.status) }, { label: t("tops.pickup"), get: (j) => j.pickupAt ?? "" }] } });
    root.append(bar, tools, out);

    async function load() {
      const q = new URLSearchParams({ date: date.value });
      for (const [k, c] of [["airport", airport], ["region", region], ["hotel", hotel], ["type", type], ["status", status]]) if (c.value.trim()) q.set(k, c.value.trim());
      if (unassigned.checked) q.set("unassigned", "true");
      let data;
      try { data = await api("/api/transfer-ops/board?" + q); } catch { shownRows = []; out.replaceChildren(notConnected()); return; } // #1284 REJ-FIX: a failed refresh shows nothing, so Download holds nothing (S1-115)
      await loadResources();
      out.replaceChildren();
      const all = [...(data.arrivals ?? []), ...(data.departures ?? []), ...(data.interHotel ?? [])].flatMap((g) => g.items ?? []);
      shownRows = all;
      // capacity bar per vehicle: seats used by the day's jobs against the vehicle's capacity (S1-264)
      const used = new Map();
      for (const j of all) if (j.vehicleId) used.set(j.vehicleId, { plate: j.plate, capacity: Number(j.capacity), pax: (used.get(j.vehicleId)?.pax ?? 0) + j.paxAdult + j.paxChild + j.paxInfant });
      if (used.size) {
        const bars = make("div", undefined, "tops-capacity"); bars.dataset.testid = "tops-capacity";
        for (const [, v] of used) {
          const row = make("div", undefined, "tops-cap-row" + (v.pax > v.capacity ? " is-over" : ""));
          const meter = make("div", undefined, "tops-meter"); const fill = make("span"); fill.style.width = Math.min(100, Math.round((v.pax / v.capacity) * 100)) + "%"; meter.append(fill);
          row.append(make("strong", v.plate), make("span", v.pax + "/" + v.capacity), meter); bars.append(row);
        }
        out.append(bars);
      }
      const missing = all.filter((j) => j.direction !== "inter_hotel" && !j.flightNumber);
      const section = (title, groups, testid) => {
        const sec = make("section", undefined, "tops-col"); sec.dataset.testid = testid; sec.append(make("h2", title + " (" + groups.reduce((n, g) => n + (g.items?.length ?? 0), 0) + ")"));
        if (!groups.length) sec.append(make("p", t("tops.none"), "crm-note"));
        for (const g of groups) {
          const gh = make("h3", (g.flightNumber ? g.flightNumber + " · " + hhmm(g.flightAt) : t("tops.noFlight")) + " · " + (g.items ?? []).reduce((n, j) => n + j.paxAdult + j.paxChild + j.paxInfant, 0) + " " + t("tops.pax"));
          gh.dataset.testid = "tops-flight"; sec.append(gh);
          for (const j of g.items ?? []) sec.append(jobCard(j));
        }
        return sec;
      };
      const cols = make("div", undefined, "tops-cols");
      cols.append(section(t("tops.arrivals"), data.arrivals ?? [], "tops-arrivals"), section(t("tops.departures"), data.departures ?? [], "tops-departures"));
      out.append(cols);
      if ((data.interHotel ?? []).length) out.append(section(t("tops.interHotel"), data.interHotel, "tops-inter"));
      const miss = make("section", undefined, "tops-missing"); miss.dataset.testid = "tops-flight-missing";
      miss.append(make("h2", t("tops.flightMissing") + " (" + missing.length + ")"));
      if (!missing.length) miss.append(make("p", t("tops.none"), "crm-note"));
      for (const j of missing) miss.append(make("p", (j.guestName || "") + " · " + (j.hotel || j.region || ""), "crm-badge"));
      out.append(miss);
    }

    function jobCard(j) {
      const card = make("article", undefined, "card tops-job"); card.dataset.testid = "tops-job"; card.dataset.jobId = j.id;
      card.append(make("h4", j.guestName || t("tops.guest")));
      card.append(make("p", [j.hotel || j.region, j.fromPoint && j.toPoint ? j.fromPoint + " → " + j.toPoint : ""].filter(Boolean).join(" · "), "crm-note"));
      card.append(make("p", (j.paxAdult + j.paxChild + j.paxInfant) + " " + t("tops.pax") + " · " + tr("trf.class.", j.serviceClass, j.serviceClass)));
      const st = make("p", tr("tops.status.", j.status), "crm-badge"); st.dataset.testid = "tops-job-status"; card.append(st);
      // pick-up time with its rule (S1-265)
      const mins = j.flightAt && j.pickupAt ? Math.round((new Date(j.flightAt) - new Date(j.pickupAt)) / 60000) : null;
      const rule = j.pickupSource === "manual" ? t("tops.pickupManual") : (mins !== null ? t("tops.pickupRule").replace("{n}", mins) : t("tops.pickupNone"));
      const pick = make("p", t("tops.pickup") + ": " + (j.pickupAt ? hhmm(j.pickupAt) : "—") + " · " + rule); pick.dataset.testid = "tops-pickup"; card.append(pick);
      if (j.pickupReview) { const b = make("span", t("tops.review"), "crm-badge"); b.dataset.testid = "tops-review"; pick.append(" ", b); }
      const pf = make("form", undefined, "pkg-form tops-inline"); const pd = input("pickupDate", "date", "tops-pickup-date"); pd.value = dayOf(j.pickupAt ?? j.flightAt) || j.serviceDate || date.value; const pt = timeInput("pickupTime", "tops-pickup-edit"); pt.required = pd.required = true;
      if (j.pickupAt) pt.value = hhmm(j.pickupAt);
      const ps = make("button", t("tops.pickupSave"), "ghost sm"); ps.type = "submit"; pf.append(field(t("tops.date"), pd), field(t("tops.pickupEdit"), pt), ps);
      pf.addEventListener("submit", async (e) => { e.preventDefault(); const at = wallTimeIso(pd.value, pt.value.trim()); if (!at) { message(t("trf.error.FLIGHT_TIME")); return; }
        try { await api("/api/transfer-ops/jobs/" + j.id, { method: "PATCH", body: { pickupAt: at } }); await load(); } catch (err) { say(err); } });
      // on a phone the two forms are folded away (the board stays short at the airport); on a wide screen they are open
      const fold = (label, form) => { const d = make("details", undefined, "tops-fold"); d.open = window.matchMedia("(min-width: 700px)").matches; d.append(make("summary", label), form); return d; };
      card.append(fold(t("tops.pickupEdit"), pf));
      // assignment: vehicle, driver, greeter or supplier; a flight with several jobs is split by giving each job its own vehicle (S1-264)
      const af = make("form", undefined, "pkg-form tops-inline"); af.dataset.testid = "tops-assign";
      const opt = (list, label) => [["", label], ...list.map((x) => [x.id, x.plate ? x.plate + " (" + x.capacity + ")" : x.name])];
      const vs = select(opt(vehicles.filter((v) => v.active !== false), t("tops.vehicle")), "tops-vehicle"), ds = select(opt(crew.filter((c) => c.role === "driver"), t("tops.driver")), "tops-driver"), gs = select(opt(crew.filter((c) => c.role === "greeter"), t("tops.greeter")), "tops-greeter");
      vs.value = j.vehicleId ?? ""; ds.value = j.driverId ?? ""; gs.value = j.greeterId ?? "";
      const sup = input("supplier", "text", "tops-supplier"); sup.value = j.supplierName ?? "";
      const as = make("button", t("tops.assign"), "ghost sm"); as.type = "submit";
      const warn = make("p", "", "crm-note"); warn.setAttribute("role", "alert"); warn.dataset.testid = "tops-warning";
      af.append(field(t("tops.vehicle"), vs), field(t("tops.driver"), ds), field(t("tops.greeter"), gs), field(t("tops.supplier"), sup), as, warn);
      af.addEventListener("submit", async (e) => {
        e.preventDefault(); warn.textContent = "";
        try {
          const r = await api("/api/transfer-ops/jobs/" + j.id + "/assign", { method: "POST", body: { vehicleId: vs.value || null, driverId: ds.value || null, greeterId: gs.value || null, supplier: { name: sup.value.trim() } } });
          if ((r.warnings ?? []).length) { warn.textContent = r.warnings.map((w) => tr("tops.warn.", w)).join(" "); return; }
          await load();
        } catch (err) { if (code(err) === "CAPACITY_EXCEEDED") warn.textContent = t("tops.error.CAPACITY_EXCEEDED"); else say(err); }
      });
      card.append(fold(t("tops.assign"), af));
      // status buttons (S1-266); cancel asks first
      const sb = make("div", undefined, "tops-status"); sb.dataset.testid = "tops-status-buttons";
      for (const next of NEXT[j.status] ?? []) {
        const b = make("button", tr("tops.statusTo.", next, tr("tops.status.", next)), next === "cancelled" ? "danger sm" : "ghost sm"); b.type = "button"; b.dataset.testid = "tops-to-" + next;
        b.addEventListener("click", async () => {
          if (next === "cancelled" && !b.dataset.confirm) { b.dataset.confirm = "1"; b.textContent = t("tops.confirmCancel"); return; }
          try { await api("/api/transfer-ops/jobs/" + j.id + "/status", { method: "POST", body: { status: next } }); await load(); } catch (err) { say(err); }
        });
        sb.append(b);
      }
      card.append(sb);
      return card;
    }
    bar.addEventListener("submit", (e) => { e.preventDefault(); load(); });
    await loadResources(); await load();
  }

  // ---------- Resources ----------
  async function resources(root) {
    const ok = await loadResources(); if (!ok) { root.append(notConnected()); }
    const cell = (it, c) => (c === "role" ? tr("tops.role.", it.role) : String(it[c] ?? ""));
    const vsec = make("section"); vsec.dataset.testid = "tops-vehicles"; vsec.append(make("h2", t("tops.vehicles")));
    const vl = make("div"); vl.append(listBlock(vehicles, ["plate", "vehicleType", "capacity"], { testid: "tops-veh", label: t("tops.search"), cell, file: "vehicles.csv" }));
    const vf = make("form", undefined, "pkg-form"); const plate = input("plate", "text", "tops-plate"), vtype = input("vehicleType"), cap = input("capacity", "number", "tops-capacity-input"); cap.min = "1";
    for (const c of [plate, vtype, cap]) c.required = true;
    const vb = make("button", t("tops.add"), "primary"); vb.type = "submit"; vf.append(field(t("tops.col.plate"), plate), field(t("tops.col.vehicleType"), vtype), field(t("tops.col.capacity"), cap), vb);
    vf.addEventListener("submit", async (e) => { e.preventDefault(); try { await api("/api/transfer-ops/vehicles", { method: "POST", body: { plate: plate.value.trim(), vehicleType: vtype.value.trim(), capacity: Number(cap.value) } }); vf.reset(); render("resources"); } catch (err) { say(err); } });
    vsec.append(vl, vf);
    const csec = make("section"); csec.dataset.testid = "tops-crew"; csec.append(make("h2", t("tops.crew")));
    csec.append(listBlock(crew, ["role", "name", "phone"], { testid: "tops-crewlist", label: t("tops.search"), cell, file: "drivers-greeters.csv" }));
    const cf = make("form", undefined, "pkg-form"); const role = select([["driver", t("tops.role.driver")], ["greeter", t("tops.role.greeter")]], "tops-role"), cname = input("name", "text", "tops-crew-name"), cphone = input("phone", "tel"); cname.required = true;
    const cb = make("button", t("tops.add"), "primary"); cb.type = "submit"; cf.append(field(t("tops.col.role"), role), field(t("tops.col.name"), cname), field(t("tops.col.phone"), cphone), cb);
    cf.addEventListener("submit", async (e) => { e.preventDefault(); try { await api("/api/transfer-ops/crew", { method: "POST", body: { role: role.value, name: cname.value.trim(), phone: cphone.value.trim() } }); cf.reset(); render("resources"); } catch (err) { say(err); } });
    csec.append(cf);
    const ssec = make("section"); ssec.dataset.testid = "tops-suppliers"; ssec.append(make("h2", t("tops.suppliers")), make("p", t("tops.suppliersSoon"), "crm-note"));
    root.append(vsec, csec, ssec);
  }

  // ---------- Pick-up times (settings) ----------
  async function pickupTimes(root) {
    root.append(make("p", t("tops.pickupSettingsLead"), "crm-note"));
    const listBox = make("div"); listBox.dataset.testid = "tops-pickup-times"; root.append(listBox);
    async function draw() {
      try { const items = (await api("/api/transfer-ops/pickup-times")).items ?? [];
        listBox.replaceChildren(listBlock(items, ["airport", "region", "minutes"], { testid: "tops-pt", label: t("tops.search"), cell: (i, c) => String(c === "minutes" ? i.minutesBefore ?? "" : i[c] ?? ""), file: "pickup-times.csv" }));
      } catch { listBox.replaceChildren(notConnected()); }
    }
    const f = make("form", undefined, "pkg-form"); const ap = input("airport", "text", "tops-pt-airport"), rg = input("region", "text", "tops-pt-region"), mn = input("minutesBefore", "number", "tops-pt-minutes"); mn.min = "0"; mn.max = "720";
    for (const c of [ap, rg, mn]) c.required = true;
    const b = make("button", t("tops.save"), "primary"); b.type = "submit"; f.append(field(t("tops.col.airport"), ap), field(t("tops.col.region"), rg), field(t("tops.col.minutes"), mn), b);
    f.addEventListener("submit", async (e) => { e.preventDefault(); try { await api("/api/transfer-ops/pickup-times", { method: "PUT", body: { airport: ap.value.trim(), region: rg.value.trim(), minutesBefore: Number(mn.value) } }); f.reset(); await draw(); } catch (err) { say(err); } });
    root.append(f); await draw();
  }

  // ---------- Manual job (S1-269) ----------
  function newJob(root) {
    const f = make("form", undefined, "pkg-form"); f.dataset.testid = "tops-new-job";
    const direction = select([["arrival", t("trf.dir.arrival")], ["departure", t("trf.dir.departure")], ["inter_hotel", t("tops.interHotel")]], "tops-nj-direction");
    const from = input("fromPoint"), to = input("toPoint"), date = input("serviceDate", "date", "tops-nj-date"), adults = input("adults", "number", "tops-nj-adults");
    const airport = input("airport"), hotel = input("hotelName"), region = input("region"), guest = input("guestName", "text", "tops-nj-guest"), phone = input("guestPhone", "tel"), note = input("note");
    const children = input("children", "number", "tops-nj-children"), infants = input("infants", "number", "tops-nj-infants"); children.value = infants.value = "0"; children.min = infants.min = "0";
    const fno = input("flightNumber", "text", "tops-nj-flight-number"), fat = timeInput("flightTime", "tops-nj-flight-time"), pick = timeInput("pickupTime", "tops-nj-pickup-time");
    date.value = today(); adults.value = "1"; adults.min = "1";
    for (const c of [from, to, date, adults, guest]) c.required = true;
    const send = make("button", t("tops.create"), "primary"); send.type = "submit"; send.dataset.testid = "tops-nj-send";
    f.append(field(t("tops.direction"), direction), field(t("tops.from"), from), field(t("tops.to"), to), field(t("tops.date"), date), field(t("trf.search.adults"), adults), field(t("tops.children"), children), field(t("tops.infants"), infants), field(t("tops.airport"), airport),
      field(t("tops.hotel"), hotel), field(t("tops.region"), region), field(t("tops.guest"), guest), field(t("trf.booking.phone"), phone), field(t("tops.note"), note),
      field(t("trf.booking.flightNo"), fno), field(t("trf.booking.flightTime"), fat), field(t("tops.pickupEdit"), pick), send);
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (Boolean(fno.value.trim()) !== Boolean(fat.value.trim())) { message(t("trf.error.FLIGHT_PAIR_REQUIRED")); return; }
      const flightAt = fat.value.trim() ? wallTimeIso(date.value, fat.value.trim()) : null, pickupAt = pick.value.trim() ? wallTimeIso(date.value, pick.value.trim()) : null;
      if ((fat.value.trim() && !flightAt) || (pick.value.trim() && !pickupAt)) { message(t("trf.error.FLIGHT_TIME")); return; }
      const bodyData = { direction: direction.value, fromPoint: from.value.trim(), toPoint: to.value.trim(), serviceDate: date.value, pax: { adults: Number(adults.value), children: Number(children.value || 0), infants: Number(infants.value || 0) },
        airport: airport.value.trim(), hotelName: hotel.value.trim(), region: region.value.trim(), guestName: guest.value.trim(), guestPhone: phone.value.trim(), note: note.value.trim() };
      if (fno.value.trim()) { bodyData.flightNumber = fno.value.trim(); bodyData.flightAt = flightAt; } // airport-local wall time on the service date
      if (pickupAt) bodyData.pickupAt = pickupAt;
      try { await api("/api/transfer-ops/jobs", { method: "POST", body: bodyData }); message(""); root.querySelector("[data-testid=tops-created]")?.remove(); const ok = make("p", t("tops.created"), "crm-note"); ok.dataset.testid = "tops-created"; root.append(ok); f.reset(); date.value = today(); adults.value = "1"; }
      catch (err) { say(err); }
    });
    root.append(f);
  }

  // ---------- Downloads (S1-267) ----------
  function downloads(root) {
    const date = input("date", "date", "tops-dl-date"); date.value = today(); const airport = input("airport");
    const bar = make("div", undefined, "pkg-form"); bar.append(field(t("tops.date"), date), field(t("tops.airport"), airport)); root.append(bar);
    const row = make("div", undefined, "tops-downloads");
    for (const [file, key] of [["driver-sheet", "driverSheet"], ["hotel-list", "hotelList"], ["signs", "signs"], ["daily-report", "dailyReport"]]) {
      const b = make("button", t("tops.dl." + key), "ghost"); b.type = "button"; b.dataset.testid = "tops-dl-" + file;
      b.addEventListener("click", async () => { try { const q = new URLSearchParams({ date: date.value }); if (airport.value.trim()) q.set("airport", airport.value.trim()); await download("/api/transfer-ops/outputs/" + file + ".csv?" + q, file + "-" + date.value + ".csv"); } catch (err) { say(err); } });
      row.append(b);
    }
    root.append(row);
  }

  const parts = [["board", board], ["resources", resources], ["pickup", pickupTimes], ["newjob", newJob], ["downloads", downloads]];
  async function render(id) {
    for (const b of tabs.children) b.setAttribute("aria-selected", b.dataset.tab === id ? "true" : "false");
    body.replaceChildren(); message("");
    await parts.find(([k]) => k === id)[1](body);
  }
  for (const [id] of parts) {
    const b = make("button", t("tops.tab." + id)); b.type = "button"; b.setAttribute("role", "tab"); b.dataset.tab = id; b.dataset.testid = "tops-tab-" + id;
    b.addEventListener("click", () => render(id)); tabs.append(b);
  }
  await render("board");
}
