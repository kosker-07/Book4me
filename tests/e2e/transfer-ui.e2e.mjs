// UI-TRF-1 (#905): transfer contract loading, search tab + booking, flight info. API mocked with the shapes of feature/trf-sale-1.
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
let importItems = [{ id: "i0", file_name: "old.xlsx", status: "confirmed", created_at: "2026-11-20T10:00:00Z" }];
async function open(browser, { role = "master_agency", language = "en", width = 1440, path = "dashboard", timezoneId } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, locale: language, ...(timezoneId ? { timezoneId } : {}) });
  await context.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
  const page = await context.newPage();
  const profile = { id: "u", userId: "u", role, agencyId: role === "master_agency" ? "a1" : null, language };
  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    const req = route.request(); if (req.method() !== "GET") calls.push({ method: req.method(), pathname, key: req.headers()["idempotency-key"], body: req.postData() && !req.postData().startsWith("PK") ? (() => { try { return JSON.parse(req.postData()); } catch { return null; } })() : null });
    if (pathname === "/api/transfers/import/preview") return route.fulfill({ status: 201, json: { importId: "imp1", contracts: [{ index: 0, currency: "EUR", productCount: 2, validFrom: "2026-12-01", validTo: "2027-03-31", products: [{ from: "AYT", to: "Belek", vehicleType: "Minibus", capacity: 8, priceMinor: 4500 }, { from: "AYT", to: "Kemer", vehicleType: "Sedan", capacity: 3, priceMinor: 3000 }] }], skipped: [{ sheet: "Prices", row: 7, code: "BAD_PRICE", message: "x" }], warnings: [] } });
    if (pathname === "/api/transfers/import/imp1/confirm") return route.fulfill({ json: { importId: "imp1" } });
    if (pathname === "/api/transfers/imports") return route.fulfill({ json: { items: importItems } });
    if (pathname === "/api/transfer/search") return route.fulfill({ json: { offers: [{ quoteId: "q1", from: "AYT", to: "Belek", vehicleType: "Minibus", serviceClass: "private", capacity: 8, currency: "EUR", total: "55.00", cancellationType: "cancellable" }] } });
    if (pathname === "/api/transfer/bookings" && req.method() === "POST") return route.fulfill({ status: 201, json: { id: "t1", bookingNo: "B4B-00000007", status: "confirmed", total: "55.00", currency: "EUR", transfer: { from: "AYT", to: "Belek", date: "2026-12-05", flightNumber: (() => { try { return JSON.parse(req.postData()).flight?.number ?? null; } catch { return null; } })(), flightAt: null } } });
    if (pathname === "/api/transfer/bookings/t1/flight") return route.fulfill({ json: { ok: true } });
    if (pathname === "/api/agency/bookings/t1" || pathname === "/api/backoffice/bookings/t1") return route.fulfill({ json: { id: "t1", kind: "transfer", booking_no: "B4B-00000007", hotel_name: null, status: "confirmed", total: 55, currency: "EUR", from_point: "AYT", to_point: "Belek", transfer_date: "2026-12-05", flight_number: null, nights: [], history: [], payments: [] } });
    if (pathname === "/api/agency/bookings" || pathname === "/api/backoffice/bookings") return route.fulfill({ json: { items: [{ id: "t1", kind: "transfer", booking_no: "B4B-00000007", hotel_name: null, from_point: "AYT", to_point: "Belek", status: "confirmed", total: 55, currency: "EUR", check_in: null }] } });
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
  let page = await open(browser, { path: "transfer-contracts" });
  // 1. contract loading: upload, preview with the skipped rows, the cancellation choice, confirm; no owner selection
  await expect(page.getByTestId("transfer-contracts")).toBeVisible();
  await expect(page.getByTestId("trf-imports")).toContainText("old.xlsx");
  await expect(page.locator("select[name=ownerAgencyId]")).toHaveCount(0);
  await page.getByTestId("trf-file").setInputFiles({ name: "prices.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("PK-test") });
  await page.getByTestId("trf-preview").click();
  await expect(page.getByTestId("trf-contract")).toContainText("2");
  await expect(page.getByTestId("trf-skipped")).toContainText("BAD_PRICE");
  await page.getByTestId("trf-cancellation").selectOption("partially_cancellable");
  await page.getByTestId("trf-confirm").click();
  await expect(page.getByTestId("transfer-contracts")).toContainText(/saved/);
  expect(calls.find((c) => c.pathname === "/api/transfers/import/imp1/confirm").body).toEqual({ cancellationType: "partially_cancellable" });
  // 2. search tab -> offers -> booking with flight details optional
  await page.goto(origin + "/?page=search");
  await page.locator("#tab-transfer").click();
  await page.getByTestId("trf-pickup").fill("AYT"); await page.getByTestId("trf-dropoff").fill("Belek"); await page.getByTestId("trf-date").fill("2026-12-05");
  await page.getByTestId("trf-search-go").click();
  await expect(page.getByTestId("trf-offer")).toContainText("Minibus");
  await expect(page.getByTestId("trf-offer")).toContainText("Private");
  await page.getByTestId("trf-book").click();
  await expect(page.getByTestId("trf-flight-later")).toBeVisible();
  await page.getByTestId("trf-flight-number").fill("TK2412"); // number without time: refused in the page
  await page.getByTestId("trf-booking-send").click();
  await expect(page.locator("#toast")).toContainText("go together");
  await expect(page.getByTestId("trf-flight-error")).toContainText("go together"); // inline, next to the field
  await page.getByTestId("trf-flight-number").fill("");
  await page.getByTestId("trf-booking-send").click(); // no flight at all is allowed
  await expect(page.getByTestId("trf-confirmation")).toContainText("B4B-00000007");
  await expect(page.getByTestId("trf-confirmation")).toContainText("Flight info missing");
  const sent = calls.find((c) => c.pathname === "/api/transfer/bookings");
  expect(sent.key).toBeTruthy(); expect(sent.body.quoteId).toBe("q1"); expect(sent.body.flight).toBeUndefined();
  // 3. list tolerates the missing hotel name; the detail carries the flight card and the badge
  await page.goto(origin + "/?page=bookings");
  await expect(page.getByTestId("booking-row")).toContainText("Transfer: AYT → Belek");
  await page.goto(origin + "/?page=bookings");
  await page.getByTestId("booking-detail").first().click();
  await expect(page.getByTestId("trf-flight-missing")).toBeVisible();
  // CHANGED on purpose (#1059 REJ-FIX, S1-349 + flight time zone): the flight date and time are two fields (no datetime-local popup)
  await page.getByTestId("trf-edit-number").fill("TK2412"); await page.getByTestId("trf-edit-date").fill("2026-12-05"); await page.getByTestId("trf-edit-time").fill("14:30");
  await page.getByTestId("trf-flight-save").click();
  await expect.poll(() => calls.some((c) => c.pathname === "/api/transfer/bookings/t1/flight")).toBe(true);
  expect(calls.find((c) => c.pathname === "/api/transfer/bookings/t1/flight").body.flightNumber).toBe("TK2412");
  expect(calls.find((c) => c.pathname === "/api/transfer/bookings/t1/flight").body.flightAt).toBe("2026-12-05T14:30:00+03:00"); // airport-local wall time
  // #1059 REJ-FIX: an agent in Berlin types 14:30 and 14:30 is sent (Istanbul wall time per the contract); a stored time shows as Istanbul time
  { const p = await open(browser, { path: "search", timezoneId: "Europe/Berlin" });
    const r = await p.evaluate(async () => { const m = await import("/transfer.js"); return { at: m.wallTimeIso("2026-12-05", "14:30"), shown: m.wallTime("2026-12-05T11:30:00Z"), bad: m.wallTimeIso("2026-12-05", "1430"),
      csv: [m.csvSafe("=HYPERLINK(1)"), m.csvSafe("+1"), m.csvSafe("-2"), m.csvSafe("@x"), m.csvSafe("ok.xlsx")] }; });
    expect(r.at).toBe("2026-12-05T14:30:00+03:00"); expect(r.shown).toBe("05.12.2026 14:30"); expect(r.bad).toBeNull();
    expect(r.csv).toEqual(["'=HYPERLINK(1)", "'+1", "'-2", "'@x", "ok.xlsx"]); // S1-115 file safety
    await p.close(); }
  // #1059 REJ-FIX (S1-323): earlier uploads = compact table with search, status filter and 25-row paging
  importItems = Array.from({ length: 30 }, (_, i) => ({ id: "i" + i, file_name: (i % 2 ? "rates-" : "=evil-") + i + ".xlsx", status: i % 3 ? "confirmed" : "failed", created_at: "2026-11-2" + (i % 9) + "T10:00:00Z" }));
  { const p = await open(browser, { path: "transfer-contracts" });
    await expect(p.getByTestId("trf-imports-row")).toHaveCount(25); await p.getByTestId("trf-imports-next").click(); await expect(p.getByTestId("trf-imports-row")).toHaveCount(5);
    await p.getByTestId("trf-imports-status").selectOption("failed"); await expect(p.getByTestId("trf-imports-row")).toHaveCount(10); await expect(p.getByTestId("trf-imports-pager")).toBeHidden();
    await p.getByTestId("trf-imports-q").fill("rates-3"); await expect(p.getByTestId("trf-imports-row")).toHaveCount(1);
    expect(await p.locator('input[type="datetime-local"]').count()).toBe(0);
    await p.close(); }
  importItems = [{ id: "i0", file_name: "old.xlsx", status: "confirmed", created_at: "2026-11-20T10:00:00Z" }];
  // 4. languages, phone width
  for (const language of ["tr", "ar", "ru"]) {
    const p = await open(browser, { language, path: "transfer-contracts" });
    await expect(p.getByTestId("transfer-contracts")).not.toContainText(/trf\.|mod\./);
    await p.close();
  }
  const phone = await open(browser, { width: 390, path: "transfer-contracts" });
  await expect(phone.getByTestId("transfer-contracts")).toBeVisible();
  expect(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  console.log("ok - transfer contract loading, search + booking, flight info");
} finally { await browser?.close(); server.close(); }
