// UI-CONTRACT-PREVIEW-1 (#1582, spec S1.36 items 2-4, server #1580). Field names are the binding preview contract posted on #1580 (29 Nov 16:28Z):
// hotels[].rooms[] { roomType, header {roomCount, size, notes[]}, capacity {maxAdults, maxChildren, maxInfants, source}, prices[] { from, to,
// combination {label, adults, children, infants, childAges[]}, amount (string), currency, source } }, hotels[].terms { promotions[], closures[],
// markets {included[], excluded[]}, notes[] }, top-level unread[] { id, sheet, cell, text, resolution } and questions[] { id, code, hotel, room, source,
// answerType, choices?, answer }; source = { sheet, cell }. PATCH /api/contracts/import/:id/resolve { unread: [{id, resolution}], questions: [{id, answer}] }.
// Nothing is guessed: a field the server does not send is shown as "—" or not at all; a value is never invented.
import { t } from "./i18n.js";

const node = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined && text !== null) n.textContent = String(text); if (cls) n.className = cls; return n; };
export const sourceText = (s) => (s && s.sheet && s.cell ? s.sheet + "!" + s.cell : "");
const withSource = (el, s) => { const txt = sourceText(s); if (txt) { el.title = t("cp.source") + ": " + txt; el.dataset.source = txt; } return el; };
// #1587 review 2 (S1-376): the source cell is also VISIBLE text (touch and keyboard users cannot hover); the title stays
const srcTag = (s) => { const txt = sourceText(s); if (!txt) return null; const n = node("small", txt, "cp-src mono"); n.dataset.testid = "cp-src"; return n; };
const withVisibleSource = (el, s) => { withSource(el, s); const tag = srcTag(s); if (tag) el.append(" ", tag); return el; };
const dayFirst = (iso) => (typeof iso === "string" && /^\d{4}-\d\d-\d\d/.test(iso) ? iso.slice(8, 10) + "." + iso.slice(5, 7) + "." + iso.slice(0, 4) : "—");
const tr = (key, fallback) => { const v = t(key); return v === key ? fallback : v; };

// is the preview of the new reader (S1.36)? The old reader has none of these fields
export const isReadPreview = (data) => Array.isArray(data?.unread) || Array.isArray(data?.questions) || (data?.hotels ?? []).some((h) => (h.rooms ?? []).some((r) => Array.isArray(r.prices)));
export const openCounts = (data) => ({
  unread: (data?.unread ?? []).filter((u) => u.resolution !== "info" && u.resolution !== "not_loaded").length,
  questions: (data?.questions ?? []).filter((q) => q.answer === null || q.answer === undefined || q.answer === "").length,
});

