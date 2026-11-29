// UI-STMT-FIX-1 (#1559, S1.30, S1-323 / S1-115): a new sub-agency with an empty account (no currency yet) opens its statement in all four
// languages without a page error or console error; the empty state shows, balances read "—" (never a guessed currency), Download stays. Mocked API.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { expect } from "playwright/test";

expect.configure({ timeout: 20000 });
const origin = "http://stmt-fix-1.test";
const browser = await chromium.launch();
try {
  for (const language of ["en", "tr", "ar", "ru"]) {
    const page = await browser.newPage({ locale: language });
    const errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    await page.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
    await page.route("**/*", async (route) => {
      const { origin: o, pathname } = new URL(route.request().url());
      if (o !== origin) return route.abort();
      if (pathname === "/api/auth/session") return route.fulfill({ json: { authenticated: true, userId: "u", role: "sub_agency", agencyId: "a1", language } });
      if (pathname === "/api/me") return route.fulfill({ json: { language } });
      if (pathname === "/api/finance/statement") return route.fulfill({ json: { party: { id: "a1", name: "New Sub Agency" }, currency: null, opening: { balance: 0 }, closing: { balance: 0 }, rows: [] } });
      if (pathname.startsWith("/api/")) return route.fulfill({ json: { items: [] } });
      return route.fulfill({ path: fileURLToPath(new URL("../../web" + (pathname === "/" ? "/index.html" : pathname), import.meta.url)) });
    });
    await page.goto(origin + "/?page=statement");
    await expect(page.getByTestId("stmt-closing")).toBeVisible();
    await expect(page.getByTestId("stmt-closing")).toContainText("—");
    await expect(page.getByTestId("stmt-row")).toHaveCount(0);
    await expect(page.getByTestId("stmt-download-csv")).toBeVisible();
    const text = await page.getByTestId("stmt-result").innerText();
    assert.doesNotMatch(text, /TRY|EUR|USD|₺|€|\$|null|undefined/, language + ": no guessed currency");
    assert.deepEqual(errors, [], language + ": no page or console error");
    await page.close();
  }
  console.log("ok - S1-323 / S1-115 empty sub-agency account: statement opens in 4 languages, no error, balances '—', Download present");
} finally {
  await browser.close();
}
