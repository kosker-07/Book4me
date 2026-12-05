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
  page.on("requestfailed", r => errors.push("requestfailed: " + r.method() + " " + new URL(r.url()).pathname + " " + (r.failure()?.errorText ?? "unknown")));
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
  const decoyCompleted = page.waitForEvent("requestfinished", request =>
    request.method() === "POST" && new URL(request.url()).pathname === "/api/admin/agencies");
  const created = await page.evaluate(async name => {
    const r = await fetch("/api/admin/agencies", { method: "POST", credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-Requested-With": "bed4book" }, body: JSON.stringify({ name, type: "master" }) });
    const raw = await r.text();
    return { status: r.status, complete: raw.length > 0, body: JSON.parse(raw) };
  }, dmcName);
  assert.equal(created.status, 201);
  assert.equal(created.complete, true, "decoy create body must arrive before navigation");
  assert.ok(created.body && typeof created.body === "object");
  await decoyCompleted;
  await page.getByTestId("nav-department-product-contracts").locator("summary").click();
  await page.getByTestId("nav-contract-import").click();
  await page.getByTestId("import-form").waitFor({ state: "visible" });
  const importForm = page.getByTestId("import-form");
  const owner = importForm.getByTestId("import-owner");
  await owner.waitFor({ state: "visible" });
  assert.equal((await owner.innerText()).trim(), "Sözleşme sahibi: BED4BOOK");
  assert.equal(await importForm.locator('[name="ownerAgencyId"]').count(), 0, "no owner override in the form");
  const uploaded = fileURLToPath(new URL("../server/fixtures/SEJOUR - SEJOUR KONTRAT EXCELI ORNEK FORMAT PENINSULA.xlsx", import.meta.url));
  await page.getByTestId("import-file").setInputFiles(uploaded);
  const [preview] = await Promise.all([
    page.waitForResponse(r => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/contracts/import/preview"),
    page.getByTestId("import-preview-btn").click(),
  ]);
  assert.equal(preview.status(), 201);
  assert.equal(new URL(preview.url()).searchParams.has("ownerAgencyId"), false);
  await page.getByTestId("import-preview").waitFor({ state: "visible" });
  assert.ok((await page.getByTestId("import-preview").textContent()).includes("XANADU RESORT HOTEL"));
  await page.getByTestId("import-confirm").click();
  await page.getByTestId("import-result").waitFor({ state: "visible" });
  assert.match(await page.getByTestId("import-result").textContent(), /XANADU RESORT HOTEL: 5 oda/);
  assert.equal(await toastText(page), "");
  const original = page.getByTestId("import-result").locator('a[download]');
  const href = await original.getAttribute("href");
  assert.match(href ?? "", /^\/api\/contracts\/import\/[0-9a-f-]{36}\/original$/i);
  await page.reload();
  await page.getByTestId("nav-department-product-contracts").waitFor();
  const importLink = page.getByTestId("nav-contract-import");
  if (!(await importLink.isVisible())) await page.getByTestId("nav-department-product-contracts").locator("summary").click();
  await importLink.click();
  const historyDownload = page.getByTestId("import-history").locator('a[download][href="' + href + '"]');
  await historyDownload.waitFor({ state: "visible" });
  const downloadPromise = page.waitForEvent("download");
  await historyDownload.click();
  const download = await downloadPromise;
  assert.equal(await download.failure(), null);
  assert.deepEqual(await readFile(await download.path()), await readFile(uploaded), "history downloads the original Excel after reload, byte for byte");
  console.log("ok - original Excel browser download matches source after reload");
});

// T15 hotel/room/rate-plan/calendar coverage runs in this same process: the web UI workflow
// invokes only this file, so chaining keeps the new checks in CI without a workflow edit.
await import("./hotel-inventory.e2e.mjs");

// D1 approval gate: back_office sees Approve/Reject but no agent Save; a DMC role sees no AI Center at all.
await import("./ai-approval-gate.e2e.mjs");

console.log("all browser checks passed");
