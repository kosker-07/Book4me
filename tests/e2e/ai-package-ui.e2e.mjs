// UI-AI-PKG (#1200): AI Center > AI per DMC / Usage / Providers (operator) and the DMC's own quota. Contract: comment 7210260507 on #1200. API mocked.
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
const D1 = "11111111-1111-4111-8111-111111111111", D2 = "22222222-2222-4222-8222-222222222222";
let browser;
async function open(context, role, { connected = true, language = "en" } = {}) {
  const page = await context.newPage(); const calls = [];
  const profile = { id: "u", userId: "u", role, agencyId: role === "master_agency" ? D1 : null, language };
  let dmcs = [{ agencyId: D1, name: "Demo DMC", enabled: true, package: "standard", allowedAgents: ["owner-assistant"], monthlyQuota: 1000, maxTier: "mid", price: { amount: "49.00", currency: "EUR" }, usedPct: 85 }, { agencyId: D2, name: "Other DMC", enabled: false, package: null, allowedAgents: [], monthlyQuota: null, maxTier: null, price: null, usedPct: null }];
  let providers = [{ id: "alpha", enabled: true, order: 1, costRank: 2 }, { id: "beta", enabled: false, order: 2, costRank: 1 }];
  await page.route("**/api/**", async (route) => {
    const req = route.request(), { pathname, search } = new URL(req.url()), method = req.method(); const J = (o, s = 200) => route.fulfill({ status: s, json: o });
    const body = req.postData() ? JSON.parse(req.postData()) : undefined; if (method !== "GET") calls.push({ method, path: pathname, body });
    if (pathname === "/api/auth/session") return J({ ...profile, authenticated: true }); if (pathname === "/api/me") return J(profile);
    if (pathname === "/api/dmc/permissions") return J({ modules: { hotel: true, reservations: true, agent: true } });
    if (pathname === "/api/ai/agents") return J({ configured: true, items: [{ id: "owner-assistant", enabled: true, tokens_today: 1, last_run_status: "completed", model: "m", daily_token_budget: 100 }] });
    if (pathname === "/api/operator/ai/dmcs" && method === "GET") return connected ? J(dmcs) : J({ error: "NOT_FOUND" }, 404);
    if (pathname.startsWith("/api/operator/ai/dmcs/") && method === "PUT") { if (body.monthlyQuota === 7777) return J({ error: "INVALID_AI_SETTING" }, 400); dmcs = dmcs.map((d) => (d.agencyId === body.agencyId ? { ...d, ...body } : d)); return J(dmcs.find((d) => d.agencyId === body.agencyId)); }
    if (pathname === "/api/operator/ai/usage") return J({ rows: [
      { agencyId: D1, agent: "owner-assistant", runs: 12, tokensIn: 1000, tokensOut: 500, cost: "1.20", billable: "2.40", currency: "EUR" },
      { agencyId: D1, agent: "pricing", runs: null, tokensIn: null, tokensOut: null, cost: null, billable: null, currency: "EUR" },
      { agencyId: null, agent: "owner-assistant", runs: 3, tokensIn: 100, tokensOut: 50, cost: "0.30", billable: null, currency: "EUR" }].filter((r) => !new URLSearchParams(search).get("agencyId") || r.agencyId === new URLSearchParams(search).get("agencyId") || r.agencyId === null),
      alerts: [{ agencyId: D1, threshold: 80, at: "2026-11-27T02:00:00Z" }, { agencyId: D2, threshold: 100, at: "2026-11-26T10:00:00Z" }] });
    if (pathname === "/api/operator/ai/providers") { if (method === "PUT") { providers = body; return J(providers); } return J(providers); }
    if (pathname === "/api/agency/ai/usage") return role === "master_agency" ? J({ quota: 1000, usedPct: 85, billable: "2.40", currency: "EUR" }) : J({ error: "NOT_FOUND" }, 404);
    return J({ items: [] });
  });
  await page.goto(origin + "/?page=ai-center");
  return { page, calls };
}
try {
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US" });
  await context.addInitScript(() => { try { localStorage.setItem("bed4book.language", "en"); localStorage.setItem("b4b-lang", "en"); } catch {} });
  { const { page, calls } = await open(context, "system_admin");
    await page.getByRole("tab", { name: "AI per DMC" }).click();
    // per DMC: quota bar (85 % warns), price read-only with the link, audit link, unknown stays "no data"
    await expect(page.getByTestId("aip-pct-" + D1)).toContainText("85%"); await expect(page.getByTestId("aip-pct-" + D1).locator(".ql-fill")).toHaveClass(/is-warn/); await expect(page.getByTestId("aip-pct-" + D2)).toContainText("no data");
    await expect(page.getByTestId("aip-price-" + D1)).toContainText("49"); await expect(page.getByTestId("aip-price-" + D1).locator("input")).toHaveCount(0); await expect(page.getByTestId("aip-price-" + D2)).toContainText("no data");
    await expect(page.getByTestId("aip-audit")).toBeVisible();
    await page.getByTestId("aip-quota-" + D1).fill("1500"); await page.getByTestId("aip-agents-" + D1).fill("owner-assistant, pricing"); await page.getByTestId("aip-enabled-" + D1).uncheck(); await page.getByTestId("aip-save-" + D1).click(); await expect(page.locator("body")).toContainText("Saved");
    const put = calls.find((c) => c.method === "PUT" && c.path.endsWith(D1)).body; expect(put).toMatchObject({ agencyId: D1, enabled: false, package: "standard", allowedAgents: ["owner-assistant", "pricing"], monthlyQuota: 1500, maxTier: "mid" });
    await page.getByTestId("aip-quota-" + D2).fill("7777"); await page.getByTestId("aip-save-" + D2).click(); await expect(page.getByTestId("aip-error-" + D2)).toContainText("not valid");
    await page.getByTestId("aip-quota-" + D2).fill("-1"); const n = calls.length; await page.getByTestId("aip-save-" + D2).click(); expect(calls.length).toBe(n); // refused in the page
    // usage: per DMC and agent, unknown = no data (never 0), alerts, the platform ATLAS usage apart
    await page.getByRole("tab", { name: "Usage" }).click();
    await expect(page.getByTestId("aip-alert")).toHaveCount(2); await expect(page.getByTestId("aip-alerts")).toContainText("80 %"); await expect(page.getByTestId("aip-alerts")).toContainText("100 %");
    await expect(page.getByTestId("aip-rows")).toContainText("Demo DMC"); await expect(page.getByTestId("aip-rows")).toContainText("12"); await expect(page.getByTestId("aip-rows").locator("tr").nth(2)).toContainText("no data"); await expect(page.getByTestId("aip-rows").locator("tr").nth(2)).not.toContainText(/\b0\b/);
    await expect(page.getByTestId("aip-platform")).toContainText("owner-assistant"); await expect(page.getByTestId("aip-rows")).not.toContainText("0.30"); // platform usage is not mixed into the DMC table
    await expect(page.getByTestId("aip-quota-" + D1)).toContainText("85%");
    await page.getByTestId("aip-usage-dmc").selectOption(D1); await page.getByTestId("aip-apply").click(); await expect(page.getByTestId("aip-quota-" + D2)).toHaveCount(0);
    // providers: order and enable, cost rank shown, no key fields; the PUT is the list in the contract shape
    await page.getByRole("tab", { name: "Providers" }).click(); await expect(page.getByTestId("aip-rank-alpha")).toContainText("2"); await expect(page.getByTestId("aip-providers").locator("input[type=password], input[name*=key i]")).toHaveCount(0);
    await page.getByTestId("aip-down-alpha").click(); await page.getByTestId("aip-prov-enabled-beta").check(); await page.getByTestId("aip-save-providers").click();
    const pp = calls.filter((c) => c.path === "/api/operator/ai/providers" && c.method === "PUT").at(-1).body; expect(pp).toEqual([{ id: "beta", enabled: true, order: 1, costRank: 1 }, { id: "alpha", enabled: true, order: 2, costRank: 2 }]);
    await page.close(); }
  { const { page } = await open(context, "system_admin", { connected: false }); await page.getByRole("tab", { name: "AI per DMC" }).click(); await expect(page.getByTestId("aip-muted")).toContainText("not connected yet"); await page.close(); }
  { // the DMC: only its own quota bar and billable usage; no operator tabs, no platform cost
    const { page } = await open(context, "master_agency"); await expect(page.getByTestId("aip-own")).toBeVisible(); await expect(page.getByTestId("aip-own-pct")).toContainText("85%"); await expect(page.getByTestId("aip-own-billable")).toContainText("2.40");
    await expect(page.getByRole("tab", { name: "AI per DMC" })).toHaveCount(0); await expect(page.getByRole("tab", { name: "Usage" })).toHaveCount(0); await expect(page.getByTestId("aip-own")).not.toContainText(/cost|margin/i); await page.close(); }
  { // an agency without the endpoint: no card
    const { page } = await open(context, "back_office"); await page.waitForTimeout(800); await expect(page.getByTestId("aip-own")).toHaveCount(0); await expect(page.getByRole("tab", { name: "AI per DMC" })).toHaveCount(0); await page.close(); }
  await context.close();
  for (const [language, width] of [["tr", 1440], ["ar", 1440], ["ru", 1440], ["en", 390]]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: language });
    await ctx.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
    const { page } = await open(ctx, "system_admin", { language }); await page.locator("[role=tab]").nth(7).click(); /* CHANGED on purpose (#1127): two ATLAS tabs come before the package tabs */ await expect(page.getByTestId("aip-dmc-" + D1)).toBeVisible();
    for (const i of [7, 8, 9]) { await page.locator("[role=tab]").nth(i).click(); await page.waitForTimeout(300); await expect(page.locator("#view")).not.toContainText(/\baip\.[a-zA-Z]/); }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), language + " " + width).toBe(true); await ctx.close();
  }
  console.log("ok - AI package: per-DMC settings (read-only price, quota bar), usage (alerts, platform apart, no data), providers, DMC own quota only, 4 languages, 390 px");
} finally { await browser?.close(); server.close(); }
