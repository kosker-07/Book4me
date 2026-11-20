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
  page.on("pageerror",e=>errors.push(e.stack || e.message));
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
    const stay=panel.getByTestId("pkg-dates");
    await stay.click();
    const calendar=panel.locator(".b4b-calendar");
    await calendar.waitFor({state:"visible"});
    assert.equal(await calendar.locator(".b4b-calendar-month").count(),2,"two calendar months rendered");
    const available=calendar.locator(".b4b-calendar-month:first-child .b4b-calendar-grid button:not(:disabled)");
    if(await available.count()>=2) {
      await available.nth(0).click();
      await available.nth(1).click();
    } else {
      await calendar.locator('.b4b-calendar-nav button[aria-label="Sonraki ay"]').click();
      const days=calendar.locator(".b4b-calendar-month:first-child .b4b-calendar-grid button:not(:disabled)");
      await days.nth(0).click();
      await days.nth(1).click();
    }
    assert.match(await stay.inputValue(),/1 gece/,"date range updates nights");
    assert.equal(await calendar.isVisible(),false,"calendar closes after selection");
    const rooms=panel.locator('[data-testid="room-row"]');
    assert.equal(await rooms.count(),1,"package initial room");
    await rooms.first().locator('input[type=number]').nth(1).fill("1");
    await rooms.first().locator('input[type=number]').nth(1).dispatchEvent("change");
    const age=panel.locator('select[name="pkg-room-0-age-0"]');
    await age.waitFor({state:"visible"});
    assert.equal(await panel.locator('.pkg-form').evaluate(el=>el.checkValidity()),false,"child age is required");
    await age.selectOption("8");
    assert.equal(await panel.locator('.pkg-form').evaluate(el=>el.checkValidity()),true,"package occupancy validates");
    await panel.getByTestId("add-room").click();
    assert.equal(await rooms.count(),2,"add package room");
    assert.match(await panel.locator(".pkg-rooms").innerText(),/2 oda/);

    // Current package form has no required fields; clicking must show a truthful unavailable-service status.
    const pkgForm=panel.locator(".pkg-form");
    assert.equal(await pkgForm.evaluate(form=>form.checkValidity()),true,"package form current validation behavior");
    await pkgForm.locator("button[type=submit]").click();
    await panel.locator("[data-pkg-status]").getByText(/servisi bağlı değil/i).waitFor({state:"visible"});
    assert.equal(await panel.locator(".pkg-card button").isDisabled(),true,"placeholder package cannot be booked");
   } else {
    const form=panel.locator("form");
    assert.ok(await form.locator("input").count()>=3);
    assert.ok(await panel.locator(".compact-product-filters select").count()>=2);
    // Exercise actual browser validation and a user click, not a synthetic submit event.
    const required=await form.locator("input[required]").count();
    assert.ok(required>=1,"required fields exist");
    assert.equal(await form.evaluate(el=>el.checkValidity()),false,"empty required fields must block search");
    await form.locator("button[type=submit]").click();
    assert.match(await panel.locator("[role=status]").innerText(),/bağlı servis bulunmuyor/);
    const tomorrow=new Date(Date.now()+86400000*3).toISOString().slice(0,10);
    const later=new Date(Date.now()+86400000*10).toISOString().slice(0,10);
    const guestPicker=form.locator(".compact-guest-picker");
    if(await guestPicker.count()) await guestPicker.locator("summary").click();
    for(const input of await form.locator("input:not([type=radio]):not(:disabled)").all()) {
      const type=await input.getAttribute("type");
      if(type==="date") await input.fill((await input.getAttribute("name"))?.endsWith("-return")?later:tomorrow);
      else if(type==="time") await input.fill("12:00");
      else if(type==="number") await input.fill("2");
      else await input.fill("Test");
    }
    assert.equal(await form.evaluate(el=>el.checkValidity()),true,"completed form should validate");
    if(id==="flights"){
      const trip=form.locator('input[name="flight-trip-type"][value="oneway"]');
      await trip.check();
      assert.equal(await form.locator('[name="flights-return"]').isDisabled(),true,"one-way disables return");
      await form.locator('input[name="flight-trip-type"][value="roundtrip"]').check();
      assert.equal(await form.locator('[name="flights-return"]').isDisabled(),false,"round-trip enables return");
    }
    if(await guestPicker.count()){
      const child=guestPicker.locator('input[name="'+id+'-children"]');
      await child.fill("1"); await child.dispatchEvent("change");
      const age=guestPicker.locator('select[name="'+id+'-child-age-0"]');
      await age.waitFor({state:"visible"});
      assert.equal(await form.evaluate(el=>el.checkValidity()),false,"child age required");
      await age.selectOption("7");
      assert.equal(await form.evaluate(el=>el.checkValidity()),true,"child age validates");
    }

    await form.locator("button[type=submit]").click();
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
