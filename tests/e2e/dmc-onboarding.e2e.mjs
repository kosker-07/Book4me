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
      if (path === detailPath + "/documents") return route.fulfill({ json: [] });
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
      if (path === detailPath + "/documents") return route.fulfill({ json: [] });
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

test("operator records and reviews four documents before activating", async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const detailPath = "/api/operator/dmcs/" + dmcId;
    const types = ["signed_contract", "company_info", "tax_certificate", "bank_info"];
    const documents = new Map();
    let active = false;
    let attempts = 0;
    await page.route("**/api/**", (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (["/api/auth/session", "/api/me"].includes(path)) {
        return route.fulfill({ json: { userId: dmcId, role: "system_admin", language: "en", authenticated: true } });
      }
      if (path === detailPath) return route.fulfill({ json: {
        id: dmcId, name: "Acme Travel", contract_signed_bed4book: true, contract_signed_dmc: true,
        documents_approved: [...documents.values()].filter((doc) => doc.status === "approved").length,
        admin_approved: active, panel_open: active,
      } });
      if (path === detailPath + "/contracts") return route.fulfill({ json: [contract] });
      if (path === detailPath + "/signatures") return route.fulfill({ json: [bed4bookSignature] });
      if (path === detailPath + "/approve") {
        if (++attempts === 1) return route.fulfill({ status: 409, json: { error: "ONBOARDING_GATES_INCOMPLETE" } });
        active = true;
        return route.fulfill({ json: { approved: true } });
      }
      if (path === detailPath + "/documents") {
        if (request.method() === "GET") return route.fulfill({ json: [...documents.values()] });
        const { type, fileRef } = request.postDataJSON();
        assert.ok(types.includes(type));
        assert.equal(fileRef, type + ".pdf");
        const document = { id: type, type, fileRef, status: "pending" };
        documents.set(type, document);
        return route.fulfill({ status: 201, json: document });
      }
      if (path.startsWith(detailPath + "/documents/")) {
        const [id, action] = path.split("/").slice(-2);
        const document = documents.get(id);
        document.status = action === "approve" ? "approved" : "rejected";
        if (action === "reject") {
          document.reason = request.postDataJSON().reason;
          assert.equal(document.reason, "Wrong date");
        }
        return route.fulfill({ json: document });
      }
      return route.fulfill({ json: {} });
    });

    await page.goto(new URL("?page=dmc-detail&id=" + dmcId, base).href);
    const activate = page.getByRole("button", { name: "Approve & activate" });
    await activate.waitFor({ timeout: 5000 });
    assert.equal(await activate.isDisabled(), true);
    for (const [index, label] of ["Signed contract", "Company information", "Tax certificate", "Bank information"].entries()) {
      const slot = page.getByRole("group", { name: label, exact: true });
      const save = () => slot.getByRole("button", { name: "Save file reference" }).click();
      await slot.getByLabel("File reference").fill(types[index] + ".pdf");
      await save();
      if (index === 0) {
        const reject = slot.getByRole("button", { name: "Reject" });
        await reject.waitFor();
        assert.equal(await reject.isDisabled(), true);
        await slot.getByLabel("Rejection reason").fill("Wrong date");
        await reject.click();
        await slot.getByText("Wrong date", { exact: true }).waitFor();
        await slot.getByLabel("File reference").fill(types[index] + ".pdf");
        await save();
      }
      await slot.getByRole("button", { name: "Approve", exact: true }).click();
      await slot.getByText("Approved", { exact: true }).waitFor();
    }
    if (process.env.ONBOARDING_SHOTS) {
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 900 });
        await page.screenshot({ path: process.env.ONBOARDING_SHOTS + "/dmc-onboarding-" + width + ".png", fullPage: true });
      }
    }
    assert.equal(await activate.isEnabled(), true);
    await activate.click();
    await page.getByText(/ONBOARDING_GATES_INCOMPLETE/).waitFor();
    await activate.click();
    await page.locator('[aria-current="step"]').getByText("Active").waitFor();
    assert.equal(await activate.count(), 0);
  } finally {
    await browser.close();
  }
});

for (const role of ["master_agency", "sub_agency"]) {
  test(role + " cannot open operator onboarding by direct link", async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      const operatorRequests = [];
      await page.route("**/api/**", (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path.startsWith("/api/operator/dmcs")) operatorRequests.push(path);
        if (["/api/auth/session", "/api/me"].includes(path)) {
          return route.fulfill({ json: { userId: dmcId, role, language: "en", authenticated: true } });
        }
        return route.fulfill({ status: 403, json: { error: "FORBIDDEN" } });
      });
      await page.goto(new URL("?page=dmc-detail&id=" + dmcId, base).href);
      await page.waitForURL((url) => url.searchParams.get("page") !== "dmc-detail", { timeout: 5000 });
      assert.equal(await page.getByTestId("nav-dmcs").count(), 0);
      assert.equal(await page.getByRole("button", { name: "Approve & activate" }).count(), 0);
      assert.deepEqual(operatorRequests, []);
    } finally {
      await browser.close();
    }
  });
}
