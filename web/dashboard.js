// DASH-R1 (#732): the first screen answers "what needs me now, what is arriving, how are sales" and every number opens the list behind it.
// Data comes only from what exists today: GET /api/reports/sales (rows with status, check_in, created_at, currency, total_eur;
// ?compare=1 for the previous period). Sub-agencies have no dashboard route (their start page is the search), so nothing is built for them. Blocks without data (payment deadlines, problem bookings,
// credit used/due, AI cost, lost demand) are NOT drawn (no invented numbers, no placeholder charts) until server task #731 lands.
// Plain SVG/CSS only, no chart library (ui-ux-pro-max: line chart never by hue alone -> dashed previous period + data table fallback).
import { t } from "./i18n.js";

const make = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = String(text);
  if (cls) node.className = cls;
  return node;
};
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ""));
const iso = (date) => {
  const p = (n) => String(n).padStart(2, "0");
  return date.getFullYear() + "-" + p(date.getMonth() + 1) + "-" + p(date.getDate());
};
const addDays = (date, n) => { const d = new Date(date); d.setDate(d.getDate() + n); return d; };
const COUNTED = (row) => row.status !== "cancelled" && row.status !== "rejected";
// #1559: a value without a currency code is never formatted with a guessed currency
const money = (value, currency) => typeof currency === "string" && /^[A-Z]{3}$/.test(currency) ? new Intl.NumberFormat(document.documentElement.lang || undefined, { style: "currency", currency, maximumFractionDigits: 0 }).format(value) : "—";

export const PRESETS = ["today", "last7", "last30", "month", "custom"];
export function presetRange(preset, now = new Date()) {
  const today = iso(now);
  if (preset === "today") return { from: today, to: today };
  if (preset === "last7") return { from: iso(addDays(now, -6)), to: today };
  if (preset === "month") return { from: iso(new Date(now.getFullYear(), now.getMonth(), 1)), to: today };
  return { from: iso(addDays(now, -29)), to: today };
}

// per-currency totals of the counted rows, and the EUR total
export function summarize(rows) {
  const counted = rows.filter(COUNTED);
  const byCurrency = new Map();
  let eur = 0;
  for (const row of counted) {
    byCurrency.set(row.currency, (byCurrency.get(row.currency) ?? 0) + Number(row.total || 0));
    if (row.total_eur != null) eur += Number(row.total_eur);
  }
  return { counted: counted.length, byCurrency, eur };
}
export function topBy(rows, key, limit = 5) {
  const groups = new Map();
  for (const row of rows.filter(COUNTED)) {
    const entry = groups.get(row[key]) ?? { name: row[key], eur: 0, bookings: 0 };
    entry.eur += Number(row.total_eur || 0);
    entry.bookings += 1;
    groups.set(row[key], entry);
  }
  return [...groups.values()].sort((a, b) => b.eur - a.eur || b.bookings - a.bookings).slice(0, limit);
}
// EUR per check-in day bucket; both periods are bucketed with the same size so the two lines line up by position
export function series(rows, from, days, bucket) {
  const start = new Date(from + "T00:00:00");
  const out = Array.from({ length: Math.ceil(days / bucket) }, (_, i) => ({ date: iso(addDays(start, i * bucket)), eur: 0 }));
  for (const row of rows.filter(COUNTED)) {
    const offset = Math.round((new Date(String(row.check_in).slice(0, 10) + "T00:00:00") - start) / 864e5);
    const index = Math.floor(offset / bucket);
    if (index >= 0 && index < out.length) out[index].eur += Number(row.total_eur || 0);
  }
  return out;
}
export function ageText(iso8601, now = Date.now()) {
  const minutes = Math.max(0, Math.round((now - new Date(iso8601).getTime()) / 6e4));
  if (minutes < 60) return fill(t("dash.age.min"), { n: minutes });
  if (minutes < 2880) return fill(t("dash.age.hour"), { n: Math.round(minutes / 60) });
  return fill(t("dash.age.day"), { n: Math.round(minutes / 1440) });
}

