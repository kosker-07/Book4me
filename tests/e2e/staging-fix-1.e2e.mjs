// #830 STAGING-FIX-1: F2 Finance fits 390px, F3 ATLAS answer renders safe markdown, F4 no operator-only call for other roles.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { expect } from "playwright/test";
import { gotoReady } from "./_ready.mjs"; // CI-WEB-FLAKE-1 (#1595): wait for the app's first render after goto; assertions unchanged

const webRoot = new URL("../../web/", import.meta.url);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, "http://localhost");
  try {
    const file = new URL(pathname === "/" ? "index.html" : pathname.slice(1), webRoot);
    if (!file.href.startsWith(webRoot.href)) throw new Error("outside");
    response.setHeader("Content-Type", types[file.pathname.slice(file.pathname.lastIndexOf("."))] ?? "application/octet-stream");
    response.end(await readFile(file));
  } catch { response.writeHead(404).end(); }
});
await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
const origin = "http://127.0.0.1:" + server.address().port;

const markdown = [
  "# Bugünün Özeti", "", "**Rezervasyonlar** bugün: 0 ve `kod` örneği", "",
  "- Birinci madde", "- İkinci madde", "",
  "| Gösterge | Değer |", "|---|---|", "| Rezervasyon | 0 |", "| Bekleyen onay | 2 |", "",
  "<script>window.__pwned = true</script> ve [bağlantı](javascript:alert(1))",
].join("\n");

function mock(page, { role, language = "en", agentCalls }) {
  const profile = { id: "u", userId: "u", role, agencyId: role === "system_admin" ? null : "a1", language };
  return page.route("**/api/**", route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/ai/agents") { agentCalls?.push(pathname); return role === "system_admin" ? route.fulfill({ json: { configured: true, items: [{ id: "owner-assistant", enabled: true }] } }) : route.fulfill({ status: 404, json: { error: "NOT_FOUND" } }); }
    if (pathname === "/api/auth/session") return route.fulfill({ json: { ...profile, authenticated: true } });
    if (pathname === "/api/me") return route.fulfill({ json: profile });
    if (pathname === "/api/ai/assistant/ask") return route.fulfill({ json: { status: "done", answer: markdown } });
    if (pathname === "/api/ai/approvals") return route.fulfill({ json: { items: [] } });
    if (pathname === "/api/dmc/permissions") return route.fulfill({ json: { modules: { hotel: true, finance: true } } });
    if (pathname === "/api/admin/agencies") return route.fulfill({ json: { items: [{ id: "m1", name: "Gpard", type: "master" }] } });
    if (pathname === "/api/finance/balances") return route.fulfill({ json: { items: [
      { party_name: "al_provider_payable_with_a_very_long_party_name", currency: "EUR", debit: "0.00", credit: "0.02", balance: "-0.02" },
      { party_name: "expense", currency: "EUR", debit: "0.02", credit: "0.00", balance: "0.02" }] } });
    if (pathname === "/api/finance/ledger") return route.fulfill({ json: { entries: [1, 2, 3].map(i => ({
      postedAt: "2026-11-24T10:00:00Z", bookingNo: null, kind: "ai", description: "AI cost deepseek-chat: " + 900 * i + " in / 108 out tokens with a long description that used to push the page wider",
      currency: "EUR", lines: [{ party: "al_provider_payable", debit: "0.00", credit: "0.02" }] })) } });
    return route.fulfill({ json: { items: [] } });
  });
}

let browser;
try {
  browser = await chromium.launch();
  // F2: Finance at 390px (TR and EN): the page never scrolls sideways; tables scroll inside their card
  for (const language of ["en", "tr"]) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: language });
    await mock(page, { role: "system_admin", language });
    await gotoReady(page, origin + "/?page=finance");
    await expect(page.locator("#view table").first()).toBeVisible();
    await expect(page.locator("#view table")).toHaveCount(2);
    const fit = await page.evaluate(() => ({ page: document.documentElement.scrollWidth - window.innerWidth, body: document.body.scrollWidth - window.innerWidth,
      tables: [...document.querySelectorAll("#view table")].map(t => { let p = t.parentElement; while (p && p.id !== "view" && getComputedStyle(p).overflowX === "visible") p = p.parentElement; return p && p.id !== "view" ? getComputedStyle(p).overflowX : "none"; }) }));
    expect(fit.page, `page does not scroll sideways at 390px (${language})`).toBeLessThanOrEqual(0);
    expect(fit.body).toBeLessThanOrEqual(0);
    expect(fit.tables, "each table sits in a container that scrolls on its own").toEqual(["auto", "auto"]);
    await page.close();
  }

  // F3: ATLAS answer renders headings, bold, lists and a table; never raw markdown, never script or javascript: links
  {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: "en-US" });
    await mock(page, { role: "system_admin" });
    await gotoReady(page, origin + "/?page=agencies");
    const trigger = page.locator("#aiAssistBtn");
    await expect(trigger).toBeVisible();
    const drawer = page.locator("#header-atlas-drawer");
    if (!(await drawer.isVisible())) await trigger.click();
    await drawer.getByRole("textbox").fill("Daily brief");
    await drawer.getByRole("button", { name: "Ask", exact: true }).click();
    const answer = drawer.locator(".ai-chat-answer");
    await expect(drawer.locator(".ai-answer-label"), "AI-generated content is labelled").toHaveText("AI-generated answer");
    await expect(answer.locator("table")).toHaveCount(1);
    await expect(answer.locator("table th")).toHaveText(["Gösterge", "Değer"]);
    await expect(answer.locator("table tbody tr")).toHaveCount(2);
    await expect(answer.locator("h3")).toHaveText("Bugünün Özeti");
    await expect(answer.locator("strong")).toHaveText("Rezervasyonlar");
    await expect(answer.locator("code")).toHaveText("kod");
    await expect(answer.locator("ul li")).toHaveText(["Birinci madde", "İkinci madde"]);
    const text = await answer.innerText();
    for (const raw of ["|---|", "**", "# Bugün", "`kod`"]) expect(text, "no raw markdown: " + raw).not.toContain(raw);
    expect(await answer.locator("script, a, [onclick]").count(), "model output never becomes script or a link").toBe(0);
    expect(await page.evaluate(() => window.__pwned === true), "model output is not executed").toBe(false);
    await page.close();
  }

  // F4: only the operator asks for the operator-only agent list
  for (const [role, expectedCalls] of [["master_agency", 0], ["sub_agency", 0], ["system_admin", 1]]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: "en-US" });
    const agentCalls = [];
    await mock(page, { role, agentCalls });
    await page.goto(origin + "/");
    await page.locator("#app").waitFor({ state: "visible" });
    await page.waitForTimeout(800);
    if (expectedCalls === 0) expect(agentCalls.length, role + " makes no /api/ai/agents call").toBe(0);
    else expect(agentCalls.length, "operator still loads the agent list").toBeGreaterThanOrEqual(1);
    await page.close();
  }
  console.log("ok - #830 finance fits 390px (en, tr), ATLAS safe markdown, no operator-only call for DMC/sub-agency");
} finally {
  await browser?.close();
  await new Promise((resolve, reject) => server.close(e => e ? reject(e) : resolve()));
}
