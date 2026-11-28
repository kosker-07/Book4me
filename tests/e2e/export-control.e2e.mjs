// UI-EXPORT-1 (#889, S1-115 / S1.11): the shared Download control. The file request carries the filters the screen shows; a refused or too-large
// export is a plain note (never a broken file); the control reads in four languages and fits 390 px. Mocked API, no server.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { expect } from "playwright/test";

expect.configure({ timeout: 20000 });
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
const items = [{ booking_no: "R-1", status: "confirmed", check_in: "2026-12-10", check_out: "2026-12-12", hotel_name: "Rixos", seller: "Demo", buyer: "Agency A", total: "900.00", currency: "EUR", total_eur: "900.00" }];
const words = {}; // the control's own strings per language, read from i18n.js so the test never hard-codes a translation
let browser;
try {
  browser = await chromium.launch();
  for (const [language, width] of [["en", 1440], ["tr", 1440], ["ar", 390], ["ru", 390]]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: language, acceptDownloads: true });
    await ctx.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
    const page = await ctx.newPage(); const profile = { id: "u", userId: "u", role: "system_admin", agencyId: null, language }; const exportCalls = []; let mode = "ok";
    await page.route("**/api/**", (route) => { const u = new URL(route.request().url()); const J = (o, status = 200) => route.fulfill({ status, json: o });
      if (u.pathname === "/api/auth/session") return J({ ...profile, authenticated: true }); if (u.pathname === "/api/me") return J(profile);
      if (u.pathname === "/api/reports/sales" && u.searchParams.has("format")) { exportCalls.push(u.searchParams);
        if (mode === "big") return J({ error: "EXPORT_TOO_LARGE" }, 413); if (mode === "forbidden") return J({ error: "FORBIDDEN" }, 403);
        return route.fulfill({ status: 200, body: Buffer.from("PK-test"), headers: { "content-type": "application/octet-stream", "content-disposition": 'attachment; filename="x"' } }); }
      if (u.pathname === "/api/reports/sales") return J({ totals: { bookings: 1, countedBookings: 1, totalEur: "900.00" }, items });
      return J({ items: [] }); });
    await page.goto(origin + "/?page=reports");
    const control = page.getByTestId("report-export"); await expect(control).toBeVisible();
    await expect(control.locator("button")).toHaveCount(3); // Excel, CSV, PDF on a report
    words[language] = await page.evaluate(async () => { const m = await import("/i18n.js"); return { download: m.t("exp.download"), big: m.t("exp.tooLarge"), no: m.t("exp.forbidden"), xlsx: m.t("exp.xlsx") }; });
    for (const k of Object.keys(words[language])) expect(words[language][k], language + " " + k).not.toMatch(/^exp\./);
    await expect(control).toContainText(words[language].download);
    if (language === "ar") expect(await page.evaluate(() => document.documentElement.dir)).toBe("rtl");
    // the file request carries the filters on screen (date range + status), the chosen format and nothing else
    await page.locator('input[name="from"]').fill("2026-12-01"); await page.locator('input[name="to"]').fill("2026-12-31"); await page.locator('select[name="status"]').selectOption("approved");
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-xlsx").click()]);
    expect(download.suggestedFilename()).toBe("bed4book-sales.xlsx");
    expect(exportCalls.length).toBe(1);
    expect(Object.fromEntries(exportCalls[0])).toEqual({ from: "2026-12-01", to: "2026-12-31", status: "approved", format: "xlsx" });
    await page.locator('input[name="from"]').fill(""); await page.locator('input[name="to"]').fill(""); await page.locator('select[name="status"]').selectOption("");
    const [csv] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-csv").click()]);
    expect(csv.suggestedFilename()).toBe("bed4book-sales.csv");
    expect(Object.fromEntries(exportCalls[1])).toEqual({ format: "csv" }); // empty filters are left out, never sent as empty strings
    // too large (413) and not allowed (403) are plain notes, no file
    mode = "big"; await page.getByTestId("export-pdf").click(); await expect(page.getByTestId("error-message")).toHaveText(words[language].big);
    mode = "forbidden"; await page.getByTestId("export-pdf").click(); await expect(page.getByTestId("error-message")).toHaveText(words[language].no);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "export control " + language + " " + width).toBe(true);
    await ctx.close();
  }
  console.log("ok - export control: filters reach the file request, empty filters left out, 413 and 403 notes, en/tr/ar(RTL)/ru, 1440 and 390 px");
} finally { await browser?.close(); server.close(); }