// ---- per hotel: closed room rows; a room opens its period x combination prices, every amount with its source cell on hover
function roomsTable(hotel) {
  const wrap = node("div", undefined, "scroll");
  const table = node("table", undefined, "list closed-rows cp-rooms"); table.dataset.testid = "cp-rooms";
  const head = node("tr"); for (const h of ["roomType", "roomCount", "capacity", "prices"]) head.append(node("th", t("cp.col." + h)));
  const thead = node("thead"); thead.append(head); table.append(thead);
  const body = node("tbody");
  (hotel.rooms ?? []).forEach((room, j) => {
    const row = node("tr", undefined, "row-closed"); row.dataset.testid = "cp-room";
    const more = node("tr", undefined, "row-more"); more.hidden = true; more.dataset.testid = "cp-room-prices";
    const caret = node("button", "▸", "ghost sm row-caret"); caret.type = "button"; caret.setAttribute("aria-expanded", "false"); caret.setAttribute("aria-label", t("cp.showPrices"));
    caret.addEventListener("click", () => { more.hidden = !more.hidden; caret.textContent = more.hidden ? "▸" : "▾"; caret.setAttribute("aria-expanded", String(!more.hidden)); });
    const name = node("div", undefined, "row-id"); name.append(caret, node("strong", room.roomType ?? room.name ?? "—"));
    const c0 = node("td"); c0.append(name);
    const cap = room.capacity ?? {};
    const capText = [cap.maxAdults, cap.maxChildren, cap.maxInfants].some((v) => v === null) ? t("cp.capacityUnread")
      : cap.maxAdults === undefined ? "—" : `${cap.maxAdults} + ${cap.maxChildren ?? 0} + ${cap.maxInfants ?? 0}`;
    const capCell = withVisibleSource(node("td", capText), cap.source);
    const prices = room.prices ?? [];
    row.append(c0, node("td", room.header?.roomCount ?? "—"), capCell, node("td", t("cp.pricesN").replace("{n}", prices.length)));
    const inner = node("table", undefined, "list cp-prices");
    const ih = node("tr"); for (const h of ["period", "combination", "amount"]) ih.append(node("th", t("cp.col." + h)));
    inner.append(ih);
    for (const p of prices) {
      const pr = node("tr"); pr.dataset.testid = "cp-price";
      const amount = node("td", undefined, "cp-amount-cell");
      const value = withSource(node("span", (p.amount ?? "—") + " " + (p.currency ?? ""), "cp-amount"), p.source); value.dataset.testid = "cp-amount";
      amount.append(value); const tag = srcTag(p.source); if (tag) amount.append(" ", tag);
      pr.append(node("td", dayFirst(p.from) + " – " + dayFirst(p.to)), node("td", p.combination?.label ?? "—"), amount);
      inner.append(pr);
    }
    const td = node("td"); td.colSpan = 4;
    if (room.header?.notes?.length) td.append(node("p", room.header.notes.join(" · "), "muted small"));
    td.append(prices.length ? inner : node("p", t("cp.noPrices"), "muted small"));
    more.append(td);
    body.append(row, more);
  });
  table.append(body); wrap.append(table);
  return wrap;
}

// ---- contract notes and terms (S1.36 item 5: "package only", "B2C +20 %" are shown, not enforced)
function termsBlock(hotel) {
  const terms = hotel.terms ?? {};
  const box = node("div", undefined, "cp-terms"); box.dataset.testid = "cp-terms";
  const list = (title, items, text) => {
    if (!items?.length) return;
    box.append(node("h4", title));
    const ul = node("ul", undefined, "cp-list");
    for (const it of items) ul.append(withVisibleSource(node("li", text(it)), it.source));
    box.append(ul);
  };
  list(t("cp.notes"), terms.notes, (n) => n.text ?? n.note ?? n.label ?? "—");
  list(t("cp.promotions"), terms.promotions, (p) => p.label ?? p.name ?? p.text ?? "—");
  list(t("cp.closures"), terms.closures, (c) => [c.label ?? c.kind ?? "", c.from ? dayFirst(c.from) + " – " + dayFirst(c.to) : ""].filter(Boolean).join(" · ") || "—");
  const m = terms.markets;
  if (m && (m.included?.length || m.excluded?.length)) {
    box.append(node("h4", t("cp.markets")));
    if (m.included?.length) box.append(node("p", t("cp.marketsIn") + ": " + m.included.map((x) => x.code ?? x.name ?? x).join(", "), "small"));
    if (m.excluded?.length) box.append(node("p", t("cp.marketsOut") + ": " + m.excluded.map((x) => x.code ?? x.name ?? x).join(", "), "small"));
  }
  return box.childNodes.length ? box : null;
}

