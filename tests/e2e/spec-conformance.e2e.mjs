// UI-CONFORM-1 (#1549, owner 29 Nov: the UI acceptance rule covers EVERY interface): one table-driven spec conformance suite over every route of the
// app shell for the three roles (operator, DMC, sub-agency). Mocked API, no server. It writes docs/analysis/UI_CONFORMANCE_TABLE.md from the run.
//
// Checks per route (only rules the spec states; nothing is weakened to get green):
//   S1-322 / S1-348  exactly one language control on the page: a dropdown in the top bar
//   S1-349           no native browser date popup (no input[type=date])
//   S1-323 / S1-115  a list page has search, filters, a Download and a table (or its empty state); no card per record
//   S1-320 / S1-321  menu groups per role as S1.30 §2; a module the DMC does not have is not in its menu and its route does not open
//   JSON             no raw JSON dump (<pre> starting with { or [) and no "[placeholder]" text on a connected page
//   I18N             no raw i18n key in en / tr / ar / ru; Arabic is RTL without sideways scroll at 1440 and 390
//   ERROR            the page renders without a page error
// A failing row must be listed in EXPECTED with the task that fixes it. The suite fails on any other failing row (a regression), and on an
// EXPECTED row that now passes (so the list never goes stale). Rows whose fixing task does not exist yet are listed in NEEDS_TASK and reported
// for the tech lead; with CONFORM_STRICT=1 they fail the suite too (the owner's rule: an expected-fail without a task is red).
import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const origin = "http://spec-conformance.test";
const webRoot = new URL("../../web/", import.meta.url);
const tableFile = new URL("../../docs/analysis/UI_CONFORMANCE_TABLE.md", import.meta.url);
const strict = process.env.CONFORM_STRICT === "1";

// every i18n key of the app, read from the source (never from the running page): a key shown verbatim is a missing translation
const i18nSource = await readFile(new URL("i18n.js", webRoot), "utf8");
const KEYS = [...new Set([...i18nSource.matchAll(/^\s{4}"([a-z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9-]+)+)":/gm)].map((m) => m[1]))];

// list pages (S1-323 / S1-115): the screens that show records
const LIST_ROUTES = new Set(["bookings", "hotels", "contract-import", "finance", "statement", "reports", "audit-log", "query-log", "crm-pipeline", "crm-reminders",
  "agencies", "dmc-subagencies", "users-permissions", "transfer-contracts", "tour-contracts", "markets", "currencies", "support", "dev-requests", "my-requests",
  "dmc-approvals", "announcements", "integrations", "module-prices", "transfer-ops", "tour-ops", "dmc-management"]);

// S1.30 §2 menu groups per role (operator, DMC); the sub-agency menu is flat
const MENU = {
  system_admin: ["management", "product-contracts", "distribution-pricing", "reservations", "operations", "soon-flight", "finance", "commercial", "soon-hr", "integrations", "reports"],
  master_agency: ["management", "my-products", "reservations", "operations", "finance", "dmc-subagencies", "commercial", "reports"],
};

