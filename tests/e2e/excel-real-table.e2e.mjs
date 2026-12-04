import { chromium } from "playwright";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const base = new URL(process.env.BASE_URL ?? "http://127.0.0.1:3000");
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(base.hostname), "acceptance runs only against the isolated loopback app");
assert.ok(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD, "isolated test login required");
const files = [
  "granada-okurcalar-s26-middle-east.xlsx", "rixos-premium-belek-s26.xlsx",
  "rixos-sungate-s26.xlsx", "sejour-xanadu-w2122-sample.xlsx", "serenity-queen-2026.xlsx",
];
const browser = await chromium.launch();
const failures = [];
const dayFirst = iso => iso.slice(8, 10) + "." + iso.slice(5, 7) + "." + iso.slice(0, 4);
const fixtureDay = offset => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const tuple = (...values) => JSON.stringify(values);
try {
  const ctx = await browser.newContext({ locale: "tr-TR", timezoneId: "UTC", viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(new URL("/app/", base).href);
  await page.getByTestId("login-email").fill(process.env.ADMIN_EMAIL);
  await page.getByTestId("login-password").fill(process.env.ADMIN_PASSWORD);
  await page.getByTestId("login-submit").click();
  const nav = page.getByTestId("nav-department-product-contracts");
  await nav.waitFor({ state: "visible" });
  const agency = `E2E Excel table ${Date.now()}`;
  const add = await page.evaluate(async name => {
    const r = await fetch("/api/admin/agencies", { method: "POST", credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-Requested-With": "bed4book" },
      body: JSON.stringify({ name, type: "master" }) });
    return r.status;
  }, agency);
  assert.equal(add, 201, "test DMC created in the isolated browser environment");
  for (const file of files) {
    try {
      await page.goto(new URL("/app/", base).href);
      const group = page.getByTestId("nav-department-product-contracts");
      const navLink = page.getByTestId("nav-contract-import");
      await group.waitFor({ state: "visible" });
      if (!(await navLink.isVisible())) await group.locator("summary").click();
      await navLink.click();
      await page.locator("select[name=ownerAgencyId]").selectOption({ label: agency });
      await page.getByTestId("import-file").setInputFiles(fileURLToPath(new URL(`../fixtures/contract-formats/${file}`, import.meta.url)));
      const responsePromise = page.waitForResponse(r => new URL(r.url()).pathname === "/api/contracts/import/preview" && r.request().method() === "POST");
      await page.getByTestId("import-preview-btn").click();
      const response = await responsePromise;
      assert.equal(response.status(), 201, `${file}: real server accepted the workbook for preview`);
      // Read the stored, authentic preview via the same authenticated HTTP session. Chromium's
      // inspector may discard the large upload response body before Playwright can retrieve it.
      const previewRoot = page.getByTestId("import-preview-result");
      await previewRoot.locator('table[data-testid="import-preview"]').waitFor();
      const importId = await previewRoot.getAttribute("data-import-id");
      assert.match(importId ?? "", /^[0-9a-f-]{36}$/i, `${file}: server preview ID attached to real UI`);
      const preview = await page.request.get(new URL("/api/contracts/import/" + importId, base).href);
      assert.equal(preview.status(), 200, `${file}: stored preview is readable in the authenticated session`);
      const data = await preview.json();
      const expected = data.hotels.flatMap(h => h.rooms.flatMap(room => (room.prices ?? []).map(p =>
        tuple(room.roomType ?? room.name, dayFirst(p.from) + " – " + dayFirst(p.to), p.combination.label,
          p.amount, p.currency || "", p.source.sheet + "!" + p.source.cell)))).sort();
      assert.ok(expected.length, `${file}: source-priced rows returned by real API`);
      const toggles = page.getByTestId("cp-room");
      // The inspected preview PR supplies these room rows and source badges. An older summary-only
      // page must fail here rather than treating a successful upload as a validated table.
      assert.ok(await toggles.count(), `${file}: real UI did not render any combination room rows`);
      for (const row of await toggles.all()) {
        const button = row.getByRole("button").first();
        if (await button.count()) await button.click();
      }
      const rendered = await page.getByTestId("cp-price").evaluateAll(rows => rows.map(row => JSON.stringify([
        row.closest('[data-testid="cp-room-prices"]')?.previousElementSibling?.querySelector("strong")?.textContent?.trim(),
        row.children[0]?.textContent?.trim(), row.children[1]?.textContent?.trim(),
        row.querySelector('[data-testid="cp-amount"]')?.dataset.amount,
        row.querySelector('[data-testid="cp-amount"]')?.dataset.currency,
        row.querySelector('[data-testid="cp-src"]')?.textContent?.trim(),
      ])));
      assert.equal(await page.getByTestId("cp-price").filter({ visible: true }).count(), expected.length,
        `${file}: all rows are actually visible after expanding`);
      const currencyDisplays = await page.getByTestId("cp-amount").evaluateAll(cells => cells.map(c =>
        [c.dataset.amount, c.dataset.currency, c.dataset.currencyMissing, c.textContent.trim()]));
      for (const [amount, currency, missing, display] of currencyDisplays) {
        if (currency) assert.equal(display, amount + " " + currency, "visible amount/currency matches rendered metadata");
        else {
          assert.equal(missing, "true", "unknown currency has a visible warning");
          assert.match(display, new RegExp("^" + amount.replace(".", "\\.") + " · .+"));
        }
      }
      assert.deepEqual(rendered.sort(), expected, `${file}: all room/period/combination/amount/source tuples match the actual preview`);
      console.log(`ok - S1-430 ${file}: ${expected.length} real table rows`);
    } catch (error) {
      const line = `${file}: ${error instanceof Error ? error.message : String(error)}`;
      failures.push(line);
      console.error(`not ok - S1-430 ${line}`);
    }
  }

  try {
    const call = async (method, path, body, xml = false) => {
      const res = await page.request.fetch(new URL(path, base).href, {
        method, headers: { "X-Requested-With": "bed4book",
          ...(xml ? { "Content-Type": "application/octet-stream", "X-File-Name": "browser-fixture.xlsx" }
            : { "Content-Type": "application/json" }) },
        ...(body === undefined ? {} : { data: body }),
      });
      return { status: res.status(), body: await res.json() };
    };
    const sub = await call("POST", "/api/admin/agencies", { name: agency + " Sub", type: "sub" });
    assert.equal(sub.status, 201, JSON.stringify(sub.body));
    const credentials = { email: `excel-browser-${randomUUID()}@test.local`, password: "Fixture!" + randomUUID() };
    const user = await call("POST", "/api/admin/users", { ...credentials, role: "sub_agency", agencyId: sub.body.id });
    assert.equal(user.status, 201);
    const hotelName = "Excel Search " + Date.now();
    const rows = [["HOTEL NAME", hotelName], ["REGION", "ANTALYA"], ["", fixtureDay(1), fixtureDay(3)],
      ["STANDARD DOUBLE"], ["ALLOTMENT", "5", "5"], ["DOUBLE", "100", "100"],
      ["FAMILY SUITE"], ["ALLOTMENT", "5", "5"], ["DOUBLE", "150", "150"]];
    const member = (path, xml) => {
      const n = Buffer.from(path), b = Buffer.from(xml), h = Buffer.alloc(30);
      h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(b.length, 18);
      h.writeUInt32LE(b.length, 22); h.writeUInt16LE(n.length, 26); return Buffer.concat([h, n, b]);
    };
    const sheet = `<worksheet><sheetData>${rows.map((row, i) => `<row r="${i + 1}">${row.map((v, j) => v
      ? `<c r="${String.fromCharCode(65 + j)}${i + 1}" t="inlineStr"><is><t>${v}</t></is></c>` : "").join("")}</row>`).join("")}</sheetData></worksheet>`;
    const bytes = Buffer.concat([
      member("xl/workbook.xml", '<workbook><sheets><sheet name="Search" r:id="rId1"/></sheets></workbook>'),
      member("xl/worksheets/sheet1.xml", sheet),
    ]);
    const pre = await call("POST", "/api/contracts/import/preview", bytes, true);
    assert.equal(pre.status, 201, JSON.stringify(pre.body));
    const stored = await call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, {
      cancellationPolicy: { freeUntilDays: 7, penaltyType: "nights", penaltyValue: 1, noShowPenaltyType: "percent", noShowPenaltyValue: 100 },
      paymentTerms: { dueDaysBeforeCheckIn: 14 },
      capacities: ["STANDARD DOUBLE", "FAMILY SUITE"].map(name => ({ hotel: hotelName, name, adults: 2 })),
    });
    assert.equal(stored.status, 200, JSON.stringify(stored.body));
    const hotelId = stored.body.hotels[0].hotelId;
    const activate = await call("PATCH", `/api/admin/hotels/${hotelId}`, { status: "active" });
    assert.equal(activate.status, 200, JSON.stringify(activate.body));
    const overview = await call("GET", `/api/admin/hotels/${hotelId}`);
    assert.equal(overview.status, 200, JSON.stringify(overview.body));
    assert.equal(overview.body.ratePlans.length, 2);
    for (const p of overview.body.ratePlans) {
      const published = await call("POST", "/api/admin/publications", {
        ratePlanId: p.id, agencyId: sub.body.id, markupType: "percent", markupValue: 0,
      });
      assert.equal(published.status, 201, JSON.stringify(published.body));
    }
    const agencyContext = await browser.newContext({ locale: "tr-TR", timezoneId: "UTC", viewport: { width: 1440, height: 900 } });
    const search = await agencyContext.newPage();
    await search.goto(new URL("/app/", base).href);
    await search.getByTestId("login-email").fill(credentials.email);
    await search.getByTestId("login-password").fill(credentials.password);
    await search.getByTestId("login-submit").click();
    await search.getByTestId("nav-search").click();
    await search.getByTestId("search-location").fill(hotelName);
    const ready = search.waitForResponse(r => new URL(r.url()).pathname === "/api/agency/searches" && r.request().method() === "POST");
    await search.getByTestId("search-submit").click();
    const result = await ready;
    assert.equal(result.status(), 200);
    const offers = (await result.json()).results.filter(r => r.hotel.id === hotelId);
    assert.deepEqual(offers.map(r => [r.room.name, r.total, r.currency]).sort(),
      [["FAMILY SUITE", "450.00", "EUR"], ["STANDARD DOUBLE", "300.00", "EUR"]]);
    const cards = search.getByTestId("result-card").filter({ hasText: hotelName });
    await cards.first().waitFor({ state: "visible" });
    assert.equal(await cards.count(), 2);
    for (const [room, amount] of [["STANDARD DOUBLE", 300], ["FAMILY SUITE", 450]]) {
      const card = cards.filter({ hasText: room });
      assert.equal(await card.count(), 1, room);
      const text = (await card.locator(".price").textContent()).replace(/\u00a0/g, " ");
      assert.ok(text.includes(String(amount)) && /EUR|€/.test(text), `${room}: displayed exact EUR offer`);
    }
    await agencyContext.close();
    console.log("ok - S1-378 real browser search shows both imported room types and their exact totals");
  } catch (error) {
    const line = "real browser search: " + (error instanceof Error ? error.message : String(error));
    failures.push(line);
    console.error("not ok - S1-378 " + line);
  }
} finally { await browser.close(); }
assert.deepEqual(failures, [], "S1-430 real Excel table acceptance");
