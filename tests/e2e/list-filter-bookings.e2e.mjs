// UI-DEPT-2 part E (#1207): the reservations list gets the shared filter panel (status, hotel, agency, date type, count, URL, filtered CSV, server-missing fields).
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
  { id: "b1", booking_no: "BK-1", hotel_name: "Rixos", check_in: "2026-12-10", check_out: "2026-12-14", created_at: "2026-11-01T10:00:00Z", status: "confirmed", total: "900", currency: "EUR", seller: "Demo", buyer: "Agency A" },
  { id: "b2", booking_no: "BK-2", hotel_name: "Calista", check_in: "2026-12-20", check_out: "2026-12-22", created_at: "2026-11-05T10:00:00Z", status: "cancelled", total: "300", currency: "EUR", seller: "Demo", buyer: "Agency B" },
  { id: "b3", booking_no: "BK-3", hotel_name: "Rixos", check_in: "2026-11-25", check_out: "2026-11-27", created_at: "2026-11-20T10:00:00Z", status: "confirmed", total: "500", currency: "EUR", seller: "Other", buyer: "Agency A" },
];
let browser;
try {
  browser = await chromium.launch();
  for (const [role, width, language] of [["system_admin", 1440, "en"], ["master_agency", 1440, "tr"], ["system_admin", 390, "en"]]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: language, acceptDownloads: true });
    await ctx.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
    const page = await ctx.newPage(); const profile = { id: "u", userId: "u", role, agencyId: role === "master_agency" ? "d1" : null, language };
    await page.route("**/api/**", (route) => { const { pathname } = new URL(route.request().url()); const J = (o) => route.fulfill({ json: o });
      if (pathname === "/api/auth/session") return J({ ...profile, authenticated: true }); if (pathname === "/api/me") return J(profile);
      if (pathname === "/api/dmc/permissions") return J({ modules: { hotel: true, reservations: true } });
      if (pathname === "/api/backoffice/bookings" || pathname === "/api/agency/bookings") return J({ items });
      return J({ items: [] }); });
    await page.goto(origin + "/?page=bookings");
    const rows = page.getByTestId("booking-row"); await expect(rows).toHaveCount(3); await expect(page.getByTestId("lf-count")).toContainText("3");
    await page.getByTestId("lf-q").fill("rixos"); await expect(rows).toHaveCount(2);
    await openFilters(page); await page.getByTestId("lf-f-status").selectOption("confirmed"); await openFilters(page); await page.getByTestId("lf-f-agency").fill("agency a"); await expect(rows).toHaveCount(2);
    await page.getByTestId("lf-q").fill(""); await openFilters(page); await page.getByTestId("lf-f-hotel_name").fill("calista"); await expect(rows).toHaveCount(0);
    await page.getByTestId("lf-clear").click(); await expect(rows).toHaveCount(3);
    // date type: check-in window vs booking date
    await openFilters(page); await page.getByTestId("lf-from").fill("2026-12-01"); await openFilters(page); await page.getByTestId("lf-to").fill("2026-12-31"); await expect(rows).toHaveCount(2);
    await openFilters(page); await page.getByTestId("lf-datetype").selectOption("created_at"); await expect(rows).toHaveCount(0);
    await page.getByTestId("lf-clear").click();
    // fields the rows do not carry are shown but marked, and never filter
    // CHANGED on purpose (S1.34 / S1-371, #1577): a field the server cannot filter yet is not shown at all (no task number, no developer note)
    for (const k of ["region", "supplier", "payment"]) { await expect(page.getByTestId("lf-missing-" + k)).toHaveCount(0); await expect(page.getByTestId("lf-f-" + k)).toHaveCount(0); }
    await expect(page.locator("#view")).not.toContainText(/#\d{3,}/);
    expect(page.url()).not.toContain("bk.q");
    await page.waitForLoadState("networkidle"); await page.getByTestId("lf-q").fill("BK-3"); await expect.poll(() => page.url()).toContain("bk.q=BK-3");
    // CHANGED on purpose (#889 REJ-FIX, lead review @21872561): ONE Download control per screen; with the panel filter on, its CSV gives the rows on screen (assertions below unchanged)
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("bookings-export").getByTestId("export-csv").click()]);
    const text = (await (await import("node:fs/promises")).readFile(await dl.path(), "utf8")).replace("﻿", ""); expect(text.split("\r\n").length).toBe(2); expect(text).toContain("BK-3"); expect(text).not.toContain("BK-1");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), role + " " + width).toBe(true);
    await expect(page.locator("#view")).not.toContainText(/\blf\.[a-zA-Z]/); await ctx.close();
  }
  console.log("ok - bookings list: shared filter panel (text, status, hotel, agency, date type, clear, server-missing, URL, filtered CSV), operator + DMC, 390 px");
} finally { await browser?.close(); server.close(); }
