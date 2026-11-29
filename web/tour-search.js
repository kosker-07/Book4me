// UI-TOUR-1 part 2 (#1191, spec S1.29 §2-§3, S1-303..S1-307, S1-311): the "Turlar" search tab. Built on the REAL routes of PR #1221 (feature/tour-1, server/tour-sale-routes.ts), modelled on the transfer twin (#1059):
//   POST /api/agency/tours/search  { date, region?, hotelId?, language?, adults, childAges[], infants } -> { results: [{ tourId, departureId, date, name, region, kind, durationMinutes, languages, startTime, included, excluded,
//        minPax, maxPax, specialOffer, capacity, seatsLeft, pickupPoints:[{hotelId,region,time}], cancellation:[{daysBefore,feePercent}], currency, price:{net,platformMargin,buyerMarkup,total,totalFormatted}, quoteId }] }
//   POST /api/agency/tour-bookings  (Idempotency-Key) { quoteId, guest:{firstName,lastName,email?,phone?,nationality?}, operationNote?, parentBookingId?, language?, pickup?:{hotelId?,region?} }
//        -> 201 { bookingId, bookingNo, status: pending|awaiting_credit_approval, total, currency, fee }
// The buyer is a sub-agency (the route answers 403 to any other role): then the tab says so and stays muted. The result shows ONLY the sale total: net, platform margin and buyer markup amounts are in the response but are
// never shown here (a sub-agency must not see the chain). "Special Offer" is the API flag only. A customer markup % is not in the response: the existing markup field of the tab stays as it is (S1.24b "where present").
// The "voucher preview" is a summary of what the booking will carry, built from the offer and the guest form before the confirm; it is not a server voucher.
import { t } from "./i18n.js";
import { countryPicker } from "./country-picker.js";
import { specialOfferSeal } from "./seal.js";
import { tourFilterPanel } from "./tours.js";

const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = String(text); if (cls) n.className = cls; return n; };
const tid = (n, id) => { n.dataset.testid = id; return n; };
const field = (label, control) => { const l = make("label"); l.append(make("span", label), control); return l; };
const input = (name, type = "text", testid) => { const i = make("input"); i.name = name; i.type = type; if (testid) i.dataset.testid = testid; return i; };
const code = (e) => e?.code || e?.error || e?.message || "ERROR";
const tr = (key, fallback) => { const v = t(key); return v === key ? fallback : v; };
const errorText = (e) => tr("tsr.error." + code(e), t("tsr.error.generic"));
// crypto.randomUUID exists only in a secure context (https / localhost); the idempotency key needs a random id everywhere
const uuid = () => (typeof crypto.randomUUID === "function" ? crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => { const r = crypto.getRandomValues(new Uint8Array(1))[0] & 15; return (c === "x" ? r : (r & 3) | 8).toString(16); }));
const hm = (m) => (m >= 60 ? Math.floor(m / 60) + " h" + (m % 60 ? " " + (m % 60) + " min" : "") : m + " min");

