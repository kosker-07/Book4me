// #1589 item 4 (owner 29 Nov 22:05 TRT: "TR koyuyorsun, millet nereden bilecek ISO kodunu"): ONE country picker for nationality and residence.
// The user sees and types country names in the screen language (Intl.DisplayNames); the form sends the ISO-2 code in a hidden input with the
// field's name, so no server change. Searchable list that opens inside the field (combobox + listbox, keyboard: arrows, Enter, Escape),
// closes on an outside click. Typing a whole name or a two-letter code also sets the value (paste, autofill). No "ISO" text on screen.
import { getLanguage } from "./i18n.js";

// not countries, or no longer / not ISO 3166-1 assigned (old codes such as DD "East Germany" are named "Germany" by some browsers)
const NOT_COUNTRIES = new Set(["EU", "EZ", "UN", "ZZ", "QO", "XA", "XB", "AA", "XX", "AC", "CP", "CQ", "DG", "EA", "IC", "TA", "AN", "BU", "CS", "DD", "DY", "FX", "HV", "NH", "NT", "QU", "RH", "SU", "TP", "UK", "VD", "YD", "YU", "ZR"]);
let cache = { lang: "", list: [] };
// one delegated outside-click listener for every picker on the page (#1591 review: no listener per render); a picker that left the page drops out
const openPickers = new Set();
document.addEventListener("pointerdown", (e) => { for (const p of openPickers) { if (!p.wrap.isConnected) { openPickers.delete(p); continue; } if (!p.wrap.contains(e.target)) p.close(); } });

export function countries(lang = getLanguage()) {
  if (cache.lang === lang) return cache.list;
  let names = null;
  try { names = new Intl.DisplayNames([lang], { type: "region", fallback: "none" }); } catch { names = null; }
  const list = [];
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  for (const a of A) for (const b of A) {
    const code = a + b;
    if (NOT_COUNTRIES.has(code) || /^(Q[M-Z]|X[A-JL-Z])$/.test(code)) continue;
    let name;
    try { name = names?.of(code); } catch { name = undefined; }
    if (lang === "en" && code === "TR") name = "Turkey";
    if (name && name !== code && !list.some((c) => c.name === name)) list.push({ code, name }); // one entry per name
  }
  const collator = new Intl.Collator(lang);
  list.sort((x, y) => collator.compare(x.name, y.name));
  cache = { lang, list };
  return list;
}

const fold = (s, lang) => String(s).toLocaleLowerCase(lang).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i");

export const countryName = (code, lang = getLanguage()) => countries(lang).find((c) => c.code === String(code || "").toUpperCase())?.name ?? "";

