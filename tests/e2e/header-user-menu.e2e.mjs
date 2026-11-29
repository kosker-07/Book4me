import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { expect } from "playwright/test";

const webRoot = new URL("../../web/", import.meta.url);
const contentTypes = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
};
const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, "http://localhost");
  const file = new URL(pathname === "/" ? "index.html" : pathname.slice(1), webRoot);
  if (!file.href.startsWith(webRoot.href)) {
    response.writeHead(404).end();
    return;
  }
  try {
    const extension = file.pathname.slice(file.pathname.lastIndexOf("."));
    const body = await readFile(file);
    response.setHeader("Content-Type", contentTypes[extension] ?? "application/octet-stream");
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
});

await new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(0, "127.0.0.1", resolve);
});

let browser;
try {
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1024, height: 768 }, locale: "tr-TR" });
  const profile = {
    id: "header-user",
    userId: "header-user",
    role: "sub_agency",
    agencyId: "fixture-agency",
  };
  let signedIn = true;
  await page.route("**/api/**", route => {
    switch (new URL(route.request().url()).pathname) {
      case "/api/auth/session":
        return route.fulfill({ json: { ...profile, authenticated: signedIn } });
      case "/api/auth/logout":
        signedIn = false;
        return route.fulfill({ json: {} });
      case "/api/me/language":
        profile.language = route.request().postDataJSON().language;
        return route.fulfill({ json: { language: profile.language } });
      case "/api/me":
        return route.fulfill({ json: profile });
      default:
        return route.fulfill({ json: {} });
    }
  });
  await page.goto("http://127.0.0.1:" + server.address().port + "/?page=search");
  await expect(page.getByTestId("search-location"), "UI-1a fixture reached the signed-in app").toBeVisible();

  const header = page.locator("#appHeader");
  const sidebar = page.locator("#sidebar");
  const languageChoices = /^lang-(en|tr|ar|ru)$/;
  await expect(sidebar.getByTestId(languageChoices), "UI-1a sidebar has no language buttons").toHaveCount(0);
  await expect(header.locator("#headerNav .b4b-nav-link"), "UI-1a header has no text navigation links").toHaveCount(0);

  const toggle = header.getByTestId("user-menu-toggle");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  // CHANGED on purpose (UI-S130-1 #1541, owner decision 29 Nov, S1-348): ONE language dropdown in the top bar replaces the four buttons in the user menu
  await expect(header.getByTestId(languageChoices)).toHaveCount(0);
  await expect(header.getByTestId("hdr-lang")).toHaveCount(1);
  await expect(header.getByTestId("hdr-lang")).toBeVisible();
  await expect(header.locator("#themeMode")).toBeHidden();
  await expect(header.getByTestId("logout-button")).toBeHidden();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(header.locator("#userMenuPanel [data-language]"), "CHANGED on purpose (S1-348): no language list in the user menu").toHaveCount(0);
  await expect(header.locator("#themeMode")).toBeVisible();
  await expect(header.locator("#themeMode option")).toHaveCount(3);
  await expect(header.getByTestId("logout-button")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "tr");
  await page.keyboard.press("Escape");
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  // CHANGED on purpose (S1-348): the language is chosen in the top-bar dropdown; the user menu still opens from the keyboard and keeps focus inside it
  await header.getByTestId("hdr-lang").selectOption("ar");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(header.getByTestId("hdr-lang")).toHaveValue("ar");
  await toggle.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => !!document.activeElement?.closest("#userMenuPanel")), "focus moves into the open user menu").toBe(true);
  const panel = header.locator("#userMenuPanel");
  const box = await panel.boundingBox();
  expect(box.x, "UI-1b Arabic menu stays in the tablet viewport").toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(1024);
  await page.reload();
  await expect(toggle).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await toggle.click();
  await header.locator("#themeMode").selectOption("dark");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await header.getByTestId("logout-button").click();
  await expect(page.getByTestId("login-submit")).toBeVisible();
  await expect(toggle).toBeHidden();
  await expect(page.locator("html")).toHaveAttribute("lang", "tr");
  console.log("ok - UI-1b keyboard and RTL profile language; UI-1c theme and logout");
  console.log("ok - UI-1a language, theme and logout are in the header user menu");
} finally {
  await browser?.close();
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}
