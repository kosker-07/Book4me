// Browser test for the packages search UI (S1-160).
// Same style as admin-login.e2e.mjs. Real Chromium via Playwright.
//
// Env: BASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD.
import { chromium, devices } from "playwright";
import assert from "node:assert/strict";

const BASE = process.env.BASE_URL || `http://127.0.0.1:${process.env.PORT || 3000}`;
const EMAIL = process.env.ADMIN_EMAIL;
const PASSWORD = process.env.ADMIN_PASSWORD;
assert.ok(EMAIL && PASSWORD, "ADMIN_EMAIL and ADMIN_PASSWORD are required");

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

async function run(name, contextOptions, body, allowConsole) {
  const browser = await chromium.launch();
  // the product tabs are translated now (hs.tab.*): these assertions are Turkish, so run in tr-TR like admin-login does (J20)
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

// S1-160a: five tabs render; Paketler shows flight strip and every search field, incl. İkamet ülkesi.
await run("S1-160a packages tabs and search fields", { viewport: { width: 1440, height: 900 } }, async page => {
  await signIn(page, EMAIL, PASSWORD);
  await page.locator("#app").waitFor({ state: "visible" });
  await page.getByTestId("nav-department-reservations").locator("summary").click();
  await page.getByTestId("nav-search").click();
  await page.waitForLoadState("networkidle");

  // owner decision 26 Nov: Hotels | Flights | Packages | Transfer | Tours
  const tabs = ["Oteller", "Uçuşlar", "Paketler", "Transfer", "Turlar"];
  for (const t of tabs) {
    await page.getByRole("tab", { name: t }).waitFor({ state: "visible" });
  }
  await page.getByRole("tab", { name: "Paketler" }).click();
  await page.getByText("Uçuşu değiştir").waitFor({ state: "visible" });
  const packagePanel = page.locator("#product-packages");
  for (const label of ["Bölge / Otel", "Giriş – Çıkış", "Misafirler & Oda", "Milliyet", "İkamet ülkesi", "Konsept", "Para birimi"]) {
    await packagePanel.getByText(label, { exact: true }).first().waitFor({ state: "visible" });
  }
  await page.getByTestId("pkg-nationality").waitFor({ state: "visible" });
  await page.getByRole("button", { name: "Ara", exact: true }).waitFor({ state: "visible" });
  assert.equal(await toastText(page), "");
});

// S1-160b: a 6th room cannot be added (control disabled + message).
await run("S1-160b max 5 rooms", { viewport: { width: 1440, height: 900 } }, async page => {
  await signIn(page, EMAIL, PASSWORD);
  await page.locator("#app").waitFor({ state: "visible" });
  await page.getByTestId("nav-department-reservations").locator("summary").click();
  await page.getByTestId("nav-search").click();
  await page.getByRole("tab", { name: "Paketler" }).click();
  const addBtn = page.getByTestId("add-room");
  for (let i = 0; i < 4; i++) await addBtn.click();
  assert.equal(await page.locator("#product-packages").getByTestId("room-row").count(), 5);
  assert.equal(await addBtn.isEnabled(), false);
  assert.match((await page.locator("#product-packages").getByText(/en fazla 5|maksimum 5/i).textContent()) || "", /5/);
});

async function assertSettledHeaderHeight(page, header, label, matchesHeight) {
  let previousHeight;
  let height;
  const deadline = Date.now() + 2000;
  do {
    height = await header.evaluate(el => el.getBoundingClientRect().height);
    // The previous scroll state's height can repeat before the transition starts.
    if (height === previousHeight && matchesHeight(height)) return;
    previousHeight = height;
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    await page.waitForTimeout(Math.min(50, remaining));
  } while (Date.now() < deadline);
  assert.fail(`${label} height ${height} did not settle at the expected height within 2 s`);
}

// S1-160c: header background is header-waves.svg (corporate-site/header-waves.svg per S1.34 / #1601); after scrolling 400 px the header height is 68 px (#716 compact shell); back at the top it is >= 92 px (desktop 1440x900).
await run("S1-160c header scroll shrink", { viewport: { width: 1440, height: 900 } }, async page => {
  await signIn(page, EMAIL, PASSWORD);
  await page.locator("#app").waitFor({ state: "visible" });
  const header = page.locator("header.topbar, header.b4b-header");
  await header.waitFor();
  const bg = await header.evaluate(el => getComputedStyle(el).backgroundImage);
  assert.match(bg, /header-waves\.svg/);
  const startH = await header.evaluate(el => el.getBoundingClientRect().height);
  assert.ok(startH >= 92, `start height ${startH}`);
  await page.evaluate(() => {
    document.body.style.minHeight = "2400px";
    window.scrollTo(0, 400);
  });
  // CHANGED on purpose (owner decision #1214 B): the app top bar is the corporate site's 109 px bar and does NOT shrink on scroll (app-bar.e2e.mjs asserts "no shrink on scroll"); it used to shrink to 68 px (#716).
  await assertSettledHeaderHeight(page, header, "scrolled", height => Math.abs(height - 109) < 4);
  await page.evaluate(() => window.scrollTo(0, 0));
  await assertSettledHeaderHeight(page, header, "restored", height => height >= 92);
});

// S1-160d: UI follows the S1-072 language order; ar is RTL (dir=rtl on the root).
await run("S1-160d language order and RTL", { viewport: { width: 1440, height: 900 } }, async page => {
  await signIn(page, EMAIL, PASSWORD);
  await page.locator("#app").waitFor({ state: "visible" });
  // Language switcher order EN/TR/AR/RU
  await page.getByTestId("user-menu-toggle").click();
  const langs = page.locator("[data-testid^=lang-]");
  const order = await langs.evaluateAll(nodes => nodes.map(n => n.getAttribute("data-testid") || n.textContent));
  assert.deepEqual(order.slice(0, 4), ["lang-en", "lang-tr", "lang-ar", "lang-ru"]);
  await page.getByTestId("lang-ar").click();
  await page.locator("html[dir=rtl]").waitFor();
  assert.equal(await page.locator("html").getAttribute("dir"), "rtl");
  // the language is saved on the account (#756): put it back to Turkish, the language these real-server checks run in (tr-TR);
  // later steps (compact-five-tabs) expect Turkish labels
  if (!(await page.getByTestId("lang-tr").isVisible())) await page.getByTestId("user-menu-toggle").click(); // the menu may still be open
  await page.getByTestId("lang-tr").click();
  await page.locator("html[dir=ltr]").waitFor();
  await page.waitForTimeout(300);
});

console.log("packages search checks passed");
