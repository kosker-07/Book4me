// UI-SEARCH-HOTEL-1 (#1557, owner 29 Nov, S1.32, S1-358 / S1-360): one compact card per hotel with its total price; "Select room" opens the room options
// inside the card (never jumps to booking); the "open in a new tab" link and a double click open the hotel page (?page=hotel, survives a reload);
// the summary counts hotels and room options; the word "teklif" / "offer" is not used on these screens. Mocked API, operator + sub-agency.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { expect } from "playwright/test";

expect.configure({ timeout: 20000 });
const origin = "http://search-hotel.test";
const offer = (q, hotelId, name, room, board, total, body) => ({ quoteId: q, hotel: { id: hotelId, name, location: "Antalya", category: 5 }, room: { name: room }, board, source: "own",
  checkIn: body.checkIn, checkOut: body.checkOut, rooms: body.rooms, total, currency: "EUR", cancellationPolicy: { freeCancellationDays: 3 } });
const browser = await chromium.launch();
const words = { en: /\boffers?\b/i, tr: /teklif/i, ar: /عرض|عروض/, ru: /предложени/i };
try {
  for (const role of ["system_admin", "sub_agency"]) {
    for (const language of ["en", "tr", "ar", "ru"]) {
      const context = await browser.newContext({ locale: language, viewport: { width: language === "ar" ? 390 : 1440, height: 900 } });
      await context.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
      await context.route("**/*", async (route) => {
        const { origin: o, pathname } = new URL(route.request().url());
        if (o !== origin) return route.abort();
        if (pathname === "/api/auth/session") return route.fulfill({ json: { authenticated: true, userId: "u", role, agencyId: role === "sub_agency" ? "a1" : null, language } });
        if (pathname === "/api/me") return route.fulfill({ json: { language } });
        if (pathname === "/api/agency/searches") { const b = route.request().postDataJSON();
          return route.fulfill({ json: { results: [offer("q2", "h1", "Rixos Premium", "Deluxe", "AI", 900, b), offer("q1", "h1", "Rixos Premium", "Standard", "BB", 600, b), offer("q3", "h2", "Calista Luxury", "Family", "HB", 700, b)], pagination: { page: 1, hasMore: false } } }); }
        if (pathname.startsWith("/api/")) return route.fulfill({ json: { items: [] } });
        return route.fulfill({ path: fileURLToPath(new URL("../../web" + (pathname === "/" ? "/index.html" : pathname), import.meta.url)) });
      });
      const page = await context.newPage();
      await page.goto(origin + "/?page=search");
      await page.getByTestId("search-submit").click();
      const cards = page.getByTestId("result-card");
      await expect(cards).toHaveCount(2); // S1-358: one card per hotel (Rixos has two room options)
      const rixos = cards.filter({ hasText: "Rixos Premium" });
      await expect(rixos.locator(".price")).toContainText("600"); // the hotel's cheapest TOTAL
      await expect(page.locator("#searchResults .count")).toContainText("2"); await expect(page.locator("#searchResults .count")).toContainText("3");
      assert.doesNotMatch(await page.locator("#searchResults").innerText(), words[language], role + " " + language + ": no 'offer' word on the results");
      // single click "Select room": the options open inside the card, cheapest first, no jump to booking
      await rixos.getByTestId("hotel-select").click();
      const rows = rixos.getByTestId("room-option");
      await expect(rows).toHaveCount(2);
      await expect(rows.first()).toContainText("Standard"); await expect(rows.nth(1)).toContainText("Deluxe");
      assert.equal(new URL(page.url()).searchParams.get("page"), "search", "stays on the results");
      // the new-tab link opens the hotel page, which survives a reload
      const href = await rixos.getByTestId("hotel-open").getAttribute("href");
      assert.equal(new URL(href).searchParams.get("page"), "hotel");
      if (language === "en") {
        const [popup] = await Promise.all([context.waitForEvent("page"), cards.filter({ hasText: "Calista Luxury" }).locator(".offer-main h2").dblclick()]);
        await popup.waitForLoadState(); assert.equal(new URL(popup.url()).searchParams.get("page"), "hotel"); await popup.close();
        const hotel = await context.newPage(); await hotel.goto(href);
        await expect(hotel.getByTestId("hotel-page")).toContainText("Rixos Premium");
        await expect(hotel.getByTestId("room-option")).toHaveCount(2);
        await hotel.reload(); await expect(hotel.getByTestId("room-option")).toHaveCount(2);
        await hotel.close();
      }
      if (language === "ar") assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "no sideways scroll at 390");
      await context.close();
    }
  }
  console.log("ok - S1-358 / S1-360 one card per hotel, total price, rooms open in place, hotel page in a new tab (reload-safe), no 'offer' word, 4 languages, operator + sub-agency");
} finally {
  await browser.close();
}
