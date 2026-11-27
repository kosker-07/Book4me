// UI-TOUR-1 (#1191) part 1: tour loading (list, form, Excel upload with row errors). API mocked on the #1189 contract, operator and DMC.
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
const tour = (extra = {}) => ({ id: "t1", name: "Bosphorus Cruise", regionId: "ist", durationMinutes: 180, languages: ["en", "tr"], minPax: 2, pickupPoints: [{ hotelId: null, regionId: "ist", time: "09:30" }], periods: [{ from: "2026-12-01", to: "2027-03-31", currency: "EUR", adult: "45.00", infant: "0.00", childBands: [{ minAge: 3, maxAge: 11, price: "25.00" }] }], cancellation: [{ daysBefore: 2, feePct: "50.00" }], saleOpen: false, specialOffer: false, ...extra });
async function open(context, role, { connected = true, previewErrors = true } = {}) {
  const page = await context.newPage(); const calls = []; let tours = [tour(), tour({ id: "t2", name: "Old Town Walk", specialOffer: true, saleOpen: true })]; let confirmed = false;
  const profile = { id: "u", userId: "u", role, agencyId: role === "master_agency" ? "d1" : null, language: "en" };
  await page.route("**/api/**", async (route) => {
    const req = route.request(), { pathname } = new URL(req.url()), method = req.method(); const J = (o, s = 200) => route.fulfill({ status: s, json: o });
    const raw = req.postData(); let body; try { body = raw ? JSON.parse(raw) : undefined; } catch { body = "binary"; } if (method !== "GET") calls.push({ method, path: pathname, body });
    if (pathname === "/api/auth/session") return J({ ...profile, authenticated: true }); if (pathname === "/api/me") return J(profile);
    if (pathname === "/api/dmc/permissions") return J({ modules: { hotel: true, tour: true, reservations: true } });
    if (pathname === "/api/admin/tours" && !connected) return J({ error: "NOT_FOUND" }, 404);
    if (pathname === "/api/admin/tours" && method === "GET") return J({ items: tours });
    if (pathname === "/api/admin/tours" && method === "POST") { const row = { id: "t3", ...body }; tours.push(row); return J(row, 201); }
    if (pathname.startsWith("/api/admin/tours/") && method === "GET") return J(tours.find((x) => pathname.endsWith(x.id)));
    if (pathname.startsWith("/api/admin/tours/") && method === "PUT") { const i = tours.findIndex((x) => pathname.endsWith(x.id)); tours[i] = { ...tours[i], ...body }; return J(tours[i]); }
    if (pathname === "/api/tours/import/preview") return J({ importId: "imp1", rows: [{}, {}, {}], errors: previewErrors ? [{ row: 4, field: "adult", code: "INVALID_PRICE" }] : [] });
    if (pathname === "/api/tours/import/imp1/confirm") { confirmed = true; return J({ ok: true }); }
    if (pathname === "/api/tours/imports") return J({ items: confirmed ? [{ file_name: "tours.xlsx", status: "confirmed", created_at: "2026-11-27" }] : [] });
    return J({ items: [] });
  });
  await page.goto(origin + "/?page=tour-contracts"); await expect(page.getByTestId("tour-contracts")).toBeVisible();
  return { page, calls };
}
let browser;
try {
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US" });
  await context.addInitScript(() => { try { localStorage.setItem("bed4book.language", "en"); localStorage.setItem("b4b-lang", "en"); } catch {} });
  for (const role of ["system_admin", "master_agency"]) {
    const { page, calls } = await open(context, role);
    // list: rows, the seal only from the API flag, toggle sale through PUT with the full tour
    await expect(page.getByTestId("tour-row-t1")).toContainText("Bosphorus Cruise"); await expect(page.getByTestId("tour-row-t2").getByTestId("special-offer-seal")).toHaveText("Special Offer"); await expect(page.getByTestId("tour-row-t1").getByTestId("special-offer-seal")).toHaveCount(0);
    await page.getByTestId("tour-sale-t1").click(); await expect(page.getByTestId("tour-sale-t1")).toHaveText("Close sale"); // the button flips only after the PUT answered
    const put = calls.find((c) => c.method === "PUT"); expect(put.body.saleOpen).toBe(true); expect(put.body.pickupPoints.length).toBe(1);
    // edit: the form is filled from the API; change the name, add a pick-up, a period child band stays; save sends money as strings and no id / seal
    await page.getByTestId("tour-edit-t1").click(); await expect(page.getByTestId("tour-name")).toHaveValue("Bosphorus Cruise"); await expect(page.getByTestId("tour-periods-0-adult")).toHaveValue("45.00"); await expect(page.getByTestId("tour-period-0-band-0-price")).toHaveValue("25.00");
    await page.getByTestId("tour-name").fill("Bosphorus Sunset Cruise"); await page.getByTestId("tour-pickups-add").click(); await page.getByTestId("tour-pickups-1-time").fill("10:15");
    await page.getByTestId("tour-save").click(); await expect(page.getByTestId("tour-row-t1")).toContainText("Sunset");
    const saved = calls.filter((c) => c.method === "PUT").at(-1).body; expect(saved.name).toBe("Bosphorus Sunset Cruise"); expect(saved.periods[0].adult).toBe("45.00"); expect(saved.periods[0].childBands[0]).toEqual({ minAge: 3, maxAge: 11, price: "25.00" }); expect("id" in saved || "specialOffer" in saved).toBe(false); expect(saved.pickupPoints.at(-1).time).toBe("10:15");
    // new tour with a period, band and cancellation row
    await page.getByTestId("tour-tab-form").click(); await page.getByTestId("tour-name").fill("Cappadocia Balloon"); await page.getByTestId("tour-minpax").fill("2");
    await page.getByTestId("tour-periods-add").click(); await page.getByTestId("tour-periods-0-from").fill("2026-12-01"); await page.getByTestId("tour-periods-0-to").fill("2026-12-31"); await page.getByTestId("tour-periods-0-adult").fill("120.00");
    await page.getByTestId("tour-period-0-band-add").click(); await page.getByTestId("tour-period-0-band-0-minAge").fill("4"); await page.getByTestId("tour-period-0-band-0-maxAge").fill("10"); await page.getByTestId("tour-period-0-band-0-price").fill("80.00");
    await page.getByTestId("tour-cancellation-add").click(); await page.getByTestId("tour-cancellation-0-daysBefore").fill("3"); await page.getByTestId("tour-cancellation-0-feePct").fill("100.00");
    await page.getByTestId("tour-save").click(); await expect(page.getByTestId("tour-list")).toContainText("Cappadocia Balloon");
    const created = calls.filter((c) => c.method === "POST" && c.path === "/api/admin/tours").at(-1).body; expect(created.cancellation).toEqual([{ daysBefore: 3, feePct: "100.00" }]); expect(created.periods[0].childBands).toEqual([{ minAge: 4, maxAge: 10, price: "80.00" }]);
    // Excel: the preview shows the row error list and blocks confirm
    await page.getByTestId("tour-tab-excel").click(); await page.getByTestId("tour-file").setInputFiles({ name: "tours.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("x") }); await page.getByTestId("tour-preview").click();
    await expect(page.getByTestId("tour-errors")).toContainText("Row 4"); await expect(page.getByTestId("tour-errors")).toContainText("adult"); await expect(page.getByTestId("tour-confirm")).toBeDisabled();
    await page.close();
  }
  { // clean preview: confirm goes to the API and the history shows the file
    const { page, calls } = await open(context, "system_admin", { previewErrors: false }); await page.getByTestId("tour-tab-excel").click();
    await page.getByTestId("tour-file").setInputFiles({ name: "tours.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("x") }); await page.getByTestId("tour-preview").click();
    await page.getByTestId("tour-confirm").click(); await expect(page.getByTestId("tour-imports")).toContainText("tours.xlsx"); expect(calls.some((c) => c.path === "/api/tours/import/imp1/confirm")).toBe(true); await page.close(); }
  { const { page } = await open(context, "system_admin", { connected: false }); await expect(page.getByTestId("tour-muted")).toContainText("not connected yet"); await page.close(); }
  await context.close();
  for (const [language, width] of [["tr", 1440], ["ar", 1440], ["ru", 1440], ["en", 390]]) {
    const ctx = await browser.newContext({ viewport: { width, height: 844 }, locale: language });
    await ctx.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
    const { page } = await open(ctx, "system_admin"); for (const tab of ["list", "form", "excel"]) { await page.getByTestId("tour-tab-" + tab).click(); await page.waitForTimeout(250); await expect(page.getByTestId("tour-contracts")).not.toContainText(/\btour\.[a-zA-Z]/); }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), language + " " + width).toBe(true); await ctx.close();
  }
  console.log("ok - tour loading: list, form, Excel with row errors, both roles, 4 languages, 390 px");
} finally { await browser?.close(); server.close(); }
