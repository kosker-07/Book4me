// J23: observational 375x812 mobile audit. Never changes product UI.
// Run after bootstrapping ADMIN_EMAIL/ADMIN_PASSWORD and BASE_URL (see web UI workflow).
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
const base = process.env.BASE_URL || "http://127.0.0.1:3999";
assert.ok(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD, "Admin test credentials required");
mkdirSync("j23-screenshots", { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const results = [];
async function audit(name, navigate, buttonSelector) {
  const problems = [];
  try {
    await navigate();
    await page.waitForLoadState("networkidle").catch(() => {});
    const layout = await page.evaluate(() => {
      const header = document.querySelector("header, .topbar, #topbar, #pageTitle");
      const rect = header?.getBoundingClientRect();
      return { scrollWidth: document.documentElement.scrollWidth,
        headerCut: !!rect && (rect.left < -1 || rect.right > innerWidth + 1),
        headerTextCut: !!header && header.scrollWidth > header.clientWidth + 1 };
    });
    if (layout.scrollWidth > 375) problems.push("horizontal overflow: " + layout.scrollWidth + "px");
    if (layout.headerCut || layout.headerTextCut) problems.push("header text clipped or outside viewport");
    const buttons = page.locator(buttonSelector);
    if (await buttons.count() === 0) problems.push("main action button missing: " + buttonSelector);
    else {
      const button = buttons.first();
      if (!await button.isVisible()) problems.push("main action button not visible");
      else if (!await button.isEnabled()) problems.push("main action button not enabled");
      else {
        const box = await button.boundingBox();
        if (!box || box.width < 1 || box.height < 1) problems.push("main action has no clickable area");
        else if (box.x >= 375 || box.x + box.width <= 0) problems.push("main action outside viewport");
        else {
          try { await button.click({ trial: true, timeout: 2500 }); }
          catch (e) { problems.push("main action not clickable: " + String(e).slice(0, 160)); }
        }
      }
    }
  } catch (e) { problems.push("navigation: " + String(e).slice(0, 240)); }
  await page.screenshot({ path: "j23-screenshots/" + name + ".png", fullPage: true }).catch(() => {});
  results.push({ page: name, problems, status: problems.length ? "FAIL" : "OK" });
  console.log("J23 " + name + " " + (problems.length ? "FAIL: " + problems.join("; ") : "OK"));
}
await audit("login", async () => { await page.goto(base + "/app/"); await page.locator("#login").waitFor({state:"visible"}); }, '[data-testid="login-submit"]');
await page.getByTestId("login-email").fill(process.env.ADMIN_EMAIL);
await page.getByTestId("login-password").fill(process.env.ADMIN_PASSWORD);
await page.getByTestId("login-submit").click();
await page.locator("#app").waitFor({state:"visible"});
async function nav(id) {
  const target = page.getByTestId("nav-" + id);
  if (!await target.isVisible()) {
    const menu = page.locator("#menuToggle");
    if (await menu.isVisible()) await menu.click();
  }
  await target.click();
}
await audit("search", () => nav("search"), '[data-testid="search-submit"], #searchSubmit, button[type="submit"]');
await audit("search-results", async () => {
  await nav("search");
  const submit = page.locator('[data-testid="search-submit"], #searchSubmit');
  if (await submit.count()) await submit.first().click();
}, '[data-testid="search-result"], [data-testid="book-button"], .hotel-card button, #searchSubmit');
await audit("booking-detail", () => nav("bookings"), '[data-testid="booking-detail"], [data-testid="nav-bookings"], #pageTitle');
await audit("voucher-list", () => nav("bookings"), '[data-testid="voucher"], [data-testid="nav-bookings"], #pageTitle');
await audit("dmc-subagency-list", () => nav("agencies"), '[data-testid="nav-agencies"], #pageTitle, button');
writeFileSync("j23-screenshots/report.json", JSON.stringify(results, null, 2));
await browser.close();
assert.equal(results.filter(x => x.status === "FAIL").length, 0, "J23 page failures: " + results.filter(x => x.status === "FAIL").map(x => x.page + " → " + x.problems.join(", ")).join(" | "));
