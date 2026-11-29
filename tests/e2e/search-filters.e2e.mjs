// #730 SEARCH-F2: filter panel built from real response data; hidden groups stay hidden; chips, URL, mobile sheet, RTL.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { expect } from "playwright/test";

const webRoot = new URL("../../web/", import.meta.url);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, "http://localhost");
  try {
    const file = new URL(pathname === "/" ? "index.html" : pathname.slice(1), webRoot);
    if (!file.href.startsWith(webRoot.href)) throw new Error("outside");
    response.setHeader("Content-Type", types[file.pathname.slice(file.pathname.lastIndexOf("."))] ?? "application/octet-stream");
    response.end(await readFile(file));
  } catch { response.writeHead(404).end(); }
});
await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
const origin = "http://127.0.0.1:" + server.address().port;

// Eight deterministic offers. Today's response: price, category, board text, cancellation policy, payment terms only.
const base = [
  ["Alpha", "5", "All Inclusive", 900, 5], ["Beta", "5", "Half Board", 700, 0], ["Gamma", "4", "All Inclusive", 500, 5],
  ["Delta", "4", "Bed & Breakfast", 300, 0], ["Epsilon", "3", "Bed & Breakfast", 200, 5], ["Zeta", "3", "Half Board", 150, 0],
  ["Eta", "5", "Bed & Breakfast", 800, 5], ["Theta", "4", "Half Board", 400, 0],
];
const today = () => base.map(([name, category, board, total, days], i) => ({
  quoteId: "q" + i, hotel: { id: "h" + i, name: name + " Hotel", location: "Antalya", category }, room: { name: "Room" }, board,
  cancellationPolicy: { freeUntilDays: days }, paymentTerms: { dueDaysBeforeCheckIn: 7 }, checkIn: "2026-12-10", checkOut: "2026-12-13", rooms: 1, nationalities: ["TR"],
  total: String(total), currency: "EUR", payment: { currency: "EUR", total: String(total) },
}));
// After #729: normalised codes, amenity keys, explicit cancellation flag, distance.
const future = () => today().map((o, i) => ({ ...o, boardCode: ["AI", "HB", "AI", "BB", "BB", "HB", "BB", "HB"][i], freeCancellation: i % 2 === 0, amenities: ["wifi", "pool", "beach", "spa", "parking", "kidsclub", "fitness", "restaurant"].slice(0, 2 + (i % 7)), distanceKm: { centre: 1 + i, airport: null } }));

