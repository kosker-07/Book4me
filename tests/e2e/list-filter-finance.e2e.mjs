// UI-DEPT-2 part E (#1207): the finance ledger gets the shared filter panel (counterparty, movement type, currency) on top of its server filters (book, date range).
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
const entries = [
  { postedAt: "2026-11-10T10:00:00Z", bookingNo: "BK-1", kind: "sale", description: "Sale BK-1", currency: "EUR", lines: [{ party: "Agency A", debit: "900.00", credit: "0.00" }, { party: "Supplier X", debit: "0.00", credit: "700.00" }] },
  { postedAt: "2026-11-12T10:00:00Z", bookingNo: "BK-2", kind: "refund", description: "Refund BK-2", currency: "USD", lines: [{ party: "Agency B", debit: "0.00", credit: "100.00" }] },
];
let browser;
try {
  browser = await chromium.launch();
  for (const width of [1440, 390]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: "en-US", acceptDownloads: true });
    await ctx.addInitScript(() => { try { localStorage.setItem("bed4book.language", "en"); localStorage.setItem("b4b-lang", "en"); } catch {} });
    const page = await ctx.newPage(); const profile = { id: "u", userId: "u", role: "system_admin", agencyId: null, language: "en" }; let ledgerCalls = 0;
    await page.route("**/api/**", (route) => { const { pathname } = new URL(route.request().url()); const J = (o) => route.fulfill({ json: o });
      if (pathname === "/api/auth/session") return J({ ...profile, authenticated: true }); if (pathname === "/api/me") return J(profile);
      if (pathname === "/api/finance/balances") return J({ items: [] }); if (pathname === "/api/finance/ledger") { ledgerCalls++; return J({ entries }); }
      if (pathname === "/api/admin/agencies") return J({ items: [] }); return J({ items: [] }); });
    await page.goto(origin + "/?page=finance");
    const rows = page.locator("section.card tbody tr"); await expect(page.getByTestId("lf-count")).toContainText("3 of 3");
    await openFilters(page); await page.getByTestId("lf-f-party").fill("agency"); await expect(page.getByTestId("lf-count")).toContainText("2 of 3");
    await openFilters(page); await page.getByTestId("lf-f-kind").selectOption("refund"); await expect(page.getByTestId("lf-count")).toContainText("1 of 3");
    await page.getByTestId("lf-clear").click(); await openFilters(page); await page.getByTestId("lf-f-currency").fill("usd"); await expect(page.getByTestId("lf-count")).toContainText("1 of 3");
    expect(ledgerCalls).toBe(1); // the panel refines the loaded lines, no new request
    await page.getByTestId("lf-clear").click(); await page.getByTestId("lf-q").fill("supplier");
    // CHANGED on purpose (#889 REJ-FIX, lead review @21872561): ONE Download control per screen; with the panel filter on, its CSV gives the rows on screen (assertions below unchanged)
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("fin-ledger-export").getByTestId("export-csv").click()]);
    const text = (await (await import("node:fs/promises")).readFile(await dl.path(), "utf8")).replace("﻿", ""); expect(text.split("\r\n").length).toBe(2); expect(text).toContain("Supplier X"); expect(text).not.toContain("Agency B");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "finance " + width).toBe(true); await ctx.close();
  }
  console.log("ok - finance ledger: shared filter panel (counterparty, movement type, currency, no extra request, filtered CSV), 1440 and 390 px");
} finally { await browser?.close(); server.close(); }
