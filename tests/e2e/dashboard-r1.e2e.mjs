// DASH-R1 (#732): every dashboard number opens the list behind it; blocks without data are not drawn; 4 languages, RTL, 390 px.
import assert from "node:assert/strict";
import { stat } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const web = fileURLToPath(new URL("../../web", import.meta.url));
const origin = "http://dashboard-r1.test";
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const created = (daysAgo) => new Date(Date.now() - daysAgo * 864e5).toISOString();
const row = (no, status, checkIn, eur, extra = {}) => ({ booking_no: no, status, check_in: checkIn, check_out: checkIn, created_at: created(2), total: String(eur), currency: "EUR", total_eur: String(eur), hotel_name: "Hotel A", buyer: "Agency A", ...extra });
const rows = [row("B1", "approved", day(0), 100), row("B2", "approved", day(1), 200, { hotel_name: "Hotel B" }), row("B3", "pending", day(2), 50), row("B4", "awaiting_credit_approval", day(3), 70), row("B5", "approved", day(-3), 400, { currency: "USD" })];
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function open(t, { role = "system_admin", language = "en", width = 1440, atlas = true, totals, modules = { reservations: true, reports: true } } = {}) {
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
      const snapshot = totals ?? serverTotals;
      if (q.get("compare") === "1") return route.fulfill({ json: snapshot ? { current: { items: pick(q.get("from"), q.get("to")), totals: snapshot.current }, previous: { items: [], totals: snapshot.previous }, delta: snapshot.delta }
        : { current: { items: pick(q.get("from"), q.get("to")), totals: {} }, previous: { items: [], totals: {} }, delta: {} } });
      return route.fulfill({ json: { items: pick(q.get("from"), q.get("to")), totals: {} } });
    }
    if (pathname === "/api/backoffice/bookings" || pathname === "/api/agency/bookings") return route.fulfill({ json: { items: pick(q.get("from"), q.get("to")).map((r) => ({ id: r.booking_no, ...r })) } });
    if (pathname.startsWith("/api/")) return route.fulfill({ json: { items: [] } });
    const file = resolve(web, pathname === "/" ? "index.html" : "." + pathname);
    if (!file.startsWith(web + sep) || !(await stat(file).catch(() => null))?.isFile()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ path: file });
  });
  await page.goto(origin + "/?page=dashboard");
  await page.getByTestId("dashboard").waitFor();
  return { page, requests };
}
const bookingRequest = (page) => page.waitForRequest((r) => new URL(r.url()).pathname === "/api/backoffice/bookings");

