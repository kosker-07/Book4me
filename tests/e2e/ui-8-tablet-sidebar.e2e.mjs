// UI-8 Tablet sidebar rail/drawer test
// Spec §3: "Tablet (1024×768): below 1200 px the sidebar is a collapsed icon rail; tap opens a drawer."
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";

const base = process.env.BASE_URL || "http://127.0.0.1:3000/app/";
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
      
      // Log all requests
      page.on('request', request => {
        console.error(`[${name}] REQUEST: ${request.url()} ${request.method()}`);
      });
      
      page.on('response', response => {
        console.error(`[${name}] RESPONSE: ${response.url()} ${response.status()}`);
      });
      
      // Log console messages
      page.on('console', msg => {
        console.error(`[${name}] CONSOLE: ${msg.type()} ${msg.text()}`);
      });
      
      // Log page errors
      page.on('pageerror', error => {
        console.error(`[${name}] PAGE ERROR: ${error.message}`);
      });

      // Set up route BEFORE goto to catch all API calls
      const routeHandler = async (route) => {
        const url = route.request().url();
        const path = new URL(url).pathname;
        console.error(`[${name}] MOCKING: ${url} -> ${path}`);
        if (path === "/api/auth/session") {
          console.error(`[${name}] MOCKING /api/auth/session`);
          return route.fulfill({ json: { ...profile, authenticated: true } });
        }
        if (path === "/api/dmc/permissions") {
          console.error(`[${name}] MOCKING /api/dmc/permissions`);
          return route.fulfill({ json: { modules: { hotel: true, transfer: true, tour: true, reservations: true, finance: true, reports: true, flight: true } } });
        }
        if (path === "/api/me") {
          console.error(`[${name}] MOCKING /api/me`);
          return route.fulfill({ json: { ...profile, canLoadProducts: true } });
        }
        if (path === "/api/admin/hotels") {
          console.error(`[${name}] MOCKING /api/admin/hotels`);
          return route.fulfill({ json: { items: [{ id: "hotel-test", name: "Test Hotel", status: "active" }] } });
        }
        console.error(`[${name}] MOCKING default for: ${path}`);
        return route.fulfill({ json: {} });
      };
      
      await page.route("**/api/**", routeHandler);
      console.error(`[${name}] Route handler registered`);

      console.error(`[${name}] Route set up, going to page...`);
      await page.goto(base);
      console.error(`[${name}] Page loaded, waiting for #app...`);
      // Wait for app to be visible (showAuthenticatedApp completes)
      await page.locator("#app").waitFor({ state: "visible" });
      // Then wait for sidebar
      await page.locator("#sidebar").waitFor({ state: "visible" });

      // At 1024px (below 1200px), sidebar should be collapsed rail
      const sidebar = page.locator("#sidebar");
      const sidebarWidth = await sidebar.evaluate(el => el.getBoundingClientRect().width);
      assert.ok(sidebarWidth < 120, `Sidebar should be narrow rail at 1024px, got ${sidebarWidth}px`);

      // Check that menuToggle is visible (hamburger menu for rail)
      const menuToggle = page.locator("#menuToggle");
      await assert.ok(await menuToggle.isVisible(), "Menu toggle should be visible on tablet");

      // In rail mode (not open), labels should be hidden (only icons visible)
      // Check that span elements inside nav buttons are hidden
      const labelsHidden = await page.evaluate(() => {
        const sidebar = document.querySelector("#sidebar");
        if (!sidebar) return false;
        const buttons = sidebar.querySelectorAll("button:not(.lang-btn), summary");
        for (const btn of buttons) {
          const span = btn.querySelector("span");
          if (span && getComputedStyle(span).display !== "none") {
            return false;
          }
        }
        return true;
      });
      assert.ok(labelsHidden, "Labels should be hidden in rail mode (only icons visible)");

      // Content should not be covered by the rail - check content x position
      const contentRect = await page.locator(".content").boundingBox();
      const sidebarRect = await sidebar.boundingBox();
      assert.ok(contentRect && sidebarRect, "Both content and sidebar should be visible");
      if (contentRect && sidebarRect) {
        // Content should start after the rail (72px + some padding)
        assert.ok(contentRect.x >= sidebarRect.width - 1, `Content should not be covered by rail. Content x: ${contentRect.x}, Rail width: ${sidebarRect.width}`);
      }

      // No horizontal overflow at 1024x768
      const bodyWidth = await page.evaluate(() => document.body.scrollWidth);
      assert.ok(bodyWidth <= 1024, `No horizontal overflow at 1024px, body scrollWidth: ${bodyWidth}`);

      console.log(`✓ ${name}: Sidebar is collapsed rail at 1024px (width: ${sidebarWidth}px), labels hidden, no overflow`);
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
      // Wait for app to be visible (showAuthenticatedApp completes)
      await page.locator("#app").waitFor({ state: "visible" });
      // Then wait for sidebar
      await page.locator("#sidebar").waitFor({ state: "visible" });

      // Click menu toggle to open drawer
      const menuToggle = page.locator("#menuToggle");
      await menuToggle.click();

      // Wait for sidebar to have 'open' class (animation complete)
      await page.locator("#sidebar.open").waitFor({ state: "attached", timeout: 1000 });

      const sidebar = page.locator("#sidebar");
      const isOpen = await sidebar.evaluate(el => el.classList.contains("open"));
      assert.ok(isOpen, "Sidebar should have 'open' class after clicking menu toggle");

      // Check that nav items are visible now (labels should be visible)
      const labelsVisible = await page.evaluate(() => {
        const sidebar = document.querySelector("#sidebar");
        if (!sidebar) return false;
        const buttons = sidebar.querySelectorAll("button:not(.lang-btn), summary");
        for (const btn of buttons) {
          const span = btn.querySelector("span");
          if (span && getComputedStyle(span).display === "none") {
            return false;
          }
        }
        return true;
      });
      assert.ok(labelsVisible, "Labels should be visible when drawer is open");

      // Click menu toggle again to close
      await menuToggle.click();

      // Wait for sidebar to not have 'open' class
      await page.waitForFunction(() => !document.querySelector("#sidebar")?.classList.contains("open"), { timeout: 1000 });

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
      // Wait for app to be visible (showAuthenticatedApp completes)
      await page.locator("#app").waitFor({ state: "visible" });
      // Then wait for sidebar
      await page.locator("#sidebar").waitFor({ state: "visible" });

      // At 1440px (above 1200px), sidebar should be full width
      const sidebar = page.locator("#sidebar");
      const sidebarWidth = await sidebar.evaluate(el => el.getBoundingClientRect().width);
      assert.ok(sidebarWidth >= 200, `Sidebar should be full width at 1440px, got ${sidebarWidth}px`);

      // Menu toggle should be hidden on desktop
      const menuToggle = page.locator("#menuToggle");
      await assert.ok(await menuToggle.isHidden(), "Menu toggle should be hidden on desktop");

      // No horizontal overflow at 1440px
      const bodyWidth = await page.evaluate(() => document.body.scrollWidth);
      assert.ok(bodyWidth <= 1440, `No horizontal overflow at 1440px, body scrollWidth: ${bodyWidth}`);

      console.log(`✓ ${name}: Sidebar is full width at 1440px (width: ${sidebarWidth}px), no overflow`);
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

      // Wait for sidebar to be visible
      await page.locator("#sidebar:not([style*='display: none'])").waitFor({ state: "attached", timeout: 1000 });

      const isVisible = await sidebar.evaluate(el => getComputedStyle(el).display !== "none");
      assert.ok(isVisible, "Sidebar should be visible when drawer is open on mobile");

      console.log(`✓ ${name}: Mobile sidebar drawer works at 390px`);
    } finally {
      await page.close();
    }
  });
}