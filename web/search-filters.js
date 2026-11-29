// SEARCH-F2 (#730): hotel result filters built only from data the search response really carries.
// Rule (spec 3.3): a filter group is shown only when the response has real values for it, and an
// unknown value is never treated as yes or no. Nothing here invents options.
import { t } from "./i18n.js";

// Amenity keys the server normalises (server/search-filters.ts, #729). A key without a translation is not shown.
const AMENITY_ORDER = ["wifi", "pool", "beach", "spa", "parking", "kidsclub", "fitness", "restaurant", "bar",
  "airconditioning", "waterpark", "petsallowed"];
const PARAM = { min: "f_min", max: "f_max", free: "f_free", board: "f_board", star: "f_star", type: "f_type", am: "f_am", dist: "f_dist", sort: "f_sort" };

const num = (value) => (value === null || value === undefined || value === "" ? null : Number.isFinite(Number(value)) ? Number(value) : null);
export function starOf(category) {
  if (typeof category === "number") return Number.isInteger(category) && category >= 1 && category <= 5 ? category : null;
  if (typeof category !== "string") return null;
  const m = /^\s*([1-5])(?=\s*(?:[*.]|yildiz|yıldız|star|est\b)|$)/i.exec(category.trim());
  return m ? Number(m[1]) : null;
}

// What one offer says about each filter. Data from #729 (offer.boardCode, offer.amenities, ...) wins over what
// can be derived from today's fields; derived values only use explicit data (never a guess).
export function factsOf(offer) {
  const policy = offer.cancellationPolicy && typeof offer.cancellationPolicy === "object" ? offer.cancellationPolicy : null;
  const freeDays = policy && Number.isInteger(policy.freeUntilDays) && policy.freeUntilDays >= 0 ? policy.freeUntilDays : null;
  const board = typeof offer.board === "string" && offer.board.trim() ? offer.board.trim() : null;
  // UI-SEARCH-FIX-2 (#1558): one key per board whatever its case ("AI" and "ai" are one filter, one chip)
  const boardKey = typeof offer.boardCode === "string" && offer.boardCode ? offer.boardCode.toLocaleLowerCase("en") : board ? board.toLocaleLowerCase("en") : null;
  const amenities = Array.isArray(offer.amenities) ? offer.amenities.filter((key) => AMENITY_ORDER.includes(key) && t("hs.am." + key) !== "hs.am." + key) : null;
  const type = typeof offer.hotel?.propertyType === "string" && offer.hotel.propertyType ? offer.hotel.propertyType : null;
  return {
    total: num(offer.total),
    currency: offer.currency,
    star: offer.hotel?.star != null ? starOf(offer.hotel.star) : starOf(offer.hotel?.category),
    boardKey,
    boardLabel: board ?? offer.boardCode ?? null,
    free: typeof offer.freeCancellation === "boolean" ? offer.freeCancellation : freeDays === null ? null : freeDays > 0,
    freeDays,
    amenities: amenities && amenities.length ? amenities : amenities === null ? null : [],
    type,
    dist: num(offer.distanceKm?.centre),
  };
}

export const emptyState = () => ({ min: "", max: "", free: false, boards: new Set(), stars: new Set(), types: new Set(), amenities: new Set(), dist: "", sort: "low" }); // #1577 step 6 (S1.32 §3): the default order is the lowest total first
// Clears the filters in place: the panel holds references to these Sets, so they must not be replaced.
export function resetState(st) {
  st.min = ""; st.max = ""; st.free = false; st.dist = "";
  st.boards.clear(); st.stars.clear(); st.types.clear(); st.amenities.clear();
}
export const isActive = (st) => Boolean(st.min !== "" || st.max !== "" || st.free || st.boards.size || st.stars.size || st.types.size || st.amenities.size || st.dist !== "");

