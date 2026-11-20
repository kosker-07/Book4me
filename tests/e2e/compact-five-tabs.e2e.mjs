// #243 Five product tabs: real Chromium functional and responsive regression.
import { chromium } from "playwright";
import assert from "node:assert/strict";
const base = process.env.BASE_URL || "http://127.0.0.1:3000";
assert.ok(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD);
const browser = await chromium.launch();
try {
 for (const width of [1440, 390]) {
  const page = await browser.newPage({viewport:{width,height:844}});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto(base+"/app/");
  await page.getByTestId("login-email").fill(process.env.ADMIN_EMAIL);
  await page.getByTestId("login-password").fill(process.env.ADMIN_PASSWORD);
  await page.getByTestId("login-submit").click();
  await page.locator("#app").waitFor({state:"visible"});
  if(width===390) {
   const toggle=page.locator("#menuToggle");
   if(await toggle.isVisible()) await toggle.click();
  }
  const dept=page.getByTestId("nav-department-reservations").locator("summary");
  if(await dept.isVisible()) await dept.click();
  await page.getByTestId("nav-search").click();
  for(const [name,id] of [["Oteller","hotels"],["Paketler","packages"],["Transfer","transfer"],["Turlar","tours"],["Uçuşlar","flights"]]) {
   await page.getByRole("tab",{name,exact:true}).click();
   const panel=page.locator("#product-"+id);
   assert.equal(await panel.isVisible(),true,name+" panel");
   assert.equal(await page.getByRole("tab",{name,exact:true}).getAttribute("aria-selected"),"true");
   if(id==="hotels") {
    await page.getByTestId("search-location").waitFor({state:"visible"});
    await page.getByTestId("search-submit").waitFor({state:"visible"});
    await panel.locator("summary").first().click();
    await page.getByTestId("search-adults").waitFor({state:"visible"});
   } else if(id==="packages") {
    await panel.locator(".pkg-search-row aside").waitFor({state:"visible"});
    assert.equal(await panel.locator(".pkg-search-row aside select").count(),3);
    await panel.locator(".pkg-form").evaluate(form => form.dispatchEvent(new Event("submit", {bubbles:true,cancelable:true})));
    await panel.locator("[data-pkg-status]").getByText(/servisi bağlı değil/i).waitFor({state:"visible"});
   } else {
    const form=panel.locator("form");
    assert.ok(await form.locator("input").count()>=3);
    assert.ok(await panel.locator(".compact-product-filters select").count()>=2);
    await form.evaluate(element => element.dispatchEvent(new Event("submit", {bubbles:true,cancelable:true})));
    await panel.locator("[role=status]").getByText(/servisi henüz bağlı değil/i).waitFor({state:"visible"});
   }
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
   assert.ok(overflow<=1,name+" horizontal overflow "+overflow+"px at "+width);
  }
  assert.deepEqual(errors,[],"browser page errors");
  await page.close();
  console.log("ok - #243 five product tabs "+width+"px");
 }
} finally {await browser.close();}
