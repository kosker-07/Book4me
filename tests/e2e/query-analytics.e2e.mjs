import assert from "node:assert/strict";
import { mkdir, stat } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const web = fileURLToPath(new URL("../../web", import.meta.url));
const screenshots = fileURLToPath(new URL("./screenshots/query-analytics-log1b/", import.meta.url));
const origin = "http://query-analytics.test";
const ownHotel = "f062fd87-ca80-4ef4-acdc-6c83943de091";
const otherHotel = "ec690a80-001c-402e-a89e-22efd2e73b23";
const ownAgency = "272851aa-612a-439d-b5de-71da89cf97c3";
const otherAgency = "dd9dbbc9-5887-4ace-9933-64be70a17820";
const date = "2026-11-18";
const own = {
  demand: [{ date, hotelId: ownHotel, searches: 7, rooms: 12 }],
  "lost-demand": [{ date, regionId: "R1", searches: 7, zeroResultSearches: 3 }],
  "look-to-book": [{ agencyId: ownAgency, actorKind: "dmc", searches: 7, bookings: 2, lookToBook: 3.5 }],
};
const other = {
  demand: { date, hotelId: otherHotel, searches: 4, rooms: 5 },
  "lost-demand": { date, regionId: "R2", searches: 4, zeroResultSearches: 4 },
  "look-to-book": { agencyId: otherAgency, actorKind: "sub_agency", searches: 4, bookings: 0, lookToBook: null },
};

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function openApp(t, { role = "system_admin", addon = true, startPage = "query-analytics", theme, viewport } = {}) {
  const context = await browser.newContext({ locale: "en-US", viewport });
  t.after(() => context.close());
  if (theme) await context.addInitScript((value) => localStorage.setItem("b4b-theme", value), theme);
  const page = await context.newPage();
  page.setDefaultTimeout(3500);
  const requests = [];
  await page.route(origin + "/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path === "/api/auth/session") {
      return route.fulfill({ json: { authenticated: true, userId: "fixture-user", role } });
    }
    if (path === "/api/me") return route.fulfill({ json: { canLoadProducts: false } });
    if (path === "/api/dmc/permissions") {
      return route.fulfill({ json: { modules: { reservations: true, reports: true } } });
    }
    const analytics = /^\/api\/(admin|dmc)\/query-analytics\/(demand|lost-demand|look-to-book)$/.exec(path);
    if (analytics) {
      const [, scope, metric] = analytics;
      requests.push(url);
      if (scope !== (role === "system_admin" ? "admin" : "dmc")) {
        return route.fulfill({ status: 403, json: { error: "forbidden" } });
      }
      if (scope === "dmc" && !addon) {
        return route.fulfill({ status: 403, json: { error: "ADDON_REQUIRED" } });
      }
      const from = url.searchParams.get("from");
      const to = url.searchParams.get("to");
      if (from && to && from > to) {
        return route.fulfill({ status: 400, json: { error: "INVALID_DATE_RANGE" } });
      }
      const items = scope === "admin" ? [...own[metric], other[metric]] : own[metric];
      return route.fulfill({ json: { items } });
    }
    if (path.startsWith("/api/")) return route.fulfill({ json: { items: [] } });
    const file = resolve(web, path === "/" ? "index.html" : "." + path);
    if (!file.startsWith(web + sep) || !(await stat(file).catch(() => null))?.isFile()) {
      return route.fulfill({ status: 404, body: "" });
    }
    return route.fulfill({ path: file });
  });
  await page.goto(origin + "/" + (startPage ? "?page=" + startPage : ""));
  await page.locator("#navItems button").first().waitFor({ state: "attached" });
  return { page, requests };
}

function rowFor(page, value) {
  return page.getByRole("table").getByRole("row").filter({ hasText: value });
}

async function expectCells(row, ...values) {
  for (const value of values) {
    await row.getByRole("cell", { name: value, exact: true }).waitFor();
  }
}

