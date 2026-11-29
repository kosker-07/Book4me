// UI-COMPACT-1 (#1412): hotel detail rows, "⋯" row menus, compact contracts table, small auto-hiding "Kaydedildi" note, one shared density. API mocked.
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

const LONG = "Deluxe Garden View Family Suite with Private Terrace and Sea Glimpse (max 4 adults)";
const rooms = [{ id: "r1", name: "Standart Oda", max_adults: 2, max_children: 1, active: true }, { id: "r2", name: LONG, max_adults: 4, max_children: 2, active: true }, { id: "r3", name: "Aile Odası", max_adults: 4, max_children: 2, active: false },
  { id: "r4", name: "Junior Suite", max_adults: 3, max_children: 1, active: true }, { id: "r5", name: "King Suite", max_adults: 2, max_children: 0, active: true }, { id: "r6", name: "Villa", max_adults: 6, max_children: 3, active: true }];
const okTerms = { freeUntilDays: 7, penaltyType: "nights", penaltyValue: 1, noShowPenaltyType: "percent", noShowPenaltyValue: 100 };
const ratePlans = rooms.flatMap((r, i) => [{ id: "p" + r.id, room_id: r.id, board_name: "BB", currency: "EUR", active: true, cancellation_policy: okTerms, payment_terms: { dueDaysBeforeCheckIn: 14 } },
  ...(i % 2 ? [{ id: "q" + r.id, room_id: r.id, board_name: "HB", currency: "EUR", active: false, cancellation_policy: null, payment_terms: null }] : [])]);
