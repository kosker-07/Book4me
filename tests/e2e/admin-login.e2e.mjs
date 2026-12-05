// Browser test for the admin UI at /app (real Chromium via Playwright).
// Catches what the server tests cannot: JavaScript that fails to parse or
// throws in the browser. Both of these locked staging logins on 2026-11-08.
//
// Env: BASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD (the server bootstraps this admin).
import { chromium, devices } from "playwright";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";

const BASE = process.env.BASE_URL || `http://127.0.0.1:${process.env.PORT || 3000}`;
const EMAIL = process.env.ADMIN_EMAIL;
const PASSWORD = process.env.ADMIN_PASSWORD;
assert.ok(EMAIL && PASSWORD, "ADMIN_EMAIL and ADMIN_PASSWORD are required");

// Admin pages that load data from the API; each must open without an error.
const ADMIN_PAGES = ["dashboard", "bookings", "hotels", "contract-import", "markets", "agencies", "currencies", "platform-settings", "integrations", "reports", "distribution", "account"];

function watchErrors(page, allowConsole) {
  const errors = [];
  page.on("pageerror", e => errors.push("pageerror: " + e.message));
  page.on("console", m => {
    if (m.type() !== "error" || (allowConsole && allowConsole.test(m.text()))) return;
    errors.push("console: " + m.text());
  });
  page.on("requestfailed", r => errors.push("requestfailed: " + r.url()));
  return errors;
}

async function toastText(page) {
  const toast = page.getByTestId("error-message");
  return (await toast.isVisible()) ? (await toast.textContent()).trim() : "";
}

async function signIn(page, email, password) {
  await page.goto(BASE + "/app/");
  await page.getByTestId("login-email").fill(email);
  await page.getByTestId("login-password").fill(password);
  await page.getByTestId("login-submit").click();
}

async function openAdminPage(page, id) {
  const item = page.getByTestId("nav-" + id);
  const group = page.locator("details:not([open])").filter({ has: item });
  const summary = group.locator("summary");
  if (await summary.count()) await summary.click();
  await item.click();
}

async function run(name, contextOptions, body, allowConsole) {
  const browser = await chromium.launch();
  // J20 / S1-072: the UI follows the browser language; these assertions are Turkish, so run in tr-TR.
  const context = await browser.newContext({ locale: "tr-TR", ...contextOptions });
  const page = await context.newPage();
  const errors = watchErrors(page, allowConsole);
  try {
    await body(page);
    assert.deepEqual(errors, [], `${name}: browser errors`);
    console.log(`ok - ${name}`);
  } catch (e) {
    await page.screenshot({ path: `e2e-${name.replace(/\W+/g, "-")}.png`, fullPage: true }).catch(() => {});
    console.log(`not ok - ${name}`);
    throw e;
  } finally {
    await browser.close();
  }
}

// 1) Wrong password: a readable error, the login form stays.
await run("wrong password shows an error", {}, async page => {
  await signIn(page, EMAIL, PASSWORD + "-wrong");
  await page.getByTestId("error-message").waitFor({ state: "visible" });
  assert.match(await toastText(page), /E-posta veya şifre hatalı/);
  assert.equal(await page.locator("#app").isVisible(), false);
  assert.equal(await page.locator("#login").isVisible(), true);
}, /status of 401/); // the browser logs the rejected login request itself

// 2) Desktop: login opens the dashboard and every admin page loads cleanly.
await run("desktop admin login and pages", { viewport: { width: 1366, height: 900 } }, async page => {
  await signIn(page, EMAIL, PASSWORD);
  await page.locator("#app").waitFor({ state: "visible" });
  assert.equal(await page.locator("#login").isVisible(), false);
  await page.waitForLoadState("networkidle");
  assert.equal((await page.locator("#pageTitle").textContent()).trim(), "Panel");
  assert.equal(await toastText(page), "", "no error toast after login");

  assert.equal(await page.getByTestId("nav-dashboard").isVisible(), true);

  for (const id of ADMIN_PAGES) {
    await openAdminPage(page, id);
    await page.waitForLoadState("networkidle");
    const toast = await toastText(page);
    assert.ok(!/İşlem başarısız|Yetkiniz yok|Bağlantı hatası/.test(toast), `${id}: error toast "${toast}"`);
    assert.equal(await page.getByText("Veri yüklenemedi.").count(), 0, `${id}: data failed to load`);
  }

  // A page reload keeps the user signed in.
  await page.reload();
  await page.locator("#app").waitFor({ state: "visible" });
  assert.equal(await page.locator("#login").isVisible(), false, "reload must not sign the user out");
  await page.waitForLoadState("networkidle");
  assert.equal(await toastText(page), "", "no error toast after reload");

  await page.getByTestId("user-menu-toggle").click();
  await page.locator("#logout").click();
  await page.locator("#login").waitFor({ state: "visible" });
  // After logout a reload stays on the login form.
  await page.reload();
  await page.locator("#login").waitFor({ state: "visible" });
  await page.waitForLoadState("networkidle");
  assert.equal(await page.locator("#app").isVisible(), false, "logout must survive a reload");
});

