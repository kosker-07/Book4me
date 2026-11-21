import assert from "node:assert/strict";
import { stat } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const web = fileURLToPath(new URL("../../web", import.meta.url));
const origin = "http://audit-reset.test";
const dmcAdmin = {
  id: "dmc-admin", email: "admin@dmc.test", name: "DMC Admin",
  role: "master_agency", active: true, agency_id: "dmc",
};
const ownUser = {
  id: "sub-user", email: "own@agency.test", name: "Own Agency User",
  role: "sub_agency", agencyId: "sub", agencyName: "Own Agency", forcePasswordChange: false,
};
const platformUser = {
  id: "operator", email: "operator@example.test", name: "Operator Alice",
  role: "system_admin", active: true,
};
const temporaryPassword = "fixture-one-time-password";
const auditRow = {
  id: "audit-1", created_at: "2026-11-21T12:00:00Z", actor_id: "local-actor",
  agency_id: "sub", action: "booking.update", entity_type: "booking",
  entity_id: "booking-1", before: { rooms: 1 }, after: { rooms: 2 },
};
const supportRow = {
  ...auditRow, id: "support-1", actor_id: platformUser.id,
  action: "support.session", after: { name: platformUser.name },
};
const scopeByRole = { system_admin: "admin", master_agency: "dmc", sub_agency: "agency" };

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function openApp(t, role, { forbidReset = false, language = "en" } = {}) {
  const context = await browser.newContext({ locale: language });
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(4000);
  const scope = scopeByRole[role];
  const auditRequests = [];
  const userRequests = [];
  const resetRequests = [];

  await page.route(origin + "/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();
    if (path === "/api/auth/session") {
      return route.fulfill({ json: { authenticated: true, userId: "fixture-user", role, language } });
    }
    if (path === "/api/me") return route.fulfill({ json: { canLoadProducts: false } });
    if (path === "/api/dmc/permissions") return route.fulfill({ json: { modules: {} } });
    if (/^\/api\/(admin|dmc|agency)\/audit$/.test(path)) {
      auditRequests.push({ path, query: Object.fromEntries(url.searchParams) });
      if (path !== `/api/${scope}/audit`) {
        return route.fulfill({ status: 403, json: { error: "FORBIDDEN" } });
      }
      const limit = Number(url.searchParams.get("limit"));
      const offset = Number(url.searchParams.get("offset"));
      // Apply the same scope before pagination as the API. Only the operator
      // response can include the support action for this fixture.
      const items = offset ? [{ ...auditRow, id: "audit-next", entity_id: "booking-next" }]
        : scope === "admin" && !url.searchParams.has("action") ? [auditRow, supportRow] : [auditRow];
      return route.fulfill({ json: { items, total: scope === "admin" ? 51 : 1, limit, offset } });
    }
    if (path === "/api/admin/agencies") {
      return route.fulfill({ json: { items: [{ id: "dmc", name: "Fixture DMC", type: "master", active: true }] } });
    }
    if (path === "/api/admin/users" || path === "/api/dmc/users") {
      userRequests.push(path);
      const items = scope === "admin" ? [dmcAdmin, platformUser] : [ownUser];
      if (path !== `/api/${scope}/users`) {
        return route.fulfill({ status: 403, json: { error: "FORBIDDEN" } });
      }
      return route.fulfill({ json: { items } });
    }
    if (path.endsWith("/reset-password")) {
      resetRequests.push({ path, method });
      const id = scope === "admin" ? dmcAdmin.id : ownUser.id;
      if (forbidReset || path !== `/api/${scope}/users/${id}/reset-password` || method !== "POST") {
        return route.fulfill({ status: 403, json: { error: "FORBIDDEN" } });
      }
      return route.fulfill({ json: { id, temporaryPassword, oneTime: true, forcePasswordChange: true, sessionsRevoked: true } });
    }
    if (path.startsWith("/api/")) return route.fulfill({ json: { items: [] } });
    const file = resolve(web, path === "/" ? "index.html" : "." + path);
    if (!file.startsWith(web + sep) || !(await stat(file).catch(() => null))?.isFile()) {
      return route.fulfill({ status: 404, body: "" });
    }
    return route.fulfill({ path: file });
  });

  await page.goto(origin);
  await page.locator("#navItems button").first().waitFor({ state: "attached" });
  return { page, auditRequests, userRequests, resetRequests };
}

async function openManagementEntry(page, id) {
  await page.getByTestId("nav-department-management").locator("summary").click();
  await page.getByTestId("nav-" + id).click();
}

function userRow(page, email) {
  return page.getByRole("row").filter({ hasText: email });
}

function resetButton(row) {
  return row.getByRole("button", { name: "Reset password", exact: true });
}

