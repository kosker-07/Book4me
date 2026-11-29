// UI-INV-2 (#1543 item 4, owner 29 Nov, S1-349): every date field opens the bed4book calendar (no native popup); the value stays ISO, min / max hold,
// a picked day fires "change". Mocked API, operator, audit log screen (two date fields), 1440 and 390, en + ar.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { expect } from "playwright/test";

expect.configure({ timeout: 20000 });
const origin = "http://date-picker.test";
const browser = await chromium.launch();
try {
  for (const [language, width] of [["en", 1440], ["ar", 390]]) {
    const page = await browser.newPage({ locale: language, viewport: { width, height: 900 } });
    await page.route("**/*", async (route) => {
      const { origin: o, pathname } = new URL(route.request().url());
      if (o !== origin) return route.abort();
      if (pathname === "/api/auth/session") return route.fulfill({ json: { authenticated: true, userId: "u", role: "system_admin", language } });
      if (pathname === "/api/me") return route.fulfill({ json: { language } });
      if (pathname.startsWith("/api/")) return route.fulfill({ json: { items: [], total: 0 } });
      return route.fulfill({ path: fileURLToPath(new URL("../../web" + (pathname === "/" ? "/index.html" : pathname), import.meta.url)) });
    });
    await page.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
    await page.goto(origin + "/?page=audit-log");
    const from = page.locator('#view input[name="from"]');
    await expect(from).toHaveAttribute("data-date", "1");
    assert.equal(await page.locator('input[type="date"]').count(), 0, "no native date input on the page");
    await page.evaluate(() => { window.changes = 0; document.querySelector('#view input[name="from"]').addEventListener("change", () => window.changes++); });
    await from.click();
    const picker = page.getByTestId("day-picker");
    await expect(picker).toBeVisible();
    const box = await picker.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= width + 1, "the calendar stays inside the screen at " + width);
    // CHANGED on purpose (#1543 item 4, lead's #1562 review): "from" and "to" are a pair, so the calendar opens in RANGE mode and stays open for the end
    await expect(picker).toHaveAttribute("data-mode", "range");
    await picker.locator("button[data-day$='-15']").click();
    await expect(from).toHaveValue(/^\d{4}-\d{2}-15$/);
    assert.equal(await page.evaluate(() => window.changes), 1, "one change event");
    await expect(picker.getByTestId("range-hint")).toBeVisible(); // now asks for the end
    // an end before the start swaps them; both fields are set and the calendar closes
    await picker.locator("button[data-day$='-10']").first().click();
    await expect(picker).toHaveCount(0);
    await expect(from).toHaveValue(/^\d{4}-\d{2}-10$/); await expect(page.locator('#view input[name="to"]')).toHaveValue(/^\d{4}-\d{2}-15$/);
    // reopened, the days between are marked
    await from.click(); await expect(page.getByTestId("day-picker").locator("button.in-range")).toHaveCount(4); await page.keyboard.press("Escape");
    // labels come from i18n (no raw arrows or "clear")
    await from.click(); const labels = await page.getByTestId("day-picker").locator("button[aria-label]").evaluateAll((b) => b.map((x) => x.getAttribute("aria-label")));
    assert.ok(labels.every((l) => l && !/^[‹›]$|^clear$/.test(l)), "translated labels: " + labels.join(" | ")); await page.keyboard.press("Escape");
    // min / max are honoured
    await page.evaluate(() => { const i = document.querySelector('#view input[name="to"]'); i.setAttribute("min", "2030-01-10"); i.value = "2030-01-12"; });
    await page.locator('#view input[name="to"]').click();
    await expect(page.getByTestId("day-picker").locator("button[data-day='2030-01-09']")).toBeDisabled();
    await expect(page.getByTestId("day-picker").locator("button[data-day='2030-01-10']")).toBeEnabled();
    await page.keyboard.press("Escape"); await expect(page.getByTestId("day-picker")).toHaveCount(0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "no sideways scroll");
    await page.close();
  }
  console.log("ok - S1-349 one date picker: the bed4book calendar opens (no native popup), ISO value, change once, min / max, en 1440 + ar 390");
} finally {
  await browser.close();
}
