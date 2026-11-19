// Run against a local static server serving web/ at its root.
// MENU_V2_STRICT=1 makes the menu contracts required before the implementation lands.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";

const base = process.env.BASE_URL || "http://127.0.0.1:3999/";
const strict = process.env.MENU_V2_STRICT === "1";
const userId = "00000000-0000-4000-8000-000000000001";
const agencyId = "00000000-0000-4000-8000-000000000002";

const scenarios = [
  {
    name: "S1-010 operator departments",
    role: "system_admin",
    expected: [
      "Product & Contracts", "Distribution & Pricing", "Reservations",
      "Operations", "Flight", "Finance", "Commercial", "HR", "Integrations",
      "Reports", "Management",
    ],
  },
  {
    name: "S1-020 DMC without optional modules",
    role: "master_agency",
    expected: [
      "Dashboard", "My Products", "Reservations", "Operations", "Finance",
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
    name: "S1-022 sub-agency with product loading",
    role: "sub_agency",
    canLoadProducts: true,
    expected: ["Search", "My Products", "Reservations", "Finance", "Account"],
  },
];

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

for (const { name, role, canLoadProducts, expected } of scenarios) {
  test(name, async (t) => {
    const page = await browser.newPage({ locale: "en-US", viewport: { width: 1440, height: 900 } });
    try {
      const profile = {
        userId,
        role,
        agencyId: role === "system_admin" ? null : agencyId,
        language: "en",
        canLoadProducts,
      };
      await page.route("**/api/**", async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path === "/api/auth/session") {
          return route.fulfill({ json: { ...profile, authenticated: true } });
        }
        if (path === "/api/me") return route.fulfill({ json: profile });
        return route.fulfill({ json: {} });
      });

      await page.goto(base);
      await page.locator("#sidebar").waitFor({ state: "visible" });
      const items = page.locator("#navItems > :visible");
      await items.first().waitFor({ state: "visible" });
      const labels = (await items.allInnerTexts()).map((label) => label.trim());

      await t.test("visible top-level labels match the spec in order", {
        todo: strict ? false : "Menu v2 implementation is tracked by #204 steps 2–4",
      }, () => assert.deepEqual(labels, expected));
    } finally {
      await page.close();
    }
  });
}
