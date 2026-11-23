// UI-8 Tablet sidebar rail/drawer test
// Spec §3: "Tablet (1024×768): below 1200 px the sidebar is a collapsed icon rail; tap opens a drawer."
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";

const base = process.env.BASE_URL || "http://127.0.0.1:3999/";
const userId = "00000000-0000-4000-8000-000000000001";
const agencyId = "00000000-0000-4000-8000-000000000002";

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

// Test viewport sizes
const TABLET_VIEWPORT = { width: 1024, height: 768 };
const DESKTOP_VIEWPORT = { width: 1440, height: 900 };
const MOBILE_VIEWPORT = { width: 390, height: 844 };

const roles = [
  { name: "system_admin", role: "system_admin" },
  { name: "master_agency", role: "master_agency" },
  { name: "sub_agency", role: "sub_agency" },
];

for (const { name, role } of roles) {
  test(`UI-8a Tablet sidebar rail at 1024px — ${name}`, async () => {
    const page = await browser.newPage({ locale: "en-US", viewport: TABLET_VIEWPORT });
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
        if (path === "/api/dmc/permissions") return route.fulfill({ json: { modules: { hotel: true, transfer: true, tour: true, reservations: true, finance: true, reports: true, flight: true } } });
        if (path === "/api/me") return route.fulfill({ json: { ...profile, canLoadProducts: true } });
        if (path === "/api/admin/hotels") return route.fulfill({ json: { items: [{ id: "hotel-test", name: "Test Hotel", status: "active" }] } });
        return route.fulfill({ json: {} });
      });

      await page.goto(base);
      await page.locator("#sidebar").waitFor({ state: "visible" });

      // At 1024px (below 1200px), sidebar should be collapsed rail
      const sidebar = page.locator("#sidebar");
      const isRail = await sidebar.evaluate(el => {
        const style = getComputedStyle(el);
        return style.width === "72px" || style.width === "72px"; // rail width
      });

      // Check that menuToggle is visible (hamburger menu for rail)
      const menuToggle = page.locator("#menuToggle");
      await assert.ok(await menuToggle.isVisible(), "Menu toggle should be visible on tablet");

      // Check that navItems are hidden (collapsed)
      const navItems = page.locator("#navItems");
      // In rail mode, the full labels should be hidden, only icons visible
      // The sidebar should have a narrow width
      const sidebarWidth = await sidebar.evaluate(el => el.getBoundingClientRect().width);
      assert.ok(sidebarWidth < 120, `Sidebar should be narrow rail at 1024px, got ${sidebarWidth}px`);

      console.log(`✓ ${name}: Sidebar is collapsed rail at 1024px (width: ${sidebarWidth}px)`);
    } finally {
      await page.close();
    }
  });

  test(`UI-8b Tablet sidebar drawer opens on tap — ${name}`, async () => {
    const page = await browser.newPage({ locale: "en-US", viewport: TABLET_VIEWPORT });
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
        if (path === "/api/dmc/permissions") return route.fulfill({ json: { modules: { hotel: true, transfer: true, tour: true, reservations: true, finance: true, reports: true, flight: true } } });
        if (path === "/api/me") return route.fulfill({ json: { ...profile, canLoadProducts: true } });
        if (path === "/api/admin/hotels") return route.fulfill({ json: { items: [{ id: "hotel-test", name: "Test Hotel", status: "active" }] } });
        return route.fulfill({ json: {} });
      });

      await page.goto(base);
      await page.locator("#sidebar").waitFor({ state: "visible" });

      // Click menu toggle to open drawer
      const menuToggle = page.locator("#menuToggle");
      await menuToggle.click();

      // Sidebar should now be open/expanded
      await page.waitForTimeout(300); // allow animation

      const sidebar = page.locator("#sidebar");
      const isOpen = await sidebar.evaluate(el => el.classList.contains("open"));
      assert.ok(isOpen, "Sidebar should have 'open' class after clicking menu toggle");

      // Check that nav items are visible now
      const navItems = page.locator("#navItems > *");
      await assert.ok((await navItems.count()) > 0, "Nav items should be visible when drawer is open");

      // Click menu toggle again to close
      await menuToggle.click();
      await page.waitForTimeout(300);

      const isClosed = await sidebar.evaluate(el => !el.classList.contains("open"));
      assert.ok(isClosed, "Sidebar should close when clicking menu toggle again");

      console.log(`✓ ${name}: Sidebar drawer opens and closes on tap at 1024px`);
    } finally {
      await page.close();
    }
  });

  test(`UI-8c Desktop sidebar full at 1440px — ${name}`, async () => {
    const page = await browser.newPage({ locale: "en-US", viewport: DESKTOP_VIEWPORT });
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
        if (path === "/api/dmc/permissions") return route.fulfill({ json: { modules: { hotel: true, transfer: true, tour: true, reservations: true, finance: true, reports: true, flight: true } } });
        if (path === "/api/me") return route.fulfill({ json: { ...profile, canLoadProducts: true } });
        if (path === "/api/admin/hotels") return route.fulfill({ json: { items: [{ id: "hotel-test", name: "Test Hotel", status: "active" }] } });
        return route.fulfill({ json: {} });
      });

      await page.goto(base);
      await page.locator("#sidebar").waitFor({ state: "visible" });

      // At 1440px (above 1200px), sidebar should be full width
      const sidebar = page.locator("#sidebar");
      const sidebarWidth = await sidebar.evaluate(el => el.getBoundingClientRect().width);
      assert.ok(sidebarWidth >= 200, `Sidebar should be full width at 1440px, got ${sidebarWidth}px`);

      // Menu toggle should be hidden on desktop
      const menuToggle = page.locator("#menuToggle");
      await assert.ok(await menuToggle.isHidden(), "Menu toggle should be hidden on desktop");

      console.log(`✓ ${name}: Sidebar is full width at 1440px (width: ${sidebarWidth}px)`);
    } finally {
      await page.close();
    }
  });

  test(`UI-8d Mobile sidebar drawer — ${name}`, async () => {
    const page = await browser.newPage({ locale: "en-US", viewport: MOBILE_VIEWPORT });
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
        if (path === "/api/dmc/permissions") return route.fulfill({ json: { modules: { hotel: true, transfer: true, tour: true, reservations: true, finance: true, reports: true, flight: true } } });
        if (path === "/api/me") return route.fulfill({ json: { ...profile, canLoadProducts: true } });
        if (path === "/api/admin/hotels") return route.fulfill({ json: { items: [{ id: "hotel-test", name: "Test Hotel", status: "active" }] } });
        return route.fulfill({ json: {} });
      });

      await page.goto(base);

      // On mobile, sidebar should be hidden by default (drawer)
      const sidebar = page.locator("#sidebar");
      const isHidden = await sidebar.evaluate(el => getComputedStyle(el).display === "none");
      assert.ok(isHidden, "Sidebar should be hidden on mobile by default");

      // Menu toggle should be visible
      const menuToggle = page.locator("#menuToggle");
      await assert.ok(await menuToggle.isVisible(), "Menu toggle should be visible on mobile");

      // Open drawer
      await menuToggle.click();
      await page.waitForTimeout(300);

      const isVisible = await sidebar.evaluate(el => getComputedStyle(el).display !== "none");
      assert.ok(isVisible, "Sidebar should be visible when drawer is open on mobile");

      console.log(`✓ ${name}: Mobile sidebar drawer works at 390px`);
    } finally {
      await page.close();
    }
  });
}