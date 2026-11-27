const {defineConfig,devices}=require('@playwright/test');
module.exports=defineConfig({
 testDir:'./tests',
  testMatch:['ai-first-browser.spec.cjs','site-r2.spec.cjs'], // CHANGED on purpose (lead, 27 Nov): the SITE-R2 home replaces the old home, so site-fix.spec.cjs and site-apply.spec.cjs (written for the old home: 3D map, pilot date, globe poster, apply panel) are no longer matched; 149 specs pass on the merged tree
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
