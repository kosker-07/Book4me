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
    // #896: the entry is Commercial -> DMC Management; "Open DMC" there reveals the form
    await page.getByTestId("nav-department-commercial").locator("summary").click();
    await page.getByTestId("nav-commercial-dmc-management").click({ timeout: 5000 });
    await page.getByTestId("dmc-open").click();
    await page.getByLabel("Company name").fill(payload.name);
    await page.getByLabel("Admin email").fill(payload.adminEmail);
    await page.getByLabel("Package").selectOption(packageId);
    await page.getByLabel("Subdomain").fill(payload.subdomain);
    await page.locator("form").getByRole("button", { name: "Open DMC", exact: true }).click();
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
      assert.equal(await page.getByTestId("nav-commercial-dmc-management").count(), 0);
      assert.equal(await page.getByRole("button", { name: "Approve & activate" }).count(), 0);
      assert.deepEqual(operatorRequests, []);
    } finally {
      await browser.close();
    }
  });
}

const waitingId = "00000000-0000-4000-8000-000000000050";
const openId = "00000000-0000-4000-8000-000000000051";
const legacyId = "00000000-0000-4000-8000-000000000052";

test("DMC management lists who waits for a decision with the gates in words, and Review opens the detail", async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ locale: "en-US" });
    const profile = { userId: "op", role: "system_admin", language: "en" };
    const state = {
      [waitingId]: { id: waitingId, name: "Waiting Travel", address: "waiting.bed4book.com", admin_email: "a@example.com", contract_signed_bed4book: true, contract_signed_dmc: false, documents_approved: 2, admin_approved: false, panel_open: false },
      [openId]: { id: openId, name: "Live Tours", address: "live.bed4book.com", admin_email: "b@example.com", contract_signed_bed4book: true, contract_signed_dmc: true, documents_approved: 4, admin_approved: true, panel_open: true },
    };
    await page.route("**/api/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/auth/session") return route.fulfill({ json: { ...profile, authenticated: true } });
      if (path === "/api/me") return route.fulfill({ json: profile });
      if (path === "/api/admin/agencies") return route.fulfill({ json: { items: [
        { id: waitingId, name: "Waiting Travel", type: "master", active: true }, { id: openId, name: "Live Tours", type: "master", active: true },
        { id: legacyId, name: "Legacy DMC", type: "master", active: true }, { id: "sub-1", name: "A sub-agency", type: "sub", active: true }] } });
      const id = path.replace("/api/operator/dmcs/", "");
      if (path.startsWith("/api/operator/dmcs/") && state[id]) return route.fulfill({ json: state[id] });
      if (path === "/api/operator/dmcs/" + legacyId) return route.fulfill({ status: 404, json: { error: "NOT_FOUND" } });
      if (/\/(contracts|signatures|documents)$/.test(path)) return route.fulfill({ json: [] });
      return route.fulfill({ json: {} });
    });
    await page.goto(new URL("?page=dmc-management", base).href);
    const waiting = page.getByTestId("dmc-waiting");
    await waiting.getByText("Waiting for a decision (1)").waitFor();
    const row = waiting.getByTestId("dmc-row");
    assert.equal(await row.count(), 1, "only the closed DMC waits");
    const text = await row.innerText();
    assert.match(text, /Waiting Travel/);
    assert.match(text, /Signed by BED4BOOK only/, "gate state is written out, not a colour");
    assert.match(text, /2 of 4 approved/);
    assert.match(text, /Closed/);
    const live = page.getByTestId("dmc-open-list");
    await live.getByText("Open DMCs (1)").waitFor();
    assert.match(await live.getByTestId("dmc-row").innerText(), /Live Tours[\s\S]*Open/);
    await live.getByText("1 DMC without an onboarding record").waitFor();
    // CHANGED on purpose (base merge into #1210): the base added a hidden login help text that contains "a sub-agency" (getByText matches it as a
    // case-insensitive substring); the check is about the DMC lists, so it looks for the agency NAME inside the view, exactly
    assert.equal(await page.locator("#view").getByText("A sub-agency", { exact: true }).count(), 0, "sub-agencies are not DMCs");
    await row.getByTestId("dmc-review").click();
    await page.waitForURL((url) => url.searchParams.get("page") === "dmc-detail" && url.searchParams.get("id") === waitingId);
    await page.getByText("waiting.bed4book.com", { exact: true }).waitFor();
  } finally {
    await browser.close();
  }
});

