// UI-AUDIT-1 (#884): Management -> Audit log. Filters, paging, record links, before / after with secrets never shown, scope by role,
// empty and error states, Arabic / 390 px. API mocked.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { expect } from "playwright/test";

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
const HOTEL = "11111111-1111-4111-8111-111111111111";
const TOTAL = 120;
const entry = (i, extra = {}) => ({ id: "e" + i, created_at: new Date(Date.UTC(2026, 10, 25, 12, 0, 0) - i * 3600e3).toISOString(), actor_id: "aaaaaaaa-0000-4000-8000-" + String(i).padStart(12, "0"), agency_id: null,
  action: "agency.created", entity_type: "agency", entity_id: "bbbbbbbb-0000-4000-8000-" + String(i).padStart(12, "0"), target_agency_id: null, before: null, after: null, ...extra });

async function open(browser, { role = "system_admin", language = "en", width = 1440, height = 900, respond }) {
  const page = await browser.newPage({ viewport: { width, height }, locale: language });
  const profile = { id: "u", userId: "u", role, agencyId: role === "master_agency" ? "a1" : null, language };
  const calls = [];
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const { pathname, searchParams } = url;
    if (pathname === "/api/auth/session") return route.fulfill({ json: { ...profile, authenticated: true } });
    if (pathname === "/api/me") return route.fulfill({ json: profile });
    if (pathname === "/api/dmc/permissions") return route.fulfill({ json: { modules: {} } });
    if (pathname === "/api/ai/agents") return route.fulfill({ json: { configured: false, items: [] } });
    if (pathname.endsWith("/audit")) { calls.push({ path: pathname, q: Object.fromEntries(searchParams) }); return respond(route, searchParams, calls); }
    return route.fulfill({ json: { items: [] } });
  });
  await page.goto(origin + "/?page=audit-log");
  return { page, calls };
}
const paged = (route, q) => {
  const limit = Number(q.get("limit")), offset = Number(q.get("offset"));
  const items = Array.from({ length: Math.max(0, Math.min(limit, TOTAL - offset)) }, (_, i) => entry(offset + i));
  return route.fulfill({ json: { items, total: TOTAL, limit, offset } });
};

