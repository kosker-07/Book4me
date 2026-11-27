// #1300 (PREVIEW-QA-3): hreflang and the sitemap cover exactly the languages that exist (tr, en, ar, ru) and every one of them has a page file.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..'), read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const langs = { tr: 'index.html', en: 'en/index.html', ar: 'ar/index.html', ru: 'ru/index.html' };
for (const f of Object.values(langs)) assert.ok(fs.existsSync(path.join(root, f)), f + ' exists');
const sitemap = read('sitemap.xml');
for (const l of Object.keys(langs)) assert.equal((sitemap.match(new RegExp('hreflang="' + l + '"', 'g')) || []).length, 4, l + ' is an alternate of each of the 4 pages');
assert.equal((sitemap.match(/<url>/g) || []).length, 5, '4 home pages and the solutions page');
for (const [l, f] of Object.entries(langs)) {
  const html = read(f);
  assert.match(html, new RegExp('<html lang="' + l + '"' + (l === 'ar' ? ' dir="rtl"' : '')), l + ' sets lang' + (l === 'ar' ? ' and dir=rtl' : ''));
  for (const o of Object.keys(langs)) assert.match(html, new RegExp('<link rel="alternate" hreflang="' + o + '"'), l + ' lists ' + o);
  assert.match(html, /"availableLanguage": \["tr", "en", "ar", "ru"\]/, l + ' JSON-LD lists the four languages');
}
assert.match(read('robots.txt'), /Sitemap: https:\/\/www\.bed4book\.com\/sitemap\.xml/);
console.log('ok - four languages: pages, hreflang, sitemap and JSON-LD agree');
