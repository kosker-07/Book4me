// UI MARKUP-2 (#1144, S1.24b / S1-272): the customer profit % field, the customer price and the "Hide net price" switch. Sub-agency only (never DMC / operator).
// Server: feature/markup-1-customer-markup (MARKUP-1): the hotel search takes `customerMarkupPct` (0-100, two decimals) and answers `customerPrice` on every offer;
// GET/PUT /api/agency/markup-settings keep the last value per user and the agency default. The client never computes a price: it shows what the API sent.
import { t } from "./i18n.js";

const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = String(text); if (cls) n.className = cls; return n; };
export const validPct = (text) => { const s = String(text ?? "").trim(); if (s === "") return null; const v = Number(s.replace(",", ".")); return Number.isFinite(v) && v >= 0 && v <= 100 && Math.abs(v * 100 - Math.round(v * 100)) < 1e-9 ? v : NaN; };

// "Hide net price": remembered per user in this browser (no server field exists for it)
const hideKey = (userId) => "b4b-hide-net-" + (userId ?? "anon");
export function hideNetState(userId) {
  const listeners = new Set();
  const read = () => { try { return localStorage.getItem(hideKey(userId)) === "1"; } catch { return false; } };
  return { get: read, set(v) { try { localStorage.setItem(hideKey(userId), v ? "1" : "0"); } catch { /* storage blocked: the switch still works for this page */ } listeners.forEach((fn) => fn(v)); }, onChange: (fn) => listeners.add(fn) };
}

// the live field (hotel tab) and its switch; `settings()` prefills with the user's last value, else the agency default
export function markupControls({ api, hideNet, onToggle }) {
  const row = make("div", undefined, "mk-row"); row.dataset.testid = "markup-row";
  const label = make("label", undefined, "mk-field"); label.append(make("span", t("mk.field")));
  const input = make("input"); input.type = "text"; input.inputMode = "decimal"; input.name = "customerMarkupPct"; input.dataset.testid = "markup-pct"; input.autocomplete = "off"; input.placeholder = "0"; input.maxLength = 6; label.append(input);
  const err = make("span", undefined, "mk-error"); err.dataset.testid = "markup-error"; err.setAttribute("role", "alert");
  const toggle = make("label", undefined, "mk-toggle"); const box = make("input"); box.type = "checkbox"; box.dataset.testid = "hide-net"; box.checked = hideNet.get(); toggle.append(box, make("span", t("mk.hideNet")));
  box.addEventListener("change", () => { hideNet.set(box.checked); onToggle?.(box.checked); });
  input.addEventListener("input", () => { err.textContent = Number.isNaN(validPct(input.value)) ? t("mk.invalid") : ""; });
  row.append(label, toggle, err);
  api("/api/agency/markup-settings").then((s) => { if (!input.value) { const v = s?.userPct ?? s?.defaultPct; if (v !== null && v !== undefined) input.value = String(v); } }).catch(() => { /* not connected yet: the field starts empty */ });
  return { node: row, value: () => validPct(input.value), input, error: err };
}

// tabs without a live search keep the same field, disabled, with the same "soon" state
export function markupSoon() {
  const row = make("div", undefined, "mk-row mk-soon"); row.dataset.testid = "markup-soon";
  const label = make("label", undefined, "mk-field"); label.append(make("span", t("mk.field")));
  const input = make("input"); input.type = "text"; input.disabled = true; input.dataset.testid = "markup-pct-soon"; label.append(input);
  row.append(label, make("span", t("mk.soon"), "crm-note"));
  return row;
}

// the price the sub-agency sees: the customer price first; the net line only while the switch is off
export function priceLines(offer, { currency, money, hideNet }) {
  if (offer?.customerPrice === undefined || offer?.customerPrice === null) return null; // no customer price from the API: the plain net display stays
  const out = { main: money(offer.customerPrice, currency), customer: true, net: null, pct: null };
  if (!hideNet) { out.net = money(offer.total, currency); out.pct = offer.customerMarkupPct ?? null; }
  return out;
}
