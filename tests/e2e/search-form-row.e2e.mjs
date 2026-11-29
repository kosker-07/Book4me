// #1589 item 5 (owner 29 Nov 22:05 TRT, S1.34): the hotel search form is one row at 1440: location · dates · guests · nationality · residence ·
// search, on one line; "Guests & rooms" is ONE closed field ("1 oda · 2 yetişkin · 0 çocuk") that opens its panel in place and closes on an
// outside click / Escape; the Hotelbeds test switch is never on a DMC / sub-agency screen and, for the operator, sits behind "⋯".
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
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
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = "http://127.0.0.1:" + server.address().port;
async function open(browser, { role = "sub_agency", width = 1440, language = "tr" } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, locale: language });
  await context.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
  const page = await context.newPage();
  await page.route("**/api/**", (r) => { const { pathname } = new URL(r.request().url());
    const profile = { id: "u", userId: "u", role, agencyId: role === "system_admin" ? null : "a1", language };
    if (pathname === "/api/auth/session") return r.fulfill({ json: { ...profile, authenticated: true } });
    if (pathname === "/api/me") return r.fulfill({ json: profile });
    return r.fulfill({ json: { items: [] } }); });
  await page.goto(origin + "/?page=search"); await page.getByTestId("search-submit").waitFor();
  return { page, context };
}
const browser = await chromium.launch();
try {
  // a DMC (master_agency) has no hotel search page at all (it lands on the dashboard), so no switch can reach its screen
  { const context = await browser.newContext(); const page = await context.newPage();
    await page.route("**/api/**", (r) => { const { pathname } = new URL(r.request().url()); const profile = { id: "u", userId: "u", role: "master_agency", agencyId: "a1", language: "tr" };
      return pathname === "/api/auth/session" || pathname === "/api/me" ? r.fulfill({ json: { ...profile, authenticated: true } }) : r.fulfill({ json: { items: [] } }); });
    await page.goto(origin + "/?page=search"); await page.waitForURL(/page=dashboard/); await expect(page.locator('input[name="supplier_test"]')).toHaveCount(0); await context.close(); }
  for (const role of ["sub_agency", "system_admin"]) {
    const { page, context } = await open(browser, { role });
    // guests: one closed field with the summary; opens in place; summary follows the counts; Escape and an outside click close it
    const guests = page.getByTestId("search-guests");
    await expect(guests).toHaveText("1 oda · 2 yetişkin · 0 çocuk");
    await expect(page.getByTestId("search-adults")).toBeHidden();
    await guests.click(); await expect(page.getByTestId("search-adults")).toBeVisible();
    await page.getByTestId("search-adults").fill("3"); await page.getByTestId("search-adults").dispatchEvent("change");
    await expect(guests).toHaveText("1 oda · 3 yetişkin · 0 çocuk");
    await page.keyboard.press("Escape"); await expect(page.getByTestId("search-adults")).toBeHidden();
    await guests.click(); await expect(page.getByTestId("search-adults")).toBeVisible();
    await page.locator("#pageTitle").click(); await expect(page.getByTestId("search-adults")).toBeHidden();
    // one row at 1440: the six controls share a line (top within 4 px) and come in the owner's order
    const boxes = await page.evaluate(() => ["search-location", "search-dates", "search-guests", "search-nationality-0", "search-residence", "search-submit"]
      .map((id) => { const r = document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect(); return r ? { id, top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left) } : { id, top: -1 }; }));
    const bottoms = boxes.map((b) => b.bottom);
    assert.ok(Math.max(...bottoms) - Math.min(...bottoms) <= 4, role + ": the six controls sit on one line: " + JSON.stringify(boxes));
    assert.deepEqual([...boxes].sort((a, b) => a.left - b.left).map((b) => b.id), boxes.map((b) => b.id), role + ": order location, dates, guests, nationality, residence, search");
    // the Hotelbeds developer switch
    if (role === "system_admin") {
      await expect(page.locator('input[name="supplier_test"]')).toBeHidden();
      await page.getByTestId("search-more").click(); await expect(page.locator('input[name="supplier_test"]')).toBeVisible();
    } else await expect(page.locator('input[name="supplier_test"]')).toHaveCount(0);
    await context.close();
  }
  // 390 px: no sideways scroll, the guests panel fits
  const { page, context } = await open(browser, { width: 390 });
  await page.getByTestId("search-guests").click();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "390: no sideways scroll");
  await context.close();
  console.log("ok - hotel search: one row at 1440 in order, guests one closed field (summary, in place, Escape / outside close), Hotelbeds switch only behind ⋯ for the operator, 390 px");
} finally { await browser.close(); server.close(); }
