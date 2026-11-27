// SITE-R2 (#1211): the redesigned home. Own files only, motion on and off, the quick search only hands over to the panel, the ATLAS bubble answers nothing.
const { test, expect } = require('@playwright/test');
const AGENT = 'https://agent.bed4book.com/**';
for (const [name, url] of [['tr', '/'], ['en', '/en/']]) {
  test.describe('SITE-R2 ' + name, () => {
    test('first screen: one h1, no sideways scroll, own files only, no console errors', async ({ page, baseURL }) => {
      const external = [], errors = [];
      page.on('request', (r) => { if (!r.url().startsWith(baseURL) && !r.url().startsWith('data:')) external.push(r.url()); });
      page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      await page.goto(url); await page.waitForTimeout(1500);
      await expect(page.locator('h1')).toHaveCount(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
      expect(external, 'no request leaves the site').toEqual([]); expect(errors).toEqual([]);
    });
    test('top bar: login outline, demo filled, logo link, language switch reaches the other page', async ({ page }) => {
      await page.goto(url);
      const phone = (page.viewportSize()?.width ?? 1440) <= 980;
      if (!phone) { await expect(page.locator('.bar .login')).toHaveClass(/ghost/); await expect(page.locator('.bar .demo')).toHaveClass(/primary/); await expect(page.locator('.nav a')).toHaveCount(5); await page.locator('.lang a[hreflang=' + (name === 'tr' ? 'en' : 'tr') + ']').click(); } // CHANGED on purpose (#1300): four languages, so the switch holds three links; the test still goes to the other of its two pages
      else { await page.locator('.menu summary').click(); await page.locator('.panel a[hreflang=' + (name === 'tr' ? 'en' : 'tr') + ']').click(); } // CHANGED on purpose (#1300): same, in the menu panel
      await expect(page).toHaveURL(name === 'tr' ? /\/en\/$/ : /\/$/);
    });
    test('quick search: Hotel live, Transfer preview, Flight disabled; submit only hands the search to the panel login', async ({ page }) => {
      await page.route(AGENT, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>panel</title>' }));
      await page.goto(url);
      await expect(page.locator('.tabs button[data-tab=flight]')).toBeDisabled();
      await page.locator('.tabs button[data-tab=transfer]').click(); await expect(page.locator('.tabs button[data-tab=transfer]')).toHaveAttribute('aria-selected', 'true');
      await page.locator('.tabs button[data-tab=hotel]').click();
      await page.locator('.qform input[name=q]').fill('Antalya'); await page.locator('.qform input[name=checkIn]').fill('2026-12-10'); await page.locator('.qform input[name=checkOut]').fill('2026-12-13');
      await Promise.all([page.waitForURL(/agent\.bed4book\.com\/app\//), page.locator('.qform button[type=submit]').click()]);
      const u = new URL(page.url()); expect(u.searchParams.get('q')).toBe('Antalya'); expect(u.searchParams.get('checkIn')).toBe('2026-12-10'); expect(u.searchParams.get('page')).toBe('search');
    });
    test('ATLAS bubble: three example questions, no answers, a link to the panel, Escape closes', async ({ page }) => {
      await page.goto(url); await page.locator('.bubble').click();
      await expect(page.locator('#atlasPanel')).toBeVisible(); await expect(page.locator('#atlasPanel li')).toHaveCount(3);
      await expect(page.locator('#atlasPanel a.btn')).toHaveAttribute('href', 'https://agent.bed4book.com/app/');
      await page.keyboard.press('Escape'); await expect(page.locator('#atlasPanel')).toBeHidden();
    });
    test('scroll reveals fire and the flow line draws itself', async ({ page }) => {
      await page.goto(url);
      await page.locator('#how').scrollIntoViewIfNeeded(); await page.evaluate(() => window.scrollBy(0, 400)); await page.waitForTimeout(900);
      await expect(page.locator('#how h2')).toHaveClass(/in/);
      const p = await page.locator('.flow-draw').evaluate((e) => parseFloat(getComputedStyle(e).getPropertyValue('--p')));
      expect(p).toBeGreaterThan(0.5);
      await expect(page.locator('.bar')).toHaveClass(/scrolled/);
    });
    test('reduced motion: everything is visible and static, no WebGL canvas, the poster stays', async ({ browser, baseURL }) => {
      const ctx = await browser.newContext({ reducedMotion: 'reduce', baseURL }); const page = await ctx.newPage(); await page.goto(url); await page.waitForTimeout(2500);
      await expect(page.locator('.globe canvas')).toHaveCount(0); await expect(page.locator('.globe .poster')).toBeVisible();
      await expect(page.locator('#how h2')).toHaveCSS('opacity', '1'); await expect(page.locator('.flow-draw')).toHaveCSS('stroke-dashoffset', '0px');
      await ctx.close();
    });
  });
}
test('the WebGL globe goes live on desktop (rotating, own files) and phones keep the poster', async ({ page }) => {
  await page.goto('/');
  const phone = (page.viewportSize()?.width ?? 1440) <= 700;
  if (phone) { await page.waitForTimeout(3000); await expect(page.locator('.globe canvas')).toHaveCount(0); await expect(page.locator('.globe .poster')).toBeVisible(); }
  else { await expect(page.locator('.globe.is-live canvas')).toHaveCount(1, { timeout: 20000 }); await expect(page.locator('.globe .poster')).toHaveCSS('opacity', '0'); }
});
