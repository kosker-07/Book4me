// #716 bug B: choosing a language in the header menu switches the whole shell (menu groups, page title, direction).
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { expect } from "playwright/test";
// CHANGED on purpose (timing only, no assertion touched): 20 s expect timeout, the 5 s default flaked on a loaded CI host (the user menu toggle was still hidden); same fix as login-language.e2e
expect.configure({ timeout: 20000 });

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

// Independent expectations: first five operator groups and the Management > "Agencies and users" page title.
// CHANGED on purpose (UI-S130-1 #1541, S1.30 §2): the first five departments are now Management · Product · Distribution & Pricing · Reservations · Operations
const expected = {
  en: { groups: ["Management", "Product", "Distribution & Pricing", "Reservations", "Operations"], dir: "ltr" },
  tr: { groups: ["Yönetim", "Ürün", "Dağıtım ve Fiyatlandırma", "Rezervasyonlar", "Operasyon"], dir: "ltr" },
  ar: { groups: ["الإدارة", "المنتج", "التوزيع والتسعير", "الحجوزات", "العمليات"], dir: "rtl" },
  ru: { groups: ["Управление", "Продукт", "Дистрибуция и цены", "Бронирования", "Операции"], dir: "ltr" },
};

let browser;
try {
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: "tr-TR" });
  const profile = { id: "lang-op", userId: "lang-op", role: "system_admin", agencyId: null, language: "tr" };
  await page.route("**/api/**", route => {
    switch (new URL(route.request().url()).pathname) {
      case "/api/auth/session": return route.fulfill({ json: { ...profile, authenticated: true } });
      case "/api/me/language":
        profile.language = route.request().postDataJSON().language;
        return route.fulfill({ json: { language: profile.language } });
      case "/api/me": return route.fulfill({ json: profile });
      default: return route.fulfill({ json: { items: [] } });
    }
  });
  await page.goto("http://127.0.0.1:" + server.address().port + "/?page=agencies");
  const toggle = page.locator("#userMenuToggle");
  await expect(toggle).toBeVisible();
  const titles = {};
  for (const language of ["en", "ar", "ru", "tr"]) {
    // CHANGED on purpose (UI-S130-1 #1541, S1-348): the language is chosen in the ONE top-bar dropdown (the user-menu buttons are gone); same assertions after the switch
    await page.getByTestId("hdr-lang").selectOption(language);
    await expect(page.locator("html")).toHaveAttribute("lang", language);
    await expect(page.locator("html")).toHaveAttribute("dir", expected[language].dir);
    const groups = page.locator("#navItems > details > summary");
    await expect(groups.nth(0)).toHaveText(expected[language].groups[0]);
    const actual = (await groups.allInnerTexts()).slice(0, 5).map(s => s.trim());
    expect(actual, "menu groups in " + language).toEqual(expected[language].groups);
    titles[language] = (await page.locator("#pageTitle").innerText()).trim();
    expect(titles[language].length, "page title present in " + language).toBeGreaterThan(0);
    if (await page.locator("#userMenuPanel").isVisible()) await page.keyboard.press("Escape");
  }
  expect(new Set(Object.values(titles)).size, "page title changes with the language").toBe(4);
  console.log("ok - #716 language switch changes menu groups, page title and direction", JSON.stringify(titles));
} finally {
  await browser?.close();
  await new Promise((resolve, reject) => server.close(e => e ? reject(e) : resolve()));
}
