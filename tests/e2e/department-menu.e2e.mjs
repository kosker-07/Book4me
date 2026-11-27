// Run against a local static server serving web/ at its root.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";

const base = process.env.BASE_URL || "http://127.0.0.1:3999/";
const userId = "00000000-0000-4000-8000-000000000001";
const hotel = { id: "hotel-test", name: "Test Hotel", status: "active" };
const agencyId = "00000000-0000-4000-8000-000000000002";

const dmcModules = {
  hotel: true, transfer: true, tour: true, reservations: true,
  finance: true, reports: true, flight: true,
};

const scenarios = [
  {
    name: "S1-010 operator departments",
    role: "system_admin",
    // S1.2: all departments of the specification stay in the menu; the ones without a built screen are muted (not clickable).
    expected: [
      "Dashboard", "Management", "Reservations", "Product & Contracts",
      "Distribution & Pricing", "Finance", "Commercial", "Operations",
      "Flight", "Integrations", "Reports", "HR",
    ],
  },
  {
    name: "S1-020 DMC with enabled modules and no Flight screen",
    role: "master_agency",
    modules: dmcModules,
    expected: [
      "Dashboard", "My Products", "Reservations", "Operations", "Finance",
      "My Sub-agencies", "Management", "Reports",
    ],
  },
  {
    name: "S1-020 DMC with finance and transfer disabled",
    role: "master_agency",
    modules: { ...dmcModules, finance: false, transfer: false },
    expected: [
      "Dashboard", "My Products", "Reservations", "Operations",
      "My Sub-agencies", "Management", "Reports",
    ],
  },
  {
    name: "S1-022 standard sub-agency",
    role: "sub_agency",
    canLoadProducts: false,
    expected: ["Search", "Reservations", "Account statement" /* CHANGED on purpose (#887): own statement */, "Finance", "Requests" /* CHANGED on purpose (#1131 review): any user sees its development requests (S1.20) */, "Account"],
  },
  {
    name: "S1-022 sub-agency with the product-loading field absent",
    role: "sub_agency",
    expected: ["Search", "Reservations", "Account statement" /* CHANGED on purpose (#887): own statement */, "Finance", "Requests" /* CHANGED on purpose (#1131 review): any user sees its development requests (S1.20) */, "Account"],
  },
  {
    name: "S1-022 sub-agency with product loading",
    role: "sub_agency",
    canLoadProducts: true,
    expected: ["Search", "My Products", "Reservations", "Account statement" /* CHANGED on purpose (#887) */, "Finance", "Requests" /* CHANGED on purpose (#1131 review) */, "Account"],
  },
];

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

for (const { name, role, canLoadProducts, modules, expected } of scenarios) {
  test(name, async (t) => {
    const page = await browser.newPage({ locale: "en-US", viewport: { width: 1440, height: 900 } });
    try {
      const profile = {
        userId,
        role,
        agencyId: role === "system_admin" ? null : agencyId,
        language: "en",
      };
      await page.route("**/api/**", async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path === "/api/auth/session") {
          return route.fulfill({ json: { ...profile, authenticated: true } });
        }
        if (path === "/api/dmc/permissions") return route.fulfill({ json: { modules } });
        if (path === "/api/me") return route.fulfill({ json: { ...profile, canLoadProducts } });
        if (path === "/api/admin/hotels") return route.fulfill({ json: { items: [hotel] } });
        if (path === "/api/admin/hotels/" + hotel.id) return route.fulfill({ json: hotel });
        return route.fulfill({ json: {} });
      });

      await page.goto(base);
      await page.locator("#sidebar").waitFor({ state: "visible" });
      const items = page.locator("#navItems > :visible");
      await items.first().waitFor({ state: "visible" });
      const labels = await items.evaluateAll((entries) => entries.map((item) =>
        (item.querySelector("summary") || item.querySelector(".nav-label") || item).innerText.trim(),
      ));

      await t.test("visible top-level labels match the spec in order", () => assert.deepEqual(labels, expected));

      if (role === "sub_agency") {
        assert.equal(await page.locator("#headerNav [data-go]:visible").count(), 0);
      }

      if (modules) {
        // placeholder screens ("Yakında") are never rendered as clickable items; the department itself stays, muted
        assert.equal(await page.getByTestId("nav-soon-transfer").count(), 0);
        assert.equal(await page.getByTestId("nav-soon-tour").count(), 0);
        // CHANGED on purpose (tech lead 26 Nov, #756 follow-up items 2 and 4): Operations used to be one disabled row. It is now a DMC area with a landing page
        // and its first module, Transfers (V1), is the dimmed, non-clickable entry: the muted state moved from the department to the module that has no screen.
        // CHANGED on purpose (#906): Transfers has its screen now. With the transfer module on it is a normal link; with it off it stays the dimmed entry.
        // CHANGED on purpose (#1191): Tours has its screen too, so Operations is a normal group (Tours stays a link while the tour module is on) and a switched-off
        // module is simply not listed, like every other switched-off module. The dimmed Transfers row only existed while the whole department had no screen.
        assert.equal(await page.getByTestId("nav-pending-transfers").count(), 0);
        assert.equal(await page.getByTestId("nav-department-operations").count(), 1);
      }

      if (modules?.finance) {
        await t.test("DMC uses the sidebar to reach its sub-agencies and credit approvals", async () => {
          assert.equal(await page.locator("#headerNav [data-go]:visible").count(), 0);
          // CHANGED on purpose (tech lead 26 Nov, #756 follow-up item 2): My Sub-agencies is a department area now (landing page + its module), not a flat item:
          // open the area first, then the module link.
          await page.getByTestId("nav-department-dmc-subagencies").locator("summary").click();
          const subagencies = page.getByTestId("nav-dmc-subagencies");
          await subagencies.click();
          assert.equal(await subagencies.getAttribute("aria-current"), "page");
          assert.equal(await page.locator("#pageTitle").innerText(), "My Sub-agencies");
          const finance = page.getByTestId("nav-department-finance");
          await finance.locator("summary").click();
          const approvals = finance.getByTestId("nav-dmc-approvals");
          await approvals.click();
          assert.equal(await approvals.getAttribute("aria-current"), "page");
        });
      }

      if (role === "system_admin") {
        await t.test("operator navigates to hotels from Product & Contracts", async () => {
          assert.equal(await page.locator("#headerNav [data-go]:visible").count(), 0);
          const management = page.getByTestId("nav-department-management");
          assert.equal(await management.getByTestId("nav-dashboard").count(), 0);
          const panel = page.locator("#navItems > [data-testid=nav-dashboard]");
          assert.equal(await panel.getAttribute("aria-current"), "page");
          const product = page.getByTestId("nav-department-product-contracts");
          const hotels = product.getByTestId("nav-hotels");
          assert.equal(await hotels.isVisible(), false);
          await product.locator("summary").click();
          await hotels.click();
          assert.equal(await product.getAttribute("open"), "");
          assert.equal(await hotels.getAttribute("aria-current"), "page");
          assert.equal(await page.locator("#pageTitle").innerText(), "Hotels");
        });
      }
    } finally {
      await page.close();
    }
  });
}
