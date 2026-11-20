// #188 P0: header shrink must not oscillate near the scroll threshold.
import { chromium } from "playwright";
import assert from "node:assert/strict";
const BASE = process.env.BASE_URL || `http://127.0.0.1:${process.env.PORT || 3000}`;
assert.ok(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD, "Admin test credentials required");
const browser = await chromium.launch();
try {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport });
    await page.goto(BASE + "/app/");
    await page.getByTestId("login-email").fill(process.env.ADMIN_EMAIL);
    await page.getByTestId("login-password").fill(process.env.ADMIN_PASSWORD);
    await page.getByTestId("login-submit").click();
    await page.locator("#appHeader").waitFor({ state: "visible" });
    await page.evaluate(() => { document.body.style.minHeight = "2400px"; window.scrollTo(0, 0); });
    let previous = await page.locator("#appHeader").evaluate(el => el.classList.contains("scrolled"));
    let transitions = 0;
    for (let y = 0; y <= 200; y += 5) {
      await page.evaluate(y => window.scrollTo(0, y), y);
      await page.waitForTimeout(35);
      const current = await page.locator("#appHeader").evaluate(el => el.classList.contains("scrolled"));
      if (current !== previous) transitions++;
      previous = current;
    }
    assert.ok(transitions <= 2, `header oscillated ${transitions} times at ${viewport.width}px`);
    console.log(`ok - #188 header scroll stability ${viewport.width}x${viewport.height}`);
    await page.close();
  }
} finally { await browser.close(); }
