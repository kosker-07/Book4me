// UI-CONTRACT-PREVIEW-1 (#1582, spec S1.36 items 2-4): the contract import preview of the new reader. API mocked in the binding preview contract of
// #1580 (posted 29 Nov 16:28Z): rooms with prices and source cells, contract notes, the not-read list and the questions; Confirm only when both are
// resolved on the server; the server's IMPORT_UNRESOLVED refusal is shown. 4 languages, 390 px.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { expect } from "playwright/test";

const origin = "http://contract.test";
const src = (cell) => ({ sheet: "Prices", cell });
const preview = (over = {}) => ({
  importId: "imp-1", sha256: "x", skipped: [], readerWarnings: [],
  hotels: [{ index: 0, name: "Rixos Premium Belek", region: "Antalya", currency: "EUR",
    rooms: [{ roomType: "Deluxe Room", header: { roomCount: 120, size: "45 m²", notes: ["Land view"] }, capacity: { maxAdults: 2, maxChildren: 2, maxInfants: 1, source: src("B4") },
      prices: [{ from: "2027-05-01", to: "2027-05-31", combination: { label: "2 adults", adults: 2, children: 0, infants: 0, childAges: [] }, amount: "945.00", currency: "EUR", source: src("D12") },
        { from: "2027-05-01", to: "2027-05-31", combination: { label: "2 adults + 1 child (2-11.99)", adults: 2, children: 1, infants: 0, childAges: [{ from: 2, to: 11.99 }] }, amount: "1110.50", currency: "EUR", source: src("E12") }] },
      { roomType: "Family Suite", header: { roomCount: 10 }, capacity: { maxAdults: null, maxChildren: null, maxInfants: null, source: src("B9") }, prices: [] }],
    terms: { promotions: [], closures: [], markets: { included: [], excluded: [{ code: "RU" }] }, notes: [{ text: "Package sale only", source: { sheet: "Terms", cell: "A3" } }, { text: "B2C +20 %", source: { sheet: "Terms", cell: "A4" } }] } }],
  unread: [{ id: "u1", sheet: "Prices", cell: "K40", text: "Gala dinner 31.12", resolution: null }],
  questions: [{ id: "q1", code: "PERIODLESS_ALLOTMENT", hotel: "Rixos Premium Belek", room: "Deluxe Room", source: src("H20"), answerType: "date_range", answer: null },
    { id: "q2", code: "MISSING_EB", hotel: "Rixos Premium Belek", room: null, source: { sheet: "Terms", cell: "A9" }, answerType: "number", answer: null }],
  ...over,
});
const browser = await chromium.launch();
try {
  const open = async ({ language = "en", width = 1440, confirmFails = false } = {}) => {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
    const calls = [];
    let current = preview();
    await page.route("**/*", async (r) => { const u = new URL(r.request().url()); if (u.origin !== origin) return r.abort();
      const req = r.request(); const body = (() => { try { return JSON.parse(req.postData()); } catch { return null; } })();
      if (u.pathname.startsWith("/api/") && req.method() !== "GET") calls.push({ method: req.method(), path: u.pathname, body });
      if (u.pathname === "/api/auth/session") return r.fulfill({ json: { authenticated: true, userId: "u", role: "system_admin", language } });
      if (u.pathname === "/api/contracts/import/preview") return r.fulfill({ json: current });
      if (u.pathname === "/api/contracts/import/imp-1/resolve") {
        current = preview({ unread: current.unread.map((x) => ({ ...x, resolution: body.unread.find((y) => y.id === x.id)?.resolution ?? x.resolution })),
          questions: current.questions.map((x) => ({ ...x, answer: body.questions.find((y) => y.id === x.id)?.answer ?? x.answer })) });
        return r.fulfill({ json: current }); }
      if (u.pathname === "/api/contracts/import/imp-1/confirm") return confirmFails ? r.fulfill({ status: 400, json: { error: "IMPORT_UNRESOLVED", unread: 1, questions: 0 } })
        : r.fulfill({ json: { hotels: [{ name: "Rixos Premium Belek", rooms: 2, nights: 31, createdHotel: false }], skipped: [] } });
      if (u.pathname.startsWith("/api/")) return r.fulfill({ json: { items: [] } });
      return r.fulfill({ path: fileURLToPath(new URL("../../web" + (u.pathname === "/" ? "/index.html" : u.pathname), import.meta.url)) }); });
    await page.goto(origin + "/?page=contract-import");
    await page.getByTestId("import-file").setInputFiles({ name: "rixos.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("PK fake") });
    await page.getByTestId("import-preview-btn").click();
    await page.getByTestId("cp-preview").waitFor();
    return { page, calls };
  };

  // 1. closed room rows; a room opens its prices, each amount with its source cell on hover; unreadable capacity is said, not guessed
  let { page, calls } = await open();
  await expect(page.getByTestId("cp-room")).toHaveCount(2);
  await expect(page.getByTestId("cp-room-prices").first()).toBeHidden();
  await page.getByTestId("cp-room").first().getByRole("button").click();
  await expect(page.getByTestId("cp-price")).toHaveCount(2);
  await expect(page.getByTestId("cp-amount").first()).toHaveText("945.00 EUR");
  await expect(page.getByTestId("cp-amount").first()).toHaveAttribute("title", "Source: Prices!D12");
  await expect(page.getByTestId("cp-room").nth(1)).toContainText("Not readable");
  // #1587 review 2 (S1-376): the source cell is visible text too (touch / keyboard), not only a hover title
  await expect(page.getByTestId("cp-room-prices").first().getByTestId("cp-src").first()).toHaveText("Prices!D12");
  // #1587 review 1 (S1-349): no native date input in the preview; the date range answer opens ONE calendar in range mode, two clicks set both ends
  await expect(page.locator('[data-testid="cp-preview"] input[type="date"]')).toHaveCount(0);
  await page.locator('input[name="cp-q1-from"]').click();
  const picker = page.getByTestId("day-picker");
  await expect(picker).toHaveCount(1); await expect(picker).toHaveAttribute("data-mode", "range");
  await picker.locator("button[data-day$='-10']").first().click(); await picker.locator("button[data-day$='-20']").first().click();
  await expect(page.locator('input[name="cp-q1-from"]')).toHaveValue(/-10$/); await expect(page.locator('input[name="cp-q1-to"]')).toHaveValue(/-20$/);
  // 2. contract notes shown (package only, B2C +20 %), markets
  await expect(page.getByTestId("cp-terms")).toContainText("Package sale only"); await expect(page.getByTestId("cp-terms")).toContainText("B2C +20 %");
  await expect(page.getByTestId("cp-terms")).toContainText("RU");
  // 3. Confirm is disabled while the not-read list and the questions are open; the reason is said
  await expect(page.getByTestId("import-confirm")).toBeDisabled();
  await expect(page.getByTestId("cp-open")).toContainText("1 not-read cells, 2 questions");
  await expect(page.getByTestId("cp-question")).toHaveCount(2);
  // 4. answers are saved with PATCH .../resolve in the contract's body; Confirm opens only when the server answer has nothing open
  await page.getByTestId("cp-unread-u1").selectOption("info");
  await page.locator('input[name="cp-q1-from"]').fill("2027-05-01"); await page.locator('input[name="cp-q1-to"]').fill("2027-10-31");
  await page.getByTestId("cp-save").click();
  await expect.poll(() => calls.find((c) => c.path.endsWith("/resolve"))?.body).toEqual({ unread: [{ id: "u1", resolution: "info" }], questions: [{ id: "q1", answer: { from: "2027-05-01", to: "2027-10-31" } }] });
  await expect(page.getByTestId("cp-open")).toContainText("0 not-read cells, 1 questions");
  // #1587 review 3: once saved, an unread row cannot be set back to "open" (re-opening is not in the contract)
  expect(await page.getByTestId("cp-unread-u1").locator("option").allTextContents()).toEqual(["Information only", "Do not load"]);
  await expect(page.getByTestId("import-confirm")).toBeDisabled();
  await page.getByTestId("cp-answer-q2").locator("input").fill("10"); await page.getByTestId("cp-save").click();
  await expect(page.getByTestId("cp-open")).toContainText("Everything is resolved");
  await expect(page.getByTestId("import-confirm")).toBeEnabled();
  await page.getByTestId("import-confirm").click();
  await expect(page.getByTestId("import-result")).toContainText("Rixos Premium Belek: 2 oda");
  assert.equal(calls.filter((c) => c.path.endsWith("/confirm")).length, 1);
  await page.close();
  // 5. the server's refusal (400 IMPORT_UNRESOLVED) is shown in the user's language
  ({ page, calls } = await open({ confirmFails: true }));
  await page.getByTestId("cp-unread-u1").selectOption("not_loaded"); await page.locator('input[name="cp-q1-from"]').fill("2027-05-01"); await page.locator('input[name="cp-q1-to"]').fill("2027-05-31");
  await page.getByTestId("cp-answer-q2").locator("input").fill("5"); await page.getByTestId("cp-save").click();
  await expect(page.getByTestId("import-confirm")).toBeEnabled(); await page.getByTestId("import-confirm").click();
  await expect(page.locator("#toast")).toContainText("still open");
  await page.close();
  // #1587 review 3 (S1-371): a failed save shows the app's error text, never a raw message / "ERROR"
  ({ page } = await open());
  await page.route("**/api/contracts/import/imp-1/resolve", (route) => route.fulfill({ status: 500, json: { error: "INTERNAL" } }));
  await page.getByTestId("cp-unread-u1").selectOption("info"); await page.getByTestId("cp-save").click();
  await expect(page.locator("#toast")).not.toHaveText(""); // the app's errText path (as Confirm): never the bare code / "ERROR"
  await expect(page.locator("#toast")).not.toHaveText(/^(ERROR|INTERNAL)$/);
  await page.close();
  // 6. languages and phone width: no raw keys, no sideways scroll
  for (const [language, width] of [["tr", 1440], ["ar", 1440], ["ru", 1440], ["en", 390]]) {
    ({ page } = await open({ language, width }));
    await expect(page.getByTestId("cp-preview")).not.toContainText(/cp\.[a-z]/);
    if (width === 390) { await page.getByTestId("cp-room").first().getByRole("button").click(); await expect(page.getByTestId("cp-src").first()).toBeVisible(); } // S1-376 at 390: visible, not hover
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), language + " " + width + ": no sideways scroll");
    await page.close();
  }
  console.log("ok - UI-CONTRACT-PREVIEW-1: room prices with source cells, notes, not-read list + questions resolved on the server before Confirm, IMPORT_UNRESOLVED, 4 languages, 390 px");
} finally { await browser.close(); }
