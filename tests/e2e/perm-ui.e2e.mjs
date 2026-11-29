// UI-PERM-1 (#883, spec S1.2b): users and permissions. API mocked with the shapes of feature/ops-dept-1-permissions.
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

const calls = [];
const TEMPLATE = [
  { department: "finance", module: "ledger", action: "view", allowed: true }, { department: "finance", module: "ledger", action: "edit", allowed: true },
  { department: "finance", module: "ledger", action: "approve", allowed: false }, { department: "hr", module: "staff", action: "view", allowed: true },
];
async function open(browser, { role = "system_admin", language = "en", width = 1440, path = "dashboard", departments, modules } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, locale: language });
  await context.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
  const page = await context.newPage();
  const profile = { id: "u", userId: "u", role, agencyId: null, language, ...(departments ? { departments, modules } : {}) };
  await page.route("**/api/**", (route) => {
    const req = route.request(); const { pathname } = new URL(req.url()); const J = (o) => route.fulfill({ json: o });
    if (req.method() !== "GET") calls.push({ method: req.method(), pathname, body: (() => { try { return JSON.parse(req.postData()); } catch { return null; } })() });
    if (pathname === "/api/auth/session") return J({ ...profile, authenticated: true });
    if (pathname === "/api/me") return J(profile);
    if (pathname === "/api/ai/agents") return J({ configured: false, items: [] });
    if (pathname === "/api/admin/users" && req.method() === "GET") return J({ items: [{ id: "u1", email: "ops@example.test", role: "back_office", active: true }, { id: "u2", email: "dmc@example.test", role: "master_agency", active: true }] });
    if (pathname === "/api/admin/users" && req.method() === "POST") return route.fulfill({ status: 201, json: { id: "new" } });
    if (pathname === "/api/admin/agencies") return J({ items: [] });
    if (pathname === "/api/admin/operator/users/u1" && req.method() === "GET") return J({ userId: "u1", departments: ["finance"], items: [{ department: "finance", module: "ledger", action: "view", allowed: false }] });
    if (pathname === "/api/admin/operator/departments" && req.method() === "GET") return J({ departments: [], items: TEMPLATE });
    if (pathname.startsWith("/api/admin/operator/departments/")) return J({ department: "finance", items: JSON.parse(req.postData()).permissions.map((p) => ({ module: p.module, action: p.action, allowed: p.allowed })) });
    if (pathname.startsWith("/api/admin/operator/")) return J({ ok: true });
    return J({ items: [] });
  });
  await page.goto(origin + "/?page=" + path);
  await page.locator("#view").waitFor();
  return page;
}
const cell = (page, d, m, a) => page.getByTestId(`perm-cell-${d}-${m}-${a}`);

