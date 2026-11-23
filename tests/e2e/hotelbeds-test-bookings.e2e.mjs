import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ locale: "tr-TR" });
  page.setDefaultTimeout(5000);
  const origin = "http://hotelbeds-ui.test";
  const bookingsPath = "/api/operator/suppliers/hotelbeds/test-bookings";
  const booking = {
    id: "test-booking",
    clientReference: "B4B-TEST-001",
    reference: "HB-TEST-001",
    state: "CONFIRMED",
    createdAt: "2026-11-20T12:00:00Z",
    cancellationPolicy: [
      { from: "2099-11-22T12:00:00Z", amount: "20.00", currency: "EUR" },
      { from: "2099-11-21T12:00:00Z", amount: "12.50", currency: "EUR" },
    ],
  };
  const actions = [];
  let items = [];
  await page.route("**/*", async route => {
    const { origin: requestOrigin, pathname } = new URL(route.request().url());
    const method = route.request().method();
    if (requestOrigin !== origin) return route.abort();
    if (pathname === "/") {
      return route.fulfill({ contentType: "text/html", body: "<main></main><p role=status></p>" });
    }
    if (pathname === "/reports.js" || pathname === "/i18n.js") {
      const path = fileURLToPath(new URL("../../web" + pathname, import.meta.url));
      return route.fulfill({ path, contentType: "text/javascript" });
    }
    if (pathname === "/api/integrations" && method === "GET") {
      return route.fulfill({ json: { items: [{ id: "hb", kind: "hotel_api", name: "Hotelbeds" }] } });
    }
    if (method === "GET" && ["/api/admin/distribution-rules", "/api/admin/agencies"].includes(pathname)) {
      return route.fulfill({ json: { items: [] } });
    }
    if (pathname === bookingsPath && method === "GET") return route.fulfill({ json: { testBookings: items } });
    actions.push([method, pathname]);
    if (pathname === bookingsPath && method === "POST") {
      items = [booking];
      return route.fulfill({ json: { testBooking: booking } });
    }
    if (pathname === bookingsPath + "/test-booking/cancel-quote" && method === "GET") {
      return route.fulfill({ json: { free: false, fee: { amount: "12.50", currency: "EUR" } } });
    }
    if (pathname === bookingsPath + "/test-booking/cancel" && method === "POST") {
      items = [];
      return route.fulfill({ json: { testBooking: { ...booking, state: "CANCELLED" } } });
    }
    return route.fulfill({ status: 404, json: {} });
  });

  await page.goto(origin);
  await page.evaluate(async () => {
    const { integrations } = await import("/reports.js");
    await integrations({
      view: () => document.querySelector("main"),
      card: (title, content) => {
        const section = document.createElement("section");
        const heading = document.createElement("h2");
        heading.textContent = title;
        section.append(heading, content);
        return section;
      },
      btn: (text, action, primary, testId) => {
        const button = document.createElement("button");
        button.textContent = text;
        button.onclick = action;
        if (testId) button.dataset.testid = testId;
        return button;
      },
      api: async (path, { method = "GET", body } = {}) => {
        const response = await fetch(path, { method, body: JSON.stringify(body) });
        if (!response.ok) throw new Error(method + " " + path);
        return response.json();
      },
      message: text => { document.querySelector("body > p[role=status]").textContent = text; },
      errText: error => error.message,
    });
  });

  await page.getByText("TEST ORTAMI", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Test rezervasyonu yap", exact: true }).click();
  const row = page.getByRole("row").filter({ hasText: booking.clientReference });
  await row.getByText(booking.reference, { exact: true }).waitFor();
  await row.getByText(booking.state, { exact: true }).waitFor();
  await row.getByText(new Date(booking.cancellationPolicy[1].from).toLocaleString("tr"), { exact: true }).waitFor();
  assert.notEqual(await row.getByRole("cell").nth(4).textContent(), "—");

  const cancel = row.getByRole("button", { name: "İptal et", exact: true });
  const quote = ["GET", bookingsPath + "/test-booking/cancel-quote"];
  const writes = [["POST", bookingsPath], quote];
  for (const accept of [false, true]) {
    const confirmation = page.waitForEvent("dialog").then(async dialog => {
      const details = [dialog.type(), dialog.message()];
      if (accept) await dialog.accept();
      else await dialog.dismiss();
      return details;
    });
    await cancel.click();
    const fee = new Intl.NumberFormat("tr", { style: "currency", currency: "EUR" }).format(12.5);
    assert.deepEqual(await confirmation, ["confirm", `İptal ücreti ${fee}. Test rezervasyonu iptal edilsin mi?`]);
    if (!accept) {
      await cancel.waitFor();
      assert.deepEqual(actions, writes);
    }
  }
  await row.waitFor({ state: "detached" });
  assert.deepEqual(actions, [...writes, quote, ["POST", bookingsPath + "/test-booking/cancel"]]);
  assert.equal(await page.locator("body > p[role=status]").textContent(), "");
  console.log("Hotelbeds test booking, cancellation fee, dismissal and confirmation passed.");
} finally {
  await browser.close();
}
