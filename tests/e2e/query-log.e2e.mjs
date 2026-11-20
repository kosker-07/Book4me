import assert from "node:assert/strict";
import { mkdir, stat } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const web = fileURLToPath(new URL("../../web", import.meta.url));
const origin = "http://query-log.test";
const bookingId = "ec690a80-001c-402e-a89e-22efd2e73b23";
const zeroRow = {
  created_at: "2026-11-12T10:30:00Z",
  actor_kind: "api_customer",
  agency_id: "272851aa-612a-439d-b5de-71da89cf97c3",
  check_in: "2026-12-01",
  check_out: "2026-12-05",
  rooms: 2,
  adults: 3,
  children: 1,
  nationalities: ["TR", "GB"],
  result_count: 0,
  zero_result: true,
  min_sell_price: null,
  max_sell_price: null,
  sell_currency: null,
  duration_ms: 137,
  error_code: "SUPPLIER_TIMEOUT",
  booked_booking_id: null,
};
const bookedRow = {
  ...zeroRow,
  actor_kind: "operator",
  result_count: 8,
  zero_result: false,
  min_sell_price: 121.25,
  max_sell_price: 262.75,
  sell_currency: "EUR",
  error_code: null,
  booked_booking_id: bookingId,
};
const nextRow = { ...zeroRow, duration_ms: 913, error_code: "NEXT_PAGE_FIXTURE" };

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function openApp(t, role, search = "", options = {}) {
  const { theme, ...contextOptions } = options;
  const context = await browser.newContext({ locale: "en-US", ...contextOptions });
  if (theme) await context.addInitScript((value) => localStorage.setItem("b4b-theme", value), theme);
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(3500);
  const requests = [];
  await page.route(origin + "/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path === "/api/auth/session") {
      return route.fulfill({ json: { authenticated: true, userId: "fixture-user", role } });
    }
    if (path === "/api/me") {
      return route.fulfill({ json: { canLoadProducts: false } });
    }
    if (path === "/api/dmc/permissions") {
      return route.fulfill({ json: { modules: { reservations: true, reports: true } } });
    }
    if (path === "/api/admin/query-log") {
      requests.push(url.searchParams);
      if (role !== "system_admin") return route.fulfill({ status: 403, json: { error: "forbidden" } });
      const from = url.searchParams.get("from");
      const to = url.searchParams.get("to");
      if (from && to && from > to) return route.fulfill({ status: 400, json: { error: "INVALID_QUERY_LOG_FILTER" } });
      if (from === "2026-11-21") return route.fulfill({ json: { items: [], total: 0, limit: 50, offset: 0 } });
      const offset = Number(url.searchParams.get("offset"));
      const filtered = url.searchParams.get("zeroResult") === "true";
      const items = offset === 50 ? [nextRow] : filtered ? [zeroRow] : [zeroRow, bookedRow];
      return route.fulfill({ json: { items, total: 51, limit: 50, offset } });
    }
    if (path.startsWith("/api/")) return route.fulfill({ json: { items: [] } });
    const file = resolve(web, path === "/" ? "index.html" : "." + path);
    if (!file.startsWith(web + sep) || !(await stat(file).catch(() => null))?.isFile()) {
      return route.fulfill({ status: 404, body: "" });
    }
    return route.fulfill({ path: file });
  });
  await page.goto(origin + "/" + search);
  await page.locator("#navItems button").first().waitFor({ state: "attached" });
  return { page, requests };
}

function queryLogRequest(page) {
  return page.waitForRequest((request) =>
    new URL(request.url()).pathname === "/api/admin/query-log");
}

async function expectQuery(action, page, expected) {
  const [request] = await Promise.all([queryLogRequest(page), action()]);
  assert.deepEqual(Object.fromEntries(new URL(request.url()).searchParams), expected);
}

test("system admin can open the query log from a department and inspect results", async (t) => {
  const { page } = await openApp(t, "system_admin");
  const entry = page.getByTestId("nav-query-log");
  await entry.waitFor({ state: "attached" });
  const group = page.locator('[data-testid="nav-department-reports"], [data-testid="nav-department-integrations"]').filter({ has: entry });
  await group.locator("summary").click();
  await expectQuery(() => entry.click(), page, { limit: "50", offset: "0" });
  assert.equal(new URL(page.url()).searchParams.get("page"), "query-log");

  const table = page.getByRole("table");
  const zero = table.getByRole("row").filter({ hasText: "SUPPLIER_TIMEOUT" });
  await zero.getByText("Zero result", { exact: true }).waitFor();
  assert.match(await zero.innerText(), /137/);
  const booked = table.getByRole("row").filter({ hasText: "EUR" });
  assert.match(await booked.innerText(), /121[.,]25.*262[.,]75/s);
  const link = booked.getByRole("link", { name: "Booked" });
  const destination = new URL(await link.getAttribute("href"), page.url());
  assert.equal(destination.searchParams.get("page"), "booking-detail");
  assert.equal(destination.searchParams.get("id"), bookingId);
});

