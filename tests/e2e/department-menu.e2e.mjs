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
    expected: ["Search", "Reservations", "Finance", "Account"],
  },
  {
    name: "S1-022 sub-agency with the product-loading field absent",
    role: "sub_agency",
    expected: ["Search", "Reservations", "Finance", "Account"],
  },
  {
    name: "S1-022 sub-agency with product loading",
    role: "sub_agency",
    canLoadProducts: true,
    expected: ["Search", "My Products", "Reservations", "Finance", "Account"],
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
        (item.querySelector("summary") || item).innerText.trim(),
      ));

      await t.test("visible top-level labels match the spec in order", () => assert.deepEqual(labels, expected));

      if (role === "sub_agency") {
        assert.equal(await page.locator("#headerNav [data-go]:visible").count(), 0);
      }

      if (modules && !modules.transfer) {
        assert.equal(await page.getByTestId("nav-soon-transfer").count(), 0);
        assert.equal(await page.getByTestId("nav-soon-tour").count(), 1);
      }

      if (modules?.finance) {
        await t.test("DMC uses the sidebar to reach its sub-agencies and credit approvals", async () => {
          assert.equal(await page.locator("#headerNav [data-go]:visible").count(), 0);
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
      await t.test("S1-191 the icon opens the assistant without leaving the screen", async () => {
        const trigger = page.locator("#aiAssistBtn");
        const panel = page.locator("#aiPanel");
        const title = await page.locator("#pageTitle").innerText();
        assert.equal((await trigger.innerText()).trim(), "");
        await trigger.click();
        await panel.waitFor({ state: "visible" });
        assert.equal(await trigger.getAttribute("aria-expanded"), "true");
        const context = panel.locator("[data-assistant-context]");
        assert.equal(await context.count(), 1);
        assert.equal(await context.innerText(), title);
        assert.ok(await context.getAttribute("data-screen-id"));
        assert.equal(await context.getAttribute("data-record-id"), null);
        assert.equal(await panel.getByText("Panel henüz bağlı değil.").isVisible(), true);
        assert.ok((await panel.boundingBox()).width < 1440);
        await page.keyboard.press("Escape");
        await panel.waitFor({ state: "hidden" });
        assert.equal(await trigger.evaluate((element) => element === document.activeElement), true);
        assert.equal(await page.locator("#pageTitle").innerText(), title);

        await page.setViewportSize({ width: 390, height: 844 });
        await trigger.click();
        await panel.waitFor({ state: "visible" });
        assert.deepEqual(await panel.boundingBox(), { x: 0, y: 0, width: 390, height: 844 });
        await panel.locator("[data-close-ai]").click();
        await panel.waitFor({ state: "hidden" });
      });
      if (role === "system_admin") {
        await t.test("S1-191 the assistant context follows a hotel record and clears on return", async () => {
          await page.setViewportSize({ width: 1440, height: 900 });
          await page.getByTestId("hotel-manage-" + hotel.id).click();
          const back = page.getByRole("button", { name: "Otellere dön", exact: true });
          await back.waitFor();
          const trigger = page.locator("#aiAssistBtn");
          const context = page.locator("[data-assistant-context]");
          await trigger.click();
          assert.equal(await context.getAttribute("data-screen-id"), "hotel-detail");
          assert.equal(await context.getAttribute("data-record-id"), hotel.id);
          await page.keyboard.press("Escape");
          await back.click();
          await trigger.click();
          assert.equal(await context.getAttribute("data-screen-id"), "hotels");
          assert.equal(await context.getAttribute("data-record-id"), null);
        });
      }
    } finally {
      await page.close();
    }
  });
}
