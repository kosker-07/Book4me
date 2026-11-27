// #1300 (PREVIEW-QA-3, S1.25 Ek 5.1 / 5.3): the application panel is IN the hero beside the globe; the roadmap stays; "Global network" and "Sample workflow" are gone; About (Hakkimizda) is the last section.
const { test, expect } = require('@playwright/test');
for (const url of ['/', '/en/']) {
  test('layout ' + url + ': apply panel in the hero, quick search below it, roadmap present, About last', async ({ page }) => {
    await page.goto(url); await page.waitForTimeout(1200);
    await expect(page.locator('.hero #apply [data-apply]')).toHaveCount(1); await expect(page.locator('.hero [data-globe]')).toHaveCount(1); await expect(page.locator('.hero .qform')).toHaveCount(0);
    await expect(page.locator('.quick-wrap .qform')).toHaveCount(1);
    for (const sel of ['#global-network', '#workflows', '#network']) await expect(page.locator(sel), sel).toHaveCount(0);
    const order = await page.evaluate(() => [...document.querySelectorAll('main section[id], body > section[id]')].map((s) => s.id));
    expect(order, 'section order').toEqual(['services', 'how', 'atlas', 'roadmap', 'contact', 'why']);
    expect(order[order.length - 1], 'About is last').toBe('why');
    await expect(page.locator('.nav a')).toHaveCount(5); await expect(page.locator('.nav a').last()).toHaveAttribute('href', '#why');
  });
}
