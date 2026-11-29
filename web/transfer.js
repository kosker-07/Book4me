// UI-TRF-1 (#905): transfers in V1 (spec S1.23, S1.27 §1). Contract loading (form-less: Excel upload + preview + confirm), search tab + booking,
// flight info on the booking. Endpoints are those of feature/trf-sale-1 (not on the base yet): when a call fails, the screen says so and nothing is invented.
import { t } from "./i18n.js";

const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = String(text); if (cls) n.className = cls; return n; };
const field = (label, control) => { const l = make("label"); l.append(make("span", label), control); return l; };
const input = (name, type = "text", testid) => { const i = make("input"); i.name = name; i.type = type; if (testid) i.dataset.testid = testid; return i; };
const money = (minor, currency) => {
  try { const f = new Intl.NumberFormat(undefined, { style: "currency", currency }); return f.format(Number(minor) / 10 ** f.resolvedOptions().maximumFractionDigits); } catch { return String(minor) + " " + currency; }
};
const amount = (value, currency) => { try { return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(Number(value)); } catch { return value + " " + currency; } };
const fail = (error) => (error?.code || error?.message || "ERROR");
// #1059 REJ-FIX (flight time zone): the contract (feature/trf-sale-1, transfer_bookings.flight_at timestamptz; TRF_CANCEL_CASES G10) anchors every
// transfer time to Europe/Istanbul, so the wall time the agent types is Istanbul time (+03:00, no DST since 2016) whatever the browser's zone,
// and a stored time is shown in Istanbul time too. The date and the time are two fields (no datetime-local popup, S1-349).
export const AIRPORT_TZ = "Europe/Istanbul";
export const wallTimeIso = (date, time) => (/^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{2}:\d{2}$/.test(time) ? `${date}T${time}:00+03:00` : null);
export function wallTime(iso) {
  const d = new Date(iso); if (!iso || Number.isNaN(d.getTime())) return "";
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: AIRPORT_TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.day}.${p.month}.${p.year} ${p.hour === "24" ? "00" : p.hour}:${p.minute}`;
}
function timeInput(name, testid) { const i = input(name, "text", testid); i.inputMode = "numeric"; i.placeholder = "HH:MM"; i.pattern = "[0-2][0-9]:[0-5][0-9]"; i.maxLength = 5; i.autocomplete = "off"; return i; }
// #1059 REJ-FIX (S1-115 file safety): a cell that starts like a formula (= + - @, tab, CR) is written with a leading apostrophe
export const csvSafe = (v) => { const s = String(v ?? ""); return /^[=+\-@\t\r]/.test(s) ? "'" + s : s; };

// Download control for lists (CSV built in the page: no server call, no new dependency)
export function csvButton(rows, header, filename) {
  const b = make("button", t("trf.download"), "ghost sm"); b.type = "button"; b.dataset.testid = "trf-download";
  b.addEventListener("click", () => {
    const esc = (v) => '"' + csvSafe(v).replace(/"/g, '""') + '"';
    const text = [header, ...rows].map((r) => r.map(esc).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob(["﻿" + text], { type: "text/csv" }));
    const a = make("a"); a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  return b;
}

// ---- 1. Contract loading (Product & Contracts / My Products) ----
async function upload(file) {
  const res = await fetch("/api/transfers/import/preview", { method: "POST", body: file, cache: "no-store", credentials: "same-origin",
    headers: { "Content-Type": "application/octet-stream", "X-Requested-With": "bed4book", "X-File-Name": encodeURIComponent(file.name).slice(0, 200) } });
  let data = {}; try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) { const e = new Error(data.error || "HTTP_" + res.status); e.code = data.error || "HTTP_" + res.status; e.skipped = data.skipped; throw e; }
  return data;
}

export async function transferContracts({ view, api, message }) {
  const page = make("section", undefined, "trf-page"); page.dataset.testid = "transfer-contracts";
  page.append(make("p", t("trf.load.lead"), "crm-note"));
  const file = input("file", "file", "trf-file"); file.accept = ".xlsx";
  const go = make("button", t("trf.load.preview"), "primary"); go.type = "button"; go.dataset.testid = "trf-preview"; go.disabled = true;
  file.addEventListener("change", () => { go.disabled = !file.files?.length; });
  const result = make("div"); result.dataset.testid = "trf-preview-result";
  const history = make("section", undefined, "trf-history"); history.dataset.testid = "trf-imports";
  page.append(field(t("trf.load.file"), file), go, result, history);
  view().append(page);

  const skippedList = (skipped = []) => {
    if (!skipped.length) return null;
    const box = make("div", undefined, "trf-skipped"); box.dataset.testid = "trf-skipped";
    box.append(make("h3", t("trf.load.skipped") + " (" + skipped.length + ")"));
    const ul = make("ul"); for (const s of skipped) ul.append(make("li", [s.sheet, s.row ? t("trf.load.row") + " " + s.row : "", s.code].filter(Boolean).join(" · ")));
    box.append(ul); return box;
  };
  async function loadHistory() {
    try {
      const data = await api("/api/transfers/imports");
      history.replaceChildren(make("h3", t("trf.load.history")));
      const items = data.items ?? [];
      if (!items.length) { history.append(make("p", t("trf.load.noHistory"), "crm-note")); return; }
      // #1059 REJ-FIX (S1-323): compact table with search (file name), status filter and 25-row paging; Download = the rows that match
      const PAGE = 25; let page = 0;
      const q = input("q", "search", "trf-imports-q"); q.placeholder = t("trf.load.search");
      const status = make("select"); status.dataset.testid = "trf-imports-status"; status.append(new Option(t("trf.load.allStatus"), ""));
      for (const v of [...new Set(items.map((i) => i.status).filter(Boolean))]) status.append(new Option(v, v));
      const bar = make("div", undefined, "trf-imports-bar"); bar.append(field(t("trf.load.search"), q), field(t("trf.load.col.status"), status));
      const table = make("table", undefined, "list compact"); table.dataset.testid = "trf-imports-table"; const head = make("tr");
      for (const k of ["file", "status", "date"]) head.append(make("th", t("trf.load.col." + k)));
      const pager = make("div", undefined, "trf-pager"); pager.dataset.testid = "trf-imports-pager";
      const count = make("p", "", "muted small"); count.dataset.testid = "trf-imports-count";
      const matching = () => items.filter((i) => String(i.file_name ?? "").toLocaleLowerCase().includes(q.value.trim().toLocaleLowerCase()) && (!status.value || i.status === status.value));
      let dl = null;
      const draw = () => {
        const rows = matching(); const pages = Math.max(1, Math.ceil(rows.length / PAGE)); page = Math.min(page, pages - 1);
        table.replaceChildren(head);
        for (const i of rows.slice(page * PAGE, (page + 1) * PAGE)) { const tr = make("tr"); tr.dataset.testid = "trf-imports-row"; tr.append(make("td", i.file_name), make("td", i.status), make("td", String(i.created_at ?? "").slice(0, 10))); table.append(tr); }
        count.textContent = t("trf.load.count").replace("{n}", rows.length).replace("{total}", items.length);
        pager.replaceChildren();
        const prev = make("button", t("trf.prev"), "ghost sm"); prev.type = "button"; prev.dataset.testid = "trf-imports-prev"; prev.disabled = page === 0; prev.addEventListener("click", () => { page--; draw(); });
        const next = make("button", t("trf.next"), "ghost sm"); next.type = "button"; next.dataset.testid = "trf-imports-next"; next.disabled = page >= pages - 1; next.addEventListener("click", () => { page++; draw(); });
        pager.append(prev, make("span", t("trf.page").replace("{n}", page + 1).replace("{total}", pages), "muted small"), next); pager.hidden = pages < 2;
        const fresh = csvButton(rows.map((i) => [i.file_name, i.status, String(i.created_at ?? "").slice(0, 10)]), ["file", "status", "date"], "transfer-imports.csv");
        if (dl) dl.replaceWith(fresh); dl = fresh;
      };
      q.addEventListener("input", () => { page = 0; draw(); }); status.addEventListener("change", () => { page = 0; draw(); });
      draw();
      const scroll = make("div", undefined, "scroll"); scroll.append(table); history.append(bar, count, scroll, pager, dl);
    } catch { history.replaceChildren(make("p", t("trf.notConnected"), "crm-note")); }
  }
  go.addEventListener("click", async () => {
    message(""); result.replaceChildren();
    try {
      const data = await upload(file.files[0]);
      const box = make("div"); box.append(make("h3", t("trf.load.found").replace("{n}", data.contracts?.length ?? 0)));
      for (const c of data.contracts ?? []) {
        const card = make("article", undefined, "card"); card.dataset.testid = "trf-contract";
        card.append(make("h4", c.currency + " · " + c.productCount + " " + t("trf.load.products") + " · " + (c.validFrom ?? "") + " – " + (c.validTo ?? "")));
        const table = make("table", undefined, "list"); const head = make("tr");
        for (const k of ["from", "to", "vehicle", "capacity", "price"]) head.append(make("th", t("trf.col." + k)));
        table.append(head);
        for (const p of c.products ?? []) { const tr = make("tr"); tr.append(make("td", p.from), make("td", p.to), make("td", p.vehicleType), make("td", p.capacity), make("td", money(p.priceMinor, c.currency))); table.append(tr); }
        const scroll = make("div", undefined, "scroll"); scroll.append(table); card.append(scroll); box.append(card);
      }
      const skipped = skippedList(data.skipped); if (skipped) box.append(skipped);
      // S1-202: the cancellation type is the uploader's choice
      const type = make("select"); type.dataset.testid = "trf-cancellation";
      for (const v of ["cancellable", "partially_cancellable", "no_show"]) { const o = make("option", t("trf.cancel." + v)); o.value = v; type.append(o); }
      const confirm = make("button", t("trf.load.confirm"), "primary"); confirm.type = "button"; confirm.dataset.testid = "trf-confirm";
      confirm.addEventListener("click", async () => {
        try { await api("/api/transfers/import/" + encodeURIComponent(data.importId) + "/confirm", { method: "POST", body: { cancellationType: type.value } });
          result.replaceChildren(make("p", t("trf.load.done"), "crm-note")); file.value = ""; go.disabled = true; loadHistory(); }
        catch (error) { message(t("trf.error." + fail(error)) === "trf.error." + fail(error) ? t("trf.error.generic") : t("trf.error." + fail(error))); }
      });
      box.append(field(t("trf.load.cancelType"), type), confirm);
      result.append(box);
    } catch (error) {
      const code = fail(error); const key = "trf.error." + code;
      message(t(key) === key ? t("trf.error.generic") : t(key));
      const skipped = skippedList(error.skipped); if (skipped) result.append(skipped);
    }
  });
  loadHistory();
}

// ---- 2. Search tab + 3. booking ----
export function transferSearchPanel({ api, message, openBooking }) {
  const panel = make("section", undefined, "compact-product-panel hidden"); panel.id = "product-transfer";
  const form = make("form", undefined, "compact-product-form pkg-form"); form.setAttribute("aria-label", t("trf.search.aria")); form.dataset.testid = "transfer-search";
  const pickup = input("pickup", "text", "trf-pickup"), dropoff = input("dropoff", "text", "trf-dropoff"), date = input("date", "date", "trf-date");
  const adults = input("adults", "number", "trf-adults"), children = input("children", "number"), infants = input("infants", "number");
  adults.min = "1"; adults.value = "2"; children.min = "0"; children.value = "0"; infants.min = "0"; infants.value = "0";
  for (const i of [pickup, dropoff, date, adults]) i.required = true;
  const submit = make("button", t("trf.search.go"), "primary"); submit.type = "submit"; submit.dataset.testid = "trf-search-go";
  form.append(field(t("trf.search.pickup"), pickup), field(t("trf.search.dropoff"), dropoff), field(t("trf.search.date"), date),
    field(t("trf.search.adults"), adults), field(t("trf.search.children"), children), field(t("trf.search.infants"), infants), submit);
  const out = make("div", undefined, "trf-results"); out.dataset.testid = "trf-results";
  panel.append(form, out);
  const pax = () => ({ adults: Number(adults.value), children: Number(children.value), infants: Number(infants.value) });

  form.addEventListener("submit", async (event) => {
    event.preventDefault(); message(""); out.replaceChildren();
    try {
      const data = await api("/api/transfer/search", { method: "POST", body: { from: pickup.value.trim(), to: dropoff.value.trim(), date: date.value, pax: pax() } });
      const offers = data.offers ?? [];
      if (!offers.length) { out.append(make("p", t("trf.search.none"), "crm-note")); return; }
      // #1207 C: filter panel like the hotels one, built only from the values of this response (type, vehicle, price, cancellation)
      const slot = make("div", undefined, "trf-booking"); slot.dataset.testid = "trf-booking";
      const results = make("div"); results.dataset.testid = "trf-offer-list";
      const distinct = (key) => [...new Set(offers.map((o) => o[key]).filter((v) => v !== undefined && v !== null && v !== ""))];
      const bar = make("form", undefined, "trf-filters pkg-form"); bar.dataset.testid = "trf-filters"; bar.addEventListener("submit", (e) => e.preventDefault());
      const choice = (testid, label, key, labelOf) => { const sel = make("select"); sel.dataset.testid = testid; const all = make("option", t("trf.filter.all")); all.value = ""; sel.append(all); for (const v of distinct(key)) { const o = make("option", labelOf(v)); o.value = String(v); sel.append(o); } bar.append(field(label, sel)); return sel; };
      const tr_ = (prefix, v) => (t(prefix + v) === prefix + v ? String(v) : t(prefix + v));
      const typeSel = choice("trf-filter-class", t("trf.col.class"), "serviceClass", (v) => tr_("trf.class.", v));
      const vehicleSel = choice("trf-filter-vehicle", t("trf.col.vehicle"), "vehicleType", (v) => String(v));
      const maxPrice = input("maxPrice", "number", "trf-filter-price"); maxPrice.min = "0"; maxPrice.step = "any"; bar.append(field(t("trf.filter.maxPrice"), maxPrice));
      const cancelSel = choice("trf-filter-cancel", t("trf.col.cancellation"), "cancellationType", (v) => tr_("trf.cancel.", v));
      const count = make("p", undefined, "crm-note"); count.dataset.testid = "trf-filter-count"; count.setAttribute("role", "status");
      const clear = make("button", t("trf.filter.clear"), "ghost sm"); clear.type = "button"; clear.dataset.testid = "trf-filter-clear"; bar.append(clear);
      const draw = () => {
        const list = offers.filter((o) => (!typeSel.value || String(o.serviceClass) === typeSel.value) && (!vehicleSel.value || String(o.vehicleType) === vehicleSel.value)
          && (maxPrice.value === "" || Number(o.total) <= Number(maxPrice.value)) && (!cancelSel.value || String(o.cancellationType) === cancelSel.value));
        count.textContent = t("trf.filter.count").replace("{n}", list.length).replace("{total}", offers.length);
        results.replaceChildren();
        if (!list.length) { results.append(make("p", t("trf.filter.none"), "crm-note")); return; }
        const table = make("table", undefined, "list"); const head = make("tr");
        for (const k of ["vehicle", "capacity", "class", "price", "cancellation", ""]) head.append(make("th", k ? t("trf.col." + k) : ""));
        table.append(head);
        for (const o of list) {
          const tr = make("tr"); tr.dataset.testid = "trf-offer";
          const book = make("button", t("trf.book"), "ghost sm"); book.type = "button"; book.dataset.testid = "trf-book";
          book.addEventListener("click", () => bookingForm(o));
          const cell = make("td"); cell.append(book);
          tr.append(make("td", o.vehicleType), make("td", o.capacity), make("td", tr_("trf.class.", o.serviceClass)),
            make("td", amount(o.total, o.currency)), make("td", tr_("trf.cancel.", o.cancellationType)), cell);
          table.append(tr);
        }
        const scroll = make("div", undefined, "scroll"); scroll.append(table);
        results.append(scroll, csvButton(list.map((o) => [o.from, o.to, o.vehicleType, o.capacity, o.serviceClass, o.total, o.currency]), ["from", "to", "vehicle", "capacity", "class", "total", "currency"], "transfer-offers.csv"));
      };
      for (const c of [typeSel, vehicleSel, cancelSel, maxPrice]) c.addEventListener("input", draw);
      clear.addEventListener("click", () => { typeSel.value = ""; vehicleSel.value = ""; cancelSel.value = ""; maxPrice.value = ""; draw(); });
      out.append(bar, count, results, slot); draw();
    } catch (error) { const key = "trf.error." + fail(error); message(t(key) === key ? t("trf.error.generic") : t(key)); out.append(make("p", t("trf.notConnected"), "crm-note")); }
  });

  function bookingForm(offer) {
    const box = out.querySelector(".trf-booking"); box.replaceChildren(make("h3", t("trf.booking.title")));
    const f = make("form", undefined, "pkg-form"); f.dataset.testid = "trf-booking-form";
    const first = input("firstName"), last = input("lastName"), email = input("email", "email"), phone = input("phone", "tel");
    const direction = make("select"); for (const v of ["arrival", "departure", "transfer"]) { const o = make("option", t("trf.dir." + v)); o.value = v; direction.append(o); }
    const flightNo = input("flightNo", "text", "trf-flight-number"), flightDate = input("flightDate", "date", "trf-flight-date"), flightTime = timeInput("flightTime", "trf-flight-time");
    const hint = make("p", t("trf.booking.flightLater"), "crm-note"); hint.dataset.testid = "trf-flight-later";
    // ux guideline "inline error connected to the field": the pair error sits under the flight fields and is announced
    const pairError = make("p", "", "crm-note"); pairError.id = "trf-flight-error"; pairError.setAttribute("role", "alert"); pairError.dataset.testid = "trf-flight-error";
    for (const c of [flightNo, flightDate, flightTime]) c.setAttribute("aria-describedby", "trf-flight-error");
    const send = make("button", t("trf.booking.confirm"), "primary"); send.type = "submit"; send.dataset.testid = "trf-booking-send";
    f.append(field(t("trf.booking.first"), first), field(t("trf.booking.last"), last), field(t("trf.booking.email"), email), field(t("trf.booking.phone"), phone),
      field(t("trf.booking.direction"), direction), field(t("trf.booking.flightNo"), flightNo), field(t("trf.booking.flightDate"), flightDate), field(t("trf.booking.flightTime"), flightTime), pairError, hint, send);
    const key = crypto.randomUUID();
    f.addEventListener("submit", async (event) => {
      event.preventDefault(); message("");
      pairError.textContent = "";
      const flightAt = wallTimeIso(flightDate.value, flightTime.value.trim());
      if (Boolean(flightNo.value.trim()) !== Boolean(flightAt) || (!flightAt && (flightDate.value || flightTime.value.trim()))) { pairError.textContent = t("trf.error.FLIGHT_PAIR_REQUIRED"); message(t("trf.error.FLIGHT_PAIR_REQUIRED")); return; }
      const body = { quoteId: offer.quoteId, pax: pax(), direction: direction.value, guest: { firstName: first.value.trim(), lastName: last.value.trim(), email: email.value.trim(), phone: phone.value.trim() } };
      if (flightNo.value.trim()) body.flight = { number: flightNo.value.trim(), at: flightAt }; // airport-local wall time (Istanbul), never the browser zone
      send.disabled = true;
      try {
        const r = await api("/api/transfer/bookings", { method: "POST", headers: { "Idempotency-Key": key }, body });
        box.replaceChildren(make("h3", t("trf.booking.done")));
        const info = make("div", undefined, "card"); info.dataset.testid = "trf-confirmation";
        info.append(make("p", t("trf.booking.no") + ": " + r.bookingNo), make("p", amount(r.total, r.currency)),
          make("p", r.transfer?.flightNumber ? t("trf.flight.set") + ": " + r.transfer.flightNumber : t("trf.flight.missing"), r.transfer?.flightNumber ? "" : "crm-badge"));
        const open = make("button", t("trf.booking.open"), "ghost"); open.type = "button"; open.dataset.testid = "trf-open-booking";
        open.addEventListener("click", () => openBooking(r.id)); info.append(open); box.append(info);
      } catch (error) { send.disabled = false; const k = "trf.error." + fail(error); message(t(k) === k ? t("trf.error.generic") : t(k)); }
    });
    box.append(f);
  }
  return panel;
}

// ---- 4. Flight info on the booking detail ----
export function transferFlightCard({ booking, api, message, reload }) {
  const flight = booking.transfer ?? {};
  const has = Boolean(flight.flightNumber ?? booking.flight_number);
  const card = make("article", undefined, "card"); card.dataset.testid = "trf-flight-card";
  card.append(make("h2", t("trf.flight.title")));
  if (!has) { const badge = make("p", t("trf.flight.missing"), "crm-badge"); badge.dataset.testid = "trf-flight-missing"; card.append(badge); }
  else { const shown = make("p", (flight.flightNumber ?? booking.flight_number) + " · " + wallTime(flight.flightAt ?? booking.flight_at)); shown.dataset.testid = "trf-flight-shown"; card.append(shown); }
  const f = make("form", undefined, "pkg-form");
  const no = input("flightNumber", "text", "trf-edit-number"), atDate = input("flightDate", "date", "trf-edit-date"), atTime = timeInput("flightTime", "trf-edit-time");
  no.required = atDate.required = atTime.required = true;
  const save = make("button", t(has ? "trf.flight.change" : "trf.flight.add"), "primary"); save.type = "submit"; save.dataset.testid = "trf-flight-save";
  f.append(field(t("trf.booking.flightNo"), no), field(t("trf.booking.flightDate"), atDate), field(t("trf.booking.flightTime"), atTime), save);
  f.addEventListener("submit", async (event) => {
    event.preventDefault(); message("");
    const flightAt = wallTimeIso(atDate.value, atTime.value.trim());
    if (!flightAt) { message(t("trf.error.FLIGHT_TIME")); return; }
    try { await api("/api/transfer/bookings/" + encodeURIComponent(booking.id) + "/flight", { method: "PATCH", body: { flightNumber: no.value.trim(), flightAt } }); reload(); }
    catch (error) { const k = "trf.error." + fail(error); message(t(k) === k ? t("trf.error.generic") : t(k)); }
  });
  card.append(f); return card;
}
