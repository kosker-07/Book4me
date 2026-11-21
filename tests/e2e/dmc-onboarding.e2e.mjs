import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright";

const base = process.env.BASE_URL || "http://127.0.0.1:3999/";
const dmcId = "00000000-0000-4000-8000-000000000040";
const packageId = "00000000-0000-4000-8000-000000000041";

test("operator opens a closed DMC and can reload its onboarding detail", async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ locale: "en-US" });
    const profile = { userId: dmcId, role: "system_admin", language: "en" };
    const payload = { name: "Acme Travel", adminEmail: "admin@example.com", packageId, subdomain: "acme-travel" };
    const detailPath = "/api/operator/dmcs/" + dmcId;
    const address = "acme-travel.bed4book.com";
    let submitted;
    await page.route("**/api/**", (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (path === "/api/auth/session") return route.fulfill({ json: { ...profile, authenticated: true } });
      if (path === "/api/me") return route.fulfill({ json: profile });
      if (path === "/api/admin/packages") return route.fulfill({ json: { items: [{ id: packageId, name: "Standard" }] } });
      if (path === "/api/operator/dmcs" && request.method() === "POST") {
        submitted = request.postDataJSON();
        return route.fulfill({ status: 201, json: { ...payload, id: dmcId, address, panelOpen: false } });
      }
      if (path === detailPath) return route.fulfill({ json: {
        id: dmcId, name: payload.name, address, admin_email: payload.adminEmail,
        contract_signed_bed4book: false, contract_signed_dmc: false,
        documents_approved: 0, admin_approved: false, panel_open: false,
      } });
      if (path === detailPath + "/contracts") return route.fulfill({ json: [] });
      return route.fulfill({ json: {} });
    });

    await page.goto(base);
    await page.getByTestId("nav-department-management").locator("summary").click();
    await page.getByTestId("nav-dmcs").click({ timeout: 5000 });
    await page.getByLabel("Company name").fill(payload.name);
    await page.getByLabel("Admin email").fill(payload.adminEmail);
    await page.getByLabel("Package").selectOption(packageId);
    await page.getByLabel("Subdomain").fill(payload.subdomain);
    await page.getByRole("button", { name: "Open DMC", exact: true }).click();
    await page.waitForURL(/page=dmc-detail/);
    assert.deepEqual(submitted, payload);

    for (const reload of [false, true]) {
      if (reload) await page.reload();
      await page.getByText(address, { exact: true }).waitFor();
      const steps = page.getByRole("list", { name: "Onboarding status" });
      assert.equal(await steps.getByRole("listitem").count(), 6);
      assert.match(await steps.locator('[aria-current="step"]').innerText(), /Contract/);
      assert.match(await steps.getByRole("listitem").first().innerText(), /Created \(closed\)/);
    }
  } finally {
    await browser.close();
  }
});