// 3) Phone: the same login works and the menu opens from the menu button.
await run("mobile admin login and menu", { ...devices["iPhone 13"] }, async page => {
  await signIn(page, EMAIL, PASSWORD);
  await page.locator("#app").waitFor({ state: "visible" });
  await page.waitForLoadState("networkidle");
  assert.equal(await toastText(page), "", "no error toast after login");
  await page.locator("#menuToggle").click();
  await openAdminPage(page, "hotels");
  await page.waitForLoadState("networkidle");
  assert.equal(await page.getByText("Veri yüklenemedi.").count(), 0);
});


// 4) Appearance: system preference, explicit override, persistence across reload and logout.
await run("theme system light dark persistence", { viewport: { width: 1280, height: 800 }, colorScheme: "light" }, async page => {
  await signIn(page, EMAIL, PASSWORD);
  const menu = page.getByTestId("user-menu-toggle");
  await menu.click();
  const selector = page.locator("#themeMode");
  await selector.waitFor();
  assert.equal(await selector.inputValue(), "auto");
  assert.equal(await page.locator("html").getAttribute("data-theme"), "auto");
  assert.equal(await page.locator("html").evaluate(n => getComputedStyle(n).colorScheme), "light");
  await selector.selectOption("dark");
  assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
  assert.equal(await page.locator("html").evaluate(n => getComputedStyle(n).colorScheme), "dark");
  await page.reload();
  await menu.click();
  assert.equal(await selector.inputValue(), "dark", "manual theme survives reload");
  assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
  await page.locator("#logout").click();
  await page.locator("#login").waitFor({ state: "visible" });
  assert.equal(await page.locator("html").getAttribute("data-theme"), "dark", "theme survives logout");
  await signIn(page, EMAIL, PASSWORD);
  await menu.click();
  assert.equal(await selector.inputValue(), "dark", "theme survives login");
  await selector.selectOption("light");
  assert.equal(await page.locator("html").evaluate(n => getComputedStyle(n).colorScheme), "light");
  await selector.selectOption("auto");
  assert.equal(await page.locator("html").evaluate(n => getComputedStyle(n).colorScheme), "light");
  await page.emulateMedia({ colorScheme: "dark" });
  assert.equal(await page.locator("html").evaluate(n => getComputedStyle(n).colorScheme), "dark", "auto tracks system changes");
  assert.equal(await page.evaluate(() => localStorage.getItem("b4b-theme")), "auto");
});

