// UI-INV-1 (#1185): hotel detail tabs "Allotment & price", "Stop-sale", "SPO / EB". API mocked, both roles (operator, DMC).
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
    if (pathname === "/api/admin/hotels/" + HOTEL) return J({ id: HOTEL, name: "Test Hotel", location: "Antalya", status: "active", rooms: [{ id: ROOM, name: "Standard", max_adults: 2, max_children: 1 }, { id: ROOM2, name: "Suite (Sea View, 2+1, Non Refundable)", max_adults: 3, max_children: 1 }], ratePlans: [{ id: PLAN, room_id: ROOM, board_name: "BB", currency: "EUR", active: true }], publications: [] });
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
  for (const role of ["system_admin", "master_agency"]) {
    const { page, calls } = await open(context, role, { stopSales: true });
    // calendar tab: price, allotment, sold, left in the cell; bulk edit goes to the API; the API message is shown for a refused allotment
    const cell = page.getByTestId("inv-cell-" + ym + "-10");
    // CHANGED on purpose (UI-INV-2 #1543, owner 29 Nov: "small day cells: price · allotment · left"): the sold count moved from the cell into its tooltip
    await expect(cell).toContainText("120"); await expect(cell).toHaveAttribute("title", /Sold 2/); await expect(cell).toContainText("Left 3");
    await expect(page.getByTestId("inv-release")).toBeDisabled(); await expect(page.getByTestId("inv-minstay")).toBeDisabled(); await expect(page.getByTestId("inv-not-carried")).toBeVisible(); await expect(page.getByTestId("inventory")).not.toContainText(/#\d{3,}/); // S1-371 (#1577 step 4): the muted fields say "coming soon", no task number
    await cell.click(); await expect(page.getByTestId("inv-from")).toHaveValue(ym + "-10");
    await page.getByTestId("inv-price").fill("150"); await page.getByTestId("inv-allot").fill("1"); await page.getByTestId("inv-save").click();
    await expect(page.locator("body")).toContainText("cannot be lower than the nights already reserved");
    await page.getByTestId("inv-allot").fill("8"); await page.getByTestId("inv-save").click();
    await expect(page.getByTestId("inv-cell-" + ym + "-10")).toContainText("150");
    const put = calls.filter((c) => c.method === "PUT").at(-1); expect(put.body).toMatchObject({ dateFrom: ym + "-10", price: 150, allotment: 8 }); expect("release" in put.body || "minStay" in put.body).toBe(false);
    // stop-sale: create for all rooms, list, lift with a confirm step
    await page.getByTestId("inv-tab-stop").click();
    await page.getByTestId("inv-stop-save").click(); // required reason: the browser stops it, nothing is sent
    expect(calls.filter((c) => c.path.endsWith("/stop-sales")).length).toBe(0);
    await page.getByTestId("inv-stop-reason").fill("Renovation"); await page.getByTestId("inv-stop-save").click();
    await expect(page.getByTestId("inv-stop-ss1")).toContainText("Renovation");
    // #1577 step 3c: the toast after "Close these nights" is the stop-sale text, never the campaign one
    await expect(page.locator("#toast")).toContainText("Stop-sale created."); await expect(page.locator("#toast")).not.toContainText("Offer created");
    expect(calls.find((c) => c.path.endsWith("/stop-sales")).body.roomId).toBeNull();
    await page.getByTestId("inv-stop-all").uncheck(); await page.getByTestId("inv-stop-room-" + ROOM2).check();
    await page.getByTestId("inv-stop-reason").fill("Pipe leak"); await page.getByTestId("inv-stop-save").click();
    await expect(page.getByTestId("inv-stop-ss2")).toContainText("Suite");
    // #1577 step 3a (S1-381): only the room type is shown; the full contract text is on hover
    await expect(page.getByTestId("inv-stop-ss2")).not.toContainText("Sea View");
    const roomLbl = page.getByTestId("inv-stop-room-" + ROOM2).locator("xpath=following-sibling::span");
    await expect(roomLbl).toHaveText("Suite"); await expect(roomLbl).toHaveAttribute("title", "Suite (Sea View, 2+1, Non Refundable)");
    await page.getByTestId("inv-stop-lift-ss1").click(); await page.getByTestId("inv-stop-confirm-ss1").click();
    await expect(page.getByTestId("inv-stop-ss1")).toHaveCount(0); expect(calls.some((c) => c.method === "DELETE")).toBe(true);
    // SPO / EB: create, list, toggle passive (the "after #863" note is gone: #863 is merged)
    await page.getByTestId("inv-tab-spo").click();
    await page.getByTestId("inv-spo-pct").fill("12"); await page.getByTestId("inv-spo-save").click();
    await expect(page.getByTestId("inv-spo-so1")).toContainText("12%");
    const post = calls.find((c) => c.path.endsWith("/special-offers")).body; expect(post).toMatchObject({ pct: 12, active: true }); expect(post.roomIds.sort()).toEqual([ROOM, ROOM2].sort()); expect("amount" in post || "combinable" in post).toBe(false);
    await expect(page.getByTestId("inv-spo-amount")).toBeDisabled(); await expect(page.getByTestId("inv-spo-combinable")).toBeDisabled();
    await page.getByTestId("inv-spo-toggle-so1").click(); await expect(page.getByTestId("inv-spo-so1")).toContainText("passive");
    await expect(page.getByTestId("inv-spo-863")).toHaveCount(0); // CHANGED on purpose (lead, 27 Nov): #863 is merged (d070ec1d), so the "applies in search after #863" note is gone for every role
    await page.close();
  }
  // stop-sale API not on the build yet: the tab says so and stays muted
  { const { page } = await open(context, "system_admin", { stopSales: false }); await page.getByTestId("inv-tab-stop").click(); await expect(page.getByTestId("inv-stop-muted")).toContainText("not connected yet"); await page.close(); }
  // a hotel of someone else is a 404 (the server decides): the page shows an error, not the tabs
  { const page = await context.newPage(); const profile = { id: "u", userId: "u", role: "master_agency", agencyId: "dmc1", language: "en" };
    await page.route("**/api/**", (route) => { const { pathname } = new URL(route.request().url()); if (pathname === "/api/auth/session") return route.fulfill({ json: { ...profile, authenticated: true } }); if (pathname === "/api/me") return route.fulfill({ json: profile }); if (pathname.includes(FOREIGN)) return route.fulfill({ status: 404, json: { error: "NOT_FOUND" } }); return route.fulfill({ json: { items: [] } }); });
    await page.goto(origin + "/?page=hotel-detail&id=" + FOREIGN); await page.waitForTimeout(1500); await expect(page.getByTestId("inventory")).toHaveCount(0); await page.close(); }
  await context.close();
  // four languages and the phone: no raw keys, the calendar scrolls inside its box, the page does not
  for (const [language, width] of [["tr", 1440], ["ar", 1440], ["ru", 1440], ["en", 390]]) {
    const ctx = await browser.newContext({ viewport: { width, height: 844 }, locale: language });
    await ctx.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
    const { page } = await open(ctx, "system_admin");
    for (const tab of ["calendar", "stop", "spo"]) { await page.getByTestId("inv-tab-" + tab).click(); await page.waitForTimeout(250); await expect(page.getByTestId("inventory")).not.toContainText(/\binv\.[a-zA-Z]/); }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), language + " " + width).toBe(true);
    // CHANGED on purpose (UI-INV-2 #1543, owner 29 Nov "compact calendar"): the month used to scroll sideways inside its box at 390 px; the compact month now fits the phone width
    if (width === 390) { await page.getByTestId("inv-tab-calendar").click(); const m = await page.getByTestId("inv-calendar-scroll").evaluate((e) => [e.scrollWidth, e.clientWidth]); expect(m[0]).toBeLessThanOrEqual(m[1] + 1); }
    await ctx.close();
  }
  // #1589 (owner 29 Nov 22:00, S1-349 / S1-344): a range is click + click on every tab; the stop-sale range is ONE stop-sale, not its two end days
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US" });
    await ctx.addInitScript(() => { try { localStorage.setItem("bed4book.language", "en"); localStorage.setItem("b4b-lang", "en"); } catch {} });
    const { page, calls } = await open(ctx, "system_admin", { stopSales: true });
    // allotment tab: first click = start, second click = end
    await page.getByTestId("inv-cell-" + ym + "-05").click(); await page.getByTestId("inv-cell-" + ym + "-08").click();
    await expect(page.getByTestId("inv-from")).toHaveValue(ym + "-05"); await expect(page.getByTestId("inv-to")).toHaveValue(ym + "-08");
    // stop-sale: the date pair opens ONE calendar in range mode
    await page.getByTestId("inv-tab-stop").click();
    await page.getByTestId("inv-stop-from").click();
    await expect(page.getByTestId("day-picker")).toHaveCount(1); await expect(page.getByTestId("day-picker")).toHaveAttribute("data-mode", "range");
    await page.keyboard.press("Escape");
    // click 18, click 30: From 18, To 30, the days between are marked before saving, ONE POST, all 13 days show Stop
    await page.getByTestId("inv-stop-cell-" + ym + "-18").click(); await page.getByTestId("inv-stop-cell-" + ym + "-30").click();
    await expect(page.getByTestId("inv-stop-from")).toHaveValue(ym + "-18"); await expect(page.getByTestId("inv-stop-to")).toHaveValue(ym + "-30");
    await expect(page.getByTestId("inv-stop-cell-" + ym + "-24")).toHaveClass(/is-picked/);
    const before = calls.filter((c) => c.path.endsWith("/stop-sales")).length;
    await page.getByTestId("inv-stop-reason").fill("Renovation"); await page.getByTestId("inv-stop-save").click();
    await expect.poll(() => calls.filter((c) => c.path.endsWith("/stop-sales")).length).toBe(before + 1);
    const post = calls.filter((c) => c.path.endsWith("/stop-sales")).pop().body;
    expect(post.fromDate).toBe(ym + "-18"); expect(post.toDate).toBe(ym + "-30");
    for (let d = 18; d <= 30; d++) await expect(page.getByTestId("inv-stop-cell-" + ym + "-" + String(d).padStart(2, "0"))).toHaveClass(/is-stop/);
    // SPO / EB: the same click + click sets the stay window
    await page.getByTestId("inv-tab-spo").click();
    await page.getByTestId("inv-spo-cell-" + ym + "-20").click(); await page.getByTestId("inv-spo-cell-" + ym + "-22").click();
    await expect(page.getByTestId("inv-spo-stay-from")).toHaveValue(ym + "-20"); await expect(page.getByTestId("inv-spo-stay-to")).toHaveValue(ym + "-22");
    await ctx.close();
  }
  console.log("ok - inventory tabs: calendar, stop-sale, SPO/EB, both roles, 4 languages, 390 px");
} finally { await browser?.close(); server.close(); }
