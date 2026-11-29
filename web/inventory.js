// UI-INV-1 (#1185): the three inventory tabs inside the hotel detail: Allotment & price | Stop-sale | SPO / EB (spec S1.3 My Products, S1-021).
// Every save goes through the API; nothing is priced here. Endpoints: PUT/GET /api/admin/rate-plans/:id/calendar, /api/admin/hotels/:id/special-offers (base),
// /api/admin/hotels/:id/stop-sales (#292, not on base yet: a 404 shows the tab muted, "not connected yet"). The server decides ownership (a foreign hotel is a 404).
import { roomType, roomLabel } from "./room-name.js";
import { t } from "./i18n.js";

const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = String(text); if (cls) n.className = cls; return n; };
const field = (label, control, muted) => { const l = make("label", undefined, muted ? "inv-muted" : ""); l.append(make("span", label), control); return l; };
const input = (name, type = "text", testid, value) => { const i = make("input"); i.name = name; i.type = type; if (testid) i.dataset.testid = testid; if (value !== undefined) i.value = value; return i; };
const select = (options, testid) => { const s = make("select"); if (testid) s.dataset.testid = testid; for (const [v, label] of options) { const o = make("option", label); o.value = v; s.append(o); } return s; };
const pad = (n) => String(n).padStart(2, "0");
const iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const today = () => { const d = new Date(); return iso(d.getFullYear(), d.getMonth(), d.getDate()); };
const tr = (key, fallback) => { const v = t(key); return v === key ? fallback : v; };
const code = (e) => e?.code || e?.message || "ERROR";
const errorText = (e) => tr("inv.error." + code(e), t("inv.error.generic"));
const SPO_TYPES = ["early_booking", "last_minute", "long_stay", "honeymoon", "discount"];

// UI-INV-2 (#1543, owner 29 Nov): ONE compact month calendar for the three tabs. Small day cells (a mark function decides what a day shows; an empty day
// stays empty, no "no data" text), Monday first, prev / next, click a day or drag over days to prefill the tab's range form.
// #1543 item 3: registered once for the module, not on every render of a calendar; a drag in progress leaves its end here
let endDrag = null;
document.addEventListener("mouseup", () => { const end = endDrag; endDrag = null; end?.(); });
function monthCalendar({ prefix, mark, onPick, testids = {} }) {
  const now = new Date(); let year = now.getFullYear(), month = now.getMonth();
  const wrap = make("div", undefined, "inv-cal");
  const nav = make("div", undefined, "inv-nav");
  const prev = make("button", t("inv.prev")); prev.type = "button"; prev.className = "ghost sm"; prev.dataset.testid = testids.prev ?? prefix + "-prev";
  const next = make("button", t("inv.next")); next.type = "button"; next.className = "ghost sm"; next.dataset.testid = testids.next ?? prefix + "-next";
  const title = make("strong"); title.dataset.testid = testids.month ?? prefix + "-month";
  nav.append(prev, title, next);
  const scroller = make("div", undefined, "inv-scroll"); scroller.dataset.testid = testids.scroll ?? prefix + "-scroll";
  wrap.append(nav, scroller);
  let dragFrom = null;
  // #1589 (owner 29 Nov, S1-349): a range is click + click (first = start, second = end, an earlier second click swaps) or a drag; the chosen
  // range is marked on the calendar before saving
  let pickStart = null, picked = null;
  const paintPicked = () => { for (const c of scroller.querySelectorAll(".inv-cell[data-date]")) c.classList.toggle("is-picked", !!picked && c.dataset.date >= picked[0] && c.dataset.date <= picked[1]); };
  const finish = (a, b) => { const [x, y] = a <= b ? [a, b] : [b, a]; picked = [x, y]; onPick(x, y); paintPicked(); };
  const draw = () => {
    title.textContent = new Date(year, month, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
    scroller.replaceChildren();
    const grid = make("div", undefined, "inv-grid"); grid.setAttribute("role", "grid");
    const first = new Date(year, month, 1), days = new Date(year, month + 1, 0).getDate();
    const lead = (first.getDay() + 6) % 7;
    for (let i = 0; i < 7; i++) grid.append(make("div", new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: "short" }), "inv-weekday")); // 1 Jan 2024 is a Monday
    for (let i = 0; i < lead; i++) grid.append(make("div", undefined, "inv-cell is-empty"));
    for (let d = 1; d <= days; d++) {
      const key = iso(year, month, d), m = mark(key) ?? {};
      const cell = make("button", undefined, "inv-cell" + (m.cls ? " " + m.cls : "")); cell.type = "button"; cell.dataset.testid = (testids.cell ?? prefix + "-cell-") + key; cell.dataset.date = key;
      if (m.title) cell.title = m.title;
      cell.append(make("b", d));
      for (const [text, cls] of m.lines ?? []) cell.append(make("span", text, cls));
      cell.addEventListener("mousedown", () => { dragFrom = key; endDrag = () => { dragFrom = null; }; });
      cell.addEventListener("mouseenter", () => { if (dragFrom && dragFrom !== key) { pickStart = null; finish(dragFrom, key); } });
      cell.addEventListener("click", () => { if (dragFrom && dragFrom !== key) return;
        if (pickStart === null) { pickStart = key; finish(key, key); } else { finish(pickStart, key); pickStart = null; } });
      grid.append(cell);
    }
    scroller.append(grid);
    paintPicked();
  };
  prev.addEventListener("click", () => { month -= 1; if (month < 0) { month = 11; year -= 1; } draw(); });
  next.addEventListener("click", () => { month += 1; if (month > 11) { month = 0; year += 1; } draw(); });
  return { el: wrap, draw };
}

