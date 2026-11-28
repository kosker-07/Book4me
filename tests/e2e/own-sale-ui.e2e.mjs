// UI-OWN-1 (#898, spec S1.26): no owner choice on the hotel and contract forms (owner shown as text); open for sale: BED4BOOK market + own sub-agencies. API mocked.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { expect } from "playwright/test";
// CHANGED on purpose (#1412 UI-COMPACT-1): plan actions live in the row "⋯" menu. The test opens the menu first and then clicks the same action; every assertion below is unchanged.
const planAction = async (p, testid) => {
  const menu = p.getByTestId(testid.replace(/^plan-[a-z]+-/, "plan-menu-")), item = p.getByTestId(testid);
  await expect(async () => { if (!(await item.isVisible())) await menu.click(); await expect(item).toBeVisible({ timeout: 1000 }); }).toPass({ timeout: 10000 }); // retry: the page may still be re-rendering right after goto
  await item.click();
};

const webRoot = new URL("../../web/", import.meta.url);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, "http://localhost");
  try { const file = new URL(pathname === "/" ? "index.html" : pathname.slice(1), webRoot); if (!file.href.startsWith(webRoot.href)) throw new Error("x");
    response.setHeader("Content-Type", types[file.pathname.slice(file.pathname.lastIndexOf("."))] ?? "application/octet-stream"); response.end(await readFile(file)); }
  catch { response.writeHead(404).end(); }
});
await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
const origin = "http://127.0.0.1:" + server.address().port;

