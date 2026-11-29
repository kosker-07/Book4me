// Browser test for the admin UI at /app (real Chromium via Playwright).
// Catches what the server tests cannot: JavaScript that fails to parse or
// throws in the browser. Both of these locked staging logins on 2026-11-08.
//
// Env: BASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD (the server bootstraps this admin).
import { chromium, devices } from "playwright";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const BASE = process.env.BASE_URL || `http://127.0.0.1:${process.env.PORT || 3000}`;
const EMAIL = process.env.ADMIN_EMAIL;
const PASSWORD = process.env.ADMIN_PASSWORD;
assert.ok(EMAIL && PASSWORD, "ADMIN_EMAIL and ADMIN_PASSWORD are required");

// Admin pages that load data from the API; each must open without an error.
const ADMIN_PAGES = ["dashboard", "bookings", "hotels", "contract-import", "markets", "agencies", "currencies", "platform-settings", "integrations", "reports", "distribution", "account"];

function watchErrors(page, allowConsole) {
  const errors = [];
  // CHANGED on purpose (#887): after login the header bell reads /api/announcements once. A server without the announcement service (ANN-1 not merged yet)
  // answers 404 and the browser logs it as a console error: exactly those 404 logs are tolerated, one per 404 answer of that path; every other 404 still fails.
  let missingAnnouncements = 0;
  const logged404 = [];
  page.on("response", r => { if (r.status() === 404 && new URL(r.url()).pathname === "/api/announcements") missingAnnouncements += 1; });
  page.on("pageerror", e => errors.push("pageerror: " + e.message));
  page.on("console", m => {
    if (m.type() !== "error" || (allowConsole && allowConsole.test(m.text()))) return;
    if (/status of 404/.test(m.text())) { logged404.push("console: " + m.text()); return; }
    errors.push("console: " + m.text());
  });
  page.on("requestfailed", r => errors.push("requestfailed: " + r.url()));
  // returns a fresh array (the property below must not leak into deepEqual)
  Object.defineProperty(errors, "settle", { enumerable: false, value: () => [...errors, ...logged404.slice(missingAnnouncements)] });
  return errors;
}

async function toastText(page) {
  const toast = page.getByTestId("error-message");
  return (await toast.isVisible()) ? (await toast.textContent()).trim() : "";
}

async function signIn(page, email, password) {
  await page.goto(BASE + "/app/");
  await page.getByTestId("login-email").fill(email);
  await page.getByTestId("login-password").fill(password);
  await page.getByTestId("login-submit").click();
}

async function openAdminPage(page, id) {
  // CHANGED on purpose (UI-S130-1 #1541, S1.30 §2): "agencies" left the menu; its screen is opened from Users and permissions (same page checked)
  if (id === "agencies") { await openAdminPage(page, "users-permissions"); await page.getByTestId("perm-open-create-users").click(); return; }
  const item = page.getByTestId("nav-" + id);
  const group = page.locator("details:not([open])").filter({ has: item });
  const summary = group.locator("summary");
  if (await summary.count()) await summary.click();
  await item.click();
}

async function run(name, contextOptions, body, allowConsole) {
  const browser = await chromium.launch();
  // J20 / S1-072: the UI follows the browser language; these assertions are Turkish, so run in tr-TR.
  const context = await browser.newContext({ locale: "tr-TR", ...contextOptions });
  const page = await context.newPage();
  const errors = watchErrors(page, allowConsole);
  try {
    await body(page);
    assert.deepEqual(errors.settle(), [], `${name}: browser errors`);
    console.log(`ok - ${name}`);
  } catch (e) {
    await page.screenshot({ path: `e2e-${name.replace(/\W+/g, "-")}.png`, fullPage: true }).catch(() => {});
    console.log(`not ok - ${name}`);
    throw e;
  } finally {
    await browser.close();
  }
}

// 1) Wrong password: a readable error, the login form stays.
await run("wrong password shows an error", {}, async page => {
  await signIn(page, EMAIL, PASSWORD + "-wrong");
  await page.getByTestId("error-message").waitFor({ state: "visible" });
  assert.match(await toastText(page), /E-posta veya şifre hatalı/);
  assert.equal(await page.locator("#app").isVisible(), false);
  assert.equal(await page.locator("#login").isVisible(), true);
}, /status of 401/); // the browser logs the rejected login request itself

// 2) Desktop: login opens the dashboard and every admin page loads cleanly.
await run("desktop admin login and pages", { viewport: { width: 1366, height: 900 } }, async page => {
  await signIn(page, EMAIL, PASSWORD);
  await page.locator("#app").waitFor({ state: "visible" });
  assert.equal(await page.locator("#login").isVisible(), false);
  await page.waitForLoadState("networkidle");
  assert.equal((await page.locator("#pageTitle").textContent()).trim(), "Panel");
  assert.equal(await toastText(page), "", "no error toast after login");

  assert.equal(await page.getByTestId("nav-dashboard").isVisible(), true);

  for (const id of ADMIN_PAGES) {
    await openAdminPage(page, id);
    await page.waitForLoadState("networkidle");
    const toast = await toastText(page);
    assert.ok(!/İşlem başarısız|Yetkiniz yok|Bağlantı hatası/.test(toast), `${id}: error toast "${toast}"`);
    assert.equal(await page.getByText("Veri yüklenemedi.").count(), 0, `${id}: data failed to load`);
  }

  // A page reload keeps the user signed in.
  await page.reload();
  await page.locator("#app").waitFor({ state: "visible" });
  assert.equal(await page.locator("#login").isVisible(), false, "reload must not sign the user out");
  await page.waitForLoadState("networkidle");
  assert.equal(await toastText(page), "", "no error toast after reload");

  await page.getByTestId("user-menu-toggle").click();
  await page.locator("#logout").click();
  await page.locator("#login").waitFor({ state: "visible" });
  // After logout a reload stays on the login form.
  await page.reload();
  await page.locator("#login").waitFor({ state: "visible" });
  await page.waitForLoadState("networkidle");
  assert.equal(await page.locator("#app").isVisible(), false, "logout must survive a reload");
});

