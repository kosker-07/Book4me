// #1567 REJ-FIX (lead review @385a53b4, S1.32 §5, S1-359): supplier cancellation steps. Card: the fee that applies now and the next step;
// detail: every step (so the highest fee is visible); a step with a missing / null amount is skipped (never "0", never "free"); dates and times are
// the supplier's local time from the offset in "from", not the browser's zone. Mocked API, browser zone forced to Asia/Tokyo to prove it.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { expect } from "playwright/test";

expect.configure({ timeout: 20000 });
const origin = "http://cancel-steps.test";
const year = new Date().getUTCFullYear() + 1;
const future = (d) => `${year}-12-${String(d).padStart(2, "0")}T23:59:00+01:00`;
const past = "2020-01-10T12:00:00+01:00";
const policies = {
  "Future Hotel": [{ amount: "300", from: future(28) }, { amount: "139.99", from: future(20) }], // unsorted on purpose
  "Started Hotel": [{ amount: "139.99", from: past }, { amount: "300", from: future(28) }],
  "Null Hotel": [{ amount: null, from: future(20) }, { from: future(22) }],
};
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ locale: "en", timezoneId: "Asia/Tokyo", viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem("bed4book.language", "en"); localStorage.setItem("b4b-lang", "en"); } catch {} });
  const page = await ctx.newPage();
  await page.route("**/*", async (route) => {
    const { origin: o, pathname } = new URL(route.request().url());
    if (o !== origin) return route.abort();
    if (pathname === "/api/auth/session") return route.fulfill({ json: { authenticated: true, userId: "u", role: "system_admin", language: "en" } });
    if (pathname === "/api/me") return route.fulfill({ json: { language: "en" } });
    if (pathname === "/api/agency/searches") { const b = route.request().postDataJSON();
      return route.fulfill({ json: { results: Object.entries(policies).map(([name, cancellationPolicy], i) => ({ quoteId: "q" + i, hotel: { id: "h" + i, name, location: "Antalya", category: 4 }, room: { name: "Double" }, board: "BB", source: "supplier",
        checkIn: b.checkIn, checkOut: b.checkOut, rooms: b.rooms, total: 500, currency: "EUR", cancellationPolicy })), pagination: { page: 1, hasMore: false } } }); }
    if (pathname.startsWith("/api/")) return route.fulfill({ json: { items: [] } });
    return route.fulfill({ path: fileURLToPath(new URL("../../web" + (pathname === "/" ? "/index.html" : pathname), import.meta.url)) });
  });
  await page.goto(origin + "/?page=search");
  await page.getByTestId("search-submit").click();
  const card = (name) => page.getByTestId("result-card").filter({ hasText: name });
  await expect(page.getByTestId("result-card")).toHaveCount(3);
  for (const name of Object.keys(policies)) {
    await card(name).getByTestId("hotel-select").click();
    await expect(card(name).getByTestId("room-option")).toBeVisible();
  }
  // first step still ahead: free until the FIRST date (sorted), supplier time 23:59 (Tokyo would show 07:59 the next day)
  const fut = await card("Future Hotel").innerText();
  assert.match(fut, /Dec 20|20 Dec/); assert.match(fut, /23:59/); assert.match(fut, /139\.99/); assert.doesNotMatch(fut, /07:59/);
  // first step passed: the fee that applies NOW (139.99) and the next one (300 from 28 Dec 23:59)
  const started = await card("Started Hotel").innerText();
  assert.match(started, /139\.99/); assert.match(started, /300/); assert.match(started, /Dec 28|28 Dec/); assert.doesNotMatch(started, /Free cancellation until/);
  // no usable amount: unspecified, never 0 and never free
  const nul = await card("Null Hotel").innerText();
  assert.doesNotMatch(nul, /\b0[.,]00|Free cancellation/); assert.doesNotMatch(nul, /[\[{]"?amount/);
  // detail: every step, so the highest fee is visible
  await card("Future Hotel").getByTestId("result-detail").click();
  const steps = page.getByTestId("cancel-steps").locator("li");
  await expect(steps).toHaveCount(3); // free until 20 Dec, from 20 Dec: 139.99, from 28 Dec: 300
  await expect(steps.nth(0)).toContainText(/Dec 20|20 Dec/); await expect(steps.nth(1)).toContainText("139.99"); await expect(steps.nth(2)).toContainText("300"); await expect(steps.nth(2)).toContainText("23:59");
  await ctx.close();
  console.log("ok - cancellation steps: now / next on the card, every step on the detail, null amounts skipped, supplier local time");
} finally {
  await browser.close();
}
