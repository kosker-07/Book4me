// #1214 B: the app's top bar is the corporate site's top bar (109 px / 77 px, logo box 260 / 170 px, red primary, language pills on the right) and the app
// uses the site's dark black / deep-red background in both themes (cards keep their Liquid Glass). API mocked.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { expect } from "playwright/test";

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
let browser;
async function open(theme, width, route = "department-management", language = "en", role = "system_admin") {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: "en-US" });
  await ctx.addInitScript(([th, l]) => { try { localStorage.setItem("b4b-theme", th); localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, [theme, language]);
  const page = await ctx.newPage(); const profile = { id: "u", userId: "u", role, agencyId: role === "master_agency" ? "d1" : null, language };
  await page.route("**/api/**", (r) => { const { pathname } = new URL(r.request().url()); const J = (o, s = 200) => r.fulfill({ status: s, json: o });
    if (r.request().method() !== "GET") { try { const b = JSON.parse(r.request().postData() || "{}"); if (b.language) profile.language = b.language; } catch { /* not json */ } return J({ ...profile, language: profile.language }); }
    if (pathname === "/api/auth/session") return J({ ...profile, authenticated: true }); if (pathname === "/api/me") return J(profile);
    if (pathname === "/api/me/language") return J({ language }); if (pathname === "/api/dmc/permissions") return J({ modules: { hotel: true, reservations: true, finance: true } });
    return J({ items: [], totals: {}, modules: {} }); });
  await page.goto(origin + "/?page=" + route); await page.locator("#view").waitFor(); await page.waitForTimeout(600);
  return { page, ctx };
}
const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
try {
  browser = await chromium.launch();
  for (const theme of ["dark", "light"]) for (const [width, height, logo] of [[1440, 109, 260], [1024, 109, 260], [390, 77, 138 /* CHANGED on purpose: 138 px on phones <= 480 so logo, menu, search, bell and user fit on one line (the site shows 170 px with fewer controls) */]]) {
    const { page, ctx } = await open(theme, width);
    const m = await page.evaluate(() => { const h = document.querySelector("#appHeader").getBoundingClientRect(), l = document.querySelector("#appHeader .logo-link").getBoundingClientRect(), u = getComputedStyle(document.querySelector("#userMenuToggle")); return { h: Math.round(h.height), logo: Math.round(l.width), user: u.backgroundColor, radius: u.borderRadius }; });
    expect(m.h, theme + " " + width + " header height").toBe(height); expect(m.logo, theme + " " + width + " logo box").toBe(logo); expect(m.user).toBe("rgb(227, 6, 19)"); expect(m.radius).toBe("10px");
    // every header control sits inside the viewport on one line (no wrapping at 390 px)
    const fit = await page.evaluate(() => { const w = innerWidth; return [...document.querySelectorAll("#appHeader button:not([hidden]), #appHeader .logo-link")].filter((e) => e.offsetParent).map((e) => { const r = e.getBoundingClientRect(); return { right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), w }; }); });
    for (const r of fit) { expect(r.right, theme + " " + width + " control inside the viewport").toBeLessThanOrEqual(r.w); expect(r.top).toBeGreaterThanOrEqual(0); expect(r.bottom).toBeLessThanOrEqual(height); }
    // no shrink on scroll: same height after scrolling
    await page.evaluate(() => { document.body.style.minHeight = "2400px"; window.scrollTo(0, 400); }); await page.waitForTimeout(500);
    expect(await page.evaluate(() => Math.round(document.querySelector("#appHeader").getBoundingClientRect().height)), "no shrink on scroll").toBe(height);
    // the stage is the site's near-black / deep red, in both themes
    const stage = await page.evaluate(() => getComputedStyle(document.querySelector(".layout"), "::before").backgroundImage); expect(stage, theme + " stage").toContain("rgb(9, 9, 12)"); expect(stage).toContain("rgb(27, 8, 13)");
    // the title that sits on the bare stage is readable (>= 4.5:1 against the stage's dark ground)
    const col = await page.evaluate(() => getComputedStyle(document.querySelector("#pageTitle")).color.match(/[\d.]+/g).slice(0, 3).map(Number)); expect(ratio(col, [18, 10, 13]), theme + " title contrast").toBeGreaterThan(4.5);
    await ctx.close();
  }
  { // CHANGED on purpose (UI-S130-1 #1541, owner decision 29 Nov, S1-348): ONE language dropdown in the top bar at every width (it replaces the pills and the phone user-menu list); a change switches the language
    const { page, ctx } = await open("dark", 1440); await expect(page.getByTestId("hdr-lang")).toHaveValue("en");
    await page.getByTestId("hdr-lang").selectOption("tr"); await expect(page.locator("#pageTitle")).toContainText("Yönetim"); await expect(page.getByTestId("hdr-lang")).toHaveValue("tr"); await ctx.close();
    const phone = await open("dark", 390); await expect(phone.page.getByTestId("hdr-lang")).toBeVisible(); await phone.page.locator("#userMenuToggle").click(); await expect(phone.page.locator("#userMenuPanel [data-language]")).toHaveCount(0); await phone.ctx.close();
  }
  { // the old light / pink stage is gone: the glass cards are light only inside the light theme and carry dark text
    const { page, ctx } = await open("light", 1440, "department-management");
    const card = await page.evaluate(() => { const c = document.querySelector(".dept-card"), s = getComputedStyle(c); return { color: s.color.match(/[\d.]+/g).slice(0, 3).map(Number) }; });
    expect(ratio(card.color, [232, 228, 229]), "card text on light glass").toBeGreaterThan(4.5); await ctx.close();
  }
  console.log("ok - app top bar = site top bar (109 / 77 px), red primary, language pills, no shrink, dark stage in both themes, readable text");
} finally { await browser?.close(); server.close(); }
