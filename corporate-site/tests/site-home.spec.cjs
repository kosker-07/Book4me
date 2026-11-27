// SITE-R1 (#725): the new home pages in a browser, on the desktop and the phone project of playwright.config.cjs.
const { test, expect } = require('@playwright/test');

test.describe('home pages', () => {
  for (const [path, lang, h1, login] of [['/', 'tr', /B2B seyahat operasyonunuzu tek panelde yönetin/, 'Panele giriş yap'], ['/en/', 'en', /Run your B2B travel operation from one panel/, 'Sign in to the panel']]) {
    test(`${lang}: first screen, no sideways scroll, own files only, no console errors`, async ({ page, baseURL }) => {
      const errors = [], foreign = [], failed = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      page.on('request', (r) => { if (!r.url().startsWith(baseURL)) foreign.push(r.url()); });
      page.on('requestfailed', (r) => failed.push(r.url()));
      await page.goto(path);
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      await expect(page.locator('h1')).toHaveText(h1);
      await expect(page.locator('main .hero a.btn.primary')).toHaveAttribute('href', 'https://agent.bed4book.com/app/');
      await expect(page.locator('main .hero a.btn.primary')).toHaveText(login);
      await expect(page.locator('.quick li').last()).toContainText(lang === 'tr' ? 'Önizleme' : 'Preview');
      await page.locator('footer').scrollIntoViewIfNeeded();
      await expect.poll(() => page.locator('#atlas img').evaluate((i) => i.complete && i.naturalWidth > 0)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no sideways scroll').toBe(true);
      expect(foreign, 'no request leaves the site').toEqual([]);
      expect(failed).toEqual([]);
      expect(errors).toEqual([]);
    });
  }

  test('header: one language control, the login action, the catalogue reachable on every width', async ({ page }) => {
    await page.goto('/');
    const phone = (page.viewportSize()?.width ?? 1440) <= 850;
    await expect(page.locator('.topbar .lang-menu')).toHaveCount(1); // CHANGED on purpose (#911 rework): the language control is an icon button with a small menu, as the app's icon buttons
    if (phone) {
      await page.locator('.menu summary').click();
      const link = page.locator('.menu .panel a', { hasText: 'Çözümler' });
      await expect(link).toBeVisible();
      await link.click();
    } else {
      await page.locator('.topbar .lang-menu summary').click();
      await expect(page.locator('.topbar .lang-menu .header-pop a')).toHaveText(['TR', 'EN']);
      await expect(page.locator('.topbar .login')).toHaveClass(/ghost/); // outline login, filled red demo (the concept)
      await expect(page.locator('.topbar .demo')).toHaveClass(/primary/);
      await page.locator('.b4b-nav a', { hasText: 'Çözümler' }).click();
    }
    await expect(page).toHaveURL(/ai-first-solutions\.html/);
    await expect(page.locator('#nav a')).toHaveCount(15);
  });

  test('language links switch between the two pages', async ({ page }) => {
    await page.goto('/');
    const phone = (page.viewportSize()?.width ?? 1440) <= 850;
    if (phone) await page.locator('.menu summary').click();
    if (!phone) await page.locator('.topbar .lang-menu summary').click();
    await (phone ? page.locator('.panel-lang a[lang=en]') : page.locator('.topbar .lang-menu a[lang=en]')).click();
    await expect(page).toHaveURL(/\/en\/$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    if (phone) await page.locator('.menu summary').click();
    if (!phone) await page.locator('.topbar .lang-menu summary').click();
    await (phone ? page.locator('.panel-lang a[lang=tr]') : page.locator('.topbar .lang-menu a[lang=tr]')).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'tr');
  });

  test('the original WebGL globe goes live on desktop from our own files; phones and reduced motion keep the SVG poster', async ({ page, browser, baseURL }) => {
    const external = []; page.on('request', (r) => { if (!r.url().startsWith(baseURL)) external.push(r.url()); });
    await page.goto('/');
    const phone = (page.viewportSize()?.width ?? 1440) <= 700;
    if (phone) { await page.waitForTimeout(3500); await expect(page.locator('.globe-wrap.is-live')).toHaveCount(0); await expect(page.locator('.globe-wrap img.globe')).toBeVisible(); }
    else { await expect(page.locator('.globe-wrap.is-live canvas')).toHaveCount(1, { timeout: 20000 }); await expect(page.locator('.globe-wrap .globe')).toHaveCSS('opacity', '0'); }
    expect(external, 'no request leaves the site').toEqual([]);
    const context = await browser.newContext({ reducedMotion: 'reduce', baseURL }); const calm = await context.newPage(); await calm.goto('/'); await calm.waitForTimeout(3500);
    await expect(calm.locator('.globe-wrap.is-live')).toHaveCount(0); await expect(calm.locator('.globe-wrap img.globe')).toBeVisible(); await context.close();
  });

  test('reduced motion hides the live header wave', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce', baseURL });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.locator('.b4b-siri-wave')).toBeHidden();
    await context.close();
  });

  test('the home links every service anchor to a real catalogue entry', async ({ page }) => {
    await page.goto('/');
    const hrefs = await page.locator('#services a[href*="ai-first-solutions.html#"]').evaluateAll((a) => a.map((x) => x.getAttribute('href')));
    expect(hrefs.length).toBeGreaterThanOrEqual(4);
    await page.goto(hrefs[0]);
    await expect(page.locator('.solution')).toHaveCount(1);
  });
});
