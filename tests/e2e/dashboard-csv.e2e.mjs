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
    await page.getByTestId("dash-preset-custom").click(); // #732: presets first, the two date inputs sit behind "Custom"
    // CHANGED on purpose (UI-INV-2 #1543, S1-349): the date fields open the bed4book calendar, so they are text fields marked data-date (value still ISO)
    const from = page.locator('input[name="from"][data-date]');
    const to = page.locator('input[name="to"][data-date]');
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

const created = (daysAgo) => new Date(Date.now() - daysAgo * 864e5).toISOString();
const priced = (row, eur) => ({ ...row, created_at: created(3), total: String(eur), total_eur: String(eur) });
function mockDashboard(url) {
  const { pathname, searchParams } = url;
  const status = searchParams.get("status");
  const all = [approved, pending, outside];
  const scoped = (rows) => rows.filter((row) =>
    (!status || row.status === status) &&
    (!searchParams.has("from") || row.check_in >= searchParams.get("from")) &&
    (!searchParams.has("to") || row.check_in <= searchParams.get("to")));
  if (pathname === bookingPath + "/" + approved.id) return approved;
  if (pathname === bookingPath) return { items: scoped(all) };
  if (pathname === "/api/reports/sales" && searchParams.get("compare") === "1") {
    const jan = searchParams.get("from") === "2027-01-01";
    return {
      current: { items: jan ? scoped(all).map((row) => priced(row, 100)) : [], totals: {} },
      previous: { items: jan ? [priced({ ...approved, check_in: "2026-12-10" }, 300)] : [], totals: {} },
      delta: {},
    };
  }
  if (pathname === "/api/reports/sales") return { items: scoped(all).map((row) => priced(row, 100)), totals: {} };
}

async function fillPeriod(page) {
  await page.getByTestId("dash-preset-custom").click();
  await page.locator('input[name="from"]').fill("2027-01-01");
  await page.locator('input[name="to"]').fill("2027-01-31");
}

// #732: the per-status tiles of the old dashboard are gone (the owner's complaint). The two checks below keep what they protected:
// a number drills down through the scoped list to the booking detail, and a negative change against the previous period is styled.
test("S1-114-UI3 a dashboard number drills down through the scoped list to Detay", async (t) => {
  const page = await openPanel(t, "master_agency", mockDashboard);
  const pendingTile = page.getByTestId("dash-need-pending");
  await pendingTile.getByText("Oldest: 3 d").waitFor();
  assert.equal(await pendingTile.locator(".dash-tile-count").textContent(), "1");
  await fillPeriod(page);
  const open = page.getByTestId("dash-sales-open");
  await open.getByText("2 bookings").waitFor();
  const [request] = await Promise.all([
    page.waitForRequest((req) => new URL(req.url()).pathname === bookingPath),
    open.press("Enter"),
  ]);
  const params = new URL(request.url()).searchParams;
  assert.equal(params.get("from"), "2027-01-01");
  assert.equal(params.get("to"), "2027-01-31");
  const rows = page.getByTestId("booking-row");
  await rows.first().waitFor();
  assert.equal(await rows.count(), 2);
  assert.match(await rows.first().textContent(), /B4B-JAN-APPROVED/);
  await rows.first().getByTestId("booking-detail").click();
  await page.getByText("Rezervasyon: B4B-JAN-APPROVED", { exact: true }).waitFor();
  await page.goBack();
  await rows.first().waitFor();
  assert.equal(await rows.count(), 2);
});

test("S1-114-UI4 shows the change against the previous period and styles a decrease", async (t) => {
  const page = await openPanel(t, "system_admin", mockDashboard);
  const delta = page.getByTestId("dash-delta");
  await delta.waitFor();
  assert.equal(await delta.evaluate((node) => node.classList.contains("is-down")), false);
  await fillPeriod(page);
  await page.waitForFunction(() => document.querySelector('[data-testid="dash-delta"]')?.classList.contains("is-down"));
  // this period: two January bookings x 100 EUR; previous period: one booking x 300 EUR
  assert.equal(await delta.textContent(), "-€100 vs previous period");
});
