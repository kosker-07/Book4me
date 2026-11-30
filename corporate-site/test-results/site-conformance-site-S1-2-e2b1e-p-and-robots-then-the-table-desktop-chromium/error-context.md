# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: site-conformance.spec.cjs >> site: S1-241 sitemap and robots, then the table
- Location: corporate-site/tests/site-conformance.spec.cjs:54:1

# Error details

```
Error: site rows failing without a task

expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "/ai-first-solutions.html|S1-241 one h1",
+ ]
```

# Test source

```ts
  1  | // UI-CONFORM-1 (#1549, owner 29 Nov: the UI acceptance rule covers the corporate site too): S1-240 / S1-241 / S1-242 / S1-348 over every page.
  2  | // Only rules the spec states (S1.30 §5, Test IDs S1-240..242, S1-348). A row that fails today is listed in EXPECTED with its fixing task, or in
  3  | // NEEDS_TASK (no task yet: reported for the tech lead). Any other failing row fails the run; an EXPECTED row that passes fails it too (stale list).
  4  | // The run writes corporate-site/docs/SITE_CONFORMANCE_TABLE.md. Lighthouse thresholds (S1-242) are not measured here: no Lighthouse in this suite.
  5  | const { test, expect } = require('@playwright/test');
  6  | const fs = require('fs');
  7  | const path = require('path');
  8  | 
  9  | const PAGES = ['/', '/ai-first-solutions.html'];
  10 | const SITE = path.join(__dirname, '..');
  11 | // claim restrictions of AI_FIRST_COMMERCIAL_CLAIMS_AUDIT.md (publication restrictions 1-7), as phrases that must not appear in either language
  12 | const BANNED = [/available now/i, /şimdi (kullanıma )?hazır/i, /\bBYOK\b/, /free (AI )?models?/i, /ücretsiz (yapay zek[aâ] )?model/i, /live GDS/i, /canlı GDS/i,
  13 |   /instant (ticketing|booking)/i, /anında bilet/i, /split payment/i, /stored cards?/i, /guaranteed (commission|margin)/i, /garantili (komisyon|marj)/i];
  14 | const EXPECTED = {};
  15 | const NEEDS_TASK = { // the two 'S1-242 four languages and RTL' rows pass since the #1551 REJ-FIX (TR / EN / AR / RU dropdown, AR rtl)
  16 |   '/|S1-241 one h1': 'home page has 5 h1 elements',
  17 |   '/|S1-241 hreflang + canonical': 'no hreflang, no canonical',
  18 |   '/ai-first-solutions.html|S1-241 hreflang + canonical': 'no hreflang, no canonical',
  19 |   'site|S1-241 sitemap.xml and robots.txt': 'no sitemap.xml, no robots.txt',
  20 | };
  21 | const rows = [];
  22 | const record = (screen, check, ok, note = '') => rows.push({ screen, check, ok, note });
  23 | 
  24 | for (const p of PAGES) {
  25 |   test(`${p}: S1-240 / S1-241 / S1-242 / S1-348`, async ({ page }, info) => {
  26 |     test.skip(info.project.name !== 'desktop-chromium', 'the table is written from the desktop run');
  27 |     await page.goto(p); await page.waitForTimeout(600);
  28 |     const s = await page.evaluate(() => ({
  29 |       title: document.title.length, desc: (document.querySelector('meta[name="description"]')?.content ?? '').length,
  30 |       h1: document.querySelectorAll('h1').length, hreflang: document.querySelectorAll('link[rel="alternate"][hreflang]').length,
  31 |       canonical: document.querySelectorAll('link[rel="canonical"]').length,
  32 |       headerH: Math.round(document.querySelector('header')?.getBoundingClientRect().height ?? 0),
  33 |       painted: [...document.querySelectorAll('header img')].filter((i) => getComputedStyle(i).display !== 'none' && Number(getComputedStyle(i).opacity) > 0 && i.getBoundingClientRect().width > 0).length,
  34 |       lang: document.querySelectorAll('[data-testid="site-lang"]').length, langInHeader: !!document.querySelector('header [data-testid="site-lang"]'),
  35 |       otherLang: document.querySelectorAll('[data-lang], .v2-langs, .pt-lang, [data-testid^="partner-lang-"]').length,
  36 |       options: [...document.querySelectorAll('[data-testid="site-lang"] option')].map((o) => o.value),
  37 |       text: document.body.innerText,
  38 |     }));
  39 |     record(p, 'S1-240 one logo in the header', s.painted === 0 || s.painted === 1, s.painted + ' painted logo images');
  40 |     record(p, 'S1-348 one language dropdown in the header', s.lang === 1 && s.langInHeader && s.otherLang === 0);
  41 |     record(p, 'S1-241 title <= 60', s.title > 0 && s.title <= 60, String(s.title));
  42 |     record(p, 'S1-241 description <= 155', s.desc > 0 && s.desc <= 155, String(s.desc));
  43 |     record(p, 'S1-241 one h1', s.h1 === 1, String(s.h1));
  44 |     record(p, 'S1-241 hreflang + canonical', s.hreflang > 0 && s.canonical === 1, `${s.hreflang} hreflang, ${s.canonical} canonical`);
  45 |     // S1-242 claims in both languages
  46 |     const texts = [s.text];
  47 |     if (s.options.length > 1) for (const l of s.options) { await page.getByTestId('site-lang').selectOption(l); await page.waitForTimeout(300); texts.push(await page.locator('body').innerText()); }
  48 |     const hits = BANNED.filter((re) => texts.some((t) => re.test(t))).map(String);
  49 |     record(p, 'S1-242 only allowed claims (audit restrictions)', hits.length === 0, hits.join(' '));
  50 |     record(p, 'S1-242 four languages and RTL', ['tr', 'en', 'ar', 'ru'].every((l) => s.options.includes(l)), s.options.join('/'));
  51 |   });
  52 | }
  53 | 
  54 | test('site: S1-241 sitemap and robots, then the table', async ({}, info) => {
  55 |   test.skip(info.project.name !== 'desktop-chromium', 'the table is written from the desktop run');
  56 |   record('site', 'S1-241 sitemap.xml and robots.txt', fs.existsSync(path.join(SITE, 'sitemap.xml')) && fs.existsSync(path.join(SITE, 'robots.txt')));
  57 | });
  58 | 
  59 | test.afterAll(async ({}, info) => {
  60 |   if (info.project.name !== 'desktop-chromium' || !rows.length) return;
  61 |   const key = (r) => r.screen + '|' + r.check;
  62 |   const verdict = (r) => r.ok ? (EXPECTED[key(r)] ? 'pass (remove from EXPECTED)' : 'pass') : EXPECTED[key(r)] ? 'expected-fail ' + EXPECTED[key(r)] : NEEDS_TASK[key(r)] ? 'fail, needs a task' : 'FAIL';
  63 |   const lines = ['# Corporate site conformance table (generated by corporate-site/tests/site-conformance.spec.cjs, do not edit by hand)', '',
  64 |     'Lighthouse thresholds (S1-242) are not measured by this suite.', '', '| Page | Check | Result | Note |', '|---|---|---|---|',
  65 |     ...rows.map((r) => `| ${r.screen} | ${r.check} | ${verdict(r)} | ${String(r.note).slice(0, 80)} |`)];
  66 |   fs.mkdirSync(path.join(SITE, 'docs'), { recursive: true });
  67 |   fs.writeFileSync(path.join(SITE, 'docs', 'SITE_CONFORMANCE_TABLE.md'), lines.join('\n') + '\n');
  68 |   const unexpected = rows.filter((r) => !r.ok && !EXPECTED[key(r)] && !NEEDS_TASK[key(r)]);
  69 |   const stale = rows.filter((r) => r.ok && (EXPECTED[key(r)] || NEEDS_TASK[key(r)]));
> 70 |   expect(unexpected.map(key), 'site rows failing without a task').toEqual([]);
     |                                                                   ^ Error: site rows failing without a task
  71 |   expect(stale.map(key), 'listed rows that pass now (update the lists)').toEqual([]);
  72 |   if (process.env.CONFORM_STRICT === '1') expect(rows.filter((r) => !r.ok && NEEDS_TASK[key(r)]).map(key), 'expected-fail rows without a fixing task').toEqual([]);
  73 | });
  74 | 
```