let browser;
try {
  browser = await chromium.launch();

  // operator: scope, rows, paging, page size
  {
    const { page, calls } = await open(browser, { respond: paged });
    await expect(page.locator("#pageTitle")).toHaveText("Audit log");
    await expect(page.getByTestId("audit-row")).toHaveCount(50);
    expect(calls[0].path, "operator reads the operator audit").toBe("/api/admin/audit");
    await expect(page.getByText("1–50 of 120")).toBeVisible();
    await expect(page.getByTestId("audit-prev")).toBeDisabled();
    await page.getByTestId("audit-next").click();
    await expect(page.getByText("51–100 of 120")).toBeVisible();
    expect(calls.at(-1).q.offset).toBe("50");
    await page.getByTestId("audit-next").click();
    await expect(page.getByText("101–120 of 120")).toBeVisible();
    await expect(page.getByTestId("audit-next")).toBeDisabled();
    await page.getByLabel("Rows per page").selectOption("25");
    await expect(page.getByTestId("audit-row")).toHaveCount(25);
    expect(calls.at(-1).q.limit + "/" + calls.at(-1).q.offset, "page size resets to the first page").toBe("25/0");
    expect((await page.locator("time").first().textContent()).includes("2026"), "time is locale formatted with its year").toBe(true);
    // CHANGED on purpose (UI-EXPORT-1 #889): REP-EXPORT-1 put ?format=csv|xlsx|pdf on the audit route, so the screen now HAS the shared export control (the old line asserted "the API has no export").
    await expect(page.getByTestId("audit-export").locator("button")).toHaveCount(3);
    expect(await page.getByRole("columnheader", { name: "Department" }).count(), "no department data, so no department column").toBe(0);
    await page.close();
  }

  // filters carry to the request; bad range is refused; reset clears
  {
    const { page, calls } = await open(browser, { respond: paged });
    await expect(page.getByTestId("audit-row")).toHaveCount(50);
    const form = page.getByTestId("audit-filters");
    await form.getByLabel("From").fill("2026-11-01");
    await form.getByLabel("To").fill("2026-11-30");
    await form.getByLabel("User (id)").fill("aaaaaaaa");
    await form.getByLabel("Action").fill("agency.created");
    await form.getByLabel("Record type").fill("agency");
    await form.getByRole("button", { name: "Apply filters" }).click();
    await expect.poll(() => calls.at(-1).q.actor).toBe("aaaaaaaa");
    expect(calls.at(-1).q).toMatchObject({ from: "2026-11-01", to: "2026-11-30", action: "agency.created", entity: "agency", offset: "0" });
    const before = calls.length;
    await form.getByLabel("To").fill("2026-10-01");
    await form.getByRole("button", { name: "Apply filters" }).click();
    await page.waitForTimeout(200);
    expect(calls.length, "an end date before the start date sends nothing").toBe(before);
    await form.getByRole("button", { name: "Clear filters" }).click();
    await expect.poll(() => Object.keys(calls.at(-1).q).sort().join()).toBe("limit,offset");
    await page.close();
  }

  // before / after: only changed fields, secrets never shown; record link opens the screen
  {
    const items = [
      entry(1, { action: "package.modules_updated", entity_type: "package", before: { reports: true, crm: false, same: 1 }, after: { reports: true, crm: true, same: 1 } }),
      entry(2, { action: "user.password_reset", entity_type: "user", before: { passwordHash: "SECRET-OLD-HASH", email: "a@x.test" }, after: { passwordHash: "SECRET-NEW-HASH", email: "a@x.test" } }),
      entry(3, { action: "hotel.updated", entity_type: "hotel", entity_id: HOTEL }),
    ];
    const { page } = await open(browser, { respond: (route) => route.fulfill({ json: { items, total: 3, limit: 50, offset: 0 } }) });
    const rows = page.getByTestId("audit-row");
    await expect(rows).toHaveCount(3);
    const perm = rows.nth(0);
    await perm.getByText("1 fields changed").click();
    const diff = perm.locator(".audit-diff tbody tr");
    await expect(diff).toHaveCount(1);
    await expect(diff.first()).toContainText("crm");
    await expect(diff.first()).toContainText("false");
    await expect(diff.first()).toContainText("true");
    const secret = rows.nth(1);
    await secret.getByText("1 fields changed").click();
    await expect(secret.locator(".audit-diff tbody tr").first()).toContainText("passwordHash");
    await expect(secret.locator(".audit-diff tbody tr").first()).toContainText("hidden");
    expect(await page.locator("body").innerText(), "secret values are never in the page").not.toMatch(/SECRET-(OLD|NEW)-HASH/);
    await expect(rows.nth(2).getByText("No details recorded")).toBeVisible();
    await page.close();
  }
  // #909 review: a nested secret (object / array) is masked before printing; the Download holds the rows shown with the table's columns and no secret
  {
    const items = [
      entry(1, { action: "agency.settings_updated", entity_type: "agency", before: { settings: { apiKey: "NESTED-KEY-OLD", lang: "tr" }, hooks: [{ token: "ARR-TOKEN-OLD" }] }, after: { settings: { apiKey: "NESTED-KEY-NEW", lang: "en" }, hooks: [{ token: "ARR-TOKEN-NEW" }] } }),
      entry(2, { action: "user.password_reset", entity_type: "user", before: { passwordHash: "SECRET-OLD-HASH" }, after: { passwordHash: "SECRET-NEW-HASH" } }),
    ];
    const { page } = await open(browser, { respond: (route) => route.fulfill({ json: { items, total: 2, limit: 50, offset: 0 } }) });
    const rows = page.getByTestId("audit-row");
    await expect(rows).toHaveCount(2);
    await rows.nth(0).getByText("2 fields changed").click();
    await expect(rows.nth(0).locator(".audit-diff")).toContainText("lang");
    expect(await page.locator("body").innerText(), "nested secrets are never in the page").not.toMatch(/NESTED-KEY|ARR-TOKEN/);
    // on the UI line with the shared export control (#889, one Download per screen) the server file is that control's; the browser file exists only without it
    if (await page.getByTestId("audit-download").count()) {
      const [file] = await Promise.all([page.waitForEvent("download"), page.getByTestId("audit-download").click()]);
      const csv = (await readFile(await file.path(), "utf8")).replace("\ufeff", "");
      const lines = csv.trim().split("\r\n");
      expect(lines.length).toBe(3); // header + the 2 rows shown
      expect(lines[0]).toBe("Time,User,Action,Record type,Record,Before / after"); // = the table header
      expect(csv).not.toMatch(/NESTED-KEY|ARR-TOKEN|SECRET-(OLD|NEW)-HASH/);
      expect(csv).toContain("agency.settings_updated");
    } else await expect(page.getByTestId("audit-export")).toBeVisible();
    await page.close();
  }
  {
    const items = [entry(3, { action: "hotel.updated", entity_type: "hotel", entity_id: HOTEL })];
    const { page } = await open(browser, { respond: (route) => route.fulfill({ json: { items, total: 1, limit: 50, offset: 0 } }) });
    const rows = page.getByTestId("audit-row");
    await rows.nth(0).getByRole("button", { name: HOTEL.slice(0, 8) }).click();
    await page.waitForURL((url) => url.searchParams.get("page") === "hotel-detail" && url.searchParams.get("id") === HOTEL);
    await page.close();
  }

  // a DMC reads its own scope
  {
    const { page, calls } = await open(browser, { role: "master_agency", respond: paged });
    await expect(page.getByTestId("audit-row").first()).toBeVisible();
    expect(calls[0].path, "a DMC never calls the operator audit").toBe("/api/dmc/audit");
    await expect(page.getByText("Actions by your own users and your sub-agencies' users.")).toBeVisible();
    await page.close();
  }

  // empty and error states
  {
    const { page } = await open(browser, { respond: (route) => route.fulfill({ json: { items: [], total: 0, limit: 50, offset: 0 } }) });
    await expect(page.getByTestId("audit-empty")).toContainText("No audit entries match these filters.");
    await page.close();
    let failing = true;
    const second = await open(browser, { respond: (route, q) => failing ? route.fulfill({ status: 500, json: { error: "BOOM" } }) : paged(route, q) });
    await expect(second.page.locator(".audit-error")).toBeVisible();
    failing = false;
    await second.page.getByRole("button", { name: "Try again" }).click();
    await expect(second.page.getByTestId("audit-row")).toHaveCount(50);
    await second.page.close();
  }

  // four languages: Arabic right to left at 390 px, no raw keys, no sideways scroll
  for (const [language, title] of [["tr", "Denetim kaydı"], ["ar", "سجل التدقيق"], ["ru", "Журнал аудита"]]) {
    const { page } = await open(browser, { language, width: 390, height: 844, respond: paged });
    await expect(page.locator("#pageTitle")).toHaveText(title);
    await expect(page.getByTestId("audit-row").first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.dir)).toBe(language === "ar" ? "rtl" : "ltr");
    expect(await page.getByTestId("audit-log").innerText()).not.toMatch(/\baudit\.[a-zA-Z]/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "no sideways scroll at 390 px (" + language + ")").toBe(true);
    await page.close();
  }
  console.log("ok - #884 audit log: scope, filters, paging, before/after, secrets hidden, states, 4 languages");
} finally {
  await browser?.close();
  server.close();
}
