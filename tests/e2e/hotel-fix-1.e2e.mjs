// UI-HOTEL-FIX-1 (#1540, owner review 29 Nov): hotel search and contract screens. Mocked API, one run per role (operator and DMC use the same screens).
//  1. the range calendar is clickable above the result cards and above the empty state
//  2. Back from another screen restores the last search (form values, results, scroll)
//  3. the contract detail is a read view (facts, rate plans, rules), never JSON
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { expect } from "playwright/test";

expect.configure({ timeout: 20000 });
const origin = "http://hotel-fix-1.test";
const browser = await chromium.launch();
const offer = (id, name, body) => ({ quoteId: id, hotel: { name }, source: "own", checkIn: body.checkIn, checkOut: body.checkOut, rooms: body.rooms, total: 100, currency: "EUR" });
const contract = { id: "c1", code: "SUMMER26", name: "Summer 2026", currency: "EUR", valid_from: "2026-05-01", valid_to: "2026-10-31", seller_legal_name: "Rixos Tourism AS", status: "active", is_default: true, max_stay_nights: 14,
  ratePlans: [{ id: "p1", room_name: "Deluxe", board_name: "All inclusive", currency: "EUR", active: true }], nationalityRules: [{ id: "r1", rule_type: "allow", country_code: "DE" }] };
try {
  for (const role of ["back_office", "master_agency"]) {
    const page = await browser.newPage({ locale: "en-US", viewport: { width: 1280, height: 900 } });
    let empty = false; const searches = [];
    await page.route("**/*", async (route) => {
      const { origin: requestOrigin, pathname } = new URL(route.request().url());
      if (requestOrigin !== origin) return route.abort();
      if (pathname === "/api/auth/session") return route.fulfill({ json: { authenticated: true, userId: "user", role, language: "en" } });
      if (pathname === "/api/me") return route.fulfill({ json: {} });
      if (pathname === "/api/agency/searches") {
        const body = route.request().postDataJSON(); searches.push(body);
        return route.fulfill({ json: { results: empty ? [] : [offer("q1", "Rixos Premium", body), offer("q2", "Calista Luxury", body)], pagination: { page: 1, hasMore: false } } });
      }
      if (pathname === "/api/dmc/permissions") return route.fulfill({ json: { modules: { hotel: true, reservations: true, finance: true, transfer: true, tour: true, reports: true } } }); // a DMC sees the screens its modules allow
      if (pathname === "/api/admin/contracts/c1") return route.fulfill({ json: contract });
      if (pathname.startsWith("/api/")) return route.fulfill({ json: { items: [] } });
      const file = pathname === "/" ? "/index.html" : pathname;
      return route.fulfill({ path: fileURLToPath(new URL("../../web" + file, import.meta.url)) });
    });
    await page.addInitScript(() => { try { localStorage.setItem("bed4book.language", "en"); localStorage.setItem("b4b-lang", "en"); } catch {} });

    // 1. the calendar above the results and above the empty state
    await page.goto(origin + "/?page=search");
    const clickableDay = async (label) => {
      await page.getByTestId("search-dates").click();
      const calendar = page.locator(".b4b-calendar:not([hidden])").first();
      await expect(calendar, label + ": the calendar opens").toBeVisible();
      const days = calendar.locator(".b4b-calendar-grid button:not([disabled])");
      const second = days.nth(Math.min(9, (await days.count()) - 1)); // second week of the first month
      const box = await second.boundingBox();
      const onTop = await second.evaluate((el, [x, y]) => { const hit = document.elementFromPoint(x, y); return !!hit && (hit === el || el.contains(hit)); }, [box.x + box.width / 2, box.y + box.height / 2]);
      assert.ok(onTop, role + " " + label + ": the day button is on top, not covered by a card");
      await second.click(); // a real click must reach it
    };
    await page.getByTestId("search-submit").click();
    await expect(page.getByTestId("result-card").first()).toBeVisible();
    await clickableDay("with results");
    empty = true;
    await page.getByTestId("search-submit").click();
    await expect(page.getByTestId("result-card")).toHaveCount(0);
    await clickableDay("empty state");
    empty = false;

    // 2. Back restores the last search
    await page.getByTestId("search-location").fill("Rixos");
    await page.getByTestId("search-submit").click();
    await expect(page.getByTestId("result-card")).toHaveCount(1); // the location filter keeps the hotel named Rixos
    const checkIn = searches.at(-1).checkIn;
    await page.evaluate(() => { history.pushState(null, "", "/?page=bookings"); window.dispatchEvent(new PopStateEvent("popstate")); });
    await expect(page.getByTestId("search-submit")).toHaveCount(0); // we are on another screen
    await page.goBack();
    await expect(page.getByTestId("result-card")).toHaveCount(1); // same rows as before leaving, restored from the session
    await expect(page.getByTestId("search-location")).toHaveValue("Rixos");
    assert.equal(await page.getByTestId("search-dates").evaluate((el) => el.dataset.checkin), checkIn, role + ": the dates are the searched dates");

    // 3. the contract detail is a read view, never JSON
    await page.goto(origin + "/?page=contract-detail&id=c1");
    const facts = page.getByTestId("contract-facts");
    await expect(facts).toBeVisible();
    for (const text of ["SUMMER26", "Summer 2026", "EUR", "2026-05-01", "Rixos Tourism AS", "14"]) await expect(facts).toContainText(text);
    await expect(page.getByTestId("contract-plans").locator("tbody tr")).toHaveCount(1);
    await expect(page.getByTestId("contract-rules").locator("tbody tr")).toHaveCount(1);
    assert.equal(await page.locator("pre").count(), 0, role + ": no JSON block on the contract detail");
    assert.equal(await page.getByText(/[{}"]\w+"\s*:/).count(), 0, role + ": no JSON text on the screen");
    await page.close();
  }
  console.log("ok - hotel fix 1: calendar clickable above the cards, Back restores the search, contract detail without JSON (operator and DMC)");
} finally {
  await browser.close();
}
