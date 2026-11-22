import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const origin = 'http://book4me.test';
const adminSession = { authenticated: true, userId: 'operator-fixture', role: 'system_admin', agencyId: null };
const groupHeads = '#navItems > button, #navItems > details > summary';
const turkishText = [
  'Görünüm', 'Sistem yöneticisi', 'Çıkış', 'Şirket bilgileri',
  'Platform markası · Yakında', 'Pazar yeri dağıtımı', 'Transfer · Yakında', 'Tur · Yakında',
];
const ariaLabels = {
  '.logo-link': 'BED4BOOK ana sayfa',
  '#menuToggle': 'Menüyü aç',
  '#headerNav': 'Uygulama',
  '#globalSearchBtn': 'Global arama (rezervasyon no, misafir, otel)',
  '#bellBtn': 'Bildirimler',
  '#bellPanel': 'Bildirimler',
  '#themeMode': 'Görünüm teması',
  '#sidebar': 'Ana menü',
  '#sidebar .lang-switch': 'Dil',
};

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function openSidebar(t, width, language) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, locale: language });
  t.after(() => context.close());
  await context.route(origin + '/**', async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/api/auth/session') {
      await route.fulfill({ json: adminSession });
      return;
    }
    if (pathname.startsWith('/api/')) {
      await route.fulfill({ status: 404, json: { error: 'UNFIXTURED_ENDPOINT' } });
      return;
    }
    const asset = pathname === '/' ? 'index.html' : pathname.slice(1);
    await route.fulfill({ path: fileURLToPath(new URL('../../web/' + asset, import.meta.url)) });
  });

  const page = await context.newPage();
  await page.goto(origin);
  await page.locator('#logout').waitFor({ timeout: 5000 });
  if (width === 390) await page.locator('#menuToggle').click();
  await page.locator(groupHeads).first().waitFor();
  assert.equal(await page.locator('html').getAttribute('lang'), language);
  return page;
}

for (const width of [390, 1440]) {
  test(`operator sidebar group labels localize at ${width}px`, async (t) => {
    const english = await openSidebar(t, width, 'en');
    const englishLabels = await english.locator(groupHeads).allTextContents();
    assert.equal(englishLabels.length, 12);

    for (const language of ['tr', 'ar', 'ru']) {
      await t.test(language, async (localeTest) => {
        const page = await openSidebar(localeTest, width, language);
        const labels = await page.locator(groupHeads).allTextContents();
        assert.equal(labels.length, englishLabels.length);
        assert.deepEqual(
          labels.filter((label, index) => !label.trim() || label === englishLabels[index]),
          [],
          `Untranslated ${language} sidebar groups`,
        );
      });
    }
  });

  for (const language of ['en', 'ar', 'ru']) {
    test(`operator shell has no Turkish QA text in ${language} at ${width}px`, async (t) => {
      const page = await openSidebar(t, width, language);
      const shellText = await page.locator('#appHeader, #sidebar').allTextContents();
      assert.deepEqual(turkishText.filter((text) => shellText.some((part) => part.includes(text))), []);
    });

    test(`shell accessibility labels localize in ${language} at ${width}px`, async (t) => {
      const page = await openSidebar(t, width, language);
      const untranslated = [];
      for (const [selector, turkishLabel] of Object.entries(ariaLabels)) {
        const label = await page.locator(selector).getAttribute('aria-label');
        assert.ok(label?.trim(), `Missing accessible label for ${selector}`);
        if (label === turkishLabel) untranslated.push(selector);
      }
      assert.deepEqual(untranslated, []);
    });
  }
}

test('Arabic mobile drawer opens against the right viewport edge', async (t) => {
  const page = await openSidebar(t, 390, 'ar');
  assert.equal(await page.locator('html').getAttribute('dir'), 'rtl');
  await page.waitForFunction(() => document.getAnimations().every((animation) =>
    animation.playState !== 'running' || animation.effect.getTiming().iterations === Infinity));
  const bounds = await page.locator('#sidebar').boundingBox();
  assert.ok(bounds.x > 1, 'Drawer must leave space on its left');
  assert.ok(Math.abs(bounds.x + bounds.width - 390) <= 1, 'Drawer must meet the right edge');
});
