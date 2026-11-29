// UI-COMPACT-1 widened (#1412, owner 29 Nov, S1.30 §4.3-4.4, S1-323): a list is ONE compact table (no card per record) with search, filter, paging
// and Download. Currencies first: 20 rows fit in 900 px. Mocked API, operator.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { expect } from "playwright/test";

expect.configure({ timeout: 20000 });
const origin = "http://compact-lists.test";
const codes = ["EUR", "USD", "GBP", "TRY", "CHF", "JPY", "AED", "SAR", "QAR", "KWD", "RUB", "CNY", "SEK", "NOK", "DKK", "PLN", "CZK", "HUF", "RON", "BGN"];
const currencies = codes.map((code, i) => ({ code, name: "Currency " + code, active: i % 5 !== 4 }));
const rates = codes.filter((c) => c !== "EUR").map((currency, i) => ({ currency, eur_per_unit: (0.5 + i / 10).toFixed(4), source: "TCMB" }));
const browser = await chromium.launch();
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ locale: "en-US", viewport: { width, height: 900 }, acceptDownloads: true });
    const patched = [];
    await page.route("**/*", async (route) => {
      const { origin: o, pathname } = new URL(route.request().url());
      if (o !== origin) return route.abort();
      if (pathname === "/api/auth/session") return route.fulfill({ json: { authenticated: true, userId: "u", role: "system_admin", language: "en" } });
      if (pathname === "/api/me") return route.fulfill({ json: { language: "en" } });
      if (pathname === "/api/admin/currencies") return route.fulfill({ json: { items: currencies } });
      if (pathname === "/api/admin/fx-rates") return route.fulfill({ json: { items: rates } });
      if (pathname.startsWith("/api/admin/currencies/")) { patched.push([route.request().method(), pathname, route.request().postDataJSON()]); return route.fulfill({ json: {} }); }
      if (pathname.startsWith("/api/")) return route.fulfill({ json: { items: [] } });
      return route.fulfill({ path: fileURLToPath(new URL("../../web" + (pathname === "/" ? "/index.html" : pathname), import.meta.url)) });
    });
    await page.addInitScript(() => { try { localStorage.setItem("bed4book.language", "en"); localStorage.setItem("b4b-lang", "en"); } catch {} });
    await page.goto(origin + "/?page=currencies");
    const table = page.getByTestId("currencies-table");
    await expect(table.locator("tbody tr")).toHaveCount(20);
    assert.equal(await page.locator("#view .card").count(), 2, "one card for the list, one for the add-rate form: no card per currency");
    if (width === 1440) {
      const box = await table.boundingBox();
      assert.ok(box.height <= 900, "20 rows fit in 900 px (table " + Math.round(box.height) + " px)");
    }
    await expect(page.getByTestId("lf-q")).toBeVisible();
    await expect(page.getByTestId("currencies-pager")).toBeVisible();
    await expect(page.getByTestId("lf-download")).toBeVisible();
    // search and filter refine the rows; the latest EUR rate is shown in the row
    await page.getByTestId("lf-q").fill("usd"); await expect(table.locator("tbody tr")).toHaveCount(1);
    await expect(table.locator("tbody tr").first()).toContainText("0.5000");
    await page.getByTestId("lf-clear").click(); await expect(table.locator("tbody tr")).toHaveCount(20);
    // the row action still works (status change asks once)
    await page.getByTestId("currency-toggle-USD").click();
    await page.locator(".notice").getByRole("button").first().click();
    await expect.poll(() => patched.length).toBe(1);
    assert.deepEqual(patched[0], ["PATCH", "/api/admin/currencies/USD", { active: false }]);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "no sideways scroll at " + width);
    await page.close();
  }
  // the contract's market / nationality rules are rows of one table with their delete action (no card per rule)
  {
    const page = await browser.newPage({ locale: "en-US", viewport: { width: 1440, height: 900 } });
    const deleted = [];
    await page.route("**/*", async (route) => {
      const { origin: o, pathname } = new URL(route.request().url());
      if (o !== origin) return route.abort();
      if (pathname === "/api/auth/session") return route.fulfill({ json: { authenticated: true, userId: "u", role: "system_admin", language: "en" } });
      if (pathname === "/api/admin/contracts/c1") return route.fulfill({ json: { id: "c1", code: "C1", name: "Contract", currency: "EUR", status: "active", ratePlans: [], nationalityRules: [{ id: "r1", rule_type: "allow", country_code: "DE" }, { id: "r2", rule_type: "deny", country_code: "FR" }] } });
      if (pathname.startsWith("/api/admin/nationality-rules/")) { deleted.push(pathname); return route.fulfill({ json: {} }); }
      if (pathname.startsWith("/api/")) return route.fulfill({ json: { items: [] } });
      return route.fulfill({ path: fileURLToPath(new URL("../../web" + (pathname === "/" ? "/index.html" : pathname), import.meta.url)) });
    });
    await page.addInitScript(() => { try { localStorage.setItem("bed4book.language", "en"); localStorage.setItem("b4b-lang", "en"); } catch {} });
    await page.goto(origin + "/?page=contract-detail&id=c1");
    await expect(page.getByTestId("contract-rules").locator("tbody tr")).toHaveCount(2);
    assert.equal(await page.locator("#view .card h2").evaluateAll((hs) => hs.filter((h) => ["Milliyet kuralı", "Nationality rule"].includes(h.textContent.trim())).length), 0, "no card per rule (the add-rule form card is not a record)");
    await page.getByTestId("rule-delete-r2").click(); await page.locator(".notice").getByRole("button").first().click();
    await expect.poll(() => deleted).toEqual(["/api/admin/nationality-rules/r2"]);
    await page.close();
  }
  console.log("ok - S1-323 currencies: one compact table, 20 rows in 900 px, search / filter / paging / Download, row action, 1440 and 390; contract rules one table with delete");
} finally {
  await browser.close();
}
