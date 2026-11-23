// Run against a local static server serving web/. All API responses are mocked.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, expect } from "playwright/test";

const base = process.env.BASE_URL || "http://127.0.0.1:3999/";
const smokePath = "/api/operator/suppliers/hotelbeds/smoke";
const connectionId = "00000000-0000-4000-8000-000000000001";
const testName = "Bağlantıyı test et";
const bookName = "Test rezervasyonu + iptal";
let browser;

before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function withIntegrations(run, { role = "system_admin", initialStatus = "active" } = {}) {
  const context = await browser.newContext({ locale: "tr-TR" });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const profile = { userId: connectionId, role, agencyId: null, language: "tr" };
  const connection = { id: connectionId, kind: "hotel_api", name: "Hotelbeds", status: initialStatus };
  let exists = initialStatus !== null;
  const smokeRequests = [];
  const registrations = [];
  let respond;
  try {
    await page.route("**/api/**", async (route) => {
      const request = route.request();
      switch (new URL(request.url()).pathname) {
        case "/api/auth/session":
          return route.fulfill({ json: { ...profile, authenticated: true } });
        case "/api/me":
          return route.fulfill({ json: profile });
        case "/api/integrations":
          if (request.method() === "POST") {
            registrations.push(request.postDataJSON());
            exists = true;
            connection.status = "disabled";
            return route.fulfill({ status: 201, json: connection });
          }
          return route.fulfill({ json: { items: exists ? [connection] : [] } });
        case "/api/integrations/" + connectionId:
          connection.status = request.postDataJSON().status;
          return route.fulfill({ json: connection });
        case "/api/admin/distribution-rules":
        case "/api/admin/agencies":
          return route.fulfill({ json: { items: [] } });
        case smokePath:
          smokeRequests.push(request.postDataJSON());
          return route.fulfill(await new Promise((resolve) => { respond = resolve; }));
        default:
          return route.fulfill({ json: {} });
      }
    });
    await page.goto(new URL("?page=integrations", base).href);
    await run({
      page,
      smokeRequests,
      registrations,
      reply: async (status, json) => {
        await expect.poll(() => typeof respond).toBe("function");
        const complete = respond;
        respond = undefined;
        complete({ status, json });
      },
    });
  } finally {
    respond?.({ status: 500, json: {} });
    await context.close();
  }
}

test("S4-048g Hotelbeds tests follow the operator switch", async () => {
  await withIntegrations(async ({ page, smokeRequests }) => {
    const row = page.getByRole("row").filter({ hasText: "Hotelbeds" });
    await expect(row.getByRole("button", { name: testName })).toBeDisabled();
    await expect(row.getByRole("button", { name: bookName })).toBeDisabled();
    await row.getByRole("button", { name: "Aç", exact: true }).click();
    await expect(row.getByRole("button", { name: testName })).toBeEnabled();
    await expect(row.getByRole("button", { name: bookName })).toBeEnabled();
    assert.deepEqual(smokeRequests, []);
  }, { initialStatus: "disabled" });
});

test("S4-048g other roles cannot open Integrations", async () => {
  for (const role of ["back_office", "master_agency", "sub_agency"]) {
    await withIntegrations(async ({ page }) => {
      await expect(page.getByTestId("nav-integrations")).toHaveCount(0);
      await expect(page.getByRole("heading", { name: "Entegrasyonlar" })).toHaveCount(0);
      await expect.poll(() => new URL(page.url()).searchParams.get("page")).not.toBe("integrations");
    }, { role });
  }
});

test("S4-048g the dedicated registration starts Hotelbeds disabled", async () => {
  await withIntegrations(async ({ page, registrations }) => {
    await page.getByRole("button", { name: "Hotelbeds ekle" }).click();
    assert.deepEqual(registrations, [{ kind: "hotel_api", name: "Hotelbeds" }]);
    const row = page.getByRole("row").filter({ hasText: "Hotelbeds" });
    await expect(row).toContainText("Kapalı");
    await expect(row.getByRole("button", { name: bookName })).toBeDisabled();
  }, { initialStatus: null });
});

test("S4-048h booking requires confirmation and reports booking and cancellation", async () => {
  await withIntegrations(async ({ page, smokeRequests, reply }) => {
    const testButton = page.getByRole("button", { name: testName });
    const bookButton = page.getByRole("button", { name: bookName });
    page.once("dialog", (dialog) => dialog.dismiss());
    await bookButton.click();
    assert.deepEqual(smokeRequests, []);
    let confirmation;
    page.once("dialog", (dialog) => {
      confirmation = dialog.message();
      return dialog.accept();
    });
    await bookButton.click();
    assert.equal(confirmation, "Test ortamında bir test rezervasyonu yapılıp hemen iptal edilecek");
    await expect(bookButton).toBeDisabled();
    await expect(testButton).toBeDisabled();
    await expect.poll(() => smokeRequests).toEqual([{ book: true }]);
    await reply(200, {
      status: { ok: true, durationMs: 14 },
      availability: { hotels: 2, rooms: 3, rates: 4, durationMs: 25 },
      booking: {
        clientReference: "B4B-TEST-1234567890",
        rate: { rateClass: "PUB", net: "95.50" },
        booked: { state: "CONFIRMED", reference: "HB-1" },
        cancelled: { state: "CANCELLED", reference: "HB-1" },
      },
      totalMs: 60,
    });
    await expect(page.getByText(/CONFIRMED.*HB-1/)).toBeVisible();
    await expect(page.getByText(/CANCELLED/)).toBeVisible();
    await expect(bookButton).toBeEnabled();
    await expect(testButton).toBeEnabled();
  });
});

test("S4-048h smoke errors render and release the controls", async () => {
  await withIntegrations(async ({ page, smokeRequests, reply }) => {
    const testButton = page.getByRole("button", { name: testName });
    const bookButton = page.getByRole("button", { name: bookName });
    for (const [status, body, message] of [
      [409, { error: "SUPPLIER_OFF" }, "Hotelbeds kapalı — önce Aç"],
      [503, { error: "SUPPLIER_DISABLED" }, "Hotelbeds anahtarları tanımlı değil"],
      [502, { error: "SUPPLIER_ERROR", code: "UNAVAILABLE", operation: "availability" }, /UNAVAILABLE.*availability/],
    ]) {
      await testButton.click();
      await expect(bookButton).toBeDisabled();
      await reply(status, body);
      await expect(page.getByText(message)).toBeVisible();
      await expect(testButton).toBeEnabled();
      await expect(bookButton).toBeEnabled();
    }
    assert.deepEqual(smokeRequests, [{}, {}, {}]);
  });
});
