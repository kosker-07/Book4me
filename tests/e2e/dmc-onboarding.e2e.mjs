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
      if (path === detailPath + "/signatures") return route.fulfill({ json: [] });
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

const contractTerms = {
  startsOn: "2026-12-01", endsOn: "2027-12-01", services: ["Hotel"],
  currencies: ["EUR", "USD"], paymentTerms: "Net 30", extraTerms: null,
};
const contract = { ...contractTerms, id: "contract-1", agencyId: dmcId, version: 1 };
const bed4bookSignature = {
  id: "signature-1", side: "bed4book", version: 1, accepted: true,
  signerUserId: "officer", signedAt: "2026-11-22T10:00:00Z",
};

test("operator creates a contract version, reviews its terms and signs it", async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ locale: "en-US" });
    const profile = { userId: dmcId, role: "system_admin", language: "en" };
    const detailPath = "/api/operator/dmcs/" + dmcId;
    let saved;
    let signature;
    await page.route("**/api/**", (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (path === "/api/auth/session" || path === "/api/me") {
        return route.fulfill({ json: { ...profile, authenticated: true } });
      }
      if (path === detailPath) return route.fulfill({ json: {
        id: dmcId, name: "Acme Travel", contract_signed_bed4book: !!signature,
        contract_signed_dmc: false, documents_approved: 0, admin_approved: false, panel_open: false,
      } });
      if (path === detailPath + "/contracts") {
        if (request.method() === "POST") {
          saved = request.postDataJSON();
          return route.fulfill({ status: 201, json: contract });
        }
        return route.fulfill({ json: saved ? [contract] : [] });
      }
      if (path === detailPath + "/contracts/1/sign") {
        assert.equal(request.method(), "POST");
        signature = bed4bookSignature;
        return route.fulfill({ status: 201, json: signature });
      }
      if (path === detailPath + "/signatures") return route.fulfill({ json: signature ? [signature] : [] });
      return route.fulfill({ json: {} });
    });

    await page.goto(new URL("?page=dmc-detail&id=" + dmcId, base).href);
    await page.getByLabel("Start date").fill(contractTerms.startsOn, { timeout: 5000 });
    await page.getByLabel("End date").fill(contractTerms.endsOn);
    await page.getByLabel("Hotel", { exact: true }).check();
    await page.getByLabel("Currencies").fill("eur, usd");
    await page.getByLabel("Payment terms").fill(contractTerms.paymentTerms);
    await page.getByRole("button", { name: "Create version" }).click();
    await page.getByText("Net 30", { exact: true }).waitFor();
    assert.deepEqual(saved, contractTerms);
    await page.getByRole("button", { name: "Sign for BED4BOOK" }).click();
    await page.getByText("officer", { exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Sign for BED4BOOK" }).count(), 0);
  } finally {
    await browser.close();
  }
});

test("DMC reviews its current contract and must accept before signing in its chosen language", async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ locale: "en-US" });
    const profile = { userId: dmcId, role: "master_agency", language: "en" };
    let signed;
    let operatorRequest = false;
    await page.route("**/api/**", (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (path.startsWith("/api/operator/")) operatorRequest = true;
      if (path === "/api/auth/session" || path === "/api/me") {
        return route.fulfill({ json: { ...profile, authenticated: true } });
      }
      if (path === "/api/dmc/contracts/current") return route.fulfill({ json: {
        contract, signatures: { bed4book: bed4bookSignature, dmc: signed ?
          { ...bed4bookSignature, id: "signature-2", side: "dmc", signerUserId: "dmc-officer", language: signed.language } :
          null }, languages: ["en", "tr", "ar", "ru"],
      } });
      if (path === "/api/dmc/contracts/1/sign") {
        assert.equal(request.method(), "POST");
        signed = request.postDataJSON();
        return route.fulfill({ status: 201, json: { ...bed4bookSignature, side: "dmc" } });
      }
      return route.fulfill({ json: {} });
    });

    await page.goto(new URL("?page=dmc-contract", base).href);
    await page.getByText("Net 30", { exact: true }).waitFor({ timeout: 5000 });
    const sign = page.getByRole("button", { name: "Sign contract" });
    assert.equal(await sign.isDisabled(), true);
    await page.getByLabel("Signing language").selectOption("tr");
    await page.getByText("Ödeme koşulları", { exact: true }).waitFor();
    await page.getByLabel("Bu sözleşmeyi kabul ediyorum").check();
    await sign.click();
    await page.getByText("dmc-officer", { exact: true }).waitFor();
    assert.deepEqual(signed, { accept: true, language: "tr" });
    assert.equal(operatorRequest, false);
  } finally {
    await browser.close();
  }
});
