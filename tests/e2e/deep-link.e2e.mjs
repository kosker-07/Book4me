// Run against a local static server serving web/ at its root.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { expect } from "playwright/test";
import { chromium } from "playwright";

const base = process.env.BASE_URL || "http://127.0.0.1:3999/";
const userId = "00000000-0000-4000-8000-000000000001";
const agencyId = "00000000-0000-4000-8000-000000000002";
const secondUserId = "00000000-0000-4000-8000-000000000003";
const booking = {
  id: "booking-test",
  booking_no: "B4B-DEEP-LINK",
  hotel_name: "Test Hotel",
  check_in: "2026-12-01",
  check_out: "2026-12-02",
  status: "confirmed",
  total: 120,
  currency: "EUR",
};
const hotel = { id: "hotel-test", name: "Test Hotel", status: "active" };

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

function link(page, id) {
  const url = new URL(base);
  url.searchParams.set("page", page);
  if (id) url.searchParams.set("id", id);
  return url.href;
}

async function withSession({ role = "system_admin", signedIn = true } = {}, run) {
  const context = await browser.newContext({ locale: "en-US" });
  context.setDefaultTimeout(5000);
  const requests = [];
  const profile = { userId, role, agencyId: role === "system_admin" ? null : agencyId };
  try {
    await context.route("**/api/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      requests.push(path);
      switch (path) {
        case "/api/auth/session":
          return route.fulfill({ json: { ...profile, authenticated: signedIn } });
        case "/api/auth/login":
          signedIn = true;
          return route.fulfill({ json: { user: { ...profile, id: profile.userId } } });
        case "/api/me":
          return route.fulfill({ json: profile });
        case "/api/dmc/permissions":
          return route.fulfill({ json: { modules: { hotel: false } } });
        case "/api/backoffice/bookings":
          return route.fulfill({ json: { items: [booking] } });
        case "/api/backoffice/bookings/" + booking.id:
          return route.fulfill({ json: booking });
        case "/api/admin/hotels":
          return route.fulfill({ json: { items: [hotel] } });
        default:
          return route.fulfill({ json: {} });
      }
    });

    const page = await context.newPage();
    await run({ page, context, requests, profile });
  } finally {
    await context.close();
  }
}

async function expectBookings(page) {
  await expect(page.getByTestId("nav-department-reservations")).toHaveAttribute("open", "");
  await expect(page.getByTestId("nav-bookings")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("booking-row")).toContainText(booking.booking_no);
  await expect(page).toHaveURL(link("bookings"));
}

test("S1-110-DL1 opens a shareable Reservations link", async () => {
  await withSession({}, async ({ page }) => {
    await page.goto(link("bookings"));
    await expectBookings(page);
  });
});

test("S1-110-DL2 shares and restores the same booking detail", async () => {
  await withSession({}, async ({ page, context }) => {
    await page.goto(base);
    await page.getByTestId("nav-department-reservations").locator("summary").click();
    await page.getByTestId("nav-bookings").click();
    await page.getByTestId("booking-detail").click();
    const detailUrl = link("booking-detail", booking.id);
    await expect(page).toHaveURL(detailUrl);
    await expect(page.getByText("Rezervasyon: " + booking.booking_no, { exact: true })).toBeVisible();

    await page.reload();
    await expect(page.getByText("Rezervasyon: " + booking.booking_no, { exact: true })).toBeVisible();
    await expect(page).toHaveURL(detailUrl);

    const secondScreen = await context.newPage();
    await secondScreen.goto(detailUrl);
    await expect(secondScreen.getByText("Rezervasyon: " + booking.booking_no, { exact: true })).toBeVisible();
    await expect(secondScreen).toHaveURL(detailUrl);
  });
});

for (const [role, start] of [["sub_agency", "search"], ["master_agency", "dashboard"]]) {
  test("S1-110-DL3 rejects forbidden Hotels links for " + role, async () => {
    await withSession({ role }, async ({ page, requests }) => {
      await page.goto(link("hotels"));
      await expect(page.getByTestId("nav-" + start)).toHaveAttribute("aria-current", "page");
      assert.equal(requests.some((path) => /^\/api\/(admin|backoffice|dmc)\/hotels(?:\/|$)/.test(path)), false);
    });
  });
}

test("S1-110-DL4 resumes the requested route after sign-in", async () => {
  await withSession({ signedIn: false }, async ({ page, requests }) => {
    await page.goto(link("bookings"));
    await expect(page.getByTestId("login-submit")).toBeVisible();
    assert.equal(requests.includes("/api/backoffice/bookings"), false);
    await page.getByTestId("login-email").fill("operator@example.test");
    await page.getByTestId("login-password").fill("browser-test-password");
    await page.getByTestId("login-submit").click();
    await expectBookings(page);
  });
});

test("S1-110 restores the previous and next screens through browser history", async () => {
  await withSession({}, async ({ page }) => {
    await page.goto(base);
    await page.getByTestId("nav-department-reservations").locator("summary").click();
    await page.getByTestId("nav-bookings").click();
    await page.getByTestId("nav-department-product-contracts").locator("summary").click();
    await page.getByTestId("nav-hotels").click();
    await expect(page).toHaveURL(link("hotels"));
    await expect(page.getByTestId("hotel-row-" + hotel.id)).toBeVisible();
    await page.goBack();
    await expectBookings(page);
    await page.goForward();
    await expect(page).toHaveURL(link("hotels"));
    await expect(page.getByTestId("hotel-row-" + hotel.id)).toBeVisible();
  });
});

test("S1-111-COL1 remembers column choices per list and signed-in user", async () => {
  await withSession({}, async ({ page, profile }) => {
    for (const [route, rowId, header, value] of [
      ["bookings", "booking-row", /^(Otel|Hotel)$/, booking.hotel_name],
      ["hotels", "hotel-row-" + hotel.id, /^(Otel|Hotel)$/, hotel.name],
    ]) {
      await page.goto(base);
      const department = route === "bookings" ? "reservations" : "product-contracts";
      await page.getByTestId("nav-department-" + department).locator("summary").click();
      await page.getByTestId("nav-" + route).click();

      const column = page.locator("table.list th").filter({ hasText: header });
      const cell = page.getByTestId(rowId).getByRole("cell", { name: value, exact: true });
      const openColumns = () => page.getByText(/^(Columns|Choose columns|Sütunlar|Sütun seçimi)$/i, { exact: true }).click();
      const choice = page.getByRole("checkbox", { name: header });
      await expect(column).toBeVisible();
      await expect(cell).toBeVisible();
      await openColumns();
      await expect(choice).toBeChecked();
      await choice.uncheck();
      await expect(column).toHaveCount(0);
      await expect(cell).toHaveCount(0);
      await page.reload();
      await expect(page.getByTestId(rowId)).toBeVisible();
      await expect(column).toHaveCount(0);
    }

    profile.userId = secondUserId;
    await page.reload();
    await expect(page.locator("table.list th").filter({ hasText: /^(Otel|Hotel)$/ })).toBeVisible();

    profile.userId = userId;
    await page.reload();
    await expect(page.getByTestId("hotel-row-" + hotel.id)).toBeVisible();
    await expect(page.locator("table.list th").filter({ hasText: /^(Otel|Hotel)$/ })).toHaveCount(0);
    await page.getByText(/^(Columns|Choose columns|Sütunlar|Sütun seçimi)$/i, { exact: true }).click();
    await page.getByRole("checkbox", { name: /^(Otel|Hotel)$/ }).check();
    await expect(page.locator("table.list th").filter({ hasText: /^(Otel|Hotel)$/ })).toBeVisible();
  });
});
