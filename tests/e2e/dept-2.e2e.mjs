// UI-DEPT-2 (#1207): Product holds everything about the hotel (and opens the right inventory tab), proposals are gone, DMC finance / management additions,
// day-first dates in every language, filter panels of the Transfer and Turlar search tabs. API mocked.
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
const ROOM = "11111111-1111-4111-8111-111111111111", PLAN = "33333333-3333-4333-8333-333333333333", HOTEL = "44444444-4444-4444-8444-444444444444";
const offers = [
  { quoteId: "t1", from: "AYT", to: "Belek", vehicleType: "Sedan", capacity: 3, serviceClass: "private", total: "40.00", currency: "EUR", cancellationType: "cancellable" },
  { quoteId: "t2", from: "AYT", to: "Belek", vehicleType: "Minibus", capacity: 8, serviceClass: "shared", total: "15.00", currency: "EUR", cancellationType: "no_show" },
  { quoteId: "t3", from: "AYT", to: "Belek", vehicleType: "Sedan", capacity: 3, serviceClass: "vip", total: "95.00", currency: "EUR", cancellationType: "partially_cancellable" },
];
async function open(context, role, route, language = "en") {
  const page = await context.newPage();
  const profile = { id: "u", userId: "u", role, agencyId: role === "master_agency" ? "d1" : role === "sub_agency" ? "a1" : null, language };
  await page.route("**/api/**", async (r) => { const { pathname } = new URL(r.request().url()); const J = (o, s = 200) => r.fulfill({ status: s, json: o });
    if (pathname === "/api/auth/session") return J({ ...profile, authenticated: true }); if (pathname === "/api/me") return J(profile);
    if (pathname === "/api/dmc/permissions") return J({ modules: { hotel: true, reservations: true, finance: true, transfer: true, tour: true, reports: true, crm: false } });
    if (pathname === "/api/admin/hotels") return J({ items: [{ id: HOTEL, name: "Test Hotel", location: "Antalya", status: "active", room_count: 1, rate_plan_count: 1, publication_count: 0 }] });
    if (pathname === "/api/admin/hotels/" + HOTEL) return J({ id: HOTEL, name: "Test Hotel", location: "Antalya", status: "active", rooms: [{ id: ROOM, name: "Standard", max_adults: 2, max_children: 1 }], ratePlans: [{ id: PLAN, room_id: ROOM, board_name: "BB", currency: "EUR", active: true }], publications: [] });
    if (pathname.endsWith("/calendar")) return J({ items: [] }); if (pathname.endsWith("/stop-sales")) return J({ items: [] }); if (pathname.endsWith("/special-offers")) return J({ items: [] });
    if (pathname === "/api/transfer/search") return J({ offers });
    return J({ items: [], totals: {}, modules: {} }); });
  await page.goto(origin + "/?page=" + route); await page.locator("#view").waitFor(); await page.waitForTimeout(500);
  return page;
}
const ids = (page) => page.locator("[data-testid^=department-module-]").evaluateAll((els) => els.map((e) => e.dataset.testid.replace("department-module-", "")));
let browser;
try {
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US" });
  await context.addInitScript(() => { try { localStorage.setItem("bed4book.language", "en"); localStorage.setItem("b4b-lang", "en"); } catch {} });
  // operator Product & Contracts: the whole hotel product, in the lead's order; connected ones open the right inventory tab
  { const page = await open(context, "system_admin", "department-product-contracts");
    const all = await ids(page);
    // the landing lists the connected modules first, then the not connected ones; each group keeps the lead's order
    const wanted = ["hotels", "rooms", "rateplans", "contractimport", "exceptions", "allotment", "stopsale", "spo", "policies", "cancelpolicy", "pricelist", "publish", "transferload", "tourload"];
    // CHANGED on purpose (UI-S130-1 #1541, S1.30 §2): transfer and tour loading moved from Product to Operations; the rest keeps its order
    expect(all.filter((i) => wanted.includes(i))).toEqual(["hotels", "rooms", "rateplans", "contractimport", "allotment", "stopsale", "spo", "cancelpolicy", "publish", "exceptions", "policies", "pricelist"]);
    await expect(page.getByTestId("department-proposals")).toHaveCount(0); // no proposal cards anywhere
    await expect(page.getByTestId("department-module-stopsale").getByRole("button")).toHaveCount(1); await expect(page.getByTestId("department-module-policies").getByRole("button")).toHaveCount(0); // not connected: no dead button
    await page.getByTestId("department-module-stopsale").getByRole("button").click(); await page.getByTestId("hotel-manage-" + HOTEL).click();
    await expect(page.getByTestId("inv-tab-stop")).toHaveAttribute("aria-selected", "true"); // opened on Stop-sale
    await page.goto(origin + "/?page=department-product-contracts"); await page.getByTestId("department-module-spo").getByRole("button").click(); await page.getByTestId("hotel-manage-" + HOTEL).click();
    await expect(page.getByTestId("inv-tab-spo")).toHaveAttribute("aria-selected", "true");
    await page.goto(origin + "/?page=hotels"); await page.getByTestId("hotel-manage-" + HOTEL).click(); await expect(page.getByTestId("inv-tab-calendar")).toHaveAttribute("aria-selected", "true"); // a plain visit still starts on the calendar
    await page.close(); }
  // no proposal cards on any operator department
  for (const d of ["management", "reservations", "finance", "integrations", "reports"]) { const page = await open(context, "system_admin", "department-" + d); await expect(page.getByTestId("department-proposals"), d).toHaveCount(0); await page.close(); }
  // operator Management and Integrations carry the new decisions (muted until their screens exist), module prices connected
  // CHANGED on purpose (UI-S130-1 #1541, S1.30 §2): module prices moved from Management to Finance; it is still a connected card, now on the Finance landing
  { const fin = await open(context, "system_admin", "department-finance"); expect(await ids(fin)).toContain("modprice"); await expect(fin.getByTestId("department-module-modprice").getByRole("button")).toHaveCount(1); await fin.close(); }
  { const page = await open(context, "system_admin", "department-management"); const m = await ids(page); expect(m).not.toContain("modprice"); expect(m).toContain("aipkg"); await expect(page.getByTestId("department-module-aipkg").getByRole("button")).toHaveCount(1); /* CHANGED on purpose (#1200): the panels exist inside the AI Center */ await page.close(); }
  { const page = await open(context, "system_admin", "department-integrations"); expect(await ids(page)).toContain("querylimits"); await page.close(); }
  // DMC: my products like the operator, finance gets sub-agency limits, management gets brand and domain
  // CHANGED on purpose (UI-S130-1 #1541, S1.30 §2 / §3.1): the DMC's transfer and tour loading moved from My Products to Operations
  { const page = await open(context, "master_agency", "department-my-products"); const m = await ids(page); for (const id of ["hotels", "stopsale", "spo", "allotment", "publish"]) expect(m, "my-products " + id).toContain(id); for (const id of ["tourload", "transferload"]) expect(m, "my-products " + id).not.toContain(id); await page.close(); }
  { const page = await open(context, "master_agency", "department-operations"); const m = await ids(page); for (const id of ["tourload", "transferload"]) expect(m, "operations " + id).toContain(id); await page.close(); }
  { const page = await open(context, "master_agency", "department-finance"); expect(await ids(page)).toContain("sublimits"); await page.close(); }
  { const page = await open(context, "master_agency", "department-management"); expect(await ids(page)).toContain("brand"); await expect(page.getByTestId("department-proposals")).toHaveCount(0); await page.close(); }
  // Transfer tab: the filter panel is built from the response and filters the offers
  { const page = await open(context, "sub_agency", "search"); await page.getByRole("tab", { name: "Transfer" }).click();
    await page.getByTestId("trf-pickup").fill("AYT"); await page.getByTestId("trf-dropoff").fill("Belek"); await page.getByTestId("trf-date").fill("2026-12-10"); await page.getByTestId("trf-search-go").click();
    await expect(page.getByTestId("trf-offer")).toHaveCount(3); await expect(page.getByTestId("trf-filter-count")).toContainText("3 of 3");
    await page.getByTestId("trf-filter-class").selectOption("vip"); await expect(page.getByTestId("trf-offer")).toHaveCount(1); await expect(page.getByTestId("trf-filter-count")).toContainText("1 of 3");
    await page.getByTestId("trf-filter-clear").click(); await page.getByTestId("trf-filter-vehicle").selectOption("Sedan"); await expect(page.getByTestId("trf-offer")).toHaveCount(2);
    await page.getByTestId("trf-filter-price").fill("50"); await expect(page.getByTestId("trf-offer")).toHaveCount(1);
    await page.getByTestId("trf-filter-clear").click(); await page.getByTestId("trf-filter-cancel").selectOption("no_show"); await expect(page.getByTestId("trf-offer")).toHaveCount(1);
    await page.getByTestId("trf-filter-price").fill("1"); await expect(page.getByTestId("trf-filter-count")).toContainText("0 of 3");
    // Turlar tab: filter controls shown muted (the tour search names no fields yet)
    await page.getByRole("tab", { name: "Tours" }).click(); await expect(page.getByTestId("tour-filters")).toBeVisible(); await expect(page.getByTestId("tour-filter-duration")).toBeDisabled(); await expect(page.getByTestId("tour-filter-soon")).toBeVisible();
    await page.close(); }
  await context.close();
  // dates: day first in every language, the native value stays ISO
  for (const [language, locale, pattern] of [["tr", "tr-TR", /^\d{2}\.\d{2}\.\d{4}$/], ["en", "en-US", /^\d{2}\/\d{2}\/\d{4}$/], ["ru", "ru-RU", /^\d{2}\.\d{2}\.\d{4}$/], ["ar", "ar", /^\d{2}\/\d{2}\/\d{4}$/]]) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale });
    await ctx.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
    const page = await open(ctx, "system_admin", "hotels", language); await page.getByTestId("hotel-manage-" + HOTEL).click(); await expect(page.getByTestId("inv-from")).toBeVisible();
    const shown = await page.getByTestId("inv-from").evaluate((e) => e.parentElement.dataset.text);
    expect(shown, language + " date label").toMatch(pattern);
    await page.getByTestId("inv-from").fill("2026-12-05"); // the test (and the app) still talk ISO to the native input
    const after = await page.getByTestId("inv-from").evaluate((e) => e.parentElement.dataset.text);
    expect(after, language + " after fill").toMatch(language === "en" || language === "ar" ? /^05\/12\/2026$/ : /^05\.12\.2026$/);
    expect(await page.getByTestId("inv-from").inputValue()).toBe("2026-12-05");
    await ctx.close();
  }
  console.log("ok - department pages: product order and tab routing, no proposals, DMC additions, day-first dates, transfer filters, tour filters muted");
} finally { await browser?.close(); server.close(); }
