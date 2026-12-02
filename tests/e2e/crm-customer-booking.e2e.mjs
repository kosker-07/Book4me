// UI-CRM-2 (#944): customer 360 on the account, booking Cases block, Reservations -> Support. Unmerged server parts are muted, never invented.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { expect } from "playwright/test";
import { gotoReady } from "./_ready.mjs"; // CI-WEB-FLAKE-1 (#1595): wait for the app's first render after goto; assertions unchanged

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

async function open(browser, { role, language = "en", width = 1440, path = "dashboard" }) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, locale: language });
  await context.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
  const page = await context.newPage();
  const profile = { id: "u", userId: "u", role, agencyId: role === "master_agency" ? "a1" : null, language };
  await page.route("**/api/**", (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/crm/opportunities") return route.fulfill({ json: { items: [{ id: "o1", name: "Winter allotment", accountAgencyId: "acc1", stage: "proposal", nextStep: "Send rates" }, { id: "o2", name: "Other", accountAgencyId: "acc2", stage: "lead" }] } });
    if (pathname === "/api/admin/agencies") return route.fulfill({ json: { items: [{ id: "acc1", name: "Acme DMC", type: "master" }, { id: 7, name: "Numeric Travel", type: "master" }] } });
    if (pathname.startsWith("/api/backoffice/bookings/b1")) return route.fulfill({ json: { id: "b1", booking_no: "BK-1", hotel_name: "H", status: "confirmed", check_in: "2026-12-01", check_out: "2026-12-03", total: 100, currency: "EUR", nights: [], history: [], payments: [] } });
    if (pathname === "/api/auth/session") return route.fulfill({ json: { ...profile, authenticated: true } });
    if (pathname === "/api/me") return route.fulfill({ json: profile });
    if (pathname === "/api/dmc/permissions") return route.fulfill({ json: { modules: { hotel: true, reservations: true, finance: true, transfer: true, tour: true, reports: true } } });
    if (pathname === "/api/ai/agents") return route.fulfill({ json: { configured: false, items: [] } });
    return route.fulfill({ json: { items: [] } });
  });
  await gotoReady(page, origin + "/?page=" + path);
  await page.locator("#sidebar").waitFor();
  return page;
}
let browser;
try {
  browser = await chromium.launch();
  const page = await open(browser, { role: "system_admin", path: "crm-360" });
  // Commercial -> Customer 360 picks an account; the open opportunity of THAT account only is real, the rest is muted
  await expect(page.getByTestId("c360-account")).toBeVisible();
  await expect(page.getByTestId("c360-opp")).toHaveCount(1);
  await expect(page.getByTestId("c360-opp")).toContainText("Winter allotment");
  await expect(page.getByTestId("crm-customer360").locator(".crm-fields li")).toHaveCount(13);
  await expect(page.getByTestId("c360-timeline")).toBeVisible();
  // review of #959: an account with a NUMERIC id opened by URL must select it and keep the panel (ids are compared as strings)
  await gotoReady(page, origin + "/?page=crm-360&account=7");
  await expect(page.getByTestId("c360-account")).toHaveValue("7");
  await expect(page.getByTestId("crm-customer360")).toBeVisible();
  await expect(page.getByTestId("c360-account").locator("option:checked")).toHaveText("Numeric Travel");
  // the same component on the account screen
  await gotoReady(page, origin + "/?page=dmc-detail&id=acc1");
  await expect(page.getByTestId("crm-customer360")).toBeVisible();
  await expect(page.getByTestId("c360-open-crm")).toBeVisible();
  // #959 review 1: leave the DMC screen while it still loads -> the CRM card never lands on the next screen
  await page.route("**/api/operator/dmcs/acc1**", async (route) => { await new Promise((r) => setTimeout(r, 1500)); await route.fallback(); }); // the DMC screen loads /api/operator/dmcs/:id
  await page.evaluate(() => { history.pushState(null, "", "/?page=dmc-detail&id=acc1"); dispatchEvent(new PopStateEvent("popstate")); });
  await page.waitForTimeout(200);
  await page.getByTestId("nav-dashboard").click();
  await page.waitForTimeout(2200);
  expect(new URL(page.url()).searchParams.get("page")).toBe("dashboard");
  await expect(page.getByTestId("crm-customer360")).toHaveCount(0);
  await page.unroute("**/api/operator/dmcs/acc1**");
  // booking: Cases block, "Open a case" is muted
  await gotoReady(page, origin + "/?page=booking-detail&id=b1");
  await expect(page.getByTestId("booking-cases")).toBeVisible();
  await expect(page.getByTestId("case-open")).toBeDisabled();
  // Reservations -> Support
  await gotoReady(page, origin + "/?page=support");
  await expect(page.getByTestId("support")).toBeVisible();
  await expect(page.getByTestId("support-download")).toBeDisabled();
  await gotoReady(page, origin + "/?page=department-reservations");
  await expect(page.getByTestId("department-module-support").getByRole("button")).toHaveCount(1);
  // languages: no raw keys
  for (const language of ["tr", "ar", "ru"]) {
    const p = await open(browser, { role: "system_admin", language, path: "support" });
    await expect(p.getByTestId("support")).not.toContainText(/support\.|cases\.|crm2\./);
    await p.close();
  }
  console.log("ok - customer 360 on the account, booking cases, support list");
} finally { await browser?.close(); server.close(); }
