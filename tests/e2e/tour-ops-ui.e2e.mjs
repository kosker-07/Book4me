// UI-TOUR-1 part 3 (#1191): Operations > Tours, the twin of the transfer board. Mocked with the real routes of branch feature/tour-ops-1 (PR #1241).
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
const D1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", D2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", G1 = "11111111-1111-4111-8111-111111111111", DR = "22222222-2222-4222-8222-222222222222", V1 = "33333333-3333-4333-8333-333333333333", V2 = "44444444-4444-4444-8444-444444444444", DMC = "55555555-5555-4555-8555-555555555555";
let browser;
async function open(context, role, { connected = true, language = "en", enabled = true, assignFail = null } = {}) {
  const page = await context.newPage(); const calls = []; const urls = [];
  const profile = { id: "u", userId: "u", role, agencyId: role === "master_agency" ? DMC : null, language };
  const board = [
    { departureId: D1, tourId: "t1", tourName: "Pamukkale", region: "Antalya", startTime: "07:30", departDate: "2026-12-01", capacity: 20, booked: 12, pax: 12, status: "planned", languages: ["EN", "RU"], pickups: [{ hotel: "Rixos", pickupTime: "06:30", pax: 7 }, { hotel: "Calista", pickupTime: "06:50", pax: 5 }] },
    { departureId: D2, tourId: "t2", tourName: "Boat trip", region: "Bodrum", startTime: "10:00", departDate: "2026-12-01", capacity: 10, booked: 4, pax: 4, status: "guide_assigned", languages: ["EN"], guide: { id: G1, name: "Ayse Guide", phone: "+90", languages: ["EN"], licenceNo: "L-1" }, pickups: [] },
  ];
  const crew = [{ id: G1, role: "greeter", name: "Ayse Guide", phone: "+90 500", languages: ["EN", "RU"], licenceNo: "L-1", active: true }, { id: DR, role: "driver", name: "Mehmet Driver", phone: "", languages: [], licenceNo: "", active: true }];
  const vehicles = [{ id: V1, plate: "07 ABC 123", capacity: 8, vehicleType: "van", active: true }, { id: V2, plate: "07 BUS 999", capacity: 30, vehicleType: "bus", active: true }];
  await page.route("**/api/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), method = req.method(); const J = (o, s = 200) => route.fulfill({ status: s, json: o });
    const body = req.postData() ? JSON.parse(req.postData()) : undefined; urls.push(method + " " + u.pathname + u.search); if (method !== "GET") calls.push({ method, path: u.pathname, search: u.search, body });
    if (u.pathname === "/api/auth/session") return J({ ...profile, authenticated: true }); if (u.pathname === "/api/me") return J(profile);
    if (u.pathname === "/api/dmc/permissions") return J({ modules: { hotel: true, tour: true, transfer: true, reservations: true } });
    if (u.pathname === "/api/admin/agencies") return J({ items: [{ id: DMC, name: "Demo DMC", type: "master", active: true }] });
    if (u.pathname.startsWith("/api/tour-ops/") && !connected) return J({ error: "NOT_FOUND" }, 404);
    if (u.pathname === "/api/tour-ops/board") { if (!enabled) return J({ error: "TOUR_NOT_ENABLED" }, 403); if (role !== "master_agency" && !u.searchParams.get("ownerAgencyId")) return J({ error: "OWNER_AGENCY_REQUIRED" }, 400); const st = u.searchParams.get("status"); const un = u.searchParams.get("unassigned"); return J({ date: u.searchParams.get("date"), items: board.filter((x) => (!st || x.status === st) && (!un || !x.guide)) }); }
    if (u.pathname.endsWith("/assign") && method === "POST") { if (assignFail) return J({ error: assignFail }, 409); const d = board.find((x) => u.pathname.includes(x.departureId)); const out = { departureId: d.departureId, status: body.guideId ? "guide_assigned" : d.status, warnings: body.guideId && body.driverId ? ["GUIDE_OVERLAP"] : [] }; if (body.guideId) d.guide = { id: body.guideId, name: "Ayse Guide", languages: ["EN"] }; if (body.vehicleId) d.vehicle = { id: body.vehicleId, plate: "07 BUS 999", capacity: 30 }; if (body.guideId) d.status = "guide_assigned"; return J(out); }
    if (u.pathname.endsWith("/status") && method === "POST") { const d = board.find((x) => u.pathname.includes(x.departureId)); if (body.status === "bad") return J({ error: "INVALID_TRANSITION" }, 409); d.status = body.status; return J({ status: d.status }); }
    if (u.pathname.endsWith("/history")) return J({ items: [{ from: "planned", to: "guide_assigned", actorId: "u", note: "", createdAt: "2026-11-30T10:00:00Z" }] });
    if (u.pathname.endsWith("/pickup-notice")) return J({ queued: 3 });
    if (u.pathname.startsWith("/api/tour-ops/outputs/")) return route.fulfill({ status: 200, headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="x.csv"' }, body: "﻿tour\r\nPamukkale\r\n" });
    if (u.pathname === "/api/transfer-ops/crew" && method === "GET") return J({ items: crew });
    if (u.pathname === "/api/transfer-ops/crew" && method === "POST") { crew.push({ id: "g2", role: "greeter", name: body.name, phone: body.phone, languages: body.languages, licenceNo: body.licenceNo, active: true }); return J(crew.at(-1), 201); }
    if (u.pathname === "/api/transfer-ops/vehicles") return J({ items: vehicles });
    return J({ items: [] });
  });
  await page.goto(origin + "/?page=tour-ops");
  return { page, calls, urls };
}
try {
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US", acceptDownloads: true });
  await context.addInitScript(() => { try { localStorage.setItem("bed4book.language", "en"); localStorage.setItem("b4b-lang", "en"); } catch {} });
  { // a DMC: its own board
    const { page, calls, urls } = await open(context, "master_agency");
    const deps = page.getByTestId("tro-dep"); await expect(deps).toHaveCount(2); await expect(page.getByTestId("tro-count").first()).toContainText("2 departures");
    await expect(deps.first()).toContainText("Pamukkale"); await expect(deps.first().getByTestId("tro-pickups")).toContainText("Rixos · 06:30 · 7"); await expect(deps.first().getByTestId("tro-capacity")).toContainText("12/20");
    await expect(deps.first().getByTestId("tro-status")).toContainText("Planned"); await expect(deps.nth(1).getByTestId("tro-assigned")).toContainText("Ayse Guide (EN)");
    await expect(page.locator("body")).toContainText("not on the server yet"); // open / close, below-minimum: muted
    expect(urls.some((x) => x.includes("ownerAgencyId"))).toBe(false); // a DMC never names an owner
    // filters go to the server
    await page.getByTestId("tro-status-filter").selectOption("guide_assigned"); await page.getByRole("button", { name: "Refresh" }).click(); await expect(deps).toHaveCount(1); await page.getByTestId("tro-status-filter").selectOption(""); await page.getByTestId("tro-unassigned").check(); await page.getByRole("button", { name: "Refresh" }).click(); await expect(deps).toHaveCount(1); await page.getByTestId("tro-unassigned").uncheck(); await page.getByRole("button", { name: "Refresh" }).click(); await expect(deps).toHaveCount(2);
    // #1207 E (lead's answer (a)): the board's own bar stays; saved filters, clear-all and Download of the rows shown are added
    await page.getByTestId("tro-status-filter").selectOption("guide_assigned"); await page.getByRole("button", { name: "Refresh" }).click(); await expect(page.getByTestId("tro-dep")).toHaveCount(1);
    await page.getByTestId("bt-name").fill("Guided only"); await page.getByTestId("bt-save").click(); await expect(page.getByTestId("bt-saved-item")).toHaveCount(1);
    const [dlb] = await Promise.all([page.waitForEvent("download"), page.getByTestId("bt-download").click()]); const textb = (await (await import("node:fs/promises")).readFile(await dlb.path(), "utf8")).replace("\ufeff", ""); expect(textb.split("\r\n").length).toBe(2); expect(textb).toContain("Boat trip"); expect(textb).not.toContain("Pamukkale");
    await page.getByTestId("bt-clear").click(); await expect(page.getByTestId("tro-status-filter")).toHaveValue(""); await expect(page.getByTestId("tro-dep")).toHaveCount(2); await page.getByTestId("bt-saved-use").click(); await expect(page.getByTestId("tro-status-filter")).toHaveValue("guide_assigned"); await expect(page.getByTestId("tro-dep")).toHaveCount(1);
    await page.getByTestId("bt-clear").click(); await expect(page.getByTestId("tro-dep")).toHaveCount(2);
    // assignment: guide, vehicle, supplier; an overlap warns; the body is the contract shape
    const first = deps.first(); await first.getByTestId("tro-guide").selectOption(G1); await first.getByTestId("tro-vehicle").selectOption(V2); await first.getByTestId("tro-supplier").fill("Acme Tours"); await first.getByTestId("tro-supplier-contact").fill("ops@acme.test");
    await first.getByRole("button", { name: "Assign" }).click(); await expect(page.getByTestId("tro-dep").first().getByTestId("tro-assigned")).toContainText("Ayse Guide");
    expect(calls.find((c) => c.path.endsWith(D1 + "/assign")).body).toEqual({ guideId: G1, driverId: null, vehicleId: V2, supplier: { name: "Acme Tours", contact: "ops@acme.test" } });
    await page.getByTestId("tro-dep").first().getByTestId("tro-driver").selectOption(DR); await page.getByTestId("tro-dep").first().getByRole("button", { name: "Assign" }).click(); await expect(page.getByTestId("tro-warning").first()).toContainText("another job");
    // status buttons: cancel asks first; the chain is the server's
    const second = page.getByTestId("tro-dep").nth(1); await expect(second.getByTestId("tro-to-started")).toBeVisible(); await expect(second.getByTestId("tro-to-completed")).toHaveCount(0);
    await second.getByTestId("tro-to-started").click(); await expect(page.getByTestId("tro-dep").nth(1).getByTestId("tro-status")).toContainText("Started"); await expect(page.getByTestId("tro-dep").nth(1).getByTestId("tro-to-completed")).toBeVisible();
    const n = calls.length; await page.getByTestId("tro-dep").nth(1).getByTestId("tro-to-no_show").click(); await expect(page.getByTestId("tro-dep").nth(1).getByTestId("tro-status")).toContainText("No-show"); expect(calls.length).toBe(n + 1);
    await page.getByTestId("tro-dep").first().getByTestId("tro-to-cancelled").click(); expect(calls.at(-1).body?.status).not.toBe("cancelled"); // first click only asks
    await page.getByTestId("tro-dep").first().getByTestId("tro-to-cancelled").click(); await expect(page.getByTestId("tro-dep").first().getByTestId("tro-status")).toContainText("Cancelled");
    // pick-up notice and history
    await page.getByTestId("tro-dep").first().getByTestId("tro-notice").click(); await expect(page.locator("body")).toContainText("3 pick-up notices"); await page.getByTestId("tro-dep").first().getByTestId("tro-history").click(); await expect(page.getByTestId("tro-hist-list")).toContainText("Planned → Guide assigned");
    // resources: guides with languages and licence; add one
    await page.getByTestId("tro-tab-resources").click(); await expect(page.getByTestId("tro-guide-row")).toHaveCount(1); await expect(page.getByTestId("tro-guides")).toContainText("EN, RU"); await expect(page.getByTestId("tro-guides")).toContainText("L-1");
    await page.getByTestId("tro-guide-name").fill("Can Guide"); await page.getByTestId("tro-guide-languages").fill("de, en"); await page.getByTestId("tro-guide-licence").fill("L-2"); await page.getByRole("button", { name: "Add guide" }).click(); await expect(page.getByTestId("tro-guide-row")).toHaveCount(2);
    expect(calls.find((c) => c.path === "/api/transfer-ops/crew").body).toEqual({ role: "greeter", name: "Can Guide", phone: "", languages: ["de", "en"], licenceNo: "L-2" });
    // downloads: three CSVs
    await page.getByTestId("tro-tab-downloads").click(); for (const f of ["guide-sheet", "hotel-list", "daily-report"]) { const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("tro-dl-" + f).click()]); expect(dl.suggestedFilename()).toContain(f); }
    await page.close(); }
  { // capacity refusal and an invalid transition are shown
    const { page } = await open(context, "master_agency", { assignFail: "CAPACITY_EXCEEDED" }); const first = page.getByTestId("tro-dep").first(); await first.getByTestId("tro-vehicle").selectOption(V1); await first.getByRole("button", { name: "Assign" }).click(); await expect(page.getByTestId("tro-warning").first()).toContainText("fewer seats"); await page.close(); }
  { // the operator names a DMC first; every call then carries ownerAgencyId
    const { page, calls, urls } = await open(context, "system_admin"); await expect(page.getByTestId("tro-pick-first")).toBeVisible(); expect(urls.some((x) => x.includes("/api/tour-ops/board"))).toBe(false);
    await page.getByTestId("tro-owner").selectOption(DMC); await expect(page.getByTestId("tro-dep")).toHaveCount(2); expect(urls.some((x) => x.includes("/api/tour-ops/board") && x.includes("ownerAgencyId=" + DMC))).toBe(true);
    await page.getByTestId("tro-dep").first().getByTestId("tro-guide").selectOption(G1); await page.getByTestId("tro-dep").first().getByRole("button", { name: "Assign" }).click(); await expect.poll(() => calls.find((c) => c.path.endsWith("/assign"))?.body?.ownerAgencyId).toBe(DMC); await page.close(); }
  { const { page } = await open(context, "master_agency", { connected: false }); await expect(page.getByTestId("tro-muted")).toContainText("Not connected yet"); await page.close(); }
  { const { page } = await open(context, "master_agency", { enabled: false }); await expect(page.getByTestId("tro-muted")).toContainText("not enabled"); await page.close(); }
  await context.close();
  for (const [language, width] of [["tr", 1440], ["ar", 1440], ["ru", 1440], ["en", 390]]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: language });
    await ctx.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
    const { page } = await open(ctx, "master_agency", { language }); await expect(page.getByTestId("tro-dep").first()).toBeVisible(); await page.waitForTimeout(300);
    await expect(page.locator("#view")).not.toContainText(/\btro\.[a-zA-Z]/); await page.getByTestId("tro-tab-resources").click(); await expect(page.getByTestId("tro-guides")).toBeVisible(); await expect(page.locator("#view")).not.toContainText(/\btro\.[a-zA-Z]/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), language + " " + width).toBe(true); await ctx.close();
  }
  console.log("ok - tour operations: board (pickups, capacity, filters), assign (contract body, overlap, capacity), status chain + confirm, notice, history, guides with languages and licence, 3 CSV downloads, operator names a DMC, 404 / not-enabled muted, 4 languages, 390 px");
} finally { await browser?.close(); server.close(); }