function matches(f, st, skip) {
  if (skip !== "price") {
    if (st.min !== "" && !(f.total !== null && f.total >= Number(st.min))) return false;
    if (st.max !== "" && !(f.total !== null && f.total <= Number(st.max))) return false;
  }
  if (skip !== "free" && st.free && f.free !== true) return false;
  if (skip !== "board" && st.boards.size && !st.boards.has(f.boardKey)) return false;
  if (skip !== "star" && st.stars.size && !st.stars.has(f.star)) return false;
  if (skip !== "type" && st.types.size && !st.types.has(f.type)) return false;
  if (skip !== "am" && st.amenities.size && !(f.amenities && [...st.amenities].every((key) => f.amenities.includes(key)))) return false;
  if (skip !== "dist" && st.dist !== "" && !(f.dist !== null && f.dist <= Number(st.dist))) return false;
  return true;
}

export function toParams(st) {
  const p = new URLSearchParams();
  if (st.min !== "") p.set(PARAM.min, st.min);
  if (st.max !== "") p.set(PARAM.max, st.max);
  if (st.free) p.set(PARAM.free, "1");
  if (st.boards.size) p.set(PARAM.board, [...st.boards].join(","));
  if (st.stars.size) p.set(PARAM.star, [...st.stars].join(","));
  if (st.types.size) p.set(PARAM.type, [...st.types].join(","));
  if (st.amenities.size) p.set(PARAM.am, [...st.amenities].join(","));
  if (st.dist !== "") p.set(PARAM.dist, st.dist);
  if (st.sort !== "rec") p.set(PARAM.sort, st.sort);
  return p;
}
export function fromParams(p) {
  const st = emptyState();
  const list = (key) => (p.get(key) || "").split(",").map((x) => x.trim()).filter(Boolean);
  const n = (key) => (num(p.get(key)) === null ? "" : String(num(p.get(key))));
  st.min = n(PARAM.min); st.max = n(PARAM.max); st.dist = n(PARAM.dist);
  st.free = p.get(PARAM.free) === "1";
  list(PARAM.board).forEach((x) => st.boards.add(String(x).toLocaleLowerCase("en")));
  list(PARAM.star).map(Number).filter((x) => x >= 1 && x <= 5).forEach((x) => st.stars.add(x));
  list(PARAM.type).forEach((x) => st.types.add(x));
  list(PARAM.am).filter((x) => AMENITY_ORDER.includes(x)).forEach((x) => st.amenities.add(x));
  st.sort = ["rec", "low", "high", "stars", "name", "distance"].includes(p.get(PARAM.sort)) ? p.get(PARAM.sort) : "low";
  return st;
}
export const FILTER_PARAMS = Object.values(PARAM);

const make = (tag, props = {}, kids = []) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "text") node.textContent = v;
    else if (k === "cls") node.className = v;
    else if (k === "testid") node.dataset.testid = v;
    else node[k] = v;
  }
  for (const kid of kids) node.append(kid);
  return node;
};
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ""));

