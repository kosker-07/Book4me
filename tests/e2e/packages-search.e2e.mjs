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
  const context = await browser.newContext(contextOptions);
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
  const ai = page.locator("#aiAssistBtn");
  const icon = ai.locator("img");
  assert.match((await icon.getAttribute("src")) || "", /ai-icon-full-512\.png$/);
  assert.equal(await icon.getAttribute("width"), "64", "approved full icon source must be used");
  assert.equal((await ai.innerText()).trim(), "", "AI control must be icon-only");
  await page.getByTestId("nav-department-reservations").locator("summary").click();
  await page.getByTestId("nav-search").click();
  await page.waitForLoadState("networkidle");

  const tabs = ["Oteller", "Paketler", "Transfer", "Turlar", "Uçuşlar"];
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

// S1-160c: header background is header-unified.svg; after scrolling 400 px the header height is 72 px; back at the top it is >= 144 px (desktop 1440x900).
await run("S1-160c header scroll shrink", { viewport: { width: 1440, height: 900 } }, async page => {
  await signIn(page, EMAIL, PASSWORD);
  await page.locator("#app").waitFor({ state: "visible" });
  const header = page.locator("header.topbar, header.b4b-header");
  await header.waitFor();
  const bg = await header.evaluate(el => getComputedStyle(el).backgroundImage);
  assert.match(bg, /header-unified\.svg/);
  const startH = await header.evaluate(el => el.getBoundingClientRect().height);
  assert.ok(startH >= 144, `start height ${startH}`);
  await page.evaluate(() => {
    document.body.style.minHeight = "2400px";
    window.scrollTo(0, 400);
  });
  await page.waitForTimeout(300);
  const midH = await header.evaluate(el => el.getBoundingClientRect().height);
  assert.ok(Math.abs(midH - 72) < 4, `scrolled height ${midH}`);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  const endH = await header.evaluate(el => el.getBoundingClientRect().height);
  assert.ok(endH >= 144, `restored height ${endH}`);
});

// S1-160d: UI follows the S1-072 language order; ar is RTL (dir=rtl on the root).
await run("S1-160d language order and RTL", { viewport: { width: 1440, height: 900 } }, async page => {
  await signIn(page, EMAIL, PASSWORD);
  await page.locator("#app").waitFor({ state: "visible" });
  // Language switcher order EN/TR/AR/RU
  const langs = page.locator("[data-testid^=lang-]");
  const order = await langs.evaluateAll(nodes => nodes.map(n => n.getAttribute("data-testid") || n.textContent));
  assert.deepEqual(order.slice(0, 4), ["lang-en", "lang-tr", "lang-ar", "lang-ru"]);
  await page.getByTestId("lang-ar").click();
  assert.equal(await page.locator("html").getAttribute("dir"), "rtl");
});

console.log("packages search checks passed");

const aiViewports = [[1440, 900], [1366, 768], [768, 1024], [390, 844]];
for (const [width, height] of aiViewports) {
  const mobile = width === 390;
  const tag = `${width}x${height}`;
  await run(`AI icon ${tag}`, { viewport: { width, height }, hasTouch: mobile, isMobile: mobile }, async page => {
    await signIn(page, EMAIL, PASSWORD);
    await page.locator("#app").waitFor({ state: "visible" });

    const button = page.locator("#aiAssistBtn");
    const image = button.locator("img");
    const panel = page.locator("#aiPanel");
    const screenshot = state => page.locator("#appHeader").screenshot({
      path: `ui-shots/ai-icon/${tag}-${state}.png`,
    });
    await button.waitFor({ state: "visible" });
    const normal = await image.evaluate(async img => {
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const pixel = (x, y) => [...ctx.getImageData(x, y, 1, 1).data];
      return {
        size: [canvas.width, canvas.height],
        corners: [[0, 0], [511, 0], [0, 511], [511, 511]].map(([x, y]) => pixel(x, y)[3]),
        number: pixel(280, 138),
        sparkle: pixel(358, 203),
        blend: getComputedStyle(img).mixBlendMode,
        transform: getComputedStyle(img).transform,
      };
    });
    assert.deepEqual(normal.size, [512, 512]);
    assert.deepEqual(normal.corners, [0, 0, 0, 0]);
    assert(normal.number[0] > 230 && normal.number[3] > 230, "red artwork remains visible");
    assert(normal.sparkle.every(channel => channel > 235), "white sparkle remains visible");
    assert.equal(normal.blend, "normal");
    assert(await button.evaluate(el => {
      const icon = el.getBoundingClientRect();
      const root = document.documentElement;
      return root.scrollWidth <= root.clientWidth && icon.left >= 0 && icon.right <= root.clientWidth
        && ["#globalSearchBtn", "#bellBtn", "#themeMode"].every(selector => {
          const other = document.querySelector(selector).getBoundingClientRect();
          return !other.width || icon.right <= other.left || icon.left >= other.right
            || icon.bottom <= other.top || icon.top >= other.bottom;
        });
    }), "icon fits alongside neighboring controls");
    await screenshot("normal");

    if (!mobile) {
      await button.hover();
      await image.evaluate(img => Promise.all(img.getAnimations().map(animation => animation.finished)));
      const hover = await image.evaluate(img => ({
        transform: getComputedStyle(img).transform,
        glow: getComputedStyle(img).filter,
      }));
      assert.notEqual(hover.transform, normal.transform);
      assert.match(hover.transform, /^matrix3d\(/);
      assert.match(hover.glow, /drop-shadow/);
      await screenshot("hover");

      await page.emulateMedia({ reducedMotion: "reduce" });
      assert.equal(await image.evaluate(img => getComputedStyle(img).transform), "none");
      assert.equal(await image.evaluate(img => getComputedStyle(img).transitionDuration), "0s");
    }
    if (mobile) await button.tap();
    else await button.click();
    await panel.waitFor({ state: "visible" });
    assert.equal(await button.getAttribute("aria-expanded"), "true");
    await panel.locator("[data-close-ai]").click();
    await panel.waitFor({ state: "hidden" });
    assert.equal(await button.getAttribute("aria-expanded"), "false");
  });
}
