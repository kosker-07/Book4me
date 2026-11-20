// Run against a local static server serving web/ at its root.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { expect } from "playwright/test";

const base = process.env.BASE_URL || "http://127.0.0.1:3999/";
const userId = "00000000-0000-4000-8000-000000000001";
const agencyId = "00000000-0000-4000-8000-000000000002";
const operator = "/api/operator/dmcs/" + agencyId;
const agency = { id: agencyId, name: "Cedar DMC", type: "master", active: false };
const date = "2026-11-20T08:00:00Z";
const contract = {
  id: "contract-2", agencyId, version: 2, startsOn: "2026-12-01", endsOn: "2027-12-01",
  services: ["hotel"], currencies: ["EUR"], extraTerms: null, paymentTerms: null, createdAt: date,
};
const signature = {
  id: "signature-2", agencyId, contractId: contract.id, version: 2, side: "bed4book",
  signerUserId: userId, language: null, accepted: true, signedAt: date,
};
const documentTypes = ["signed_contract", "company_info", "tax_certificate", "bank_info"];
const reason = "The tax number is unreadable.";

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

function link(page, id) {
  const url = new URL(base);
  url.searchParams.set("page", page);
  if (id) url.searchParams.set("id", id);
  return url.href;
}

const onboardingUrl = link("dmc-onboarding", agencyId);
const slot = (page, type) => page.getByTestId("onboarding-document-" + type);
const action = (parent, name) => parent.getByRole("button", { name, exact: true });

async function withSession(run, { role = "system_admin", rejectSigning = false } = {}) {
  const context = await browser.newContext({ locale: "en-US" });
  context.setDefaultTimeout(5000);
  const profile = { userId, role, agencyId: role === "system_admin" ? null : agencyId, language: "en" };
  const calls = [];
  const contracts = [contract, { ...contract, id: "contract-1", version: 1 }];
  const signatures = [];
  const documents = documentTypes.slice(0, 3).map((type, index) => ({
    id: "doc-" + type, agencyId, type, status: index === 1 ? "approved" : "pending",
    reason: null, fileRef: "fixture/" + type, uploadedBy: userId,
    decidedBy: index === 1 ? userId : null, decidedAt: index === 1 ? date : null,
    createdAt: date, updatedAt: date,
  }));

  try {
    await context.route("**/api/**", async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      const method = request.method();
      calls.push({ method, path, body: request.postDataJSON() });
      const respond = (json, status = 200) => route.fulfill({ json, status });
      switch (method + " " + path) {
        case "GET /api/auth/session": return respond({ ...profile, authenticated: true });
        case "GET /api/me": return respond(profile);
        case "GET /api/dmc/permissions": return respond({ modules: { hotel: false } });
        case "GET /api/admin/agencies": return respond({ items: [agency] });
        case "GET /api/admin/users": return respond({ items: [] });
        case "GET " + operator:
          return respond({
            id: agencyId, name: agency.name, package_id: "standard",
            admin_email: "officer@example.test", subdomain: "cedar", address: "cedar.bed4book.com",
            contract_signed_bed4book: signatures.length > 0, contract_signed_dmc: false,
            documents_approved: documents.filter(({ status }) => status === "approved").length,
            admin_approved: false, panel_open: false,
          });
        case "GET " + operator + "/contracts": return respond(contracts);
        case "GET " + operator + "/contracts/2": return respond(contract);
        case "GET " + operator + "/contracts/1": return respond(contracts[1]);
        case "GET " + operator + "/signatures": return respond(signatures);
        case "GET " + operator + "/documents": return respond(documents);
        case "POST " + operator + "/contracts/2/sign":
          if (rejectSigning) return respond({ error: "ALREADY_SIGNED" }, 409);
          signatures.push(signature);
          return respond(signature, 201);
        case "POST " + operator + "/documents/doc-signed_contract/approve":
          Object.assign(documents[0], { status: "approved", decidedBy: userId, decidedAt: date });
          return respond(documents[0]);
        case "POST " + operator + "/documents/doc-tax_certificate/reject": {
          const rejectedReason = request.postDataJSON()?.reason;
          if (!rejectedReason?.trim()) return respond({ error: "INVALID_INPUT", fields: { reason: "REQUIRED" } }, 400);
          Object.assign(documents[2], { status: "rejected", reason: rejectedReason, decidedBy: userId, decidedAt: date });
          return respond(documents[2]);
        }
        default:
          return path.startsWith("/api/operator/dmcs")
            ? respond({ error: "NOT_FOUND" }, 404)
            : respond({ items: [] });
      }
    });

    await run(await context.newPage(), calls);
  } finally {
    await context.close();
  }
}

