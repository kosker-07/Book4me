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
  const queries = [];
  const bookings = [];
  let includeOffers = false;
  let userId = "search-user-1";
  const profile = () => ({ userId, id: userId, role: "sub_agency", agencyId: "agency-1" });
  await page.context().route("**/api/**", route => {
    switch (new URL(route.request().url()).pathname) {
      case "/api/auth/session":
        return route.fulfill({ json: { ...profile(), authenticated: true } });
      case "/api/auth/login":
        return route.fulfill({ json: { user: profile() } });
      case "/api/me":
        return route.fulfill({ json: profile() });
      case "/api/agency/searches": {
        const query = route.request().postDataJSON();
        queries.push(query);
        const offer = {
          quoteId: "quote-" + queries.length,
          hotel: { name: "Fixture Hotel", location: "Antalya" },
          room: { name: "Standard" },
          checkIn: query.checkIn,
          checkOut: query.checkOut,
          rooms: query.rooms,
          total: 100,
          currency: "EUR",
        };
        return route.fulfill({ json: { results: includeOffers ? [offer] : [] } });
      }
      case "/api/agency/bookings/fixture-booking":
        return route.fulfill({ json: {
          id: "fixture-booking", booking_no: "B4B-FIXTURE", hotel_name: "Fixture Hotel",
          status: "approved", check_in: "2026-12-01", check_out: "2026-12-04",
          total: 100, currency: "EUR",
        } });
      case "/api/agency/bookings":
        if (route.request().method() === "GET") return route.fulfill({ json: { bookings: [] } });
        bookings.push(route.request().postDataJSON());
        return route.fulfill({ status: 409, json: { error: "QUOTE_EXPIRED" } });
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

  includeOffers = true;
  await page.clock.install();
  await location.fill("Antalya");
  await page.getByTestId("search-submit").click();
  const book = page.getByTestId("book-button");
  const warning = page.getByTestId("search-stale");
  await expect(book).toBeEnabled();
  const originalQuery = queries.at(-1);
  await book.click();
  await expect(warning).toBeHidden();
  await page.clock.fastForward(15 * 60 * 1000);
  await expect(warning).toBeVisible();
  await expect(page.getByTestId("booking-submit")).toBeDisabled();
  await page.getByTestId("booking-submit").evaluate(button => {
    button.form.dispatchEvent(new Event("submit", { cancelable: true }));
  });
  await page.getByTestId("search-again").click();
  await expect(book).toBeEnabled();
  expect(bookings).toHaveLength(0);
  expect(queries.at(-1)).toEqual(originalQuery);

  await book.click();
  await page.getByTestId("booking-submit").evaluate(button => {
    button.form.dispatchEvent(new Event("submit", { cancelable: true }));
  });
  await expect(warning).toBeVisible();
  expect(bookings.map(booking => booking.quoteId)).toEqual(["quote-" + queries.length]);
  await page.getByTestId("search-again").click();
  await expect(book).toBeEnabled();
  await expect(page.getByTestId("booking-submit")).toHaveCount(0);
  expect(queries.at(-1)).toEqual(originalQuery);
  console.log("ok - UI-5b expired quotes require repeating the same search and manual offer selection");
  await page.getByRole("tab", { name: "Paketler" }).click();
  await expect(page).toHaveURL(/page=search&product=packages$/);
  await page.reload();
  await expect(page.getByRole("tab", { name: "Paketler" })).toHaveAttribute("aria-selected", "true");
  await page.goBack();
  await expect(page.getByRole("tab", { name: "Oteller" })).toHaveAttribute("aria-selected", "true");
  await page.getByTestId("search-submit").click();
  await page.getByTestId("result-detail").click();
  await expect(page).toHaveURL(/page=offer-detail&id=[\w-]+$/);
  const offerUrl = page.url();
  expect(offerUrl).not.toContain("quote-");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Fixture Hotel" })).toBeVisible();
  await book.click();
  await expect(page).toHaveURL(/page=booking-form&id=[\w-]+$/);
  await page.reload();
  await expect(page.getByTestId("booking-submit")).toBeEnabled();
  await page.goBack();
  await expect(page).toHaveURL(offerUrl);
  await expect(page.getByRole("heading", { name: "Fixture Hotel" })).toBeVisible();
  await page.clock.fastForward(15 * 60 * 1000);
  await page.goForward();
  await expect(warning).toBeVisible();
  await expect(page.getByTestId("booking-submit")).toBeDisabled();
  userId = "search-user-2";
  await page.goto(offerUrl);
  await expect(page).toHaveURL(search);
  await expect(page.getByRole("heading", { name: "Fixture Hotel" })).toHaveCount(0);
  console.log("ok - UI-5c product search, offer details and booking form have navigable URLs");

  userId = "search-user-1";
  await page.goto(search);
  await location.fill("Antalya");
  async function openCopy(source) {
    const [copy] = await Promise.all([
      source.waitForEvent("popup"),
      source.getByTestId("open-in-new-window").click(),
    ]);
    await expect(copy).toHaveURL(source.url());
    expect(await copy.evaluate(() => window.opener === null)).toBe(true);
    return copy;
  }

  const searchCopy = await openCopy(page);
  const copyLocation = searchCopy.getByTestId("search-location");
  await expect(copyLocation).toHaveValue("Antalya");
  await copyLocation.fill("Lara");
  await searchCopy.reload();
  await expect(copyLocation).toHaveValue("Lara");
  await page.reload();
  await expect(location).toHaveValue("Antalya");
  await searchCopy.close();

  await page.getByTestId("search-submit").click();
  await page.getByTestId("result-detail").click();
  const offerCopy = await openCopy(page);
  await expect(offerCopy.getByRole("heading", { name: "Fixture Hotel" })).toBeVisible();
  await offerCopy.close();

  await book.click();
  await page.getByTestId("guest-firstName").fill("Original");
  const bookingCopy = await openCopy(page);
  const copyGuest = bookingCopy.getByTestId("guest-firstName");
  await expect(copyGuest).toHaveValue("");
  await copyGuest.fill("Separate");
  await expect(page.getByTestId("guest-firstName")).toHaveValue("Original");
  await bookingCopy.close();
  await page.goto(new URL("?page=bookings", search).href);
  await (await openCopy(page)).close();
  await page.goto(new URL("?page=booking-detail&id=fixture-booking", search).href);
  const bookingDetailCopy = await openCopy(page);
  await expect(bookingDetailCopy.getByText("Rezervasyon: B4B-FIXTURE")).toBeVisible();
  await bookingDetailCopy.close();
  console.log("ok - UI-5d opens search and booking screens with independent window state");

} finally {
  await browser?.close();
  server.close();
}
