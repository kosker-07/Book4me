import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const origin = "http://hotelbeds-search.test";
const browser = await chromium.launch();

try {
  for (const role of ["system_admin", "back_office", "sub_agency"]) {
    const page = await browser.newPage({ locale: "tr-TR" });
    page.setDefaultTimeout(5000);
    const requests = [];
    await page.route("**/*", async route => {
      const { origin: requestOrigin, pathname } = new URL(route.request().url());
      if (requestOrigin !== origin) return route.abort();
      if (pathname === "/api/auth/session") {
        return route.fulfill({ json: { authenticated: true, userId: "user", role } });
      }
      if (pathname === "/api/me") return route.fulfill({ json: {} });
      if (pathname === "/api/agency/searches") {
        const body = route.request().postDataJSON();
        requests.push(body);
        const offer = (id, name, source) => ({
          quoteId: id,
          hotel: { name },
          source,
          checkIn: body.checkIn,
          checkOut: body.checkOut,
          rooms: body.rooms,
          total: 100,
          currency: "EUR",
        });
        const results = body.page === 1 ? [offer("own", "Own inventory")] : [];
        if (body.supplier_test === "hotelbeds") {
          results.push(offer("test-" + body.page, "Test hotel " + body.page, "supplier"));
        }
        return route.fulfill({
          json: { results, pagination: { page: body.page, hasMore: body.page === 1 } },
        });
      }
      if (pathname.startsWith("/api/")) return route.fulfill({ status: 404, json: {} });
      const file = pathname === "/" ? "/index.html" : pathname;
      return route.fulfill({ path: fileURLToPath(new URL("../../web" + file, import.meta.url)) });
    });

    await page.goto(origin + "/?page=search");
    const submit = page.getByTestId("search-submit");
    const toggle = page.getByRole("checkbox", { name: "Hotelbeds test sonuçlarını göster" });
    const cards = page.getByTestId("result-card");
    await submit.click();
    await cards.filter({ hasText: "Own inventory" }).waitFor();
    assert.equal(Object.hasOwn(requests[0], "supplier_test"), false);
    assert.equal(await cards.getByText("TEST", { exact: true }).count(), 0);
    if (role !== "system_admin") {
      assert.equal(await toggle.count(), 0);
    } else {
      // CHANGED on purpose (#1589 item 5, owner 29 Nov 22:05 TRT, S1.34): the operator's Hotelbeds test switch sits behind "⋯"; open it first. The assertions are unchanged.
      await page.getByTestId("search-more").click();
      await toggle.check();
      await submit.click();
      await cards.filter({ hasText: "Test hotel 1" }).getByText("TEST", { exact: true }).waitFor();
      assert.equal(requests[1].supplier_test, "hotelbeds");
      assert.equal(await cards.filter({ hasText: "Own inventory" }).getByText("TEST", { exact: true }).count(), 0);
      await page.getByTestId("search-load-more").click();
      await cards.filter({ hasText: "Test hotel 2" }).getByText("TEST", { exact: true }).waitFor();
      assert.equal(requests[2].supplier_test, "hotelbeds");
      await page.getByTestId("search-more").click(); // CHANGED on purpose (#1589 item 5): the switch is behind "⋯" (closed by the clicks since)
      await toggle.uncheck();
      await submit.click();
      await cards.filter({ hasText: "Test hotel 1" }).waitFor({ state: "detached" });
      await cards.filter({ hasText: "Own inventory" }).waitFor();
      assert.equal(Object.hasOwn(requests[3], "supplier_test"), false);
    }
    await page.close();
  }
} finally {
  await browser.close();
}