test("operator audit lists records and sends filters and pagination to the operator API", async (t) => {
  const { page, auditRequests } = await openApp(t, "system_admin");
  await openManagementEntry(page, "audit");
  await page.getByRole("row").filter({ hasText: "booking.update" }).waitFor();
  await page.getByRole("row").filter({ hasText: "support.session" }).waitFor();
  assert.deepEqual(auditRequests[0], { path: "/api/admin/audit", query: { limit: "50", offset: "0" } });

  const filters = { from: "2026-11-20", to: "2026-11-21", actor: "local-actor", action: "booking.update" };
  for (const [name, value] of Object.entries(filters)) {
    await page.locator(`[name="${name}"]`).fill(value);
  }
  const filtered = page.waitForResponse((response) => new URL(response.url()).searchParams.has("actor"));
  await page.getByRole("button", { name: "Apply filters" }).click();
  await filtered;
  assert.deepEqual(auditRequests.at(-1), {
    path: "/api/admin/audit", query: { ...filters, limit: "50", offset: "0" },
  });
  await page.getByRole("button", { name: "Next page" }).click();
  await page.getByRole("row").filter({ hasText: "booking-next" }).waitFor();
  assert.deepEqual(auditRequests.at(-1), {
    path: "/api/admin/audit", query: { ...filters, limit: "50", offset: "50" },
  });
});

test("DMC audit fetches only its scoped log and exposes no support or operator identity", async (t) => {
  const { page, auditRequests } = await openApp(t, "master_agency");
  await openManagementEntry(page, "audit");
  await page.getByRole("row").filter({ hasText: "local-actor" }).waitFor();
  assert.deepEqual(auditRequests.map(({ path }) => path), ["/api/dmc/audit"]);
  assert.doesNotMatch(await page.locator("body").innerText(), /support|Operator Alice|\boperator\b/i);
});

test("sub-agency opens its own audit log", async (t) => {
  const { page, auditRequests } = await openApp(t, "sub_agency");
  await page.getByTestId("nav-audit").click();
  await page.getByRole("row").filter({ hasText: "booking-1" }).waitFor();
  assert.deepEqual(auditRequests.map(({ path }) => path), ["/api/agency/audit"]);
});

test("operator can confirm resetting a DMC admin and sees the password only until dismissal", async (t) => {
  const { page, resetRequests } = await openApp(t, "system_admin");
  await openManagementEntry(page, "agencies");
  await userRow(page, platformUser.email).waitFor();
  assert.equal(await resetButton(userRow(page, platformUser.email)).count(), 0);
  const reset = resetButton(userRow(page, dmcAdmin.email));
  await reset.click();
  const confirmation = page.getByRole("dialog");
  await confirmation.waitFor();
  assert.deepEqual(resetRequests, []);
  await confirmation.getByRole("button", { name: "Cancel" }).click();
  await confirmation.waitFor({ state: "hidden" });
  assert.deepEqual(resetRequests, []);
  await reset.click();
  await confirmation.getByRole("button", { name: "Reset password", exact: true }).click();
  const secret = page.getByText(temporaryPassword, { exact: true });
  await secret.waitFor();
  assert.deepEqual(resetRequests, [{ path: "/api/admin/users/dmc-admin/reset-password", method: "POST" }]);
  await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
  await secret.waitFor({ state: "detached" });
  await reset.click();
  await confirmation.waitFor();
  assert.equal(await secret.count(), 0);
});

test("DMC resets only listed users and shows a permission message on 403", async (t) => {
  const { page, userRequests, resetRequests } = await openApp(t, "master_agency", { forbidReset: true });
  await openManagementEntry(page, "dmc-users");
  const ownRow = userRow(page, ownUser.email);
  await ownRow.waitFor();
  assert.deepEqual(userRequests, ["/api/dmc/users"]);
  assert.equal(await resetButton(page).count(), 1);
  assert.equal(await userRow(page, platformUser.email).count(), 0);
  assert.equal(await userRow(page, "outside@agency.test").count(), 0);
  await resetButton(ownRow).click();
  await page.getByRole("dialog").getByRole("button", { name: "Reset password", exact: true }).click();
  const alert = page.getByRole("alert").filter({ hasText: /permission|authorized|allowed/i });
  await alert.waitFor();
  assert.deepEqual(resetRequests, [{ path: "/api/dmc/users/sub-user/reset-password", method: "POST" }]);
  assert.equal(await page.getByText(temporaryPassword, { exact: true }).count(), 0);
});

for (const [language, audit, users, reset, direction] of [
  ["tr", "Denetim kaydı", "Kullanıcılar", "Parolayı sıfırla", "ltr"],
  ["ar", "سجل التدقيق", "المستخدمون", "إعادة تعيين كلمة المرور", "rtl"],
  ["ru", "Журнал аудита", "Пользователи", "Сбросить пароль", "ltr"],
]) {
  test(`audit and reset use the ${language} browser language`, async (t) => {
    const { page } = await openApp(t, "master_agency", { language });
    const management = page.getByTestId("nav-department-management");
    await management.locator("summary").click();
    const auditEntry = page.getByTestId("nav-audit");
    assert.equal((await auditEntry.innerText()).trim(), audit);
    await auditEntry.click();
    await page.getByRole("row").filter({ hasText: "local-actor" }).waitFor();
    assert.equal(await page.locator("html").getAttribute("dir"), direction);

    const usersEntry = page.getByTestId("nav-dmc-users");
    if (!await usersEntry.isVisible()) await management.locator("summary").click();
    assert.equal((await usersEntry.innerText()).trim(), users);
    await usersEntry.click();
    await userRow(page, ownUser.email).getByRole("button", { name: reset, exact: true }).click();
    await page.getByRole("dialog", { name: reset }).waitFor();
  });
}
