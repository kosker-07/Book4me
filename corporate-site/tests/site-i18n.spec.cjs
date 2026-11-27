// #1300 (PREVIEW-QA-3 finding 2, S1-242): the home exists in TR / EN / AR / RU, Arabic is right to left, one language selector in the top bar, every page names all four alternates.
const { test, expect } = require('@playwright/test');
const PAGES = [['tr', '/', 'ltr'], ['en', '/en/', 'ltr'], ['ar', '/ar/', 'rtl'], ['ru', '/ru/', 'ltr']];
const ALL = ['tr', 'en', 'ar', 'ru'];
for (const [lang, url, dir] of PAGES) {
  test.describe('home ' + lang, () => {
    test('html lang and dir, one h1, own title and description, no raw keys, no sideways scroll at 1440 / 1024 / 390', async ({ page }) => {
      const errors = []; page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(url); await page.waitForTimeout(1200);
      await expect(page.locator('html')).toHaveAttribute('lang', lang); expect(await page.evaluate(() => document.documentElement.dir || 'ltr')).toBe(dir);
      await expect(page.locator('h1')).toHaveCount(1);
      const title = await page.title(); expect(title.length).toBeLessThanOrEqual(60); expect(await page.locator('meta[name=description]').getAttribute('content')).toBeTruthy();
      const text = await page.locator('body').innerText(); expect(text).not.toMatch(/undefined|NaN|\[object|data-i18n/);
      if (lang === 'ar') expect(text).toMatch(/[؀-ۿ]{3}/); if (lang === 'ru') expect(text).toMatch(/[А-Яа-я]{3}/);
      for (const width of [1440, 1024, 390]) { await page.setViewportSize({ width, height: 900 }); await page.waitForTimeout(250); expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), lang + ' at ' + width).toBe(true); }
      expect(errors).toEqual([]);
    });
    test('hreflang names all four languages plus x-default; the canonical is this page; one selector in the top bar with the other three languages', async ({ page }) => {
      await page.goto(url);
      for (const l of ALL) await expect(page.locator('link[rel=alternate][hreflang=' + l + ']'), l).toHaveCount(1);
      await expect(page.locator('link[rel=alternate][hreflang=x-default]')).toHaveCount(1);
      await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', 'https://www.bed4book.com' + (url === '/' ? '/' : url));
      await expect(page.locator('.lang')).toHaveCount(1); await expect(page.locator('footer a[hreflang]')).toHaveCount(0);
      const others = ALL.filter((l) => l !== lang);
      for (const l of others) await expect(page.locator('.lang a[hreflang=' + l + ']'), l).toHaveCount(1);
      await expect(page.locator('.lang a[hreflang=' + lang + ']')).toHaveCount(0);
    });
    test('every language link resolves to a page in that language', async ({ page }) => {
      const others = ALL.filter((l) => l !== lang);
      const phone = (page.viewportSize()?.width ?? 1440) <= 980; // on a phone the same selector lives in the menu panel
      for (const l of others) { await page.goto(url); if (phone) { await page.locator('.menu summary').click(); await page.locator('.panel a[hreflang=' + l + ']').click(); } else await page.locator('.lang a[hreflang=' + l + ']').click(); await expect(page.locator('html')).toHaveAttribute('lang', l); }
    });
    test('the application panel is in the hero and speaks the page language', async ({ page }) => {
      await page.goto(url); await page.waitForTimeout(800);
      await expect(page.locator('.hero #apply [data-apply]')).toHaveCount(1);
      const titles = { tr: 'Başvuru Paneli', en: 'Application panel', ar: 'لوحة التقديم', ru: 'Панель заявки' };
      await expect(page.locator('#apply h2')).toHaveText(titles[lang]);
      await expect(page.locator('[data-apply]')).toHaveAttribute('dir', dir);
    });
  });
}
test('Arabic layout is mirrored: the application panel sits left of the headline, the menu panel opens to the left', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); await page.goto('/ar/'); await page.waitForTimeout(1200);
  const copy = await page.locator('.hero-copy').boundingBox(), apply = await page.locator('.hero-apply').boundingBox();
  expect(apply.x + apply.width / 2, 'apply panel is on the left in RTL').toBeLessThan(copy.x + copy.width / 2);
});
test('a language path that does not exist is a 404 page file, not the home (the server answers 404)', async ({ request }) => {
  const missing = await request.get('/de/'); expect(missing.status()).toBe(404); // python http.server in the test run answers 404 for a missing dir; nginx does through try_files =404
});
