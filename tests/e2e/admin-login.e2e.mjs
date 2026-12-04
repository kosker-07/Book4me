// Browser test for the admin UI at /app (real Chromium via Playwright).
// Catches what the server tests cannot: JavaScript that fails to parse or
// throws in the browser. Both of these locked staging logins on 2026-11-08.
//
// Env: BASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD (the server bootstraps this admin).
import { chromium, devices } from "playwright";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";

const BASE = process.env.BASE_URL || `http://127.0.0.1:${process.env.PORT || 3000}`;
const EMAIL = process.env.ADMIN_EMAIL;
const PASSWORD = process.env.ADMIN_PASSWORD;
assert.ok(EMAIL && PASSWORD, "ADMIN_EMAIL and ADMIN_PASSWORD are required");

// Admin pages that load data from the API; each must open without an error.
const ADMIN_PAGES = ["dashboard", "bookings", "hotels", "contract-import", "markets", "agencies", "currencies", "platform-settings", "integrations", "reports", "distribution", "account"];

function watchErrors(page, allowConsole) {
  const errors = [];
  page.on("pageerror", e => errors.push("pageerror: " + e.message));
  page.on("console", m => {
    if (m.type() !== "error" || (allowConsole && allowConsole.test(m.text()))) return;
    errors.push("console: " + m.text());
  });
  page.on("requestfailed", r => errors.push("requestfailed: " + r.url()));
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
    assert.deepEqual(errors, [], `${name}: browser errors`);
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
  await page.locator("select[name=ownerAgencyId]").selectOption({ label: dmcName });
  const sourceFile = fileURLToPath(new URL("../server/fixtures/SEJOUR - SEJOUR KONTRAT EXCELI ORNEK FORMAT PENINSULA.xlsx", import.meta.url));
  await page.getByTestId("import-file").setInputFiles(sourceFile);
  const uploaded = page.waitForResponse(r => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/contracts/import/preview");
  await page.getByTestId("import-preview-btn").click();
  await page.getByTestId("import-preview").waitFor({ state: "visible" });
  assert.ok((await page.getByTestId("import-preview").textContent()).includes("XANADU RESORT HOTEL"));
  assert.equal((await uploaded).status(), 201);
  const importId = await page.getByTestId("import-preview-result").getAttribute("data-import-id");
  assert.match(importId ?? "", /^[0-9a-f-]{36}$/i);
  const payload = await page.evaluate(async id => {
    const r = await fetch("/api/contracts/import/" + encodeURIComponent(id), { credentials: "same-origin" });
    if (!r.ok) throw new Error("stored preview unavailable: " + r.status);
    return r.json();
  }, importId);
  const expectedRooms = payload.hotels.flatMap(h => h.rooms).filter(r => r.prices?.length);
  assert.ok(expectedRooms.length > 0, "real workbook returned no price cells");
  const roomRows = page.getByTestId("cp-room");
  assert.equal(await roomRows.count(), expectedRooms.length);
  for (let i = 0; i < expectedRooms.length; i++) {
    const button = roomRows.nth(i).getByRole("button");
    await button.click();
    assert.equal(await button.getAttribute("aria-expanded"), "true");
    const details = page.getByTestId("cp-room-prices").nth(i);
    assert.equal(await details.isVisible(), true);
    assert.deepEqual(await details.getByTestId("cp-src").allTextContents(),
      expectedRooms[i].prices.map(p => p.source.sheet + "!" + p.source.cell));
    const amounts = await details.getByTestId("cp-amount").evaluateAll(cells => cells.map(c => [c.dataset.amount, c.dataset.currency]));
    assert.deepEqual(amounts, expectedRooms[i].prices.map(p => [String(p.amount), p.currency || ""]));
  }
  const unresolved = payload.unread?.length || payload.questions?.length;
  if (unresolved) {
    assert.equal(await page.getByTestId("import-confirm").isDisabled(), true, "open items block confirmation");
  }
  assert.equal(await page.getByTestId("import-confirm").isEnabled(), true, "the resolved reference workbook can be confirmed");
  const wizard = page.getByTestId("import-price-review");
  const flagsVisible = await wizard.isVisible();
  const firstPromise = page.waitForResponse(r => r.request().method() === "POST" && /\/api\/contracts\/import\/[^/]+\/(confirm|price-review)$/.test(new URL(r.url()).pathname));
  await page.getByTestId("import-confirm").click();
  const first = await firstPromise;
  assert.equal(first.status(), 200, "normal UI flow must not log a network error");
  if (flagsVisible) {
    assert.ok(new URL(first.url()).pathname.endsWith("/price-review"), "flagged upload requests separate review before final confirm");
    assert.equal((await first.json()).priceReview.state, "required");
    assert.equal(await page.getByTestId("import-result").isVisible(), false, "ordinary approval did not store the flagged import");
    const second = page.getByTestId("import-price-review-approve");
    await second.waitFor({ state: "visible" });
    await second.click();
  } else assert.ok(new URL(first.url()).pathname.endsWith("/confirm"), "ordinary approval works when no anomaly is flagged");
  await page.getByTestId("import-result").waitFor({ state: "visible" });
  assert.match(await page.getByTestId("import-result").textContent(), /XANADU RESORT HOTEL: 5 oda/);
  assert.equal(await toastText(page), "");
  const expectedHref = "/api/contracts/import/" + importId + "/original";
  assert.equal(await page.getByTestId("import-result").locator("a[download]").getAttribute("href"), expectedHref);
  // Finish legitimate requests before navigating away; the browser guard still rejects every failed request.
  await page.waitForLoadState("networkidle");
  await page.reload({ waitUntil: "networkidle" });
  await page.getByTestId("nav-department-product-contracts").waitFor();
  const link = page.getByTestId("nav-contract-import");
  if (!(await page.getByTestId("import-form").isVisible())) {
    if (!(await link.isVisible())) await page.getByTestId("nav-department-product-contracts").locator("summary").click();
    await link.click();
  }
  const historyDownload = page.getByTestId("import-history").locator('a[download][href="' + expectedHref + '"]');
  await historyDownload.waitFor({ state: "visible" });
  const downloaded = page.waitForEvent("download");
  await historyDownload.click();
  const download = await downloaded;
  assert.equal(await download.failure(), null);
  assert.deepEqual(await readFile(await download.path()), await readFile(sourceFile), "download after reload matches the original workbook");
  console.log("ok - source cells match displayed prices; archived Excel matches original bytes");

});

// T15 hotel/room/rate-plan/calendar coverage runs in this same process: the web UI workflow
// invokes only this file, so chaining keeps the new checks in CI without a workflow edit.
await import("./hotel-inventory.e2e.mjs");

// D1 approval gate: back_office sees Approve/Reject but no agent Save; a DMC role sees no AI Center at all.
await import("./ai-approval-gate.e2e.mjs");

console.log("all browser checks passed");
