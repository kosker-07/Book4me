import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright";

const baseUrl = process.env.BASE_URL || "http://127.0.0.1:3000";
const hotelId = "00000000-0000-4000-8000-000000000102";
const timeout = 3000;

async function checkToggle(t, { initial = "active", response, errorText }) {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(timeout);

  const hotel = {
    id: hotelId,
    name: "Toggle Test Hotel",
    location: "Antalya",
    status: initial,
    room_count: 0,
    rate_plan_count: 0,
    publication_count: 0,
  };
  const requestedStatus = initial === "active" ? "inactive" : "active";
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (pathname === "/api/auth/session") {
      return route.fulfill({
        json: { authenticated: true, userId: "test-admin", role: "system_admin", agencyId: null },
      });
    }
    if (pathname === "/api/admin/hotels") {
      return route.fulfill({ json: { items: [hotel] } });
    }
    if (pathname === "/api/admin/hotels/" + hotelId && request.method() === "PATCH") {
      if (response === "abort") return route.abort("failed");
      if (response) return route.fulfill(response);
      hotel.status = request.postDataJSON().status;
      return route.fulfill({ json: hotel });
    }
    return route.fulfill({ json: { items: [] } });
  });

  await page.goto(baseUrl);
  await page.getByTestId("nav-department-product-contracts").locator("summary").click();
  await page.getByTestId("nav-hotels").click();
  const row = page.getByTestId("hotel-row-" + hotelId);
  const toggle = row.getByTestId(
    "hotel-" + (initial === "active" ? "deactivate" : "activate") + "-" + hotelId,
  );
  const patch = page.waitForRequest((request) =>
    new URL(request.url()).pathname === "/api/admin/hotels/" + hotelId &&
    request.method() === "PATCH"
  );
  await toggle.click();
  assert.deepEqual((await patch).postDataJSON(), { status: requestedStatus });

  if (errorText) {
    await page.getByText(errorText).first().waitFor({ state: "visible" });
    await row.getByRole("cell", {
      name: initial === "active" ? "Aktif" : "Pasif",
      exact: true,
    }).waitFor({ state: "visible" });
    await toggle.and(page.locator(":enabled")).waitFor({ state: "visible" });
    return;
  }

  await row.getByRole("cell", { name: "Pasif", exact: true }).waitFor({ state: "visible" });
  assert.equal(await page.locator("#toast").isVisible(), false);
}

test("HT-T1: deactivation updates the displayed status", (t) => checkToggle(t, {}));

test("HT-T2: rejected activation displays the API code and keeps the status", (t) =>
  checkToggle(t, {
    initial: "inactive",
    response: { status: 409, json: { error: "HOTEL_STATUS_CONFLICT" } },
    errorText: /HOTEL_STATUS_CONFLICT/,
  }));

test("HT-T3: server failure displays the HTTP status and keeps the status", (t) =>
  checkToggle(t, {
    response: { status: 503, contentType: "text/plain", body: "Service unavailable" },
    errorText: /\b503\b/,
  }));

test("HT-T4: network failure displays an error and leaves the toggle usable", (t) =>
  checkToggle(t, {
    response: "abort",
    errorText: /network error|ağ hatası|bağlantı hatası/i,
  }));

// Hotel detail uses a status dropdown in its edit form, so HT-T5 has no toggle to exercise.