// returns the <label> (text + control); `.value` getter/setter on the returned label reads / writes the ISO-2 code
export function countryPicker({ label, name, value = "", testid, required = false }) {
  const lang = getLanguage();
  const list = countries(lang);
  const wrap = document.createElement("label"); wrap.className = "country-picker";
  const span = document.createElement("span"); span.textContent = label;
  const box = document.createElement("div"); box.className = "country-box";
  const text = document.createElement("input"); text.type = "text"; text.autocomplete = "off"; text.spellcheck = false;
  text.setAttribute("role", "combobox"); text.setAttribute("aria-autocomplete", "list"); text.setAttribute("aria-expanded", "false");
  if (testid) text.dataset.testid = testid;
  const hidden = document.createElement("input"); hidden.type = "hidden"; hidden.name = name;
  const listbox = document.createElement("ul"); listbox.className = "country-list"; listbox.setAttribute("role", "listbox"); listbox.hidden = true;
  const id = "cp-" + Math.random().toString(36).slice(2, 9); listbox.id = id; text.setAttribute("aria-controls", id);
  if (testid) listbox.dataset.testid = testid + "-list";
  if (required) text.required = true;
  box.append(text, listbox); wrap.append(span, box, hidden);

  let active = -1, shown = [];
  const set = (code) => { const c = list.find((x) => x.code === String(code || "").toUpperCase()); hidden.value = c ? c.code : ""; text.value = c ? c.name : ""; wrap.dataset.code = hidden.value; };
  const resolve = (raw) => { // exact name or a two-letter code
    const v = String(raw).trim(); if (!v) return "";
    const byName = list.find((c) => fold(c.name, lang) === fold(v, lang)); if (byName) return byName.code;
    if (/^[A-Za-z]{2}$/.test(v)) { const c = list.find((x) => x.code === v.toUpperCase()); if (c) return c.code; }
    return "";
  };
  const close = () => { listbox.hidden = true; text.setAttribute("aria-expanded", "false"); text.removeAttribute("aria-activedescendant"); active = -1; };
  const mark = () => { [...listbox.children].forEach((li, i) => li.setAttribute("aria-selected", String(i === active))); const li = listbox.children[active];
    if (li) { text.setAttribute("aria-activedescendant", li.id); li.scrollIntoView({ block: "nearest" }); } };
  const open = (query = "") => {
    const q = fold(query, lang);
    shown = !q ? list : [...list.filter((c) => fold(c.name, lang).startsWith(q)), ...list.filter((c) => !fold(c.name, lang).startsWith(q) && fold(c.name, lang).includes(q))];
    if (q.length === 2) { const byCode = list.find((c) => c.code.toLowerCase() === q); if (byCode && !shown.includes(byCode)) shown = [byCode, ...shown]; }
    listbox.replaceChildren(...shown.slice(0, 250).map((c, i) => { const li = document.createElement("li"); li.setAttribute("role", "option"); li.id = id + "-" + c.code; li.dataset.code = c.code; li.textContent = c.name;
      li.addEventListener("mousedown", (e) => { e.preventDefault(); set(c.code); close(); text.dispatchEvent(new Event("change", { bubbles: true })); }); return li; }));
    listbox.hidden = !shown.length; text.setAttribute("aria-expanded", String(!listbox.hidden)); active = shown.length ? 0 : -1; mark();
  };
  text.addEventListener("focus", () => { text.select(); open(""); });
  text.addEventListener("click", () => { if (listbox.hidden) open(""); });
  text.addEventListener("input", () => { hidden.value = resolve(text.value); wrap.dataset.code = hidden.value; open(text.value); });
  text.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (listbox.hidden) open(text.value); else { active = Math.max(0, Math.min(shown.length - 1, active + (e.key === "ArrowDown" ? 1 : -1))); mark(); } }
    else if (e.key === "Enter" && !listbox.hidden && active >= 0) { e.preventDefault(); set(shown[active].code); close(); text.dispatchEvent(new Event("change", { bubbles: true })); }
    else if (e.key === "Escape" && !listbox.hidden) { e.preventDefault(); e.stopPropagation(); close(); }
  });
  text.addEventListener("blur", () => { close(); const code = resolve(text.value); if (code) set(code); else if (!text.value.trim()) set(""); });
  openPickers.add({ wrap, close });
  set(value);
  Object.defineProperty(wrap, "value", { get: () => hidden.value, set: (v) => set(v) });
  return wrap;
}

 
// Market groups: localized selection only; ISO codes stay in the form payload.
export function countryMultiPicker({label,name,value=[]}) {
  const lang = getLanguage(), list = countries(lang);
  const selected = new Set(Array.isArray(value) ? value : []);
  const wrap = document.createElement("div");
  wrap.className = "country-picker";
  const heading = document.createElement("span"); heading.textContent = label;
  const select = document.createElement("select");
  select.setAttribute("aria-label", label);
  const search = document.createElement("input"); search.type = "search"; search.autocomplete = "off";
  const prompts = {tr:"Ülke ara",en:"Search countries",ar:"ابحث عن دولة",ru:"Поиск страны"};
  search.placeholder = prompts[lang] || prompts.en; search.setAttribute("aria-label",search.placeholder);
  const chips = document.createElement("div");
  chips.style.cssText = "display:flex;flex-wrap:wrap;gap:6px";
  const hidden = document.createElement("input"); hidden.type = "hidden"; hidden.name = name;
  const draw = () => {
    const empty = new Option("—", "");
    select.replaceChildren(empty, ...list.filter(c => !selected.has(c.code) && fold(c.name,lang).includes(fold(search.value,lang))).map(c => new Option(c.name,c.code)));
    chips.replaceChildren(...Array.from(selected, code => {
      const button = document.createElement("button"); button.type = "button"; button.className = "ghost sm";
      const country = countryName(code,lang);
      button.textContent = country + " ×";
      button.setAttribute("aria-label", country + " ×");
      button.addEventListener("click", () => { selected.delete(code); draw(); select.focus(); });
      return button;
    }));
    hidden.value = JSON.stringify([...selected]);
  };
  select.addEventListener("change", () => { if(select.value) selected.add(select.value); draw(); });
  search.addEventListener("input",draw);
  wrap.append(heading,search,select,chips,hidden); draw(); return wrap;
}
