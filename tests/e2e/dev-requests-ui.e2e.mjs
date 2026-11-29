// UI-DEV-REQ (#1131): requester list (any user) and owner screen (decide, filter, download). Mocked with the real routes of server PR #537; DEV-REQ-2 parts show only when the data has them.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { expect as baseExpect } from "playwright/test";
// CHANGED on purpose (S1.34 / S1-370, #1577): the filter fields sit in the "Filters" popover of the one-row filter bar, so a step opens it first (no assertion changed)
const openFilters = async (pg) => { if (await pg.getByTestId("lf-pop").first().isHidden()) await pg.getByTestId("lf-open").first().click(); };
const expect = baseExpect.configure({ timeout: 20000 }); // the CI hosts run at load 20-38: 5 s was not enough for the page scripts to start (timeout only, no assertion changed)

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
const R1 = "11111111-1111-4111-8111-111111111111", R2 = "22222222-2222-4222-8222-222222222222", R3 = "33333333-3333-4333-8333-333333333333";
const base = [
  { id: R1, module: "reports", what: "Export to PDF", why: "Customers ask for it", state: "pending", docs_pr_required: false, decision_reason: null, requested_by: "u1", tenant_id: "t1", created_at: "2026-11-27T09:00:00Z", decided_at: null },
  { id: R2, module: "finance", what: "Statement in USD", why: "Agency pays in USD", state: "rejected", docs_pr_required: false, decision_reason: "Already planned in the roadmap", requested_by: "u1", tenant_id: "t1", created_at: "2026-11-26T09:00:00Z", decided_at: "2026-11-26T12:00:00Z" },
  { id: R3, module: "reports", what: "Weekly digest", why: "Less clicking", state: "approved", docs_pr_required: true, decision_reason: null, requested_by: "u2", tenant_id: "t2", created_at: "2026-11-25T09:00:00Z", decided_at: "2026-11-25T12:00:00Z" },
];
let browser;
async function open(context, role, route, { connected = true, items = base, language = "en", failDecision = null } = {}) {
  const page = await context.newPage(); const calls = []; let data = items.map((x) => ({ ...x }));
  const profile = { id: "u1", userId: "u1", role, agencyId: role === "master_agency" ? "d1" : null, language };
  await page.route("**/api/**", async (r) => {
    const req = r.request(), u = new URL(req.url()), method = req.method(); const J = (o, s = 200) => r.fulfill({ status: s, json: o });
    const body = req.postData() ? JSON.parse(req.postData()) : undefined; if (method !== "GET") calls.push({ method, path: u.pathname, body });
    if (u.pathname === "/api/auth/session") return J({ ...profile, authenticated: true }); if (u.pathname === "/api/me") return J(profile);
    if (u.pathname === "/api/dmc/permissions") return J({ modules: { hotel: true, reservations: true } });
    if (u.pathname === "/api/ai/dev-requests" && method === "GET") return connected ? J({ items: role === "master_agency" ? data.filter((x) => x.tenant_id === "t1") : data }) : J({ error: "NOT_FOUND" }, 404);
    if (u.pathname === "/api/ai/dev-requests/report") return role === "master_agency" ? J({ error: "NOT_FOUND" }, 404) : J({ total: data.length, by_module: [{ module: "reports", count: 2 }, { module: "finance", count: 1 }], by_requester: [{ requested_by: "u1", email: "owner@example.test", count: 2 }] });
    if (u.pathname.endsWith("/decision") && method === "POST") {
      const id = u.pathname.split("/").at(-2); if (failDecision) return J({ error: failDecision }, failDecision === "ALREADY_DECIDED" ? 409 : 400);
      const row = data.find((x) => x.id === id); row.state = body.decision === "approve" ? "approved" : "rejected"; row.docs_pr_required = body.decision === "approve"; row.decision_reason = body.reason ?? null; return J(row);
    }
    return J({ items: [] });
  });
  await page.goto(origin + "/?page=" + route);
  return { page, calls };
}
try {
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US", acceptDownloads: true });
  await context.addInitScript(() => { try { localStorage.setItem("bed4book.language", "en"); localStorage.setItem("b4b-lang", "en"); } catch {} });
  { // requester (a DMC): only its own tenant's requests, state in words, the reason when rejected
    const { page } = await open(context, "master_agency", "my-requests");
    const rows = page.getByTestId("dr-row"); await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText("Received"); await expect(rows.nth(1)).toContainText("Rejected"); await expect(rows.nth(1)).toContainText("Already planned in the roadmap");
    await expect(page.locator("#view")).not.toContainText("Weekly digest"); // another company's request is not shown
    await expect(page.getByTestId("dr-approve")).toHaveCount(0);
    // S1-115 on the requester list (added after the review): the shared filter and a Download with formatted values
    await page.getByTestId("lf-q").fill("pdf"); await expect(rows).toHaveCount(1);
    const [dlm] = await Promise.all([page.waitForEvent("download"), page.getByTestId("lf-download").click()]);
    const textm = (await (await import("node:fs/promises")).readFile(await dlm.path(), "utf8")).replace("\ufeff", ""); expect(textm.split("\r\n").length).toBe(2); expect(textm).toContain("Export to PDF"); expect(textm).not.toMatch(/\d{4}-\d{2}-\d{2}T/); expect(textm).toContain("Reports"); expect(textm).not.toContain(",reports,");
    await page.close(); }
  { const { page } = await open(context, "master_agency", "my-requests", { items: [] }); await expect(page.getByTestId("dr-empty")).toContainText("no requests"); await page.close(); }
  { const { page } = await open(context, "master_agency", "my-requests", { connected: false }); await expect(page.getByTestId("dr-muted")).toContainText("Not connected yet"); await page.close(); }
  { // owner: all companies, report, actions, filters, download
    const { page, calls } = await open(context, "system_admin", "dev-requests");
    const rows = page.getByTestId("dr-row"); await expect(rows).toHaveCount(3); await expect(page.getByTestId("dr-report")).toContainText("3 requests"); await expect(page.getByTestId("dr-report")).toContainText("Reports: 2"); /* module ids shown as labels (changed with the review) */
    await expect(page.getByTestId("dr-offer")).toBeDisabled(); // no endpoint yet: muted
    await expect(page.locator("th", { hasText: "ATLAS summary" })).toHaveCount(0); await expect(page.locator("th", { hasText: "Class" })).toHaveCount(0); // DEV-REQ-2 columns only when the data has them
    await expect(rows.nth(2)).toContainText("docs PR comes first");
    // reject needs a reason: refused here with nothing sent, then sent with it
    const n = calls.length; await page.getByTestId("dr-reject").click(); await page.getByTestId("dr-reject-confirm").click(); await expect(page.getByTestId("dr-error")).toContainText("reason is required"); expect(calls.length).toBe(n);
    await page.getByTestId("dr-reason").fill("Out of scope for V1"); await page.getByTestId("dr-reject-confirm").click(); await expect(page.locator("body")).toContainText("Rejected.");
    expect(calls.at(-1)).toEqual({ method: "POST", path: `/api/ai/dev-requests/${R1}/decision`, body: { decision: "reject", reason: "Out of scope for V1" } });
    await expect(page.getByTestId("dr-approve")).toHaveCount(0); // nothing pending any more: the others are decided
    // filters + download of the filtered rows
    await openFilters(page); await page.getByTestId("lf-f-module").selectOption("reports"); await expect(rows).toHaveCount(2); await openFilters(page); await page.getByTestId("lf-f-state").selectOption("rejected"); await expect(rows).toHaveCount(1);
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("lf-download").click()]);
    const text = (await (await import("node:fs/promises")).readFile(await dl.path(), "utf8")).replace("﻿", ""); expect(text.split("\r\n").length).toBe(2); expect(text).toContain("Export to PDF"); expect(text).not.toContain("Weekly digest"); expect(text).toContain("owner@example.test"); expect(text).not.toContain(",u1"); expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}T/); /* e-mail, not the id; formatted date */
    await page.close(); }
  { // approve; an already decided request is shown as such
    const { page, calls } = await open(context, "back_office", "dev-requests"); await page.getByTestId("dr-approve").click(); await expect(page.locator("body")).toContainText("Approved.");
    expect(calls.at(-1).body).toEqual({ decision: "approve" }); await expect(page.getByTestId("dr-row").first()).toContainText("docs PR comes first"); await page.close(); }
  { // "any user" (S1.20): a sub-agency and the operator reach the requester screen too
    for (const role of ["sub_agency", "system_admin"]) { const { page } = await open(context, role, "my-requests"); await expect(page.getByTestId("dr-row").first()).toBeVisible(); await expect(page.getByTestId("dr-approve")).toHaveCount(0); await expect(page.locator("[data-testid=nav-my-requests]").first()).toBeAttached(); await page.close(); } }
  { const { page } = await open(context, "system_admin", "dev-requests", { failDecision: "ALREADY_DECIDED" }); await page.getByTestId("dr-approve").click(); await expect(page.locator("body")).toContainText("already decided"); /* the message stays after the list reloads; the row error is redrawn with the row */ await page.close(); }
  { // DEV-REQ-2 data: the class, count and ATLAS summary columns appear
    const rich = base.map((x, i) => ({ ...x, class: i === 0 ? "platform" : "dmc", count: i + 1, atlas_summary: "ATLAS: seen 3 times" }));
    const { page } = await open(context, "system_admin", "dev-requests", { items: rich }); await expect(page.locator("th", { hasText: "ATLAS summary" })).toBeVisible(); await expect(page.locator("th", { hasText: "Class" })).toBeVisible(); await expect(page.getByTestId("dr-owner")).toContainText("Platform (free)"); await expect(page.getByTestId("dr-owner")).toContainText("ATLAS: seen 3 times"); await page.close(); }
  { const { page } = await open(context, "system_admin", "dev-requests", { connected: false }); await expect(page.getByTestId("dr-muted")).toContainText("Not connected yet"); await page.close(); }
  await context.close();
  for (const [language, width, role, route] of [["tr", 1440, "system_admin", "dev-requests"], ["ar", 1440, "system_admin", "dev-requests"], ["ru", 1440, "master_agency", "my-requests"], ["en", 390, "system_admin", "dev-requests"], ["en", 390, "master_agency", "my-requests"]]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: language });
    await ctx.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
    const { page } = await open(ctx, role, route, { language }); await expect(page.getByTestId("dr-row").first()).toBeVisible(); await page.waitForTimeout(300);
    await expect(page.locator("#view")).not.toContainText(/\bdr\.[a-zA-Z]/); await expect(page.locator("#view")).not.toContainText(/\bnav\.[a-z]/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), language + " " + width + " " + role).toBe(true); await ctx.close();
  }
  console.log("ok - dev requests: requester list (own tenant, state, reason), owner list (report, approve, reject needs a reason, already decided), filters + filtered download, DEV-REQ-2 columns only with data, offer muted, 404 muted, roles, 4 languages, 390 px");
} finally { await browser?.close(); server.close(); }