// 5) Excel contract import: preview shows the hotel, nothing is saved until confirmation, confirm saves it.
await run("excel contract import preview and confirm", { viewport: { width: 1280, height: 900 } }, async page => {
  await signIn(page, EMAIL, PASSWORD);
  await page.locator("#app").waitFor({ state: "visible" });
  const dmcName = "E2E Import DMC " + Date.now();
  const decoyCompleted = page.waitForEvent("requestfinished", r => r.method() === "POST" && new URL(r.url()).pathname === "/api/admin/agencies");
  const created = await page.evaluate(async name => {
    const r = await fetch("/api/admin/agencies", { method: "POST", credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-Requested-With": "bed4book" }, body: JSON.stringify({ name, type: "master" }) });
    return { status: r.status, body: await r.json() };
  }, dmcName);
  assert.equal(created.status, 201);
  assert.ok(created.body && typeof created.body === "object");
  await decoyCompleted;
  await page.getByTestId("nav-department-product-contracts").locator("summary").click();
  await page.getByTestId("nav-contract-import").click();
  await page.getByTestId("import-form").waitFor({ state: "visible" });
  const owner = page.getByTestId("import-owner");
  await owner.waitFor({ state: "visible" });
  assert.equal((await owner.innerText()).trim(), "Sözleşme sahibi: BED4BOOK");
  assert.equal(await page.getByTestId("import-form").locator('[name="ownerAgencyId"]').count(), 0);
  const sourceFile = fileURLToPath(new URL("../server/fixtures/SEJOUR - SEJOUR KONTRAT EXCELI ORNEK FORMAT PENINSULA.xlsx", import.meta.url));
  await page.getByTestId("import-file").setInputFiles(sourceFile);
  const uploaded = page.waitForResponse(r => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/contracts/import/preview");
  await page.getByTestId("import-preview-btn").click();
  await page.getByTestId("import-preview").waitFor({ state: "visible" });
  assert.ok((await page.getByTestId("import-preview").textContent()).includes("XANADU RESORT HOTEL"));
  const response = await uploaded;
  assert.equal(response.status(), 201);
  assert.equal(new URL(response.url()).searchParams.has("ownerAgencyId"), false);
  const importId = await page.getByTestId("import-preview-result").getAttribute("data-import-id");
  assert.match(importId ?? "", /^[0-9a-f-]{36}$/i);
  const payload = await page.evaluate(async id => {
    const r = await fetch("/api/contracts/import/" + encodeURIComponent(id), { credentials: "same-origin" });
    if (!r.ok) throw new Error("stored preview unavailable: " + r.status);
    return r.json();
  }, importId);
  const expectedRooms = payload.hotels.flatMap(h => h.rooms).filter(r => r.prices?.length);
  assert.ok(expectedRooms.length > 0, "real workbook returned no price cells");
  const roomRows = page.getByTestId("cp-room");
  assert.equal(await roomRows.count(), expectedRooms.length);
  for (let i = 0; i < expectedRooms.length; i++) {
    const button = roomRows.nth(i).getByRole("button");
    await button.click();
    assert.equal(await button.getAttribute("aria-expanded"), "true");
    const details = page.getByTestId("cp-room-prices").nth(i);
    assert.equal(await details.isVisible(), true);
    assert.deepEqual(await details.getByTestId("cp-src").allTextContents(),
      expectedRooms[i].prices.map(p => p.source.sheet + "!" + p.source.cell));
    const amounts = await details.getByTestId("cp-amount").evaluateAll(cells => cells.map(c => [c.dataset.amount, c.dataset.currency]));
    assert.deepEqual(amounts, expectedRooms[i].prices.map(p => [String(p.amount), p.currency || ""]));
  }
  const unresolved = payload.unread?.length || payload.questions?.length;
  if (unresolved) {
    assert.equal(await page.getByTestId("import-confirm").isDisabled(), true, "open items block confirmation");
  }
  assert.equal(await page.getByTestId("import-confirm").isEnabled(), true, "the resolved reference workbook can be confirmed");
  const wizard = page.getByTestId("import-price-review");
  const flagsVisible = await wizard.isVisible();
  const firstPromise = page.waitForResponse(r => r.request().method() === "POST" && /\/api\/contracts\/import\/[^/]+\/(confirm|price-review)$/.test(new URL(r.url()).pathname));
  await page.getByTestId("import-confirm").click();
  const first = await firstPromise;
  assert.equal(first.status(), 200, "normal UI flow must not log a network error");
  if (flagsVisible) {
    assert.ok(new URL(first.url()).pathname.endsWith("/price-review"), "flagged upload requests separate review before final confirm");
    assert.equal((await first.json()).priceReview.state, "required");
    assert.equal(await page.getByTestId("import-result").isVisible(), false, "ordinary approval did not store the flagged import");
    const second = page.getByTestId("import-price-review-approve");
    await second.waitFor({ state: "visible" });
    await second.click();
  } else assert.ok(new URL(first.url()).pathname.endsWith("/confirm"), "ordinary approval works when no anomaly is flagged");
  await page.getByTestId("import-result").waitFor({ state: "visible" });
  assert.match(await page.getByTestId("import-result").textContent(), /XANADU RESORT HOTEL: 5 oda/);
  assert.equal(await toastText(page), "");
  const expectedHref = "/api/contracts/import/" + importId + "/original";
  assert.equal(await page.getByTestId("import-result").locator("a[download]").getAttribute("href"), expectedHref);
  // Open persisted history in a fresh tab, without aborting traffic on the source tab.
  // Do not wait for global network idle: the application may keep background requests open.
  const reopened = await page.context().newPage();
  const freshErrors = watchErrors(reopened);
  await reopened.goto(BASE + "/app/?page=contract-import", { waitUntil: "domcontentloaded" });
  const historyDownload = reopened.getByTestId("import-history").locator('a[download][href="' + expectedHref + '"]');
  await historyDownload.waitFor({ state: "visible" });
  const downloaded = reopened.waitForEvent("download");
  await historyDownload.click();
  const download = await downloaded;
  assert.equal(await download.failure(), null);
  assert.deepEqual(await readFile(await download.path()), await readFile(sourceFile), "fresh history tab downloads the original workbook");
  assert.deepEqual(freshErrors, [], "the fresh history tab must have no browser errors");
  console.log("ok - source cells match displayed prices; archived Excel matches original bytes");

});

// Same-contract revision against a real app and database, using synthetic workbooks only.
function revisionWorkbook(hotel, amount) {
  const member = (name, content) => {
    const file = Buffer.from(name), body = Buffer.from(content), header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0); header.writeUInt16LE(20, 4);
    header.writeUInt32LE(body.length, 18); header.writeUInt32LE(body.length, 22); header.writeUInt16LE(file.length, 26);
    return Buffer.concat([header, file, body]);
  };
  const day = offset => new Date(Date.now() + (45 + offset) * 86400000).toISOString().slice(0, 10);
  const rows = [["HOTEL NAME", hotel], ["CURRENCY", "EUR"], ["REGION", "ANTALYA"], ["CONCEPT", "All Inclusive"],
    ["", day(0), day(2)], ["STANDARD ROOM", "", "", "Max 2 Adults"], ["ALLOTMENT", "5"], ["DOUBLE", amount]];
  const xml = rows.map((row, ri) => '<row r="' + (ri + 1) + '">' + row.map((value, ci) => value
    ? '<c r="' + String.fromCharCode(65 + ci) + (ri + 1) + '" t="inlineStr"><is><t>' + value + '</t></is></c>' : "").join("") + '</row>').join("");
  return Buffer.concat([
    member("xl/workbook.xml", '<workbook><sheets><sheet name="Rates" r:id="rId1"/></sheets></workbook>'),
    member("xl/worksheets/sheet1.xml", "<worksheet><sheetData>" + xml + "</sheetData></worksheet>"),
  ]);
}
async function verifyBrowserRevision(page, language, account) {
    assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(new URL(BASE).hostname), "this write test only runs on local synthetic data");
    await signIn(page, account?.email ?? EMAIL, account?.password ?? PASSWORD);
    await page.locator("#app").waitFor({ state: "visible" });
    if (account) {
      const session = await page.request.get(BASE + "/api/auth/session");
      assert.equal(session.status(), 200);
      const me = await session.json();
      assert.equal(me.role, "master_agency");
      assert.equal(me.agencyId, account.agencyId);
      const permissions = await page.request.get(BASE + "/api/dmc/permissions");
      assert.equal(permissions.status(), 200);
      assert.equal((await permissions.json()).modules.hotel, true);
    }
    const hotel = "E2E Revision " + language + " " + Date.now();
    const workbook = revisionWorkbook(hotel, "1000"), revision = revisionWorkbook(hotel, "1200");
    const preview = await page.request.post(BASE + "/api/contracts/import/preview", {
      headers: { "Content-Type": "application/octet-stream", "X-Requested-With": "bed4book", "X-File-Name": "original.xlsx" }, data: workbook,
    });
    assert.equal(preview.status(), 201);
    const { importId } = await preview.json();
    const saved = await page.request.post(BASE + "/api/contracts/import/" + importId + "/confirm", {
      headers: { "X-Requested-With": "bed4book" }, data: {
        cancellationPolicy: { freeUntilDays: 7, penaltyType: "nights", penaltyValue: 1, noShowPenaltyType: "percent", noShowPenaltyValue: 100 },
        paymentTerms: { dueDaysBeforeCheckIn: 14 },
      },
    });
    assert.equal(saved.status(), 200);
    const { contractId } = (await saved.json()).hotels[0];
    await page.goto(BASE + "/app/?page=contract-detail&id=" + encodeURIComponent(contractId));
    await page.getByTestId("excel-revision-panel").waitFor({ state: "visible" });
    assert.match(await page.locator("html").getAttribute("lang"), new RegExp("^" + language + "(?:-|$)", "i"));
    if (language === "ar") assert.equal(await page.locator("html").getAttribute("dir"), "rtl");
    const pendingActions = [];
    page.on("request", req => {
      const path = new URL(req.url()).pathname;
      if (req.method() === "POST" && path.includes("/excel-revision-")) pendingActions.push(path.split("/excel-revision-").at(-1));
    });
    const clickAndWait = async (id, part) => {
      const [response] = await Promise.all([
        page.waitForResponse(r => r.request().method() === "POST" && new URL(r.url()).pathname.endsWith("/excel-revision-" + part)),
        page.getByTestId("excel-revision-" + id).click(),
      ]);
      assert.equal(response.status(), part === "prepare" ? 201 : 200, part + " must hit the actual authorized server route");
      return response.json();
    };
    const revisionName = "season-revision-" + language + ".xlsx";
    await page.getByTestId("excel-revision-file").setInputFiles({ name: revisionName, mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: revision });
    const compared = await clickAndWait("compare", "preview");
    assert.equal(compared.contractId, contractId);
    assert.equal(compared.readOnly, true);
    assert.equal(compared.differences.length, 1);
    const result = page.getByTestId("excel-revision-result");
    await result.getByText(/1000\.00 EUR.*Rates!B8/).waitFor({ state: "visible" });
    await result.getByText(/1200\.00 EUR.*Rates!B8/).waitFor({ state: "visible" });
    const picked = page.getByTestId("excel-revision-select-row");
    await picked.check();
    const prepared = await clickAndWait("prepare", "prepare");
    assert.equal(prepared.needsSecond, true);
    assert.equal(prepared.applied, false);
    await page.getByTestId("excel-revision-price-warning").waitFor({ state: "visible" });
    assert.equal(await page.getByTestId("excel-revision-apply").isVisible(), false);
    assert.deepEqual(pendingActions, ["preview", "prepare"]);
    const approved = await clickAndWait("second", "price-review");
    assert.equal(approved.approved, true);
    assert.equal(approved.applied, false);
    const applied = await clickAndWait("apply", "apply");
    assert.equal(applied.contractId, contractId);
    assert.equal(applied.updatedNights, 3);
    assert.deepEqual(pendingActions, ["preview", "prepare", "price-review", "apply"]);
    await page.goto(BASE + "/app/?page=contract-import");
    const original = page.getByTestId("import-history").locator('a[download][href="/api/contracts/import/' + prepared.revisionId + '/original"]');
    await original.waitFor({ state: "visible" });
    const [download] = await Promise.all([page.waitForEvent("download"), original.click()]);
    assert.equal(download.suggestedFilename(), revisionName);
    assert.deepEqual(await readFile(await download.path()), revision, "archived revision bytes equal the sent workbook");
    return {contractId, revisionId: prepared.revisionId, version: prepared.version, workbook: revision};
}

for (const [locale, language, width] of [["tr-TR", "tr", 1280], ["en-US", "en", 1280], ["ar", "ar", 390], ["ru-RU", "ru", 390]]) {
  await run("real Excel revision " + language, { locale, viewport: { width, height: 900 }, acceptDownloads: true }, async page => {
    await verifyBrowserRevision(page, language);
  });
}

let revisionTenantA, revisionTenantB, revisionA, revisionB;
await run("create two synthetic DMC revision accounts", { locale: "en-US" }, async page => {
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(new URL(BASE).hostname));
  await signIn(page, EMAIL, PASSWORD);
  await page.locator("#app").waitFor({ state: "visible" });
  const headers = { "X-Requested-With": "bed4book" };
  const createTenant = async label => {
    const account = {email: "revision-" + label + "-" + Date.now() + "@test.local", password: globalThis.crypto.randomUUID()};
    const agency = await page.request.post(BASE + "/api/admin/agencies", { headers, data: { name: "Revision DMC " + label + " " + Date.now(), type: "master" } });
    assert.equal(agency.status(), 201);
    const {id: agencyId} = await agency.json();
    const user = await page.request.post(BASE + "/api/admin/users", { headers, data: {...account, role: "master_agency", agencyId} });
    assert.equal(user.status(), 201);
    return { ...account, agencyId };
  };
  revisionTenantA = await createTenant("alpha");
  revisionTenantB = await createTenant("bravo");
  assert.notEqual(revisionTenantA.agencyId, revisionTenantB.agencyId);
  // Seed the hotel entitlement in the disposable browser DB, not via a mocked permission endpoint.
  const db = new URL(process.env.DATABASE_URL);
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(db.hostname));
  assert.ok(["/b4b_revision", "/bed4book_e2e"].includes(db.pathname));
  const { Client } = (await import("pg")).default;
  const client = new Client({ connectionString: db.href });
  await client.connect();
  try {
    const pkg = await client.query("INSERT INTO packages(name) VALUES($1) RETURNING id", ["Excel revision E2E " + globalThis.crypto.randomUUID()]);
    const packageId = pkg.rows[0].id;
    await client.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'hotel',true)", [packageId]);
    const seeded = await client.query(
      "UPDATE agencies SET package_id=$1, contract_services=ARRAY['hotel'] WHERE id=ANY($2::uuid[])",
      [packageId, [revisionTenantA.agencyId, revisionTenantB.agencyId]]);
    assert.equal(seeded.rowCount, 2);
  } finally {
    await client.end();
  }
});

