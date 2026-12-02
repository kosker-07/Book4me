// Button positions (owner priority 3): ONE layout rule, checked on every audited screen at 1440 and 390 px and in Arabic (mirrored):
// header, sidebar, user menu, notification bell, page title and content start are in the same place on every screen; where a primary and a secondary action sit
// side by side the primary comes first (reading order). API mocked, empty data.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { gotoReady } from "./_ready.mjs"; // CI-WEB-FLAKE-1 (#1595): wait for the app's first render after goto; assertions unchanged

const webRoot = new URL("../../web/", import.meta.url);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, "http://localhost");
  try { const file = new URL(pathname === "/" ? "index.html" : pathname.slice(1), webRoot); if (!file.href.startsWith(webRoot.href)) throw new Error("x");
    response.setHeader("Content-Type", types[file.pathname.slice(file.pathname.lastIndexOf("."))] ?? "application/octet-stream"); response.end(await readFile(file)); }
  catch { response.writeHead(404).end(); }
});
await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
const origin = "http://127.0.0.1:" + server.address().port;
const SCREENS = ["dashboard", "bookings", "search", "hotels", "contract-import", "markets", "agencies", "platform-settings", "currencies", "finance", "distribution", "integrations", "query-log", "reports", "account", "ai-center", "dmc-management", "audit-log", "crm-pipeline", "crm-reminders", "crm-360", "department-management", "department-reservations", "department-finance"];
const failures = [];
const browser = await chromium.launch();
const measure = (page) => page.evaluate(() => {
  const r = (s) => { const e = document.querySelector(s); if (!e) return null; const q = e.getBoundingClientRect(); return q.width === 0 && q.height === 0 ? null : [Math.round(q.x), Math.round(q.y), Math.round(q.width), Math.round(q.height)]; };
  const view = document.querySelector("#view").getBoundingClientRect(), title = document.querySelector("#pageTitle").getBoundingClientRect();
  // a container that holds both a primary and a secondary action: where is the primary in reading order?
  const order = [...document.querySelectorAll("#view button.primary")].filter((e) => e.offsetParent).map((e) => {
    const sibs = [...e.parentElement.children].filter((x) => x.matches("button,a") && x.offsetParent);
    const secondary = sibs.filter((x) => x !== e && !x.classList.contains("primary"));
    return secondary.length ? sibs.indexOf(e) < sibs.indexOf(secondary[0]) : null;
  }).filter((x) => x !== null);
  return { header: r(".topbar,#appHeader"), user: r("#userMenuToggle"), bell: r("#bellBtn"), side: r("#sidebar"), titleXY: [Math.round(getComputedStyle(document.documentElement).direction === "rtl" ? title.right : title.x), Math.round(title.y)], viewXY: [Math.round(view.x), Math.round(view.y)], primaryFirst: order };
});
try {
  for (const [language, width, height] of [["en", 1440, 900], ["en", 390, 844], ["ar", 1440, 900]]) {
    let baseline = null;
    for (const screen of SCREENS) {
      const context = await browser.newContext({ viewport: { width, height }, locale: language });
      await context.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
      const page = await context.newPage();
      const profile = { userId: "u", id: "u", role: "system_admin", agencyId: null, language };
      await page.route("**/api/**", (route) => {
        const { pathname } = new URL(route.request().url());
        if (pathname === "/api/auth/session") return route.fulfill({ json: { ...profile, authenticated: true } });
        if (pathname === "/api/me") return route.fulfill({ json: profile });
        if (pathname === "/api/ai/agents") return route.fulfill({ json: { configured: true, items: [] } });
        if (pathname === "/api/admin/agencies") return route.fulfill({ json: { items: [{ id: "a1", name: "Demo DMC", type: "master", active: true }] } });
        return route.fulfill({ json: { items: [], totals: {}, modules: {} } });
      });
      await gotoReady(page, origin + "/?page=" + screen);
      try { await page.locator("#view").waitFor({ timeout: 15000 }); }
      catch { console.log("slow screen, loading again:", language, width, screen); await gotoReady(page, origin + "/?page=" + screen); await page.locator("#view").waitFor({ timeout: 30000 }); }
      await page.waitForTimeout(600);
      const m = await measure(page);
      const key = JSON.stringify([m.header, m.user, m.bell, m.side, m.titleXY, m.viewXY]);
      if (!baseline) baseline = { screen, key, m };
      else if (key !== baseline.key) failures.push(`${language} ${width}px ${screen}: header/user menu/bell/sidebar/title/content start differ from ${baseline.screen}: ${key} vs ${baseline.key}`);
      if (m.primaryFirst.some((first) => !first)) failures.push(`${language} ${width}px ${screen}: a secondary action comes before the primary one`);
      if (language === "ar" && width === 1440 && screen === "dashboard") {
        // mirrored: the sidebar is on the right edge, the user menu on the left
        if (!(m.side && m.side[0] + m.side[2] > width - 40)) failures.push("ar: the sidebar is not on the right edge " + JSON.stringify(m.side));
        if (!(m.user && m.user[0] < 200)) failures.push("ar: the user menu is not on the left " + JSON.stringify(m.user));
      }
      await context.close();
    }
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error("layout positions differ:\n" + failures.join("\n")); process.exit(1); }
console.log("ok - " + SCREENS.length + " screens: header, sidebar, user menu, bell, title and content start sit in one place (1440, 390, Arabic mirrored); the primary action comes first");