let serverTotals = null; // #807 REJ-FIX: set by one test to send real server totals
const dashboardWidths=[390,768,1366,1440,1920];
const dashboardLanguages=["en","tr","ar","ru"];
const requiredDashboardTiles=[
  "dash-need-pending","dash-need-credit","dash-arrive-today","dash-arrive-tomorrow","dash-arrive-week","dash-sales-open",
];
for (const language of dashboardLanguages) for (const width of dashboardWidths) {
  test(`S1-372 / UI-1601-a/b: header and all six dashboard tiles fit in ${language} at ${width}px`, async (t) => {
    const totals={current:{bookings:9,countedBookings:7,totalEur:"1234.00",missingRate:0},
      previous:{totalEur:"1000.00"},delta:{totalEur:"234.00"}};
    const {page}=await open(t,{width,language,totals});
    for(const id of requiredDashboardTiles) {
      const tile=page.getByTestId(id);
      await tile.waitFor({ state:"visible" });
      await tile.locator(".dash-tile-label").waitFor({ state:"visible" });
      await tile.locator(".dash-tile-count").waitFor({ state:"visible" });
      if(id.startsWith("dash-need-")||id==="dash-sales-open")
        await tile.locator(".dash-tile-hint").waitFor({ state:"visible" });
    }
    await page.getByTestId("dash-delta").waitFor({ state:"visible" });
    const layout=await page.evaluate(ids=>{
      const bounds=el=>el?.getBoundingClientRect();
      const real=box=>box&&box.width>0&&box.height>0;
      const visible=element=>element&&real(bounds(element))&&!element.hidden&&getComputedStyle(element).visibility!=="hidden";
      const overlaps=(a,b)=>real(a)&&real(b)&&a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
      const appHeader=document.querySelector("#appHeader");
      const header=bounds(appHeader), waveEl=appHeader?.querySelector(".b4b-header-wave"), wave=bounds(waveEl);
      const logoEl=appHeader?.querySelector(".logo-link"), logo=bounds(logoEl);
      const controls=[...(appHeader?.querySelectorAll("button,select")??[])].filter(visible).map(bounds);
      const violations=[];
      for(const id of ids){
        const tile=document.querySelector('[data-testid="'+id+'"]'), box=bounds(tile);
        if(!visible(tile)){ violations.push(id+": invisible tile");continue; }
        if(box.left<0||box.right>innerWidth)violations.push(id+": tile outside viewport");
        const text=[...(tile?.children??[])].filter(child=>child.textContent.trim());
        for(const child of text)if(!visible(child))violations.push(id+": invisible tile text");
        const frames=text.map(bounds);
        for(let i=0;i<frames.length;i++){
          const c=frames[i];
          if(c.top<box.top||c.bottom>box.bottom||c.left<box.left||c.right>box.right)violations.push(id+": text outside tile");
          if(frames.slice(i+1).some(other=>overlaps(c,other)))violations.push(id+": overlapping text");
        }
      }
      const sales=bounds(document.querySelector('[data-testid="dash-sales-open"]'));
      const delta=bounds(document.querySelector('[data-testid="dash-delta"]'));
      return {violations,lang:document.documentElement.lang,dir:document.documentElement.dir,
        headerVisible:real(header)&&header.left>=0&&header.right<=innerWidth,
        logoVisible:visible(logoEl),
        waveVisible:visible(waveEl)&&getComputedStyle(waveEl).backgroundImage.includes("header-waves.svg"),
        waveOverlaps:overlaps(wave,logo)||controls.some(control=>overlaps(control,wave)),
        deltaOverlaps:overlaps(sales,delta),scrollWidth:document.documentElement.scrollWidth};
    },requiredDashboardTiles);
    assert.equal(layout.lang,language);
    assert.equal(layout.dir,language==="ar"?"rtl":"ltr");
    assert.equal(layout.headerVisible,true,"header stays fully within the viewport");
    assert.equal(layout.logoVisible,true,"header logo stays visible");
    assert.equal(layout.waveVisible,true,"the corporate wave is present and visible");
    assert.equal(layout.waveOverlaps,false,"the wave must not reach the logo or visible controls");
    assert.equal(layout.deltaOverlaps,false,"the sales comparison does not intersect the total tile");
    assert.ok(layout.scrollWidth<=width,"page has no horizontal overflow");
    assert.deepEqual(layout.violations,[],"all expected tiles and their text are visible, contained and non-overlapping");
  });
}

test("needs-action numbers show count and oldest age and open the filtered list", async (t) => {
  const { page } = await open(t);
  const pending = page.getByTestId("dash-need-pending");
  await pending.getByText("Oldest: 2 d").waitFor();
  assert.equal(await pending.locator(".dash-tile-count").textContent(), "1");
  const [request] = await Promise.all([bookingRequest(page), pending.click()]);
  assert.equal(new URL(request.url()).searchParams.get("status"), "pending");
  await page.goBack();
  const credit = page.getByTestId("dash-need-credit");
  await credit.getByText("Oldest: 2 d").waitFor();
  const [second] = await Promise.all([bookingRequest(page), credit.click()]);
  assert.equal(new URL(second.url()).searchParams.get("status"), "awaiting_credit_approval");
});

test("arrivals count approved check-ins today, tomorrow and in 7 days, each opening its dated list", async (t) => {
  const { page } = await open(t);
  const counts = async (id) => page.getByTestId(id).locator(".dash-tile-count").textContent();
  await page.getByTestId("dash-arrive-week").locator(".dash-tile-count").getByText("2").waitFor();
  assert.equal(await counts("dash-arrive-today"), "1");
  assert.equal(await counts("dash-arrive-tomorrow"), "1");
  const [request] = await Promise.all([bookingRequest(page), page.getByTestId("dash-arrive-tomorrow").click()]);
  const q = new URL(request.url()).searchParams;
  assert.deepEqual([q.get("status"), q.get("from"), q.get("to")], ["approved", day(1), day(1)]);
});