function lineChart(current, previous, labelText, width) {
  const W = Math.max(280, Math.round(width)), H = W < 520 ? 170 : 200, PAD = { l: 8, r: 8, t: 14, b: 22 };
  const max = Math.max(1, ...current.map((p) => p.eur), ...previous.map((p) => p.eur));
  const x = (i, n) => PAD.l + (n <= 1 ? (W - PAD.l - PAD.r) / 2 : (i * (W - PAD.l - PAD.r)) / (n - 1));
  const y = (v) => PAD.t + (H - PAD.t - PAD.b) * (1 - v / max);
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("class", "dash-chart");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", labelText);
  const add = (name, attrs, text) => {
    const node = document.createElementNS(ns, name);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (text !== undefined) node.textContent = text;
    svg.append(node);
    return node;
  };
  add("line", { x1: PAD.l, x2: W - PAD.r, y1: y(0), y2: y(0), class: "dash-axis" });
  add("line", { x1: PAD.l, x2: W - PAD.r, y1: y(max), y2: y(max), class: "dash-axis dash-axis-top" });
  const path = (points) => points.map((p, i) => (i ? "L" : "M") + x(i, points.length).toFixed(1) + " " + y(p.eur).toFixed(1)).join(" ");
  if (previous.length) add("path", { d: path(previous), class: "dash-line dash-line-previous" }); // dashed: not by colour alone
  add("path", { d: path(current), class: "dash-line dash-line-current" });
  add("text", { x: PAD.l, y: H - 6, class: "dash-axis-label" }, current[0]?.date.slice(5) ?? "");
  add("text", { x: W - PAD.r, y: H - 6, class: "dash-axis-label", "text-anchor": "end" }, current.at(-1)?.date.slice(5) ?? "");
  add("text", { x: PAD.l, y: 10, class: "dash-axis-label" }, Math.round(max).toLocaleString(document.documentElement.lang || undefined));
  return svg;
}

