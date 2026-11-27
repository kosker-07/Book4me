// SITE-R1 (#725): technical SEO and the "one look" guarantees of the corporate site, checked from the source files (no browser, no network).
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..'), read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const BASE = 'https://www.bed4book.com';
const pages = { tr: 'index.html', en: 'en/index.html', solutions: 'ai-first-solutions.html' };
const html = Object.fromEntries(Object.entries(pages).map(([k, f]) => [k, read(f)]));
const tag = (h, re) => { const m = h.match(re); return m && m[1]; };
const attr = (h, name, value, get) => tag(h, new RegExp(`<meta[^>]*${name}="${value}"[^>]*content="([^"]*)"`)) ?? tag(h, new RegExp(`<meta[^>]*content="([^"]*)"[^>]*${name}="${value}"`));

// 1. unique title and description per page, one h1, headings never skip a level
const titles = Object.values(html).map((h) => tag(h, /<title>([^<]*)<\/title>/));
const descriptions = Object.values(html).map((h) => attr(h, 'name', 'description'));
assert.equal(new Set(titles).size, 3, 'titles are unique');
assert.equal(new Set(descriptions).size, 3, 'descriptions are unique');
for (const t of titles) assert.ok(t && t.length >= 20 && t.length <= 70, 'title length: ' + t);
for (const d of descriptions) assert.ok(d && d.length >= 70 && d.length <= 160, 'description length: ' + d);
for (const [name, h] of Object.entries(html)) {
  assert.equal((h.match(/<h1[\s>]/g) || []).length, 1, name + ': exactly one h1');
}
for (const name of ['tr', 'en']) {
  const levels = [...html[name].matchAll(/<h([1-6])[\s>]/g)].map((m) => Number(m[1]));
  assert.equal(levels[0], 1, name + ': the first heading is the h1');
  levels.forEach((l, i) => { if (i) assert.ok(l <= levels[i - 1] + 1, name + ': heading order skips a level at index ' + i); });
}
assert.match(html.tr, /<html lang="tr"/); assert.match(html.en, /<html lang="en"/);

