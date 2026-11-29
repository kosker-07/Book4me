// #1214 A: fixes on the current base site (no redesign): one logo, no 3D map block, no sideways overflow, the pilot date, the globe off phones, the poster.
const { test, expect } = require('@playwright/test');
const PAGES = ['/', '/ai-first-solutions.html'];
for (const url of PAGES) {
  test('no sideways overflow on ' + url + ' at 1440, 1024 and 390', async ({ page }) => {
    for (const width of [1440, 1024, 390]) {
      await page.setViewportSize({ width, height: 900 }); await page.goto(url); await page.waitForTimeout(1200);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), url + ' at ' + width).toBe(true);
    }
  });
}
test('ai-first-solutions: one logo, painted once (the header artwork); the link keeps its name', async ({ page }) => {
  await page.goto('/ai-first-solutions.html');
  const img = page.locator('.brand img'); await expect(img).toHaveCount(1); await expect(img).toHaveCSS('opacity', '0');
  await expect(page.locator('.brand')).toHaveAttribute('aria-label', /BED4BOOK/);
});
test('home: the 3D map block is gone, the network section keeps heading and text, no map code runs', async ({ page }) => {
  const errors = []; page.on('pageerror', (e) => { if (!/Failed to fetch dynamically imported module|esm\.sh/.test(e.message)) errors.push(e.message); });
  await page.goto('/'); await page.waitForTimeout(1500);
  await expect(page.locator('.b4b-atlas-grid')).toHaveCount(0); await expect(page.locator('.v3-map-glass')).toHaveCount(0); await expect(page.locator('.b4b-terrain')).toHaveCount(0);
  await expect(page.locator('#global-network h2')).toHaveText('Global Bağlantı Ağımız'); await expect(page.locator('#global-network')).not.toContainText('Harita temsili');
  expect(errors, 'no script error without the map').toEqual([]);
});
test('home: the pilot is 12 January 2027 everywhere (no December 2026 pilot left)', async ({ page }) => {
  await page.goto('/'); await page.waitForTimeout(1500);
  await expect(page.locator('.b4b-next')).toHaveText('Pilot hedefi · 12 Ocak 2027');
  await expect(page.locator('[data-pilot-countdown]')).toContainText(/Pilota \d+ gün kaldı|Hedef aralığı/);
  const html = await page.content(); expect(html).not.toMatch(/Aralık 2026 · Otel pilotu|Pilot hedefi · Aralık 2026|December 2026/);
  await page.locator('[data-lang=en]').first().click(); await expect(page.locator('.b4b-next')).toHaveText('Pilot target · 12 January 2027');
});
test('home: the globe is not started on phones or with reduced motion (the poster stays); on desktop it goes live', async ({ page, browser, baseURL }) => {
  const width = page.viewportSize()?.width ?? 1440;
  await page.goto('/'); await page.waitForTimeout(width <= 700 ? 3500 : 12000);
  if (width <= 700) { await expect(page.locator('.b4b-webgl-globe canvas')).toHaveCount(0); await expect(page.locator('.v3-globe')).toHaveCSS('background-image', /globe-poster\.svg/); }
  else await expect(page.locator('.b4b-webgl-globe canvas')).toHaveCount(1, { timeout: 20000 });
  const ctx = await browser.newContext({ reducedMotion: 'reduce', baseURL }); const calm = await ctx.newPage(); await calm.goto('/'); await calm.waitForTimeout(3500);
  await expect(calm.locator('.b4b-webgl-globe canvas')).toHaveCount(0); await ctx.close();
});
