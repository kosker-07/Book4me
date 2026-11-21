import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const web = fileURLToPath(new URL("../../web", import.meta.url));
const origin = "http://dashboard-csv.test";
const csvPath = "/api/reports/sales.csv";
const csv = "booking_no,status\r\nB4B-JAN,approved\r\n";
let browser;

before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function openPanel(t, role) {
  const context = await browser.newContext();
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(4000);
  await page.route(origin + "/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/auth/session") {
      return route.fulfill({ json: { authenticated: true, userId: "fixture-user", role } });
    }
    if (pathname === "/api/dmc/permissions") {
      return route.fulfill({ json: { modules: { reservations: true, reports: true } } });
    }
    if (pathname === csvPath) {
      return role === "sub_agency"
        ? route.fulfill({ status: 403, json: { error: "forbidden" } })
        : route.fulfill({ contentType: "text/csv", body: csv });
    }
    if (pathname.startsWith("/api/")) return route.fulfill({ json: { items: [] } });
    const file = resolve(web, pathname === "/" ? "index.html" : "." + pathname);
    if (!file.startsWith(web + sep) || !(await stat(file).catch(() => null))?.isFile()) {
      return route.fulfill({ status: 404, body: "" });
    }
    return route.fulfill({ path: file });
  });
  await page.goto(origin + "/?page=dashboard");
  await page.locator("#navItems button").first().waitFor({ state: "attached" });
  return page;
}

for (const role of ["master_agency", "system_admin"]) {
  test("S1-114-UI1 " + role + " exports the Panel date range", async (t) => {
    const page = await openPanel(t, role);
    const from = page.locator('input[name="from"][type="date"]');
    const to = page.locator('input[name="to"][type="date"]');
    assert.ok(await from.evaluate((input) => input.labels?.[0]?.textContent.trim()));
    assert.ok(await to.evaluate((input) => input.labels?.[0]?.textContent.trim()));
    await from.fill("2027-01-01");
    await to.fill("2027-01-31");
    const [request, download] = await Promise.all([
      page.waitForRequest((request) => new URL(request.url()).pathname === csvPath),
      page.waitForEvent("download"),
      page.getByTestId("dashboard-csv").click(),
    ]);
    assert.equal(new URL(request.url()).search, "?from=2027-01-01&to=2027-01-31");
    assert.equal(await readFile(await download.path(), "utf8"), csv);
  });
}

test("S1-114-UI2 sub-agency dashboard deep link exposes no CSV control", async (t) => {
  const page = await openPanel(t, "sub_agency");
  assert.equal(new URL(page.url()).searchParams.get("page"), "search");
  assert.equal(await page.getByTestId("dashboard-csv").count(), 0);
  assert.equal(await page.evaluate(async (path) => (await fetch(path)).status, csvPath), 403);
});
