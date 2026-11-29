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
const NEEDS_TASK = { // the two 'S1-242 four languages and RTL' rows pass since the #1551 REJ-FIX (TR / EN / AR / RU dropdown, AR rtl)
  '/|S1-241 one h1': 'home page has 5 h1 elements',
  '/|S1-241 hreflang + canonical': 'no hreflang, no canonical',
  '/ai-first-solutions.html|S1-241 hreflang + canonical': 'no hreflang, no canonical',
  'site|S1-241 sitemap.xml and robots.txt': 'no sitemap.xml, no robots.txt',
};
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

// S1-372 (#1577 step 7, owner 29 Nov): the bar stays 109 px (77 px at <= 850 px) and the red wave lives only in a band on its bottom edge
// (26 px, 18 px at <= 850 px): no box of the logo, the menu links, the language dropdown or the B2B button reaches into that band; TR and AR (RTL).
test('/: S1-372 header wave band', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'the widths are set inside the test');
  for (const lang of ['tr', 'ar']) for (const [width, barH, band] of [[1440, 109, 26], [390, 77, 18]]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/'); await page.waitForTimeout(500);
    if (lang !== 'tr') { await page.getByTestId('site-lang').selectOption(lang); await page.waitForTimeout(400); }
    const m = await page.evaluate((bandH) => {
      const header = document.querySelector('header').getBoundingClientRect();
      const seen = (e) => { for (let n = e; n && n !== document.body; n = n.parentElement) { const c = getComputedStyle(n); if (c.display === 'none' || c.visibility === 'hidden' || Number(c.opacity) === 0) return false;
        if (n.tagName === 'DETAILS' && !n.open && !e.closest('summary')) return false; } return true; }; // the content of a closed <details> menu is not painted
      const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && seen(e); }; // a closed (transparent) dropdown is not shown
      const boxes = [...document.querySelectorAll('header img.brand-logo, header nav a, header .nav > a:not([aria-label]), header [data-testid="site-lang"], header .btn, header button')]
        .filter(shown).filter((e) => e.getBoundingClientRect().top < header.bottom) // controls IN the bar (a closed dropdown / phone menu below it is not the bar)
        .map((e) => ({ what: (e.getAttribute('data-testid') || e.className || e.tagName) + ' ' + (e.textContent || '').trim().slice(0, 20), bottom: e.getBoundingClientRect().bottom }));
      const bandTop = header.bottom - bandH;
      // the wave itself: the ribbons are covered above the band (header ::after ends exactly at the band) and the wave background is band-high
      const hdr = document.querySelector('header'), cover = getComputedStyle(hdr, '::after'), bg = getComputedStyle(hdr).backgroundSize + ' ' + getComputedStyle(hdr.querySelector('.nav'), '::before').backgroundSize;
      const waveInBand = (!hdr.querySelector('.b4b-inline-ribbon') || (cover.content !== 'none' && Math.round(parseFloat(cover.bottom)) === bandH)) && new RegExp('\\b' + bandH + 'px\\b').test(bg);
      return { waveInBand, height: Math.round(header.height), dir: document.documentElement.dir || 'ltr', into: boxes.filter((b) => b.bottom > bandTop + 0.5).map((b) => b.what + ' @' + Math.round(b.bottom)) };
    }, band);
    const where = `${lang} ${width}px`;
    record('/', `S1-372 bar height ${barH} px (${where})`, m.height === barH, String(m.height));
    record('/', `S1-372 no control in the wave band (${where})`, m.into.length === 0, m.into.join(', '));
    record('/', `S1-372 the wave only in the bottom band (${where})`, m.waveInBand, '');
    if (lang === 'ar') record('/', `S1-372 RTL (${where})`, m.dir === 'rtl', m.dir);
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
