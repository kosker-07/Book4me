// UI-TRF-2 (#906): transfer operations panel. API mocked with the shapes of feature/trf-sale-1 (transfer-ops-routes).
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

const calls = [];
async function open(browser, { role = "master_agency", language = "en", width = 1440, path = "dashboard", timezoneId } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, locale: language, ...(timezoneId ? { timezoneId } : {}) });
  await context.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
  const page = await context.newPage();
  const profile = { id: "u", userId: "u", role, agencyId: role === "master_agency" ? "a1" : null, language };
  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    const req = route.request(); if (req.method() !== "GET") calls.push({ method: req.method(), pathname, key: req.headers()["idempotency-key"], body: req.postData() && !req.postData().startsWith("PK") ? (() => { try { return JSON.parse(req.postData()); } catch { return null; } })() : null });
    const J = (o) => route.fulfill({ json: o });
    if (pathname === "/api/transfer-ops/vehicles" && req.method() === "GET") return J({ items: [{ id: "v1", plate: "07 ABC 123", vehicleType: "Minibus", capacity: 8, active: true }, { id: "v2", plate: "07 XYZ 1", vehicleType: "Sedan", capacity: 3, active: true }] });
    if (pathname === "/api/transfer-ops/crew" && req.method() === "GET") return J({ items: [{ id: "d1", role: "driver", name: "Ali", phone: "1", active: true }, { id: "g1", role: "greeter", name: "Ayse", phone: "2", active: true }] });
    if (pathname === "/api/transfer-ops/pickup-times" && req.method() === "GET") return J({ items: [{ airport: "AYT", region: "BELEK", minutesBefore: 90 }] });
    if (pathname === "/api/transfer-ops/board") return J({ date: "2026-12-05", airport: null,
      arrivals: [{ flightNumber: "TK2412", flightAt: "2026-12-05T10:00:00.000Z", items: [
        { id: "j1", direction: "arrival", guestName: "Mr Kaya", hotel: "Hotel Sun", region: "BELEK", paxAdult: 3, paxChild: 0, paxInfant: 0, serviceClass: "private", status: "vehicle_assigned", flightNumber: "TK2412", flightAt: "2026-12-05T10:00:00.000Z", pickupAt: "2026-12-05T08:30:00.000Z", pickupSource: "rule", pickupReview: false, vehicleId: "v1", plate: "07 ABC 123", capacity: 8 },
        { id: "j2", direction: "arrival", guestName: "Mrs Demir", hotel: "Hotel Sea", region: "BELEK", paxAdult: 4, paxChild: 0, paxInfant: 0, serviceClass: "private", status: "planned", flightNumber: "TK2412", flightAt: "2026-12-05T10:00:00.000Z", pickupAt: "2026-12-05T08:30:00.000Z", pickupSource: "rule", pickupReview: true, vehicleId: null }] }],
      departures: [{ flightNumber: null, flightAt: null, items: [{ id: "j3", direction: "departure", guestName: "Mr Aydin", hotel: "Hotel Sun", region: "BELEK", paxAdult: 2, paxChild: 0, paxInfant: 0, serviceClass: "shared", status: "planned", flightNumber: null, flightAt: null, pickupAt: null, pickupSource: null, pickupReview: false, vehicleId: null }] }],
      interHotel: [] });
    if (pathname === "/api/transfer-ops/jobs/j2/assign") { const b = JSON.parse(req.postData()); return b.vehicleId === "v2" ? route.fulfill({ status: 409, json: { error: "CAPACITY_EXCEEDED" } }) : J({ id: "j2", warnings: ["VEHICLE_OVERLAP"] }); }
    if (pathname.startsWith("/api/transfer-ops/jobs/")) return J({ id: "j", warnings: [] });
    if (pathname.startsWith("/api/transfer-ops/outputs/")) return route.fulfill({ status: 200, contentType: "text/csv", body: "a,b\n1,2\n" });
    if (pathname.startsWith("/api/transfer-ops/")) return route.fulfill({ status: 201, json: { id: "new" } });
    if (pathname === "/api/auth/session") return route.fulfill({ json: { ...profile, authenticated: true } });
    if (pathname === "/api/me") return route.fulfill({ json: profile });
    if (pathname === "/api/dmc/permissions") return route.fulfill({ json: { modules: { hotel: true, reservations: true, finance: true, transfer: true, tour: true, reports: true } } });
    if (pathname === "/api/ai/agents") return route.fulfill({ json: { configured: false, items: [] } });
    return route.fulfill({ json: { items: [] } });
  });
  await page.goto(origin + "/?page=" + path);
  await page.locator("#view").waitFor();
  return page;
}
let browser;
try {
  browser = await chromium.launch();
  const page = await open(browser, { path: "transfer-ops" });
  // 1. day board: arrivals / departures grouped by flight, capacity bar, flight-missing list, pick-up rule and review badge
  await expect(page.getByTestId("tops-arrivals")).toContainText("TK2412");
  await expect(page.getByTestId("tops-arrivals").getByTestId("tops-job")).toHaveCount(2);
  await expect(page.getByTestId("tops-departures").getByTestId("tops-job")).toHaveCount(1);
  await expect(page.getByTestId("tops-capacity")).toContainText("3/8");
  await expect(page.getByTestId("tops-flight-missing")).toContainText("Mr Aydin");
  await expect(page.getByTestId("tops-pickup").first()).toContainText("90 min before the flight");
  await expect(page.getByTestId("tops-review")).toHaveCount(1);
  await expect(page.locator('[data-job-id="j2"]').getByTestId("tops-job-status")).toHaveText("Planned");
  // 2. assign: over capacity is refused with a message; an overlap is a warning
  const j2 = page.locator('[data-job-id="j2"]');
  await j2.getByTestId("tops-vehicle").selectOption("v2");
  await j2.getByTestId("tops-assign").getByRole("button", { name: "Assign" }).click();
  await expect(j2.getByTestId("tops-warning")).toContainText("too small");
  await j2.getByTestId("tops-vehicle").selectOption("v1");
  await j2.getByTestId("tops-assign").getByRole("button", { name: "Assign" }).click();
  await expect(j2.getByTestId("tops-warning")).toContainText("another job at the same time");
  // 3. pick-up edit and status: cancel asks first
  // CHANGED on purpose (#1116 REJ-FIX, S1-349 + time zone): the pick-up is a date (prefilled with the job's day) + an HH:MM field, sent as airport-local wall time
  await expect(j2.getByTestId("tops-pickup-date")).toHaveValue("2026-12-05");
  await j2.getByTestId("tops-pickup-edit").fill("09:15");
  await j2.getByRole("button", { name: "Save time" }).click();
  await expect.poll(() => calls.some((c) => c.method === "PATCH" && c.pathname.endsWith("/jobs/j2"))).toBe(true);
  expect(calls.find((c) => c.method === "PATCH" && c.pathname.endsWith("/jobs/j2")).body.pickupAt).toBe("2026-12-05T09:15:00+03:00");
  await j2.getByTestId("tops-to-cancelled").click();
  expect(calls.some((c) => c.pathname.endsWith("/jobs/j2/status"))).toBe(false);
  await j2.getByTestId("tops-to-cancelled").click();
  await expect.poll(() => calls.find((c) => c.pathname.endsWith("/jobs/j2/status"))?.body?.status).toBe("cancelled");
  // 4. resources, pick-up times, manual job, downloads
  await page.getByTestId("tops-tab-resources").click();
  await expect(page.getByTestId("tops-vehicles")).toContainText("07 ABC 123");
  await expect(page.getByTestId("tops-suppliers")).toContainText("not connected");
  // #1116 REJ-FIX (S1-323 / S1-115): the three resource lists have search, paging and a Download of the matching rows
  await expect(page.getByTestId("tops-veh-row")).toHaveCount(2); await page.getByTestId("tops-veh-q").fill("ABC"); await expect(page.getByTestId("tops-veh-row")).toHaveCount(1); await page.getByTestId("tops-veh-q").fill("");
  await expect(page.getByTestId("tops-veh-download")).toBeVisible(); await expect(page.getByTestId("tops-crewlist-download")).toBeVisible();
  await page.getByTestId("tops-crewlist-q").fill("ayse"); await expect(page.getByTestId("tops-crewlist-row")).toHaveCount(1);
  await page.getByTestId("tops-plate").fill("07 NEW 1"); await page.getByTestId("tops-vehicles").locator("input[name=vehicleType]").fill("Van"); await page.getByTestId("tops-capacity-input").fill("6");
  await page.getByTestId("tops-vehicles").getByRole("button", { name: "Add" }).click();
  await expect.poll(() => calls.find((c) => c.method === "POST" && c.pathname === "/api/transfer-ops/vehicles")?.body?.capacity).toBe(6);
  await page.getByTestId("tops-tab-pickup").click();
  await expect(page.getByTestId("tops-pickup-times")).toContainText("BELEK"); await expect(page.getByTestId("tops-pt-download")).toBeVisible(); await expect(page.getByTestId("tops-pt-row")).toHaveCount(1);
  await page.getByTestId("tops-pt-airport").fill("ayt"); await page.getByTestId("tops-pt-region").fill("kemer"); await page.getByTestId("tops-pt-minutes").fill("120");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(() => calls.find((c) => c.method === "PUT")?.body?.minutesBefore).toBe(120);
  await page.getByTestId("tops-tab-newjob").click();
  await page.locator("input[name=fromPoint]").fill("Hotel Sun"); await page.locator("input[name=toPoint]").fill("AYT"); await page.getByTestId("tops-nj-guest").fill("Walk-in");
  await page.locator("input[name=flightNumber]").fill("TK1"); // number without time is refused
  await page.getByTestId("tops-nj-send").click();
  await expect(page.locator("#toast")).toContainText("go together");
  await page.locator("input[name=flightNumber]").fill("");
  await page.getByTestId("tops-nj-children").fill("1"); await page.getByTestId("tops-nj-infants").fill("1"); // #1116 REJ-FIX (S1-269): pax children / infants are fields
  await page.getByTestId("tops-nj-send").click();
  await expect(page.getByTestId("tops-created")).toBeVisible();
  expect(calls.find((c) => c.method === "POST" && c.pathname === "/api/transfer-ops/jobs").body.pax).toEqual({ adults: 1, children: 1, infants: 1 });
  expect(calls.find((c) => c.method === "POST" && c.pathname === "/api/transfer-ops/jobs").body.guestName).toBe("Walk-in");
  await page.getByTestId("tops-tab-downloads").click();
  const req = page.waitForRequest((r) => r.url().includes("/outputs/driver-sheet.csv"));
  await page.getByTestId("tops-dl-driver-sheet").click(); await req;
  // #1116 REJ-FIX (time zone): a dispatcher in Berlin sees the airport-local time (10:00Z = 13:00 Istanbul) and no datetime-local field exists
  { const p = await open(browser, { path: "transfer-ops", timezoneId: "Europe/Berlin" });
    await expect(p.getByTestId("tops-board")).toContainText("TK2412 · 13:00");
    expect(await p.locator('input[type="datetime-local"]').count()).toBe(0);
    await p.getByTestId("tops-tab-newjob").click(); expect(await p.locator('input[type="datetime-local"]').count()).toBe(0);
    await p.close(); }
  // 5. languages and phone width
  for (const language of ["tr", "ar", "ru"]) {
    const p = await open(browser, { language, path: "transfer-ops" });
    await expect(p.getByTestId("transfer-ops")).not.toContainText(/tops\.|trf\.|mod\./);
    await p.close();
  }
  const phone = await open(browser, { width: 390, path: "transfer-ops" });
  await expect(phone.getByTestId("tops-arrivals")).toBeVisible();
  expect(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  console.log("ok - transfer operations panel");
} finally { await browser?.close(); server.close(); }
