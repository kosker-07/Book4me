const { chooseLanguage } = require('./choose-language.cjs');
// Run in corporate-site with: npx playwright test tests/ai-first-browser.spec.cjs
const {test,expect}=require('@playwright/test');
const fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.resolve(__dirname,'../ai-first-solutions.html'),'utf8');
const match=html.match(/const PRODUCTS=(\[.*?\]);\s*const CATEGORIES=/s);
if(!match)throw Error('Catalogue missing');
const products=JSON.parse(match[1]);
for(const language of ['en','tr']){
 test.describe(language.toUpperCase()+' products',()=>{
  for(const product of products){
   test(product.id+' detail, brand and workflow',async({page})=>{
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.goto('/ai-first-solutions.html#'+product.id);
    await chooseLanguage(page, language); // CHANGED on purpose (SITE-HEADER-FIX-1 #1546, S1-348): one dropdown in the header replaces the EN / TR buttons
    await expect(page.locator('html')).toHaveAttribute('lang',language);
    await expect(page.locator('.solution')).toHaveCount(1);
    await expect(page.locator('.solution h2')).toHaveText(product[language]);
    await expect(page.locator('.solution img')).toBeVisible();
    await expect.poll(async()=>page.locator('.solution img').evaluate(el=>el.complete&&el.naturalWidth>0)).toBe(true);
    await expect(page.getByRole('link',{name:/B2B Login|B2B Giriş/}).first()).toHaveAttribute('href','https://agent.bed4book.com/app/');
    await expect(page.locator('header .site-header-brand img')).toBeVisible();
    await expect.poll(async()=>page.locator('header .site-header-brand img').evaluate(el=>el.complete&&el.naturalWidth>0)).toBe(true);
    expect(errors).toEqual([]);
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+1);
    expect(overflow).toBe(false);
   });
  }
 });
}
test('category navigation, language and back link',async({page})=>{
 await page.goto('/ai-first-solutions.html');
 await expect(page.locator('#categories .category')).toHaveCount(5);
 await expect(page.locator('#nav a')).toHaveCount(15);
 await page.locator('#nav a').first().click();
 await expect(page.locator('.solution')).toHaveCount(1);
 await page.locator('.solution .back').click();
 await expect(page.locator('#overview')).toBeVisible();
});
test('existing homepage still links to AI-first solutions',async({page})=>{
 await page.goto('/index.html');
 await expect(page.locator('header a[href^="./ai-first-solutions.html?lang="]')).toHaveCount(1);
});

test('keyboard navigation exposes all product routes',async({page})=>{
 await page.goto('/ai-first-solutions.html');
 const first=page.locator('#nav a').first();
 await first.focus();
 await expect(first).toBeFocused();
 await page.keyboard.press('Enter');
 await expect(page.locator('.solution')).toHaveCount(1);
 await expect(first).toHaveAttribute('aria-current','page');
});
test('language preference persists after navigation',async({page})=>{
 await page.goto('/ai-first-solutions.html');
 await chooseLanguage(page, 'tr'); // CHANGED on purpose (SITE-HEADER-FIX-1 #1546, S1-348): one dropdown in the header
 await page.reload();
 await expect(page.locator('html')).toHaveAttribute('lang','tr');
 await page.locator('#nav a').last().click();
 await expect(page.locator('.solution')).toHaveCount(1);
});

test('semantic accessibility and broken local assets',async({page})=>{
 const failed=[];
 page.on('response',response=>{
  if(response.url().startsWith('http://127.0.0.1:8765/')&&response.status()>=400)failed.push(response.status()+' '+response.url());
 });
 await page.goto('/ai-first-solutions.html#hotel-wholesale');
 await expect(page.getByRole('main')).toHaveCount(1);
 await expect(page.getByRole('navigation',{name:'Product categories'})).toHaveCount(1);
 await expect(page.getByRole('link',{name:/Skip to content|İçeriğe geç/})).toHaveAttribute('href','#main');
 await expect(page.locator('header .site-header-brand img')).toHaveAttribute('alt', /^bed4book/i);
 await expect(page.locator('.solution img')).toHaveAttribute('alt',/Hotel Wholesale/);
 await page.locator('.solution img').evaluate(el=>el.decode());
 expect(failed).toEqual([]);
});
test('mobile and desktop viewport layouts avoid horizontal overflow',async({page})=>{
 for(const width of [320,375,430,580,768,900,1024,1440]){
  await page.setViewportSize({width,height:900});
  await page.goto('/ai-first-solutions.html#hotel-wholesale');
  await expect(page.locator('.solution')).toBeVisible();
  const dimensions=await page.evaluate(()=>({doc:document.documentElement.scrollWidth,body:document.body.scrollWidth,viewport:window.innerWidth}));
  expect(Math.max(dimensions.doc,dimensions.body),`horizontal overflow at ${width}px`).toBeLessThanOrEqual(dimensions.viewport+1);
 }
});