// 2. canonical, hreflang (tr/en + x-default, reciprocal), Open Graph, Twitter card and a real share image
const canonical = { tr: BASE + '/', en: BASE + '/en/', solutions: BASE + '/ai-first-solutions.html' };
for (const [name, h] of Object.entries(html)) {
  assert.equal(tag(h, /<link rel="canonical" href="([^"]*)"/), canonical[name], name + ': canonical is its own URL');
  assert.equal(attr(h, 'property', 'og:url'), canonical[name]);
  for (const p of ['og:title', 'og:description', 'og:image', 'og:type', 'og:site_name']) assert.ok(attr(h, 'property', p), name + ': ' + p);
  for (const n of ['twitter:card', 'twitter:title', 'twitter:description', 'twitter:image']) assert.ok(attr(h, 'name', n), name + ': ' + n);
  assert.equal(attr(h, 'name', 'twitter:card'), 'summary_large_image');
  const image = attr(h, 'property', 'og:image');
  assert.ok(image.startsWith(BASE + '/assets/'), 'share image is an absolute URL on the site');
  assert.equal(attr(h, 'name', 'twitter:image'), image);
}
for (const name of ['tr', 'en']) {
  const alt = Object.fromEntries([...html[name].matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map((m) => [m[1], m[2]]));
  assert.deepEqual(alt, { tr: BASE + '/', en: BASE + '/en/', 'x-default': BASE + '/' }, name + ': hreflang set');
}
const jpeg = fs.readFileSync(path.join(root, 'assets/og-home.jpg'));
let size = null; for (let i = 2; i < jpeg.length;) { if (jpeg[i] !== 0xff) { i++; continue; } const m = jpeg[i + 1]; if (m >= 0xc0 && m <= 0xc3) { size = [jpeg.readUInt16BE(i + 7), jpeg.readUInt16BE(i + 5)]; break; } i += 2 + jpeg.readUInt16BE(i + 2); }
assert.deepEqual(size, [1200, 630], 'share image is 1200x630');
assert.ok(jpeg.length < 250 * 1024, 'share image stays small');

// 3. robots.txt and sitemap.xml list every public page
const robots = read('robots.txt');
assert.match(robots, /^User-agent: \*/m); assert.doesNotMatch(robots, /^Disallow:\s*\/\s*$/m);
assert.match(robots, new RegExp('^Sitemap: ' + BASE + '/sitemap\\.xml$', 'm'));
const sitemap = read('sitemap.xml');
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
assert.deepEqual(locs.sort(), Object.values(canonical).sort(), 'sitemap lists exactly the public pages');
for (const loc of locs) {
  const file = loc.replace(BASE + '/', '') || 'index.html';
  assert.ok(fs.existsSync(path.join(root, file.endsWith('/') || file === '' ? file + 'index.html' : file)), 'sitemap URL has a file: ' + loc);
}

// 4. schema.org Organization on the home pages, claims restricted to what is already public
for (const name of ['tr', 'en']) {
  const block = tag(html[name], /<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  const data = JSON.parse(block);
  assert.equal(data['@type'], 'Organization'); assert.equal(data.name, 'BED4BOOK'); assert.equal(data.url, BASE + '/');
  assert.ok(fs.existsSync(path.join(root, data.logo.replace(BASE + '/', ''))), 'logo file exists');
  assert.ok(data.contactPoint?.[0]?.email, 'contactPoint has an email');
}

// 5. no analytics, tracking or third-party scripts; every request target is the site, the agent login or a mailto
const forbidden = /googletagmanager|google-analytics|gtag\(|fbq\(|hotjar|clarity\.ms|plausible|matomo|segment\.com|esm\.sh|unpkg|jsdelivr|cdnjs/i;
for (const [name, h] of Object.entries({ tr: html.tr, en: html.en })) {
  assert.doesNotMatch(h, forbidden, name + ': no tracking or third-party script');
  const external = [...h.matchAll(/(?:src|href)="(https?:\/\/[^"]+)"/g)].map((m) => m[1]).filter((u) => !u.startsWith(BASE) && !u.startsWith('https://agent.bed4book.com/'));
  assert.deepEqual(external, [], name + ': no external requests');
  assert.equal((h.match(/<script\b[^>]*\bsrc=/g) || []).length, (h.match(/<script\b[^>]*\bsrc="(?:\.\.?\/)?assets\//g) || []).length, name + ': scripts are the site\'s own files');
}

// 6. images: width and height, alt text, lazy below the fold, a modern format offered
for (const name of ['tr', 'en']) {
  const imgs = [...html[name].matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
  assert.ok(imgs.length >= 2);
  for (const i of imgs) { assert.match(i, /\bwidth="\d+"/); assert.match(i, /\bheight="\d+"/); assert.match(i, /\balt="/); }
  assert.match(html[name], /<source srcset="[^"]*\.webp" type="image\/webp">/);
  assert.match(imgs.find((i) => /atlas-icon/.test(i)), /loading="lazy"/, name + ': the ATLAS image is below the fold and lazy');
}

// 7. one look: every design token of assets/tokens.css equals the agent app's value in web/styles.css (:root blocks)
const app = fs.readFileSync(path.resolve(root, '../web/styles.css'), 'utf8');
const appRoot = {};
for (const m of app.matchAll(/:root\s*\{/g)) { const end = app.indexOf('}', m.index); for (const d of app.slice(m.index, end).matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) appRoot[d[1]] = d[2].trim(); }
const tokens = [...read('assets/tokens.css').matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)];
assert.ok(tokens.length >= 30, 'token block is present');
// CHANGED on purpose (#911 rework): the stage is the app SHELL's stage (body.app-stage block of web/styles.css), the one every app screen shows, not the older :root value
const stageBlock = app.slice(app.indexOf('body.app-stage{'), app.indexOf('}', app.indexOf('body.app-stage{')));
const appStage = stageBlock.match(/--stage-bg\s*:\s*([^;]+);/)[1].trim();
for (const [, name, value] of tokens) assert.equal(value.trim(), name === '--stage-bg' ? appStage : appRoot[name], name + ' differs from web/styles.css');
// the top band is the app header: same height tokens (92 / 68 scrolled, 76 / 60 on a phone) and the same b4b-header rules
const siteCss = read('assets/site.css');
for (const v of ['--header-h:92px;--header-h-scrolled:68px', '--header-h:76px;--header-h-scrolled:60px']) { assert.ok(app.includes(v), 'app has ' + v); assert.ok(siteCss.includes(v), 'site has ' + v); }
assert.match(siteCss, /header\.topbar\.b4b-header\{height:var\(--header-h\)/); assert.match(read('index.html'), /<header class="topbar b4b-header"/); assert.match(read('en/index.html'), /<header class="topbar b4b-header"/);
// the original WebGL globe is self-hosted: pinned three.js + GeoJSON with licence notes, loaded after first paint, SVG poster kept as the fallback, no host in the script
const globe = read('assets/globe.js');
assert.ok(fs.existsSync(path.join(root, 'assets/vendor/three.module.min.js')) && fs.existsSync(path.join(root, 'assets/vendor/world.geojson')), 'vendored globe files');
assert.match(read('assets/vendor/three.LICENSE'), /MIT License/); assert.match(read('assets/vendor/README.md'), /three@0\.160\.1/);
assert.doesNotMatch(globe, /https?:\/\//, 'globe.js requests nothing from another host'); assert.match(globe, /requestIdleCallback/); assert.match(globe, /prefers-reduced-motion/); assert.match(globe, /IntersectionObserver/);
for (const page of ['index.html', 'en/index.html']) { const h = read(page); assert.match(h, /data-globe/); assert.match(h, /globe\.svg/, page + ': SVG poster kept'); assert.match(h, /assets\/globe\.js" defer/); assert.doesNotMatch(h, /esm\.sh|raw\.githubusercontent|jsdelivr|unpkg/, page + ': no CDN'); }
// canonical host is www everywhere (pages, sitemap, robots, share image, schema); founder / agent hosts are untouched
for (const f of ['index.html', 'en/index.html', 'ai-first-solutions.html', 'sitemap.xml', 'robots.txt']) assert.doesNotMatch(read(f), /https:\/\/bed4book\.com/, f + ': no apex URL');
assert.match(read('index.html'), /rel="canonical" href="https:\/\/www\.bed4book\.com\/"/); assert.match(read('en/index.html'), /rel="canonical" href="https:\/\/www\.bed4book\.com\/en\/"/);
assert.match(read('nginx.conf'), /\$host = bed4book\.com\) \{ return 301 https:\/\/www\.bed4book\.com/, 'apex redirects to www');
// the ATLAS section uses the app's own named ATLAS icon file
assert.ok(fs.readFileSync(path.join(root, 'assets/atlas-icon.png')).equals(fs.readFileSync(path.resolve(root, '../web/assets/ai/agents/atlas-512.png'))), 'ATLAS icon is the app file');
assert.match(read('assets/site.css'), /var\(--glass-bg\)/); assert.match(read('assets/site.css'), /var\(--stage-bg\)/);
assert.match(read('assets/site.css'), /header-unified\.svg/, 'same header artwork as the app');
assert.match(read('assets/header-wave.js'), /prefers-reduced-motion/, 'the header wave respects reduced motion');

// 8. no invented claims: no named partner or supplier, no percentage, no GDS / ticketing / instant-confirmation promise
for (const name of ['tr', 'en']) {
  const text = html[name].replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, ' ');
  assert.doesNotMatch(text, /Hotelbeds|TourVisio|Sejour|SAN TSG|Amadeus|Sabre|GDS|%/i, name + ': no partner, supplier or percentage claim');
}

// 9. every catalogue page stays reachable: the home links the catalogue once from the header and deep links resolve to real product ids
const catalogue = JSON.parse(html.solutions.match(/const PRODUCTS=(\[.*?\]);\s*const CATEGORIES=/s)[1]);
const ids = new Set(catalogue.map((p) => p.id));
assert.equal((html.tr.match(/href="\.\/ai-first-solutions\.html"/g) || []).length, 1, 'the header "Çözümler" link is the single plain catalogue link (existing browser test)');
for (const name of ['tr', 'en']) {
  const links = [...html[name].matchAll(/href="(?:\.\.?\/)ai-first-solutions\.html#([a-z0-9-]+)"/g)].map((m) => m[1]);
  assert.ok(links.length >= 4);
  for (const id of links) assert.ok(id === 'overview' || ids.has(id), name + ': unknown product anchor ' + id);
}
assert.match(html.solutions, /href="\.\/index\.html#contact"/); assert.match(html.tr, /id="contact"/); assert.match(html.en, /id="contact"/);
console.log('site seo checks passed');
