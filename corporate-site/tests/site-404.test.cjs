// #1300 (PREVIEW-QA-3 L4): an unknown path is a real 404, not the home page. Checked from the server config and the 404 page (no network).
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const conf = fs.readFileSync(path.join(root, 'nginx.conf'), 'utf8');
const locationBlock = conf.match(/location \/ \{[^}]*\}/)[0];
assert.match(locationBlock, /try_files \$uri \$uri\/ =404/, 'the catch-all location returns 404');
assert.doesNotMatch(locationBlock, /\/index\.html/, 'no fallback to the home page (soft 404)');
assert.match(conf, /error_page 404 \/404\.html/, 'a branded 404 page is served');
const page = fs.readFileSync(path.join(root, '404.html'), 'utf8');
assert.match(page, /<meta name="robots" content="noindex">/); assert.match(page, /<h1>404<\/h1>/);
console.log('ok - unknown paths answer 404 with the branded page, no soft 404');
