// #1435 / PREVIEW-QA: the language switch is reachable before sign-in (TR / EN / AR / RU) and ?lang= is honoured; Arabic stays right to left. API mocked (nobody signed in).
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { expect as baseExpect } from "playwright/test";
const expect = baseExpect.configure({ timeout: 20000 }); // the CI hosts run at load 20-38: the page scripts can start later than 5 s after the HTML (timeout only)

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
const TITLE = { en: "Partner sign in", tr: "İş ortağı girişi", ar: "تسجيل دخول الشركاء", ru: "Вход для партнёров" };
async function open(browser, path = "/", { width = 1440, height = 900 } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, locale: "en-US" });
  const page = await context.newPage(); const errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.errors = errors;
  await page.route("**/api/**", (route) => { const { pathname } = new URL(route.request().url()); if (pathname === "/api/auth/session") return route.fulfill({ json: { authenticated: false } }); if (pathname === "/api/me") return route.fulfill({ status: 401, json: { error: "x" } }); return route.fulfill({ json: { items: [] } }); });
  await page.goto(origin + path); await page.getByTestId("login-submit").waitFor();
  return page;
}
let browser;
try {
  browser = await chromium.launch();
  // 1 the switch is visible before sign-in (it used to render 0x0), TR / EN / AR / RU, each a real touch target
  let page = await open(browser);
  for (const code of ["tr", "en", "ar", "ru"]) { const b = page.getByTestId("login-lang-" + code); await expect(b).toBeVisible(); const box = await b.boundingBox(); expect(box.width).toBeGreaterThanOrEqual(30); expect(box.height).toBeGreaterThanOrEqual(28); }
  await expect(page.locator("html")).toHaveAttribute("lang", "en"); await expect(page.getByTestId("login-lang-en")).toHaveAttribute("aria-pressed", "true");
  // 2 clicking changes the language of the login page at once; Arabic is right to left, the others left to right
  await page.getByTestId("login-lang-ar").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "ar"); await expect(page.locator("html")).toHaveAttribute("dir", "rtl"); await expect(page.locator("#login h1")).toHaveText(TITLE.ar);
  await expect(page.getByTestId("login-lang-ar")).toHaveAttribute("aria-pressed", "true"); await expect(page.getByTestId("login-lang-en")).toHaveAttribute("aria-pressed", "false");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true); await expect(page.getByTestId("login-submit")).toBeVisible();
  await page.getByTestId("login-lang-tr").click(); await expect(page.locator("#login h1")).toHaveText(TITLE.tr); await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await page.getByTestId("login-lang-ru").click(); await expect(page.locator("#login h1")).toHaveText(TITLE.ru);
  await page.getByTestId("login-lang-en").click(); await expect(page.locator("#login h1")).toHaveText(TITLE.en);
  expect(new URL(page.url()).searchParams.get("lang")).toBe("en"); // the address keeps the choice, so a reload / a shared link opens in it
  expect(page.errors).toEqual([]); await page.context().close();
  // 3 ?lang= is honoured on load; an unsupported value falls back to the browser language
  for (const code of ["tr", "ar", "ru", "en"]) { page = await open(browser, "/?lang=" + code); await expect(page.locator("#login h1")).toHaveText(TITLE[code]); await expect(page.locator("html")).toHaveAttribute("lang", code); await expect(page.locator("html")).toHaveAttribute("dir", code === "ar" ? "rtl" : "ltr"); await expect(page.getByTestId("login-lang-" + code)).toHaveAttribute("aria-pressed", "true"); await page.context().close(); }
  page = await open(browser, "/?lang=xx"); await expect(page.locator("#login h1")).toHaveText(TITLE.en); await expect(page.locator("html")).toHaveAttribute("lang", "en"); await page.context().close();
  // 4 phone: the switch fits inside the card, nothing scrolls sideways, also in Arabic
  page = await open(browser, "/?lang=ar", { width: 390, height: 844 });
  const card = await page.locator(".login-card").boundingBox(), sw = await page.locator(".login-lang").boundingBox(); expect(sw.x).toBeGreaterThanOrEqual(card.x - 1); expect(sw.x + sw.width).toBeLessThanOrEqual(card.x + card.width + 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true); expect(page.errors).toEqual([]); await page.context().close();
  console.log("login-language e2e: ok");
} finally { await browser?.close(); server.close(); }