// Builds the panel once; update() only refreshes counts and disabled/checked states so keyboard focus survives.
export function createFilterPanel({ offers, state, money, onChange, onClose, resultCount }) {
  const facts = offers.map(factsOf);
  const currencies = [...new Set(facts.map((f) => f.currency).filter(Boolean))];
  const aside = make("aside", { cls: "filter-panel", testid: "filter-panel" });
  aside.setAttribute("aria-label", t("hs.f.title"));
  const head = make("div", { cls: "filter-panel-head" }, [make("h2", { text: t("hs.f.title") })]);
  const close = make("button", { type: "button", cls: "ghost sm filter-close", text: t("hs.f.close"), testid: "filter-close" });
  close.addEventListener("click", () => onClose?.());
  head.append(close);
  aside.append(head);
  const refreshers = [];
  const group = (id, title, body) => {
    const box = make("fieldset", { cls: "filter-group", testid: "filter-group-" + id }, [make("legend", { text: title }), body]);
    aside.append(box);
    return box;
  };
  const optionRow = (kind, value, label, checked, change) => {
    const input = make("input", { type: "checkbox", testid: `filter-${kind}-${value}` });
    input.checked = checked;
    input.addEventListener("change", () => change(input.checked));
    const count = make("span", { cls: "filter-count" });
    const row = make("label", { cls: "filter-option" }, [input, make("span", { cls: "filter-label", text: label }), count]);
    return { row, input, count };
  };
  const countFor = (skip, test) => facts.filter((f) => matches(f, state, skip) && test(f)).length;
  const checkboxGroup = (id, title, values, selected, labelOf, test, limit) => {
    const list = make("div", { cls: "filter-options" });
    const rows = values.map((value, index) => {
      const row = optionRow(id, value, labelOf(value), selected.has(value), (on) => { on ? selected.add(value) : selected.delete(value); onChange(); });
      if (limit && index >= limit) row.row.hidden = true;
      list.append(row.row);
      return { value, ...row };
    });
    const box = group(id, title, list);
    if (limit && values.length > limit) {
      const more = make("button", { type: "button", cls: "filter-more", text: t("hs.f.more"), testid: `filter-${id}-more` });
      more.setAttribute("aria-expanded", "false");
      more.addEventListener("click", () => {
        const open = more.getAttribute("aria-expanded") !== "true";
        more.setAttribute("aria-expanded", String(open));
        more.textContent = t(open ? "hs.f.less" : "hs.f.more");
        rows.forEach((row, index) => { if (index >= limit) row.row.hidden = !open && !selected.has(row.value); });
      });
      box.append(more);
    }
    refreshers.push(() => rows.forEach((row) => {
      const n = id === "am" ? facts.filter((f) => matches(f, { ...state, amenities: new Set([...state.amenities, row.value]) }, null) && true).length : countFor(id, (f) => test(f, row.value));
      row.count.textContent = String(n);
      row.input.checked = selected.has(row.value);
      row.input.disabled = n === 0 && !selected.has(row.value);
      row.row.classList.toggle("is-disabled", row.input.disabled);
    }));
  };

  // 1. price range (one currency only, otherwise ranges would compare different money)
  const amounts = facts.map((f) => f.total).filter((x) => x !== null);
  if (amounts.length && currencies.length === 1) {
    const lo = Math.floor(Math.min(...amounts)), hi = Math.ceil(Math.max(...amounts));
    const min = make("input", { type: "number", min: 0, placeholder: String(lo), testid: "filter-price-min", inputMode: "numeric" });
    const max = make("input", { type: "number", min: 0, placeholder: String(hi), testid: "filter-price", inputMode: "numeric" });
    min.value = state.min; max.value = state.max;
    min.setAttribute("aria-label", t("hs.f.min")); max.setAttribute("aria-label", t("hs.f.max"));
    for (const [input, key] of [[min, "min"], [max, "max"]]) input.addEventListener("input", () => { state[key] = input.value.trim(); onChange(); });
    group("price", t("hs.f.price") + " (" + currencies[0] + ")", make("div", { cls: "filter-range" }, [min, make("span", { text: "–" }), max]));
    refreshers.push(() => { if (document.activeElement !== min) min.value = state.min; if (document.activeElement !== max) max.value = state.max; });
  }
  // 2. free cancellation: only when at least one offer states it explicitly
  if (facts.some((f) => f.free !== null)) {
    const row = optionRow("free", "yes", t("hs.f.free"), state.free, (on) => { state.free = on; onChange(); });
    group("free", t("hs.f.cancellation"), make("div", { cls: "filter-options" }, [row.row]));
    refreshers.push(() => {
      const n = countFor("free", (f) => f.free === true);
      row.count.textContent = String(n); row.input.checked = state.free; row.input.disabled = n === 0 && !state.free; row.row.classList.toggle("is-disabled", row.input.disabled);
    });
  }
  // 3. board
  const boards = new Map();
  for (const f of facts) if (f.boardKey && !boards.has(f.boardKey)) boards.set(f.boardKey, f.boardLabel || f.boardKey);
  if (boards.size) checkboxGroup("board", t("hs.board"), [...boards.keys()], state.boards, (key) => boards.get(key), (f, v) => f.boardKey === v);
  // 4. stars (highest first)
  const stars = [...new Set(facts.map((f) => f.star).filter((x) => x !== null))].sort((a, b) => b - a);
  if (stars.length) checkboxGroup("star", t("hs.f.star"), stars, state.stars, (n) => "★".repeat(n) + " " + fill(t("hs.stars"), { n }), (f, v) => f.star === v);
  // 5. property type
  const types = [...new Set(facts.map((f) => f.type).filter(Boolean))].sort();
  if (types.length) checkboxGroup("type", t("hs.f.type"), types, state.types, (v) => v, (f, v) => f.type === v);
  // 6. amenities (top 6 + more); keys come from the normalised list, never from free text
  const present = AMENITY_ORDER.filter((key) => facts.some((f) => f.amenities?.includes(key)));
  if (present.length) {
    const byCount = [...present].sort((a, b) => facts.filter((f) => f.amenities?.includes(b)).length - facts.filter((f) => f.amenities?.includes(a)).length);
    checkboxGroup("am", t("hs.f.amenities"), byCount, state.amenities, (key) => t("hs.am." + key), (f, v) => f.amenities?.includes(v) === true, 6);
  }
  // 7. distance to the centre, only when offers carry coordinates-derived distances
  const distances = facts.map((f) => f.dist).filter((x) => x !== null);
  if (distances.length) {
    const dist = make("input", { type: "number", min: 0, step: "0.1", placeholder: String(Math.ceil(Math.max(...distances))), testid: "filter-distance", inputMode: "decimal" });
    dist.value = state.dist; dist.setAttribute("aria-label", t("hs.f.distance"));
    dist.addEventListener("input", () => { state.dist = dist.value.trim(); onChange(); });
    group("dist", t("hs.f.distance"), make("div", { cls: "filter-range" }, [dist]));
    refreshers.push(() => { if (document.activeElement !== dist) dist.value = state.dist; });
  }
  // Mobile footer: "show N results"
  const apply = make("button", { type: "button", cls: "primary filter-apply", testid: "filter-apply" });
  apply.addEventListener("click", () => onClose?.());
  aside.append(make("div", { cls: "filter-panel-foot" }, [apply]));
  const clear = make("button", { type: "button", cls: "ghost sm filter-clear-panel", text: t("hs.f.clear"), testid: "filter-clear-panel" });
  clear.addEventListener("click", () => { resetState(state); onChange(); });
  head.insertBefore(clear, close);
  return {
    aside,
    groups: [...aside.querySelectorAll("[data-testid^='filter-group-']")].map((n) => n.dataset.testid.slice(13)),
    facts,
    update() {
      for (const refresh of refreshers) refresh();
      apply.textContent = fill(t("hs.f.show"), { n: resultCount() });
      clear.hidden = !isActive(state);
    },
  };
}

export function sortOffers(list, facts, sort) {
  const index = new Map(list.map((o, i) => [o, i]));
  const f = (o) => facts.get(o);
  const by = {
    rec: () => 0,
    low: (a, b) => (f(a).total ?? Infinity) - (f(b).total ?? Infinity),
    high: (a, b) => (f(b).total ?? -Infinity) - (f(a).total ?? -Infinity),
    stars: (a, b) => (f(b).star ?? -1) - (f(a).star ?? -1),
    name: (a, b) => String(a.hotel?.name).localeCompare(String(b.hotel?.name), undefined, { sensitivity: "base" }),
    distance: (a, b) => (f(a).dist ?? Infinity) - (f(b).dist ?? Infinity),
  };
  return [...list].sort((a, b) => (by[sort] || by.rec)(a, b) || index.get(a) - index.get(b));
}

export { matches };
