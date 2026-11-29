// J23: observational 375x812 mobile audit. Never changes product UI.
// Run after bootstrapping ADMIN_EMAIL/ADMIN_PASSWORD and BASE_URL (see web UI workflow).
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
const base = process.env.BASE_URL || `http://127.0.0.1:${process.env.PORT || 3000}`;
assert.ok(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD, "Admin test credentials required");
mkdirSync("j23-screenshots", { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({ locale: "tr-TR", viewport: { width: 375, height: 812 }, deviceScaleFactor: 1 });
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
async function signIn(p, email, password) {
  if (!await p.locator("#login").isVisible()) { await p.goto(base + "/app/"); await p.locator("#login").waitFor({state:"visible"}); }
  await p.getByTestId("login-email").fill(email);
  await p.getByTestId("login-password").fill(password);
  await p.getByTestId("login-submit").click();
  await p.locator("#app").waitFor({state:"visible"});
}
// On 375 px the sidebar is collapsed behind #menuToggle; open it before clicking a menu entry.
async function nav(p, id) {
  const target = p.getByTestId("nav-" + id);
  if (!await target.isVisible()) {
    const menu = p.locator("#menuToggle");
    if (await menu.isVisible()) await menu.click();
  }
  const collapsedGroup = p.locator("details.nav-department:not([open])").filter({ has: target });
  const summary = collapsedGroup.locator("summary");
  if (await summary.count()) await summary.click();
  await target.click();
}
// Admin session: operator screens. Search is an agency-only menu (navAgency), so it is audited below as a sub-agency user.
await audit("login", async () => { await page.goto(base + "/app/"); await page.locator("#login").waitFor({state:"visible"}); }, '[data-testid="login-submit"]');
await signIn(page, process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);
await audit("booking-detail", () => nav(page, "bookings"), '[data-testid="booking-detail"], #pageTitle');
// CHANGED on purpose (UI-S130-1 #1541, S1.30 §2): the agencies screen left the menu; it opens from Management -> Users and permissions, same page audited
await audit("dmc-subagency-list", async () => { await nav(page, "users-permissions"); await page.getByTestId("perm-open-create-users").click(); }, '#pageTitle');

// Test-only fixture: one master DMC, one sub-agency and a sub_agency user, created through the admin API.
const stamp = Date.now(), agencyEmail = `j23-agency-${stamp}@test.local`, agencyPassword = "j23-agency-password-2026";
const fixture = await page.evaluate(async ({ stamp, agencyEmail, agencyPassword }) => {
  const post = async (url, body) => {
    const r = await fetch(url, { method: "POST", credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-Requested-With": "bed4book" }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const master = await post("/api/admin/agencies", { name: "J23 DMC " + stamp, type: "master" });
  const sub = await post("/api/admin/agencies", { name: "J23 Sub " + stamp, type: "sub", parentAgencyId: master.body.id });
  const user = await post("/api/admin/users", { email: agencyEmail, password: agencyPassword, role: "sub_agency", agencyId: sub.body.id });
  return [master.status, sub.status, user.status];
}, { stamp, agencyEmail, agencyPassword });
assert.deepEqual(fixture, [201, 201, 201], "J23 agency fixture: " + JSON.stringify(fixture));
await context.clearCookies();

// Agency session: search, search results and the booking/voucher list.
await signIn(page, agencyEmail, agencyPassword);
await audit("search", () => nav(page, "search"), '[data-testid="search-submit"]');
await audit("search-results", async () => {
  await nav(page, "search");
  await page.getByTestId("search-submit").click();
  // The submit button is disabled while the search request runs; audit the settled results page, not the loading state.
  // page.waitForFunction is unusable here: the app ships script-src 'self', which blocks the
  // string-eval poller Playwright injects. Poll from Node using an ordinary locator instead.
  const submit = page.getByTestId("search-submit");
  const deadline = Date.now() + 15000;
  while (await submit.isDisabled()) {
    if (Date.now() > deadline) throw new Error("search request did not settle within 15000ms");
    await page.waitForTimeout(100);
  }
}, '[data-testid="search-result"], [data-testid="book-button"], [data-testid="search-submit"]');
await audit("voucher-list", () => nav(page, "bookings"), '[data-testid="voucher"], #pageTitle');
writeFileSync("j23-screenshots/report.json", JSON.stringify(results, null, 2));
await browser.close();
assert.equal(results.filter(x => x.status === "FAIL").length, 0, "J23 page failures: " + results.filter(x => x.status === "FAIL").map(x => x.page + " → " + x.problems.join(", ")).join(" | "));
