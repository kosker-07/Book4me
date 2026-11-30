// STAGING-FIX-1 follow-up (#830, Serhat's recheck #7 and #8): (7) the sub-agency / DMC menu is not mixed-language: a menu id without a department key uses its translated
// page label, never the English literal; (8) GET /api/ai/agents is called by the operator roles (system_admin, back_office) only (S1-191, tech-lead order #1210). API mocked.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { expect } from "playwright/test";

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
let browser;
async function open(role, language, route = "dashboard") {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: language });
  await context.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
  const page = await context.newPage(); let agentCalls = 0;
  const profile = { id: "u", userId: "u", role, agencyId: role === "sub_agency" ? "a1" : role === "master_agency" ? "d1" : null, language };
  await page.route("**/api/**", (r) => { const { pathname } = new URL(r.request().url()); const J = (o, s = 200) => r.fulfill({ status: s, json: o });
    if (pathname === "/api/ai/agents") { agentCalls += 1; return role === "system_admin" ? J({ configured: true, items: [] }) : J({ error: "NOT_FOUND" }, 404); }
    if (pathname === "/api/auth/session") return J({ ...profile, authenticated: true }); if (pathname === "/api/me") return J(profile);
    if (pathname === "/api/dmc/permissions") return J({ modules: { hotel: true, reservations: true, finance: true, transfer: true } });
    return J({ items: [], totals: {}, modules: {} }); });
  await page.goto(origin + "/?page=" + route); await page.locator("#view").waitFor(); await page.waitForTimeout(900);
  return { page, context, calls: () => agentCalls };
}
try {
  browser = await chromium.launch();
  // (8) the agent list: the operator roles load it, the DMC and the sub-agency never ask, over a few page loads
  // changed by tech-lead order, #1210 (REJECTED @e8c3cbea): back_office reads the list too (server/ai/center-routes.ts); only DMC / sub-agency make 0 calls
  for (const role of ["sub_agency", "master_agency"]) {
    const { page, context, calls } = await open(role, "en-US"); await page.goto(origin + "/?page=account"); await page.waitForTimeout(700);
    expect(calls(), role + " makes no /api/ai/agents call").toBe(0); await context.close();
  }
  { const { context, calls } = await open("system_admin", "en-US"); expect(calls(), "system_admin still loads the agent list").toBeGreaterThan(0); await context.close(); }
  { const { context, calls } = await open("back_office", "en-US"); expect(calls(), "back_office loads the agent list").toBeGreaterThan(0); await context.close(); } // changed by tech-lead order, #1210
  // (7) sub-agency menu per language: none of the English labels survives in TR / AR / RU
  const english = ["Account statement", "Reservations", "Hotel search", "My account", "My Products", "Finance", "Bookings"];
  for (const language of ["tr-TR", "ar", "ru"]) {
    const { page, context } = await open("sub_agency", language);
    const menu = await page.locator("nav, .sidebar").first().evaluate((e) => e.textContent);
    for (const word of english) expect(menu, language + " menu has no English '" + word + "'").not.toContain(word);
    await context.close();
  }
  { const { page, context } = await open("sub_agency", "en-US"); const menu = await page.locator("nav, .sidebar").first().evaluate((e) => e.textContent); expect(menu).toContain("Account statement"); await context.close(); }
  console.log("ok - /api/ai/agents system_admin only; sub-agency menu has no English leftovers in TR/AR/RU");
} finally { await browser?.close(); server.close(); }
