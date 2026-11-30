// Owner decision 26 Nov (replaces spec S1.16): product tabs are Hotels | Flights | Packages | Transfer | Tours; Hotels is the default.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { expect } from "playwright/test";
import { gotoReady } from "./_ready.mjs"; // CI-WEB-FLAKE-1 (#1595): wait for the app's first render after goto; assertions unchanged

const webRoot = new URL("../../web/", import.meta.url);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, "http://localhost");
  try {
    const file = new URL(pathname === "/" ? "index.html" : pathname.slice(1), webRoot);
    if (!file.href.startsWith(webRoot.href)) throw new Error("outside");
    response.setHeader("Content-Type", types[file.pathname.slice(file.pathname.lastIndexOf("."))] ?? "application/octet-stream");
    response.end(await readFile(file));
  } catch { response.writeHead(404).end(); }
});
await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
const origin = "http://127.0.0.1:" + server.address().port;
const labels = {
  en: ["Hotels", "Flights", "Packages", "Transfer", "Tours"],
  tr: ["Oteller", "Uçuşlar", "Paketler", "Transfer", "Turlar"],
  ar: ["الفنادق", "الرحلات الجوية", "الباقات", "النقل", "الجولات"],
  ru: ["Отели", "Авиабилеты", "Пакеты", "Трансфер", "Туры"],
};
const ids = ["hotels", "flights", "packages", "transfer", "tours"];

async function open({ role, language = "en", width = 1440, modules }) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, locale: language });
  const profile = { id: "u", userId: "u", role, agencyId: role === "system_admin" ? null : "a1", language };
  await page.route("**/api/**", route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/auth/session") return route.fulfill({ json: { ...profile, authenticated: true } });
    if (pathname === "/api/me") return route.fulfill({ json: profile });
    if (pathname === "/api/dmc/permissions") return route.fulfill({ json: { modules: modules ?? {} } });
    if (pathname === "/api/ai/agents") return route.fulfill({ status: 404, json: {} });
    return route.fulfill({ json: { items: [] } });
  });
  await gotoReady(page, origin + "/?page=search", { expect: "app" }); // signed-in fixture
  await expect(page.getByRole("tablist")).toBeVisible();
  return page;
}
let browser;
try {
  browser = await chromium.launch();
  for (const [language, expected] of Object.entries(labels)) {
    for (const width of [1440, 390]) {
      const page = await open({ role: "system_admin", language, width });
      const tabs = page.getByRole("tablist").getByRole("tab");
      await expect(tabs).toHaveText(expected);
      expect(await tabs.evaluateAll(list => list.map(t => t.id)), "ids are unchanged and in the new order").toEqual(ids.map(id => "tab-" + id));
      await expect(tabs.first(), "Hotels stays the default").toHaveAttribute("aria-selected", "true");
      // reading order = row by row (tabs may wrap on a phone), left to right, or right to left in Arabic; it must equal the DOM order
      const boxes = await tabs.evaluateAll(list => list.map((t, index) => { const r = t.getBoundingClientRect(); return { index, row: Math.round(r.y / 10), x: Math.round(r.x) }; }));
      const reading = [...boxes].sort((a, b) => a.row - b.row || (language === "ar" ? b.x - a.x : a.x - b.x)).map(b => b.index);
      expect(reading, language === "ar" ? "Arabic mirrors the order right to left" : "Latin scripts run left to right").toEqual([0, 1, 2, 3, 4]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `no sideways page scroll (${language} ${width}px)`).toBe(true);
      // keyboard order follows the visual order (arrows mirror in RTL)
      await tabs.first().focus();
      await page.keyboard.press(language === "ar" ? "ArrowLeft" : "ArrowRight");
      await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
      await expect(page.locator("#product-flights")).toBeVisible();
      await page.close();
    }
  }
  // Flights only where Flight is switched on
  let page = await open({ role: "sub_agency" });
  await expect(page.getByRole("tablist").getByRole("tab")).toHaveText(["Hotels", "Packages", "Transfer", "Tours"]);
  await page.close();
  page = await open({ role: "master_agency", modules: { hotel: true, reservations: true, flight: false } });
  await expect(page.getByRole("tablist").getByRole("tab")).toHaveText(["Hotels", "Packages", "Transfer", "Tours"]);
  await page.close();
  page = await open({ role: "master_agency", modules: { hotel: true, reservations: true, flight: true } });
  await expect(page.getByRole("tablist").getByRole("tab")).toHaveText(labels.en);
  await page.close();
  console.log("ok - product tabs: Hotels | Flights | Packages | Transfer | Tours in en/tr/ar/ru, RTL mirrored, mobile, Flights only with Flight on");
} finally {
  await browser?.close();
  await new Promise((resolve, reject) => server.close(e => e ? reject(e) : resolve()));
}