test("sales: per-currency totals, chart with a data table fallback, previous period, top tables, presets change the range", async (t) => {
  const { page, requests } = await open(t);
  const block = page.getByTestId("dash-sales-block");
  await block.getByText("Total in EUR").waitFor();
  assert.ok(await block.locator("svg.dash-chart[role=img]").count());
  assert.ok(await block.locator(".dash-line-previous").count(), "previous period is a dashed line, not hue alone");
  assert.equal(await block.getByRole("list", { name: "By currency" }).locator("li").count(), 2);
  await block.getByText("Show data table").click();
  assert.ok(await block.locator("details table tbody tr").count());
  assert.ok(await page.getByTestId("dash-top-hotels").locator("tbody tr").count());
  assert.ok(await page.getByTestId("dash-top-agencies").locator("tbody tr").count());
  const before = requests.length;
  await page.getByTestId("dash-preset-last7").click();
  await page.waitForFunction(() => document.querySelector('[data-testid="dash-preset-last7"]').getAttribute("aria-pressed") === "true");
  const compare = requests.slice(before).find((u) => u.pathname === "/api/reports/sales" && u.searchParams.get("compare") === "1");
  assert.ok(compare, "choosing 7 days requests that period");
  const days = (new Date(compare.searchParams.get("to")) - new Date(compare.searchParams.get("from"))) / 864e5 + 1;
  assert.equal(days, 7);
});

// #807 REJ-FIX: the EUR total, the counted bookings and the change are the SERVER's totals; rows without an EUR rate are named, not silently dropped
test("sales: EUR total, count and change come from the server totals; a missing EUR rate is named", async (t) => {
  serverTotals = { current: { bookings: 9, countedBookings: 7, totalEur: "1234.00", missingRate: 2 }, previous: { totalEur: "1000.00" }, delta: { totalEur: "234.00" } };
  try {
    const { page } = await open(t);
    const block = page.getByTestId("dash-sales-block");
    await block.getByText("Total in EUR").waitFor();
    const tile = await page.getByTestId("dash-sales-open").innerText();
    assert.match(tile, /1,234|1\.234|1 234/, "the server's EUR total"); assert.match(tile, /\b7\b/, "the server's counted bookings");
    assert.match(await page.getByTestId("dash-delta").innerText(), /\+.*234/, "the server's change");
    assert.match(await page.getByTestId("dash-missing-rate").innerText(), /\b2\b/);
  } finally { serverTotals = null; }
});

test("blocks without data are not drawn, the ATLAS teaser follows ATLAS, quick actions follow the role", async (t) => {
  const { page } = await open(t);
  const text = await page.getByTestId("dashboard").innerText();
  for (const word of ["Payment deadline", "Problem", "Credit limit", "AI cost", "Lost demand"]) assert.ok(!text.includes(word), word + " has no data and is not shown");
  await page.getByTestId("dash-atlas-open").waitFor();
  assert.ok(await page.getByTestId("dash-quick-search").isVisible());
  const dmc = await open(t, { role: "master_agency", atlas: false, modules: {} });
  assert.equal(await dmc.page.getByTestId("dash-atlas").count(), 0);
  // #894 review 4: the teaser follows ATLAS availability, not the role: a system_admin whose ATLAS is off gets no card either
  const off = await open(t, { role: "system_admin", atlas: false });
  await off.page.getByTestId("dash-quick-search").waitFor();
  assert.equal(await off.page.getByTestId("dash-atlas").count(), 0);
  // a shortcut exists only for a route the same user can open from the menu
  const shown = await dmc.page.locator('[data-testid^="dash-quick-"]').evaluateAll((nodes) => nodes.map((n) => n.dataset.testid.replace("dash-quick-", "")));
  for (const route of ["search", "hotels", "finance"]) {
    const inMenu = await dmc.page.getByTestId("nav-" + route).count();
    assert.equal(shown.includes(route), inMenu > 0, route + ": shortcut matches the menu");
  }
});

test("empty state says nothing is waiting", async (t) => {
  const { page } = await open(t);
  rows.length = 0;
  await page.reload();
  await page.getByTestId("dash-need-pending").getByText("Nothing waiting.").waitFor();
  await page.getByTestId("dash-sales-block").getByText("No sales in this period.").waitFor();
  rows.push(row("B1", "approved", day(0), 100));
});

for (const [language, dir, word] of [["tr", "ltr", "İşlem bekleyenler"], ["ar", "rtl", "بانتظار الإجراء"], ["ru", "ltr", "Требуют действия"]]) {
  test("dashboard in " + language + ": translated, no raw keys, chart stays left to right, 390 px has no sideways scroll", async (t) => {
    const { page } = await open(t, { language, width: 390 });
    await page.getByText(word).first().waitFor();
    const text = await page.getByTestId("dashboard").innerText();
    assert.ok(!/\bdash\.[a-z]/i.test(text), "no raw dash.* keys: " + text.slice(0, 80));
    assert.equal(await page.evaluate(() => document.documentElement.dir), dir);
    assert.equal(await page.locator("svg.dash-chart").first().evaluate((n) => getComputedStyle(n).direction), "ltr");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "no horizontal page scroll at 390 px");
  });
}
