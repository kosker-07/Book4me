#!/usr/bin/env node
// BED4BOOK AI-first corporate source checks. Run: node corporate-site/tests/ai-first-source.test.cjs
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),html=fs.readFileSync(path.join(root,'ai-first-solutions.html'),'utf8'),home=fs.readFileSync(path.join(root,'index.html'),'utf8');
const match=html.match(/const PRODUCTS=(\[.*?\]);\s*const CATEGORIES=/s);
assert(match,'embedded product catalogue is missing');
const products=JSON.parse(match[1]);
assert.equal(products.length,15,'exactly fifteen product pages required');
assert.equal(new Set(products.map(p=>p.id)).size,15,'duplicate product IDs');
assert.deepEqual([0,1,2,3,4].map(i=>products.filter(p=>p.cat===i).length),[2,3,5,2,3]);
for(const p of products){
  assert.match(p.id,/^[a-z0-9-]+$/);
  for(const l of ['en','tr']){assert(p[l]?.length>3,`missing ${l} label for ${p.id}`);assert(p.content?.[l]?.length>400,`missing ${l} content for ${p.id}`);assert.match(p.content[l],/### /,`missing ${l} sections for ${p.id}`);}
  assert.match(p.visual,/^[a-z0-9-]+\.svg$/);
  const svg=fs.readFileSync(path.join(root,'products',p.visual),'utf8');
  assert.match(svg,/<svg\b/);assert.match(svg,/<title\b/);assert.match(svg,/<desc\b/);
}
assert.match(html,/href="https:\/\/agent\.bed4book\.com\/app\/"/);
assert.match(html,/href="\.\/index\.html#contact"/);
assert.match(html,/src="\.\/bed4book-logo\.png"/);
assert.match(html,/header-unified\.svg/);
assert.match(home,/ai-first-solutions\.html/);
assert.match(html,/localStorage\.setItem/);
assert.match(html,/window\.addEventListener\("hashchange",route\)/);
assert.match(html,/root\.replaceChildren\(\)/);
assert(!/object-fit:contain;opacity:0/.test(html),'original logo must be visible');
assert.match(html,/FUTURE \/ EXPLORATORY ONLY|Future strategic opportunity|Future strategic opportunity/i);
assert.match(html,/No claim that every workflow is live/);
console.log('PASS: 15 EN/TR pages, 5 categories, 15 SVG assets, navigation, brand, status and route guards');
