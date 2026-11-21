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
    await page.getByRole('button',{name:language.toUpperCase(),exact:true}).click();
    await expect(page.locator('html')).toHaveAttribute('lang',language);
    await expect(page.locator('.solution')).toHaveCount(1);
    await expect(page.locator('.solution h2')).toHaveText(product[language]);
    await expect(page.locator('.solution img')).toBeVisible();
    await expect.poll(async()=>page.locator('.solution img').evaluate(el=>el.complete&&el.naturalWidth>0)).toBe(true);
    await expect(page.getByRole('link',{name:/B2B Login|B2B Giriş/}).first()).toHaveAttribute('href','https://agent.bed4book.com/app/');
    await expect(page.locator('header .brand img')).toBeVisible();
    await expect.poll(async()=>page.locator('header .brand img').evaluate(el=>el.complete&&el.naturalWidth>0)).toBe(true);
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
 await expect(page.locator('a[href="./ai-first-solutions.html"]')).toHaveCount(1);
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
 await page.getByRole('button',{name:'TR',exact:true}).click();
 await page.reload();
 await expect(page.locator('html')).toHaveAttribute('lang','tr');
 await page.locator('#nav a').last().click();
 await expect(page.locator('.solution')).toHaveCount(1);
});
