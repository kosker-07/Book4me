// #1589 item 4 (owner 29 Nov 22:05 TRT): nationality and residence are picked from a country list in the screen language, never typed as an ISO
// code; the request still carries ISO-2. Hotel search: pick "Almanya" in TR -> nationalities ["DE"]; typing filters the list; keyboard
// (arrows + Enter, Escape); no visible "ISO" anywhere on the search form; booking guest form and package form use the same picker; ar + 390 px.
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
const offer = { quoteId: "q1", hotel: { id: "h1", name: "Alpha Hotel", location: "Antalya", category: "5" }, room: { name: "Room" }, board: "All Inclusive",
  cancellationPolicy: { freeUntilDays: 5 }, paymentTerms: { dueDaysBeforeCheckIn: 7 }, checkIn: "2026-12-10", checkOut: "2026-12-13", rooms: 1, nationalities: ["DE"], total: "900", currency: "EUR", payment: { currency: "EUR", total: "900" } };

async function open(browser, { language = "tr", width = 1440, page: route = "search" } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, locale: language });
  await context.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
  const page = await context.newPage(); const calls = [];
  await page.route("**/api/**", (r) => { const req = r.request(); const { pathname } = new URL(req.url());
    const profile = { id: "ag", userId: "ag", role: "sub_agency", agencyId: "a1", language };
    if (req.method() !== "GET") { try { calls.push({ pathname, body: JSON.parse(req.postData()) }); } catch { calls.push({ pathname }); } }
    if (pathname === "/api/auth/session") return r.fulfill({ json: { ...profile, authenticated: true } });
    if (pathname === "/api/me") return r.fulfill({ json: profile });
    if (pathname === "/api/agency/searches") return r.fulfill({ json: { results: [offer], pagination: { page: 1, limit: 50, total: 1, hasMore: false } } });
    return r.fulfill({ json: { items: [] } }); });
  await page.goto(origin + "/?page=" + route); await page.locator("#view").waitFor();
  return { page, calls, context };
}
const browser = await chromium.launch();
try {
  // 1. TR: the nationality shows a country name, typing "alm" lists Almanya first, a click picks it, the request carries DE
  let { page, calls, context } = await open(browser);
  const nat = page.getByTestId("search-nationality-0");
  await expect(nat).toHaveValue("Türkiye");
  await nat.click(); await nat.fill("alm");
  const list = page.getByTestId("search-nationality-0-list");
  await expect(list).toBeVisible(); await expect(list.getByRole("option").first()).toHaveText("Almanya");
  await list.getByRole("option").first().click(); // "Almanya", asserted above
  await expect(nat).toHaveValue("Almanya"); await expect(list).toBeHidden();
  // residence: keyboard, arrows + Enter; Escape closes
  const res = page.getByTestId("search-residence");
  await res.click(); await res.fill("krall"); await page.keyboard.press("ArrowDown"); await page.keyboard.press("ArrowUp"); await page.keyboard.press("Enter");
  await expect(res).toHaveValue("Birleşik Krallık");
  await res.click(); await expect(page.getByTestId("search-residence-list")).toBeVisible(); await page.keyboard.press("Escape"); await expect(page.getByTestId("search-residence-list")).toBeHidden();
  // no "ISO" on the search form, nowhere visible
  expect(await page.locator("#view").innerText()).not.toMatch(/ISO/);
  for (const t of await page.locator("#view [title]").evaluateAll((els) => els.map((e) => e.title))) expect(t).not.toMatch(/ISO/);
  await page.getByTestId("search-submit").click();
  await expect.poll(() => calls.find((c) => c.pathname === "/api/agency/searches")?.body?.nationalities).toEqual(["DE"]);
  // the booking guest form: the same picker, preset to the search's nationality (the server checks they match)
  await page.getByTestId("book-button").first().click();
  await expect(page.getByTestId("guest-nationality")).toHaveValue("Almanya");
  expect(await page.locator("#view").innerText()).not.toMatch(/ISO/);
  await context.close();
  // 1b. #1591 review 2: a half-typed name that was not picked: the message asks to choose from the list (no "code"), no request is sent
  ({ page, calls, context } = await open(browser, { language: "en" }));
  await page.getByTestId("search-nationality-0").click(); await page.getByTestId("search-nationality-0").fill("Ger");
  await page.getByTestId("search-submit").click();
  await expect(page.locator("#toast")).toHaveText("Choose the party's nationality from the list.");
  expect(calls.filter((c) => c.pathname === "/api/agency/searches")).toHaveLength(0);
  await context.close();
  // 2. Arabic at 390 px: names in Arabic, the list fits, no sideways scroll
  ({ page, context } = await open(browser, { language: "ar", width: 390 }));
  await expect(page.getByTestId("search-nationality-0")).toHaveValue("تركيا");
  await page.getByTestId("search-nationality-0").click(); await page.getByTestId("search-nationality-0").fill("ألم");
  await expect(page.getByTestId("search-nationality-0-list").getByRole("option").first()).toHaveText("ألمانيا");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "ar 390: no sideways scroll");
  await context.close();
  // 3. the package form uses the same picker for nationality and residence
  ({ page, context } = await open(browser, { language: "en" }));
  await page.getByRole("tab", { name: "Packages", exact: true }).click(); await page.locator("#product-packages").waitFor();
  for (const id of ["pkg-nationality", "pkg-residence"]) { const f = page.getByTestId(id); await f.click(); await f.fill("germ"); await expect(page.getByTestId(id + "-list").getByRole("option").first()).toHaveText("Germany"); await page.keyboard.press("Enter"); await expect(f).toHaveValue("Germany"); }
  expect(await page.locator("#product-packages").innerText()).not.toMatch(/ISO/);
  await context.close();
  console.log("ok - country picker: names in the screen language, search filters, mouse + keyboard, ISO-2 sent (DE), no ISO on screen, package form, ar 390 px");
} finally { await browser.close(); server.close(); }