// failing rows with the task that fixes them ("role|route|check" -> task), from the first run on 29 Nov. S1-323 list structure -> #1412 (scope widened: every
// list = compact table), S1-115 Download -> #889 (UI-EXPORT-1), S1-349 one bed4book calendar instead of native date inputs -> #1543 (UI-INV-2, one date picker)
const EXPECTED = {
  "master_agency|announcements|Download on the list": "#889",
  "master_agency|announcements|search, filters, table (or empty state)": "#1412",
  "master_agency|audit-log|no native date popup": "#1543",
  "master_agency|audit-log|search, filters, table (or empty state)": "#1412",
  "master_agency|bookings|Download on the list": "#889",
  "master_agency|bookings|search, filters, table (or empty state)": "#1412",
  "master_agency|contract-import|Download on the list": "#889",
  "master_agency|contract-import|search, filters, table (or empty state)": "#1412",
  "master_agency|crm-pipeline|search, filters, table (or empty state)": "#1412",
  "master_agency|crm-reminders|Download on the list": "#889",
  "master_agency|crm-reminders|search, filters, table (or empty state)": "#1412",
  "master_agency|dmc-approvals|Download on the list": "#889",
  "master_agency|dmc-approvals|search, filters, table (or empty state)": "#1412",
  "master_agency|dmc-subagencies|search, filters, table (or empty state)": "#1412",
  "master_agency|finance|no native date popup": "#1543",
  "master_agency|finance|search, filters, table (or empty state)": "#1412",
  "master_agency|my-requests|Download on the list": "#889",
  "master_agency|my-requests|search, filters, table (or empty state)": "#1412",
  "master_agency|reports|no native date popup": "#1543",
  "master_agency|reports|search, filters, table (or empty state)": "#1412",
  "master_agency|statement|Download on the list": "#889",
  "master_agency|statement|no native date popup": "#1543",
  "master_agency|statement|search, filters, table (or empty state)": "#1412",
  "master_agency|support|search, filters, table (or empty state)": "#1412",
  "master_agency|tour-contracts|Download on the list": "#889",
  "master_agency|tour-contracts|search, filters, table (or empty state)": "#1412",
  "master_agency|tour-ops|no native date popup": "#1543",
  "master_agency|tour-ops|search, filters, table (or empty state)": "#1412",
  "master_agency|transfer-contracts|Download on the list": "#889",
  "master_agency|transfer-contracts|search, filters, table (or empty state)": "#1412",
  "master_agency|transfer-ops|no native date popup": "#1543",
  "master_agency|transfer-ops|search, filters, table (or empty state)": "#1412",
  "sub_agency|bookings|Download on the list": "#889",
  "sub_agency|bookings|search, filters, table (or empty state)": "#1412",
  "sub_agency|my-requests|Download on the list": "#889",
  "sub_agency|my-requests|search, filters, table (or empty state)": "#1412",
  "sub_agency|statement|Download on the list": "#889",
  "sub_agency|statement|no native date popup": "#1543",
  "sub_agency|statement|search, filters, table (or empty state)": "#1412",
  "system_admin|announcements|Download on the list": "#889",
  "system_admin|announcements|search, filters, table (or empty state)": "#1412",
  "system_admin|audit-log|no native date popup": "#1543",
  "system_admin|audit-log|search, filters, table (or empty state)": "#1412",
  "system_admin|bookings|Download on the list": "#889",
  "system_admin|bookings|search, filters, table (or empty state)": "#1412",
  "system_admin|contract-import|Download on the list": "#889",
  "system_admin|contract-import|search, filters, table (or empty state)": "#1412",
  "system_admin|crm-pipeline|search, filters, table (or empty state)": "#1412",
  "system_admin|crm-reminders|Download on the list": "#889",
  "system_admin|crm-reminders|search, filters, table (or empty state)": "#1412",
  "system_admin|currencies|Download on the list": "#889",
  "system_admin|currencies|search, filters, table (or empty state)": "#1412",
  "system_admin|dev-requests|Download on the list": "#889",
  "system_admin|dev-requests|search, filters, table (or empty state)": "#1412",
  "system_admin|dmc-management|Download on the list": "#889",
  "system_admin|dmc-management|search, filters, table (or empty state)": "#1412",
  "system_admin|finance|no native date popup": "#1543",
  "system_admin|finance|search, filters, table (or empty state)": "#1412",
  "system_admin|integrations|Download on the list": "#889",
  "system_admin|integrations|search, filters, table (or empty state)": "#1412",
  "system_admin|markets|Download on the list": "#889",
  "system_admin|markets|search, filters, table (or empty state)": "#1412",
  "system_admin|module-prices|Download on the list": "#889",
  "system_admin|module-prices|search, filters, table (or empty state)": "#1412",
  "system_admin|my-requests|Download on the list": "#889",
  "system_admin|my-requests|search, filters, table (or empty state)": "#1412",
  "system_admin|query-log|no native date popup": "#1543",
  "system_admin|query-log|search, filters, table (or empty state)": "#1412",
  "system_admin|reports|no native date popup": "#1543",
  "system_admin|reports|search, filters, table (or empty state)": "#1412",
  "system_admin|statement|Download on the list": "#889",
  "system_admin|statement|no native date popup": "#1543",
  "system_admin|statement|search, filters, table (or empty state)": "#1412",
  "system_admin|support|search, filters, table (or empty state)": "#1412",
  "system_admin|tour-contracts|Download on the list": "#889",
  "system_admin|tour-contracts|search, filters, table (or empty state)": "#1412",
  "system_admin|tour-ops|no native date popup": "#1543",
  "system_admin|tour-ops|search, filters, table (or empty state)": "#1412",
  "system_admin|transfer-contracts|Download on the list": "#889",
  "system_admin|transfer-contracts|search, filters, table (or empty state)": "#1412",
  "system_admin|transfer-ops|no native date popup": "#1543",
  "system_admin|transfer-ops|search, filters, table (or empty state)": "#1412",
  "system_admin|users-permissions|Download on the list": "#889",
  "system_admin|users-permissions|search, filters, table (or empty state)": "#1412",
};
// failing rows whose fixing task does not exist yet ("role|route|check" -> what is wrong): reported for the tech lead
const NEEDS_TASK = {
  "sub_agency|statement|renders without a page error": "Currency code is required with currency style.",
};

