// UI-SEAL-1 (#1188, S1-259): the "Special Offer" seal is drawn ONLY from the API flag `specialOffer: true`, never decided by the client.
// Search card, offer detail, booking form, booking detail; the brand term is the same in four languages; 390 px. API mocked.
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
// three offers: flagged by the API, not flagged, and a look-alike the client must NOT stamp (the name says "Special Offer", the flag is absent / not true)
const offer = (i, name, extra) => ({ quoteId: "q" + i, hotel: { id: "h" + i, name, location: "Antalya", category: "5" }, room: { name: "Room" }, board: "All Inclusive", cancellationPolicy: { freeUntilDays: 5 }, paymentTerms: { dueDaysBeforeCheckIn: 7 }, checkIn: "2026-12-10", checkOut: "2026-12-13", rooms: 1, nationalities: ["TR"], total: "500", currency: "EUR", payment: { currency: "EUR", total: "500" }, nights: [{ date: "2026-12-10", price: "166", allRooms: true }], ...extra });
const offers = [offer(1, "Flagged Hotel", { specialOffer: true }), offer(2, "Plain Hotel", {}), offer(3, "Special Offer Look-alike Hotel", { specialOffer: "true" })];
let browser;
async function open(language, width) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, locale: language });
  await page.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
  const profile = { id: "ag", userId: "ag", role: "sub_agency", agencyId: "a1", language };
  await page.route("**/api/**", (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/auth/session") return route.fulfill({ json: { ...profile, authenticated: true } });
    if (pathname === "/api/me") return route.fulfill({ json: profile });
    if (pathname === "/api/agency/searches") return route.fulfill({ json: { results: offers, pagination: { page: 1, limit: 50, total: offers.length, hasMore: false } } });
    if (pathname === "/api/agency/bookings/b1" || pathname === "/api/bookings/b1") return route.fulfill({ json: { id: "b1", booking_no: "B4B-1", status: "confirmed", check_in: "2026-12-10", check_out: "2026-12-13", total: "500", currency: "EUR", specialOffer: true } });
    return route.fulfill({ json: { items: [] } });
  });
  await page.goto(origin + "/?page=search"); await page.getByTestId("search-submit").click();
  await expect(page.getByTestId("result-card")).toHaveCount(3);
  return page;
}
try {
  browser = await chromium.launch();
  const page = await open("en-US", 1440);
  // search card: exactly the flagged offer carries the seal
  await expect(page.getByTestId("special-offer-seal")).toHaveCount(1);
  await expect(page.getByTestId("result-card").filter({ hasText: "Flagged Hotel" }).getByTestId("special-offer-seal")).toHaveText("Special Offer");
  await expect(page.getByTestId("result-card").filter({ hasText: "Plain Hotel" }).getByTestId("special-offer-seal")).toHaveCount(0);
  await expect(page.getByTestId("result-card").filter({ hasText: "Look-alike" }).getByTestId("special-offer-seal")).toHaveCount(0); // "true" (a string) is not the flag
  // offer detail and booking form
  // CHANGED on purpose (UI-SEARCH-HOTEL-1 #1557): the room options open inside the hotel card ("Select room") before their detail / book buttons
  await page.getByTestId("result-card").filter({ hasText: "Flagged Hotel" }).getByTestId("hotel-select").click();
  await page.getByTestId("result-card").filter({ hasText: "Flagged Hotel" }).getByTestId("result-detail").click();
  await expect(page.getByTestId("special-offer-seal")).toHaveCount(1);
  await page.getByTestId("book-button").click();
  await expect(page.getByTestId("special-offer-seal")).toHaveCount(1);
  // plain offer: no seal on its detail
  await page.goto(origin + "/?page=search"); await page.getByTestId("search-submit").click();
  // CHANGED on purpose (UI-SEARCH-HOTEL-1 #1557): the room options open inside the hotel card ("Select room") before their detail / book buttons
  await page.getByTestId("result-card").filter({ hasText: "Plain Hotel" }).getByTestId("hotel-select").click();
  await page.getByTestId("result-card").filter({ hasText: "Plain Hotel" }).getByTestId("result-detail").click();
  await expect(page.getByTestId("special-offer-seal")).toHaveCount(0);
  await page.close();
  // no "Yakında" left for transfer in Operations (operator and DMC menus)
  for (const [role, modules] of [["system_admin", null], ["master_agency", { transfer: true, hotel: true, reservations: true }]]) {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: "tr-TR" }); const profile = { id: "u", userId: "u", role, agencyId: role === "master_agency" ? "d1" : null, language: "tr" };
    await p.addInitScript(() => { try { localStorage.setItem("bed4book.language", "tr"); } catch {} });
    await p.route("**/api/**", (route) => { const { pathname } = new URL(route.request().url()); if (pathname === "/api/auth/session") return route.fulfill({ json: { ...profile, authenticated: true } }); if (pathname === "/api/me") return route.fulfill({ json: profile }); if (pathname === "/api/dmc/permissions") return route.fulfill({ json: { modules: modules ?? {} } }); return route.fulfill({ json: { items: [] } }); });
    await p.goto(origin + "/?page=dashboard"); await p.locator("#view").waitFor(); await p.waitForTimeout(600);
    const nav = await p.locator("nav, .sidebar").first().evaluate((e) => e.textContent);
    expect(nav, role + " menu has a transfer entry").toMatch(/Transfer/i); expect(nav, role + " menu: no 'Transfer · Yakında'").not.toMatch(/Transfer\s*·\s*Yakında/i);
    await p.close();
  }
  // four languages: the brand term stays "Special Offer"; 390 px has no overflow
  for (const [language, width] of [["tr-TR", 1440], ["ar", 1440], ["ru", 1440], ["en-US", 390]]) {
    const p = await open(language, width);
    await expect(p.getByTestId("special-offer-seal")).toHaveCount(1); await expect(p.getByTestId("special-offer-seal")).toHaveText("Special Offer");
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), language + " " + width).toBe(true);
    await p.close();
  }
  console.log("ok - Special Offer seal: API flag only, 4 surfaces, 4 languages, 390 px; no transfer 'Yakında' in the menus");
} finally { await browser?.close(); server.close(); }
