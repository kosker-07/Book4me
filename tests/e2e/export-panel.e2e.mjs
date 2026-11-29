// UI-EXPORT-1 REJ-FIX (#889, lead review @21872561, S1-115): ONE Download control per screen, and with a browser-side panel filter on, the file holds
// exactly the rows on screen: CSV gives the panel's rows, Excel / PDF are disabled with a one-line note (the server cannot take that filter yet).
// Bookings (operator) and finance ledger. Mocked API, no server.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { expect } from "playwright/test";

expect.configure({ timeout: 20000 });
const origin = "http://export-panel.test";
const bookings = ["Rixos", "Calista", "Regnum"].map((h, i) => ({ id: "b" + i, booking_no: "R-" + i, status: "confirmed", check_in: "2026-12-1" + i, check_out: "2026-12-2" + i, hotel_name: h, seller: "Demo", buyer: "Agency A", total: "900.00", currency: "EUR" }));
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en", acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem("bed4book.language", "en"); localStorage.setItem("b4b-lang", "en"); } catch {} });
  const page = await ctx.newPage(); const serverExports = [];
  await page.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== origin) return route.abort();
    if (u.pathname === "/api/auth/session") return route.fulfill({ json: { authenticated: true, userId: "u", role: "system_admin", language: "en" } });
    if (u.pathname === "/api/me") return route.fulfill({ json: { language: "en" } });
    if (u.searchParams.has("format")) { serverExports.push(u.pathname); return route.fulfill({ body: "x", headers: { "content-type": "text/csv" } }); }
    if (/bookings/.test(u.pathname)) return route.fulfill({ json: { items: bookings } });
    if (u.pathname.startsWith("/api/")) return route.fulfill({ json: { items: [] } });
    return route.fulfill({ path: fileURLToPath(new URL("../../web" + (u.pathname === "/" ? "/index.html" : u.pathname), import.meta.url)) });
  });
  await page.goto(origin + "/?page=bookings");
  const control = page.getByTestId("bookings-export");
  await expect(control).toBeVisible();
  // one Download control on the screen: the panel's own Download is not shown
  await expect(page.getByTestId("lf-download")).toBeHidden();
  // no panel filter: the server file, every format enabled, no note
  await expect(control.getByTestId("export-xlsx")).toBeEnabled(); await expect(page.getByTestId("bookings-export-note")).toBeHidden();
  // a panel filter the server cannot take: 1 row on screen -> CSV holds exactly that row; Excel / PDF disabled with the note
  await page.getByTestId("lf-q").fill("Calista");
  await expect(page.getByTestId("lf-count")).toContainText("1");
  await expect(control.getByTestId("export-xlsx")).toBeDisabled(); await expect(control.getByTestId("export-pdf")).toBeDisabled();
  await expect(page.getByTestId("bookings-export-note")).toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent("download"), control.getByTestId("export-csv").click()]);
  const text = await readFile(await dl.path(), "utf8");
  const lines = text.trim().split(/\r?\n/);
  assert.equal(lines.length, 2, "header + exactly the one row on screen: " + text);
  assert.match(lines[1], /R-1/); assert.doesNotMatch(text, /R-0|R-2/);
  assert.deepEqual(serverExports, [], "the wider server file was not asked for");
  // clearing the panel filter gives the server file back
  await page.getByTestId("lf-clear").click();
  await expect(control.getByTestId("export-xlsx")).toBeEnabled(); await expect(page.getByTestId("bookings-export-note")).toBeHidden();
  await ctx.close();
  console.log("ok - #889 one Download control; with a panel filter CSV = rows on screen, Excel / PDF disabled with a note; cleared -> server file");
} finally {
  await browser.close();
}