const rows = [];
const record = (role, screen, spec, check, ok, note = "") => rows.push({ role, screen, spec, check, ok, note });

const browser = await chromium.launch();
const open = async ({ role, language = "en", width = 1440, modules }) => {
  const page = await browser.newPage({ locale: language, viewport: { width, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 160)));
  await page.route("**/*", async (route) => {
    const { origin: o, pathname } = new URL(route.request().url());
    if (o !== origin) return route.abort();
    if (pathname === "/api/auth/session") return route.fulfill({ json: { authenticated: true, userId: "u", role, agencyId: role === "system_admin" ? null : "a1", language } });
    if (pathname === "/api/me") return route.fulfill({ json: { language } });
    if (pathname === "/api/dmc/permissions") return route.fulfill({ json: { modules: modules ?? { hotel: true, reservations: true, finance: true, transfer: true, tour: true, reports: true, crm: true } } });
    if (pathname.startsWith("/api/")) return route.fulfill({ json: { items: [] } });
    const file = pathname === "/" ? "index.html" : pathname.slice(1);
    return route.fulfill({ path: fileURLToPath(new URL(file, webRoot)) });
  });
  await page.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
  return { page, errors };
};
const go = async (page, route) => { await page.goto(origin + "/?page=" + route); await page.locator("#view").waitFor(); await page.waitForTimeout(250); };
const menuRoutes = (page) => page.locator("#sidebar [data-testid^='nav-']").evaluateAll((els) => [...new Set(els.map((e) => e.dataset.testid)
  .filter((id) => !/^nav-(department|pending|muted)-/.test(id)).map((id) => id.replace(/^nav-commercial-/, "").replace(/^nav-/, "")))]);
const rawKeys = (page) => page.evaluate((keys) => { const text = [document.querySelector("#view"), document.querySelector("#sidebar"), document.querySelector("header")].map((e) => e?.innerText ?? "").join("\n");
  return keys.filter((k) => new RegExp("(^|[^\\w.])" + k.replace(/\./g, "\\.") + "($|[^\\w.])").test(text)).slice(0, 5); }, KEYS);

