// Run against a local static server serving web/ at its root.
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { expect } from "playwright/test";

const base = process.env.BASE_URL || "http://127.0.0.1:3999/";
const agencyId = "00000000-0000-4000-8000-000000000002";
const profile = { authenticated: true, role: "sub_agency", userId: agencyId, agencyId, language: "en" };

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function withBooking(detail, run) {
  const page = await browser.newPage({ locale: "en-US" });
  try {
    await page.route("**/api/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/auth/session" || path === "/api/me") return route.fulfill({ json: profile });
      if (path === "/api/agency/bookings/booking-test") {
        return route.fulfill({ json: {
          id: "booking-test", booking_no: "B4B-HISTORY", status: "cancelled", total: 220, currency: "EUR",
          check_in: "2026-12-01", check_out: "2026-12-02", ...detail,
        } });
      }
      return route.fulfill({ json: {} });
    });
    await page.goto(new URL("?page=booking-detail&id=booking-test", base).href);
    await expect(page.getByText(/B4B-HISTORY/).first()).toBeVisible();
    await run(page);
  } finally {
    await page.close();
  }
}

test("S1-112c lists both agency booking status changes in time order", async () => {
  await withBooking({ history: [
    { kind: "status", from_status: "pending", to_status: "approved", created_at: "2026-11-19T09:00:00Z" },
    { kind: "status", from_status: "approved", to_status: "cancelled", created_at: "2026-11-19T10:00:00Z" },
  ] }, async (page) => {
    const events = page.getByTestId("booking-history").getByRole("listitem");
    await expect(events).toHaveCount(2);
    await expect(events.nth(0).locator("time")).toHaveAttribute("datetime", "2026-11-19T09:00:00Z");
    await expect(events.nth(1).locator("time")).toHaveAttribute("datetime", "2026-11-19T10:00:00Z");
  });
});

test("S1-112d shows the agency charge, reversal, and zero balance", async () => {
  await withBooking({ payments: [
    { date: "2026-11-19T09:00:00Z", type: "booking", amountMinor: 22000, currency: "EUR", reversal: false },
    { date: "2026-11-19T10:00:00Z", type: "reversal", amountMinor: -22000, currency: "EUR", reversal: true },
  ] }, async (page) => {
    const rows = page.getByTestId("booking-payments").locator("tbody").getByRole("row");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText(/220[.,]00/);
    await expect(rows.nth(1)).toContainText(/-\s*€?\s*220[.,]00/);
    await expect(page.getByTestId("booking-payment-balance")).toContainText(/\b0[.,]00/);
  });
});

test("S1-112d shows the empty state when there are no payments", async () => {
  await withBooking({ payments: [] }, async (page) => {
    await expect(page.getByTestId("booking-payments-empty")).toBeVisible();
    await expect(page.getByTestId("booking-payments").getByRole("table")).toHaveCount(0);
  });
});