test("operator opens query analytics from navigation and sees all three reports", async (t) => {
  const { page, requests } = await openApp(t, { startPage: "" });
  const entry = page.getByTestId("nav-query-analytics");
  await entry.waitFor({ state: "attached" });
  const department = page.locator("#navItems details").filter({ has: entry });
  await department.locator("summary").click();
  await entry.click();
  assert.equal(new URL(page.url()).searchParams.get("page"), "query-analytics");
  await page.getByRole("tab", { name: "Demand", exact: true }).waitFor();
  await expectCells(rowFor(page, ownHotel), "7", "12");
  await expectCells(rowFor(page, otherHotel), "4", "5");

  await page.getByRole("tab", { name: "Lost demand", exact: true }).click();
  await expectCells(rowFor(page, "R1"), "7", "3");

  await page.getByRole("tab", { name: "Look-to-book", exact: true }).click();
  await expectCells(rowFor(page, ownAgency), "3.5");
  await expectCells(rowFor(page, otherAgency), "0", "—");
  for (const metric of Object.keys(own)) {
    assert.ok(requests.some(({ pathname }) => pathname === "/api/admin/query-analytics/" + metric));
  }
});

test("DMC with the add-on sees its navigation entry and its own demand rows", async (t) => {
  const { page, requests } = await openApp(t, { role: "master_agency" });
  await page.getByTestId("nav-query-analytics").waitFor({ state: "attached" });
  await expectCells(rowFor(page, ownHotel), "7", "12");
  assert.equal(await rowFor(page, otherHotel).count(), 0);
  assert.ok(requests.some(({ pathname }) => pathname === "/api/dmc/query-analytics/demand"));
  assert.ok(requests.every(({ pathname }) => pathname.startsWith("/api/dmc/")));
});

test("DMC without the add-on gets a notice without navigation or a table", async (t) => {
  const { page, requests } = await openApp(t, { role: "master_agency", addon: false });
  await page.getByText(/add-on (?:is )?not enabled/i).waitFor();
  assert.equal(await page.getByRole("table").count(), 0);
  assert.equal(await page.getByTestId("nav-query-analytics").count(), 0);
  assert.ok(requests.some(({ pathname }) => pathname === "/api/dmc/query-analytics/demand"));
});

test("a reversed date range reaches the API and shows an inline date error", async (t) => {
  const { page } = await openApp(t);
  await expectCells(rowFor(page, ownHotel), "7", "12");
  await page.locator('input[name="from"]').fill("2026-11-21");
  await page.locator('input[name="to"]').fill("2026-11-20");
  const [response] = await Promise.all([
    page.waitForResponse((candidate) =>
      new URL(candidate.url()).pathname === "/api/admin/query-analytics/demand" && candidate.status() === 400,
      { timeout: 3500 }),
    page.getByRole("button", { name: "Apply filters" }).click(),
  ]);
  assert.deepEqual(Object.fromEntries(new URL(response.url()).searchParams), {
    from: "2026-11-21", to: "2026-11-20",
  });
  await page.getByText(/invalid date range|check the date range/i).waitFor();
});

for (const width of [1440, 390]) {
  for (const theme of ["light", "dark"]) {
    test(`query analytics fits ${width}px in ${theme} mode`, async (t) => {
      const { page } = await openApp(t, { theme, viewport: { width, height: 844 } });
      assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
      for (const [name, rowValue] of [
        ["Demand", ownHotel],
        ["Lost demand", "R1"],
        ["Look-to-book", ownAgency],
      ]) {
        await page.getByRole("tab", { name, exact: true }).click();
        await rowFor(page, rowValue).waitFor();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, name);
        if (process.env.QUERY_ANALYTICS_SCREENSHOTS === "1") {
          await mkdir(screenshots, { recursive: true });
          const report = name.toLowerCase().replaceAll(" ", "-");
          await page.screenshot({ path: resolve(screenshots, `${width}-${theme}-${report}.png`), fullPage: true });
        }
      }
    });
  }
}
