// UI-SEARCH-FIX-2 (#1558, owner 29 Nov, S1.32 §5 / §9, S1-359): supplier cancellation terms ([{amount, from}], Hotelbeds) show as one readable
// line in the user's language on the result and the detail, never JSON; one board chip per filter whatever the case ("AI" vs "ai"). Mocked API.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { expect } from "playwright/test";

expect.configure({ timeout: 20000 });
const origin = "http://search-fix-2.test";
const from = new Date(Date.now() + 5 * 86400000).toISOString();
const offer = (q, id, boardFields, b) => ({ quoteId: q, hotel: { id, name: "Hotel " + q, location: "Antalya", category: 4 }, room: { name: "Double" }, ...boardFields, source: "supplier",
  checkIn: b.checkIn, checkOut: b.checkOut, rooms: b.rooms, total: 500, currency: "EUR", cancellationPolicy: [{ amount: "139.99", from }, { amount: "300", from: new Date(Date.now() + 7 * 86400000).toISOString() }] });
const browser = await chromium.launch();
try {
  for (const language of ["tr", "en", "ar", "ru"]) {
    const page = await browser.newPage({ locale: language, viewport: { width: 1440, height: 900 } });
    await page.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
    await page.route("**/*", async (route) => {
      const { origin: o, pathname } = new URL(route.request().url());
      if (o !== origin) return route.abort();
      if (pathname === "/api/auth/session") return route.fulfill({ json: { authenticated: true, userId: "u", role: "system_admin", language } });
      if (pathname === "/api/me") return route.fulfill({ json: { language } });
      if (pathname === "/api/agency/searches") { const b = route.request().postDataJSON();
        return route.fulfill({ json: { results: [offer("a", "h1", { board: "AI", boardCode: "AI" }, b), offer("b", "h2", { board: "ai" }, b)], pagination: { page: 1, hasMore: false } } }); }
      if (pathname.startsWith("/api/")) return route.fulfill({ json: { items: [] } });
      return route.fulfill({ path: fileURLToPath(new URL("../../web" + (pathname === "/" ? "/index.html" : pathname), import.meta.url)) });
    });
    await page.goto(origin + "/?page=search");
    await page.getByTestId("search-submit").click();
    await expect(page.getByTestId("result-card")).toHaveCount(2);
    // CHANGED on purpose (merge of #1567 with UI-SEARCH-HOTEL-1 #1557): the room options, with their cancellation terms, open inside the hotel card first
    for (const b of await page.getByTestId("hotel-select").all()) await b.click();
    const results = await page.locator("#searchResults").innerText();
    assert.doesNotMatch(results, /[\[{]\s*"?amount|"from"/, language + ": no JSON on the results");
    assert.match(results, /139[.,]99/, language + ": the fee is shown");
    // S1.32 §9: "AI" (boardCode) and "ai" (text only) are one board filter: one checkbox, one chip

    await page.getByRole("checkbox", { name: /^AI/i }).first().check();
    await expect(page.getByTestId("filter-chip")).toHaveCount(1);
    await expect(page.getByTestId("result-card")).toHaveCount(2);
    await page.getByTestId("hotel-select").first().click(); // CHANGED on purpose (merge with #1557): the filter repaints the cards closed
    await page.getByTestId("result-detail").first().click();
    const detail = await page.locator("#view, main").first().innerText();
    assert.doesNotMatch(detail, /[\[{]\s*"?amount|"from"/, language + ": no JSON on the detail");
    assert.match(detail, /139[.,]99/);

    await page.close();
  }
  console.log("ok - S1-359 supplier cancellation terms as text (results + detail, 4 languages), one board chip for AI / ai");
} finally {
  await browser.close();
}
