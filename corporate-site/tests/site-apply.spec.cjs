// Başvuru Paneli (#912 / #1214): the three-step application on the SITE-R2 home (mounted under the hero on / and /en/; the panel has its own four-language switch). The endpoint is mocked; nothing is sent to a real server.
const { test, expect } = require('@playwright/test');
const ENDPOINT = 'https://agent.bed4book.com/api/public/applications';

test.describe('application panel', () => {
  test('three clicks and a form: nothing is requested on load, the request carries the choices', async ({ page }) => {
    let posted = null; const calls = [];
    page.on('request', (r) => { if (r.url() === ENDPOINT) calls.push(r.method()); });
    await page.route(ENDPOINT, async (route) => { posted = JSON.parse(route.request().postData()); await route.fulfill({ status: 201, json: { id: 'a1' } }); });
    await page.goto('/');
    expect(calls, 'no request on load').toEqual([]);
    await expect(page.locator('#apply h2')).toHaveText('Başvuru Paneli');
    await expect(page.locator('.apply-dots li')).toHaveCount(3);
    await page.getByTestId('apply-type-both').click(); // one click moves on, no typing
    await expect(page.getByTestId('apply-step-2')).toBeVisible();
    await page.locator('.apply-chip', { hasText: 'Antalya' }).click();
    await page.locator('.apply-chip', { hasText: '50 - 200' }).click();
    await page.locator('.apply-chip', { hasText: 'API erişimi' }).click();
    await page.getByTestId('apply-next').click();
    await page.getByTestId('apply-send').click(); // empty contact: refused in the page
    await expect(page.getByTestId('apply-error')).toContainText('gerekli');
    expect(calls).toEqual([]);
    await page.getByTestId('apply-company').fill('Test Travel'); await page.getByTestId('apply-person').fill('A Tester'); await page.getByTestId('apply-email').fill('test@example.test');
    await page.getByTestId('apply-pref').selectOption('ru');
    await page.getByTestId('apply-send').click();
    await expect(page.getByTestId('apply-thanks')).toContainText('24 saat içinde dönecek');
    expect(posted).toMatchObject({ type: 'both', details: { regions: ['Antalya'], monthlyVolume: '50 - 200', technology: ['API access'] }, contact: { company: 'Test Travel', language: 'ru' }, source: 'corporate-site' });
  });

  test('the type decides the details: booking asks region and volume, technology asks the three needs', async ({ page }) => {
    await page.goto('/'); await page.getByTestId('apply-lang-en').click();
    await page.getByTestId('apply-type-booking').click();
    await expect(page.locator('legend')).toHaveText(['Target region', 'Estimated monthly volume']);
    await page.getByTestId('apply-back').click();
    await page.getByTestId('apply-type-tech').click();
    await expect(page.locator('.apply-chip')).toHaveText(['API access', 'XML/JSON integration', 'White-label']);
  });

  test('endpoint missing or blocked: no false "sent", a prepared e-mail instead', async ({ page }) => {
    await page.route(ENDPOINT, (route) => route.fulfill({ status: 404, json: { error: 'NOT_FOUND' } }));
    await page.goto('/'); await page.getByTestId('apply-lang-en').click();
    await page.getByTestId('apply-type-tech').click(); await page.getByTestId('apply-next').click();
    await page.getByTestId('apply-company').fill('Test Travel'); await page.getByTestId('apply-person').fill('A Tester'); await page.getByTestId('apply-phone').fill('+900000000');
    await page.getByTestId('apply-send').click();
    await expect(page.getByTestId('apply-fallback')).toContainText('could not be saved');
    await expect(page.getByTestId('apply-thanks')).toHaveCount(0);
    const href = await page.getByTestId('apply-mailto').getAttribute('href');
    expect(href).toMatch(/^mailto:founder@bed4book\.com\?subject=BED4BOOK%20application&body=/);
    expect(decodeURIComponent(href)).toContain('Company name: Test Travel');
    await page.getByTestId('apply-back').click(); // the form returns with every value kept
    await expect(page.getByTestId('apply-company')).toHaveValue('Test Travel');
    await expect(page.getByTestId('apply-phone')).toHaveValue('+900000000');
  });

  test('four languages: Arabic is right to left, no raw keys, no sideways scroll', async ({ page }) => {
    await page.goto('/');
    for (const [code, title, dir] of [['en', 'Application panel', 'ltr'], ['ar', 'لوحة التقديم', 'rtl'], ['ru', 'Панель заявки', 'ltr'], ['tr', 'Başvuru Paneli', 'ltr']]) {
      await page.getByTestId('apply-lang-' + code).click();
      await expect(page.locator('#apply h2')).toHaveText(title);
      await expect(page.locator('[data-apply]')).toHaveAttribute('dir', dir);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), code + ' no sideways scroll').toBe(true);
    }
  });

  test('keyboard: the type cards are reachable and the dots announce the step', async ({ page }) => {
    await page.goto('/'); await page.getByTestId('apply-lang-en').click();
    await page.getByTestId('apply-type-booking').focus();
    await page.keyboard.press('Space');
    await expect(page.getByTestId('apply-step-2')).toBeVisible();
    await expect(page.locator('.apply-dots li[aria-current=step]')).toHaveAttribute('aria-label', 'Step 2 of 3');
  });
});
