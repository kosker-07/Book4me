// UI screenshot sheet for every UI pull request (observational; never fails the build).
// Signs in as the e2e admin and captures the login screen plus every visible menu page
// in 4 UI languages (EN / TR / AR / RU, S1-072) on desktop and mobile. Output: ui-shots/ + ui-shots/index.html
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
const base = process.env.BASE_URL || `http://127.0.0.1:${process.env.PORT || 3000}`;
const email = process.env.ADMIN_EMAIL, password = process.env.ADMIN_PASSWORD;
const locales = [["en", "en-US"], ["tr", "tr-TR"], ["ar", "ar-SA"], ["ru", "ru-RU"]];
const viewports = [["desktop", { width: 1440, height: 900 }], ["mobile", { width: 390, height: 844 }]];
const MAX_PAGES = 15;
mkdirSync("ui-shots", { recursive: true });
const browser = await chromium.launch();
const sheet = [];
for (const [lang, locale] of locales) {
  for (const [vpName, viewport] of viewports) {
    const dir = `${lang}-${vpName}`;
    mkdirSync(`ui-shots/${dir}`, { recursive: true });
    const context = await browser.newContext({ viewport, locale, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const shots = [];
    const shot = async (name) => {
      await page.waitForLoadState("networkidle").catch(() => {});
      await page.waitForTimeout(300);
      const file = `${dir}/${name}.png`;
      await page.screenshot({ path: `ui-shots/${file}`, fullPage: true }).catch(e => console.log("shot failed", file, String(e).slice(0, 120)));
      shots.push([name, file]);
    };
    try {
      await page.goto(base + "/app/");
      await page.locator("#login").waitFor({ state: "visible", timeout: 15000 });
      await shot("00-login");
      await page.getByTestId("login-email").fill(email);
      await page.getByTestId("login-password").fill(password);
      await page.getByTestId("login-submit").click();
      await page.locator("#app").waitFor({ state: "visible", timeout: 15000 });
      await shot("01-home");
      const ids = await page.$$eval('[data-testid^="nav-"]', els => [...new Set(els.map(e => e.dataset.testid.slice(4)))]);
      let n = 2;
      for (const id of ids.slice(0, MAX_PAGES)) {
        try {
          const target = page.getByTestId("nav-" + id).first();
          if (!await target.isVisible()) {
            const menu = page.locator("#menuToggle");
            if (await menu.isVisible()) await menu.click();
          }
          await target.click({ timeout: 4000 });
          await shot(String(n++).padStart(2, "0") + "-" + id);
        } catch (e) { console.log(`skip ${dir} nav-${id}: ${String(e).slice(0, 120)}`); }
      }
    } catch (e) { console.log(`run ${dir} stopped: ${String(e).slice(0, 200)}`); }
    sheet.push([dir, shots]);
    await context.close();
  }
}
await browser.close();
const html = `<!doctype html><meta charset="utf-8"><title>BED4BOOK UI screenshots</title>
<style>body{font-family:sans-serif;background:#111;color:#eee;margin:16px}h2{color:#e30613}figure{display:inline-block;margin:6px;vertical-align:top}img{max-width:360px;border:1px solid #333}figcaption{font-size:12px}</style>
<h1>BED4BOOK UI screenshots</h1>` + sheet.map(([dir, shots]) => `<h2>${dir}</h2>` +
  shots.map(([n, f]) => `<figure><a href="${f}"><img src="${f}" loading="lazy"></a><figcaption>${n}</figcaption></figure>`).join("")).join("");
writeFileSync("ui-shots/index.html", html);
console.log("UI shots:", sheet.map(([d, s]) => `${d}=${s.length}`).join(" "));