// ---- the "unread" list: every filled cell no field took; each row is marked info / not loaded
function unreadBlock(data, picks) {
  const box = node("section", undefined, "cp-unread"); box.dataset.testid = "cp-unread";
  box.append(node("h3", t("cp.unread") + " (" + (data.unread?.length ?? 0) + ")"), node("p", t("cp.unreadLead"), "muted small"));
  if (!data.unread?.length) { box.append(node("p", t("cp.unreadNone"), "muted small")); return box; }
  const table = node("table", undefined, "list"); const head = node("tr");
  for (const h of ["cell", "text", "resolution"]) head.append(node("th", t("cp.col." + h)));
  table.append(head);
  for (const u of data.unread) {
    const row = node("tr"); row.dataset.testid = "cp-unread-row";
    const sel = document.createElement("select"); sel.dataset.testid = "cp-unread-" + u.id; sel.setAttribute("aria-label", t("cp.col.resolution") + " " + u.sheet + "!" + u.cell);
    // #1587 review 3: once the server holds a resolution, "open" is not offered (re-opening is not in the #1580 contract); before that it is the empty choice
    for (const [v, k] of [...(u.resolution ? [] : [["", "cp.res.open"]]), ["info", "cp.res.info"], ["not_loaded", "cp.res.notLoaded"]]) { const o = node("option", t(k)); o.value = v; sel.append(o); }
    sel.value = u.resolution ?? "";
    sel.addEventListener("change", () => { picks.unread.set(u.id, sel.value || null); picks.changed(); });
    const cell = node("td"); cell.append(sel);
    row.append(node("td", u.sheet + "!" + u.cell, "mono small"), node("td", u.text ?? ""), cell);
    table.append(row);
  }
  const wrap = node("div", undefined, "scroll"); wrap.append(table); box.append(wrap);
  return box;
}

// ---- the "questions" list: what the contract does not say is asked, never filled with a default
function answerControl(q, picks) {
  const set = (v) => { picks.questions.set(q.id, v); picks.changed(); };
  const box = node("div", undefined, "cp-answer"); box.dataset.testid = "cp-answer-" + q.id;
  if (q.answerType === "date_range") {
    const from = document.createElement("input"); from.type = "date"; from.name = "cp-" + q.id + "-from"; /* #1587 review 1 (S1-349): ends in -from so date-fields.js pairs it with -to as ONE range calendar */ from.setAttribute("aria-label", t("cp.from"));
    const to = document.createElement("input"); to.type = "date"; to.name = "cp-" + q.id + "-to"; to.setAttribute("aria-label", t("cp.to"));
    if (q.answer?.from) from.value = q.answer.from; if (q.answer?.to) to.value = q.answer.to;
    const upd = () => set(from.value && to.value && from.value <= to.value ? { from: from.value, to: to.value } : null);
    from.addEventListener("change", upd); to.addEventListener("change", upd); box.append(from, to);
  } else if (q.answerType === "choice") {
    const sel = document.createElement("select"); sel.setAttribute("aria-label", t("cp.answer"));
    const empty = node("option", t("cp.choose")); empty.value = ""; sel.append(empty);
    for (const c of q.choices ?? []) { const o = node("option", typeof c === "object" ? c.label ?? c.value : c); o.value = typeof c === "object" ? c.value : c; sel.append(o); }
    if (q.answer !== null && q.answer !== undefined) sel.value = String(q.answer);
    sel.addEventListener("change", () => set(sel.value || null)); box.append(sel);
  } else if (q.answerType === "currency") {
    const i = document.createElement("input"); i.type = "text"; i.maxLength = 3; i.placeholder = "EUR"; i.setAttribute("aria-label", t("cp.answer"));
    if (q.answer) i.value = q.answer;
    i.addEventListener("input", () => set(/^[A-Za-z]{3}$/.test(i.value.trim()) ? i.value.trim().toUpperCase() : null)); box.append(i);
  } else { // number
    const i = document.createElement("input"); i.type = "number"; i.step = "any"; i.min = "0"; i.setAttribute("aria-label", t("cp.answer"));
    if (q.answer !== null && q.answer !== undefined) i.value = String(q.answer);
    i.addEventListener("input", () => set(i.value === "" || !Number.isFinite(Number(i.value)) ? null : Number(i.value))); box.append(i);
  }
  return box;
}
function questionsBlock(data, picks) {
  const box = node("section", undefined, "cp-questions"); box.dataset.testid = "cp-questions";
  box.append(node("h3", t("cp.questions") + " (" + (data.questions?.length ?? 0) + ")"), node("p", t("cp.questionsLead"), "muted small"));
  if (!data.questions?.length) { box.append(node("p", t("cp.questionsNone"), "muted small")); return box; }
  const table = node("table", undefined, "list"); const head = node("tr");
  for (const h of ["question", "where", "answer"]) head.append(node("th", t("cp.col." + h)));
  table.append(head);
  for (const q of data.questions) {
    const row = node("tr"); row.dataset.testid = "cp-question"; row.dataset.code = q.code;
    const where = [q.hotel, q.room].filter(Boolean).join(" · ") + (sourceText(q.source) ? " · " + sourceText(q.source) : "");
    const ans = node("td"); ans.append(answerControl(q, picks));
    row.append(node("td", tr("cp.q." + q.code, q.code)), node("td", where || "—", "small"), ans);
    table.append(row);
  }
  const wrap = node("div", undefined, "scroll"); wrap.append(table); box.append(wrap);
  return box;
}

