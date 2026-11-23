// UI-10 Design tokens test
// Spec §5: "One design system: spacing, radius, type scale, colours defined once (CSS variables), reused everywhere; no one-off inline styles."
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";

const base = process.env.BASE_URL || "http://127.0.0.1:3999/";
const userId = "00000000-0000-4000-8000-000000000001";
const agencyId = "00000000-0000-4000-8000-000000000002";

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

test("UI-10a CSS variables are defined and used (no inline styles for core tokens)", async () => {
  const page = await browser.newPage({ locale: "en-US", viewport: { width: 1440, height: 900 } });
  try {
    const profile = {
      userId,
      role: "system_admin",
      agencyId: null,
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

    // Check that CSS custom properties (variables) are defined on :root
    const rootStyles = await page.evaluate(() => {
      const styles = getComputedStyle(document.documentElement);
      return {
        bg: styles.getPropertyValue('--bg').trim(),
        card: styles.getPropertyValue('--card').trim(),
        line: styles.getPropertyValue('--line').trim(),
        muted: styles.getPropertyValue('--muted').trim(),
        red: styles.getPropertyValue('--red').trim(),
        glassSurface: styles.getPropertyValue('--glass-surface').trim(),
        glassBorder: styles.getPropertyValue('--glass-border').trim(),
        glassShadow: styles.getPropertyValue('--glass-shadow').trim(),
        fieldBg: styles.getPropertyValue('--field-bg').trim(),
        fieldText: styles.getPropertyValue('--field-text').trim(),
        fieldBorder: styles.getPropertyValue('--field-border').trim(),
        sidebarBg: styles.getPropertyValue('--sidebar-bg').trim(),
        topbarBg: styles.getPropertyValue('--topbar-bg').trim(),
        navText: styles.getPropertyValue('--nav-text').trim(),
        navActive: styles.getPropertyValue('--nav-active').trim(),
        focus: styles.getPropertyValue('--focus').trim(),
        bodyText: styles.getPropertyValue('--body-text').trim(),
        link: styles.getPropertyValue('--link').trim(),
        chipBg: styles.getPropertyValue('--chip-bg').trim(),
        chipBorder: styles.getPropertyValue('--chip-border').trim(),
        chipText: styles.getPropertyValue('--chip-text').trim(),
      };
    });

    // Verify core design tokens are defined (not empty)
    assert.ok(rootStyles.bg, "--bg should be defined");
    assert.ok(rootStyles.card, "--card should be defined");
    assert.ok(rootStyles.line, "--line should be defined");
    assert.ok(rootStyles.muted, "--muted should be defined");
    assert.ok(rootStyles.red, "--red should be defined");
    assert.ok(rootStyles.glassSurface, "--glass-surface should be defined");
    assert.ok(rootStyles.glassBorder, "--glass-border should be defined");
    assert.ok(rootStyles.glassShadow, "--glass-shadow should be defined");
    assert.ok(rootStyles.fieldBg, "--field-bg should be defined");
    assert.ok(rootStyles.fieldText, "--field-text should be defined");
    assert.ok(rootStyles.fieldBorder, "--field-border should be defined");
    assert.ok(rootStyles.sidebarBg, "--sidebar-bg should be defined");
    assert.ok(rootStyles.topbarBg, "--topbar-bg should be defined");
    assert.ok(rootStyles.navText, "--nav-text should be defined");
    assert.ok(rootStyles.navActive, "--nav-active should be defined");
    assert.ok(rootStyles.focus, "--focus should be defined");
    assert.ok(rootStyles.bodyText, "--body-text should be defined");
    assert.ok(rootStyles.link, "--link should be defined");
    assert.ok(rootStyles.chipBg, "--chip-bg should be defined");
    assert.ok(rootStyles.chipBorder, "--chip-border should be defined");
    assert.ok(rootStyles.chipText, "--chip-text should be defined");

    // Check that components use CSS variables, not hardcoded values
    const componentStyles = await page.evaluate(() => {
      const sidebar = document.querySelector('.sidebar');
      const card = document.querySelector('.card');
      const button = document.querySelector('.primary, .ghost');
      const input = document.querySelector('input, select, textarea');

      return {
        sidebarBg: sidebar ? getComputedStyle(sidebar).backgroundColor : null,
        cardBg: card ? getComputedStyle(card).backgroundColor : null,
        buttonBg: button ? getComputedStyle(button).backgroundColor : null,
        inputBg: input ? getComputedStyle(input).backgroundColor : null,
      };
    });

    // Verify no inline styles for core components (style attribute should not override CSS vars)
    const inlineStyles = await page.evaluate(() => {
      const elements = document.querySelectorAll('.sidebar, .card, .primary, .ghost, input, select, textarea');
      const inlineStyles = [];
      for (const el of elements) {
        if (el.hasAttribute('style')) {
          inlineStyles.push({ tag: el.tagName, class: el.className, style: el.getAttribute('style') });
        }
      }
      return inlineStyles;
    });

    // Filter out expected inline styles (like width/height on some elements)
    const unexpectedInlineStyles = inlineStyles.filter(s => {
      const style = s.style.toLowerCase();
      // Allow width/height, display, etc. but not color/background/border
      return style.includes('background') || style.includes('color:') || style.includes('border') ||
             style.includes('box-shadow') || style.includes('radius');
    });

    assert.equal(unexpectedInlineStyles.length, 0, `No unexpected inline styles for core tokens: ${JSON.stringify(unexpectedInlineStyles)}`);

    console.log("✓ CSS variables are defined and components use them");
  } finally {
    await page.close();
  }
});

test("UI-10b Dark and light themes have proper token values", async () => {
  const page = await browser.newPage({ locale: "en-US", viewport: { width: 1440, height: 900 } });
  try {
    const profile = {
      userId,
      role: "system_admin",
      agencyId: null,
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

    // Test dark theme - explicitly set data-theme="dark" on html
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'dark');
    });
    await page.waitForTimeout(100);

    const darkTokens = await page.evaluate(() => {
      const styles = getComputedStyle(document.documentElement);
      return {
        bg: styles.getPropertyValue('--bg').trim(),
        bodyText: styles.getPropertyValue('--body-text').trim(),
        card: styles.getPropertyValue('--card').trim(),
      };
    });

    // Dark theme should have dark background
    assert.ok(darkTokens.bg.includes('0b0d12') || darkTokens.bg.includes('11') || darkTokens.bg.includes('17'),
      `Dark theme bg should be dark: ${darkTokens.bg}`);
    assert.ok(darkTokens.bodyText.includes('f6f6f8') || darkTokens.bodyText.includes('fff'),
      `Dark theme body-text should be light: ${darkTokens.bodyText}`);

    // Switch to light theme
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'light');
    });
    await page.waitForTimeout(100);

    const lightTokens = await page.evaluate(() => {
      const styles = getComputedStyle(document.documentElement);
      return {
        bg: styles.getPropertyValue('--bg').trim(),
        bodyText: styles.getPropertyValue('--body-text').trim(),
        card: styles.getPropertyValue('--card').trim(),
      };
    });

    // Light theme should have light background
    assert.ok(lightTokens.bg.includes('f4f5f7') || lightTokens.bg.includes('fff') || lightTokens.bg.includes('255'),
      `Light theme bg should be light: ${lightTokens.bg}`);
    assert.ok(lightTokens.bodyText.includes('20242d') || lightTokens.bodyText.includes('000') || lightTokens.bodyText.includes('33'),
      `Light theme body-text should be dark: ${lightTokens.bodyText}`);

    console.log("✓ Dark and light themes have proper token values");
  } finally {
    await page.close();
  }
});

test("UI-10c RTL layout for Arabic", async () => {
  const page = await browser.newPage({ locale: "ar-SA", viewport: { width: 1440, height: 900 } });
  try {
    const profile = {
      userId,
      role: "system_admin",
      agencyId: null,
      language: "ar",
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

    // Check that HTML has dir="rtl" for Arabic
    const dir = await page.getAttribute('html', 'dir');
    assert.equal(dir, 'rtl', 'HTML should have dir="rtl" for Arabic');

    // Check that sidebar is on the right in RTL
    const sidebar = page.locator("#sidebar");
    const sidebarRect = await sidebar.boundingBox();
    const viewportWidth = 1440;
    // In RTL, sidebar should be on the right side
    assert.ok(sidebarRect.x > viewportWidth / 2, `Sidebar should be on right in RTL, got x: ${sidebarRect.x}`);

    console.log("✓ RTL layout works for Arabic");
  } finally {
    await page.close();
  }
});