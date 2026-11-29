// Date fields show the day first in every language (owner 27 Nov: TR "gg.aa.yyyy", the browser's native date input follows the browser locale and ignores `lang`).
// The native <input type="date"> stays in the DOM, keeps its value (ISO yyyy-mm-dd), its events and its picker: only the text it paints is replaced by a
// formatted label in the page language. No server call, no new dependency; code that reads or sets `.value` is untouched.
import { getLanguage } from "./i18n.js";

const LOCALES = { tr: "tr-TR", en: "en-GB", ar: "ar-u-nu-latn", ru: "ru-RU" };
const HINTS = { tr: "gg.aa.yyyy", en: "dd/mm/yyyy", ar: "dd/mm/yyyy", ru: "дд.мм.гггг" };
export const formatDate = (iso, language = getLanguage()) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ""));
  if (!match) return "";
  const date = new Date(Date.UTC(+match[1], +match[2] - 1, +match[3]));
  return new Intl.DateTimeFormat(LOCALES[language] ?? LOCALES.en, { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).format(date).replace(/[\u200e\u200f\u061c]/g, ""); // drop the bidi marks Intl adds in Arabic
};

function enhance(input) {
  if (input.dataset.b4bDate) return;
  input.dataset.b4bDate = "1";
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
  scan(root);
  new MutationObserver((records) => { for (const r of records) r.addedNodes.forEach(scan); }).observe(root, { childList: true, subtree: true });
}