// Each screenshot is an independent test: one slow mobile render cannot consume
// the timeout budget for all fifteen products or discard the other evidence.
const evidenceDir=(testInfo)=>path.resolve(__dirname,'../visual-evidence',testInfo.project.name);
async function captureEvidence(page,testInfo,url,filename,heading){
 const out=evidenceDir(testInfo);
 fs.mkdirSync(out,{recursive:true});
 await page.goto(url);
 if(heading){
  await expect(page.locator('.solution h2')).toHaveText(heading);
  const image=page.locator('.solution img');
  await expect(image).toBeVisible();
  await expect.poll(async()=>image.evaluate(el=>el.complete&&el.naturalWidth>0)).toBe(true);
  // A decoded image is required, not merely a loaded HTML element.
  await image.evaluate(el=>el.decode());
 }
 await page.screenshot({path:path.join(out,filename),fullPage:true,animations:'disabled',timeout:45000});
}
test('capture homepage visual evidence',async({page},testInfo)=>{
 test.setTimeout(60000);
 await captureEvidence(page,testInfo,'/index.html','00-homepage.png');
});
test('capture solutions overview visual evidence',async({page},testInfo)=>{
 test.setTimeout(60000);
 await page.goto('/ai-first-solutions.html');
 await chooseLanguage(page, 'en'); // CHANGED on purpose (SITE-HEADER-FIX-1 #1546, S1-348): the dropdown
 const out=evidenceDir(testInfo);
 fs.mkdirSync(out,{recursive:true});
 await page.screenshot({path:path.join(out,'01-solutions-overview.png'),fullPage:true,animations:'disabled',timeout:45000});
});
for(let i=0;i<products.length;i++){
 const p=products[i];
 test('capture visual evidence: '+p.id,async({page},testInfo)=>{
  test.setTimeout(60000);
  await captureEvidence(page,testInfo,'/ai-first-solutions.html#'+p.id,String(i+2).padStart(2,'0')+'-'+p.id+'.png',p.en);
 });
}

// Diagnostic performance evidence, not an artificial pass/fail performance budget.
for(const target of [
 {name:'homepage',url:'/index.html'},
 {name:'solutions-overview',url:'/ai-first-solutions.html'},
 {name:'hotel-wholesale',url:'/ai-first-solutions.html#hotel-wholesale'}
]){
 test('measure representative page performance: '+target.name,async({page},testInfo)=>{
  test.setTimeout(60000);
  await page.addInitScript(()=>{
   window.__b4bVitals={lcp:null,cls:0};
   try{new PerformanceObserver(list=>{for(const e of list.getEntries())window.__b4bVitals.lcp=e.startTime}).observe({type:'largest-contentful-paint',buffered:true})}catch(_){}
   try{new PerformanceObserver(list=>{for(const e of list.getEntries())if(!e.hadRecentInput)window.__b4bVitals.cls+=e.value}).observe({type:'layout-shift',buffered:true})}catch(_){}
  });
  await page.goto(target.url,{waitUntil:'load'});
  await page.waitForTimeout(2500);
  const metrics=await page.evaluate(()=>{
   const nav=performance.getEntriesByType('navigation')[0];
   const resources=performance.getEntriesByType('resource');
   return {
    url:location.pathname+location.hash,
    navigationDurationMs:nav?Math.round(nav.duration):null,
    domContentLoadedMs:nav?Math.round(nav.domContentLoadedEventEnd):null,
    lcpMs:window.__b4bVitals?.lcp??null,
    cls:window.__b4bVitals?.cls??null,
    resourceCount:resources.length,
    transferBytesReported:resources.reduce((sum,e)=>sum+(e.transferSize||0),0),
    note:'Chromium lab measurement; not a field Core Web Vitals assessment. transferSize can omit cached or cross-origin bytes.'
   };
  });
  const out=path.resolve(__dirname,'../performance-evidence',testInfo.project.name);
  fs.mkdirSync(out,{recursive:true});
  fs.writeFileSync(path.join(out,target.name+'.json'),JSON.stringify(metrics,null,2)+'\\n');
  console.log('B4B_PERF '+testInfo.project.name+' '+target.name+' '+JSON.stringify(metrics));
  expect(metrics.resourceCount).toBeGreaterThan(0);
 });
}

// Automated WCAG 2.1 A/AA audit; complements but does not replace a human screen-reader test.
for(const target of [
 {name:'homepage',url:'/index.html'},
 {name:'solutions-overview',url:'/ai-first-solutions.html'},
 {name:'hotel-wholesale',url:'/ai-first-solutions.html#hotel-wholesale'}
]){
 test('axe WCAG 2.1 A/AA: '+target.name,async({page},testInfo)=>{
  test.setTimeout(60000);
  const AxeBuilder=require('@axe-core/playwright').default;
  await page.goto(target.url);
  const report=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
  const out=path.resolve(__dirname,'../accessibility-evidence',testInfo.project.name);
  fs.mkdirSync(out,{recursive:true});
  fs.writeFileSync(path.join(out,target.name+'.json'),JSON.stringify({violations:report.violations,incomplete:report.incomplete.map(x=>({id:x.id,impact:x.impact,nodes:x.nodes.length})),passes:report.passes.length},null,2)+'\\n');
  expect(report.violations.map(x=>({id:x.id,impact:x.impact,description:x.description,nodes:x.nodes.map(n=>n.target)}))).toEqual([]);
 });
}
