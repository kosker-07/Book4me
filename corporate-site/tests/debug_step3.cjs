const { test, expect } = require('@playwright/test');

test('debug step3', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'debug');
  const PAGES = ['/', '/ai-first-solutions.html'];
  for (const p of PAGES) {
    for (const l of ['tr', 'en', 'ar', 'ru']) {
      await page.goto('about:blank');
      await page.goto(p + '?lang=' + l);
      await page.waitForTimeout(500);
      const info = await page.evaluate(() => ({
        lang: document.documentElement.lang,
        dir: document.documentElement.dir,
        title: document.title,
        ls: localStorage.getItem('b4b-preview-lang')
      }));
      console.log(`${p}?lang=${l}: lang=${info.lang} dir=${info.dir} title=${info.title.slice(0,30)} ls=${info.ls}`);
    }
  }
});