test("query log deep link supports filters and pagination", async (t) => {
  const { page, requests } = await openApp(t, "system_admin", "?page=query-log");
  await page.getByText("SUPPLIER_TIMEOUT", { exact: true }).waitFor();
  assert.deepEqual(Object.fromEntries(requests[0]), { limit: "50", offset: "0" });

  await expectQuery(() => page.getByRole("button", { name: "Next", exact: true }).click(), page, {
    limit: "50", offset: "50",
  });
  await page.getByText("NEXT_PAGE_FIXTURE", { exact: true }).waitFor();

  await page.locator('input[name="from"]').fill("2026-11-01");
  await page.locator('input[name="to"]').fill("2026-11-20");
  await page.locator('select[name="actorKind"]').selectOption("api_customer");
  await page.locator('input[name="zeroResult"]').check();
  const filters = { from: "2026-11-01", to: "2026-11-20", actorKind: "api_customer", zeroResult: "true", limit: "50" };
  await expectQuery(() => page.getByRole("button", { name: "Apply filters" }).click(), page, {
    ...filters, offset: "0",
  });
  await page.getByText("SUPPLIER_TIMEOUT", { exact: true }).waitFor();
  await expectQuery(() => page.getByRole("button", { name: "Next", exact: true }).click(), page, {
    ...filters, offset: "50",
  });
  await page.getByText("NEXT_PAGE_FIXTURE", { exact: true }).waitFor();
  await expectQuery(() => page.getByRole("button", { name: "Previous", exact: true }).click(), page, {
    ...filters, offset: "0",
  });
  await page.getByText("SUPPLIER_TIMEOUT", { exact: true }).waitFor();
});

for (const role of ["master_agency", "sub_agency", "back_office"]) {
  test(role + " cannot access the query log from the sidebar or a deep link", async (t) => {
    const { page, requests } = await openApp(t, role, "?page=query-log");
    const fallback = role === "sub_agency" ? "search" : "dashboard";
    assert.equal(new URL(page.url()).searchParams.get("page"), fallback);
    assert.equal(await page.getByTestId("nav-query-log").count(), 0);
    assert.equal(requests.length, 0);
  });
}

test("query log reports invalid filters and shows an empty result after correction", async (t) => {
  const { page } = await openApp(t, "system_admin", "?page=query-log");
  await page.getByText("SUPPLIER_TIMEOUT", { exact: true }).waitFor();
  await page.locator('input[name="from"]').fill("2026-11-21");
  await page.locator('input[name="to"]').fill("2026-11-20");
  const apply = page.getByRole("button", { name: "Apply filters" });
  await apply.click();
  await page.getByText("Invalid filters. Check the date range and try again.").waitFor();
  await page.locator('input[name="to"]').fill("2026-11-22");
  await apply.click();
  await page.getByText("No queries match these filters.").waitFor();
  assert.equal(await page.getByRole("button", { name: "Next", exact: true }).count(), 0);
});

for (const [locale, direction, title] of [
  ["tr-TR", "ltr", "Sorgu kayıtları"],
  ["ar", "rtl", "سجل الاستعلامات"],
  ["ru", "ltr", "Журнал запросов"],
]) {
  test("query log is localized in " + locale, async (t) => {
    const { page } = await openApp(t, "system_admin", "?page=query-log", { locale });
    await page.getByRole("heading", { name: title, exact: true }).waitFor();
    await page.getByRole("table").waitFor();
    assert.equal(await page.locator("html").getAttribute("dir"), direction);
  });
}

for (const width of [1440, 390]) {
  for (const theme of ["light", "dark"]) {
    test("query log fits " + width + "px in " + theme + " mode", async (t) => {
      const { page } = await openApp(t, "system_admin", "?page=query-log", {
        theme, viewport: { width, height: 844 },
      });
      await page.getByRole("table").waitFor();
      assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      const directory = process.env.QUERY_LOG_SCREENSHOTS;
      if (directory) {
        await mkdir(directory, { recursive: true });
        await page.screenshot({ path: resolve(directory, theme + "-" + width + ".png"), fullPage: true });
      }
    });
  }
}