const contracts = [{ id: "c1", code: "K-2027", name: "Yaz 2027 kontratı", currency: "EUR", status: "active", rule_count: 3, rate_plan_count: 2 }, { id: "c2", code: "K-2026", name: "Kış 2026", currency: "USD", status: "draft", rule_count: 0, rate_plan_count: 0 }];
const calls = [];
async function open(browser, { width = 1440, height = 900, path = "hotel-detail&id=h1", location = "-" } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, locale: "tr" });
  await context.addInitScript(() => { try { localStorage.setItem("bed4book.language", "tr"); localStorage.setItem("b4b-lang", "tr"); } catch {} });
  const page = await context.newPage();
  const errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.errors = errors;
  const profile = { id: "u", userId: "u", role: "system_admin", agencyId: null, language: "tr" };
  await page.route("**/api/**", (route) => {
    const { pathname } = new URL(route.request().url()); const req = route.request(); const J = (o) => route.fulfill({ json: o });
    if (req.method() !== "GET") calls.push({ method: req.method(), pathname });
    if (pathname === "/api/admin/hotels/h1" && req.method() === "GET") return J({ id: "h1", name: "Hotel One", location, status: "active", rooms, ratePlans, publications: [] });
    if (pathname === "/api/admin/hotels/h1" && req.method() === "PATCH") return J({ id: "h1" });
    if (pathname === "/api/admin/hotels/h1/contracts") return J({ items: contracts });
    if (pathname === "/api/auth/session") return route.fulfill({ json: { ...profile, authenticated: true } });
    if (pathname === "/api/me") return route.fulfill({ json: profile });
    if (pathname === "/api/ai/agents") return route.fulfill({ json: { configured: false, items: [] } });
    return route.fulfill({ json: { items: [] } });
  });
  await page.goto(origin + "/?page=" + path);
  await page.locator("#sidebar").waitFor({ state: "attached" }); await page.getByTestId("rooms-table").waitFor();
  return page;
}
let browser;
try {
  browser = await chromium.launch();
  let page = await open(browser);
  const table = page.getByTestId("rooms-table"); await expect(table).toBeVisible();
  // 1 rooms: one row each (+ nested price plan rows), small rows
  await expect(page.locator("tr.hd-room-row")).toHaveCount(6); await expect(page.locator("tr.hd-plan-row")).toHaveCount(ratePlans.length);
  const first = await page.locator("tr.hd-room-row").first().boundingBox(); expect(first.height).toBeLessThanOrEqual(44);
  // 2 long name: one line, truncated, full name on hover (title)
  const long = page.locator("tr.hd-room-row", { hasText: "Deluxe Garden" }).locator(".trunc"); await expect(long).toHaveAttribute("title", LONG);
  expect(await long.evaluate((n) => n.scrollWidth > n.clientWidth)).toBe(true); expect((await long.boundingBox()).height).toBeLessThanOrEqual(24);
  // 3 row menu: closed by default, opens with the same actions, closes on Escape and on an outside click; every action keeps its test id
  await expect(page.getByTestId("room-edit-r1")).toBeHidden(); await expect(page.getByTestId("plan-calendar-pr1")).toBeHidden();
  await page.getByTestId("room-menu-r1").click();
  { const sb = await page.getByTestId("room-menu-r1").boundingBox(), pb = await page.locator(".rowmenu-pop:visible").boundingBox(); expect(Math.abs(pb.y - (sb.y + sb.height))).toBeLessThanOrEqual(12); expect(Math.abs((pb.x + pb.width) - (sb.x + sb.width))).toBeLessThanOrEqual(12); } // the list opens right under its button, not somewhere else on the card
  for (const id of ["room-edit-r1", "room-toggle-r1", "room-delete-r1"]) await expect(page.getByTestId(id)).toBeVisible();
  await expect(page.getByTestId("room-toggle-r1")).toHaveText("Pasif"); await expect(page.getByTestId("room-rate-add-r1")).toBeVisible(); // "+ Fiyat planı" stays one click away
  await page.keyboard.press("Escape"); await expect(page.getByTestId("room-edit-r1")).toBeHidden();
  await page.getByTestId("plan-menu-pr1").click();
  for (const id of ["plan-calendar-pr1", "plan-pubs-pr1", "plan-edit-pr1", "plan-delete-pr1"]) await expect(page.getByTestId(id)).toBeVisible();
  await page.locator("#view h2").first().click(); await expect(page.getByTestId("plan-calendar-pr1")).toBeHidden(); // a click outside closes the menu
  await page.getByTestId("room-menu-r3").click(); await expect(page.getByTestId("room-toggle-r3")).toHaveText("Aktif"); // inactive room offers Aktif
  await page.keyboard.press("Escape");
  await expect(page.locator("tr.hd-plan-row", { hasText: "HB" }).first()).toContainText("Koşullar eksik – yayınlanamaz");
  // 4 contracts: compact table (name, currency, market rules, status, action); the form opens only from "+ Yeni kontrat"
  const ct = page.getByTestId("contracts-table"); await expect(ct.locator("th")).toHaveText(["Kontrat", "Para birimi", "Pazar kuralı", "Durum", ""]); await expect(ct.locator("tbody tr")).toHaveCount(2);
  await expect(ct.getByRole("button", { name: "Kontrat yönetimi" })).toHaveCount(2);
  const form = page.locator("section.card").filter({ hasText: "Yeni kontrat" }).filter({ has: page.locator("form") }).first(); await expect(form).toBeHidden();
  await page.getByTestId("contract-new").click(); await expect(form).toBeVisible(); await expect(page.getByTestId("contract-new")).toHaveAttribute("aria-expanded", "true");
  await page.getByTestId("contract-new").click(); await expect(form).toBeHidden();
  // 5 hotel edit card: an empty location (the server may hold "-") shows a placeholder, never a "-"
  const loc = page.locator('input[name="location"]'); await expect(loc).toHaveValue(""); await expect(loc).toHaveAttribute("placeholder", "Şehir / bölge");
  // 6 "Kaydedildi": small, bottom right, leaves after ~2 s, nothing else is blocked
  await page.locator('#view input[name="name"]').first().fill("Hotel One B"); await page.locator("#view form").first().locator('button[type="submit"]').click();
  const toast = page.locator("#toast"); await expect(toast).toBeVisible(); await expect(toast).toContainText("Kaydedildi");
  const tb = await toast.boundingBox(); expect(tb.width).toBeLessThanOrEqual(270); expect(tb.height).toBeLessThanOrEqual(48); expect(tb.x + tb.width).toBeGreaterThan(1440 - 40); expect(tb.y + tb.height).toBeGreaterThan(900 - 40);
  await expect(toast).toBeHidden({ timeout: 4000 });
  expect(calls.some((c) => c.method === "PATCH" && c.pathname === "/api/admin/hotels/h1")).toBe(true);
  expect((await page.locator("tbody", { has: page.locator("tr.hd-room-row") }).boundingBox()).height).toBeLessThan(560);
  // 7 density: a card is no more than 14 px padded, controls <= 34 px; a room or plan row is at most 36 px high
  const dens = await page.evaluate(() => { const c = getComputedStyle(document.querySelector("#view .card")), i = getComputedStyle(document.querySelector("#view input")), h2 = getComputedStyle(document.querySelector("#view h2")); const rs = [...document.querySelectorAll("tr.hd-room-row, tr.hd-plan-row")]; const rowH = rs.reduce((a, r) => a + r.getBoundingClientRect().height, 0) / rs.length; return { pad: parseFloat(c.paddingTop), minH: parseFloat(i.minHeight), h2: parseFloat(h2.fontSize), rowH }; });
  expect(dens.pad).toBeLessThanOrEqual(14); expect(dens.minH).toBeLessThanOrEqual(34); expect(dens.h2).toBeLessThanOrEqual(16); expect(dens.rowH).toBeLessThanOrEqual(36); // a 900 px screen shows 20+ rows of rooms and plans, was ~3 cards
  expect(page.errors).toEqual([]);
  await page.context().close();
  // 8 phone: nothing scrolls sideways, the row menu is reachable
  page = await open(browser, { width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.getByTestId("room-menu-r1").scrollIntoViewIfNeeded(); await page.getByTestId("room-menu-r1").click(); await expect(page.getByTestId("room-edit-r1")).toBeVisible();
  const pop = await page.locator(".rowmenu-pop:visible").boundingBox(); expect(pop.x).toBeGreaterThanOrEqual(0); expect(pop.x + pop.width).toBeLessThanOrEqual(390);
  expect(page.errors).toEqual([]);
  await page.context().close();
  // 9 an hotel with a real location keeps it
  page = await open(browser, { location: "Belek" }); await expect(page.locator('input[name="location"]')).toHaveValue("Belek"); await page.context().close();
  console.log("ui-compact e2e: ok");
} finally { await browser?.close(); server.close(); }
