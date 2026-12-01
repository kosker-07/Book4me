// UI-FIN-ANN (#887) part 2: Commercial -> Announcements (spec S1.2, S1-019). API: /api/announcements* of feature/ann-1-announcements.
// Sender screen (operator, DMC): create with title/body per language, audience, publish/expire, importance; list of own posts; archive.
// Receivers: the existing header bell is the announcement box (unread badge, list, mark as read) and an important unread item shows a banner.
import { t } from "./i18n.js";

export const LANGUAGES = ["tr", "en", "ar", "ru"];
const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = String(text); if (cls) n.className = cls; return n; };
const field = (label, control) => { const l = make("label"); l.append(make("span", label), control); return l; };
const tr = (prefix, key, fallback) => { const k = prefix + key; const v = t(k); return v === k ? (fallback ?? key) : v; };
const code = (e) => e?.code || e?.message || "ERROR";
const when = (iso) => (iso ? new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "");

export async function announcementsScreen({ view, api, session, message }) {
  const role = session.user?.role;
  const page = make("section", undefined, "ann-page"); page.dataset.testid = "announcements";
  view().append(page);
  const say = (e) => message(tr("ann.error.", code(e), t("ann.error.generic")));
  if (!["system_admin", "back_office", "master_agency"].includes(role)) { page.append(make("p", t("ann.noSend"), "crm-note")); return; }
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
  const publishAt = make("input"); publishAt.type = "datetime-local"; publishAt.dataset.testid = "ann-publish";
  const expiresAt = make("input"); expiresAt.type = "datetime-local"; expiresAt.dataset.testid = "ann-expire";
  const emailCopy = make("input"); emailCopy.type = "checkbox"; emailCopy.dataset.testid = "ann-email";
  const emailLabel = make("label", undefined, "perm-check"); emailLabel.append(emailCopy, make("span", t("ann.emailCopy")));
  const send = make("button", t("ann.publish"), "primary"); send.type = "submit"; send.dataset.testid = "ann-send";
  const sync = () => { chosenField.hidden = audience.value !== "agency_list"; dmcField.hidden = audience.value !== "dmc_subs" || dmc; };
  audience.addEventListener("change", sync); sync();
  form.append(field(t("ann.audience"), audience), chosenField, dmcField, field(t("ann.importance"), importance), field(t("ann.publishAt"), publishAt), field(t("ann.expiresAt"), expiresAt), emailLabel, send);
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
    if (publishAt.value) payload.publishAt = new Date(publishAt.value).toISOString();
    if (expiresAt.value) payload.expiresAt = new Date(expiresAt.value).toISOString();
    if (emailCopy.checked) payload.emailCopy = true;
    try { await api("/api/announcements", { method: "POST", body: payload }); form.reset(); sync(); await draw(); }
    catch (err) { say(err); }
  });

  async function draw() {
    let items;
    try { items = (await api("/api/announcements/sent")).items ?? []; }
    catch { list.replaceChildren(make("p", t("ann.notConnected"), "crm-note")); return; }
    list.replaceChildren();
    if (!items.length) { list.append(make("p", t("ann.noneSent"), "crm-note")); return; }
    for (const a of items) {
      const card = make("article", undefined, "card ann-item"); card.dataset.testid = "ann-item";
      card.append(make("h3", a.titleText || a.title?.en || ""));
      card.append(make("p", [tr("ann.aud.type.", a.audienceType, a.audienceType), t("ann.imp." + a.importance), t("ann.publishAt") + ": " + when(a.publishAt), a.expiresAt ? t("ann.expiresAt") + ": " + when(a.expiresAt) : ""].filter(Boolean).join(" · "), "crm-note"));
      card.append(make("p", a.bodyText || ""));
      const archive = make("button", t("ann.archive"), "ghost sm"); archive.type = "button"; archive.dataset.testid = "ann-archive-" + a.id;
      archive.addEventListener("click", async () => { try { await api("/api/announcements/" + encodeURIComponent(a.id) + "/archive", { method: "POST" }); await draw(); } catch (err) { say(err); } });
      card.append(archive); list.append(card);
    }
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