let browser;
async function open({ offers, locale = "en-US", width = 1440, height = 900 }) {
  const page = await browser.newPage({ viewport: { width, height }, locale });
  const lang = locale.slice(0, 2);
  await page.route("**/api/**", route => {
    const { pathname } = new URL(route.request().url());
    const profile = { id: "ag", userId: "ag", role: "sub_agency", agencyId: "a1", language: lang };
    if (pathname === "/api/auth/session") return route.fulfill({ json: { ...profile, authenticated: true } });
    if (pathname === "/api/me") return route.fulfill({ json: profile });
    if (pathname === "/api/agency/searches") return route.fulfill({ json: { results: offers, pagination: { page: 1, limit: 50, total: offers.length, hasMore: false } } });
    return route.fulfill({ json: { items: [] } });
  });
  await page.goto(origin + "/?page=search");
  await page.getByTestId("search-submit").click();
  await expect(page.getByTestId("result-card")).toHaveCount(offers.length);
  return page;
}
const shown = page => page.getByTestId("result-card").count();
// CHANGED on purpose (UI-SEARCH-HOTEL-1 #1557, owner 29 Nov, S1.32): the summary counts hotels and room options ("X hotels · Y room options"); every mocked offer is its own hotel here, so X = Y
const count = page => page.locator("#searchResults .count");
try {
  browser = await chromium.launch();

  // 1) today's data: only groups with real data exist; nothing is invented
  let page = await open({ offers: today() });
  const groups = await page.locator("[data-testid^='filter-group-']").evaluateAll(n => n.map(g => g.dataset.testid.slice(13)));
  expect(groups, "groups from today's response").toEqual(["price", "free", "board", "star"]);
  await expect(page.getByTestId("filter-group-am"), "no amenity data -> no amenity group").toHaveCount(0);
  await expect(page.getByTestId("filter-group-dist")).toHaveCount(0);
  await expect(page.getByTestId("filter-group-type")).toHaveCount(0);
  await expect(count(page)).toHaveText("8 hotels · 8 room options");
  // #1577 step 6 (S1.32 §3, S1-373): the default order is the lowest total first; residence country and nationality are the same plain field kind
  await expect(page.getByTestId("sort-select")).toHaveValue("low");
  await expect(page.locator(".compact-nationality-details")).toHaveCount(0);
  await expect(page.getByTestId("search-nationality-0")).toBeVisible(); await expect(page.getByTestId("search-residence")).toBeVisible();
  // price range
  await page.getByTestId("filter-price").fill("500");
  await expect(count(page)).toHaveText("5 hotels · 5 room options");
  await page.getByTestId("filter-price-min").fill("300");
  await expect(count(page)).toHaveText("3 hotels · 3 room options"); // 300, 400, 500
  // chips + clear all
  await expect(page.getByTestId("filter-chip")).toHaveCount(1);
  await page.getByTestId("filter-clear").click();
  await expect(count(page)).toHaveText("8 hotels · 8 room options");
  // free cancellation (derived from the explicit freeUntilDays > 0)
  await page.getByTestId("filter-free-yes").check();
  await expect(count(page)).toHaveText("4 hotels · 4 room options");
  await expect(page.getByTestId("filter-free-yes").locator("xpath=following-sibling::span[2]")).toHaveText("4");
  // board: option counts follow the other active filters; a 0-count option is disabled
  await expect(page.getByTestId("filter-board-half board")).toBeDisabled(); // free-cancel offers are AI / BB only
  await page.getByTestId("filter-board-all inclusive").check();
  await expect(count(page)).toHaveText("2 hotels · 2 room options");
  // stars
  await page.getByTestId("filter-clear").click();
  await page.getByTestId("filter-star-5").check();
  await expect(count(page)).toHaveText("3 hotels · 3 room options");
  await page.getByTestId("filter-star-4").check();
  await expect(count(page)).toHaveText("6 hotels · 6 room options");
  // sort
  await page.getByTestId("sort-select").selectOption("low");
  await expect(page.getByTestId("result-card").first()).toContainText("Delta");
  // URL holds filters + sort and survives a new search for the same destination
  expect(new URL(page.url()).searchParams.get("f_star")).toBe("5,4");
  expect(new URL(page.url()).searchParams.get("f_sort")).toBe("low");
  await page.getByTestId("search-submit").click();
  await expect(count(page)).toHaveText("6 hotels · 6 room options");
  await page.close();

  // 2) a response without cancellation data -> the group stays hidden (unknown is neither yes nor no)
  page = await open({ offers: today().map(o => ({ ...o, cancellationPolicy: null })) });
  await expect(page.getByTestId("filter-group-free")).toHaveCount(0);
  await page.close();

  // 3) data from #729 arrives -> the extra groups appear by themselves
  page = await open({ offers: future() });
  const more = await page.locator("[data-testid^='filter-group-']").evaluateAll(n => n.map(g => g.dataset.testid.slice(13)));
  expect(more).toEqual(["price", "free", "board", "star", "am", "dist"]);
  // amenities: top 6 + "more"
  await expect(page.locator("[data-testid^='filter-am-']:not([data-testid$='more'])").locator("xpath=ancestor::label[not(@hidden)]")).toHaveCount(6);
  await page.getByTestId("filter-am-more").click();
  await expect(page.locator("[data-testid^='filter-am-']:not([data-testid$='more'])").locator("xpath=ancestor::label[not(@hidden)]")).toHaveCount(8);
  await page.getByTestId("filter-am-spa").check();
  const spaCount = future().filter(o => o.amenities.includes("spa")).length;
  await expect(count(page)).toHaveText(`${spaCount} hotels · ${spaCount} room options`);
  await page.getByTestId("filter-clear").click();
  await page.getByTestId("filter-distance").fill("3");
  await expect(count(page)).toHaveText("3 hotels · 3 room options");
  await page.getByTestId("sort-select").selectOption("distance");
  await expect(page.getByTestId("result-card").first()).toContainText("Alpha");
  await page.close();

  // 4) mobile 390: bottom sheet with "show N results"
  page = await open({ offers: future(), width: 390, height: 844 });
  await expect(page.getByTestId("filter-panel")).toBeHidden();
  await page.getByTestId("filter-toggle").click();
  await expect(page.getByTestId("filter-panel")).toBeVisible();
  await page.getByTestId("filter-free-yes").check();
  await expect(page.getByTestId("filter-apply")).toHaveText("Show 4 results");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("filter-panel")).toBeHidden();
  await expect(page.getByTestId("filter-toggle")).toHaveText("Filters (1)");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "no horizontal scroll").toBe(true);
  await page.close();

  // 5) Arabic: panel mirrored to the right edge and labels translated
  page = await open({ offers: future(), locale: "ar-SA" });
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  const panelBox = await page.getByTestId("filter-panel").boundingBox();
  const cardBox = await page.getByTestId("result-card").first().boundingBox();
  expect(panelBox.x, "panel sits on the right in RTL").toBeGreaterThan(cardBox.x);
  await expect(page.getByTestId("filter-panel").locator("h2")).toHaveText("عوامل التصفية");
  await page.close();

  console.log("ok - #730 search filters: real-data groups, counts, chips, URL, mobile sheet, RTL");
} finally {
  await browser?.close();
  await new Promise((resolve, reject) => server.close(e => e ? reject(e) : resolve()));
}