try {
  for (const role of ["system_admin", "master_agency", "sub_agency"]) {
    const { page, errors } = await open({ role });
    await go(page, role === "sub_agency" ? "search" : "dashboard");
    const routes = await menuRoutes(page);
    // S1-320: menu groups (operator and DMC)
    if (MENU[role]) {
      const groups = await page.locator('#sidebar [data-testid^="nav-department-"]').evaluateAll((els) => els.map((e) => e.dataset.testid.replace("nav-department-", "")));
      record(role, "menu", "S1-320", "menu groups as S1.30 §2", JSON.stringify(groups.filter((g) => MENU[role].includes(g))) === JSON.stringify(MENU[role]), groups.join(","));
      record(role, "menu", "S1-320", "no job in two menus", new Set(routes).size === routes.length);
    }
    for (const route of routes) {
      errors.length = 0;
      await go(page, route);
      const s = await page.evaluate(() => ({
        lang: document.querySelectorAll("#headerLangSelect").length, langSelect: document.querySelector("header select#headerLangSelect") !== null,
        otherLang: document.querySelectorAll("[data-language], .lang-switch, .hdr-lang-btn").length,
        dates: [...document.querySelectorAll("input[type=date]")].filter((e) => e.offsetParent !== null).length,
        json: [...document.querySelectorAll("#view pre")].some((p) => /^\s*[[{]/.test(p.textContent)),
        placeholder: /\[placeholder\]|lorem ipsum/i.test(document.querySelector("#view")?.innerText ?? ""),
        search: !!document.querySelector('#view input[type=search], #view [data-testid="lf-search"], #view [data-testid$="-search"]'),
        filter: !!document.querySelector('#view [data-testid^="lf-"], #view form [name="status"], #view .lf-layout, #view [data-testid$="-filters"]'),
        download: !!document.querySelector('#view [data-testid$="-export"], #view [data-testid="lf-download"], #view [data-testid$="-download"]'),
        table: !!document.querySelector("#view table") || /no records|kayıt yok|empty|boş|henüz/i.test(document.querySelector("#view")?.innerText ?? ""),
      }));
      record(role, route, "S1-348", "one language dropdown in the top bar", s.lang === 1 && s.langSelect && s.otherLang === 0);
      record(role, route, "S1-349", "no native date popup", s.dates === 0, s.dates ? s.dates + " date inputs" : "");
      record(role, route, "JSON", "no raw JSON, no placeholder text", !s.json && !s.placeholder);
      record(role, route, "ERROR", "renders without a page error", errors.length === 0, errors[0] ?? "");
      if (LIST_ROUTES.has(route)) {
        record(role, route, "S1-323", "search, filters, table (or empty state)", s.search && s.filter && s.table, ["search", "filter", "table"].filter((k) => !s[k]).map((k) => "no " + k).join(", "));
        record(role, route, "S1-115", "Download on the list", s.download);
      }
      const keys = await rawKeys(page);
      record(role, route, "I18N", "no raw i18n key (en)", keys.length === 0, keys.join(", "));
    }
    await page.close();
    // the other languages: no raw key; Arabic right to left without sideways scroll at 1440 and 390
    for (const [language, width] of [["tr", 1440], ["ru", 1440], ["ar", 1440], ["ar", 390]]) {
      const { page: p } = await open({ role, language, width });
      for (const route of routes) {
        await go(p, route);
        const keys = await rawKeys(p);
        record(role, route, "I18N", "no raw i18n key (" + language + (language === "ar" ? " " + width : "") + ")", keys.length === 0, keys.join(", "));
        if (language === "ar") {
          const r = await p.evaluate(() => ({ dir: document.documentElement.dir, wide: document.documentElement.scrollWidth - window.innerWidth }));
          record(role, route, "I18N", "Arabic RTL, no sideways scroll (" + width + ")", r.dir === "rtl" && r.wide <= 1, r.wide > 1 ? "+" + r.wide + "px" : "");
        }
      }
      await p.close();
    }
  }
  // S1-321: a module the DMC does not have is not in its menu, and its route does not open
  {
    const { page } = await open({ role: "master_agency", modules: { hotel: true, finance: true, reservations: false } });
    await go(page, "dashboard");
    const routes = await menuRoutes(page);
    record("master_agency", "menu", "S1-321", "no Reservations module: bookings / search / support not in the menu", !routes.some((r) => ["bookings", "search", "support"].includes(r)));
    await page.goto(origin + "/?page=bookings"); await page.locator("#view").waitFor(); await page.waitForTimeout(300);
    record("master_agency", "bookings", "S1-321", "no Reservations module: the route does not open", new URL(page.url()).searchParams.get("page") !== "bookings");
    await page.close();
  }
} finally {
  await browser.close();
}

// verdicts
const keyOf = (r) => r.role + "|" + r.screen + "|" + r.check;
const verdict = (r) => (r.ok ? (EXPECTED[keyOf(r)] ? "pass (was expected-fail: remove from EXPECTED)" : "pass") : EXPECTED[keyOf(r)] ? "expected-fail " + EXPECTED[keyOf(r)] : NEEDS_TASK[keyOf(r)] ? "fail, needs a task" : "FAIL");
const lines = ["# UI conformance table (generated by tests/e2e/spec-conformance.e2e.mjs, do not edit by hand)", "",
  "Generated " + new Date().toISOString().slice(0, 16) + "Z from a mocked run of the app shell (" + rows.length + " checks). Roles: operator (system_admin), DMC (master_agency), sub-agency.", "",
  "| Screen | Role | Spec | Check | Result | Note |", "|---|---|---|---|---|---|",
  ...rows.map((r) => `| ${r.screen} | ${r.role} | ${r.spec} | ${r.check} | ${verdict(r)} | ${String(r.note).replace(/\|/g, "/").slice(0, 80)} |`)];
await mkdir(new URL(".", tableFile), { recursive: true });
await writeFile(tableFile, lines.join("\n") + "\n");
const unexpected = rows.filter((r) => !r.ok && !EXPECTED[keyOf(r)] && !NEEDS_TASK[keyOf(r)]);
const stale = rows.filter((r) => r.ok && EXPECTED[keyOf(r)]);
const noTask = rows.filter((r) => !r.ok && NEEDS_TASK[keyOf(r)]);
console.log(`spec conformance: ${rows.length} checks, ${rows.filter((r) => r.ok).length} pass, ${rows.filter((r) => !r.ok && EXPECTED[keyOf(r)]).length} expected-fail, ${noTask.length} need a task, ${unexpected.length} unexpected`);
for (const r of unexpected.slice(0, 40)) console.log("  FAIL " + r.role + " " + r.screen + " | " + r.check + " | " + r.note);
assert.equal(unexpected.length, 0, "rows failing without a task in EXPECTED (regressions or new screens): " + unexpected.length);
assert.equal(stale.length, 0, "rows listed in EXPECTED that pass now: " + stale.map(keyOf).join(", "));
if (strict) assert.equal(noTask.length, 0, "expected-fail rows without a fixing task: " + noTask.map(keyOf).join(", "));
console.log("ok - spec conformance (table in docs/analysis/UI_CONFORMANCE_TABLE.md)");
