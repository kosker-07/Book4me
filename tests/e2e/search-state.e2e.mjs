import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { expect } from "playwright/test";

const server = createServer(async (request, response) => {
  const path = new URL(request.url, "http://localhost").pathname;
  try {
    const file = new URL("../../web" + (path === "/" ? "/index.html" : path), import.meta.url);
    if (file.pathname.endsWith(".js")) response.setHeader("Content-Type", "text/javascript");
    if (file.pathname.endsWith(".css")) response.setHeader("Content-Type", "text/css");
    if (file.pathname.endsWith(".html")) response.setHeader("Content-Type", "text/html");
    response.end(await readFile(file));
  } catch {
    response.writeHead(404).end();
  }
});

await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
let browser;
try {
  browser = await chromium.launch();
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  let userId = "search-user-1";
  const profile = () => ({ userId, id: userId, role: "sub_agency", agencyId: "agency-1" });
  await page.route("**/api/**", route => {
    switch (new URL(route.request().url()).pathname) {
      case "/api/auth/session":
        return route.fulfill({ json: { ...profile(), authenticated: true } });
      case "/api/auth/login":
        return route.fulfill({ json: { user: profile() } });
      case "/api/me":
        return route.fulfill({ json: profile() });
      case "/api/agency/searches":
        return route.fulfill({ json: { results: [] } });
      default:
        return route.fulfill({ json: {} });
    }
  });
  const search = "http://127.0.0.1:" + server.address().port + "/?page=search";
  const location = page.getByTestId("search-location");
  const residence = page.getByTestId("search-residence");
  const sort = page.getByTestId("sort-select");
  const filter = page.getByTestId("filter-location");
  await page.goto(search);
  await location.fill("Antalya");
  await residence.fill("DE");
  const rooms = page.locator("#product-hotels .compact-room-details");
  await rooms.locator("summary").click();
  await page.getByTestId("search-rooms").click();
  await page.getByTestId("search-adults-1").fill("3");
  await rooms.locator("summary").click();
  await page.getByTestId("search-submit").click();
  await sort.selectOption("high");
  await filter.fill("Lara");
  await page.reload();
  await expect(location).toHaveValue("Antalya");
  await expect(residence).toHaveValue("DE");
  await expect(rooms.getByTestId("room-row")).toHaveCount(2);
  await expect(page.getByTestId("search-adults-1")).toHaveValue("3");
  await page.getByTestId("search-submit").click();
  await expect(sort).toHaveValue("high");
  await expect(filter).toHaveValue("Lara");

  userId = "search-user-2";
  await page.reload();
  await expect(location).toHaveValue("");
  userId = "search-user-1";
  await page.reload();
  await expect(location).toHaveValue("Antalya");
  await page.locator("#logout").evaluate(button => button.click());
  await page.getByTestId("login-email").fill("agency@example.test");
  await page.getByTestId("login-password").fill("fixture-password");
  await page.getByTestId("login-submit").click();
  await expect(location).toHaveValue("");
  console.log("ok - UI-5a search form, filters and sort are scoped to the user and cleared on logout");
} finally {
  await browser?.close();
  server.close();
}
