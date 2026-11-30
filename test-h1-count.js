const { test, expect } = require('@playwright/test');

test('count h1 tags', async ({ page }) => {
  await page.goto('http://127.0.0.1:8765/ai-first-solutions.html');
  await page.waitForTimeout(1000);
  
  const h1Count = await page.evaluate(() => {
    return document.querySelectorAll('h1').length;
  });
  
  console.log('H1 count:', h1Count);
  
  // Also list all h1 tags
  const h1Tags = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('h1')).map(h1 => h1.textContent.trim());
  });
  console.log('H1 tags:', h1Tags);
});
