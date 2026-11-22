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

async function openPanel(t, role, mockApi) {
  const context = await browser.newContext();
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(4000);
  await page.route(origin + "/**", async (route) => {
    const url = new URL(route.request().url());
    const { pathname } = url;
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
    if (pathname.startsWith("/api/")) {
      return route.fulfill({ json: mockApi?.(url) ?? { items: [] } });
    }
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

const bookingPath = "/api/backoffice/bookings";
const approved = {
  id: "jan-approved", booking_no: "B4B-JAN-APPROVED", status: "approved",
  check_in: "2027-01-15", check_out: "2027-01-16", currency: "EUR", total: 100,
};
const pending = { ...approved, id: "jan-pending", booking_no: "B4B-JAN-PENDING", status: "pending" };
const outside = { ...approved, id: "feb-approved", booking_no: "B4B-FEB", check_in: "2027-02-01" };

function mockDashboard(url) {
  const { pathname, searchParams } = url;
  const status = searchParams.get("status");
  if (pathname === bookingPath + "/" + approved.id) return approved;
  if (pathname === bookingPath) {
    const items = [approved, pending, outside].filter((row) =>
      (!status || row.status === status) &&
      (!searchParams.has("from") || row.check_in >= searchParams.get("from")) &&
      (!searchParams.has("to") || row.check_in <= searchParams.get("to")));
    return { items };
  }
  if (pathname === "/api/reports/sales" && searchParams.get("compare") === "1" &&
      searchParams.get("from") === "2027-01-01" && searchParams.get("to") === "2027-01-31") {
    return {
      current: { items: [], totals: { bookings: 10 } },
      previous: { items: [], totals: { bookings: 10 } },
      delta: { bookings: status === "approved" ? -7 : status === "pending" ? 0 : 3 },
    };
  }
}

async function fillPeriod(page) {
  await page.locator('input[name="from"]').fill("2027-01-01");
  await page.locator('input[name="to"]').fill("2027-01-31");
}

test("S1-114-UI3 period refreshes the tile and drills down through the scoped list to Detay", async (t) => {
  const page = await openPanel(t, "master_agency", mockDashboard);
  const tile = page.getByTestId("dash-metric-approved");
  const count = tile.locator(".metric");
  assert.equal(await count.textContent(), "2");
  await fillPeriod(page);
  await count.getByText("1", { exact: true }).waitFor();
  const [request] = await Promise.all([
    page.waitForRequest((req) => {
      const url = new URL(req.url());
      return url.pathname === bookingPath && url.searchParams.get("status") === "approved";
    }),
    tile.press("Enter"),
  ]);
  const params = new URL(request.url()).searchParams;
  assert.equal(params.get("from"), "2027-01-01");
  assert.equal(params.get("to"), "2027-01-31");
  const rows = page.getByTestId("booking-row");
  await rows.first().waitFor();
  assert.equal(await rows.count(), 1);
  assert.match(await rows.first().textContent(), /B4B-JAN-APPROVED/);
  await rows.first().getByTestId("booking-detail").click();
  await page.getByText("Rezervasyon: B4B-JAN-APPROVED", { exact: true }).waitFor();
  await page.goBack();
  await rows.first().waitFor();
  assert.equal(await rows.count(), 1);
});

test("S1-114-UI4 displays server deltas and styles negative values", async (t) => {
  const page = await openPanel(t, "system_admin", mockDashboard);
  const approvedTile = page.getByTestId("dash-metric-approved");
  await approvedTile.waitFor();
  assert.equal(await approvedTile.locator(".danger").count(), 0);
  await fillPeriod(page);
  await approvedTile.locator(".danger").filter({ hasText: "-7" }).waitFor();
  const pendingTile = page.getByTestId("dash-metric-pending");
  await pendingTile.getByText(/: 0$/).waitFor();
  assert.equal(await pendingTile.locator(".danger").count(), 0);
  await page.getByTestId("dash-metric-all").getByText(/\+3$/).waitFor();
});
