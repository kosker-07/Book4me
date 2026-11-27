// UI-MODPRICE (#1188 part 2, S1-054/055): operator Management -> Module prices, per package and per-DMC override. API mocked (contract of #1187).
// A DMC sees nothing of it. Not connected (no modulePrices): read-only note.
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
const PKG = "55555555-5555-4555-8555-555555555555", DMC = "66666666-6666-4666-8666-666666666666";
async function open(context, role, { connected = true, page: route = "module-prices" } = {}) {
  const page = await context.newPage(); const calls = [];
  const profile = { id: "u", userId: "u", role, agencyId: role === "master_agency" ? DMC : null, language: "en" };
  let pkgPrices = { crm: { module: "crm", priceType: "free", monthlyAmount: null, successFeePct: null, currency: null }, transfer: { module: "transfer", priceType: "free", monthlyAmount: null, successFeePct: null, currency: null }, agent: { module: "agent", priceType: "monthly", monthlyAmount: "49.00", successFeePct: null, currency: "EUR" } };
  let dmcPrices = [];
  await page.route("**/api/**", async (route2) => {
    const req = route2.request(), { pathname } = new URL(req.url()), method = req.method(); const J = (o, s = 200) => route2.fulfill({ status: s, json: o });
    const body = req.postData() ? JSON.parse(req.postData()) : undefined; if (method !== "GET") calls.push({ method, path: pathname, body });
    if (pathname === "/api/auth/session") return J({ ...profile, authenticated: true });
    if (pathname === "/api/me") return J(profile);
    if (pathname === "/api/dmc/permissions") return J({ modules: { hotel: true, reservations: true, finance: true } });
    if (pathname === "/api/admin/packages") return J({ items: [{ id: PKG, name: "Standard", modules: { crm: true, transfer: true, agent: true, tour: false }, ...(connected ? { modulePrices: pkgPrices } : {}) }] });
    if (pathname === "/api/admin/agencies") return J({ items: [{ id: DMC, name: "Demo DMC", type: "master", active: true }, { id: "s1", name: "Sub", type: "sub", active: true }] });
    if (pathname === `/api/admin/packages/${PKG}/module-prices` && method === "PUT") {
      if (body.prices.some((p) => (p.priceType ?? "").startsWith("monthly") && !p.monthlyAmount)) return J({ error: "INVALID_PRICE" }, 400);
      pkgPrices = Object.fromEntries(body.prices.map((p) => [p.module, p])); return J({ id: PKG, prices: body.prices, auditId: "au-1" });
    }
    if (pathname === `/api/admin/agencies/${DMC}/module-prices`) {
      if (!connected) return J({ error: "NOT_FOUND" }, 404);
      if (method === "PUT") { dmcPrices = body.prices.filter((p) => p.priceType !== null); return J({ id: DMC, prices: dmcPrices, auditId: "au-2" }); }
      return J({ id: DMC, packageId: PKG, prices: dmcPrices, effective: Object.values({ ...pkgPrices, ...Object.fromEntries(dmcPrices.map((p) => [p.module, p])) }) });
    }
    return J({ items: [] });
  });
  await page.goto(origin + "/?page=" + route);
  return { page, calls };
}
let browser;
try {
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US" });
  await context.addInitScript(() => { try { localStorage.setItem("bed4book.language", "en"); localStorage.setItem("b4b-lang", "en"); } catch {} });
  { // operator: matrix shows the API prices; free is "free for now"; paid fields follow the type; save goes to the API; audit link
    const { page, calls } = await open(context, "system_admin");
    await expect(page.getByTestId("module-prices")).toBeVisible();
    await expect(page.getByTestId("mp-type-crm")).toHaveValue("free"); await expect(page.getByTestId("mp-row-crm")).toContainText("Free for now");
    await expect(page.getByTestId("mp-monthly-crm")).toBeDisabled(); await expect(page.getByTestId("mp-type-agent")).toHaveValue("monthly"); await expect(page.getByTestId("mp-monthly-agent")).toHaveValue("49.00");
    await expect(page.getByTestId("mp-row-tour")).toHaveClass(/mp-off/); // module switched off in the package
    await page.getByTestId("mp-type-crm").selectOption("monthly_plus_success_fee");
    await expect(page.getByTestId("mp-monthly-crm")).toBeEnabled(); await expect(page.getByTestId("mp-fee-crm")).toBeEnabled();
    await page.getByTestId("mp-save").click(); // monthly without an amount: the API says INVALID_PRICE, the message is shown
    await expect(page.locator("body")).toContainText("do not fit the price type");
    await page.getByTestId("mp-monthly-crm").fill("19.90"); await page.getByTestId("mp-fee-crm").fill("2.5"); await page.getByTestId("mp-currency-crm").fill("eur"); await page.getByTestId("mp-save").click();
    await expect(page.getByTestId("mp-audit")).toContainText("au-1");
    const put = calls.filter((c) => c.path.endsWith("/module-prices") && c.path.includes("/packages/")).at(-1).body.prices.find((p) => p.module === "crm");
    expect(put).toEqual({ module: "crm", priceType: "monthly_plus_success_fee", monthlyAmount: "19.90", successFeePct: "2.5", currency: "EUR" });
    // per-DMC override: inherit by default, effective column, set an override, remove it with priceType null
    await expect(page.getByTestId("mpd-type-transfer")).toHaveValue(""); await expect(page.getByTestId("mpd-row-crm")).toContainText("Monthly + success fee");
    await page.getByTestId("mpd-type-transfer").selectOption("monthly"); await page.getByTestId("mpd-monthly-transfer").fill("30"); await page.getByTestId("mpd-currency-transfer").fill("EUR"); await page.getByTestId("mpd-save").click();
    await expect(page.getByTestId("mpd-type-transfer")).toHaveValue("monthly");
    await page.getByTestId("mpd-type-transfer").selectOption(""); await page.getByTestId("mpd-save").click();
    const removal = calls.filter((c) => c.path.includes("/agencies/") && c.method === "PUT").at(-1).body.prices.find((p) => p.module === "transfer");
    expect(removal).toEqual({ module: "transfer", priceType: null });
    await page.close();
  }
  { // not connected (the API sends no modulePrices): read-only with a note
    const { page } = await open(context, "system_admin", { connected: false });
    await expect(page.getByTestId("mp-not-connected")).toBeVisible(); await expect(page.getByTestId("mp-save")).toBeDisabled(); await page.close();
  }
  { // a DMC: no menu entry, and the route shows nothing
    const { page } = await open(context, "master_agency", { page: "module-prices" }); await page.locator("#view").waitFor(); await page.waitForTimeout(800);
    await expect(page.getByTestId("module-prices")).toHaveCount(0);
    expect(await page.locator("nav, .sidebar").first().evaluate((e) => e.textContent)).not.toMatch(/Module prices/i); await page.close();
  }
  await context.close();
  for (const [language, width] of [["tr", 1440], ["ar", 1440], ["ru", 1440], ["en", 390]]) {
    const ctx = await browser.newContext({ viewport: { width, height: 844 }, locale: language });
    await ctx.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
    const { page } = await open(ctx, "system_admin"); await expect(page.getByTestId("module-prices")).toBeVisible(); await page.waitForTimeout(500);
    await expect(page.getByTestId("module-prices")).not.toContainText(/\bmp\.[a-z]/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), language + " " + width).toBe(true);
    if (width === 390) { const m = await page.locator(".mp-scroll").first().evaluate((e) => [e.scrollWidth, e.clientWidth]); expect(m[0]).toBeGreaterThan(m[1]); }
    await ctx.close();
  }
  console.log("ok - module prices: matrix, override, audit link, not connected, DMC sees nothing, 4 languages, 390 px");
} finally { await browser?.close(); server.close(); }
