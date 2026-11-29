// #1284 REJ-FIX (lead review @0f0d2350): (1) the column picker keeps working after the filter redraws the rows (body cells = header cells, toggling
// still applies); (2) a failed transfer-board refresh leaves nothing to download (S1-115 "rows shown"). Mocked API, no server.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { expect } from "playwright/test";

expect.configure({ timeout: 20000 });
const origin = "http://listfilter-fix.test";
const bookings = ["Rixos", "Calista", "Regnum"].map((h, i) => ({ id: "b" + i, booking_no: "R-" + i, status: "confirmed", check_in: "2026-12-1" + i, hotel_name: h, seller: "Demo", buyer: "Agency A", total: "900.00", currency: "EUR" }));
const jobs = [{ id: "j1", guestName: "Ann Guest", hotel: "Rixos", region: "Antalya", fromPoint: "AYT", toPoint: "Rixos", paxAdult: 2, paxChild: 0, paxInfant: 0, serviceClass: "private", status: "planned", flightNumber: "TK1", flightAt: "2026-12-10T10:00:00Z", pickupAt: "2026-12-10T10:30:00Z" }];
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US", acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem("bed4book.language", "en"); localStorage.setItem("b4b-lang", "en"); } catch {} });
  let boardFails = false;
  const page = await ctx.newPage();
  await page.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== origin) return route.abort();

    if (u.pathname === "/api/auth/session") return route.fulfill({ json: { authenticated: true, id: "u", userId: "u", role: currentRole, agencyId: currentRole === "master_agency" ? "d1" : null, language: "en" } });
    if (u.pathname === "/api/me") return route.fulfill({ json: { language: "en" } });
    if (u.pathname === "/api/dmc/permissions") return route.fulfill({ json: { modules: { hotel: true, transfer: true, tour: true, reservations: true } } });
    if (u.pathname === "/api/backoffice/bookings") return route.fulfill({ json: { items: bookings } });
    if (u.pathname === "/api/transfer-ops/board") return boardFails ? route.fulfill({ status: 500, json: { error: { code: "X" } } }) : route.fulfill({ json: { arrivals: [{ flightNumber: "TK1", flightAt: jobs[0].flightAt, items: jobs }], departures: [], interHotel: [] } });
    if (u.pathname.startsWith("/api/")) return route.fulfill({ json: { items: [] } });

    return route.fulfill({ path: fileURLToPath(new URL("../../web" + (u.pathname === "/" ? "/index.html" : u.pathname), import.meta.url)) });
  });
  var currentRole = "system_admin";
  // (1) bookings: hide a column, change the filter, the body still matches the header; showing it again applies
  await page.goto(origin + "/?page=bookings");
  await expect(page.getByTestId("booking-row")).toHaveCount(3);
  const cellsMatch = () => page.evaluate(() => { const t = document.querySelector('[data-testid="booking-row"]').closest("table"); const head = t.rows[0].cells.length; return [...t.rows].slice(1).map((r) => r.cells.length).every((n) => n === head) ? head : -1; });
  const before = await cellsMatch(); assert.ok(before > 0);
  await page.locator("details.column-picker summary").first().click();
  await page.locator('details.column-picker input[type="checkbox"]').nth(1).uncheck();
  assert.equal(await cellsMatch(), before - 1, "column hidden in header and body");
  await page.getByTestId("lf-q").fill("rixos"); await expect(page.getByTestId("booking-row")).toHaveCount(1);
  assert.equal(await cellsMatch(), before - 1, "after the filter redraw the hidden column stays hidden in the body");
  await page.getByTestId("lf-q").fill(""); await expect(page.getByTestId("booking-row")).toHaveCount(3);
  await page.locator('details.column-picker input[type="checkbox"]').nth(1).check();
  assert.equal(await cellsMatch(), before, "toggling still applies to the redrawn rows");
  // (2) transfer board: a failed refresh leaves nothing to download
  currentRole = "master_agency";
  await page.goto(origin + "/?page=transfer-ops");
  await expect(page.getByTestId("tops-job")).toHaveCount(1);
  boardFails = true;
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByTestId("tops-job")).toHaveCount(0);
  const dl = await Promise.all([page.waitForEvent("download", { timeout: 3000 }), page.getByTestId("bt-download").click()]).then(([d]) => d).catch(() => null);
  if (dl) { const text = await readFile(await dl.path(), "utf8"); assert.doesNotMatch(text, /Ann Guest/, "no rows that are not on screen"); }
  await ctx.close();
  console.log("ok - #1284 column picker survives filter redraws; failed board refresh downloads no stale rows");
} finally {
  await browser.close();
}
