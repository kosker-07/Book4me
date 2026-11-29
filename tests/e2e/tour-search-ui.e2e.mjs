// UI-TOUR-1 part 2 (#1191): the Turlar search tab on the real routes of PR #1221 (search, booking). API mocked.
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
const T1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", T2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", H1 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const offers = [
  { tourId: T1, departureId: "d1", date: "2026-12-10", name: "Pamukkale", region: "Antalya", kind: "group", durationMinutes: 600, languages: ["EN", "RU"], startTime: "07:30", included: "Lunch", excluded: "Drinks", minPax: 2, maxPax: 40, specialOffer: true, capacity: 40, seatsLeft: 2, pickupPoints: [{ hotelId: H1, region: null, time: "06:30" }, { hotelId: null, region: "Belek", time: "06:50" }], cancellation: [{ daysBefore: 3, feePercent: 0 }, { daysBefore: 1, feePercent: 50 }], currency: "EUR", price: { net: 9000, platformMargin: 500, buyerMarkup: 1000, total: 12000, totalFormatted: "120.00" }, quoteId: "q1" },
  { tourId: T2, departureId: "d2", date: "2026-12-10", name: "Boat trip", region: "Bodrum", kind: "group", durationMinutes: 240, languages: ["EN"], startTime: "10:00", included: "", excluded: "", minPax: 1, maxPax: 20, specialOffer: false, capacity: 20, seatsLeft: 12, pickupPoints: [], cancellation: [{ daysBefore: 2, feePercent: 100 }], currency: "EUR", price: { net: 3000, platformMargin: 100, buyerMarkup: 200, total: 3300, totalFormatted: "33.00" }, quoteId: "q2" },
];
let browser;
async function open(context, role, { search = "ok", bookFail = null, language = "en" } = {}) {
  const page = await context.newPage(); const calls = []; const urls = [];
  const profile = { id: "u", userId: "u", role, agencyId: role === "sub_agency" ? "s1" : role === "master_agency" ? "d1" : null, language };
  await page.route("**/api/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), method = req.method(); const J = (o, s = 200) => route.fulfill({ status: s, json: o });
    const body = req.postData() ? JSON.parse(req.postData()) : undefined; urls.push(method + " " + u.pathname); if (method !== "GET") calls.push({ method, path: u.pathname, body, headers: req.headers() });
    if (u.pathname === "/api/auth/session") return J({ ...profile, authenticated: true }); if (u.pathname === "/api/me") return J(profile);
    if (u.pathname === "/api/dmc/permissions") return J({ modules: { hotel: true, tour: true } });
    if (u.pathname === "/api/agency/tours/search") { if (search === "forbidden") return J({ error: "FORBIDDEN" }, 403); if (search === "disabled") return J({ error: "TOUR_NOT_ENABLED" }, 403); if (search === "empty") return J({ results: [] }); if (search === "invalid") return J({ error: "VALIDATION_FAILED", fields: { date: "YYYY-MM-DD" } }, 400); return J({ results: offers }); }
    if (u.pathname === "/api/agency/tour-bookings" && method === "POST") { if (bookFail) return J({ error: bookFail }, 409); return J({ bookingId: "bk1", bookingNo: "B4B-00000042", status: body.guest.lastName === "TESTCREDIT" ? "awaiting_credit_approval" : "pending", total: "120.00", currency: "EUR", fee: null }, 201); }
    return J({ items: [] });
  });
  await page.goto(origin + "/?page=search");
  return { page, calls, urls };
}
async function search(page, { date = "2026-12-10", guests = "2", kids = 0 } = {}) {
  await page.getByRole("tab", { name: /Tours|Turlar|الجولات|Туры/ }).click();
  const form = page.getByTestId("tour-search"); await form.locator('[name="tours-date"]').fill(date);
  await form.locator("details.compact-guest-picker summary").click(); await form.locator('[name="tours-guests"]').fill(guests); if (kids) { await form.locator('[name="tours-children"]').fill(String(kids)); await form.locator('[name="tours-children"]').dispatchEvent("change"); for (let i = 0; i < kids; i++) await form.locator(`[name="tours-child-age-${i}"]`).selectOption("7"); }
  await form.locator('button[type=submit]').click();
}
try {
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US" });
  await context.addInitScript(() => { try { localStorage.setItem("bed4book.language", "en"); localStorage.setItem("b4b-lang", "en"); } catch {} });
  { const { page, calls } = await open(context, "sub_agency");
    // before a search the existing disabled filters stay; the markup field is untouched
    await page.getByRole("tab", { name: "Tours" }).click(); await expect(page.getByTestId("tour-filters")).toBeVisible(); await expect(page.getByTestId("tour-filter-duration")).toBeDisabled();
    await search(page, { kids: 1 });
    const cards = page.getByTestId("tsr-offer"); await expect(cards).toHaveCount(2);
    expect(calls.find((c) => c.path === "/api/agency/tours/search").body).toEqual({ date: "2026-12-10", adults: 2, childAges: [7], infants: 0 });
    await expect(page.getByTestId("tour-filters")).toHaveCount(0); await expect(page.getByTestId("tsr-filters")).toBeVisible(); // live filters replace the disabled ones
    // Special Offer is the API flag only; seats left; pick-ups; cancellation; the sale total only (no net, margin or markup amounts)
    await expect(page.getByTestId("special-offer-seal")).toHaveCount(1); await expect(cards.first()).toContainText("Pamukkale"); await expect(cards.first().getByTestId("tsr-seats")).toContainText("2 of 40"); await expect(cards.first().getByTestId("tsr-pickups")).toContainText("Belek · 06:50"); await expect(cards.first().getByTestId("tsr-pickups")).toContainText("Hotel pick-up · 06:30");
    await expect(cards.first().getByTestId("tsr-cancel")).toContainText("50% fee within 1 days"); await expect(cards.first().getByTestId("tsr-price")).toHaveText("120.00 EUR");
    await expect(page.locator("#view")).not.toContainText("90.00"); await expect(page.locator("#view")).not.toContainText("9000"); await expect(page.locator("#view")).not.toContainText(/platform margin|buyer markup/i);
    // filters from the response
    await page.getByTestId("tsr-filter-language").selectOption("RU"); await expect(cards).toHaveCount(1); await page.getByTestId("tsr-filter-clear").click(); await expect(cards).toHaveCount(2);
    await page.getByTestId("tsr-filter-cancel").selectOption("free"); await expect(cards).toHaveCount(1); await page.getByTestId("tsr-filter-clear").click(); await page.getByTestId("tsr-filter-price").fill("50"); await expect(cards).toHaveCount(1); await expect(cards.first()).toContainText("Boat trip"); await page.getByTestId("tsr-filter-clear").click();
    // booking: summary (voucher preview), idempotency key, quote, guest, pickup, language; standalone and added to a hotel booking
    await cards.first().getByTestId("tsr-book").click(); await expect(page.getByTestId("tsr-summary")).toContainText("Pamukkale · 2026-12-10 07:30"); await expect(page.getByTestId("tsr-summary")).toContainText("120.00 EUR");
    await page.getByTestId("tsr-pickup").selectOption("1"); await expect(page.getByTestId("tsr-summary")).toContainText("Belek · 06:50"); await page.getByTestId("tsr-language").selectOption("RU");
    await page.getByTestId("tsr-first").fill("Test"); await page.getByTestId("tsr-last").fill("TESTCREDIT"); await page.getByTestId("tsr-parent").fill("11111111-1111-4111-8111-111111111111"); await page.getByTestId("tsr-send").click();
    await expect(page.getByTestId("tsr-confirmation")).toContainText("B4B-00000042"); await expect(page.getByTestId("tsr-confirmation")).toContainText("Awaiting credit approval");
    const post = calls.find((c) => c.path === "/api/agency/tour-bookings"); expect(post.headers["idempotency-key"]).toBeTruthy();
    expect(post.body).toEqual({ quoteId: "q1", guest: { firstName: "Test", lastName: "TESTCREDIT" }, parentBookingId: "11111111-1111-4111-8111-111111111111", language: "RU", pickup: { region: "Belek" } });
    await page.close(); }
  { const { page } = await open(context, "sub_agency", { search: "empty" }); await search(page); await expect(page.getByTestId("tsr-none")).toContainText("No tour"); await page.close(); }
  { const { page } = await open(context, "sub_agency", { search: "disabled" }); await search(page); await expect(page.getByTestId("tsr-muted")).toContainText("not enabled"); await page.close(); }
  { const { page } = await open(context, "sub_agency", { search: "forbidden" }); /* the route answers 403 FORBIDDEN to a caller that is not a buyer */ await search(page); await expect(page.getByTestId("tsr-muted")).toContainText("sub-agencies"); await page.close(); }
  { const { page } = await open(context, "sub_agency", { bookFail: "QUOTE_EXPIRED" }); await search(page); await page.getByTestId("tsr-offer").first().getByTestId("tsr-book").click(); await page.getByTestId("tsr-first").fill("A"); await page.getByTestId("tsr-last").fill("B"); await page.getByTestId("tsr-send").click(); await expect(page.locator("body")).toContainText("price expired"); await expect(page.getByTestId("tsr-send")).toBeEnabled(); await page.close(); }
  await context.close();
  for (const [language, width] of [["tr", 1440], ["ar", 1440], ["ru", 1440], ["en", 390]]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: language });
    await ctx.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
    const { page } = await open(ctx, "sub_agency", { language }); await page.locator("#tab-tours").click(); const form = page.getByTestId("tour-search"); await form.locator('[name="tours-date"]').fill("2026-12-10"); await form.locator("button[type=submit]").click();
    await expect(page.getByTestId("tsr-offer").first()).toBeVisible(); await page.getByTestId("tsr-offer").first().getByTestId("tsr-book").click(); await expect(page.getByTestId("tsr-summary")).toBeVisible(); await page.waitForTimeout(300);
    await expect(page.locator("#view")).not.toContainText(/\btsr\.[a-zA-Z]/); expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), language + " " + width).toBe(true); await ctx.close();
  }
  console.log("ok - tour search: request body, live filters, Special Offer flag, seats, pick-ups, cancellation, sale total only, booking with summary + idempotency key + pickup + language + parent booking, credit approval status, empty / disabled / forbidden / quote-expired, 4 languages, 390 px");
} finally { await browser?.close(); server.close(); }
