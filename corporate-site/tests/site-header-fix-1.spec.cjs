// SITE-HEADER-FIX-1 (#1546, S1.30 §4.1-4.2, S1-322 / S1-348): every corporate-site page has ONE logo in the header and ONE language control, a dropdown in
// the header with the site's languages (TR, EN), the same control and order as the app top bar.
const { test, expect } = require('@playwright/test');
for (const path of ['/', '/ai-first-solutions.html']) {
  test(`${path}: one logo and one language dropdown in the header`, async ({ page }) => {
    await page.goto(path); await page.waitForTimeout(600);
    const header = page.locator('header').first();
    // the header artwork paints the logo; the <img> is kept for the link but never painted as a second copy
    const painted = await header.locator('img').evaluateAll((imgs) => imgs.filter((i) => { const s = getComputedStyle(i); const r = i.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0 && r.width > 0; }).length);
    expect(painted, 'no second logo on top of the header artwork').toBe(0);
    const select = page.getByTestId('site-lang');
    await expect(select).toHaveCount(1);
    expect(await select.evaluate((el) => el.tagName)).toBe('SELECT');
    expect(await select.evaluate((el) => !!el.closest('header'))).toBe(true);
    expect(await select.locator('option').evaluateAll((o) => o.map((x) => x.value))).toEqual(['tr', 'en']); // app order, site languages only
    expect(await page.locator('[data-lang], .v2-langs, .pt-lang, [data-testid^="partner-lang-"]').count(), 'no other language control').toBe(0);
    const before = await page.locator('html').getAttribute('lang');
    await select.selectOption(before === 'en' ? 'tr' : 'en');
    await expect(page.locator('html')).toHaveAttribute('lang', before === 'en' ? 'tr' : 'en');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no sideways scroll').toBe(true);
  });
}
