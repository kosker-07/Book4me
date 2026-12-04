// DASH-R1 (#732): every dashboard number opens the list behind it; blocks without data are not drawn; 4 languages, RTL, 390 px.
import assert from "node:assert/strict";
import { stat } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const web = fileURLToPath(new URL("../../web", import.meta.url));
const origin = "http://preview-fix-5.test";
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const created = (daysAgo) => new Date(Date.now() - daysAgo * 864e5).toISOString();
const row = (no, status, checkIn, eur, extra = {}) => ({ booking_no: no, status, check_in: checkIn, check_out: checkIn, created_at: created(2), total: String(eur), currency: "EUR", total_eur: String(eur), hotel_name: "Hotel A", buyer: "Agency A", ...extra });
const rows = [row("B1", "approved", day(0), 100), row("B2", "approved", day(1), 200, { hotel_name: "Hotel B" }), row("B3", "pending", day(2), 50), row("B4", "awaiting_credit_approval", day(3), 70), row("B5", "approved", day(-3), 400, { currency: "USD" })];
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function open(t, { role = "system_admin", language = "en", width = 1440, atlas = true, modules = { reservations: true, reports: true }, screen = "markets", theme = "light" } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, locale: language });
  await context.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const requests = [];
  page.on("request", (r) => { const u = new URL(r.url()); if (u.pathname.startsWith("/api/")) requests.push(u); });
  await page.route(origin + "/**", async (route) => {
    const url = new URL(route.request().url());
    const { pathname, searchParams: q } = url;
    if (pathname === "/api/auth/session") return route.fulfill({ json: { authenticated: true, userId: "u", role, language } });
    if (pathname === "/api/dmc/permissions") return route.fulfill({ json: { modules } });
    if (pathname === "/api/ai/agents") return route.fulfill({ json: { configured: true, items: atlas ? [{ id: "owner-assistant", enabled: true }] : [] } });
    const pick = (from, to) => rows.filter((r) => (!q.get("status") || r.status === q.get("status")) && (!from || r.check_in >= from) && (!to || r.check_in <= to));
    if (pathname === "/api/reports/sales") {
      if (q.get("compare") === "1") return route.fulfill({ json: serverTotals ? { current: { items: pick(q.get("from"), q.get("to")), totals: serverTotals.current }, previous: { items: [], totals: serverTotals.previous }, delta: serverTotals.delta }
        : { current: { items: pick(q.get("from"), q.get("to")), totals: {} }, previous: { items: [], totals: {} }, delta: {} } });
      return route.fulfill({ json: { items: pick(q.get("from"), q.get("to")), totals: {} } });
    }
    if (pathname === "/api/backoffice/bookings" || pathname === "/api/agency/bookings") return route.fulfill({ json: { items: pick(q.get("from"), q.get("to")).map((r) => ({ id: r.booking_no, ...r })) } });
    if (pathname === "/api/admin/market-groups" && route.request().method() === "GET") return route.fulfill({json:{items:[{id:"g1",name:"Existing market",countries:[]}]}});
    if (pathname === "/api/admin/hotels/h1") return route.fulfill({json:{id:"h1",name:"Test hotel",status:"active",rooms:[],ratePlans:[],publications:[]}});
    if (pathname === "/api/admin/hotels/h1/contracts") return route.fulfill({json:{items:[{id:"c1",name:"Test contract",status:"active",currency:"EUR"}]}});
    if (pathname.startsWith("/api/")) return route.fulfill({ json: { items: [] } });
    const file = resolve(web, pathname === "/" ? "index.html" : "." + pathname);
    if (!file.startsWith(web + sep) || !(await stat(file).catch(() => null))?.isFile()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ path: file });
  });
  await page.goto(origin + "/?page=" + screen);
  await page.evaluate(theme => document.documentElement.dataset.theme = theme, theme);
  return { page, requests };
}

let serverTotals = null;
for (const language of ["tr","en","ar","ru"]) {
  test("S1-371 market selection sends ISO arrays, "+language, async t => {
    const {page} = await open(t,{language});
    const forms=page.locator("form").filter({has:page.locator('input[type=hidden][name=countries]')});
    await forms.nth(1).waitFor();
    assert.equal(await forms.count(),2);
    for (const [index,method,path] of [[0,"PUT","/api/admin/market-groups/g1/countries"],[1,"POST","/api/admin/market-groups"]]) {
      const form=forms.nth(index);
      assert.equal(await form.locator('input[name=countries]:not([type=hidden])').count(),0);
      const select=form.locator(".country-picker select");
      await select.selectOption("DE");
      await select.selectOption("TR");
      assert.equal(await form.locator(".country-picker button").count(),2);
      await form.locator(".country-picker button").first().click();
      assert.equal(await form.locator(".country-picker button").count(),1);
      await select.selectOption("DE");
      if(method==="POST"){await form.locator('[name=code]').fill("TEST");await form.locator('[name=name]').fill("Test market");}
      const [request]=await Promise.all([page.waitForRequest(r=>new URL(r.url()).pathname===path&&r.method()===method),form.locator('button[type=submit]').click()]);
      assert.deepEqual(request.postDataJSON().countries.sort(),["DE","TR"]);
      await page.waitForResponse(r=>new URL(r.url()).pathname==="/api/admin/market-groups"&&r.request().method()==="GET").catch(async()=>{await forms.nth(1).waitFor();});
    }
  });
}
for(const theme of ["light","dark"]){
  test("S1.34 shared contract status chip contrast "+theme,async t=>{
    const {page}=await open(t,{theme,screen:"hotel-detail&id=h1"});
    const badge=page.getByTestId("contract-row-c1").locator(".chip-ok");
    await badge.waitFor();
    assert.match(await badge.innerText(), /Aktif|Active/);
    const contrast=await badge.evaluate(badge=>{
      const css=getComputedStyle(badge);
      const rgb=s=>s.match(/[\d.]+/g).map(Number);
      const fg=rgb(css.color),bg=rgb(css.backgroundColor);
      if(fg.length!==3||bg.length!==3)throw Error("Expected opaque status colors");
      const lum=c=>c.slice(0,3).map(v=>v/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[0.2126,0.7152,0.0722][i],0);
      const a=lum(fg),b=lum(bg);return (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);
    });
    assert.ok(contrast>=4.5,"status contrast "+contrast);
  });
}
