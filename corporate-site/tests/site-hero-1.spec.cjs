// #1411 SITE-HERO-1 (owner order 28 Nov 13:40 + 13:55): the live design stays; the hero is headline | globe | "Partnerimiz Olun"; small removals; Hakkimizda moves to the bottom.
const { test, expect } = require('@playwright/test');
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
test.beforeEach(({ isMobile }) => test.skip(isMobile, 'the shared phone emulation lays the page out at 1425 px because the dev server also serves header-unified.svg (the live image does not ship it); 390 px is checked in the desktop project'));
// CHANGED on purpose (SITE-HEADER-FIX-1 #1546, owner decision 29 Nov, S1-348): the header gains the ONE language dropdown (before B2B Giris); the rest of the header is byte-for-byte the same, pinned again below
// CHANGED on purpose again (#1551 REJ-FIX, S1-242): the dropdown gains AR and RU and the header strings gain data-ar / data-ru; with those two additions removed the header hashes to the previous pin 1d4c4d64…
const BASE_HEADER_SHA = 'c6e4002868f1add0b88db2323b67f5bd1354f2544f76ea0f30017dca6277db99'; // sha256 of the <header>...</header> markup of the base (= live) page minus ONE dropdown link, "Global İş Ortaklıkları" (owner order 28 Nov 18:15: Global is removed completely); base sha was bc8fdb79...

