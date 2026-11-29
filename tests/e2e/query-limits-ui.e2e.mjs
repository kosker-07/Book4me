// UI-QUERY-LIMIT (#1195): Integrations > Query limits on the contract of #1194 (GET|PUT /api/operator/integrations/limits, GET /api/operator/audit?entity=supplier_limits). API mocked.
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
async function open(context, role, { connected = true, route = "query-limits", language = "en", history = null } = {}) {
  const page = await context.newPage(); const calls = [];
  const profile = { id: "u", userId: "u", role, agencyId: role === "master_agency" ? "d1" : null, language };
  let suppliers = [
    { supplier: "hotelbeds", perMinute: 60, daily: 5000, allowRegions: ["TR"], denyRegions: [], allowHotels: [], denyHotels: ["h9"], cacheFirst: false, usage: { minute: 12, today: 4300, pct: 86 } },
    { supplier: "other", perMinute: null, daily: null, allowRegions: [], denyRegions: [], allowHotels: [], denyHotels: [], cacheFirst: true, usage: { minute: null, today: null, pct: null } },
  ];
  await page.route("**/api/**", async (route2) => {
    const req = route2.request(), { pathname, search } = new URL(req.url()), method = req.method(); const J = (o, s = 200) => route2.fulfill({ status: s, json: o });
    const body = req.postData() ? JSON.parse(req.postData()) : undefined; if (method !== "GET") calls.push({ method, path: pathname, body });
    if (pathname === "/api/auth/session") return J({ ...profile, authenticated: true }); if (pathname === "/api/me") return J(profile);
    if (pathname === "/api/dmc/permissions") return J({ modules: { hotel: true } });
    if (pathname === "/api/operator/integrations/limits") {
      if (!connected || role !== "system_admin") return J({ error: "NOT_FOUND" }, 404);
      if (method === "PUT") { if (body.perMinute === 7777) return J({ error: "INVALID_LIMIT" }, 400); suppliers = suppliers.map((x) => (x.supplier === body.supplier ? { ...x, ...body } : x)); return J(suppliers.find((x) => x.supplier === body.supplier)); }
      return J({ suppliers });
    }
    if (pathname === "/api/operator/audit" && search.includes("entity=supplier_limits") && history) return J(history);
    if (pathname === "/api/operator/audit" && search.includes("entity=supplier_limits")) return J([
      { at: "2026-11-27T03:10:00Z", actor: { kind: "user", name: "Owner" }, before: { perMinute: 60, denyHotels: [] }, after: { perMinute: 30, denyHotels: ["h9"] } },
      { at: "2026-11-26T20:00:00Z", actor: { kind: "atlas", name: "ATLAS" }, before: { cacheFirst: false, daily: null }, after: { cacheFirst: true, daily: 5000 } }]);
    return J({ items: [] });
  });
  await page.goto(origin + "/?page=" + route);
  return { page, calls };
}
try {
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US" });
  await context.addInitScript(() => { try { localStorage.setItem("bed4book.language", "en"); localStorage.setItem("b4b-lang", "en"); } catch {} });
  { const { page, calls } = await open(context, "system_admin");
    await expect(page.getByTestId("query-limits")).toBeVisible(); await expect(page.getByRole("tab")).toHaveCount(2); // Suppliers and History: no Clients tab, no placeholder
    await expect(page.getByTestId("query-limits")).not.toContainText(/client/i);
    // usage: the server's percentage fills the bar, 80 % warns; unknown usage says "no data" and is never 0
    await expect(page.getByTestId("ql-pct-hotelbeds")).toContainText("86%"); await expect(page.getByTestId("ql-pct-hotelbeds").locator(".ql-fill")).toHaveClass(/is-warn/); await expect(page.getByTestId("ql-pct-hotelbeds").locator(".ql-fill")).toHaveAttribute("aria-valuenow", "86");
    await expect(page.getByTestId("ql-pct-other")).toContainText("no data"); await expect(page.getByTestId("ql-pct-other")).not.toContainText("0%");
    await expect(page.getByTestId("ql-perMinute-other")).toHaveValue(""); // no cap shown as empty, not 0
    // edit and save: the PUT carries one supplier in the contract shape
    await page.getByTestId("ql-perMinute-hotelbeds").fill("30"); await page.getByTestId("ql-denyRegions-hotelbeds").fill("DE, FR"); await page.getByTestId("ql-cacheFirst-hotelbeds").check(); await page.getByTestId("ql-save-hotelbeds").click();
    await expect(page.locator("body")).toContainText("Saved");
    const put = calls.find((c) => c.method === "PUT").body; expect(put).toEqual({ supplier: "hotelbeds", perMinute: 30, daily: 5000, allowRegions: ["TR"], denyRegions: ["DE", "FR"], allowHotels: [], denyHotels: ["h9"], cacheFirst: true });
    // refused in the page: a bad cap sends nothing; the API's INVALID_LIMIT is shown
    const before = calls.length; await page.getByTestId("ql-perMinute-hotelbeds").fill("-3"); await page.getByTestId("ql-save-hotelbeds").click(); await expect(page.getByTestId("ql-error-hotelbeds")).toContainText("whole numbers"); expect(calls.length).toBe(before);
    await page.getByTestId("ql-perMinute-hotelbeds").fill("7777"); await page.getByTestId("ql-save-hotelbeds").click(); await expect(page.getByTestId("ql-error-hotelbeds")).toContainText("whole numbers");
    // history: who (user / ATLAS), old -> new
    await page.getByTestId("ql-tab-history").click(); await expect(page.getByTestId("ql-history-row")).toHaveCount(2);
    await expect(page.getByTestId("ql-history-row").first()).toContainText("Owner"); await expect(page.getByTestId("ql-history-row").first()).toContainText("60"); await expect(page.getByTestId("ql-history-row").first()).toContainText("30");
    await expect(page.getByTestId("ql-history-row").nth(1)).toContainText("ATLAS"); await expect(page.getByTestId("ql-history-row").nth(1)).toContainText("no cap"); await expect(page.getByTestId("ql-history-row").nth(1)).toContainText("5000");
    await page.close(); }
  { // #1222 REJ-FIX (S1-323 / S1-115): History is a compact table with the filter panel, paging (25 a page) and ONE Download control; with a panel
    // filter on, CSV holds exactly the filtered rows and Excel is disabled with the note
    const history = Array.from({ length: 30 }, (_, i) => ({ at: `2026-11-${String(1 + (i % 28)).padStart(2, "0")}T10:00:00Z`, actor: i % 3 === 0 ? { kind: "atlas", name: "ATLAS" } : { kind: "user", name: "Owner" }, before: { perMinute: i }, after: { perMinute: i + 1 } }));
    const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US", acceptDownloads: true });
    await ctx2.addInitScript(() => { try { localStorage.setItem("bed4book.language", "en"); localStorage.setItem("b4b-lang", "en"); } catch {} });
    const { page } = await open(ctx2, "system_admin", { history }); await page.getByTestId("ql-tab-history").click();
    await expect(page.getByTestId("ql-history-row")).toHaveCount(25); await expect(page.getByTestId("ql-page")).toContainText("1");
    await page.getByTestId("ql-next").click(); await expect(page.getByTestId("ql-history-row")).toHaveCount(5);
    await expect(page.getByTestId("ql-history-export")).toBeVisible(); await expect(page.getByTestId("lf-download")).toBeHidden(); // one Download control
    await page.getByTestId("lf-f-actor").selectOption("atlas"); await expect(page.getByTestId("ql-history-row")).toHaveCount(10); await expect(page.getByTestId("ql-pager")).toBeHidden();
    await expect(page.getByTestId("ql-history-export").getByTestId("export-xlsx")).toBeDisabled(); await expect(page.getByTestId("ql-history-export-note")).toBeVisible();
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("ql-history-export").getByTestId("export-csv").click()]);
    const csv = (await (await import("node:fs/promises")).readFile(await dl.path(), "utf8")).replace("\ufeff", "").trim().split(/\r?\n/);
    expect(csv.length).toBe(11); expect(csv.slice(1).every((l) => l.includes("ATLAS"))).toBe(true); // header + exactly the 10 rows on screen
    await ctx2.close(); }
  { const { page } = await open(context, "system_admin", { connected: false }); await expect(page.getByTestId("ql-muted")).toContainText("not connected yet"); await page.close(); }
  for (const role of ["master_agency"]) { const { page } = await open(context, role); await page.locator("#view").waitFor(); await page.waitForTimeout(800); await expect(page.getByTestId("query-limits"), role).toHaveCount(0); await page.close(); }
  { const { page } = await open(context, "system_admin", { route: "department-integrations" }); await expect(page.getByTestId("department-module-querylimits").getByRole("button")).toHaveCount(1); await page.close(); }
  await context.close();
  for (const [language, width] of [["tr", 1440], ["ar", 1440], ["ru", 1440], ["en", 390]]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: language });
    await ctx.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
    const { page } = await open(ctx, "system_admin", { language }); await expect(page.getByTestId("query-limits")).toBeVisible(); await page.waitForTimeout(400);
    await expect(page.getByTestId("query-limits")).not.toContainText(/\bql\.[a-zA-Z]/); await page.getByTestId("ql-tab-history").click(); await expect(page.getByTestId("query-limits")).not.toContainText(/\bql\.[a-zA-Z]/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), language + " " + width).toBe(true); await ctx.close();
  }
  console.log("ok - query limits: suppliers (usage bar, 80 % mark, no data), save, validation, history old -> new, no Clients tab, operator only, 4 languages, 390 px");
} finally { await browser?.close(); server.close(); }