// The whole S1.36 preview. `onSaved(newData)` re-renders with the server's answer; `gate(open)` enables / disables Confirm.
export function contractReadPreview({ data, api, message, onSaved, gate, errText = (e) => e?.code || "ERROR" }) {
  const root = node("div", undefined, "cp-preview"); root.dataset.testid = "cp-preview";
  for (const h of data.hotels ?? []) {
    const sec = node("section", undefined, "cp-hotel"); sec.dataset.testid = "cp-hotel";
    sec.append(node("h3", [h.name, h.region, h.currency].filter(Boolean).join(" · ")));
    sec.append(roomsTable(h));
    const terms = termsBlock(h); if (terms) sec.append(terms);
    root.append(sec);
  }
  const picks = { unread: new Map(), questions: new Map(), changed: () => {} };
  root.append(unreadBlock(data, picks), questionsBlock(data, picks));
  const status = node("p", "", "cp-open"); status.dataset.testid = "cp-open"; status.setAttribute("aria-live", "polite");
  const save = node("button", t("cp.saveAnswers"), "ghost"); save.type = "button"; save.dataset.testid = "cp-save"; save.disabled = true;
  const local = () => { // what is open counting the not-yet-saved picks too
    const merged = { unread: (data.unread ?? []).map((u) => ({ ...u, resolution: picks.unread.has(u.id) ? picks.unread.get(u.id) : u.resolution })),
      questions: (data.questions ?? []).map((q) => ({ ...q, answer: picks.questions.has(q.id) ? picks.questions.get(q.id) : q.answer })) };
    return openCounts(merged);
  };
  const draw = () => {
    const saved = openCounts(data), now = local();
    status.textContent = saved.unread || saved.questions ? t("cp.openCount").replace("{u}", saved.unread).replace("{q}", saved.questions) : t("cp.allResolved");
    status.classList.toggle("danger", !!(saved.unread || saved.questions));
    save.disabled = !(picks.unread.size || picks.questions.size);
    gate(saved.unread + saved.questions); // Confirm follows what the SERVER holds (saved answers), not unsaved picks
    save.title = now.unread || now.questions ? t("cp.stillOpen").replace("{n}", now.unread + now.questions) : "";
  };
  picks.changed = draw;
  save.addEventListener("click", async () => {
    const body = { unread: [...picks.unread].filter(([, r]) => r).map(([id, resolution]) => ({ id, resolution })),
      questions: [...picks.questions].filter(([, a]) => a !== null && a !== undefined).map(([id, answer]) => ({ id, answer })) };
    save.disabled = true;
    try { const next = await api("/api/contracts/import/" + encodeURIComponent(data.importId) + "/resolve", { method: "PATCH", body }); message(""); onSaved(next); }
    catch (e) { message(e.code === "IMPORT_UNRESOLVED" ? t("cp.unresolved") : errText(e)); draw(); } // #1587 review 3 (S1-371): no raw message
  });
  const bar = node("div", undefined, "cp-bar"); bar.append(status, save);
  root.append(bar);
  draw();
  return root;
}
