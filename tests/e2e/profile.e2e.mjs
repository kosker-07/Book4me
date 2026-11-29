// UI-PROFILE-1 (#1544, owner decision 29 Nov, S1-350 / S1-321): Hesabım shows a profile with ONLY identity, language, departments and own effective
// permissions (read-only); a page without permission is not in the menu and says "no access" at its address. Mocked API (the #985 /api/me shape).
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { expect } from "playwright/test";

expect.configure({ timeout: 20000 });
const origin = "http://profile.test";
const browser = await chromium.launch();
const open = async ({ role, departments, modules, path = "account", language = "en", width = 1440 }) => {
  const page = await browser.newPage({ locale: language, viewport: { width, height: 900 } });
  await page.route("**/*", async (route) => {
    const { origin: o, pathname } = new URL(route.request().url());
    if (o !== origin) return route.abort();
    if (pathname === "/api/auth/session") return route.fulfill({ json: { authenticated: true, userId: "u1", role, agencyId: role === "system_admin" || role === "back_office" ? null : "a1" } });
    if (pathname === "/api/me") return route.fulfill({ json: { userId: "u1", role, agencyId: null, language, ...(departments ? { departments, modules } : {}) } });
    if (pathname === "/api/dmc/permissions") return route.fulfill({ json: { modules: { hotel: true, reservations: true, finance: true } } });
    if (pathname.startsWith("/api/")) return route.fulfill({ json: { items: [] } });
    return route.fulfill({ path: fileURLToPath(new URL("../../web" + (pathname === "/" ? "/index.html" : pathname), import.meta.url)) });
  });
  await page.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
  await page.goto(origin + "/?page=" + path); await page.locator("#view").waitFor();
  return page;
};
try {
  // the profile: identity, language, departments, own permissions; nothing else; never editable
  for (const [role, departments, modules, roleText] of [["back_office", ["finance", "reports"], ["finance", "reports"], /Operations|Back office/i], ["master_agency", null, null, /Master agency|DMC/i]]) {
    const page = await open({ role, departments, modules });
    const profile = page.getByTestId("profile");
    await expect(profile).toBeVisible();
    await expect(page.getByTestId("profile-role")).toHaveText(roleText);
    await expect(page.getByTestId("profile-language")).toHaveText(/English/);
    // CHANGED on purpose (S1.34 / S1-371, lead #1577 step 4 names this text): an empty value is "—", no developer note; still never guessed
    await expect(page.getByTestId("profile-email")).toHaveText("—");
    if (departments) { await expect(profile).toContainText("Finance"); await expect(profile).toContainText("Reports"); /* CHANGED on purpose (#1133 review 4 on this line: known modules are named, raw id only as fallback) */ }
    // reachable for every user from the header user menu (this back-office user is not in Management, where Hesabım sits in the menu)
    await page.goto(origin + "/?page=dashboard"); await page.locator("#view").waitFor();
    await page.getByTestId("user-menu-toggle").click(); await page.getByTestId("user-menu-profile").click();
    await expect(page.getByTestId("profile")).toBeVisible();
    assert.equal(await profile.locator("input, select, textarea, button").count(), 0, role + ": the profile is read-only");
    await page.close();
  }
  // #1577 step 5 (S1-350): system_admin reads its real scope (never "no department assigned" / "no modules yet"); the password is typed twice
  {
    const page = await open({ role: "system_admin" });
    await expect(page.getByTestId("perm-scope")).toContainText("System administrator");
    await expect(page.getByTestId("profile")).not.toContainText(/No department assigned|No modules yet/);
    await expect(page.getByTestId("profile")).toContainText("Every module");
    await expect(page.locator('input[name="newPasswordAgain"]')).toHaveCount(1);
    let sent = null;
    await page.route("**/api/auth/change-password", (route) => { sent = JSON.parse(route.request().postData()); return route.fulfill({ json: { ok: true } }); });
    await page.locator('input[name="currentPassword"]').fill("old-password-123"); await page.locator('input[name="newPassword"]').fill("new-password-1234");
    await page.locator('input[name="newPasswordAgain"]').fill("new-password-9999"); await page.getByRole("button", { name: /change password/i }).click();
    await expect(page.locator("#toast")).toContainText("not the same"); assert.equal(sent, null, "a mismatch is not sent");
    await page.locator('input[name="newPasswordAgain"]').fill("new-password-1234"); await page.getByRole("button", { name: /change password/i }).click();
    await expect.poll(() => sent).toEqual({ currentPassword: "old-password-123", newPassword: "new-password-1234" }); // the repeat is never sent
    await page.close();
  }
  // S1-321: a back-office user outside Product sees no Product in the menu, and the hotels page says "no access" at its own address
  const page = await open({ role: "back_office", departments: ["finance"], modules: ["finance"], path: "hotels" });
  await expect(page.getByTestId("no-access")).toBeVisible();
  assert.equal(new URL(page.url()).searchParams.get("page"), "hotels", "the address stays");
  await expect(page.getByTestId("nav-department-product-contracts")).toHaveCount(0);
  await expect(page.getByTestId("nav-department-finance")).toHaveCount(1);
  await page.close();
  // Arabic, phone width
  const ar = await open({ role: "back_office", departments: ["finance"], modules: ["finance"], language: "ar", width: 390 });
  await expect(ar.getByTestId("profile")).toBeVisible();
  assert.equal(await ar.evaluate(() => document.documentElement.dir), "rtl");
  assert.ok(await ar.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "no sideways scroll at 390");
  await ar.close();
  console.log("ok - UI-PROFILE-1: profile = identity / language / departments / own permissions, read-only; no-access page at its address; menu by department; ar 390");
} finally {
  await browser.close();
}
