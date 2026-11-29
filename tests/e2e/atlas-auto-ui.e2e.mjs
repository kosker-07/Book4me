// UI-ATLAS-AUTO (#1127): AI Center > ATLAS did (feed + undo), ATLAS policy (K1/K2/K3, limits, "always asks you"), emergency stop. Mocked with the real routes of PR #1172.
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
const U1 = "11111111-1111-4111-8111-111111111111", U2 = "22222222-2222-4222-8222-222222222222", U3 = "33333333-3333-4333-8333-333333333333";
let browser;
async function open(context, role, { connected = true, language = "en" } = {}) {
  const page = await context.newPage(); const calls = []; const urls = [];
  const profile = { id: "u", userId: "u", role, agencyId: role === "master_agency" ? "d1" : null, language };
  let policy = [{ id: "p1", action_class: "K1", enabled: true, max_pct_change: null, max_actions_per_day: null, contract_only: true, set_by: "u", set_at: "2026-11-26T10:00:00Z" }, { id: "p2", action_class: "K2", enabled: true, max_pct_change: null, max_actions_per_day: null, contract_only: true, set_by: "u", set_at: "2026-11-26T10:00:00Z" }];
  const undo = [
    { id: U1, approval_id: "a1", action: "setStopSale", state: "available", undo_result: null, created_at: "2026-11-27T10:00:00Z", undone_at: null },
    { id: U2, approval_id: "a2", action: "setPromotion", state: "undone", undo_result: null, created_at: "2026-11-27T09:00:00Z", undone_at: "2026-11-27T09:30:00Z" },
    { id: U3, approval_id: "a3", action: "setAllotment", state: "refused", undo_result: "DEPENDENT_BOOKINGS", created_at: "2026-11-26T09:00:00Z", undone_at: null },
  ];
  await page.route("**/api/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), method = req.method(); const J = (o, s = 200) => route.fulfill({ status: s, json: o });
    const body = req.postData() ? JSON.parse(req.postData()) : undefined; urls.push(method + " " + u.pathname + u.search); if (method !== "GET") calls.push({ method, path: u.pathname, body });
    if (u.pathname === "/api/auth/session") return J({ ...profile, authenticated: true }); if (u.pathname === "/api/me") return J(profile);
    if (u.pathname === "/api/dmc/permissions") return J({ modules: { hotel: true, agent: true } });
    if (u.pathname === "/api/ai/agents") return J({ configured: true, items: [{ id: "owner-assistant", enabled: true, tokens_today: 1, last_run_status: "completed", model: "m", daily_token_budget: 100 }] });
    if (u.pathname.startsWith("/api/ai/atlas/") && !connected) return J({ error: "NOT_FOUND" }, 404);
    if (u.pathname === "/api/ai/atlas/policy") return J({ items: policy });
    if (u.pathname.startsWith("/api/ai/atlas/policy/") && method === "PUT") { const c = u.pathname.split("/").pop(); if (body.max_pct_change === 77) return J({ error: "INVALID_INPUT" }, 400); const row = { id: "p-" + c, action_class: c, max_pct_change: null, max_actions_per_day: null, contract_only: true, set_by: "u", set_at: "2026-11-27T11:00:00Z", ...body }; policy = [...policy.filter((x) => x.action_class !== c), row]; return J(row); }
    if (u.pathname === "/api/ai/atlas/emergency-stop") { policy = policy.map((x) => ({ ...x, enabled: false })); return J({ disabled: 2 }); }
    if (u.pathname === "/api/ai/atlas/undo" && method === "GET") { const st = u.searchParams.get("state"); return J({ items: undo.filter((x) => !st || x.state === st) }); }
    if (u.pathname === "/api/ai/atlas/undo/" + U1 && method === "POST") { if (window_fail) return J({ error: "DEPENDENT_BOOKINGS", bookingIds: ["b1", "b2"] }, 409); undo[0].state = "undone"; undo[0].undone_at = "2026-11-27T11:00:00Z"; return J({ state: "undone" }); }
    return J({ items: [] });
  });
  await page.goto(origin + "/?page=ai-center");
  return { page, calls, urls };
}
let window_fail = false;
try {
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US", acceptDownloads: true });
  await context.addInitScript(() => { try { localStorage.setItem("bed4book.language", "en"); localStorage.setItem("b4b-lang", "en"); } catch {} });
  { const { page, calls, urls } = await open(context, "system_admin");
    await expect(page.getByTestId("atl-state")).toContainText("K1, K2"); // K3 has no row yet: off by default
    await expect(page.getByTestId("atlas-did-badge")).toHaveText("1"); // the ATLAS icon shows how many automatic actions can still be undone (state=available)
    await page.getByRole("tab", { name: "ATLAS did" }).click();
    await expect(page.getByTestId("atl-row")).toHaveCount(3); await expect(page.getByTestId("atl-feed")).toContainText("Can be undone"); await expect(page.getByTestId("atl-feed")).toContainText("bookings depend on it"); /* CHANGED on purpose (#1127 review): the refusal code is readable text, never the raw code */ await expect(page.getByTestId("atl-feed")).not.toContainText("DEPENDENT_BOOKINGS"); await expect(page.getByTestId("atl-feed")).toContainText("Closed a stop-sale"); await expect(page.getByTestId("atl-feed")).not.toContainText("setStopSale"); await expect(page.getByTestId("atl-feed")).not.toContainText("1970");
    // CHANGED on purpose (S1-371, lead #1583 review 15:28Z names atl.detailsMissing): the same muted line, in user wording instead of "not in the API yet"
    await expect(page.locator("body")).toContainText("What changed and why: coming soon."); // before -> after and why stay muted
    await expect(page.getByTestId("atl-undo")).toHaveCount(1); // only the available one
    // undo: confirm first; a refused undo shows the dependent bookings
    window_fail = true; await page.getByTestId("atl-undo").click(); await expect(page.getByTestId("atl-undo-confirm")).toBeVisible(); const before = calls.length; await page.getByTestId("atl-undo-cancel").click(); expect(calls.length).toBe(before);
    await page.getByTestId("atl-undo").click(); await page.getByTestId("atl-undo-confirm").click(); await expect(page.getByTestId("atl-undo-error")).toContainText("2 booking");
    window_fail = false; await page.getByTestId("atl-undo-confirm").click(); await expect(page.getByTestId("atl-feed").locator("[data-state=undone]")).toHaveCount(2); expect(calls.find((c) => c.path === "/api/ai/atlas/undo/" + U1 && c.method === "POST")).toBeTruthy();
    // filter goes to the server
    await page.getByTestId("atl-feed-state").selectOption("refused"); await expect(page.getByTestId("atl-row")).toHaveCount(1); expect(urls.some((x) => x.includes("/api/ai/atlas/undo?state=refused"))).toBe(true);
    // download of the feed (S1-115)
    await page.getByTestId("atl-feed-state").selectOption(""); const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("atl-download").click()]);
    const text = (await (await import("node:fs/promises")).readFile(await dl.path(), "utf8")).replace("﻿", ""); expect(text.split("\r\n").length).toBe(4); expect(text).toContain("Changed an allotment"); /* CHANGED on purpose (#1127 review): the label, not the code */
    // policy
    await page.getByRole("tab", { name: "ATLAS policy" }).click();
    await expect(page.getByTestId("atl-never")).toContainText("Credit"); await expect(page.getByTestId("atl-never").locator("input")).toHaveCount(0); // money, credit, finance: not switchable
    await expect(page.getByTestId("atl-enabled-K3")).not.toBeChecked(); await expect(page.getByTestId("atl-pct-K1")).toHaveCount(0); // limits only for price
    const n = calls.length; await page.getByTestId("atl-pct-K3").fill("150"); await page.getByTestId("atl-save-K3").click(); await expect(page.getByTestId("atl-error-K3")).toContainText("not valid"); expect(calls.length).toBe(n); // refused in the page
    await page.getByTestId("atl-pct-K3").fill("77"); await page.getByTestId("atl-save-K3").click(); await expect(page.getByTestId("atl-error-K3")).toContainText("not valid"); // INVALID_INPUT from the API
    await page.getByTestId("atl-pct-K3").fill("5"); await page.getByTestId("atl-perday-K3").fill("10"); await page.getByTestId("atl-enabled-K3").check(); await page.getByTestId("atl-save-K3").click(); await expect(page.locator("body")).toContainText("Saved");
    expect(calls.filter((c) => c.method === "PUT").at(-1)).toMatchObject({ path: "/api/ai/atlas/policy/K3", body: { enabled: true, max_pct_change: 5, max_actions_per_day: 10, contract_only: true } });
    await expect(page.getByTestId("atl-state")).toContainText("K1, K2, K3");
    await page.getByTestId("atl-enabled-K1").uncheck(); await page.getByTestId("atl-save-K1").click(); expect(calls.filter((c) => c.method === "PUT").at(-1).body).toEqual({ enabled: false }); // K1 sends only the switch
    // emergency stop: apart, with a confirm
    await expect(page.getByTestId("atl-stop")).toBeVisible(); const m = calls.length; await page.getByTestId("atl-stop-btn").click(); await page.getByTestId("atl-stop-cancel").click(); expect(calls.length).toBe(m);
    await page.getByTestId("atl-stop-btn").click(); await page.getByTestId("atl-stop-confirm").click(); await expect(page.locator("body")).toContainText("2 classes"); expect(calls.at(-1)).toMatchObject({ method: "POST", path: "/api/ai/atlas/emergency-stop" });
    await expect(page.getByTestId("atl-state")).toContainText("OFF"); await page.close(); }
  { const { page } = await open(context, "system_admin", { connected: false }); await expect(page.getByTestId("atl-state")).toContainText("Not connected yet"); await page.getByRole("tab", { name: "ATLAS did" }).click(); await expect(page.getByTestId("atl-muted")).toContainText("Not connected yet"); await page.close(); }
  { // back office: reads the feed, cannot undo, has no policy or stop
    const { page } = await open(context, "back_office"); await page.getByRole("tab", { name: "ATLAS did" }).click(); await expect(page.getByTestId("atl-row")).toHaveCount(3); await expect(page.getByTestId("atl-undo")).toHaveCount(0);
    await expect(page.getByRole("tab", { name: "ATLAS policy" })).toHaveCount(0); await expect(page.getByTestId("atl-state")).toBeVisible(); /* CHANGED on purpose (#1127 review): back office reads the state line too */ await page.close(); }
  { // a DMC sees none of it
    const { page } = await open(context, "master_agency"); await page.locator("#view").waitFor(); await page.waitForTimeout(600); await expect(page.getByRole("tab", { name: "ATLAS did" })).toHaveCount(0); await expect(page.getByTestId("atl-state")).toHaveCount(0); await page.close(); }
  await context.close();
  for (const [language, width] of [["tr", 1440], ["ar", 1440], ["ru", 1440], ["en", 390]]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: language });
    await ctx.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
    const { page } = await open(ctx, "system_admin", { language });
    for (const name of [null, null]) { /* tabs are the last two before the package tabs: index by count from the end */ }
    const tabs = page.locator("[role=tab]"); await tabs.nth(8).waitFor({ state: "attached" }); const count = await tabs.count(); // wait until the tab list is complete (a slow host counted 0) // ... Agent settings, ATLAS did, ATLAS policy, AI per DMC, Usage, Providers
    await tabs.nth(count - 5).click(); await expect(page.getByTestId("atl-feed")).toBeVisible(); await page.waitForTimeout(300); await expect(page.locator("#view")).not.toContainText(/\batl\.[a-zA-Z]/);
    await tabs.nth(count - 4).click(); await expect(page.getByTestId("atl-stop")).toBeVisible(); await page.waitForTimeout(300); await expect(page.locator("#view")).not.toContainText(/\batl\.[a-zA-Z]/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), language + " " + width).toBe(true); await ctx.close();
  }
  console.log("ok - ATLAS auto: feed + undo (confirm, dependent bookings), filter, download, policy K1/K2/K3 (limits, validation), always-asks block, emergency stop (confirm), state line, roles, 4 languages, 390 px");
} finally { await browser?.close(); server.close(); }
