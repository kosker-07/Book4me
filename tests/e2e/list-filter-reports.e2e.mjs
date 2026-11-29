// UI-DEPT-2 part E (#1207): the sales report gets the shared filter panel on top of its server filters (date range, status).
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { expect } from "playwright/test";
// CHANGED on purpose (S1.34 / S1-370, #1577): the filter fields sit in the "Filters" popover of the one-row filter bar, so a step opens it first (no assertion changed)
const openFilters = async (pg) => { if (await pg.getByTestId("lf-pop").first().isHidden()) await pg.getByTestId("lf-open").first().click(); };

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
const items = [
  { booking_no: "R-1", status: "confirmed", check_in: "2026-12-10", check_out: "2026-12-12", hotel_name: "Rixos", seller: "Demo", buyer: "Agency A", total: "900.00", currency: "EUR", total_eur: "900.00" },
  { booking_no: "R-2", status: "confirmed", check_in: "2026-12-20", check_out: "2026-12-22", hotel_name: "Calista", seller: "Demo", buyer: "Agency B", total: "400.00", currency: "USD", total_eur: "370.00" },
];
let browser;
try {
  browser = await chromium.launch();
  for (const width of [1440, 390]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: "en-US", acceptDownloads: true });
    await ctx.addInitScript(() => { try { localStorage.setItem("bed4book.language", "en"); localStorage.setItem("b4b-lang", "en"); } catch {} });
    const page = await ctx.newPage(); const profile = { id: "u", userId: "u", role: "system_admin", agencyId: null, language: "en" }; const queries = [];
    await page.route("**/api/**", (route) => { const u = new URL(route.request().url()); const J = (o) => route.fulfill({ json: o });
      if (u.pathname === "/api/auth/session") return J({ ...profile, authenticated: true }); if (u.pathname === "/api/me") return J(profile);
      if (u.pathname === "/api/reports/sales") { queries.push(u.search); return J({ totals: { bookings: 2, countedBookings: 2, totalEur: "1270.00" }, items }); }
      return J({ items: [] }); });
    await page.goto(origin + "/?page=reports");
    const rows = page.getByTestId("report-table").locator("tr"); await expect(rows).toHaveCount(3); await expect(page.getByTestId("lf-count")).toContainText("2 of 2");
    await expect(page.getByTestId("report-totals-note")).toHaveCount(0); // no filter active: the cards are the table's own totals
    await openFilters(page); await page.getByTestId("lf-f-currency").fill("usd"); await expect(rows).toHaveCount(2);
    await expect(page.getByTestId("report-totals-note")).toContainText("all rows"); // filtered: the cards still show the server totals for ALL rows, and say so await expect(page.getByTestId("lf-count")).toContainText("1 of 2");
    await page.getByTestId("lf-clear").click(); await openFilters(page); await page.getByTestId("lf-f-party").fill("agency a"); await expect(rows).toHaveCount(2);
    expect(queries.length).toBe(1); // the panel refines the returned rows; it does not re-query the server
    // CHANGED on purpose (S1.34 / S1-371, #1577): a field the server cannot filter yet is not shown at all (no task number, no developer note)
    for (const k of ["region", "product_type"]) { await expect(page.getByTestId("lf-missing-" + k)).toHaveCount(0); await expect(page.getByTestId("lf-f-" + k)).toHaveCount(0); }
    await expect(page.locator("#view")).not.toContainText(/#\d{3,}/);
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("lf-download").click()]);
    const text = (await (await import("node:fs/promises")).readFile(await dl.path(), "utf8")).replace("﻿", ""); expect(text.split("\r\n").length).toBe(2); expect(text).toContain("R-1"); expect(text).not.toContain("R-2");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "reports " + width).toBe(true); await ctx.close();
  }
  console.log("ok - sales report: shared filter panel (hotel/agency/currency, server-missing fields, filtered CSV, no extra query), 1440 and 390 px");
} finally { await browser?.close(); server.close(); }