test("DMC management shows the empty state and keeps working at 390 px in Arabic", async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ locale: "ar", viewport: { width: 390, height: 844 } });
    const profile = { userId: "op", role: "system_admin", language: "ar" };
    await page.route("**/api/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/auth/session") return route.fulfill({ json: { ...profile, authenticated: true } });
      if (path === "/api/me") return route.fulfill({ json: profile });
      return route.fulfill({ json: { items: [] } });
    });
    await page.goto(new URL("?page=dmc-management", base).href);
    await page.getByText("لا توجد شركة بانتظار القرار.").waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.dir), "rtl");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "no sideways scroll at 390 px");
    assert.equal(await page.getByText(/\bdmcm\./).count(), 0, "no raw keys");
  } finally {
    await browser.close();
  }
});

const closedDmc = "00000000-0000-4000-8000-000000000060";

async function closedPanel(browser, { locale = "en-US", viewport, gates } = {}) {
  const page = await browser.newPage({ locale, viewport });
  page.setDefaultTimeout(5000);
  const posts = [];
  await page.route("**/api/**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/api/auth/session") return route.fulfill({ json: { authenticated: true, userId: "dmc-user", role: "master_agency", agencyId: closedDmc } });
    if (path === "/api/dmc/contracts/current") return route.fulfill({ json: { contract: { id: "c1", agencyId: closedDmc, version: 1, startsOn: "2026-12-01", endsOn: "2027-12-01", services: ["Hotel"], currencies: ["EUR"], paymentTerms: "Net 30" },
      signatures: { bed4book: { side: "bed4book", signerUserId: "officer", signedAt: "2026-11-25T10:00:00Z", agencyId: closedDmc, version: 1, accepted: true }, dmc: null }, languages: ["en", "tr", "ar", "ru"] } });
    if (path === "/api/operator/dmcs/" + closedDmc && request.method() === "GET") return route.fulfill({ json: { id: closedDmc, name: "New Travel", address: "new.bed4book.com", admin_email: "x@example.com",
      contract_signed_bed4book: true, contract_signed_dmc: false, documents_approved: 1, admin_approved: false, panel_open: false, ...gates } });
    if (path === "/api/operator/dmcs/" + closedDmc + "/documents" && request.method() === "POST") { posts.push(request.postDataJSON()); return route.fulfill({ status: 201, json: { id: "d1", ...request.postDataJSON(), status: "pending" } }); }
    return route.fulfill({ status: 403, json: { error: "DMC_PANEL_CLOSED" } });
  });
  await page.goto(base);
  return { page, posts };
}

test("a DMC with a closed panel sees only the completion screen: gates in words, four documents, a send per document", async () => {
  const browser = await chromium.launch();
  try {
    const { page, posts } = await closedPanel(browser);
    const account = page.getByTestId("dmc-account");
    await account.getByRole("heading", { name: "Complete your account" }).waitFor();
    assert.match(await account.getByTestId("dmc-gate-contract").innerText(), /waiting for signatures/);
    assert.match(await account.getByTestId("dmc-gate-documents").innerText(), /1 of 4 approved/);
    assert.match(await account.getByTestId("dmc-gate-approval").innerText(), /waiting/);
    await account.getByText("Your panel opens when all three are done.").waitFor();
    assert.equal(await page.locator("#headerNav:visible, #navItems button:visible").count(), 0, "no other menu is reachable while the panel is closed");
    const slot = account.getByTestId("dmc-doc-tax_certificate");
    const send = slot.getByRole("button", { name: "Send", exact: true });
    assert.equal(await send.isDisabled(), true, "nothing to send until a reference is typed");
    await slot.getByLabel(/File reference or link/).fill("https://files.example/tax.pdf");
    await send.click();
    await slot.getByText("Sent — waiting for the operator's review.").waitFor();
    assert.deepEqual(posts, [{ type: "tax_certificate", fileRef: "https://files.example/tax.pdf" }]);
    assert.equal(await slot.getByRole("button", { name: "Send again" }).count(), 1);
    assert.equal(await account.locator("fieldset").count(), 4);
  } finally {
    await browser.close();
  }
});

