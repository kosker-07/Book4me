// UI-DEPT-2 part E (#1207): the hotels list gets the shared filter panel (region, status, owner; stars / sale target / contract validity / stop-sale marked server-missing).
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
  { id: "h1", name: "Rixos", location: "Antalya", status: "active", room_count: 10, rate_plan_count: 2, publication_count: 1, owner_agency_name: "BED4BOOK" },
  { id: "h2", name: "Calista", location: "Antalya", status: "inactive", room_count: 4, rate_plan_count: 1, publication_count: 0, owner_agency_name: "Demo DMC" },
  { id: "h3", name: "Bodrum Bay", location: "Bodrum", status: "active", room_count: 7, rate_plan_count: 3, publication_count: 2, owner_agency_name: "Demo DMC" },
];
let browser;
try {
  browser = await chromium.launch();
  for (const [role, width] of [["system_admin", 1440], ["master_agency", 390]]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: "en-US", acceptDownloads: true });
    await ctx.addInitScript(() => { try { localStorage.setItem("bed4book.language", "en"); localStorage.setItem("b4b-lang", "en"); } catch {} });
    const page = await ctx.newPage(); const profile = { id: "u", userId: "u", role, agencyId: role === "master_agency" ? "d1" : null, language: "en" };
    await page.route("**/api/**", (route) => { const { pathname } = new URL(route.request().url()); const J = (o) => route.fulfill({ json: o });
      if (pathname === "/api/auth/session") return J({ ...profile, authenticated: true }); if (pathname === "/api/me") return J(profile);
      if (pathname === "/api/dmc/permissions") return J({ modules: { hotel: true } });
      if (pathname === "/api/admin/hotels") return J({ items }); return J({ items: [] }); });
    await page.goto(origin + "/?page=hotels");
    const rows = page.locator("[data-testid^=hotel-row-]"); await expect(rows).toHaveCount(3);
    await openFilters(page); await page.getByTestId("lf-f-location").fill("antalya"); await expect(rows).toHaveCount(2);
    await openFilters(page); await page.getByTestId("lf-f-status").selectOption("active"); await expect(rows).toHaveCount(1); await expect(page.getByTestId("hotel-row-h1")).toBeVisible();
    await page.getByTestId("lf-clear").click(); await openFilters(page); await page.getByTestId("lf-f-owner").fill("demo"); await expect(rows).toHaveCount(2);
    // CHANGED on purpose (S1.34 / S1-371, #1577): a field the server cannot filter yet is not shown at all (no task number, no developer note)
    for (const k of ["owner_type", "stars", "sale_target", "contract_valid", "stop_sale"]) { await expect(page.getByTestId("lf-missing-" + k)).toHaveCount(0); await expect(page.getByTestId("lf-f-" + k)).toHaveCount(0); }
    await expect(page.locator("#view")).not.toContainText(/#\d{3,}/);
    await page.getByTestId("lf-clear").click(); await page.getByTestId("lf-q").fill("bodrum");
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("lf-download").click()]);
    const text = (await (await import("node:fs/promises")).readFile(await dl.path(), "utf8")).replace("﻿", ""); expect(text.split("\r\n").length).toBe(2); expect(text).toContain("Bodrum Bay"); expect(text).not.toContain("Rixos");
    await expect(page.getByTestId("hotel-manage-h3")).toBeVisible(); // row actions survive the redraw
    // S1.34 / S1-369 (#1577 step 2): the closed row is name + status; ▸ opens area, rooms, rate plans, publications and owner under it; actions in one ⋯ menu
    await expect(page.getByTestId("hotel-more-h3")).toBeHidden();
    await page.getByTestId("hotel-expand-h3").click(); await expect(page.getByTestId("hotel-more-h3")).toBeVisible();
    await expect(page.getByTestId("hotel-more-h3")).toContainText("Bodrum"); await expect(page.getByTestId("hotel-more-h3")).toContainText("Demo DMC"); await expect(page.getByTestId("hotel-more-h3")).toContainText("7");
    await expect(page.getByTestId("hotel-delete-h3")).toBeHidden(); await page.getByTestId("hotel-menu-h3").click(); await expect(page.getByTestId("hotel-delete-h3")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), role + " " + width).toBe(true); await ctx.close();
  }
  console.log("ok - hotels list: shared filter panel (region, status, owner, server-missing fields, filtered CSV, row actions kept), operator 1440 + DMC 390");
} finally { await browser?.close(); server.close(); }
