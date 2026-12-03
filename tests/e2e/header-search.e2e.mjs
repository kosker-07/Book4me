// Run against a local static server serving web/ at its root.
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import { gotoReady } from "./_ready.mjs"; // CI-WEB-FLAKE-1 (#1595): wait for the app's first render after goto

const __filename = fileURLToPath(import.meta.url);
const web = resolve(__filename, "../../../web");
const origin = "http://header-search.test";
const base = origin + "/app/";
const profile = { authenticated: true, userId: "dmc-user", agencyId: "dmc-a", role: "master_agency", language: "en" };
const bookings = ["dmc-a", "dmc-a", "dmc-b"].map((agency, index) => ({
  agency,
  booking: {
    id: "booking-" + index, booking_no: "B4B-00" + index,
    guest_first_name: "Deniz", guest_last_name: "Yilmaz",
    hotel_name: "Test Hotel", check_in: "2027-01-10", check_out: "2027-01-11",
    status: "approved", total: "100", currency: "EUR",
  },
}));

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function openSearch(t) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  t.after(() => page.close());
  const queries = [];
  const details = [];
  await page.route(origin + "/**", async (route) => {
    const url = new URL(route.request().url());
    const { pathname } = url;
    if (["/api/auth/session", "/api/me"].includes(pathname)) return route.fulfill({ json: profile });
    if (pathname === "/api/dmc/permissions") return route.fulfill({ json: { modules: { reservations: true } } });
    if (pathname === "/api/search") {
      const query = url.searchParams.get("q");
      queries.push(query);
      // Model the API contract. Server integration tests cover tenant enforcement.
      const items = bookings.filter(({ agency, booking }) =>
        agency === profile.agencyId && booking.guest_last_name.toLowerCase().includes(query),
      ).map(({ booking }) => ({ ...booking, supplier_agency_id: "private-id", seller_legal_name: "Private Supplier" }));
      return route.fulfill({ json: { items, limit: 20 } });
    }
    if (pathname === "/api/backoffice/bookings/booking-0") {
      details.push(pathname);
      return route.fulfill({ json: bookings[0].booking });
    }
    if (pathname.startsWith("/api/")) return route.fulfill({ json: { items: [] } });
    // Serve static files from web/ root: strip leading /app/ if present
    let filePath = pathname;
    if (filePath.startsWith("/app/")) filePath = filePath.slice(4); // remove "/app"
    if (filePath === "/") filePath = "/index.html";
    const file = resolve(web, "." + filePath);
    if (!file.startsWith(web + sep) || !(await stat(file).catch(() => null))?.isFile()) {
      return route.fulfill({ status: 404, body: "" });
    }
    return route.fulfill({ path: file });
  });
  await gotoReady(page, base);
  await page.locator("#headerNav button").first().waitFor({ state: "attached" });
  await page.locator("#globalSearchBtn").click({ timeout: 3000 });
  return { page, queries, details, box: page.locator("#globalSearchBox"), input: page.locator("#globalSearchInput") };
}

test("G1a debounced search shows only the scoped rows and public fields", async (t) => {
  const { box, input, queries } = await openSearch(t);
  await input.fill("yilmaz");
  const hits = box.getByRole("link");
  await hits.first().waitFor({ timeout: 3000 });
  assert.deepEqual(queries, ["yilmaz"]);
  assert.equal(await hits.count(), 2);
  const contents = await box.innerText();
  for (const text of ["B4B-000", "B4B-001", "Deniz Yilmaz", "Test Hotel", "2027-01-10"])
    assert.ok(contents.includes(text), text);
  assert.doesNotMatch(await box.innerHTML(), /B4B-002|private-id|Private Supplier|supplier_agency_id|seller_legal_name/);
});

test("G1b Enter requests the typed query and renders results", async (t) => {
  const { box, input, queries } = await openSearch(t);
  await input.fill("yilm");
  await input.press("Enter");
  await box.getByRole("link", { name: /B4B-000/ }).waitFor({ timeout: 3000 });
  assert.deepEqual(queries, ["yilm"]);
});

test("G1c one character shows a hint and sends no request", async (t) => {
  const { box, input, queries } = await openSearch(t);
  await input.fill("y");
  await input.press("Enter");
  await box.getByText(/at least 2 characters/i).waitFor({ timeout: 3000 });
  await input.page().waitForTimeout(400);
  assert.deepEqual(queries, []);
});

test("G1d empty results leave the current screen untouched", async (t) => {
  const { page, box, input } = await openSearch(t);
  const title = page.locator("#pageTitle");
  const originalTitle = await title.innerText();
  const originalUrl = page.url();
  await input.fill("unmatched");
  await box.getByText(/no (matching )?(bookings|results)/i).waitFor({ timeout: 3000 });
  assert.equal(await title.innerText(), originalTitle);
  assert.equal(page.url(), originalUrl);
});

test("G1e choosing a hit opens the existing booking detail view", async (t) => {
  const { page, box, input, details } = await openSearch(t);
  await input.fill("yilmaz");
  await box.getByRole("link", { name: /B4B-000/ }).click({ timeout: 3000 });
  await page.getByText("Rezervasyon: B4B-000", { exact: true }).waitFor({ timeout: 3000 });
  assert.deepEqual(details, ["/api/backoffice/bookings/booking-0"]);
});