await run("real Excel revision own DMC A", { locale: "en-US", viewport: { width: 1280, height: 900 }, acceptDownloads: true }, async page => {
  revisionA = await verifyBrowserRevision(page, "en", revisionTenantA);
});

await run("real Excel revision own DMC B", { locale: "en-US", viewport: { width: 1280, height: 900 }, acceptDownloads: true }, async page => {
  revisionB = await verifyBrowserRevision(page, "en", revisionTenantB);
  assert.notEqual(revisionA.contractId, revisionB.contractId);
});

async function verifyForeignRevisionDenied(page, account, own, foreign) {
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(new URL(BASE).hostname));
  await signIn(page, account.email, account.password);
  await page.locator("#app").waitFor({ state: "visible" });
  const session = await page.request.get(BASE + "/api/auth/session");
  assert.equal(session.status(), 200);
  const me = await session.json();
  assert.equal(me.role, "master_agency");
  assert.equal(me.agencyId, account.agencyId);
  const {contractId, revisionId, version, workbook} = foreign;
  const ownContract = await page.request.get(BASE + "/api/admin/contracts/" + own.contractId);
  assert.equal(ownContract.status(), 200);
  const otherContract = await page.request.get(BASE + "/api/admin/contracts/" + contractId);
  assert.equal(otherContract.status(), 404);
  assert.equal((await otherContract.json()).error, "NOT_FOUND");
  const ledger = await page.request.get(BASE + "/api/contracts/imports");
  assert.equal(ledger.status(), 200);
  const items = (await ledger.json()).items;
  assert.ok(items.some(item => item.id === own.revisionId));
  assert.equal(items.some(item => item.id === revisionId), false);
  const root = BASE + "/api/admin/contracts/" + contractId + "/excel-revision-";
  const headers = { "X-Requested-With": "bed4book" };
  const compare = await page.request.post(root + "preview", {headers:{...headers,"Content-Type":"application/octet-stream"},data:workbook});
  assert.equal(compare.status(), 404);
  assert.equal((await compare.json()).error, "NOT_FOUND");
  for(const part of ["price-review","apply"]){
    const result = await page.request.post(root + part, {headers,data:{revisionId,version,approve:true}});
    assert.equal(result.status(), 404, "foreign tenant cannot " + part);
    assert.equal((await result.json()).error, "NOT_FOUND");
  }
  const original = await page.request.get(BASE + "/api/contracts/import/" + revisionId + "/original");
  assert.equal(original.status(), 404, "foreign tenant cannot download the archive");
}
for (const direction of ["A to B", "B to A"]) {
  await run("foreign DMC isolation " + direction, { locale: "en-US" }, async page => {
    if (direction === "A to B") await verifyForeignRevisionDenied(page, revisionTenantA, revisionA, revisionB);
    else await verifyForeignRevisionDenied(page, revisionTenantB, revisionB, revisionA);
  });
}

// T15 hotel/room/rate-plan/calendar coverage runs in this same process: the web UI workflow
// invokes only this file, so chaining keeps the new checks in CI without a workflow edit.
await import("./hotel-inventory.e2e.mjs");

// D1 approval gate: back_office sees Approve/Reject but no agent Save; a DMC role sees no AI Center at all.
await import("./ai-approval-gate.e2e.mjs");

console.log("all browser checks passed");
