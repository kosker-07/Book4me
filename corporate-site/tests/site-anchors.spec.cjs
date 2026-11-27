// #1300 (PREVIEW-QA-3 N2): every one of the 15 product links on the solutions page resolves to a real element with that id and scrolls to it (before, the id was nowhere and scrollY stayed 0).
const { test, expect } = require('@playwright/test');
test('solutions page: every product link lands on an element with its id', async ({ page }) => {
  await page.goto('/ai-first-solutions.html'); await page.waitForTimeout(800);
  const ids = await page.evaluate(() => PRODUCTS.map((p) => p.id));
  expect(ids.length).toBe(15);
  for (const id of ids) {
    await page.goto('/ai-first-solutions.html'); await page.waitForTimeout(150);
    await page.locator('#categories a[href="#' + id + '"]').click();
    await expect(page.locator('#' + id), id).toHaveCount(1);
    await expect(page.locator('#' + id + ' h2'), id).toBeVisible();
    const top = await page.evaluate((x) => Math.round(document.getElementById(x).getBoundingClientRect().top), id);
    expect(top, id + ' is scrolled into view').toBeLessThan(120);
  }
});
test('solutions page: a deep link opens the product and an unknown hash shows the overview', async ({ page }) => {
  await page.goto('/ai-first-solutions.html#hotel-wholesale'); await page.waitForTimeout(500);
  await expect(page.locator('#hotel-wholesale h2')).toBeVisible(); await expect(page.locator('#overview')).toBeHidden();
  await page.goto('/ai-first-solutions.html#no-such-product'); await page.waitForTimeout(500);
  await expect(page.locator('#overview')).toBeVisible();
});