test('header markup equals the live base minus the removed Global dropdown link (logo, menu order, TR/EN, B2B Giris untouched)', () => {
  const header = html.match(/<header>.*?<\/header>/s)[0];
  expect(crypto.createHash('sha256').update(header).digest('hex')).toBe(BASE_HEADER_SHA);
});
test('menu order is exactly: Ana Sayfa, Hakkimizda, Cozumler, Yol Haritasi, Iletisim, B2B Giris', () => {
  const nav = html.match(/<nav class="b4b-menu".*?<\/nav>/s)[0];
  const wide = [...nav.matchAll(/<(?:a|span) class="b4b-wide"[^>]*>([^<]+)</g)].map((m) => m[1]);
  expect(wide).toEqual(['Ana Sayfa', 'Hakkımızda', 'Çözümler', 'Yol Haritası', 'İletişim']);
  expect(nav).toMatch(/<a class="btn" href="https:\/\/agent\.bed4book\.com\/app\/"[^>]*>B2B Giriş<\/a><\/nav>/);
});
test('removed texts are gone: no "Global baglantilarimiz" anywhere, no "Talebinizi yazin / Siz onaylayin" sentence in the hero, old panel name unused', async ({ page }) => {
  await page.goto('/'); await page.waitForTimeout(800);
  expect(await page.locator('body').innerText()).not.toMatch(/Global Ba[ğg]lant/i);
  expect(await page.locator('body').innerText()).not.toMatch(/Siz onaylay[ıi]n|Talebinizi yaz[ıi]n/i); // PREVIEW-QA-3 D2: also the #workflows heading
  expect(html).not.toMatch(/global-network|Başvuru Paneli|Talebinizi yazın, agent işlemi hazırlasın|Siz onaylayın|You approve\. BED4BOOK/);
  await page.getByTestId('site-lang').selectOption('en'); // CHANGED on purpose (S1-348): one dropdown in the header replaces the TR/EN buttons
  expect(await page.locator('body').innerText()).not.toMatch(/Our Global Connectivity/i);
  expect(await page.locator('body').innerText()).not.toMatch(/You approve|Write your request and let the agent/i);
});
for (const [w, h] of [[1440, 900], [1366, 768]]) {
  test('hero fits one screen at ' + w + 'x' + h + ': globe in the centre, Partnerimiz Olun on the right, no scrolling', async ({ page, isMobile }) => {
    test.skip(isMobile, 'desktop sizes only; phones stack the three blocks (checked below)');
    await page.setViewportSize({ width: w, height: h }); await page.goto('/'); await page.waitForTimeout(1500);
    const m = await page.evaluate(() => { const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; }; return { globe: r('.v3-globe'), panel: r('.pt'), copy: r('.v2-hero > div:first-child'), send: r('[data-testid=partner-send]'), vw: innerWidth }; });
    expect(m.globe.t).toBeGreaterThanOrEqual(0); expect(m.globe.b).toBeLessThanOrEqual(h); expect(m.panel.b).toBeLessThanOrEqual(h); expect(m.send.b).toBeLessThanOrEqual(h);
    const centre = (m.globe.l + m.globe.r) / 2; expect(Math.abs(centre - m.vw / 2)).toBeLessThan(m.vw * 0.12); // globe is in the middle
    expect(m.panel.l).toBeGreaterThan(m.globe.r - 4); expect(m.copy.r).toBeLessThan(m.globe.l + 4); // copy | globe | panel
    await expect(page.locator('.pt h2')).toHaveText('Partnerimiz Olun');
  });
}
test('Hakkimizda is the last section and the menu link still reaches it; no page error', async ({ page }) => {
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/'); await page.waitForTimeout(800);
  const ids = await page.locator('main > section:not(.v2-detail)').evaluateAll((s) => s.map((e) => e.id));
  expect(ids[ids.length - 1]).toBe('about'); expect(ids).toContain('roadmap'); expect(ids).toContain('contact'); expect(ids).not.toContain('global-network');
  await page.locator('header nav a.b4b-wide[href="#about"]').click(); await expect(page.locator('#about')).toBeInViewport();
  expect(errors).toEqual([]);
});
test('Cozumler keeps its title and only claims V1 scope (no flight, no distribution-network promise)', async ({ page }) => {
  await page.goto('/'); const t = await page.locator('#v2-solutions').innerText();
  expect(t).toContain('Turizm operasyonu ve satış için çözümler'); expect(t).not.toMatch(/uçuş|yeni pazarlara ürün dağıtımı/i);
});
test('panel: roles, needs, contact; missing input is explained and nothing is sent', async ({ page }) => {
  let posted = 0; await page.route('**/api/public/applications', (r) => { posted++; r.fulfill({ status: 201, contentType: 'application/json', body: '{"id":"x"}' }); });
  await page.goto('/'); await page.waitForTimeout(800);
  await page.getByTestId('partner-send').click(); await expect(page.getByTestId('partner-error')).toContainText('rolünüzü ve ihtiyacınızı'); expect(posted).toBe(0);
  await page.getByTestId('partner-role-dmc').check(); await page.getByTestId('partner-need-hotel').check();
  await page.getByTestId('partner-company').fill('Test Travel'); await page.getByTestId('partner-person').fill('Test Kisi'); await page.getByTestId('partner-email').fill('not-an-email');
  await page.getByTestId('partner-send').click(); await expect(page.getByTestId('partner-error')).toContainText('geçerli'); expect(posted).toBe(0);
});
test('panel sends the contract of PR #1261 (type, details.needs, contact, language) and shows a thank-you', async ({ page }) => {
  let body; await page.route('**/api/public/applications', (r) => { body = r.request().postDataJSON(); r.fulfill({ status: 201, contentType: 'application/json', body: '{"id":"x"}' }); });
  await page.goto('/'); await page.waitForTimeout(800);
  await page.getByTestId('partner-role-hotel').check(); await page.getByTestId('partner-need-hotel').check(); await page.getByTestId('partner-need-tech').check(); await page.getByTestId('partner-tech-api').check();
  await page.getByTestId('partner-company').fill('Test Travel'); await page.getByTestId('partner-person').fill('Test Kisi'); await page.getByTestId('partner-phone').fill('+90 000 000 00 00');
  await page.getByTestId('partner-send').click(); await expect(page.getByTestId('partner-thanks')).toBeVisible();
  expect(body).toMatchObject({ type: 'both', details: { needs: ['api'], partnerRole: 'hotel' }, contact: { company: 'Test Travel', person: 'Test Kisi', phone: '+90 000 000 00 00' }, language: 'tr' });
});
test('panel: when the endpoint fails nothing is lost: a ready e-mail with every value', async ({ page }) => {
  await page.route('**/api/public/applications', (r) => r.abort());
  await page.goto('/'); await page.waitForTimeout(800);
  await page.getByTestId('partner-role-agency').check(); await page.getByTestId('partner-need-hotel').check();
  await page.getByTestId('partner-company').fill('Test Travel'); await page.getByTestId('partner-person').fill('Test Kisi'); await page.getByTestId('partner-email').fill('kisi@example.test');
  await page.getByTestId('partner-send').click(); await expect(page.getByTestId('partner-fallback')).toBeVisible();
  const href = await page.getByTestId('partner-mailto').getAttribute('href'); expect(href).toContain('mailto:founder@bed4book.com'); expect(decodeURIComponent(href)).toContain('Test Travel');
  await page.getByTestId('partner-back').click(); await expect(page.getByTestId('partner-company')).toHaveValue('Test Travel'); // the form comes back as it was typed
});
test('panel speaks TR, EN, AR (right to left) and RU through the one header dropdown; no own language buttons', async ({ page }) => {
  await page.goto('/'); await page.waitForTimeout(800);
  const titles = { en: 'Become a Partner', ar: 'كن شريكنا', ru: 'Станьте нашим партнёром', tr: 'Partnerimiz Olun' };
  // CHANGED on purpose (SITE-HEADER-FIX-1 #1546, S1-348): the panel has no own buttons; the header dropdown drives it. The original four-language assertions are unchanged
  await expect(page.locator('[data-testid^="partner-lang-"]')).toHaveCount(0);
  for (const [code, title] of Object.entries(titles)) { await page.getByTestId('site-lang').selectOption(code); await expect(page.locator('.pt h2')).toHaveText(title); await expect(page.locator('.pt')).toHaveAttribute('dir', code === 'ar' ? 'rtl' : 'ltr'); }
  await page.getByTestId('site-lang').selectOption('en'); // CHANGED on purpose (S1-348): one dropdown in the header replaces the TR/EN buttons
  await expect(page.locator('.pt h2')).toHaveText('Become a Partner');
});
test('at 390 px the three hero blocks stack and the panel fits the screen width', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the phone project is not resized; the desktop project checks 390 px');
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/'); await page.waitForTimeout(1200);
  const box = await page.locator('.pt').boundingBox(); expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(390 + 1);
  await page.locator('.pt').scrollIntoViewIfNeeded(); await expect(page.getByTestId('partner-send')).toBeVisible();
});
test('PREVIEW-QA-3 D1: the page never scrolls sideways (header ribbon is clipped) at 1440, 1366 and 390', async ({ page }) => {
  for (const w of [1440, 1366, 390]) { await page.setViewportSize({ width: w, height: 900 }); await page.goto('/'); await page.waitForTimeout(1500); expect(await page.evaluate(() => document.documentElement.scrollWidth), 'scrollWidth at ' + w).toBeLessThanOrEqual(w); }
});
test('owner order 28 Nov 18:15: no Global partnership section, card, link or text; no flight claim anywhere; Iletisim is only founder@bed4book.com', async ({ page }) => {
  expect(html).not.toMatch(/detail-global|Global İş Ortakl|Global Partnership|Global Partner Network|Global bağlant|Global Bağlant/i);
  expect(html).not.toMatch(/[Uu]çuş|[Ff]light/); // flights are not in V1: hero, about, cards, roadmap, workflow example, milestones
  await page.goto('/#detail-global'); await page.waitForTimeout(600);
  expect(await page.locator('main > section:not(.v2-detail):visible').count()).toBeGreaterThan(3); // the page still shows normally (the removed hash is not a detail page)
  expect(await page.locator('body').innerText()).not.toMatch(/Global İş Ortakl|Global bağlant/i);
  expect(await page.locator('#v2-solutions a.v2-glass-link').count()).toBe(5); // the Cozumler cards without the Global one
  const contact = await page.locator('#contact').innerText(); expect(contact).toContain('founder@bed4book.com');
  // CHANGED on purpose (SITE-HOME-2 #1560, owner decision 29 Nov, S1.30 §5.8 / S1-366): the contact section now also shows the founder's phone and the site address;
  // the 28 Nov rule (one e-mail only, no other address) still holds for e-mail
  expect([...new Set(contact.match(/[\w.+-]+@[\w-]+\.[\w.]+/g))]).toEqual(['founder@bed4book.com']); expect(contact).toContain('+90 532 725 31 07');
});
