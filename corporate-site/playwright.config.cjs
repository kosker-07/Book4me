const {defineConfig,devices}=require('@playwright/test');
module.exports=defineConfig({
 testDir:'./tests',
 testMatch:['ai-first-browser.spec.cjs','site-hero-1.spec.cjs','site-header-fix-1.spec.cjs','site-conformance.spec.cjs','site-home-2.spec.cjs'],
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
