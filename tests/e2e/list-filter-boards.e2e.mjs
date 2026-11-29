// #1207 E, lead's answer (a): the transfer board keeps its own server-side bar and gets only the missing S1-111 / S1-115 pieces: saved filters, clear-all, Download of the rows shown.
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
const jobs = [
  { id: "j1", guestName: "Ann Guest", hotel: "Rixos", region: "Antalya", fromPoint: "AYT", toPoint: "Rixos", paxAdult: 2, paxChild: 0, paxInfant: 0, serviceClass: "private", status: "planned", flightNumber: "TK1", flightAt: "2026-12-01T10:00:00Z", pickupAt: "2026-12-01T10:45:00Z", direction: "arrival" },
  { id: "j2", guestName: "Bob Guest", hotel: "Calista", region: "Belek", fromPoint: "AYT", toPoint: "Calista", paxAdult: 3, paxChild: 1, paxInfant: 0, serviceClass: "shared", status: "planned", flightNumber: "PC2", flightAt: "2026-12-01T12:00:00Z", pickupAt: "2026-12-01T12:45:00Z", direction: "arrival" },
];
let browser;
try {
  browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US", acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem("bed4book.language", "en"); localStorage.setItem("b4b-lang", "en"); } catch {} });
  const page = await ctx.newPage(); const profile = { id: "u1", userId: "u1", role: "master_agency", agencyId: "d1", language: "en" }; const queries = [];
  await page.route("**/api/**", (route) => { const u = new URL(route.request().url()); const J = (o) => route.fulfill({ json: o });
    if (u.pathname === "/api/auth/session") return J({ ...profile, authenticated: true }); if (u.pathname === "/api/me") return J(profile);
    if (u.pathname === "/api/dmc/permissions") return J({ modules: { hotel: true, transfer: true, tour: true, reservations: true } });
    if (u.pathname === "/api/transfer-ops/board") { queries.push(u.search); const r = u.searchParams.get("region"); const list = r ? jobs.filter((j) => j.region === r) : jobs; return J({ arrivals: [{ flightNumber: "TK1", flightAt: "2026-12-01T10:00:00Z", items: list }], departures: [], interHotel: [] }); }
    return J({ items: [] }); });
  await page.goto(origin + "/?page=transfer-ops");
  await expect(page.getByTestId("tops-job")).toHaveCount(2); await expect(page.getByTestId("bt-transfer-board")).toBeVisible();
  // the board's own server-side bar is untouched and still drives the request
  await page.locator('input[name=region]').first().fill("Belek"); await page.getByRole("button", { name: "Refresh" }).click(); await expect(page.getByTestId("tops-job")).toHaveCount(1); expect(queries.at(-1)).toContain("region=Belek");
  // saved filter: name it, clear all, use it again
  await page.getByTestId("bt-name").fill("Belek only"); await page.getByTestId("bt-save").click(); await expect(page.getByTestId("bt-saved-item")).toHaveCount(1);
  await page.getByTestId("bt-clear").click(); await expect(page.getByTestId("tops-job")).toHaveCount(2); await expect(page.locator('input[name=region]').first()).toHaveValue("");
  await page.getByTestId("bt-saved-use").click(); await expect(page.getByTestId("tops-job")).toHaveCount(1); await expect(page.locator('input[name=region]').first()).toHaveValue("Belek");
  // Download = the rows shown now
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("bt-download").click()]);
  const text = (await (await import("node:fs/promises")).readFile(await dl.path(), "utf8")).replace("﻿", ""); expect(text.split("\r\n").length).toBe(2); expect(text).toContain("Bob Guest"); expect(text).not.toContain("Ann Guest");
  await page.getByTestId("bt-saved-del").click(); await expect(page.getByTestId("bt-saved-item")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  console.log("ok - transfer board: own server bar kept, saved filters, clear-all, Download of the rows shown");
} finally { await browser?.close(); server.close(); }
