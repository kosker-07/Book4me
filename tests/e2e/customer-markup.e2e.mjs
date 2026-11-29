// MARKUP-2 (#1144, S1-270..276): the customer profit % field, the customer price and "Hide net price". Server contract of feature/markup-1-customer-markup, API mocked.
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
const offer = (pct) => ({ quoteId: "q1", hotel: { id: "h1", name: "Sunset Hotel", location: "Antalya", category: "5" }, room: { name: "Room" }, board: "All Inclusive", cancellationPolicy: { freeUntilDays: 5 }, paymentTerms: { dueDaysBeforeCheckIn: 7 }, checkIn: "2026-12-10", checkOut: "2026-12-13", rooms: 1, nationalities: ["TR"], total: "300.00", currency: "EUR", payment: { currency: "USD", total: "330.00" } /* CHANGED on purpose (#1219 REJ-FIX): a payment currency different from the offer, so the payment line is exercised */, nights: [{ date: "2026-12-10", price: "100", allRooms: true }], ...(pct === null ? {} : { customerPrice: "337.50", customerMarkupPct: pct }) });
async function open(context, role, { settings = { userPct: null, defaultPct: 12.5 }, answerPct = true } = {}) {
  const page = await context.newPage(); const calls = [];
  const profile = { id: "u1", userId: "u1", role, agencyId: role === "sub_agency" ? "a1" : role === "master_agency" ? "d1" : null, language: "en" };
  await page.route("**/api/**", async (route) => {
    const req = route.request(), { pathname } = new URL(req.url()), method = req.method(); const J = (o, s = 200) => route.fulfill({ status: s, json: o });
    const body = req.postData() ? JSON.parse(req.postData()) : undefined; if (method !== "GET") calls.push({ method, path: pathname, body });
    if (pathname === "/api/auth/session") return J({ ...profile, authenticated: true }); if (pathname === "/api/me") return J(profile);
    if (pathname === "/api/dmc/permissions") return J({ modules: { hotel: true, reservations: true } });
    if (pathname === "/api/agency/markup-settings") return J(settings);
    if (pathname === "/api/agency/searches") return J({ results: [offer(answerPct && body?.customerMarkupPct !== undefined ? body.customerMarkupPct : null)], pagination: { page: 1, limit: 50, total: 1, hasMore: false } });
    if (pathname === "/api/agency/bookings/b1") return J({ id: "b1", booking_no: "B4B-1", status: "confirmed", check_in: "2026-12-10", check_out: "2026-12-13", total: "300.00", currency: "EUR", customerPrice: "337.50", customerMarkupPct: 12.5 });
    return J({ items: [] });
  });
  await page.goto(origin + "/?page=search");
  return { page, calls };
}
let browser;
try {
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US" });
  await context.addInitScript(() => { try { localStorage.setItem("bed4book.language", "en"); localStorage.setItem("b4b-lang", "en"); } catch {} });
  { // sub-agency: prefilled from the agency default, the request carries the number, the customer price leads, the net line follows the switch
    const { page, calls } = await open(context, "sub_agency");
    await expect(page.getByTestId("markup-pct")).toHaveValue("12.5");
    await page.getByTestId("search-submit").click();
    await expect(page.getByTestId("result-card")).toHaveCount(1);
    const req = calls.find((c) => c.path === "/api/agency/searches").body; expect(req.customerMarkupPct).toBe(12.5);
    await expect(page.getByTestId("result-card").locator(".price")).toHaveText(/337/); await expect(page.getByTestId("customer-price-label")).toBeVisible();
    await expect(page.getByTestId("net-line")).toContainText("300"); await expect(page.getByTestId("net-line")).toContainText("profit 12.5%");
    // #1219 REJ-FIX: with the net side visible the per-night and payment-currency lines stay
    await expect(page.getByTestId("per-night")).toContainText("100"); await expect(page.getByTestId("pay-amount")).toContainText("330");
    await page.getByTestId("hide-net").check(); // redraws without the net line and without the profit %
    await expect(page.getByTestId("per-night")).toHaveCount(0); await expect(page.getByTestId("pay-amount")).toHaveCount(0); // hidden only with the switch on
    await expect(page.getByTestId("net-line")).toHaveCount(0); await expect(page.getByTestId("result-card")).not.toContainText("300"); await expect(page.getByTestId("result-card")).not.toContainText("profit");
    await page.getByTestId("result-detail").click(); await expect(page.getByTestId("customer-total")).toContainText("337"); await expect(page.getByTestId("net-total")).toHaveCount(0);
    await page.reload(); await expect(page.getByTestId("hide-net")).toBeChecked(); // remembered for this user
    await page.getByTestId("hide-net").uncheck(); await page.getByTestId("search-submit").click(); await expect(page.getByTestId("net-line")).toBeVisible();
    await page.getByTestId("book-button").click(); await expect(page.getByTestId("customer-total")).toContainText("337"); await expect(page.getByTestId("net-total")).toContainText("300");
    await page.close(); }
  { // invalid input: refused in the page, no request
    const { page, calls } = await open(context, "sub_agency"); await page.getByTestId("markup-pct").fill("101"); await expect(page.getByTestId("markup-error")).toContainText("0 to 100");
    await page.getByTestId("search-submit").click(); expect(calls.filter((c) => c.path === "/api/agency/searches")).toHaveLength(0);
    await page.getByTestId("markup-pct").fill("12.345"); await expect(page.getByTestId("markup-error")).toBeVisible(); await page.getByTestId("markup-pct").fill("");
    await page.getByTestId("search-submit").click(); await expect(page.getByTestId("result-card")).toHaveCount(1); // empty = no markup: the request has no field and the card shows the net price
    expect("customerMarkupPct" in calls.find((c) => c.path === "/api/agency/searches").body).toBe(false); await expect(page.getByTestId("customer-price-label")).toHaveCount(0);
    await page.close(); }
  { // the user's own last value wins over the default
    const { page } = await open(context, "sub_agency", { settings: { userPct: 7, defaultPct: 12.5 } }); await expect(page.getByTestId("markup-pct")).toHaveValue("7"); await page.close(); }
  { // the other live tabs keep the field, disabled, with the soon state (Flights is not shown to this sub-agency: its module is off, no dead tab)
    const { page } = await open(context, "sub_agency"); await expect(page.getByRole("tab", { name: "Flights" })).toHaveCount(0);
    for (const [tab, panel] of [["Packages", "#product-packages"], ["Transfer", "#product-transfer"], ["Tours", "#product-tours"]]) {
      await page.getByRole("tab", { name: tab }).click(); await expect(page.locator(panel + " [data-testid=markup-pct-soon]"), tab).toBeDisabled(); await expect(page.locator(panel + " [data-testid=markup-soon]"), tab).toContainText("when this search is connected"); }
    await page.close(); }
  { // the booking record shows the customer price (and the net line only while the switch is off)
    const { page } = await open(context, "sub_agency"); await page.goto(origin + "/?page=booking-detail&id=b1");
    await expect(page.getByTestId("customer-total")).toContainText("337"); await expect(page.getByTestId("net-total")).toContainText("300"); await page.close(); }
  // DMC and operator never see the field
  for (const role of ["master_agency", "system_admin"]) { const { page } = await open(context, role); await page.waitForTimeout(800); await expect(page.getByTestId("markup-pct"), role).toHaveCount(0); await expect(page.getByTestId("hide-net"), role).toHaveCount(0); await expect(page.getByTestId("markup-soon"), role).toHaveCount(0); await page.close(); }
  await context.close();
  for (const [language, width] of [["tr", 1440], ["ar", 1440], ["ru", 1440], ["en", 390]]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: language });
    await ctx.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
    const page = await ctx.newPage(); const profile = { id: "u1", userId: "u1", role: "sub_agency", agencyId: "a1", language };
    await page.route("**/api/**", (r) => { const { pathname } = new URL(r.request().url()); if (pathname === "/api/auth/session") return r.fulfill({ json: { ...profile, authenticated: true } }); if (pathname === "/api/me") return r.fulfill({ json: profile }); if (pathname === "/api/agency/markup-settings") return r.fulfill({ json: { userPct: 5, defaultPct: null } }); if (pathname === "/api/agency/searches") return r.fulfill({ json: { results: [offer(5)], pagination: { page: 1, limit: 50, total: 1, hasMore: false } } }); return r.fulfill({ json: { items: [] } }); });
    await page.goto(origin + "/?page=search"); await page.getByTestId("search-submit").click(); await expect(page.getByTestId("result-card")).toHaveCount(1);
    await expect(page.locator("#view")).not.toContainText(/\bmk\.[a-zA-Z]/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), language + " " + width).toBe(true); await ctx.close();
  }
  console.log("ok - customer markup: field + prefill, request number, customer price, hide net (remembered), validation, soon tabs, roles, 4 languages, 390 px");
} finally { await browser?.close(); server.close(); }
