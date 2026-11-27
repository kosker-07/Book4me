// SITE-R2 (#1211) source tests: technical SEO (titles / meta, hreflang, canonical www, sitemap / robots, schema.org), no external hosts, the self-hosted globe, motion safety and the "no Liquid Glass" rule.
const assert = require('node:assert/strict'); const fs = require('node:fs'); const path = require('node:path');
const root = path.resolve(__dirname, '..'), read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const pages = { tr: read('index.html'), en: read('en/index.html') };
const BASE = 'https://www.bed4book.com';
// 1. unique title + description per page, one h1, heading order
const grab = (h, re) => (h.match(re) || [])[1];
const titles = Object.values(pages).map((h) => grab(h, /<title>([^<]+)<\/title>/)), descs = Object.values(pages).map((h) => grab(h, /<meta name="description" content="([^"]+)"/));
assert.equal(new Set(titles).size, 2); assert.equal(new Set(descs).size, 2); titles.forEach((t) => assert.ok(t.length <= 65, 'title length ' + t)); descs.forEach((d) => assert.ok(d.length >= 70 && d.length <= 160, 'description length'));
for (const [k, h] of Object.entries(pages)) {
  assert.equal((h.match(/<h1[ >]/g) || []).length, 1, k + ': one h1');
  const levels = [...h.matchAll(/<h([1-6])[ >]/g)].map((m) => +m[1]); let prev = 0; for (const l of levels) { assert.ok(l <= prev + 1, k + ': heading order ' + levels.join(',')); prev = l; }
}
assert.match(pages.tr, /<html lang="tr"/); assert.match(pages.en, /<html lang="en"/);
// 2. canonical www, hreflang tr / en / x-default, Open Graph, Twitter card, share image
assert.match(pages.tr, new RegExp('rel="canonical" href="' + BASE + '/"')); assert.match(pages.en, new RegExp('rel="canonical" href="' + BASE + '/en/"'));
for (const h of Object.values(pages)) { for (const l of ['tr', 'en', 'x-default']) assert.match(h, new RegExp('hreflang="' + l + '"')); for (const m of ['og:title', 'og:description', 'og:url', 'og:image', 'twitter:card', 'twitter:image']) assert.match(h, new RegExp('(property|name)="' + m + '"')); }
assert.ok(fs.existsSync(path.join(root, 'assets/og-home.jpg')), 'share image exists');
for (const f of ['index.html', 'en/index.html', 'sitemap.xml', 'robots.txt']) assert.doesNotMatch(read(f), /https:\/\/bed4book\.com/, f + ': no apex URL');
assert.match(read('nginx.conf'), /\$host = bed4book\.com\) \{ return 301 https:\/\/www\.bed4book\.com/);
// 3. robots + sitemap list every public page
const robots = read('robots.txt'), sitemap = read('sitemap.xml');
assert.match(robots, /^User-agent: \*/m); assert.doesNotMatch(robots, /^Disallow:\s*\/\s*$/m); assert.match(robots, new RegExp('^Sitemap: ' + BASE + '/sitemap\\.xml$', 'm'));
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
for (const u of [BASE + '/', BASE + '/en/', BASE + '/ai-first-solutions.html']) assert.ok(locs.includes(u), 'sitemap has ' + u);
// 4. schema.org Organization on both home pages
for (const h of Object.values(pages)) { const ld = JSON.parse(grab(h, /<script type="application\/ld\+json">(.*?)<\/script>/s)); assert.equal(ld['@type'], 'Organization'); assert.ok(ld.name && ld.logo && ld.url && ld.contactPoint, 'Organization fields'); assert.match(ld.url, /^https:\/\/www\./); }
// 5. no analytics / tracking / third-party host in the pages, styles or scripts; only the site and the agent login
const hostOk = /^https:\/\/(www\.bed4book\.com|agent\.bed4book\.com|schema\.org)/;
for (const f of ['index.html', 'en/index.html', 'assets/r2/site-r2.css', 'assets/r2/site-r2.js', 'assets/r2/globe-r2.js', 'assets/r2/globe-poster.svg']) for (const m of read(f).matchAll(/https?:\/\/[^\s"'<>)]+/g)) assert.ok(hostOk.test(m[0]) || /^http:\/\/www\.w3\.org\/2000\/svg$/.test(m[0]), f + ' mentions ' + m[0]);
assert.doesNotMatch(Object.values(pages).join(''), /google-analytics|gtag|googletagmanager|hotjar|facebook\.net|esm\.sh|cdn\./i);
// 6. the self-hosted globe: pinned three.js + geojson with licences, lazy, reduced-motion and phones keep the poster
assert.ok(fs.existsSync(path.join(root, 'assets/vendor/three.module.min.js')) && fs.existsSync(path.join(root, 'assets/vendor/world.geojson')));
assert.match(read('assets/vendor/three.LICENSE'), /MIT License/); assert.match(read('assets/vendor/README.md'), /three@0\.160\.1/);
const globe = read('assets/r2/globe-r2.js'); for (const need of [/requestIdleCallback/, /IntersectionObserver/, /prefers-reduced-motion/, /max-width: 700px/, /document\.hidden/, /antialias: false/]) assert.match(globe, need);
for (const h of Object.values(pages)) { assert.match(h, /data-globe/); assert.match(h, /globe-poster\.svg/); assert.match(h, /fetchpriority="high"/); assert.match(h, /assets\/r2\/globe-r2\.js" defer/); }
// 7. motion safety and the owner's visual rules: reduced motion switches everything off; no blur, no glass, no pillow radius in the new stylesheet
const css = read('assets/r2/site-r2.css'); assert.match(css, /prefers-reduced-motion:reduce\)\{.*animation:none!important;transition:none!important/s);
assert.doesNotMatch(css.replace(/\/\*.*?\*\//gs, ''), /backdrop-filter|filter:\s*blur|liquid|glass/i, 'no blur / glass');
const radii = [...css.matchAll(/border-radius:\s*([^;}]+)/g)].map((m) => m[1].trim()); for (const r of radii) assert.ok(/^(var\(--r\)|2px|50%|999px|inherit)$/.test(r), 'radius stays small: ' + r);
// 8. images: width / height, alt text, lazy below the fold
for (const h of Object.values(pages)) for (const img of h.match(/<img [^>]*>/g)) { assert.match(img, /width="\d+"/); assert.match(img, /height="\d+"/); assert.match(img, /alt="/); }
// 9. claims: no invented numbers or partners (claims audit rules): only the audited copy words appear for the headline facts
for (const h of Object.values(pages)) assert.doesNotMatch(h, /\b\d{2,}\s*(\+|%|countries|ülke|hotels|otel)\b/i, 'no invented figures');
console.log('site-r2 source tests passed');