let browser;
try {
  browser = await chromium.launch();
  // 1. admin: only operator users are listed; assign departments
  let page = await open(browser, { path: "users-permissions" });
  await expect(page.getByTestId("perm-user-row")).toHaveCount(1);
  await page.getByTestId("perm-manage-u1").click();
  await expect(page.getByTestId("perm-dept-finance")).toBeChecked();
  await expect(page.getByTestId("perm-dept-hr")).not.toBeChecked();
  await page.getByTestId("perm-dept-hr").check();
  await page.getByTestId("perm-save-departments").click();
  await expect.poll(() => calls.find((c) => c.pathname.endsWith("/users/u1/departments"))?.body).toEqual({ departments: ["finance", "hr"] });
  // 2. effective permissions: revoke wins over the template; a grant adds; the words say it
  await page.getByTestId("perm-manage-u1").click();
  await expect(cell(page, "finance", "ledger", "view")).toContainText("Revoked");
  await expect(cell(page, "finance", "ledger", "edit")).toContainText("Allowed");
  await expect(cell(page, "finance", "ledger", "approve")).toContainText("Not allowed");
  await cell(page, "finance", "ledger", "approve").locator("select").selectOption("grant");
  await expect(cell(page, "finance", "ledger", "approve")).toContainText("Allowed");
  await cell(page, "finance", "ledger", "edit").locator("select").selectOption("revoke");
  await expect(cell(page, "finance", "ledger", "edit")).toContainText("Revoked");
  await page.getByTestId("perm-save-overrides").click();
  await expect.poll(() => calls.find((c) => c.pathname.endsWith("/users/u1/overrides"))?.body?.overrides?.length).toBe(3);
  expect(calls.find((c) => c.pathname.endsWith("/users/u1/overrides")).body.overrides).toContainEqual({ department: "finance", module: "ledger", action: "approve", allowed: true });
  await page.getByTestId("perm-history").click();
  expect(new URL(page.url()).searchParams.get("page")).toBe("audit-log");
  // 3. department template editor
  await page.goto(origin + "/?page=users-permissions");
  await page.getByTestId("perm-tab-templates").click();
  await page.getByTestId("perm-template-department").selectOption("finance");
  await expect(page.getByTestId("perm-tpl-ledger-view")).toBeChecked();
  await page.getByTestId("perm-tpl-ledger-create").check();
  await page.getByTestId("perm-new-module").fill("payments");
  await page.getByTestId("perm-add-module").click();
  await page.getByTestId("perm-tpl-payments-view").check();
  await page.getByTestId("perm-save-template").click();
  await expect.poll(() => calls.find((c) => c.pathname === "/api/admin/operator/departments/finance")?.body?.permissions?.length).toBe(10);
  expect(calls.find((c) => c.pathname === "/api/admin/operator/departments/finance").body.permissions).toContainEqual({ module: "ledger", action: "create", allowed: true });
  await page.close();
  // 4. new operator user form: departments required, sent as departments[]
  page = await open(browser, { path: "agencies" });
  // CHANGED on purpose (UI-S130-1 #1541, S1.30 §2): the create-user screen left the menu; it is opened from Users and permissions and stays reachable by its link
  await expect(page.getByTestId("user-departments")).toBeHidden();
  await page.locator("#view select[name=role]").selectOption("back_office");
  await expect(page.getByTestId("user-departments")).toBeVisible();
  await page.locator("#view input[name=email]").fill("new.ops@example.test"); await page.locator("#view input[name=password]").fill("long-enough-password-1");
  await page.getByRole("button", { name: /create user/i }).click();
  await expect(page.locator("#toast")).toContainText("at least one department");
  await page.getByTestId("user-dept-finance").check(); await page.getByTestId("user-dept-reports").check();
  await page.getByRole("button", { name: /create user/i }).click();
  await expect.poll(() => calls.find((c) => c.method === "POST" && c.pathname === "/api/admin/users")?.body?.departments).toEqual(["finance", "reports"]);
  await page.close();
  // 5. non-admin: read-only own permissions; the menu shows only the assigned departments (S1-014)
  page = await open(browser, { role: "back_office", path: "users-permissions", departments: ["finance", "management"], modules: ["ledger"] });
  await expect(page.getByTestId("perm-own")).toContainText("Finance");
  await expect(page.getByTestId("perm-own")).toContainText("ledger");
  await expect(page.getByTestId("perm-tab-users")).toHaveCount(0);
  await expect(page.getByTestId("nav-department-finance")).toHaveCount(1);
  await expect(page.getByTestId("nav-department-reservations")).toHaveCount(0);
  await page.close();
  // 6. languages and phone width
  for (const language of ["tr", "ar", "ru"]) {
    const p = await open(browser, { language, path: "users-permissions" });
    await p.getByTestId("perm-manage-u1").click();
    await expect(p.getByTestId("users-permissions")).not.toContainText(/perm\.|mod\./);
    await p.close();
  }
  const phone = await open(browser, { width: 390, path: "users-permissions" });
  await phone.getByTestId("perm-manage-u1").click();
  await expect(phone.getByTestId("perm-effective")).toBeVisible();
  // CHANGED on purpose (timing only, same assertion): measured once it flaked on a loaded CI host (layout not settled yet); now polled until it settles, the 390 px rule itself is unchanged
  await expect.poll(() => phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await phone.close();
  // 7. #1133 review 1 (S1-321): DMC, sub-agency and a back_office user without Management get the no-access state, never the page
  for (const who of [{ role: "master_agency" }, { role: "sub_agency" }, { role: "back_office", departments: ["finance"], modules: ["finance"] }]) {
    const p = await open(browser, { ...who, path: "users-permissions" });
    await expect(p.getByTestId("no-access")).toBeVisible();
    await expect(p.getByTestId("perm-own")).toHaveCount(0); await expect(p.getByTestId("perm-tab-users")).toHaveCount(0);
    await p.close();
  }
  // 8. #1133 review 2 (S1-323 / S1-115): departments column, search, Download = the rows on screen
  page = await open(browser, { path: "users-permissions" });
  await expect(page.getByTestId("perm-user-departments")).toHaveText("Finance");
  await expect(page.getByTestId("perm-users-count")).toContainText("1 of 1");
  await expect(page.getByTestId("perm-users-pager")).toBeHidden(); // one page: no pager
  await page.getByTestId("perm-users-search").fill("nobody"); await expect(page.getByTestId("perm-user-row")).toHaveCount(0);
  await page.getByTestId("perm-users-search").fill("finance"); await expect(page.getByTestId("perm-user-row")).toHaveCount(1); // the departments are searchable
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByTestId("perm-users-download").click()]);
  const csv = (await readFile(await file.path(), "utf8")).replace("\ufeff", "").split("\r\n");
  expect(csv.length).toBe(2); expect(csv[1]).toContain("ops@example.test"); expect(csv[1]).toContain("Finance");
  await page.close();
  // 9. #1133 review 3: an override in a department the user is not a member of now is carried over on Save (the PUT replaces all overrides)
  page = await open(browser, { path: "users-permissions" });
  await page.route("**/api/admin/operator/users/u1", (route) => route.request().method() === "GET" ? route.fulfill({ json: { userId: "u1", departments: ["finance"],
    items: [{ department: "finance", module: "ledger", action: "view", allowed: false }, { department: "hr", module: "staff", action: "export", allowed: true }] } }) : route.fallback());
  calls.length = 0;
  await page.getByTestId("perm-manage-u1").click();
  await page.getByTestId("perm-save-overrides").click();
  await expect.poll(() => calls.find((c) => c.pathname.endsWith("/users/u1/overrides"))?.body?.overrides).toEqual([
    { department: "finance", module: "ledger", action: "view", allowed: false }, { department: "hr", module: "staff", action: "export", allowed: true }]);
  await page.close();
  // 10. #1133 review 4: a known module is named in the language (Turkish "Finans"); an admin-added id stays as typed
  page = await open(browser, { language: "tr", path: "users-permissions" });
  await page.route("**/api/admin/operator/departments", (route) => route.fulfill({ json: { departments: [], items: [...TEMPLATE, { department: "finance", module: "finance", action: "view", allowed: true }] } }));
  await page.getByTestId("perm-manage-u1").click();
  await expect(page.getByTestId("perm-grid-finance")).toContainText("Finans");
  await expect(page.getByTestId("perm-grid-finance")).toContainText("ledger");
  await page.close();
  console.log("ok - users and permissions: assign, effective with revoke wins, templates, form, read-only, menu by department, page gate, list tools, overrides kept, module names");
} finally { await browser?.close(); server.close(); }