export async function renderDashboard({ view, api, go, download, errText, message, can, openAtlas, atlasAvailable, watchAtlas, role }) {
  const root = view();
  const page = make("section", undefined, "dash");
  page.dataset.testid = "dashboard";
  root.append(page);
  let revision = 0;
  let preset = "last30";
  let range = presetRange(preset);

  const openList = (params) => go("bookings", "pushState", null, new URLSearchParams(params));
  const tile = (label, count, hint, params, testid) => {
    const node = make("button", undefined, "dash-tile");
    node.type = "button";
    node.dataset.testid = testid;
    node.append(make("span", label, "dash-tile-label"), make("span", count, "dash-tile-count"));
    if (hint) node.append(make("span", hint, "dash-tile-hint"));
    node.addEventListener("click", () => openList(params));
    return node;
  };
  const block = (title, testid) => {
    const section = make("section", undefined, "dash-block " + testid);
    section.dataset.testid = testid;
    section.append(make("h2", title));
    return section;
  };
  const loading = (section) => section.append(make("p", t("dash.loading"), "dash-muted"));
  const failed = (section, err, retry) => {
    section.querySelector(".dash-muted, .dash-tiles, .dash-sales")?.remove();
    const row = make("div", undefined, "dash-error");
    row.setAttribute("role", "alert");
    row.append(make("span", t("dash.error") + " " + errText(err)));
    const again = make("button", t("dash.retry"), "ghost sm");
    again.type = "button";
    again.addEventListener("click", retry);
    row.append(again);
    section.append(row);
  };
  const sales = (query) => api("/api/reports/sales?" + new URLSearchParams(query));

  // ---- period bar: presets instead of two raw date inputs; CSV keeps working
  const bar = make("div", undefined, "dash-bar");
  bar.dataset.testid = "dash-period";
  const presetBox = make("div", undefined, "dash-presets");
  presetBox.setAttribute("role", "group");
  presetBox.setAttribute("aria-label", t("dash.period"));
  const from = make("input"), to = make("input");
  from.type = to.type = "date";
  from.name = "from";
  to.name = "to";
  const labelled = (text, control) => { const l = make("label", undefined, "dash-field"); l.append(make("span", text), control); return l; };
  const custom = make("div", undefined, "dash-custom");
  custom.hidden = true;
  custom.append(labelled(t("dashboard.checkInFrom"), from), labelled(t("dashboard.checkInTo"), to));
  const presetButtons = new Map();
  for (const id of PRESETS) {
    const b = make("button", t("dash.p." + id), "dash-preset");
    b.type = "button";
    b.dataset.testid = "dash-preset-" + id;
    b.addEventListener("click", () => choose(id));
    presetButtons.set(id, b);
    presetBox.append(b);
  }
  const csv = make("button", t("dashboard.csv"), "ghost sm");
  csv.type = "button";
  csv.dataset.testid = "dashboard-csv";
  csv.addEventListener("click", async () => {
    try { await download("/api/reports/sales.csv?" + new URLSearchParams(range), "bed4book-sales.csv"); } catch (err) { message(errText(err)); }
  });
  bar.append(presetBox, custom, csv);
  page.append(bar);

  const needs = block(t("dash.needs"), "dash-needs");
  const arrivals = block(t("dash.arrivals"), "dash-arrivals");
  const salesBlock = block(t("dash.sales"), "dash-sales-block");
  const top = make("div", undefined, "dash-two");
  const extra = make("div", undefined, "dash-two");
  page.append(needs, arrivals, salesBlock, top, extra);

  function choose(id) {
    preset = id;
    for (const [key, b] of presetButtons) b.setAttribute("aria-pressed", String(key === id));
    custom.hidden = id !== "custom";
    if (id === "custom") { from.value ||= range.from; to.value ||= range.to; range = { from: from.value, to: to.value }; }
    else range = presetRange(id);
    loadSales();
  }
  const customChanged = () => {
    const valid = from.value && to.value && from.value <= to.value;
    to.setCustomValidity(valid || !from.value || !to.value ? "" : t("dashboard.invalidPeriod"));
    if (!valid) { to.reportValidity(); return; }
    range = { from: from.value, to: to.value };
    loadSales();
  };
  from.addEventListener("change", customChanged);
  to.addEventListener("change", customChanged);

  // ---- 1 needs action (all open items, not limited to the period)
  async function loadNeeds() {
    needs.querySelectorAll(".dash-tiles, .dash-muted, .dash-error").forEach((n) => n.remove());
    loading(needs);
    try {
      const [pending, credit] = await Promise.all([sales({ status: "pending" }), sales({ status: "awaiting_credit_approval" })]);
      const tiles = make("div", undefined, "dash-tiles");
      for (const [label, data, status, testid] of [[t("dash.pending"), pending, "pending", "dash-need-pending"], [t("dash.awaitingCredit"), credit, "awaiting_credit_approval", "dash-need-credit"]]) {
        const rows = data.items ?? [];
        const oldest = rows.map((r) => r.created_at).filter(Boolean).sort()[0];
        tiles.append(tile(label, rows.length, oldest ? fill(t("dash.oldest"), { age: ageText(oldest) }) : t("dash.nothing"), { status }, testid));
      }
      needs.querySelector(".dash-muted").replaceWith(tiles);
    } catch (err) { failed(needs, err, loadNeeds); }
  }
  // ---- 2 arrivals (approved bookings by check-in; the list opens with the same filter)
  async function loadArrivals() {
    arrivals.querySelectorAll(".dash-tiles, .dash-muted, .dash-error").forEach((n) => n.remove());
    loading(arrivals);
    const now = new Date(), today = iso(now), tomorrow = iso(addDays(now, 1)), week = iso(addDays(now, 6));
    try {
      const data = await sales({ from: today, to: week, status: "approved" });
      const rows = data.items ?? [];
      const inRange = (a, b) => rows.filter((r) => String(r.check_in).slice(0, 10) >= a && String(r.check_in).slice(0, 10) <= b).length;
      const tiles = make("div", undefined, "dash-tiles");
      tiles.append(
        tile(t("dash.today"), inRange(today, today), null, { status: "approved", from: today, to: today }, "dash-arrive-today"),
        tile(t("dash.tomorrow"), inRange(tomorrow, tomorrow), null, { status: "approved", from: tomorrow, to: tomorrow }, "dash-arrive-tomorrow"),
        tile(t("dash.next7"), rows.length, null, { status: "approved", from: today, to: week }, "dash-arrive-week"),
      );
      arrivals.querySelector(".dash-muted").replaceWith(tiles);
    } catch (err) { failed(arrivals, err, loadArrivals); }
  }
  // ---- 3 sales for the period against the previous one, top hotels / agencies
  async function loadSales() {
    const current = ++revision;
    for (const n of [salesBlock, top]) n.querySelectorAll(".dash-sales, .dash-muted, .dash-error, .dash-card").forEach((x) => x.remove());
    loading(salesBlock);
    try {
      const data = await sales({ ...range, compare: "1" });
      if (!page.isConnected || current !== revision) return;
      const rows = data.current?.items ?? [], before = data.previous?.items ?? [];
      // #807 REJ-FIX: the EUR total, the counted bookings and the change come from the SERVER totals (GET /api/reports/sales?compare=1 sends
      // current.totals, previous.totals and delta); the browser only groups the rows by currency and buckets the chart. Rows without an EUR rate are
      // named in a notice instead of being silently left out of the total.
      const now = summarize(rows), prev = summarize(before);
      const tot = data.current?.totals, ptot = data.previous?.totals;
      const has = (v) => v !== undefined && v !== null && Number.isFinite(Number(v));
      // #894 review 1: money is never re-added in the browser: the total, the count and the change are the server's (cent-exact) or shown as "—"
      now.eur = has(tot?.totalEur) ? Number(tot.totalEur) : null;
      now.counted = has(tot?.countedBookings) ? Number(tot.countedBookings) : null;
      now.missingRate = has(tot?.missingRate) ? Number(tot.missingRate) : 0;
      const wrap = make("div", undefined, "dash-sales");
      const head = make("div", undefined, "dash-sales-head");
      const open = make("button", undefined, "dash-tile dash-tile-wide");
      open.type = "button";
      open.dataset.testid = "dash-sales-open";
      open.append(make("span", t("dash.salesEur"), "dash-tile-label"), make("span", now.eur === null ? "—" : money(now.eur, "EUR"), "dash-tile-count"),
        make("span", now.counted === null ? "" : fill(t("dash.bookingsCount"), { n: now.counted }), "dash-tile-hint"));
      open.addEventListener("click", () => openList(range));
      const change = has(data.delta?.totalEur) ? Number(data.delta.totalEur) : null; // the server's delta only
      const delta = make("p", change === null ? "" : fill(t("dash.vsPrevious"), { change: (change > 0 ? "+" : "") + money(change, "EUR") }), "dash-delta" + (change !== null && change < 0 ? " is-down" : ""));
      delta.hidden = change === null;
      delta.dataset.testid = "dash-delta";
      head.append(open, delta);
      const currencies = make("ul", undefined, "dash-currencies");
      currencies.setAttribute("aria-label", t("dash.byCurrency"));
      for (const [currency, value] of now.byCurrency) currencies.append(make("li", money(value, currency)));
      head.append(currencies);
      wrap.append(head);
      if (now.missingRate > 0) { const miss = make("p", fill(t("dash.missingRate"), { n: now.missingRate }), "dash-muted danger small"); miss.dataset.testid = "dash-missing-rate"; wrap.append(miss); }
      if (!rows.length) wrap.append(make("p", t("dash.noSales"), "dash-muted")); // the chart buckets the rows; it does not need the server money totals
      else {
        const days = Math.round((new Date(range.to) - new Date(range.from)) / 864e5) + 1;
        const bucket = Math.max(1, Math.ceil(days / 31));
        const prevFrom = iso(addDays(new Date(range.from + "T00:00:00"), -days));
        const a = series(rows, range.from, days, bucket), b = series(before, prevFrom, days, bucket);
        const figure = make("figure", undefined, "dash-figure");
        figure.append(lineChart(a, b, t("dash.chart"), (salesBlock.clientWidth || 700) - 34)); // drawn at its real width, so the text keeps its size
        const legend = make("p", undefined, "dash-legend");
        legend.append(make("span", t("dash.current"), "is-current"), make("span", t("dash.previous"), "is-previous"));
        figure.append(legend);
        const details = make("details", undefined, "dash-table");
        details.append(make("summary", t("dash.showTable")));
        const table = make("table", undefined, "list");
        const thead = make("thead"), hr = make("tr");
        for (const h of [t("dash.colDate"), t("dash.current"), t("dash.previous")]) hr.append(make("th", h));
        thead.append(hr);
        const tbody = make("tbody");
        a.forEach((p, i) => {
          const r = make("tr");
          for (const [label, value] of [[t("dash.colDate"), p.date], [t("dash.current"), money(p.eur, "EUR")], [t("dash.previous"), money(b[i]?.eur ?? 0, "EUR")]]) {
            const cell = make("td", value); cell.dataset.label = label; r.append(cell);
          }
          tbody.append(r);
        });
        table.append(thead, tbody);
        const scroll = make("div", undefined, "scroll");
        scroll.append(table);
        details.append(scroll);
        wrap.append(figure, details);
      }
      salesBlock.querySelector(".dash-muted").replaceWith(wrap);
      const ranking = (title, entries, testid) => {
        const card = make("section", undefined, "dash-block dash-card");
        card.dataset.testid = testid;
        card.append(make("h2", title));
        if (!entries.length) { card.append(make("p", t("dash.noSales"), "dash-muted")); return card; }
        const table = make("table", undefined, "list stacked");
        const thead = make("thead"), hr = make("tr");
        for (const h of [t("dash.colName"), t("dash.colBookings"), t("dash.colTotal")]) hr.append(make("th", h));
        thead.append(hr);
        const tbody = make("tbody");
        for (const entry of entries) {
          const r = make("tr");
          for (const [label, value] of [[t("dash.colName"), entry.name], [t("dash.colBookings"), entry.bookings], [t("dash.colTotal"), money(entry.eur, "EUR")]]) {
            const cell = make("td", value); cell.dataset.label = label; r.append(cell);
          }
          tbody.append(r);
        }
        table.append(thead, tbody);
        const scroll = make("div", undefined, "scroll");
        scroll.append(table);
        card.append(scroll);
        return card;
      };
      top.replaceChildren(ranking(t("dash.topHotels"), topBy(rows, "hotel_name"), "dash-top-hotels"), ranking(t("dash.topAgencies"), topBy(rows, "buyer"), "dash-top-agencies"));
    } catch (err) { if (page.isConnected && current === revision) failed(salesBlock, err, loadSales); }
  }

  // ---- 5 ATLAS brief teaser (operator, only when ATLAS is available) and 6 quick actions (only routes the role may open)
  const side = [];
  // #894 review 4: gated only on ATLAS being available (a back_office operator who has ATLAS sees it too), not on the role. The agent list arrives
  // after the first paint, so the card is added the moment ATLAS becomes available; a role that never has ATLAS never gets the card in the page.
  let atlasCard = null;
  const makeAtlasCard = () => {
    const card = block(t("dash.atlas"), "dash-atlas");
    card.classList.add("dash-card");
    card.append(make("p", t("dash.atlasText")));
    const ask = make("button", t("dash.atlasOpen"), "ghost");
    ask.type = "button";
    ask.dataset.testid = "dash-atlas-open";
    ask.addEventListener("click", () => openAtlas());
    card.append(ask);
    return card;
  };
  const syncAtlas = () => {
    if (typeof atlasAvailable !== "function") return;
    if (atlasAvailable() && !atlasCard) { atlasCard = makeAtlasCard(); if (!extra.isConnected) page.append(extra); extra.prepend(atlasCard); }
    if (atlasCard) atlasCard.hidden = !atlasAvailable();
  };
  if (typeof watchAtlas === "function") { const stop = watchAtlas(() => { if (!page.isConnected) return stop(); syncAtlas(); }); }
  const actions = [["search", "dash.qa.search"], ["bookings", "dash.qa.bookings"], ["agencies", "dash.qa.agencies"], ["hotels", "dash.qa.hotels"], ["finance", "dash.qa.finance"]].filter(([route]) => can(route));
  if (actions.length) {
    const card = block(t("dash.quick"), "dash-quick");
    card.classList.add("dash-card");
    const list = make("div", undefined, "dash-actions");
    for (const [route, key] of actions) {
      const b = make("button", t(key), "ghost");
      b.type = "button";
      b.dataset.testid = "dash-quick-" + route;
      b.addEventListener("click", () => go(route));
      list.append(b);
    }
    card.append(list);
    side.push(card);
  }
  extra.replaceChildren(...side);
  if (!side.length) extra.remove();
  syncAtlas();

  choose("last30");
  await Promise.all([loadNeeds(), loadArrivals()]);
}
