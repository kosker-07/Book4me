const {defineConfig,devices}=require('@playwright/test');
module.exports=defineConfig({
 testDir:'./tests',
  testMatch:['ai-first-browser.spec.cjs','site-r2.spec.cjs','site-fix.spec.cjs','site-apply.spec.cjs','site-anchors.spec.cjs','site-layout.spec.cjs','site-i18n.spec.cjs'], // site-fix and site-apply are ported to the SITE-R2 home (apply panel mounted under the hero), not dropped
 timeout:30000,
 expect:{timeout:10000},
 retries:1,
 use:{baseURL:process.env.PLAYWRIGHT_BASE_URL||'http://127.0.0.1:8765',trace:'retain-on-failure',screenshot:'only-on-failure'},
 projects:[
  {name:'desktop-chromium',use:{...devices['Desktop Chrome']}},
  {name:'mobile-chromium',use:{...devices['iPhone 13'],defaultBrowserType:'chromium'}},
 ],
 reporter:[['line'],['html',{open:'never'}]]
});
