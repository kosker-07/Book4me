// #1214 A, moved to the SITE-R2 home (the old checks are kept in their intent, not dropped): no sideways overflow, one logo, no 3D map and no network section, no stale pilot date, the globe stays off phones and reduced motion.
const { test, expect } = require('@playwright/test');
const PAGES = ['/', '/en/', '/ai-first-solutions.html'];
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
// was: "the 3D map block is gone, the network section keeps heading and text". S1.25 section 5.3 removed the network and the sample-workflow sections altogether, so the check now asserts that.
for (const url of ['/', '/en/']) {
  test('home ' + url + ': no 3D map block, no network or sample-workflow section, no map code runs', async ({ page }) => {
    const errors = []; page.on('pageerror', (e) => { if (!/Failed to fetch dynamically imported module|esm\.sh/.test(e.message)) errors.push(e.message); });
    await page.goto(url); await page.waitForTimeout(1500);
    for (const sel of ['.b4b-atlas-grid', '.v3-map-glass', '.b4b-terrain', '#global-network', '#workflows']) await expect(page.locator(sel), sel).toHaveCount(0);
    expect(errors, 'no script error').toEqual([]);
  });
}
// was: "the pilot is 12 January 2027 everywhere". The roadmap (kept by S1.25 Ek 5.3) carries the pilot date: 12 Ocak 2027 / 12 January 2027, and no stale December 2026 pilot appears anywhere.
for (const [url, date] of [['/', '12 Ocak 2027'], ['/en/', '12 January 2027']]) {
  test('home ' + url + ': the roadmap shows the pilot on ' + date + ' and no December 2026 pilot is left', async ({ page }) => {
    await page.goto(url); await page.waitForTimeout(1000);
    await expect(page.locator('#roadmap')).toContainText(date);
    const text = await page.locator('body').innerText();
    expect(text).not.toMatch(/Aralık 2026 · Otel pilotu|Pilot hedefi · Aralık 2026|December 2026/);
  });
}
// was: "the globe is not started on phones or with reduced motion (the poster stays); on desktop it goes live". Same rule in globe-r2.js: no canvas on phones / reduced motion, the poster image stays; a canvas on desktop.
test('home: the globe is not started on phones or with reduced motion (the poster stays); on desktop it goes live', async ({ page, browser, baseURL }) => {
  const width = page.viewportSize()?.width ?? 1440;
  await page.goto('/'); await page.waitForTimeout(width <= 700 ? 3500 : 12000);
  if (width <= 700) { await expect(page.locator('[data-globe] canvas')).toHaveCount(0); await expect(page.locator('[data-globe] img.poster')).toHaveCount(1); }
  else await expect(page.locator('[data-globe] canvas')).toHaveCount(1, { timeout: 20000 });
  const ctx = await browser.newContext({ reducedMotion: 'reduce', baseURL }); const calm = await ctx.newPage(); await calm.goto('/'); await calm.waitForTimeout(3500);
  await expect(calm.locator('[data-globe] canvas')).toHaveCount(0); await expect(calm.locator('[data-globe] img.poster')).toHaveCount(1); await ctx.close();
});
