// UI-DEPT-2 part E (#1207, S1-111 / S1-115): one reusable filter panel for every list and report screen.
// Same look as the search filter panel (own .lf-panel classes: the search panel's mobile sheet rules do not apply to list screens). Covers: date range, free text, status/select/number fields of the screen,
// saved filters per user, clear-all, result count, filter state in the URL (shareable), and a CSV download of the FILTERED rows.
// Honest rules: a field flagged `serverMissing` (true, or the server task as a string, e.g. "#1286") stays in the panel with a "server filter missing (#task)" note and is NOT applied on the client;
// over 500 rows the client never filters silently (a note says so), as ordered by the lead.
// field: { key, label, type: "select"|"text"|"number"|"bool", options?: [[value,label]], serverMissing?, get?: (row)=>value, match?: (row, value)=>boolean }
// date: { key, label, get? } (one date range; several date types become a select "dateType" with the options listed in `dateTypes`).
import { t } from "./i18n.js";

const CLIENT_LIMIT = 500;
const make = (tag, props = {}, kids = []) => {
  const n = document.createElement(tag);
  if (props.cls) n.className = props.cls;
  if (props.text !== undefined) n.textContent = props.text;
  if (props.type) n.type = props.type;
  if (props.name) n.name = props.name;
  if (props.testid) n.dataset.testid = props.testid;
  for (const k of kids) n.append(k);
  return n;
};
const safeJson = (s, fallback) => { try { return JSON.parse(s) ?? fallback; } catch { return fallback; } };
const valueOf = (row, field) => (field.get ? field.get(row) : row?.[field.key]);
const day = (v) => (v ? String(v).slice(0, 10) : "");

export const emptyValues = () => ({ q: "", from: "", to: "", dateType: "", fields: {} });
export const isActive = (v) => Boolean(v.q || v.from || v.to || Object.values(v.fields).some((x) => x !== "" && x !== false && x !== undefined));

// the pure part (tested without a page): which rows pass
export function applyFilter(rows, values, { fields = [], dateTypes = [], search } = {}) {
  const q = values.q.trim().toLowerCase();
  return rows.filter((row) => {
    if (q) {
      const hay = search ? search(row) : JSON.stringify(row);
      if (!String(hay).toLowerCase().includes(q)) return false;
    }
    if (values.from || values.to) {
      const dt = dateTypes.find((d) => d.key === values.dateType) ?? dateTypes[0];
      const d = day(dt ? (dt.get ? dt.get(row) : row?.[dt.key]) : row?.date);
      if (!d) return false;
      if (values.from && d < values.from) return false;
      if (values.to && d > values.to) return false;
    }
    for (const f of fields) {
      if (f.serverMissing) continue;
      const want = values.fields[f.key];
      if (want === "" || want === undefined || want === false) continue;
      if (f.match) { if (!f.match(row, want)) return false; continue; }
      const have = valueOf(row, f);
      if (f.type === "text") { if (!String(have ?? "").toLowerCase().includes(String(want).toLowerCase())) return false; }
      else if (f.type === "number") { if (Number(have) !== Number(want)) return false; }
      else if (f.type === "bool") { if (!have) return false; }
      else if (String(have) !== String(want)) return false;
    }
    return true;
  });
}

// URL state: ?prefix.q=..&prefix.from=..&prefix.f.status=..
export function toParams(values, prefix = "f") {
  const p = new URLSearchParams();
  if (values.q) p.set(prefix + ".q", values.q);
  if (values.from) p.set(prefix + ".from", values.from);
  if (values.to) p.set(prefix + ".to", values.to);
  if (values.dateType) p.set(prefix + ".dt", values.dateType);
  for (const [k, v] of Object.entries(values.fields)) if (v !== "" && v !== false && v !== undefined) p.set(prefix + ".f." + k, v === true ? "1" : String(v));
  return p;
}
export function fromParams(search, prefix = "f", fields = []) {
  const p = new URLSearchParams(search);
  const v = emptyValues();
  v.q = p.get(prefix + ".q") ?? ""; v.from = p.get(prefix + ".from") ?? ""; v.to = p.get(prefix + ".to") ?? ""; v.dateType = p.get(prefix + ".dt") ?? "";
  for (const f of fields) { const raw = p.get(prefix + ".f." + f.key); if (raw !== null) v.fields[f.key] = f.type === "bool" ? raw === "1" : raw; }
  return v;
}

