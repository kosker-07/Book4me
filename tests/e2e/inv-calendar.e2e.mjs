// UI-INV-2 (#1543, owner 29 Nov): the compact inventory calendar (harness copied from inventory-ui.e2e.mjs). One month fits above the fold at 1440 x 900 with
// the range form; an empty day is empty; click / drag prefills the form; stop-sale days and SPO windows show on the same calendar. Operator and DMC.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { expect } from "playwright/test";

const webRoot = new URL("../../web/", import.meta.url);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, "http://localhost");
  try { const file = new URL(pathname === "/" ? "index.html" : pathname.slice(1), webRoot); if (!file.href.startsWith(webRoot.href)) throw new Error("x");
    response.setHeader("Content-Type", types[file.pathname.slice(file.pathname.lastIndexOf("."))] ?? "application/octet-stream"); response.end(await readFile(file)); }
  catch { response.writeHead(404).end(); }
});
await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
const origin = "http://127.0.0.1:" + server.address().port;

const ROOM = "11111111-1111-4111-8111-111111111111", ROOM2 = "22222222-2222-4222-8222-222222222222", PLAN = "33333333-3333-4333-8333-333333333333";
const HOTEL = "44444444-4444-4444-8444-444444444444", FOREIGN = "99999999-9999-4999-8999-999999999999";
const month = new Date(); const ym = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`;
async function open(context, role, { stopSales = true } = {}) {
  const page = await context.newPage(); const calls = [];
  const profile = { id: "u", userId: "u", role, agencyId: role === "master_agency" ? "dmc1" : null, language: "en" };
  let stops = [], offers = [];
  let days = [{ date: `${ym}-10`, price: "120.00", allotment: 5, reserved: 2 }];
  await page.route("**/api/**", async (route) => {
    const req = route.request(), { pathname } = new URL(req.url()), method = req.method(); const J = (o, s = 200) => route.fulfill({ status: s, json: o });
    const body = req.postData() ? JSON.parse(req.postData()) : undefined; if (method !== "GET") calls.push({ method, path: pathname, body });
    if (pathname === "/api/auth/session") return J({ ...profile, authenticated: true });
    if (pathname === "/api/me") return J(profile);
    if (pathname === "/api/dmc/permissions") return J({ modules: { hotel: true, reservations: true, finance: true } });
    if (pathname === "/api/admin/hotels") return J({ items: [{ id: HOTEL, name: "Test Hotel", location: "Antalya", status: "active", room_count: 2, rate_plan_count: 1, publication_count: 0 }] });
    if (pathname === "/api/admin/hotels/" + FOREIGN) return J({ error: "NOT_FOUND" }, 404);
    if (pathname === "/api/admin/hotels/" + HOTEL) return J({ id: HOTEL, name: "Test Hotel", location: "Antalya", status: "active", rooms: [{ id: ROOM, name: "Standard", max_adults: 2, max_children: 1 }, { id: ROOM2, name: "Suite", max_adults: 3, max_children: 1 }], ratePlans: [{ id: PLAN, room_id: ROOM, board_name: "BB", currency: "EUR", active: true }], publications: [] });
    if (pathname === `/api/admin/rate-plans/${PLAN}/calendar`) {
      if (method === "PUT") { if (body.allotment < 2) return J({ error: "ALLOTMENT_BELOW_RESERVED" }, 409); days = [{ date: body.dateFrom, price: String(body.price), allotment: body.allotment, reserved: 0 }]; return J({ ok: true }); }
      return J({ items: days });
    }
    if (pathname === `/api/admin/hotels/${HOTEL}/stop-sales`) {
      if (!stopSales) return J({ error: "NOT_FOUND" }, 404);
      if (method === "POST") { const row = { id: "ss" + (stops.length + 1), hotelId: HOTEL, roomId: body.roomId, fromDate: body.fromDate, toDate: body.toDate, reason: body.reason }; stops.push(row); return J(row, 201); }
      return J({ items: stops });
    }
    if (pathname.startsWith(`/api/admin/hotels/${HOTEL}/stop-sales/`) && method === "DELETE") { const id = pathname.split("/").pop(); stops = stops.filter((s) => s.id !== id); return J({ ok: true, id }); }
    if (pathname === `/api/admin/hotels/${HOTEL}/special-offers`) {
      if (method === "POST") { const row = { id: "so" + (offers.length + 1), hotelId: HOTEL, ...body }; offers.push(row); return J(row, 201); }
      return J({ items: offers });
    }
    if (pathname.startsWith("/api/admin/special-offers/") && method === "PATCH") { const o = offers.find((x) => pathname.endsWith(x.id)); Object.assign(o, body); return J(o); }
    return J({ items: [] });
  });
  await page.goto(origin + "/?page=hotels");
  await page.getByTestId("hotel-manage-" + HOTEL).click();
  await expect(page.getByTestId("inventory")).toBeVisible();
  return { page, calls };
}
let browser;
try {
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US" });
  await context.addInitScript(() => { try { localStorage.setItem("bed4book.language", "en"); localStorage.setItem("b4b-lang", "en"); } catch {} });
  // #1543 item 3: count the document "mouseup" listeners the page registers
  await context.addInitScript(() => { window.__mouseups = 0; const add = Document.prototype.addEventListener; Document.prototype.addEventListener = function (type, ...rest) { if (type === "mouseup") window.__mouseups++; return add.call(this, type, ...rest); }; });
  for (const role of ["system_admin", "master_agency"]) {
    const { page } = await open(context, role, { stopSales: true });
    await page.getByTestId("inventory").scrollIntoViewIfNeeded();
    // 1. one month and the range form fit in one 900 px screen
    const form = await page.getByTestId("inv-bulk").boundingBox(), grid = await page.getByTestId("inv-calendar-scroll").boundingBox();
    if (!(Math.max(form.y + form.height, grid.y + grid.height) - Math.min(form.y, grid.y) <= 900)) throw new Error(role + ": month + form taller than 900 px (" + Math.round(Math.max(form.y + form.height, grid.y + grid.height) - Math.min(form.y, grid.y)) + ")");
    await expect(page.getByTestId("inv-cell-" + ym + "-11")).toHaveText("11"); // an empty day shows its number only, no "no data" text
    await expect(page.getByTestId("inv-cell-" + ym + "-10")).toContainText("120");
    // 2. drag over days prefills the range
    await page.getByTestId("inv-cell-" + ym + "-03").hover(); await page.mouse.down(); await page.getByTestId("inv-cell-" + ym + "-06").hover(); await page.mouse.up();
    await expect(page.getByTestId("inv-from")).toHaveValue(ym + "-03"); await expect(page.getByTestId("inv-to")).toHaveValue(ym + "-06");
    // 3. stop-sale: the same calendar marks the stopped days (all rooms or the room)
    await page.getByTestId("inv-tab-stop").click();
    await page.getByTestId("inv-stop-cell-" + ym + "-12").click(); await expect(page.getByTestId("inv-stop-from")).toHaveValue(ym + "-12");
    await page.getByTestId("inv-stop-to").fill(ym + "-13"); await page.getByTestId("inv-stop-reason").fill("Renovation"); await page.getByTestId("inv-stop-save").click();
    await expect(page.getByTestId("inv-stop-cell-" + ym + "-13")).toHaveClass(/is-stop/);
    await expect(page.getByTestId("inv-stop-cell-" + ym + "-14")).not.toHaveClass(/is-stop/);
    // 4. SPO / EB: booking (sale) and stay windows as bands; drag prefills the stay window
    await page.getByTestId("inv-tab-spo").click();
    await page.getByTestId("inv-spo-cell-" + ym + "-20").hover(); await page.mouse.down(); await page.getByTestId("inv-spo-cell-" + ym + "-22").hover(); await page.mouse.up();
    await expect(page.getByTestId("inv-spo-stay-from")).toHaveValue(ym + "-20"); await expect(page.getByTestId("inv-spo-stay-to")).toHaveValue(ym + "-22");
    await page.getByTestId("inv-spo-pct").fill("10"); await page.getByTestId("inv-spo-save").click();
    await expect(page.getByTestId("inv-spo-cell-" + ym + "-21")).toHaveClass(/is-stay/);
    // #1577 step 3c: the campaign toast of the SPO tab does not stay on the Stop-sale tab
    await page.getByTestId("inv-tab-stop").click(); await expect(page.locator("#toast")).not.toContainText("Offer created");
    // #1577 step 3b (S1-382), at 1440: on each of the three tabs the calendar is <= 50 % of the content width, beside the form, and no cell text is cut
    for (const [tab, prefix] of [["inv-tab-calendar", "inv-calendar"], ["inv-tab-stop", "inv-stop"], ["inv-tab-spo", "inv-spo"]]) {
      if (await page.getByTestId(tab).count()) await page.getByTestId(tab).click();
      await page.locator(".inv-cal .inv-scroll:visible").first().waitFor(); // the tab draws its calendar after the click: measure the shown one
      const m = await page.evaluate((pre) => {
        const view = document.querySelector("#view").getBoundingClientRect().width;
        const shown = (el) => el && el.offsetParent !== null;
        const byId = document.querySelector(`[data-testid="${pre}-scroll"]`);
        const scroll = shown(byId) ? byId : [...document.querySelectorAll(".inv-cal .inv-scroll")].find(shown);
        const cal = scroll.closest(".inv-cal").getBoundingClientRect();
        const cut = [...scroll.querySelectorAll(".inv-cell, .inv-cell span")].filter((c) => c.offsetParent && c.scrollWidth > c.clientWidth + 1).map((c) => c.textContent.slice(0, 30));
        return { ratio: cal.width / view, cut };
      }, prefix);
      if (m.ratio > 0.5 || m.ratio < 0.3) throw new Error(`${role} ${tab}: calendar is ${Math.round(m.ratio * 100)} % of the content (30-50 %: shown, at most half)`);
      if (m.cut.length) throw new Error(`${role} ${tab}: cut cell text: ${m.cut.slice(0, 3).join(" | ")}`);
    }
    // #1543 item 3: switching tabs re-renders the calendars, but the document mouseup listener is registered once for the module
    for (const tab of ["inv-tab-stop", "inv-tab-spo", "inv-tab-stop", "inv-tab-spo"]) await page.getByTestId(tab).click();
    const mouseups = await page.evaluate(() => window.__mouseups); if (mouseups > 1) throw new Error(role + ": " + mouseups + " document mouseup listeners after re-renders");
    await page.close();
  }
  console.log("ok - UI-INV-2 compact calendar: month + form in 900 px, empty day empty, drag range, stop-sale marks, SPO bands, operator + DMC");
} finally {
  await browser?.close(); server.close();
}