test("the DMC completion screen is Arabic, right to left, without sideways scroll at 390 px", async () => {
  const browser = await chromium.launch();
  try {
    const { page } = await closedPanel(browser, { locale: "ar", viewport: { width: 390, height: 844 }, gates: { contract_signed_dmc: true, documents_approved: 4, admin_approved: false } });
    await page.getByText("أكمل حسابك").waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.dir), "rtl");
    assert.match(await page.getByTestId("dmc-gate-contract").innerText(), /وقّعه الطرفان/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "no sideways scroll");
    assert.equal(await page.getByText(/\bdmcAcct\./).count(), 0, "no raw keys");
  } finally {
    await browser.close();
  }
});

// #908 review (S1-115 + silent cap): both DMC lists have a Download of the rows shown, and a list longer than the 60 the screen reads says so.
test("DMC management lists have a Download and never silently drop DMC 61+", async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ locale: "en-US", acceptDownloads: true });
    const profile = { userId: "op", role: "system_admin", language: "en" };
    const ids = Array.from({ length: 61 }, (_, i) => "00000000-0000-4000-8000-" + String(1000 + i).padStart(12, "0"));
    await page.route("**/api/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/auth/session") return route.fulfill({ json: { ...profile, authenticated: true } });
      if (path === "/api/me") return route.fulfill({ json: profile });
      if (path === "/api/admin/agencies") return route.fulfill({ json: { items: ids.map((id, i) => ({ id, name: "DMC " + (i + 1), type: "master", active: true })) } });
      const id = path.replace("/api/operator/dmcs/", "");
      const index = ids.indexOf(id);
      if (path.startsWith("/api/operator/dmcs/") && index >= 0) return route.fulfill({ json: { id, name: "DMC " + (index + 1), address: "d" + index + ".bed4book.com", contract_signed_bed4book: true, contract_signed_dmc: index % 2 === 0, documents_approved: 1, admin_approved: index % 2 === 0, panel_open: index % 2 === 0 } });
      return route.fulfill({ json: {} });
    });
    await page.goto(new URL("?page=dmc-management", base).href);
    const note = page.getByTestId("dmc-capped");
    await note.waitFor();
    assert.match(await note.innerText(), /first 60 of 61 DMCs/, "the cap is said out loud");
    const rows = await page.getByTestId("dmc-row").count();
    assert.equal(rows, 60, "60 rows are read, no more");
    for (const [testid, file] of [["dmcm-download-waiting", "bed4book-dmcs-waiting.csv"], ["dmcm-download-open", "bed4book-dmcs-open.csv"]]) {
      const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId(testid).click()]);
      assert.equal(download.suggestedFilename(), file);
      const text = (await (await import("node:fs/promises")).readFile(await download.path(), "utf8")).replace("﻿", "");
      const lines = text.trim().split("\r\n");
      assert.ok(lines.length >= 2, "a header and at least one row");
      assert.match(lines[0], /^DMC,Address,/); // the header is the column names of the table
    }
    // the cap note and the button read in every language, never a raw key (the i18n path is relative to the page: /app/ on the real server, / on the static one)
    for (const language of ["tr", "ar", "ru"]) {
      const words = await page.evaluate(async (l) => { const m = await import(new URL("i18n.js", document.baseURI).href); m.setLanguage(l); return [m.t("dmcm.capped"), m.t("dmcm.download")]; }, language);
      for (const word of words) assert.doesNotMatch(word, /^dmcm\./, language + " has the key");
    }
  } finally {
    await browser.close();
  }
});
