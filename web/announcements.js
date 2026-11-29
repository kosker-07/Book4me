// UI-FIN-ANN (#887) part 2: Commercial -> Announcements (spec S1.2, S1-019). API: /api/announcements* of feature/ann-1-announcements.
// Sender screen (operator, DMC): create with title/body per language, audience, publish/expire, importance; list of own posts; archive.
// Receivers: the existing header bell is the announcement box (unread badge, list, mark as read) and an important unread item shows a banner.
import { t } from "./i18n.js";

export const LANGUAGES = ["tr", "en", "ar", "ru"];
const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = String(text); if (cls) n.className = cls; return n; };
const field = (label, control) => { const l = make("label"); l.append(make("span", label), control); return l; };
const tr = (prefix, key, fallback) => { const k = prefix + key; const v = t(k); return v === k ? (fallback ?? key) : v; };
const code = (e) => e?.code || e?.message || "ERROR";
const PAGE_SIZE = 25;
const csvCell = (v) => { const x = String(v ?? ""); return /[",\r\n;]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
// #1140 review 2 (S1-349): a date field (the bed4book calendar converts it on the line, web/date-fields.js) + a 24 h time text, never datetime-local
const dateTime = (id) => {
  const date = make("input"); date.type = "date"; date.dataset.testid = id;
  const time = make("input"); time.type = "text"; time.inputMode = "numeric"; time.maxLength = 5; time.placeholder = "00:00"; time.dataset.testid = id + "-time";
  time.setAttribute("aria-label", t("ann.time"));
  const box = make("div", undefined, "ann-when"); box.append(date, time);
  // #1140 review F2-2: an empty time means 00:00; a time typed wrong (e.g. 9:30) is refused, never sent as midnight
  const timeOk = () => !time.value.trim() || /^([01]\d|2[0-3]):[0-5]\d$/.test(time.value.trim());
  const iso = () => { if (!date.value) return null; const hm = time.value.trim() || "00:00"; return new Date(date.value + "T" + hm + ":00").toISOString(); };
  return { box, date, time, iso, timeOk };
};
const when = (iso) => (iso ? new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "");

export async function announcementsScreen({ view, api, session, message }) {
  const role = session.user?.role;
  const page = make("section", undefined, "ann-page"); page.dataset.testid = "announcements";
  view().append(page);
  const say = (e) => message(tr("ann.error.", code(e), t("ann.error.generic")));
  // #1140 review 5 (S1-321): a receiver (sub-agency) gets the standard no-access state, not a page with a note
  if (!["system_admin", "back_office", "master_agency"].includes(role)) {
    const box = make("section", undefined, "card empty-state"); box.dataset.testid = "no-access";
    box.append(make("h2", t("perm.noAccessTitle")), make("p", t("ann.noAccess"), "crm-note")); page.append(box); return;
  }
  const dmc = role === "master_agency";
  let agencies = [];
  try { agencies = ((await api(dmc ? "/api/dmc/subagencies" : "/api/admin/agencies")).items ?? []).map((a) => ({ id: a.id, name: a.name, type: a.type })); } catch { /* audience lists stay empty */ }

  // ---- create ----
  const form = make("form", undefined, "pkg-form ann-form"); form.dataset.testid = "ann-form";
  const titles = {}, bodies = {};
  for (const lang of LANGUAGES) {
    const ti = make("input"); ti.type = "text"; ti.maxLength = 200; ti.dataset.testid = "ann-title-" + lang; ti.lang = lang; if (lang === "ar") ti.dir = "rtl";
    const bo = make("textarea"); bo.rows = 3; bo.maxLength = 4000; bo.dataset.testid = "ann-body-" + lang; bo.lang = lang; if (lang === "ar") bo.dir = "rtl";
    titles[lang] = ti; bodies[lang] = bo;
    const box = make("fieldset", undefined, "ann-lang"); box.append(make("legend", tr("ann.lang.", lang, lang)), field(t("ann.title"), ti), field(t("ann.body"), bo)); form.append(box);
  }
  const audiences = dmc ? [["dmc_subs", t("ann.aud.mySubs")], ["agency_list", t("ann.aud.chosen")]] : [["all_dmc", t("ann.aud.allDmc")], ["all_sub", t("ann.aud.allSub")], ["agency_list", t("ann.aud.chosen")], ["dmc_subs", t("ann.aud.dmcSubs")]];
  const audience = make("select"); audience.dataset.testid = "ann-audience";
  for (const [v, l] of audiences) { const o = make("option", l); o.value = v; audience.append(o); }
  const chosen = make("select"); chosen.multiple = true; chosen.size = 5; chosen.dataset.testid = "ann-chosen";
  for (const a of agencies) { const o = make("option", a.name); o.value = a.id; chosen.append(o); }
  const dmcPick = make("select"); dmcPick.dataset.testid = "ann-dmc";
  for (const a of agencies.filter((x) => x.type === "master")) { const o = make("option", a.name); o.value = a.id; dmcPick.append(o); }
  const chosenField = field(t("ann.aud.chosenList"), chosen), dmcField = field(t("ann.aud.pickDmc"), dmcPick);
  const importance = make("select"); importance.dataset.testid = "ann-importance";
  for (const v of ["normal", "important"]) { const o = make("option", t("ann.imp." + v)); o.value = v; importance.append(o); }
  const publishAt = dateTime("ann-publish"), expiresAt = dateTime("ann-expire");
  const emailCopy = make("input"); emailCopy.type = "checkbox"; emailCopy.dataset.testid = "ann-email";
  const emailLabel = make("label", undefined, "perm-check"); emailLabel.append(emailCopy, make("span", t("ann.emailCopy")));
  const send = make("button", t("ann.publish"), "primary"); send.type = "submit"; send.dataset.testid = "ann-send";
  const sync = () => { chosenField.hidden = audience.value !== "agency_list"; dmcField.hidden = audience.value !== "dmc_subs" || dmc; };
  audience.addEventListener("change", sync); sync();
  form.append(field(t("ann.audience"), audience), chosenField, dmcField, field(t("ann.importance"), importance), field(t("ann.publishAt"), publishAt.box), field(t("ann.expiresAt"), expiresAt.box), emailLabel, send);
  const list = make("div"); list.dataset.testid = "ann-list";
  page.append(make("h2", t("ann.new")), form, make("h2", t("ann.sent")), list);

  form.addEventListener("submit", async (e) => {
    e.preventDefault(); message("");
    const title = {}, body = {};
    for (const lang of LANGUAGES) { if (titles[lang].value.trim()) title[lang] = titles[lang].value.trim(); if (bodies[lang].value.trim()) body[lang] = bodies[lang].value.trim(); }
    if (!Object.keys(title).length || !Object.keys(body).length) { message(t("ann.error.INVALID_TITLE")); return; }
    const payload = { title, body, audienceType: audience.value, importance: importance.value };
    if (audience.value === "agency_list") { payload.audienceIds = [...chosen.selectedOptions].map((o) => o.value); if (!payload.audienceIds.length) { message(t("ann.error.AUDIENCE_REQUIRED")); return; } }
    if (audience.value === "dmc_subs") payload.audienceDmcId = dmc ? session.user.agencyId : dmcPick.value;
    if (!publishAt.timeOk() || !expiresAt.timeOk()) { message(t("ann.error.BAD_TIME")); (publishAt.timeOk() ? expiresAt : publishAt).time.focus(); return; }
    if (publishAt.iso()) payload.publishAt = publishAt.iso();
    if (expiresAt.iso()) payload.expiresAt = expiresAt.iso();
    if (emailCopy.checked) payload.emailCopy = true;
    try { await api("/api/announcements", { method: "POST", body: payload }); form.reset(); sync(); await draw(); }
    catch (err) { say(err); }
  });

  // #1140 review 4 (S1-323): "Sent" is a compact table: search, audience and importance filters, paging, Download = the rows on screen
  const tools = make("div", undefined, "perm-tools");
  const q = make("input"); q.type = "search"; q.dataset.testid = "ann-sent-search"; q.placeholder = t("ann.search"); q.setAttribute("aria-label", t("ann.search")); q.autocomplete = "off";
  const fAud = make("select"); fAud.dataset.testid = "ann-sent-audience"; fAud.setAttribute("aria-label", t("ann.audience"));
  for (const [v, l] of [["", t("ann.anyAudience")], ...audiences]) { const o = make("option", l); o.value = v; fAud.append(o); }
  const fImp = make("select"); fImp.dataset.testid = "ann-sent-importance"; fImp.setAttribute("aria-label", t("ann.importance"));
  for (const [v, l] of [["", t("ann.anyImportance")], ["normal", t("ann.imp.normal")], ["important", t("ann.imp.important")]]) { const o = make("option", l); o.value = v; fImp.append(o); }
  const count = make("span", undefined, "muted"); count.dataset.testid = "ann-sent-count"; count.setAttribute("aria-live", "polite");
  const dl = make("button", t("ann.download"), "ghost sm"); dl.type = "button"; dl.dataset.testid = "ann-sent-download";
  tools.append(q, fAud, fImp, count, dl);
  const table = make("table", undefined, "list"); table.dataset.testid = "ann-sent-table";
  const scroll = make("div", undefined, "scroll"); scroll.append(table);
  const pager = make("div", undefined, "perm-pager"); pager.dataset.testid = "ann-sent-pager";
  const prev = make("button", t("perm.prev"), "ghost sm"); prev.type = "button"; prev.dataset.testid = "ann-sent-prev";
  const next = make("button", t("perm.next"), "ghost sm"); next.type = "button"; next.dataset.testid = "ann-sent-next";
  const where = make("span", undefined, "muted"); pager.append(prev, where, next);
  let items = [], pageNo = 0, onScreen = [], filtered = [];
  const titleOf = (a) => a.titleText || a.title?.en || "";
  const audText = (a) => tr("ann.aud.type.", a.audienceType, a.audienceType);
  const rowCells = (a) => [titleOf(a), audText(a), t("ann.imp." + a.importance), when(a.publishAt), a.expiresAt ? when(a.expiresAt) : "—"];
  const drawTable = () => {
    const s = q.value.trim().toLocaleLowerCase();
    const all = items.filter((a) => (!fAud.value || a.audienceType === fAud.value) && (!fImp.value || a.importance === fImp.value) && (!s || (titleOf(a) + " " + (a.bodyText ?? "")).toLocaleLowerCase().includes(s)));
    const pages = Math.max(1, Math.ceil(all.length / PAGE_SIZE)); pageNo = Math.min(pageNo, pages - 1);
    filtered = all; onScreen = all.slice(pageNo * PAGE_SIZE, (pageNo + 1) * PAGE_SIZE);
    const h = make("tr"); for (const c of ["title", "audience", "importance", "publishAt", "expiresAt", ""]) h.append(make("th", c ? t(c === "title" ? "ann.title" : c === "audience" ? "ann.audience" : c === "importance" ? "ann.importance" : "ann." + c) : ""));
    table.replaceChildren(h);
    for (const a of onScreen) {
      const row = make("tr"); row.dataset.testid = "ann-item";
      for (const c of rowCells(a)) row.append(make("td", c));
      const archive = make("button", t("ann.archive"), "ghost sm"); archive.type = "button"; archive.dataset.testid = "ann-archive-" + a.id;
      archive.addEventListener("click", async () => { try { await api("/api/announcements/" + encodeURIComponent(a.id) + "/archive", { method: "POST" }); await draw(); } catch (err) { say(err); } });
      const c = make("td"); c.append(archive); row.append(c); table.append(row);
    }
    count.textContent = t("ann.count").replace("{n}", all.length).replace("{total}", items.length);
    where.textContent = t("perm.page").replace("{n}", pageNo + 1).replace("{total}", pages);
    prev.disabled = pageNo === 0; next.disabled = pageNo >= pages - 1; pager.hidden = pages < 2;
  };
  for (const c of [q, fAud, fImp]) c.addEventListener(c === q ? "input" : "change", () => { pageNo = 0; drawTable(); });
  prev.addEventListener("click", () => { pageNo--; drawTable(); }); next.addEventListener("click", () => { pageNo++; drawTable(); });
  dl.addEventListener("click", () => {
    const lines = [[t("ann.title"), t("ann.audience"), t("ann.importance"), t("ann.publishAt"), t("ann.expiresAt")], ...filtered.map(rowCells)]; // #1140 review F2-1 (S1-115): every row of the screen's filter, not only this page
    const blob = new Blob(["\ufeff" + lines.map((r) => r.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "announcements-sent.csv"; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  async function draw() {
    try { items = (await api("/api/announcements/sent")).items ?? []; }
    catch { list.replaceChildren(make("p", t("ann.notConnected"), "crm-note")); return; }
    if (!items.length) { list.replaceChildren(make("p", t("ann.noneSent"), "crm-note")); return; }
    list.replaceChildren(tools, scroll, pager); drawTable();
  }
  await draw();
}

// ---- receivers: the header bell is the announcement box ----
export async function mountAnnouncementInbox({ api }) {
  const bell = document.getElementById("bellBtn"), panel = document.getElementById("bellPanel");
  if (!bell || !panel) return;
  let items;
  try { items = (await api("/api/announcements")).items ?? []; } catch { return; } // an older server: the bell stays as it was
  const unread = items.filter((a) => !a.readAt);
  bell.querySelector(".ann-badge")?.remove();
  if (unread.length) { const badge = make("span", unread.length, "ann-badge"); badge.dataset.testid = "ann-badge"; badge.setAttribute("aria-label", t("ann.unread").replace("{n}", unread.length)); bell.append(badge); }
  bell.setAttribute("aria-label", t("ann.box"));
  panel.setAttribute("aria-label", t("ann.box"));
  const draw = () => {
    panel.replaceChildren(make("div", t("ann.box"), "eyebrow"));
    if (!items.length) { panel.append(make("p", t("ann.none"))); return; }
    const ul = make("ul", undefined, "ann-inbox"); ul.dataset.testid = "ann-inbox";
    for (const a of items) {
      const li = make("li", undefined, "ann-entry" + (a.readAt ? "" : " is-unread")); li.dataset.testid = "ann-entry";
      li.append(make("strong", a.titleText), make("span", (a.importance === "important" ? t("ann.imp.important") + " · " : "") + when(a.publishAt), "crm-note"), make("p", a.bodyText));
      if (!a.readAt) {
        const mark = make("button", t("ann.markRead"), "ghost sm"); mark.type = "button"; mark.dataset.testid = "ann-read-" + a.id;
        mark.addEventListener("click", async () => { try { await api("/api/announcements/" + encodeURIComponent(a.id) + "/read", { method: "POST" }); a.readAt = new Date().toISOString(); await refresh(); } catch { /* stays unread */ } });
        li.append(mark);
      }
      ul.append(li);
    }
    panel.append(ul);
  };
  const refresh = async () => { items = items.slice(); mountBanner(); const left = items.filter((a) => !a.readAt).length; bell.querySelector(".ann-badge")?.remove(); if (left) { const badge = make("span", left, "ann-badge"); badge.dataset.testid = "ann-badge"; bell.append(badge); } draw(); };
  // banner for the first important unread item
  const mountBanner = () => {
    document.querySelector("[data-testid=ann-banner]")?.remove();
    const first = items.find((a) => a.importance === "important" && !a.readAt);
    const host = document.getElementById("view");
    if (!first || !host) return;
    const banner = make("div", undefined, "ann-banner"); banner.dataset.testid = "ann-banner"; banner.setAttribute("role", "status");
    banner.append(make("strong", first.titleText), make("span", " — " + (first.bodyText ?? "").slice(0, 160)));
    const mark = make("button", t("ann.markRead"), "ghost sm"); mark.type = "button";
    mark.addEventListener("click", async () => { try { await api("/api/announcements/" + encodeURIComponent(first.id) + "/read", { method: "POST" }); first.readAt = new Date().toISOString(); await refresh(); } catch { /* stays */ } });
    banner.append(mark); host.parentElement.insertBefore(banner, host);
  };
  mountBanner(); draw();
}