const calls = [];
let role_ = "master_agency";
async function open(browser, { role = "master_agency", language = "en", width = 1440, path = "dashboard" } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, locale: language });
  await context.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
  role_ = role;
  const page = await context.newPage();
  const profile = { id: "u", userId: "u", role, agencyId: role === "master_agency" ? "a1" : null, language };
  await page.route("**/api/**", (route) => {
    const { pathname } = new URL(route.request().url());
    const req = route.request(); if (req.method() !== "GET") calls.push({ method: req.method(), pathname, body: (() => { try { return JSON.parse(req.postData()); } catch { return null; } })() });
    const J = (o) => route.fulfill({ json: o });
    if (pathname === "/api/admin/hotels" && req.method() === "GET") return J({ items: [] });
    if (pathname === "/api/admin/agencies") return J({ items: [{ id: "m1", name: "Acme DMC", type: "master", active: true }] });
    if (pathname === "/api/admin/hotels/h1") return J({ id: "h1", name: "Hotel One", location: "Belek", status: "active", rooms: [{ id: "r1", name: "Double" }], ratePlans: [{ id: "p1", room_id: "r1", board_name: "BB", currency: "EUR", active: true, cancellation_policy: { type: "free" }, payment_terms: { type: "on_stay" } }],
      publications: [{ id: "pub1", agency_id: "s1", agency_name: "Sub One", rate_plan_id: "p1", markup_type: "percent", markup_value: 5, active: true, source: "publication" }, { id: "mk1", agency_id: "b4b", agency_name: "BED4BOOK", rate_plan_id: null, markup_type: "percent", markup_value: 0, active: false, source: "market" }] });
    if (pathname === "/api/admin/publication-agencies") return J({ items: role_ === "master_agency" ? [{ id: "s1", name: "Sub One" }, { id: "b4b", name: "BED4BOOK" }] : [{ id: "s1", name: "Sub One" }] });
    if (pathname === "/api/dmc/subagencies") return J({ items: [{ id: "s1", name: "Sub One" }] });
    if (req.method() === "POST" && pathname === "/api/admin/publications") return route.fulfill({ status: 201, json: { id: "x" } });
    if (pathname === "/api/auth/session") return route.fulfill({ json: { ...profile, authenticated: true } });
    if (pathname === "/api/me") return route.fulfill({ json: profile });
    if (pathname === "/api/dmc/permissions") return route.fulfill({ json: { modules: { hotel: true, reservations: true, finance: true, transfer: true, tour: true, reports: true } } });
    if (pathname === "/api/ai/agents") return route.fulfill({ json: { configured: false, items: [] } });
    return route.fulfill({ json: { items: [] } });
  });
  await page.goto(origin + "/?page=" + path);
  await page.locator("#sidebar").waitFor();
  return page;
}
let browser;
try {
  browser = await chromium.launch();
  // operator: the hotel form has no owner choice, the owner is text "BED4BOOK"
  let page = await open(browser, { role: "system_admin", path: "hotels" });
  await expect(page.getByTestId("owner-readonly")).toContainText("BED4BOOK");
  await expect(page.locator("select[name=ownerAgencyId]")).toHaveCount(0);
  await page.goto(origin + "/?page=contract-import");
  await expect(page.getByTestId("import-form")).toBeVisible();
  await expect(page.getByTestId("owner-readonly")).toContainText("BED4BOOK");
  await expect(page.locator("select[name=ownerAgencyId]")).toHaveCount(0);
  // S1-250/251 (added in the finishing PR): the preview upload sends no owner parameter at all
  const previewRequest = page.waitForRequest((r) => r.url().includes("/api/contracts/import/preview"));
  await page.locator("input[type=file]").setInputFiles({ name: "contract.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("x") });
  await page.getByTestId("import-preview-btn").click();
  expect(new URL((await previewRequest).url()).search).toBe("");
  await page.close();
  // DMC: owner is its own company; open for sale shows two groups: BED4BOOK market (state text, margin) and own sub-agencies only
  page = await open(browser, { role: "master_agency", path: "hotels" });
  await expect(page.getByTestId("owner-readonly")).toContainText("your company");
  await expect(page.locator("select[name=ownerAgencyId]")).toHaveCount(0);
  await page.goto(origin + "/?page=hotel-detail&id=h1");
  await planAction(page, "plan-pubs-p1");
  await expect(page.getByText("Deactivated for BED4BOOK").first()).toBeVisible(); // the row and the form both say it
  await expect(page.getByTestId("market-closed-note")).toContainText("existing bookings stay"); // S1-254 (added in the finishing PR)
  const market = page.getByTestId("market-form");
  await expect(market).toContainText("BED4BOOK market");
  await page.getByTestId("market-margin").fill("7.5");
  await page.getByTestId("market-open").click();
  await expect.poll(() => calls.find((c) => c.pathname === "/api/admin/publications")?.body).toEqual({ ratePlanId: "p1", agencyId: "b4b", platformMarginPercent: 7.5 });
  await page.goto(origin + "/?page=hotel-detail&id=h1");
  await planAction(page, "plan-pubs-p1");
  const subs = page.locator("select[name=agencyId]");
  await expect(subs.locator("option")).toHaveText(["Sub One"]); // BED4BOOK is not in the sub-agency choice
  await page.close();
  // operator publication editor: only its own sub-agencies, no market form
  page = await open(browser, { role: "system_admin", path: "hotel-detail&id=h1" });
  await planAction(page, "plan-pubs-p1");
  await expect(page.getByTestId("market-form")).toHaveCount(0);
  await page.close();
  // languages: no raw keys
  for (const language of ["tr", "ar", "ru"]) {
    const p = await open(browser, { role: "master_agency", language, path: "hotels" });
    await expect(p.getByTestId("owner-readonly")).not.toContainText(/own\./);
    await p.close();
  }
  // S1-254 note in every language (added after the review: it was asserted in English only)
  const noteIn = {};
  for (const language of ["en", "tr", "ar", "ru"]) {
    const p3 = await open(browser, { role: "master_agency", language, path: "hotel-detail&id=h1" }); await planAction(p3, "plan-pubs-p1");
    const shown = (await p3.getByTestId("market-closed-note").innerText()).trim();
    const expected = await p3.evaluate(async () => (await import("/i18n.js")).t("own.marketClosedNote"));
    expect(expected).not.toBe("own.marketClosedNote"); expect(shown).toBe(expected); noteIn[language] = shown; await p3.close();
  }
  expect(new Set(Object.values(noteIn)).size).toBe(4); // four real translations, not one string four times
  console.log("ok - owner is shown not chosen; open for sale: market + own sub-agencies");
} finally { await browser?.close(); server.close(); }
