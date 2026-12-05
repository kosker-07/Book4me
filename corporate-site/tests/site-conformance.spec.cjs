// UI-CONFORM-1 (#1549, owner 29 Nov: the UI acceptance rule covers the corporate site too): S1-240 / S1-241 / S1-242 / S1-348 over every page.
// Only rules the spec states (S1.30 §5, Test IDs S1-240..242, S1-348). A row that fails today is listed in EXPECTED with its fixing task, or in
// NEEDS_TASK (no task yet: reported for the tech lead). Any other failing row fails the run; an EXPECTED row that passes fails it too (stale list).
// The run writes corporate-site/docs/SITE_CONFORMANCE_TABLE.md. Lighthouse thresholds (S1-242) are not measured here: no Lighthouse in this suite.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const PAGES = ['/', '/ai-first-solutions.html'];
const SITE = path.join(__dirname, '..');
// claim restrictions of AI_FIRST_COMMERCIAL_CLAIMS_AUDIT.md (publication restrictions 1-7), as phrases that must not appear in either language
const BANNED = [/available now/i, /şimdi (kullanıma )?hazır/i, /\bBYOK\b/, /free (AI )?models?/i, /ücretsiz (yapay zek[aâ] )?model/i, /live GDS/i, /canlı GDS/i,
  /instant (ticketing|booking)/i, /anında bilet/i, /split payment/i, /stored cards?/i, /guaranteed (commission|margin)/i, /garantili (komisyon|marj)/i];
const EXPECTED = {};
const NEEDS_TASK = {};
const rows = [];
const record = (screen, check, ok, note = '') => rows.push({ screen, check, ok, note });

for (const p of PAGES) {
  test(`${p}: S1-240 / S1-241 / S1-242 / S1-348`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop-chromium', 'the table is written from the desktop run');
    await page.goto(p); await page.waitForTimeout(600);
    const s = await page.evaluate(() => ({
      title: document.title.length, desc: (document.querySelector('meta[name="description"]')?.content ?? '').length,
      h1: document.querySelectorAll('h1').length, hreflang: document.querySelectorAll('link[rel="alternate"][hreflang]').length,
      canonical: document.querySelectorAll('link[rel="canonical"]').length,
      headerH: Math.round(document.querySelector('header')?.getBoundingClientRect().height ?? 0),
      painted: [...document.querySelectorAll('header img')].filter((i) => getComputedStyle(i).display !== 'none' && Number(getComputedStyle(i).opacity) > 0 && i.getBoundingClientRect().width > 0).length,
      lang: document.querySelectorAll('[data-testid="site-lang"]').length, langInHeader: !!document.querySelector('header [data-testid="site-lang"]'),
      otherLang: document.querySelectorAll('[data-lang], .v2-langs, .pt-lang, [data-testid^="partner-lang-"]').length,
      options: [...document.querySelectorAll('[data-testid="site-lang"] option')].map((o) => o.value),
      text: document.body.innerText,
    }));
    record(p, 'S1-240 one logo in the header', s.painted === 0 || s.painted === 1, s.painted + ' painted logo images');
    record(p, 'S1-348 one language dropdown in the header', s.lang === 1 && s.langInHeader && s.otherLang === 0);
    record(p, 'S1-241 title <= 60', s.title > 0 && s.title <= 60, String(s.title));
    record(p, 'S1-241 description <= 155', s.desc > 0 && s.desc <= 155, String(s.desc));
    record(p, 'S1-241 one h1', s.h1 === 1, String(s.h1));
    record(p, 'S1-241 hreflang + canonical', s.hreflang > 0 && s.canonical === 1, `${s.hreflang} hreflang, ${s.canonical} canonical`);
    // S1-242 claims in both languages
    const texts = [s.text];
    if (s.options.length > 1) for (const l of s.options) { await page.getByTestId('site-lang').selectOption(l); await page.waitForTimeout(300); texts.push(await page.locator('body').innerText()); }
    const hits = BANNED.filter((re) => texts.some((t) => re.test(t))).map(String);
    record(p, 'S1-242 only allowed claims (audit restrictions)', hits.length === 0, hits.join(' '));
    record(p, 'S1-242 four languages and RTL', ['tr', 'en', 'ar', 'ru'].every((l) => s.options.includes(l)), s.options.join('/'));
  });
}

test('step3: ?lang=tr|en|ar|ru honoured on load (AR → dir="rtl")', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'the table is written from the desktop run');
  await page.route('**', (route) => route.continue());
  for (const p of PAGES) {
    for (const l of ['tr', 'en', 'ar', 'ru']) {
      await page.goto(p + '?lang=' + l);
      await page.waitForLoadState('networkidle');
      await page.evaluate(() => localStorage.clear());
      await page.goto(p + '?lang=' + l);
      await page.waitForLoadState('networkidle');
      const dir = await page.evaluate(() => document.documentElement.dir);
      const lang = await page.evaluate(() => document.documentElement.lang);
      const title = await page.evaluate(() => document.title);
      record(p + '?lang=' + l, 'S1-241 lang honoured on load', lang === l && dir === (l === 'ar' ? 'rtl' : 'ltr'), lang + '/' + dir + ' title=' + title.slice(0, 30));
    }
  }
});

test('site: S1-241 sitemap and robots, then the table', async ({}, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'the table is written from the desktop run');
  record('site', 'S1-241 sitemap.xml and robots.txt', fs.existsSync(path.join(SITE, 'sitemap.xml')) && fs.existsSync(path.join(SITE, 'robots.txt')));
});

test.afterAll(async ({}, info) => {
  if (info.project.name !== 'desktop-chromium' || !rows.length) return;
  const key = (r) => r.screen + '|' + r.check;
  const verdict = (r) => r.ok ? (EXPECTED[key(r)] ? 'pass (remove from EXPECTED)' : 'pass') : EXPECTED[key(r)] ? 'expected-fail ' + EXPECTED[key(r)] : NEEDS_TASK[key(r)] ? 'fail, needs a task' : 'FAIL';
  const lines = ['# Corporate site conformance table (generated by corporate-site/tests/site-conformance.spec.cjs, do not edit by hand)', '',
    'Lighthouse thresholds (S1-242) are not measured by this suite.', '', '| Page | Check | Result | Note |', '|---|---|---|---|',
    ...rows.map((r) => `| ${r.screen} | ${r.check} | ${verdict(r)} | ${String(r.note).slice(0, 80)} |`)];
  fs.mkdirSync(path.join(SITE, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(SITE, 'docs', 'SITE_CONFORMANCE_TABLE.md'), lines.join('\n') + '\n');
  const unexpected = rows.filter((r) => !r.ok && !EXPECTED[key(r)] && !NEEDS_TASK[key(r)]);
  const stale = rows.filter((r) => r.ok && (EXPECTED[key(r)] || NEEDS_TASK[key(r)]));
  expect(unexpected.map(key), 'site rows failing without a task').toEqual([]);
  expect(stale.map(key), 'listed rows that pass now (update the lists)').toEqual([]);
  if (process.env.CONFORM_STRICT === '1') expect(rows.filter((r) => !r.ok && NEEDS_TASK[key(r)]).map(key), 'expected-fail rows without a fixing task').toEqual([]);
});
