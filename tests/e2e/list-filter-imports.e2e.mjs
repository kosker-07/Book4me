// UI-DEPT-2 part E (#1207): the contract import history gets the shared filter panel (status, hotel, period; exception count marked server-missing).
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
  { id: "i1", file_name: "rixos-2027.xlsx", status: "confirmed", created_at: "2026-11-10T10:00:00Z", result: { hotels: [{ name: "Rixos" }] } },
  { id: "i2", file_name: "calista.xlsx", status: "preview", created_at: "2026-11-20T10:00:00Z", result: { hotels: [{ name: "Calista" }, { name: "Calista Luxury" }] } },
  { id: "i3", file_name: "bodrum.xlsx", status: "confirmed", created_at: "2026-11-25T10:00:00Z", result: { hotels: [{ name: "Bodrum Bay" }] } },
];
let browser;
try {
  browser = await chromium.launch();
  for (const width of [1440, 390]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: "en-US", acceptDownloads: true });
    await ctx.addInitScript(() => { try { localStorage.setItem("bed4book.language", "en"); localStorage.setItem("b4b-lang", "en"); } catch {} });
    const page = await ctx.newPage(); const profile = { id: "u", userId: "u", role: "system_admin", agencyId: null, language: "en" };
    await page.route("**/api/**", (route) => { const { pathname } = new URL(route.request().url()); const J = (o) => route.fulfill({ json: o });
      if (pathname === "/api/auth/session") return J({ ...profile, authenticated: true }); if (pathname === "/api/me") return J(profile);
      if (pathname === "/api/contracts/imports") return J({ items }); return J({ items: [] }); });
    await page.goto(origin + "/?page=contract-import");
    const rows = page.getByTestId("import-row"); await expect(rows).toHaveCount(3);
    await openFilters(page); await page.getByTestId("lf-f-status").selectOption("confirmed"); await expect(rows).toHaveCount(2);
    await page.getByTestId("lf-clear").click(); await openFilters(page); await page.getByTestId("lf-f-hotel").fill("calista"); await expect(rows).toHaveCount(1);
    await page.getByTestId("lf-clear").click(); await openFilters(page); await page.getByTestId("lf-from").fill("2026-11-15"); await openFilters(page); await page.getByTestId("lf-to").fill("2026-11-30"); await expect(rows).toHaveCount(2);
    // CHANGED on purpose (S1.34 / S1-371, #1577): a field the server cannot filter yet is not shown at all (no task number, no developer note)
    await expect(page.getByTestId("lf-missing-exceptions")).toHaveCount(0); await expect(page.getByTestId("lf-f-exceptions")).toHaveCount(0); await expect(page.getByTestId("import-history")).not.toContainText(/Kaydedildi|Önizleme/); // no hard-coded Turkish in an English page
    await page.getByTestId("lf-clear").click(); await page.getByTestId("lf-q").fill("bodrum");
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("lf-download").click()]);
    const text = (await (await import("node:fs/promises")).readFile(await dl.path(), "utf8")).replace("﻿", ""); expect(text.split("\r\n").length).toBe(2); expect(text).toContain("bodrum.xlsx"); expect(text).not.toContain("rixos");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "imports " + width).toBe(true); await ctx.close();
  }
  console.log("ok - import history: shared filter panel (status, hotel, period, server-missing exceptions, filtered CSV), 1440 and 390 px");
} finally { await browser?.close(); server.close(); }