// CSV of the rows as shown (S1-115): the columns the screen names, formula-safe, RFC 4180 quoting
export function toCsv(rows, columns) {
  const cell = (x) => {
    let s = x === null || x === undefined ? "" : String(x);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // a cell never starts a spreadsheet formula
    return /[",\n\r;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return [columns.map((c) => cell(c.label)).join(","), ...rows.map((r) => columns.map((c) => cell(c.get ? c.get(r) : r?.[c.key])).join(","))].join("\r\n");
}
export function downloadCsv(name, text) {
  const blob = new Blob(["﻿" + text], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// the panel. `onChange(values)` after every edit; `count(n)` updates the result line. Saved filters live in localStorage per user + screen (no API yet: noted in the PR).
export function listFilter({ id, userId = "me", fields = [], dateTypes = [], onChange, csv, search, pagination, location = window.location }) {
  const prefix = id;
  const storeKey = `b4b-filters:${userId}:${id}`;
  let values = fromParams(location.search, prefix, fields);
  // #1583 review 3: a field the user cannot see (serverMissing, hidden by S1-371) never carries a value from the URL or a saved filter: no chip, not applied
  const dropHidden = () => { for (const f of fields) if (f.serverMissing) delete values.fields[f.key]; };
  dropHidden();
  if (!values.dateType && dateTypes.length) values.dateType = dateTypes[0].key;
  // UI-DENSITY-1 step 2 (#1577, S1.34 / S1-370): no fixed left panel. ONE row above the list: search, a "Filters" button that opens a popover
  // (dates, the screen's fields, saved filters), removable chips for every active filter, the count, Download and Clear all.
  const aside = make("div", { cls: "lf-panel list-filter lf-bar", testid: "list-filter-" + id });
  aside.setAttribute("role", "search"); aside.setAttribute("aria-label", t("lf.title"));
  const pop = make("div", { cls: "lf-pop", testid: "lf-pop" }); pop.hidden = true; pop.setAttribute("role", "dialog"); pop.setAttribute("aria-label", t("lf.title"));
  const openBtn = make("button", { type: "button", cls: "ghost lf-open", testid: "lf-open" }); openBtn.setAttribute("aria-expanded", "false"); openBtn.setAttribute("aria-haspopup", "dialog");
  const chips = make("div", { cls: "lf-chips", testid: "lf-chips" });
  const setOpen = (open) => { pop.hidden = !open; openBtn.setAttribute("aria-expanded", String(open)); if (open) pop.querySelector("input, select, button")?.focus({ preventScroll: true }); };
  openBtn.addEventListener("click", (e) => { e.stopPropagation(); setOpen(pop.hidden); });
  pop.addEventListener("click", (e) => e.stopPropagation());
  pop.addEventListener("keydown", (e) => { if (e.key === "Escape") { setOpen(false); openBtn.focus(); } });
  // a click anywhere outside the popover (the bar's own buttons included) closes it; the date picker floats outside it and does not count
  document.addEventListener("click", (e) => { if (!pop.hidden && !pop.contains(e.target) && e.target !== openBtn && !e.target.closest?.(".b4b-day-picker")) setOpen(false); }, true);
  const barMain = make("div", { cls: "lf-bar-main" });
  aside.append(barMain, chips, pop);
  const controls = {};
  const group = (gid, title, body) => { const box = make("fieldset", { cls: "filter-group", testid: "lf-group-" + gid }, [make("legend", { text: title }), body]); pop.append(box); return box; };
  const labelled = (text, el) => { const l = make("label", { cls: "lf-label" }); l.append(make("span", { text }), el); return l; };

  // free text
  const q = make("input", { type: "search", testid: "lf-q" }); q.autocomplete = "off"; q.addEventListener("input", () => { values.q = q.value; changed(); });
  q.setAttribute("aria-label", t("lf.text")); q.placeholder = t("lf.text"); barMain.append(q, openBtn); controls.q = q;
  // date range (+ type when the screen has several date types)
  if (dateTypes.length) {
    const body = make("div", { cls: "lf-dates" });
    let dt = null;
    if (dateTypes.length > 1) { dt = make("select", { testid: "lf-datetype" }); for (const d of dateTypes) { const o = make("option", { text: d.label }); o.value = d.key; dt.append(o); } dt.addEventListener("change", () => { values.dateType = dt.value; changed(); }); body.append(labelled(t("lf.dateType"), dt)); }
    const from = make("input", { type: "date", testid: "lf-from" }), to = make("input", { type: "date", testid: "lf-to" });
    from.addEventListener("change", () => { values.from = from.value; changed(); }); to.addEventListener("change", () => { values.to = to.value; changed(); });
    body.append(labelled(t("lf.from"), from), labelled(t("lf.to"), to));
    group("date", t("lf.date"), body); Object.assign(controls, { dt, from, to });
  }
  // the screen's own fields
  const fieldBox = make("div", { cls: "lf-fields" });
  for (const f of fields.filter((x) => !x.serverMissing)) { // S1-371: a field the server cannot filter yet is not shown (no task numbers, no dev notes)
    let el;
    if (f.type === "select") { el = make("select", { testid: "lf-f-" + f.key }); const any = make("option", { text: t("lf.any") }); any.value = ""; el.append(any); for (const [v, label] of f.options ?? []) { const o = make("option", { text: label }); o.value = v; el.append(o); } }
    else if (f.type === "bool") { el = make("input", { type: "checkbox", testid: "lf-f-" + f.key }); }
    else { el = make("input", { type: f.type === "number" ? "number" : "text", testid: "lf-f-" + f.key }); el.autocomplete = "off"; }
    el.addEventListener(f.type === "bool" ? "change" : "input", () => { values.fields[f.key] = f.type === "bool" ? el.checked : el.value; changed(); });
    controls[f.key] = el;
    const row = labelled(f.label, el);
    if (f.type === "bool") row.classList.add("lf-check");
    fieldBox.append(row);
  }
  if (fields.length) group("fields", t("lf.fields"), fieldBox);

  // saved filters
  const saved = make("div", { cls: "lf-saved" });
  const name = make("input", { type: "text", testid: "lf-save-name" }); name.maxLength = 40; name.autocomplete = "off";
  const saveBtn = make("button", { type: "button", cls: "ghost sm", text: t("lf.save"), testid: "lf-save" });
  const savedList = make("ul", { cls: "lf-saved-list", testid: "lf-saved-list" });
  const readSaved = () => safeJson(localStorage.getItem(storeKey), []);
  const writeSaved = (list) => { try { localStorage.setItem(storeKey, JSON.stringify(list)); } catch { /* private window: saved filters just do not persist */ } };
  const drawSaved = () => {
    savedList.replaceChildren();
    for (const s of readSaved()) {
      const li = make("li", { testid: "lf-saved-item" });
      const use = make("button", { type: "button", cls: "ghost sm", text: s.name, testid: "lf-saved-use" });
      use.addEventListener("click", () => { values = { ...emptyValues(), ...s.values, fields: { ...s.values.fields } }; dropHidden(); sync(); changed(); });
      const del = make("button", { type: "button", cls: "ghost sm", text: "×", testid: "lf-saved-del" }); del.setAttribute("aria-label", t("lf.delete").replace("{name}", s.name));
      del.addEventListener("click", () => { writeSaved(readSaved().filter((x) => x.name !== s.name)); drawSaved(); });
      li.append(use, del); savedList.append(li);
    }
  };
  saveBtn.addEventListener("click", () => {
    const n = name.value.trim(); if (!n) return;
    writeSaved([...readSaved().filter((x) => x.name !== n), { name: n, values: JSON.parse(JSON.stringify(values)) }]); name.value = ""; drawSaved();
  });
  // #1589 item 7 (owner 29 Nov 22:25 TRT): saved filters, the name and Save sit behind ONE small closed control, so the open panel stays one row
  const savedBox = make("details", { cls: "lf-saved-box" });
  const savedOpen = make("summary", { text: t("lf.save"), testid: "lf-saved-open" }); savedOpen.className = "ghost sm";
  saved.append(labelled(t("lf.saveName"), name), saveBtn, savedList);
  savedBox.append(savedOpen, saved);
  savedBox.addEventListener("keydown", (e) => { if (e.key === "Escape" && savedBox.open) { e.stopPropagation(); savedBox.open = false; savedOpen.focus(); } });
  group("saved", t("lf.saved"), savedBox); drawSaved();

  // foot: count, clear-all, download
  const countLine = make("p", { cls: "lf-count", testid: "lf-count" }); countLine.setAttribute("aria-live", "polite");
  const note = make("p", { cls: "muted lf-note", testid: "lf-note" }); note.hidden = true;
  const clear = make("button", { type: "button", cls: "ghost", text: t("lf.clear"), testid: "lf-clear" });
  clear.addEventListener("click", () => { values = emptyValues(); if (dateTypes.length) values.dateType = dateTypes[0].key; sync(); changed(); });
  const dl = make("button", { type: "button", cls: "primary", text: t("lf.download"), testid: "lf-download" }); dl.hidden = !csv;
  barMain.append(countLine, make("div", { cls: "lf-actions" }, [dl, clear])); // Download (primary) first in its own group, then Clear all
  // the "list cut at 500 rows" note is user information (not a developer note): it stays visible under the bar, outside the closed popover (#1583 review)
  aside.append(note); // S1-371: no muted pagination note naming a task

  let shown = [];
  function sync() {
    q.value = values.q; if (controls.from) { controls.from.value = values.from; controls.to.value = values.to; if (controls.dt) controls.dt.value = values.dateType; }
    for (const f of fields) { const el = controls[f.key]; if (!el) continue; const v = values.fields[f.key]; if (f.type === "bool") el.checked = !!v; else el.value = v ?? ""; }
  }
  function changed() {
    const p = toParams(values, prefix); const keep = new URLSearchParams(location.search);
    for (const k of [...keep.keys()]) if (k.startsWith(prefix + ".")) keep.delete(k);
    for (const [k, v] of p) keep.set(k, v);
    try { const qs = keep.toString(); history.replaceState(null, "", location.pathname + (qs ? "?" + qs : "") + location.hash); } catch { /* sandboxed frame: the panel still works without URL state */ }
    drawChips();
    onChange?.(values);
  }
  // removable chips for every active filter (the search text stays in its box); the Filters button shows how many are on
  function drawChips() {
    chips.replaceChildren(); let n = 0;
    const add = (text, clearIt) => { n++; const c = make("button", { type: "button", cls: "filter-chip", testid: "lf-chip" }); c.append(make("span", { text }), make("span", { text: " ×" }));
      c.setAttribute("aria-label", t("lf.removeFilter").replace("{x}", text)); c.addEventListener("click", () => { clearIt(); sync(); changed(); }); chips.append(c); };
    if (values.from || values.to) add((dateTypes.find((d) => d.key === values.dateType)?.label ?? t("lf.date")) + ": " + (values.from || "…") + " – " + (values.to || "…"), () => { values.from = ""; values.to = ""; });
    for (const f of fields) { if (f.serverMissing) continue; const v = values.fields[f.key]; if (v === undefined || v === "" || v === false || v === null) continue;
      const shown = f.type === "select" ? (f.options ?? []).find(([k]) => k === v)?.[1] ?? v : f.type === "bool" ? "✓" : v;
      add(f.label + ": " + shown, () => { delete values.fields[f.key]; }); }
    chips.hidden = !n; openBtn.textContent = t("lf.title") + (n ? " (" + n + ")" : "");
  }
  // the screen hands the full rows once; the panel filters, counts and keeps the filtered rows for download
  function apply(rows) {
    const over = rows.length > CLIENT_LIMIT;
    note.hidden = !over; note.textContent = over ? t("lf.overLimit").replace("{n}", CLIENT_LIMIT) : "";
    shown = over ? rows : applyFilter(rows, values, { fields, dateTypes, search });
    countLine.textContent = t("lf.count").replace("{n}", shown.length).replace("{total}", rows.length);
    return shown;
  }
  dl.addEventListener("click", () => { if (csv) downloadCsv(csv.name ?? id + ".csv", toCsv(shown, csv.columns)); });
  sync(); drawChips();
  return { el: aside, apply, get values() { return values; }, get shown() { return shown; }, isActive: () => isActive(values) };
}

// For screens that keep their OWN server-side filter bar (the transfer and tour boards, #1207 E decision (a)): only the missing S1-111 / S1-115 pieces.
// Saved filters (the bar's values under a name, per user and screen), clear-all, and Download of the rows the board shows now.
// read() returns the bar's values (a plain object), apply(values) puts them back and reloads, reset() clears the bar; rows() are the rows on screen.
export function boardTools({ id, userId = "me", read, apply, reset, rows, csv }) {
  const storeKey = `b4b-board-filters:${userId}:${id}`;
  const box = make("div", { cls: "lf-board-tools", testid: "bt-" + id });
  const name = make("input", { type: "text", testid: "bt-name" }); name.maxLength = 40; name.autocomplete = "off"; name.setAttribute("aria-label", t("lf.saveName"));
  const save = make("button", { type: "button", cls: "ghost sm", text: t("lf.save"), testid: "bt-save" });
  const clear = make("button", { type: "button", cls: "ghost sm", text: t("lf.clear"), testid: "bt-clear" });
  const dl = make("button", { type: "button", cls: "ghost sm", text: t("lf.download"), testid: "bt-download" });
  const list = make("ul", { cls: "lf-saved-list", testid: "bt-saved-list" });
  const readSaved = () => safeJson(localStorage.getItem(storeKey), []);
  const writeSaved = (l) => { try { localStorage.setItem(storeKey, JSON.stringify(l)); } catch { /* private window: saved filters do not persist */ } };
  const draw = () => {
    list.replaceChildren();
    for (const sv of readSaved()) {
      const li = make("li", { testid: "bt-saved-item" });
      const use = make("button", { type: "button", cls: "ghost sm", text: sv.name, testid: "bt-saved-use" }); use.addEventListener("click", () => apply(sv.values));
      const del = make("button", { type: "button", cls: "ghost sm", text: "×", testid: "bt-saved-del" }); del.setAttribute("aria-label", t("lf.delete").replace("{name}", sv.name));
      del.addEventListener("click", () => { writeSaved(readSaved().filter((x) => x.name !== sv.name)); draw(); });
      li.append(use, del); list.append(li);
    }
  };
  save.addEventListener("click", () => { const n = name.value.trim(); if (!n) return; writeSaved([...readSaved().filter((x) => x.name !== n), { name: n, values: read() }]); name.value = ""; draw(); });
  clear.addEventListener("click", () => reset());
  dl.addEventListener("click", () => downloadCsv(csv.name ?? id + ".csv", toCsv(rows(), csv.columns)));
  box.append(name, save, clear, dl, list); draw();
  return box;
}