// UI-DENSITY-1 step 3b (#1577, S1.34 / S1-382): the form and the month calendar sit side by side; the calendar takes at most half of the content width
const split = (left, right) => { const box = document.createElement("div"); box.className = "inv-split"; box.append(left, right); return box; };
export function inventoryTabs({ hotelId, rooms, plans, api, message, isSystemAdmin, initialTab = null }) {
  const page = make("section", undefined, "inv-page card"); page.dataset.testid = "inventory";
  page.append(make("h2", t("inv.title")));
  const tabs = make("div", undefined, "product-tabs"); tabs.setAttribute("role", "tablist");
  const body = make("div", undefined, "inv-body");
  page.append(tabs, body);
  const say = (e) => message(errorText(e));
  const roomName = (id) => roomType(rooms.find((r) => r.id === id)?.name ?? ""); // S1-381: room type only; full text on hover

  // ---------- Allotment and price calendar ----------
  async function calendar(root) {
    if (!plans.length) { root.append(make("p", t("inv.noPlans"), "crm-note")); return; }
    const roomSel = select(rooms.map((r) => [r.id, roomType(r.name)]), "inv-room");
    [...roomSel.options].forEach((o, i) => { if (rooms[i] && rooms[i].name !== o.textContent) o.title = rooms[i].name; });
    const planSel = select([], "inv-plan");
    const fillPlans = () => { planSel.replaceChildren(); for (const p of plans.filter((x) => x.room_id === roomSel.value)) { const o = make("option", `${p.board_name} · ${p.currency}`); o.value = p.id; planSel.append(o); } };
    fillPlans();
    const pick = make("div", undefined, "inv-bar"); pick.append(field(t("inv.room"), roomSel), field(t("inv.plan"), planSel));
    const form = make("form", undefined, "inv-form inv-form-row pkg-form"); form.dataset.testid = "inv-bulk";
    const from = input("dateFrom", "date", "inv-from", today()), to = input("dateTo", "date", "inv-to", today());
    const price = input("price", "number", "inv-price", ""); price.step = "any"; price.min = "0";
    const allot = input("allotment", "number", "inv-allot", ""); allot.min = "0"; allot.step = "1";
    // release days and min stay: the calendar API does not carry them yet (#1542 INV-CAL-API-1), so they are shown muted and never sent
    const release = input("release", "number", "inv-release"); release.disabled = true;
    const minStay = input("minStay", "number", "inv-minstay"); minStay.disabled = true;
    const note = make("p", t("inv.notCarried"), "crm-note"); note.dataset.testid = "inv-not-carried";
    const save = make("button", t("inv.save")); save.type = "submit"; save.className = "primary"; save.dataset.testid = "inv-save";
    form.append(field(t("inv.from"), from), field(t("inv.to"), to), field(t("inv.netPrice"), price), field(t("inv.allotment"), allot),
      field(t("inv.release"), release, true), field(t("inv.minStay"), minStay, true), save, note);
    let items = [];
    const currency = () => plans.find((p) => p.id === planSel.value)?.currency ?? "";
    let byDate = new Map();
    const cal = monthCalendar({ prefix: "inv", testids: { prev: "inv-prev", next: "inv-next", month: "inv-month", scroll: "inv-calendar-scroll", cell: "inv-cell-" },
      mark: (key) => {
        const row = byDate.get(key);
        if (!row) return { cls: "is-none" };
        const left = Math.max(0, Number(row.allotment) - Number(row.reserved ?? 0));
        // owner 29 Nov: a small cell shows price · allotment · left (sold is in the tooltip)
        return { lines: [[`${Number(row.price)} ${currency()}`, "inv-price"], [`${t("inv.allotShort")} ${row.allotment} · ${t("inv.leftShort")} ${left}`, "inv-left"]], title: `${t("inv.allotShort")} ${row.allotment} · ${t("inv.soldShort")} ${row.reserved ?? 0} · ${t("inv.leftShort")} ${left}` };
      },
      onPick: (a, b) => { from.value = a; to.value = b; const row = byDate.get(a); if (row && a === b) { price.value = row.price; allot.value = row.allotment; } } });
    root.append(pick, split(form, cal.el));
    const scroller = cal.el.querySelector(".inv-scroll");
    const draw = () => { byDate = new Map(items.map((i) => [String(i.date).slice(0, 10), i])); cal.draw(); };
    const load = async () => {
      scroller.replaceChildren(make("p", t("inv.loading"), "crm-note"));
      try { items = (await api("/api/admin/rate-plans/" + encodeURIComponent(planSel.value) + "/calendar")).items ?? []; draw(); }
      catch (e) { scroller.replaceChildren(make("p", errorText(e), "crm-note")); }
    };
    roomSel.addEventListener("change", () => { fillPlans(); load(); });
    planSel.addEventListener("change", load);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      try {
        await api("/api/admin/rate-plans/" + encodeURIComponent(planSel.value) + "/calendar", { method: "PUT", body: { dateFrom: from.value, dateTo: to.value, price: Number(price.value), allotment: Number(allot.value) } });
        message(t("inv.saved")); await load();
      } catch (e) { say(e); }
    });
    await load();
  }

  // ---------- Stop-sale ----------
  async function stopSale(root) {
    let list;
    try { list = (await api("/api/admin/hotels/" + encodeURIComponent(hotelId) + "/stop-sales")).items ?? []; }
    catch (e) { const p = make("p", t(e?.status === 404 || e?.status === 405 ? "inv.stop.notConnected" : "inv.error.generic"), "crm-note"); p.dataset.testid = "inv-stop-muted"; root.append(p); root.classList.add("inv-muted"); return; }
    const form = make("form", undefined, "inv-form pkg-form"); form.dataset.testid = "inv-stop-form";
    const from = input("stopFrom", "date", "inv-stop-from", today()), to = input("stopTo", "date", "inv-stop-to", today()); // #1589: names end in from / to -> one range calendar (the POST keys stay fromDate / toDate)
    const reason = input("reason", "text", "inv-stop-reason"); reason.required = true; reason.maxLength = 500;
    const roomBox = make("fieldset", undefined, "inv-rooms"); roomBox.append(make("legend", t("inv.stop.rooms")));
    const allRooms = input("allRooms", "checkbox", "inv-stop-all"); allRooms.checked = true;
    const allLabel = make("label"); allLabel.append(allRooms, make("span", t("inv.allRooms"))); roomBox.append(allLabel);
    const boxes = rooms.map((r) => { const c = input("room", "checkbox", "inv-stop-room-" + r.id); c.value = r.id; c.disabled = true; const l = make("label"); l.append(c, roomLabel(make("span"), r.name)); roomBox.append(l); return c; });
    allRooms.addEventListener("change", () => boxes.forEach((c) => { c.disabled = allRooms.checked; if (allRooms.checked) c.checked = false; }));
    const save = make("button", t("inv.stop.create")); save.type = "submit"; save.className = "primary"; save.dataset.testid = "inv-stop-save";
    form.append(field(t("inv.from"), from), field(t("inv.to"), to), roomBox, field(t("inv.stop.reason"), reason), save);
    const active = make("ul", undefined, "inv-list"); active.dataset.testid = "inv-stop-list";
    let render = () => {
      active.replaceChildren();
      if (!list.length) { active.append(make("li", t("inv.stop.none"), "crm-note")); return; }
      for (const s of list) {
        const li = make("li", undefined, "inv-row"); li.dataset.testid = "inv-stop-" + s.id;
        li.append(make("span", `${s.fromDate} → ${s.toDate} · ${s.roomId ? roomName(s.roomId) : t("inv.allRooms")} · ${s.reason}`));
        const lift = make("button", t("inv.stop.lift")); lift.type = "button"; lift.className = "ghost"; lift.dataset.testid = "inv-stop-lift-" + s.id;
        lift.addEventListener("click", () => {
          const ok = make("button", t("inv.confirm")); ok.type = "button"; ok.className = "primary"; ok.dataset.testid = "inv-stop-confirm-" + s.id;
          const cancel = make("button", t("inv.cancel")); cancel.type = "button"; cancel.className = "ghost";
          lift.replaceWith(ok, cancel); cancel.addEventListener("click", () => render());
          ok.addEventListener("click", async () => {
            try { await api("/api/admin/hotels/" + encodeURIComponent(hotelId) + "/stop-sales/" + encodeURIComponent(s.id), { method: "DELETE" }); list = list.filter((x) => x.id !== s.id); message(t("inv.stop.lifted")); render(); }
            catch (e) { say(e); }
          });
        });
        li.append(lift); active.append(li);
      }
    };
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const targets = allRooms.checked ? [null] : boxes.filter((c) => c.checked).map((c) => c.value);
      if (!targets.length) { message(t("inv.error.INVALID_ROOM")); return; }
      try {
        for (const roomId of targets) { const row = await api("/api/admin/hotels/" + encodeURIComponent(hotelId) + "/stop-sales", { method: "POST", body: { fromDate: from.value, toDate: to.value, roomId, reason: reason.value } }); list.push(row); }
        list.sort((a, b) => String(a.fromDate).localeCompare(String(b.fromDate))); reason.value = ""; message(t("inv.stop.created")); render();
      } catch (e) { say(e); render(); }
    });
    // UI-INV-2 (#1543 item 2): the same compact calendar shows the stopped days per room (S1-344 room x date); click or drag prefills the range
    const stopsOn = (key) => list.filter((x) => String(x.fromDate) <= key && key <= String(x.toDate));
    const cal = monthCalendar({ prefix: "inv-stop",
      mark: (key) => { const on = stopsOn(key); if (!on.length) return {}; const names = on.some((x) => !x.roomId) ? t("inv.allRooms") : [...new Set(on.map((x) => roomName(x.roomId)))].join(", ");
        return { cls: "is-stop", lines: [[t("inv.stop.short"), "inv-stop-mark"], [names, "inv-rooms-mark"]], title: names }; },
      onPick: (a, b) => { from.value = a; to.value = b; } });
    const redraw = render;
    render = () => { redraw(); cal.draw(); };
    root.append(split(form, cal.el), make("h3", t("inv.stop.active")), active); render();
  }

  // ---------- SPO / EB ----------
  async function offers(root) {
    let list;
    try { list = (await api("/api/admin/hotels/" + encodeURIComponent(hotelId) + "/special-offers")).items ?? []; }
    catch (e) { const p = make("p", t("inv.error.generic"), "crm-note"); root.append(p); return; }
    const form = make("form", undefined, "inv-form pkg-form"); form.dataset.testid = "inv-spo-form";
    const type = select(SPO_TYPES.map((x) => [x, tr("inv.spo.type." + x, x)]), "inv-spo-type");
    const pct = input("pct", "number", "inv-spo-pct"); pct.min = "0"; pct.max = "100"; pct.step = "any"; pct.required = true;
    const minNights = input("minNights", "number", "inv-spo-nights", 1); minNights.min = "1";
    const stayFrom = input("stayFrom", "date", "inv-spo-stay-from", today()), stayTo = input("stayTo", "date", "inv-spo-stay-to", today());
    const saleFrom = input("saleFrom", "date", "inv-spo-sale-from", today()), saleTo = input("saleTo", "date", "inv-spo-sale-to", today());
    const roomBox = make("fieldset", undefined, "inv-rooms"); roomBox.append(make("legend", t("inv.spo.rooms")));
    const boxes = rooms.map((r) => { const c = input("room", "checkbox", "inv-spo-room-" + r.id); c.value = r.id; c.checked = true; const l = make("label"); l.append(c, roomLabel(make("span"), r.name)); roomBox.append(l); return c; });
    const active = input("active", "checkbox", "inv-spo-active"); active.checked = true;
    const activeLabel = make("label"); activeLabel.append(active, make("span", t("inv.spo.active")));
    // the API has a percent only, no amount, no combinable flag and no rate-plan list: shown muted, never sent
    const amount = input("amount", "number", "inv-spo-amount"); amount.disabled = true;
    const combinable = input("combinable", "checkbox", "inv-spo-combinable"); combinable.disabled = true;
    const combLabel = make("label", undefined, "inv-muted"); combLabel.append(combinable, make("span", t("inv.spo.combinable")));
    const note = make("p", t("inv.spo.notCarried"), "crm-note"); note.dataset.testid = "inv-spo-not-carried";
    const save = make("button", t("inv.spo.create")); save.type = "submit"; save.className = "primary"; save.dataset.testid = "inv-spo-save";
    form.append(field(t("inv.spo.type"), type), field(t("inv.spo.pct"), pct), field(t("inv.spo.amount"), amount, true), field(t("inv.spo.minNights"), minNights),
      field(t("inv.spo.saleFrom"), saleFrom), field(t("inv.spo.saleTo"), saleTo), field(t("inv.spo.stayFrom"), stayFrom), field(t("inv.spo.stayTo"), stayTo),
      roomBox, combLabel, activeLabel, note, save);
    const ul = make("ul", undefined, "inv-list"); ul.dataset.testid = "inv-spo-list";
    let render = () => {
      ul.replaceChildren();
      if (!list.length) { ul.append(make("li", t("inv.spo.none"), "crm-note")); return; }
      for (const o of list) {
        const li = make("li", undefined, "inv-row"); li.dataset.testid = "inv-spo-" + o.id;
        const names = (o.roomIds ?? []).map(roomName).filter(Boolean).join(", ") || t("inv.allRooms");
        li.append(make("span", `${tr("inv.spo.type." + o.type, o.type)} · ${o.pct}% · ${t("inv.spo.sale")} ${o.saleFrom}→${o.saleTo} · ${t("inv.spo.stay")} ${o.stayFrom}→${o.stayTo} · ${o.minNights}+ · ${names} · ${t(o.active ? "inv.spo.on" : "inv.spo.off")}`));
        const toggle = make("button", t(o.active ? "inv.spo.turnOff" : "inv.spo.turnOn")); toggle.type = "button"; toggle.className = "ghost"; toggle.dataset.testid = "inv-spo-toggle-" + o.id;
        toggle.addEventListener("click", async () => { try { const row = await api("/api/admin/special-offers/" + encodeURIComponent(o.id), { method: "PATCH", body: { active: !o.active } }); Object.assign(o, row ?? { active: !o.active }); render(); } catch (e) { say(e); } });
        li.append(toggle); ul.append(li);
      }
    };
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      try {
        const row = await api("/api/admin/hotels/" + encodeURIComponent(hotelId) + "/special-offers", { method: "POST", body: { type: type.value, pct: Number(pct.value), minNights: Number(minNights.value), stayFrom: stayFrom.value, stayTo: stayTo.value, saleFrom: saleFrom.value, saleTo: saleTo.value, active: active.checked, roomIds: boxes.filter((c) => c.checked).map((c) => c.value) } });
        list.push(row); message(t("inv.spo.created")); render();
      } catch (e) { say(e); }
    });
    // UI-INV-2 (#1543 item 2): the same calendar shows each offer's booking (sale) and stay windows as bands; click or drag prefills the stay window
    const cal = monthCalendar({ prefix: "inv-spo",
      mark: (key) => {
        const live = list.filter((o) => o.active !== false);
        const sale = live.filter((o) => String(o.saleFrom) <= key && key <= String(o.saleTo)), stay = live.filter((o) => String(o.stayFrom) <= key && key <= String(o.stayTo));
        if (!sale.length && !stay.length) return {};
        const lines = [];
        if (sale.length) lines.push([t("inv.spo.saleShort") + " " + sale.map((o) => o.pct + "%").join(" "), "inv-band-sale"]);
        if (stay.length) lines.push([t("inv.spo.stayShort") + " " + stay.map((o) => o.pct + "%").join(" "), "inv-band-stay"]);
        return { cls: (sale.length ? " is-sale" : "") + (stay.length ? " is-stay" : ""), lines };
      },
      onPick: (a, b) => { stayFrom.value = a; stayTo.value = b; } });
    const redraw = render;
    render = () => { redraw(); cal.draw(); };
    root.append(split(form, cal.el), make("h3", t("inv.spo.list")), ul);
    render();
  }

  const TABS = [["calendar", t("inv.tab.calendar"), calendar], ["stop", t("inv.tab.stop"), stopSale], ["spo", t("inv.tab.spo"), offers]];
  const buttons = new Map();
  const show = async (id) => {
    for (const [key, b] of buttons) { b.setAttribute("aria-selected", String(key === id)); b.tabIndex = key === id ? 0 : -1; }
    body.replaceChildren(); body.classList.remove("inv-muted");
    const [, , fn] = TABS.find((x) => x[0] === id);
    try { await fn(body); } catch (e) { body.append(make("p", errorText(e), "crm-note")); }
  };
  for (const [id, label] of TABS) {
    const b = make("button", label); b.type = "button"; b.setAttribute("role", "tab"); b.dataset.testid = "inv-tab-" + id; buttons.set(id, b);
    b.addEventListener("click", () => { message(""); show(id); }); // #1577 step 3c: a toast of one tab ("Offer created.") must not stay over another tab
    b.addEventListener("keydown", (e) => { const ids = [...buttons.keys()], i = ids.indexOf(id); const k = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (k) { const n = ids[(i + k + ids.length) % ids.length]; buttons.get(n).focus(); show(n); } });
    tabs.append(b);
  }
  show(TABS.some((x) => x[0] === initialTab) ? initialTab : "calendar");
  return page;
}