test("U5-T1 opens the same onboarding record from the agency row and deep link", async () => {
  await withSession(async (page) => {
    await page.goto(link("agencies"));
    await action(page.getByRole("row").filter({ hasText: agency.name }), "Onboarding").click();
    await expect(page).toHaveURL(onboardingUrl);
    await expect(page.getByRole("heading", { name: agency.name })).toBeVisible();

    await page.reload();
    await expect(page).toHaveURL(onboardingUrl);
    await expect(page.getByTestId("onboarding-gates")).toContainText(/panel.*closed/i);
    await expect(page.getByTestId("onboarding-contract-2")).toBeVisible();
    await expect(page.getByTestId("onboarding-contract-1")).toBeVisible();
    await expect(page.getByTestId("onboarding-documents").locator('[data-testid^="onboarding-document-"]')).toHaveCount(4);
    await expect(slot(page, "signed_contract")).toContainText(/pending/i);
    await expect(slot(page, "company_info")).toContainText(/approved/i);
    await expect(slot(page, "tax_certificate")).toContainText(/pending/i);
    await expect(slot(page, "bank_info")).toContainText(/not uploaded/i);
  });
});

test("U5-T2 records the officer signature for the selected version", async () => {
  await withSession(async (page, calls) => {
    await page.goto(onboardingUrl);
    const sign = action(page.getByTestId("onboarding-contract-2"), "Sign");
    await sign.click();
    await expect(page.getByTestId("onboarding-signatures")).toContainText(/bed4book/i);
    await expect(sign).toHaveCount(0);
    await expect(action(page.getByTestId("onboarding-contract-1"), "Sign")).toBeVisible();
    assert.equal(calls.filter(({ method, path }) => method === "POST" && path === operator + "/contracts/2/sign").length, 1);
  });
});

test("U5-T2 shows a signing error and keeps the unsigned version unchanged", async () => {
  await withSession(async (page, calls) => {
    await page.goto(onboardingUrl);
    const sign = action(page.getByTestId("onboarding-contract-2"), "Sign");
    await sign.click();
    await expect(page.locator("#toast")).toBeVisible();
    await expect(page.getByTestId("onboarding-signatures")).not.toContainText(/bed4book/i);
    await expect(sign).toBeEnabled();
    assert.equal(calls.filter(({ method }) => method === "POST").length, 1);
  }, { rejectSigning: true });
});

test("U5-T3 approves only the chosen pending document", async () => {
  await withSession(async (page, calls) => {
    await page.goto(onboardingUrl);
    const target = slot(page, "signed_contract");
    await action(target, "Approve").click();
    await expect(target).toContainText(/approved/i);
    await expect(slot(page, "company_info")).toContainText(/approved/i);
    await expect(slot(page, "tax_certificate")).toContainText(/pending/i);
    await expect(slot(page, "bank_info")).toContainText(/not uploaded/i);
    assert.deepEqual(calls.filter(({ method }) => method === "POST").map(({ path }) => path), [
      operator + "/documents/doc-signed_contract/approve",
    ]);
  });
});

test("U5-T4 and U5-T5 require a rejection reason and retain one slot awaiting re-upload", async () => {
  await withSession(async (page, calls) => {
    await page.goto(onboardingUrl);
    const target = slot(page, "tax_certificate");
    const input = target.getByRole("textbox", { name: /reason/i });
    await action(target, "Reject").click();
    await expect(input).toHaveAttribute("required", "");
    assert.equal(await input.evaluate((element) => element.validity.valueMissing), true);
    assert.equal(calls.some(({ method }) => method === "POST"), false);
    await expect(target).toContainText(/pending/i);

    await input.fill(reason);
    await action(target, "Reject").click();
    await expect(target).toContainText(/rejected/i);
    await expect(target).toContainText(reason);
    assert.deepEqual(calls.filter(({ method }) => method === "POST"), [
      { method: "POST", path: operator + "/documents/doc-tax_certificate/reject", body: { reason } },
    ]);

    await page.reload();
    await expect(target).toHaveCount(1);
    await expect(target).toContainText(/re-upload expected/i);
    await expect(target).toContainText(reason);
  });
});

for (const [role, start] of [["sub_agency", "search"], ["master_agency", "dashboard"]]) {
  test("U5-T6 falls back without operator requests for " + role, async () => {
    await withSession(async (page, calls) => {
      await page.goto(onboardingUrl);
      await expect(page).toHaveURL(link(start));
      await expect(page.getByTestId("nav-" + start)).toHaveAttribute("aria-current", "page");
      assert.equal(calls.some(({ path }) => path.startsWith("/api/operator/dmcs")), false);
    }, { role });
  });
}
