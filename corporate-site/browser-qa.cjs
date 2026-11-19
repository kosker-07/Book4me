const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { chromium } = require('playwright');

const url = process.env.QA_URL || 'http://127.0.0.1:8080/';
const viewports = [[1440, 900], [1366, 768], [768, 1024], [390, 844], [375, 667]];

async function verify(browser, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, isMobile: width < 768, hasTouch: width < 768 });
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.locator('header .brand-logo').evaluate(img => img.decode());
    await page.screenshot({ path: `corporate-qa-results/${width}x${height}.png`, fullPage: true });
    const layout = await page.evaluate(() => {
      const header = document.querySelector('header');
      const style = getComputedStyle(header);
      const fits = (element) => {
        const box = element.getBoundingClientRect();
        return box.width > 0 && box.height > 0 && box.left >= 0 && box.right <= document.documentElement.clientWidth;
      };
      return {
        logoCount: header.querySelectorAll('img.brand-logo').length,
        logoFile: header.querySelector('img.brand-logo').getAttribute('src'),
        legacyArtwork: header.querySelectorAll('.b4b-header-art, .b4b-siri-wave').length,
        wave: style.backgroundImage,
        waveSize: style.backgroundSize,
        theme: style.backgroundColor,
        noOverflow: document.documentElement.scrollWidth === document.documentElement.clientWidth,
        fits: ['header .brand-logo', 'header nav', '.v2-hero h2', '.v2-hero .actions'].every(selector => fits(document.querySelector(selector))),
      };
    });
    assert.equal(layout.logoCount, 1);
    assert.equal(layout.logoFile, './bed4book-logo.png');
    assert.equal(layout.legacyArtwork, 0);
    assert.equal(layout.wave, `url("${url}header-waves.svg")`);
    assert.equal(layout.waveSize, '100% 100%');
    assert.equal(layout.theme, 'rgb(9, 9, 12)');
    assert(layout.noOverflow && layout.fits, JSON.stringify(layout));
    assert((await page.request.get(url + 'header-waves.svg')).headers()['content-type'].includes('image/svg+xml'));
    await page.locator('.v2-hero .actions a').first().click({ trial: true });
    await page.locator('header summary').click();
    await page.screenshot({ path: `corporate-qa-results/${width}x${height}-menu.png` });
    const links = await page.locator('header nav a[href^="#"]:visible').evaluateAll(anchors => anchors.map(anchor => anchor.hash));
    assert.equal(links.length, 11);
    for (const hash of new Set(links)) {
      const link = page.locator(`header nav a[href="${hash}"]:visible`).first();
      if (!(await link.isVisible())) await page.locator('header summary').click();
      await link.click();
      await page.waitForFunction(expected => location.hash === expected, hash);
      await page.locator(hash).waitFor({ state: 'visible' });
    }
    console.log(`PASS ${width}x${height}`);
  } finally {
    await page.close();
  }
}

async function main() {
  await fs.mkdir('corporate-qa-results', { recursive: true });
  const browser = await chromium.launch();
  try {
    const results = await Promise.allSettled(viewports.map(([width, height]) => verify(browser, width, height)));
    for (const result of results) if (result.status === 'rejected') console.error(result.reason);
    if (results.some(result => result.status === 'rejected')) process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
