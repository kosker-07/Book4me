// #243 Five product tabs: real Chromium functional and responsive regression.
import { chromium } from "playwright";
import assert from "node:assert/strict";
const base = process.env.BASE_URL || "http://127.0.0.1:3000";
assert.ok(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD);
const browser = await chromium.launch();
try {
 for (const width of [1440, 390]) {
  // tab labels are translated now (hs.tab.*): the assertions below are Turkish, so run in tr-TR like admin-login (J20)
  const page = await browser.newPage({viewport:{width,height:844},locale:"tr-TR"});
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
  // Owner decision 26 Nov (replaces spec S1.16): Hotels | Flights | Packages | Transfer | Tours; this is a spec change, not a weakened test.
  assert.deepEqual(await page.getByRole("tab").allInnerTexts(),["Oteller","Uçuşlar","Paketler","Transfer","Turlar"],"product tab order");
  for(const [name,id] of [["Oteller","hotels"],["Uçuşlar","flights"],["Paketler","packages"],["Transfer","transfer"],["Turlar","tours"]]) {
   await page.getByRole("tab",{name,exact:true}).click();
   const panel=page.locator("#product-"+id);
   assert.equal(await panel.isVisible(),true,name+" panel");
   assert.equal(await page.getByRole("tab",{name,exact:true}).getAttribute("aria-selected"),"true");
   if(id==="hotels" || id==="packages") {
    const hotel=id==="hotels";
    const form=panel.locator("form");
    const residence=panel.getByTestId(hotel ? "search-residence" : "pkg-residence");
    await residence.fill("DE");
    assert.equal(await residence.inputValue(),"DE");
    const nationality=panel.getByTestId(hotel ? "search-nationality-0" : "pkg-nationality");
    assert.notEqual(await nationality.inputValue(),"DE","residence is independent of nationality");

    const stay=panel.getByTestId(hotel ? "search-dates" : "pkg-dates");
    await stay.click();
    const calendar=panel.locator(".b4b-calendar");
    await calendar.waitFor({state:"visible"});
    assert.equal(await calendar.locator(".b4b-calendar-month:visible").count(),2);
    const calendarBounds=await calendar.boundingBox();
    assert.ok(calendarBounds.x>=0 && calendarBounds.x+calendarBounds.width<=width,
     "calendar fits the viewport");
    const days=calendar.locator(".b4b-calendar-month:first-child .b4b-calendar-grid button:not(:disabled)");
    if(await days.count()<2) await calendar.getByRole("button",{name:"Sonraki ay"}).click();
    await days.nth(0).click();
    await days.nth(1).click();
    assert.match(await stay.inputValue(),/1 gece/);
    assert.equal(await calendar.isVisible(),false);

    const picker=panel.locator(".compact-room-details");
    if(await picker.getAttribute("open")===null) await picker.locator("summary").click();
    const rooms=picker.getByTestId("room-row");
    assert.equal(await rooms.count(),1);
    const children=rooms.first().getByRole("spinbutton",{name:"Çocuk",exact:true});
    await children.fill("1");
    await children.dispatchEvent("change");
    const age=rooms.first().getByRole("combobox",{name:"Çocuk 1 yaşı",exact:true});
    await age.waitFor({state:"visible"});
    assert.equal(await form.evaluate(el=>el.checkValidity()),false);
    await age.selectOption("8");
    assert.equal(await form.evaluate(el=>el.checkValidity()),true);
    const add=picker.getByTestId(hotel ? "search-rooms" : "add-room");
    for(let i=0;i<4;i++) await add.click();
    assert.equal(await rooms.count(),5);
    assert.equal(await add.isDisabled(),true);
    await rooms.last().getByRole("button",{name:"Kaldır"}).click();
    assert.equal(await add.isEnabled(),true);
    if(hotel) {
     await page.route("**/api/agency/searches",route=>route.fulfill({json:{results:[]}}));
     const request=page.waitForRequest(req=>req.url().endsWith("/api/agency/searches") && req.method()==="POST");
     await panel.getByTestId("search-submit").click();
     const payload=(await request).postDataJSON();
     assert.deepEqual([payload.checkIn,payload.checkOut],[
      await stay.getAttribute("data-checkin"),await stay.getAttribute("data-checkout"),
     ]);
     assert.equal(payload.rooms,4);
     assert.deepEqual(payload.roomOccupancies[0],{adults:2,children:1,childAges:[8]});
     assert.deepEqual(payload.nationalities,["TR"]);
    } else {
     assert.equal(await panel.locator(".pkg-search-row aside select").count(),3);
     await form.locator("button[type=submit]").click();
     await panel.locator("[data-pkg-status]").getByText(/servisi bağlı değil/i).waitFor({state:"visible"});
     assert.equal(await panel.locator(".pkg-card button").isDisabled(),true,"placeholder package cannot be booked");
    }
   } else if(id==="transfer") {
    // CHANGED on purpose (#905): the Transfer tab is a real search now (own panel, own results) instead of the shared compact panel.
    // It keeps the same rules: required fields block an empty search, a filled form validates, and with no service behind it the answer is the honest "not connected" text.
    const form=panel.locator("form");
    assert.ok(await form.locator("input").count()>=3);
    assert.equal(await form.evaluate(el=>el.checkValidity()),false,"empty required fields must block search");
    const tomorrow=new Date(Date.now()+86400000*3).toISOString().slice(0,10);
    await form.locator('input[name="pickup"]').fill("Test");
    await form.locator('input[name="dropoff"]').fill("Test");
    await form.locator('input[name="date"]').fill(tomorrow);
    assert.equal(await form.evaluate(el=>el.checkValidity()),true,"completed form should validate");
    await form.locator("button[type=submit]").click();
    await panel.locator(".trf-results").getByText(/bağlı değil/i).waitFor({state:"visible"});
   } else if(id==="tours") {
    // CHANGED on purpose (#1221 / #1412): Tours is a connected service now (search + booking, tour-search-ui.e2e.mjs covers it), so the legacy "not connected" flow below no longer applies to it.
    // The tab holds two forms (search and the filter bar); the search form is picked by its test id. Kept from the old test: enough inputs, no hard-coded filter selects.
    assert.ok(await panel.getByTestId("tour-search").locator("input").count()>=3);
    assert.equal(await panel.locator(".compact-product-filters select").count(),0);
   } else {
    // CHANGED on purpose (selector only, UI-TOUR-1 part 1): the Tours tab now also holds the disabled tour-filters form, so the search form is picked by its class
    const form=panel.locator("form.compact-product-form");
    assert.ok(await form.locator("input").count()>=3);
    // #730: no hard-coded filter selects for products without a service behind them; only the honest "not connected" state.
    assert.equal(await panel.locator(".compact-product-filters select").count(),0);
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
