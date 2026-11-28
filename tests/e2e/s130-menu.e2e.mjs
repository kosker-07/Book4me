// UI-S130-1 (#1541): S1-320 the menu follows S1.30 §2 (operator; the DMC panel uses the same rule), S1-322 / S1-348 one language dropdown, in the top bar.
// Mocked API, no server.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { expect } from "playwright/test";

expect.configure({ timeout: 20000 });
const origin = "http://s130-menu.test";
const browser = await chromium.launch();
const open = async (role, { language = "en", width = 1440, profileLanguage = null, store = true } = {}) => {
  const page = await browser.newPage({ locale: language, viewport: { width, height: 900 } });
  const patched = [];
  await page.route("**/*", async (route) => {
    const { origin: o, pathname } = new URL(route.request().url());
    if (o !== origin) return route.abort();
    if (pathname === "/api/auth/session") return route.fulfill({ json: { authenticated: true, userId: "u", role, language: profileLanguage } });
    if (pathname === "/api/me/language") { patched.push(route.request().postDataJSON()); return route.fulfill({ json: { language: route.request().postDataJSON()?.language } }); }
    if (pathname === "/api/me") return route.fulfill({ json: profileLanguage ? { language: profileLanguage } : {} }); // the profile language comes from /api/me
    if (pathname === "/api/dmc/permissions") return route.fulfill({ json: { modules: { hotel: true, reservations: true, finance: true, transfer: true, tour: true, reports: true, crm: true } } });
    if (pathname.startsWith("/api/")) return route.fulfill({ json: { items: [] } });
    const file = pathname === "/" ? "/index.html" : pathname;
    return route.fulfill({ path: fileURLToPath(new URL("../../web" + file, import.meta.url)) });
  });
  if (store) await page.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
  await page.goto(origin + "/?page=dashboard");
  await page.locator("#view").waitFor(); // the sidebar is a drawer on a phone, so wait for the page, not the menu
  return { page, patched };
};
const groupIds = (page) => page.locator('#sidebar [data-testid^="nav-department-"]').evaluateAll((rows) => rows.map((r) => r.dataset.testid.replace("nav-department-", "")));
const routesOf = (page, id) => page.getByTestId("nav-department-" + id).locator("[data-testid^='nav-']:not([data-testid^='nav-department-'])").evaluateAll((rows) => rows.map((r) => r.dataset.testid));
try {
  // S1-320 operator: the departments in the S1.30 §2 order, contents as the table, no job in two menus
  {
    const { page } = await open("system_admin");
    const ids = await groupIds(page);
    const order = ["management", "product-contracts", "distribution-pricing", "reservations", "operations", "soon-flight", "finance", "commercial", "soon-hr", "integrations", "reports"];
    assert.deepEqual(ids.filter((id) => order.includes(id)), order, "S1.30 §2 order");
    await expect(page.getByTestId("nav-department-product-contracts")).toContainText("Product");
    await expect(page.getByTestId("nav-department-product-contracts")).not.toContainText("Contracts");
    await expect(page.getByTestId("nav-department-soon-flight")).toContainText("Charter");
    // Charter has no screen yet: for the operator its row opens the department landing page, where every module is listed as not connected (no dead screen)
    await page.getByTestId("nav-department-soon-flight").click();
    await expect(page.locator("#view")).toContainText(/not connected/i);
    await page.goto(origin + "/?page=dashboard"); await page.locator("#sidebar").waitFor();
    const all = [];
    for (const id of ["management", "product-contracts", "distribution-pricing", "reservations", "operations", "finance", "commercial", "integrations", "reports"]) {
      const routes = await routesOf(page, id); all.push(...routes.filter((r) => !r.startsWith("nav-muted-") && !r.startsWith("nav-pending-")));
      if (id === "product-contracts") for (const r of ["transfer-contracts", "tour-contracts"]) assert.ok(!routes.some((x) => x.endsWith(r)), "loading is not under Product: " + r);
      if (id === "operations") for (const r of ["transfer-contracts", "tour-contracts"]) assert.ok(routes.some((x) => x.endsWith(r)), "loading is under Operations: " + r);
      if (id === "finance") assert.ok(routes.some((x) => x.endsWith("module-prices")), "module prices under Finance");
      if (id === "management") for (const r of ["agencies", "module-prices"]) assert.ok(!routes.some((x) => x.endsWith(r)), "not under Management: " + r);
    }
    assert.equal(new Set(all).size, all.length, "no job in two menus: " + all.join(","));
    for (const muted of ["soon-legal", "soon-my-commercial"]) await expect(page.getByTestId("nav-muted-" + muted)).toHaveAttribute("aria-disabled", "true");
    // the create-user / create-agency screen left the menu but is still reachable from Users and permissions (its job has no other home)
    await page.goto(origin + "/?page=users-permissions"); await page.getByTestId("perm-open-create-users").click();
    await expect(page).toHaveURL(/page=agencies/);
    await page.close();
  }
  // S1-320 DMC: same rule, transfer / tour loading under Operations, not under My Products
  {
    const { page } = await open("master_agency");
    const products = await routesOf(page, "my-products"), ops = await routesOf(page, "operations");
    for (const r of ["transfer-contracts", "tour-contracts"]) { assert.ok(!products.some((x) => x.endsWith(r)), "DMC: not under My Products: " + r); assert.ok(ops.some((x) => x.endsWith(r)), "DMC: under Operations: " + r); }
    await page.close();
  }
  // S1-322 / S1-348: ONE language control on the page, a dropdown in the top bar, at 1440 and 390; the choice is saved to the profile
  for (const [role, width] of [["system_admin", 1440], ["master_agency", 390]]) {
    const { page, patched } = await open(role, { width });
    const select = page.getByTestId("hdr-lang");
    await expect(select).toBeVisible();
    assert.equal(await select.evaluate((el) => el.tagName), "SELECT", "a dropdown");
    assert.ok(await select.evaluate((el) => !!el.closest("header")), "in the top bar");
    assert.deepEqual(await select.locator("option").evaluateAll((o) => o.map((x) => x.value)), ["tr", "en", "ar", "ru"]);
    await expect(select).toHaveValue("en"); // the current language is shown
    assert.equal(await page.locator('[data-language], .lang-switch, .hdr-lang-btn').count(), 0, "no other language control on the page");
    await page.getByTestId("user-menu-toggle").click();
    assert.equal(await page.locator("#userMenuPanel [data-language], #userMenuPanel .lang-switch, #userMenuPanel [data-testid^=lang-]").count(), 0, "no language list in the user menu");
    await page.keyboard.press("Escape");
    await select.selectOption("tr");
    await expect(page.locator("html")).toHaveAttribute("lang", "tr");
    assert.deepEqual(patched.at(-1), { language: "tr" }, role + ": saved to the profile");
    await select.selectOption("ar");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), role + " " + width + ": no sideways scroll");
    await page.close();
  }
  // S1-322 order: the profile language wins over the browser, the browser over English
  {
    const { page } = await open("system_admin", { language: "ru", profileLanguage: "tr", store: false }); // browser Russian, nothing stored, profile Turkish
    await expect(page.getByTestId("hdr-lang")).toHaveValue("tr");
    await page.close();
  }
  console.log("ok - S1-320 menu to S1.30 §2 (operator + DMC), S1-322 / S1-348 one language dropdown in the top bar, saved to the profile");
} finally {
  await browser.close();
}
