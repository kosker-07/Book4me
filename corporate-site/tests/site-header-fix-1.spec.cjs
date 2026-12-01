const { chooseLanguage } = require('./choose-language.cjs');
// SITE-HEADER-FIX-1 (#1546, S1.30 §4.1-4.2, S1-322 / S1-348): every corporate-site page has ONE logo in the header and ONE language control, a dropdown in
// the header with the four languages (TR, EN, AR, RU), the same control and order as the app top bar.
const { test, expect } = require('@playwright/test');
test('UI-1638: shared navigation and solutions layout fit all five widths in four languages', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium');
  for (const path of ['/', '/ai-first-solutions.html']) {
    for (const width of [1920, 1366, 1024, 768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      await expect(page.locator('.site-header .btn')).toBeVisible();
      for (const code of ['tr', 'en', 'ar', 'ru']) {
        await chooseLanguage(page, code);
        await expect(page.locator('html')).toHaveAttribute('lang', code);
        await expect(page.locator('html')).toHaveAttribute('dir', code === 'ar' ? 'rtl' : 'ltr');
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
      }
      if (path !== '/') await expect(page.locator('.sidebar')).toHaveCSS('overflow-y', 'visible');
    }
  }
});
for (const path of ['/', '/ai-first-solutions.html']) {
  test(`${path}: one logo and one language dropdown in the header`, async ({ page }) => {
    await page.goto(path); await page.waitForTimeout(600);
    const header = page.locator('header').first();
    // The original image paints the logo once, separately from the wave.
    const painted = await header.locator('img').evaluateAll((imgs) => imgs.filter((i) => { const s = getComputedStyle(i); const r = i.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0 && r.width > 0; }).length);
    expect(painted, 'one painted logo').toBe(1);
    const select = page.getByTestId('site-lang');
    await expect(select).toHaveCount(1);
    expect(await select.evaluate((el) => el.tagName)).toBe('SUMMARY');
    expect(await select.evaluate((el) => !!el.closest('header'))).toBe(true);
    expect(await page.locator('[data-site-language]').evaluateAll((o) => o.map((x) => x.dataset.siteLanguage))).toEqual(['tr', 'en', 'ar', 'ru']); // app order, the four languages (S1-242 + S1-348; lead REJECTED review of #1551)
    expect(await page.locator('[data-lang], .v2-langs, .pt-lang, [data-testid^="partner-lang-"]').count(), 'no other language control').toBe(0);
    const before = await page.locator('html').getAttribute('lang');
    await select.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await expect(page.locator('[data-site-language=tr]')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(select).toBeFocused();
    await chooseLanguage(page, before === 'en' ? 'tr' : 'en');
    await expect(page.locator('html')).toHaveAttribute('lang', before === 'en' ? 'tr' : 'en');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no sideways scroll').toBe(true);
  });
}
// S1-242 (lead REJECTED review of #1551): both pages speak TR / EN / AR / RU through the dropdown; AR turns the page right to left without sideways scroll
for (const [pagePath, sample] of [['/', { ar: 'اتصل بنا', ru: 'Контакты' }], ['/ai-first-solutions.html', { ar: 'اتصل بنا', ru: 'Контакты' }]]) {
  test(`${pagePath}: AR (right to left) and RU through the header dropdown`, async ({ page }) => {
    await page.goto(pagePath); await page.waitForTimeout(600);
    for (const code of ['ar', 'ru', 'tr']) {
      await chooseLanguage(page, code); await page.waitForTimeout(200);
      expect(await page.evaluate(() => document.documentElement.lang)).toBe(code);
      expect(await page.evaluate(() => document.documentElement.dir || 'ltr')).toBe(code === 'ar' ? 'rtl' : 'ltr');
      if (sample[code]) await expect(page.locator('header')).toContainText(sample[code]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    }
  });
}
