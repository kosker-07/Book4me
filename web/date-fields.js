// Date fields show the day first in every language (owner 27 Nov: TR "gg.aa.yyyy", the browser's native date input follows the browser locale and ignores `lang`).
// The native <input type="date"> stays in the DOM, keeps its value (ISO yyyy-mm-dd), its events and its picker: only the text it paints is replaced by a
// formatted label in the page language. No server call, no new dependency; code that reads or sets `.value` is untouched.
import { getLanguage, t } from "./i18n.js";

const LOCALES = { tr: "tr-TR", en: "en-GB", ar: "ar-u-nu-latn", ru: "ru-RU" };
const HINTS = { tr: "gg.aa.yyyy", en: "dd/mm/yyyy", ar: "dd/mm/yyyy", ru: "дд.мм.гггг" };
export const formatDate = (iso, language = getLanguage()) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ""));
  if (!match) return "";
  const date = new Date(Date.UTC(+match[1], +match[2] - 1, +match[3]));
  return new Intl.DateTimeFormat(LOCALES[language] ?? LOCALES.en, { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).format(date).replace(/[\u200e\u200f\u061c]/g, ""); // drop the bidi marks Intl adds in Arabic
};

// UI-INV-2 (#1543 item 4, owner decision 29 Nov, S1-349): ONE date picker in the app. A native <input type="date"> becomes a text field that opens the
// bed4book calendar (single-day mode) instead of the browser's own popup. The value stays ISO yyyy-mm-dd (code and tests that read or fill .value work
// unchanged); min / max are honoured; "input" and "change" fire as before. Hotel search keeps its own range calendar (bed4bookDateRange).
const MONTH_FMT = { tr: "tr-TR", en: "en-GB", ar: "ar-u-nu-latn", ru: "ru-RU" };
let openPicker = null;
function closePicker() { if (openPicker) { openPicker.remove(); openPicker = null; } }
document.addEventListener("click", (e) => { if (openPicker && !openPicker.contains(e.target) && !e.target.closest?.("[data-date]")) closePicker(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closePicker(); });
// #1543 item 4 REJ (lead, #1562 review): a from / to pair opens ONE calendar in range mode: the first click is the start, the second the end (an end
// before the start swaps them); one field of a pair alone keeps the single-day mode. Pairs are found by name in the same form / group.
const START = /(^|[a-z_-])(from|start|begin|checkin)$/i, END = /(^|[a-z_-])(to|end|until|checkout)$/i;
const keyOf = (i) => i.name || i.dataset.testid || "";
function partnerOf(input) {
  const key = keyOf(input), isStart = START.test(key), isEnd = !isStart && END.test(key);
  if (!isStart && !isEnd) return null;
  for (let box = input.parentElement, up = 0; box && up < 5; box = box.parentElement, up++) {
    const others = [...box.querySelectorAll("input[data-date]")].filter((o) => o !== input && (isStart ? END : START).test(keyOf(o)));
    if (others.length === 1) return isStart ? { start: input, end: others[0] } : { start: others[0], end: input };
    if (others.length > 1 || box.matches("form, [role=group], section, dialog")) break;
  }
  return null;
}
const fire = (i) => { i.dispatchEvent(new Event("input", { bubbles: true })); i.dispatchEvent(new Event("change", { bubbles: true })); };
function pickDay(input) {
  closePicker();
  const range = partnerOf(input);
  let picking = range && input === range.end && range.start.value ? "end" : "start"; // range mode: which end the next click sets
  const iso = (d) => [d.getUTCFullYear(), String(d.getUTCMonth() + 1).padStart(2, "0"), String(d.getUTCDate()).padStart(2, "0")].join("-");
  const current = /^\d{4}-\d{2}-\d{2}$/.test(input.value) ? new Date(input.value + "T00:00:00Z") : new Date(Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()));
  let month = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth(), 1));
  const bounds = () => { const f = range ? (picking === "end" ? range.end : range.start) : input; return [f.getAttribute("min") || "", f.getAttribute("max") || ""]; };
  const pop = document.createElement("div"); pop.className = "b4b-calendar b4b-day-picker"; pop.setAttribute("role", "dialog"); pop.setAttribute("aria-label", t(range ? "dp.range" : "dp.day")); pop.dataset.testid = "day-picker"; if (range) pop.dataset.mode = "range";
  pop.addEventListener("click", (e) => e.stopPropagation());
  const draw = () => {
    pop.textContent = "";
    const nav = document.createElement("div"); nav.className = "b4b-calendar-nav";
    const prev = document.createElement("button"); prev.type = "button"; prev.textContent = "‹"; prev.setAttribute("aria-label", t("dp.prevMonth"));
    const next = document.createElement("button"); next.type = "button"; next.textContent = "›"; next.setAttribute("aria-label", t("dp.nextMonth"));
    const title = document.createElement("strong");
    title.textContent = new Intl.DateTimeFormat(MONTH_FMT[getLanguage()] ?? "en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(month);
    prev.onclick = () => { month = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() - 1, 1)); draw(); };
    next.onclick = () => { month = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 1)); draw(); };
    nav.append(prev, title, next);
    const grid = document.createElement("div"); grid.className = "b4b-calendar-grid";
    const lead = (month.getUTCDay() + 6) % 7; // Monday first
    for (let i = 0; i < lead; i++) grid.append(document.createElement("span"));
    const days = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0)).getUTCDate();
    for (let d = 1; d <= days; d++) {
      const value = iso(new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), d)));
      const b = document.createElement("button"); b.type = "button"; b.textContent = String(d); b.dataset.day = value;
      const [min, max] = bounds();
      b.disabled = Boolean((min && value < min) || (max && value > max));
      if (range) {
        const a = range.start.value, z = range.end.value;
        if (value === a || value === z) b.classList.add("selected");
        else if (a && z && value > a && value < z) b.classList.add("in-range");
        b.onclick = () => {
          if (picking === "start") { range.start.value = value; fire(range.start); if (range.end.value && range.end.value < value) { range.end.value = ""; fire(range.end); } picking = "end"; draw(); return; }
          if (range.start.value && value < range.start.value) { const was = range.start.value; range.start.value = value; fire(range.start); range.end.value = was; } else range.end.value = value;
          fire(range.end); closePicker(); range.end.focus({ preventScroll: true });
        };
      } else {
        if (value === input.value) b.classList.add("selected");
        b.onclick = () => { input.value = value; fire(input); closePicker(); input.focus({ preventScroll: true }); };
      }
      grid.append(b);
    }
    const clear = document.createElement("button"); clear.type = "button"; clear.className = "ghost sm b4b-day-clear"; clear.textContent = "×"; clear.setAttribute("aria-label", t("dp.clear"));
    clear.onclick = () => { for (const f of range ? [range.start, range.end] : [input]) { f.value = ""; fire(f); } closePicker(); };
    const hint = range ? Object.assign(document.createElement("p"), { className: "b4b-range-hint muted small", textContent: t(picking === "start" ? "dp.pickStart" : "dp.pickEnd") }) : null;
    if (hint) hint.dataset.testid = "range-hint";
    pop.append(nav, ...(hint ? [hint] : []), grid, clear);
  };
  draw();
  document.body.append(pop); openPicker = pop;
  const r = input.getBoundingClientRect();
  pop.style.position = "fixed"; pop.style.zIndex = "1000"; pop.style.width = "min(320px, calc(100vw - 24px))";
  pop.style.top = Math.min(r.bottom + 6, window.innerHeight - pop.offsetHeight - 8) + "px";
  pop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - pop.offsetWidth - 8)) + "px";
}
function enhance(input) {
  if (input.dataset.b4bDate) return;
  input.dataset.b4bDate = "1";
  input.type = "text"; input.dataset.date = "1"; input.autocomplete = "off"; input.inputMode = "none"; input.spellcheck = false;
  input.addEventListener("click", () => pickDay(input));
  // like the native date input: a complete date typed in (yyyy-mm-dd) fires "change" at once, not only when the field loses focus
  let lastChange = input.value;
  input.addEventListener("input", (e) => { if (e.isTrusted !== false && /^\d{4}-\d{2}-\d{2}$/.test(input.value) && input.value !== lastChange) { lastChange = input.value; input.dispatchEvent(new Event("change", { bubbles: true })); } });
  // the browser fires its own "change" on blur for a typed value: it was already announced above, so it is not sent twice (a screen would reload twice)
  input.addEventListener("change", (e) => { if (e.isTrusted && input.value === lastChange) { e.stopImmediatePropagation(); return; } lastChange = input.value; }, true);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") { e.preventDefault(); pickDay(input); } });
  const language = () => getLanguage();
  input.lang = language();
  const wrap = document.createElement("span"); wrap.className = "b4b-date";
  input.parentNode.insertBefore(wrap, input); wrap.append(input);
  // the label is painted by CSS from data-text (::after), so the surrounding <label>'s text content (and every query on it) stays unchanged
  const paint = () => { input.lang = language(); const shown = formatDate(input.value); wrap.dataset.text = shown || HINTS[language()] || HINTS.en; wrap.classList.toggle("is-empty", !shown); };
  // value set from code (not only typed) must repaint: wrap the instance's value property
  const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  Object.defineProperty(input, "value", { configurable: true, get() { return proto.get.call(this); }, set(v) { proto.set.call(this, v); paint(); } });
  input.addEventListener("input", paint); input.addEventListener("change", paint);
  paint();
}
export function initDateFields(root = document.body) {
  const scan = (node) => { if (node.nodeType !== 1) return; if (node.matches?.('input[type="date"]')) enhance(node); node.querySelectorAll?.('input[type="date"]').forEach(enhance); };
  // a field whose type is set after it is added (make("input"); i.type = "date") is caught on the next frame
  const sweep = () => document.querySelectorAll('input[type="date"]').forEach(enhance);
  new MutationObserver(() => requestAnimationFrame(sweep)).observe(root, { attributes: true, attributeFilter: ["type"], subtree: true });
  scan(root);
  new MutationObserver((records) => { for (const r of records) r.addedNodes.forEach(scan); }).observe(root, { childList: true, subtree: true });
}