// 3) Phone: the same login works and the menu opens from the menu button.
await run("mobile admin login and menu", { ...devices["iPhone 13"] }, async page => {
  await signIn(page, EMAIL, PASSWORD);
  await page.locator("#app").waitFor({ state: "visible" });
  await page.waitForLoadState("networkidle");
  assert.equal(await toastText(page), "", "no error toast after login");
  await page.locator("#menuToggle").click();
  await openAdminPage(page, "hotels");
  await page.waitForLoadState("networkidle");
  assert.equal(await page.getByText("Veri yüklenemedi.").count(), 0);
});


// 4) Appearance: system preference, explicit override, persistence across reload and logout.
await run("theme system light dark persistence", { viewport: { width: 1280, height: 800 }, colorScheme: "light" }, async page => {
  await signIn(page, EMAIL, PASSWORD);
  const menu = page.getByTestId("user-menu-toggle");
  await menu.click();
  const selector = page.locator("#themeMode");
  await selector.waitFor();
  assert.equal(await selector.inputValue(), "auto");
  assert.equal(await page.locator("html").getAttribute("data-theme"), "auto");
  assert.equal(await page.locator("html").evaluate(n => getComputedStyle(n).colorScheme), "light");
  await selector.selectOption("dark");
  assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
  assert.equal(await page.locator("html").evaluate(n => getComputedStyle(n).colorScheme), "dark");
  await page.reload();
  await menu.click();
  assert.equal(await selector.inputValue(), "dark", "manual theme survives reload");
  assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
  await page.locator("#logout").click();
  await page.locator("#login").waitFor({ state: "visible" });
  assert.equal(await page.locator("html").getAttribute("data-theme"), "dark", "theme survives logout");
  await signIn(page, EMAIL, PASSWORD);
  await menu.click();
  assert.equal(await selector.inputValue(), "dark", "theme survives login");
  await selector.selectOption("light");
  assert.equal(await page.locator("html").evaluate(n => getComputedStyle(n).colorScheme), "light");
  await selector.selectOption("auto");
  assert.equal(await page.locator("html").evaluate(n => getComputedStyle(n).colorScheme), "light");
  await page.emulateMedia({ colorScheme: "dark" });
  assert.equal(await page.locator("html").evaluate(n => getComputedStyle(n).colorScheme), "dark", "auto tracks system changes");
  assert.equal(await page.evaluate(() => localStorage.getItem("b4b-theme")), "auto");
});

// 5) Excel contract import: preview shows the hotel, nothing is saved until confirmation, confirm saves it.
await run("excel contract import preview and confirm", { viewport: { width: 1280, height: 900 } }, async page => {
  await signIn(page, EMAIL, PASSWORD);
  await page.locator("#app").waitFor({ state: "visible" });
  const dmcName = "E2E Import DMC " + Date.now();
  const created = await page.evaluate(async name => {
    const r = await fetch("/api/admin/agencies", { method: "POST", credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-Requested-With": "bed4book" }, body: JSON.stringify({ name, type: "master" }) });
    return r.status;
  }, dmcName);
  assert.equal(created, 201);
  await page.getByTestId("nav-department-product-contracts").locator("summary").click();
  await page.getByTestId("nav-contract-import").click();
  await page.getByTestId("import-form").waitFor({ state: "visible" });
  // CHANGED on purpose (S1-250, S1.26): no owner field in the form or the API; the owner is derived from the uploader. Only this step changed.
  await page.getByTestId("import-file").setInputFiles(fileURLToPath(new URL("../server/fixtures/SEJOUR - SEJOUR KONTRAT EXCELI ORNEK FORMAT PENINSULA.xlsx", import.meta.url)));
  await page.getByTestId("import-preview-btn").click();
  await page.getByTestId("import-preview").waitFor({ state: "visible" });
  assert.ok((await page.getByTestId("import-preview").textContent()).includes("XANADU RESORT HOTEL"));
  await page.getByTestId("import-confirm").click();
  await page.getByTestId("import-result").waitFor({ state: "visible" });
  assert.match(await page.getByTestId("import-result").textContent(), /XANADU RESORT HOTEL: 5 oda/);
  assert.equal(await toastText(page), "");
});

// T15 hotel/room/rate-plan/calendar coverage runs in this same process: the web UI workflow
// invokes only this file, so chaining keeps the new checks in CI without a workflow edit.
await import("./hotel-inventory.e2e.mjs");

// D1 approval gate: back_office sees Approve/Reject but no agent Save; a DMC role sees no AI Center at all.
await import("./ai-approval-gate.e2e.mjs");

console.log("all browser checks passed");