export function attachTourSearch({ panel, api, message, openBooking }) {
  const form = panel.querySelector("form.compact-product-form");
  if (!form) return;
  const results = panel.querySelector(".compact-product-results");
  const disabledFilters = panel.querySelector('[data-testid="tour-filters"]');
  form.dataset.testid = "tour-search";
  const val = (name) => form.querySelector(`[name="tours-${name}"]`);
  // UI-S130-1 (#1541, lead 29 Nov): the tour language is a search field (the API takes `language`); one select, language names in the screen language
  if (!val("language")) {
    const names = (() => { try { return new Intl.DisplayNames([document.documentElement.lang || "en"], { type: "language" }); } catch { return null; } })();
    const select = make("select"); select.name = "tours-language"; select.dataset.testid = "tsr-search-language";
    const any = make("option", t("tsr.languageAny")); any.value = ""; select.append(any);
    for (const code of ["en", "tr", "de", "ru", "ar", "fr"]) { const o = make("option", names?.of(code) ?? code.toUpperCase()); o.value = code; o.lang = code; select.append(o); }
    const submit = form.querySelector('button[type="submit"]');
    const wrap = field(t("tsr.language"), select);
    if (submit) submit.before(wrap); else form.append(wrap);
  }

  form.addEventListener("submit", async () => { // runs after the compact panel's own "not connected" text, and replaces it
    message("");
    const adults = Number(val("guests")?.value) || 0, kids = Number(val("children")?.value) || 0;
    const childAges = []; for (let i = 0; i < kids; i++) childAges.push(Number(form.querySelector(`[name="tours-child-age-${i}"]`)?.value));
    const body = { date: val("date")?.value ?? "", region: (val("destination")?.value ?? "").trim() || undefined, language: val("language")?.value || undefined, adults, childAges, infants: 0 };
    results.replaceChildren(make("p", t("aip.loading"), "crm-note"));
    let data;
    try { data = await api("/api/agency/tours/search", { method: "POST", body }); }
    catch (e) {
      const muted = [403, 404].includes(e?.status) && code(e) !== "TOUR_NOT_ENABLED";
      results.replaceChildren(tid(make("p", muted ? t("tsr.notAvailable") : errorText(e), "crm-note"), "tsr-muted")); if (!muted) message(errorText(e)); return;
    }
    const offers = data.results ?? [];
    if (!offers.length) { results.replaceChildren(tid(make("p", t("tsr.none"), "crm-note"), "tsr-none")); return; }
    // live filters from the values of this response (replace the disabled ones)
    const distinct = (f) => [...new Set(offers.flatMap(f).filter((v) => v !== undefined && v !== null && v !== ""))];
    const bar = tid(make("form", undefined, "tour-filters pkg-form"), "tsr-filters"); bar.addEventListener("submit", (e) => e.preventDefault());
    const choice = (testid, label, values, labelOf = String) => { const sel = tid(make("select"), testid); const all = make("option", t("trf.filter.all")); all.value = ""; sel.append(all); for (const v of values) { const o = make("option", labelOf(v)); o.value = String(v); sel.append(o); } bar.append(field(label, sel)); return sel; };
    const langSel = choice("tsr-filter-language", t("tour.filter.language"), distinct((o) => o.languages ?? []));
    const regionSel = choice("tsr-filter-region", t("tour.filter.region"), distinct((o) => [o.region]));
    const durSel = choice("tsr-filter-duration", t("tour.filter.duration"), distinct((o) => [o.durationMinutes]).sort((a, b) => a - b), (v) => hm(v));
    const maxPrice = tid(input("maxPrice", "number"), "tsr-filter-price"); maxPrice.min = "0"; maxPrice.step = "any"; bar.append(field(t("trf.filter.maxPrice"), maxPrice));
    const cancelSel = choice("tsr-filter-cancel", t("trf.col.cancellation"), ["free", "fee"], (v) => t("tsr.cancel." + v));
    const clear = tid(make("button", t("trf.filter.clear"), "ghost sm"), "tsr-filter-clear"); clear.type = "button"; bar.append(clear);
    const count = tid(make("p", undefined, "crm-note"), "tsr-count"); count.setAttribute("role", "status");
    const list = tid(make("div", undefined, "tsr-list"), "tsr-list"); const slot = tid(make("div", undefined, "tsr-booking"), "tsr-booking");
    const freeCancel = (o) => (o.cancellation ?? []).some((c) => Number(c.feePercent) === 0);
    const draw = () => {
      const shown = offers.filter((o) => (!langSel.value || (o.languages ?? []).includes(langSel.value)) && (!regionSel.value || o.region === regionSel.value) && (!durSel.value || String(o.durationMinutes) === durSel.value)
        && (maxPrice.value === "" || Number(o.price.total) / 100 <= Number(maxPrice.value)) && (!cancelSel.value || (cancelSel.value === "free") === freeCancel(o)));
      count.textContent = t("trf.filter.count").replace("{n}", shown.length).replace("{total}", offers.length);
      list.replaceChildren(); if (!shown.length) { list.append(make("p", t("trf.filter.none"), "crm-note")); return; }
      for (const o of shown) list.append(card(o));
    };
    for (const c of [langSel, regionSel, durSel, cancelSel, maxPrice]) c.addEventListener("input", draw);
    clear.addEventListener("click", () => { for (const c of [langSel, regionSel, durSel, cancelSel]) c.value = ""; maxPrice.value = ""; draw(); });
    disabledFilters?.remove();
    results.replaceChildren(bar, count, list, slot); draw();

    function card(o) {
      const el = tid(make("article", undefined, "card tsr-offer"), "tsr-offer");
      const seal = specialOfferSeal(o); // the API flag only
      const head = make("h4", o.name); if (seal) head.append(" ", seal); el.append(head);
      el.append(make("p", [o.region, o.date + (o.startTime ? " " + o.startTime : ""), hm(o.durationMinutes), (o.languages ?? []).join(", ")].filter(Boolean).join(" · "), "crm-note"));
      const seats = tid(make("p", t("tsr.seatsLeft").replace("{n}", o.seatsLeft).replace("{cap}", o.capacity), o.seatsLeft <= 3 ? "crm-badge" : ""), "tsr-seats"); el.append(seats);
      const pk = tid(make("ul", undefined, "tro-pickups"), "tsr-pickups"); for (const p of o.pickupPoints ?? []) pk.append(make("li", `${p.region || t("tsr.hotelPickup")} · ${p.time}`)); if (!(o.pickupPoints ?? []).length) pk.append(make("li", t("tro.noPickups"), "muted")); el.append(make("strong", t("tsr.pickups")), pk);
      if (o.included) el.append(make("p", t("tsr.included") + ": " + o.included, "small"));
      if (o.excluded) el.append(make("p", t("tsr.excluded") + ": " + o.excluded, "small muted"));
      el.append(tid(make("p", (o.cancellation ?? []).length ? o.cancellation.map((c) => t("tsr.cancelTerm").replace("{pct}", c.feePercent).replace("{days}", c.daysBefore)).join(" · ") : t("tsr.noCancelTerms"), "small muted"), "tsr-cancel"));
      el.append(tid(make("p", o.price.totalFormatted + " " + o.currency, "tsr-price"), "tsr-price")); // the sale total only: no net, margin or markup amounts
      const book = tid(make("button", t("tsr.book"), "primary sm"), "tsr-book"); book.type = "button"; book.addEventListener("click", () => bookingForm(o)); el.append(book);
      return el;
    }
    function bookingForm(o) {
      slot.replaceChildren(make("h3", t("tsr.bookingTitle")));
      const f = tid(make("form", undefined, "pkg-form"), "tsr-booking-form");
      const first = tid(input("firstName", "text", "tsr-first"), "tsr-first"), last = tid(input("lastName", "text", "tsr-last"), "tsr-last"), email = input("email", "email", "tsr-email"), phone = input("phone", "tel"), nat = countryPicker({ label: t("tsr.nationality"), name: "nationality", value: "", testid: "tsr-nationality" }); // #1589 item 4: the country list (optional, ISO-2 sent)
      first.required = last.required = true;
      const pickup = tid(make("select"), "tsr-pickup"); const none = make("option", t("tsr.pickupAuto")); none.value = ""; pickup.append(none); (o.pickupPoints ?? []).forEach((p, i) => { const opt = make("option", `${p.region || t("tsr.hotelPickup")} · ${p.time}`); opt.value = String(i); pickup.append(opt); });
      const lang = tid(make("select"), "tsr-language"); for (const l of o.languages ?? []) { const opt = make("option", l); opt.value = l; lang.append(opt); }
      const note = input("operationNote"); note.maxLength = 1000;
      const parent = tid(input("parentBookingId", "text", "tsr-parent"), "tsr-parent"); parent.placeholder = t("tsr.parentHint");
      const summary = tid(make("div", undefined, "card tsr-summary"), "tsr-summary"); // "voucher preview": what the booking will carry, from the offer and this form
      const drawSummary = () => { const p = pickup.value === "" ? null : o.pickupPoints[Number(pickup.value)]; summary.replaceChildren(make("strong", t("tsr.summaryTitle")), make("p", `${o.name} · ${o.date}${o.startTime ? " " + o.startTime : ""}`), make("p", t("tsr.pickups") + ": " + (p ? `${p.region || t("tsr.hotelPickup")} · ${p.time}` : t("tsr.pickupAuto"))), make("p", (lang.value ? lang.value + " · " : "") + `${body.adults} + ${body.childAges.length}`), make("p", o.price.totalFormatted + " " + o.currency, "tsr-price"), make("p", (o.cancellation ?? []).map((c) => t("tsr.cancelTerm").replace("{pct}", c.feePercent).replace("{days}", c.daysBefore)).join(" · "), "small muted")); };
      pickup.addEventListener("input", drawSummary); lang.addEventListener("input", drawSummary); drawSummary();
      const send = tid(make("button", t("tsr.confirm"), "primary"), "tsr-send"); send.type = "submit";
      f.append(field(t("trf.booking.first"), first), field(t("trf.booking.last"), last), field(t("trf.booking.email"), email), field(t("trf.booking.phone"), phone), nat,
        field(t("tsr.pickup"), pickup), ...((o.languages ?? []).length ? [field(t("tsr.language"), lang)] : []), field(t("tsr.note"), note), field(t("tsr.parent"), parent), summary, send);
      const key = uuid();
      f.addEventListener("submit", async (event) => {
        event.preventDefault(); message(""); send.disabled = true;
        const p = pickup.value === "" ? null : o.pickupPoints[Number(pickup.value)];
        const payload = { quoteId: o.quoteId, guest: { firstName: first.value.trim(), lastName: last.value.trim(), email: email.value.trim() || undefined, phone: phone.value.trim() || undefined, nationality: nat.value || undefined } };
        if (note.value.trim()) payload.operationNote = note.value.trim(); if (parent.value.trim()) payload.parentBookingId = parent.value.trim(); if (lang.value) payload.language = lang.value;
        if (p) payload.pickup = p.hotelId ? { hotelId: p.hotelId } : { region: p.region };
        try {
          const r = await api("/api/agency/tour-bookings", { method: "POST", headers: { "Idempotency-Key": key }, body: payload });
          slot.replaceChildren(make("h3", t("tsr.done")));
          const info = tid(make("div", undefined, "card"), "tsr-confirmation");
          info.append(make("p", t("trf.booking.no") + ": " + r.bookingNo), make("p", r.total + " " + r.currency), make("p", tr("tsr.status." + r.status, r.status), r.status === "awaiting_credit_approval" ? "crm-badge" : "")); // credit approval is the server's decision
          const open = tid(make("button", t("trf.booking.open"), "ghost"), "tsr-open"); open.type = "button"; open.addEventListener("click", () => openBooking?.(r.bookingId)); info.append(open); slot.append(info);
        } catch (e) { send.disabled = false; const fields = e?.fields ? Object.values(e.fields).join(", ") : ""; message(errorText(e) + (fields ? " " + fields : "")); }
      });
      slot.append(f);
    }
  });
}
