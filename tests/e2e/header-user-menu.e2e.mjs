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
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const profile = {
    id: "header-user",
    userId: "header-user",
    role: "sub_agency",
    agencyId: "fixture-agency",
  };
  await page.route("**/api/**", route => {
    switch (new URL(route.request().url()).pathname) {
      case "/api/auth/session":
        return route.fulfill({ json: { ...profile, authenticated: true } });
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
  await expect(header.getByTestId(languageChoices)).toHaveCount(4);
  await expect(header.getByTestId("lang-en")).toBeHidden();
  await expect(header.locator("#themeMode")).toBeHidden();
  await expect(header.getByTestId("logout-button")).toBeHidden();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  for (const language of ["en", "tr", "ar", "ru"]) {
    await expect(header.getByTestId("lang-" + language)).toBeVisible();
  }
  await expect(header.locator("#themeMode")).toBeVisible();
  await expect(header.locator("#themeMode option")).toHaveCount(3);
  await expect(header.getByTestId("logout-button")).toBeVisible();
  console.log("ok - UI-1a language, theme and logout are in the header user menu");
} finally {
  await browser?.close();
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}
