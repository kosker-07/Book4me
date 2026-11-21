import assert from "node:assert/strict";
import { mkdir, stat } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const web = fileURLToPath(new URL("../../web", import.meta.url));
const screenshots = new URL("./screenshots/crm-reminders-crm3/", import.meta.url);
const origin = "http://crm-reminders.test";
const endpoint = "/api/crm/reminder-rules";
const operatorId = "093f4a26-ce4d-4be5-b6cf-68fa7382f741";
const dmcId = "31af665e-75ad-4d96-a5b8-bde95471328a";
const newId = "284dcaf8-e00f-4667-9ea1-40d21e70c09a";

function rule(id, trigger, daysBefore) {
  return { id, trigger, daysBefore, active: true, created_at: "2026-11-21T12:00:00Z" };
}

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function openApp(t, role = "system_admin", options = {}) {
  const { theme, ...contextOptions } = options;
  const context = await browser.newContext({ locale: "en-US", ...contextOptions });
  t.after(() => context.close());
  if (theme) await context.addInitScript((value) => localStorage.setItem("b4b-theme", value), theme);
  const page = await context.newPage();
  page.setDefaultTimeout(2500);
  const requests = [];
  const operatorRules = [rule(operatorId, "contract_ending", 30)];
  const dmcRules = [rule(dmcId, "payment_due", 7)];
  const rows = role === "master_agency" ? dmcRules : operatorRules;

  await page.route(origin + "/**", async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (pathname === "/api/auth/session") {
      return route.fulfill({ json: { authenticated: true, userId: "fixture-user", role } });
    }
    if (pathname === "/api/me") {
      return route.fulfill({ json: { canLoadProducts: false } });
    }
    if (pathname === "/api/dmc/permissions") {
      return route.fulfill({ json: { modules: { reservations: true, crm: true } } });
    }
    if (pathname === endpoint || pathname.startsWith(endpoint + "/")) {
      const method = request.method();
      const body = request.postDataJSON();
      requests.push({ method, pathname, body });
      if (role === "sub_agency") return route.fulfill({ status: 403, json: { error: "FORBIDDEN" } });
      if (method === "GET" && pathname === endpoint) return route.fulfill({ json: { items: rows } });
      if (method === "POST" && pathname === endpoint) {
        if (rows.some((row) => row.trigger === body.trigger)) {
          return route.fulfill({ status: 409, json: { error: "RULE_EXISTS" } });
        }
        const created = rule(newId, body.trigger, body.daysBefore);
        rows.push(created);
        return route.fulfill({ status: 201, json: created });
      }
      const index = rows.findIndex((row) => pathname === endpoint + "/" + row.id);
      if (index === -1) return route.fulfill({ status: 404, json: { error: "NOT_FOUND" } });
      if (method === "PUT") {
        Object.assign(rows[index], body);
        return route.fulfill({ json: rows[index] });
      }
      if (method === "DELETE") {
        rows.splice(index, 1);
        return route.fulfill({ status: 204 });
      }
      return route.fulfill({ status: 405 });
    }
    if (pathname.startsWith("/api/")) return route.fulfill({ json: { items: [] } });
    const file = resolve(web, pathname === "/" ? "index.html" : "." + pathname);
    if (!file.startsWith(web + sep) || !(await stat(file).catch(() => null))?.isFile()) {
      return route.fulfill({ status: 404, body: "" });
    }
    return route.fulfill({ path: file });
  });
  await page.goto(origin + "/");
  await page.locator("#navItems button").first().waitFor({ state: "attached" });
  return { page, requests };
}

async function openReminders(page) {
  const commercial = page.getByTestId("nav-department-commercial");
  const menu = page.locator("#menuToggle");
  if (await menu.isVisible()) await menu.click();
  await commercial.locator("summary").click();
  await commercial.getByRole("button", { name: "Reminders", exact: true }).click();
  await page.getByRole("heading", { name: "Reminders", exact: true }).waitFor();
  return page.getByRole("table");
}

function form(page) {
  return {
    trigger: page.getByLabel("Trigger", { exact: true }),
    days: page.getByLabel("Days before", { exact: true }),
    save: page.getByRole("button", { name: "Save rule", exact: true }),
  };
}

function expectWrite(page, method, suffix, action) {
  const response = page.waitForResponse((res) =>
    new URL(res.url()).pathname === endpoint + suffix && res.request().method() === method);
  return Promise.all([response, action()]).then(([res]) => res);
}

async function expectDays(row, days) {
  await row.getByRole("cell", { name: String(days), exact: true }).waitFor();
}

test("operator opens Commercial reminders and lists, creates, edits, toggles and deletes a rule", async (t) => {
  const { page } = await openApp(t);
  const table = await openReminders(page);
  await expectDays(table.getByRole("row", { name: /Contract ending/i }), 30);

  await page.getByRole("button", { name: "Add rule", exact: true }).click();
  const fields = form(page);
  assert.deepEqual(await fields.trigger.locator('option[value]:not([value=""])').evaluateAll(
    (options) => options.map((option) => option.value).sort(),
  ), ["contract_ending", "payment_due"]);
  await fields.trigger.selectOption("payment_due");
  await fields.days.fill("14");
  const created = await expectWrite(page, "POST", "", () => fields.save.click());
  assert.equal(created.status(), 201);
  assert.deepEqual(created.request().postDataJSON(), { trigger: "payment_due", daysBefore: 14 });

  const row = table.getByRole("row", { name: /Payment due/i });
  await expectDays(row, 14);
  await row.getByRole("button", { name: /edit/i }).click();
  assert.equal(await fields.trigger.inputValue(), "payment_due");
  assert.equal(await fields.days.inputValue(), "14");
  await fields.days.fill("365");
  const changed = await expectWrite(page, "PUT", "/" + newId, () => fields.save.click());
  assert.equal(changed.status(), 200);
  assert.equal(changed.request().postDataJSON().daysBefore, 365);
  await expectDays(row, 365);

  const active = row.getByRole("switch", { name: /active/i });
  assert.equal(await active.getAttribute("aria-checked"), "true");
  const toggled = await expectWrite(page, "PUT", "/" + newId, () => active.click());
  assert.equal(toggled.status(), 200);
  assert.deepEqual(toggled.request().postDataJSON(), { active: false });
  await row.getByRole("switch", { checked: false }).waitFor();

  page.once("dialog", (dialog) => dialog.dismiss());
  await row.getByRole("button", { name: /delete/i }).click();
  await row.waitFor();
  page.once("dialog", (dialog) => dialog.accept());
  const deleted = await expectWrite(page, "DELETE", "/" + newId, () =>
    row.getByRole("button", { name: /delete/i }).click());
  assert.equal(deleted.status(), 204);
  await row.waitFor({ state: "detached" });
  await expectDays(table.getByRole("row", { name: /Contract ending/i }), 30);
});

for (const role of ["back_office", "master_agency"]) {
  test(role + " sees the rules for its own CRM scope", async (t) => {
    const { page, requests } = await openApp(t, role);
    const table = await openReminders(page);
    const isDmc = role === "master_agency";
    await expectDays(table.getByRole("row", { name: isDmc ? /Payment due/i : /Contract ending/i }), isDmc ? 7 : 30);
    assert.equal(await table.getByRole("row", { name: isDmc ? /Contract ending/i : /Payment due/i }).count(), 0);
    assert.deepEqual(requests.filter(({ method }) => method === "GET").map(({ pathname }) => pathname), [endpoint]);
  });
}

test("sub-agency has no Reminders menu entry", async (t) => {
  const { page, requests } = await openApp(t, "sub_agency");
  assert.equal(await page.locator("#navItems").getByRole("button", {
    name: "Reminders", exact: true, includeHidden: true,
  }).count(), 0);
  assert.equal(requests.length, 0);
});

test("days 0 and 366 show inline validation without submitting a request", async (t) => {
  const { page, requests } = await openApp(t);
  const table = await openReminders(page);
  await expectDays(table.getByRole("row", { name: /Contract ending/i }), 30);
  await page.getByRole("button", { name: "Add rule", exact: true }).click();
  const fields = form(page);
  await fields.trigger.selectOption("payment_due");
  for (const value of ["0", "366"]) {
    await fields.days.fill(value);
    await fields.save.click();
    await page.getByText(/between 1 and 365/i).waitFor();
    assert.equal(await fields.days.getAttribute("aria-invalid"), "true");
    assert.equal(requests.filter(({ method }) => method !== "GET").length, 0);
    await fields.days.fill("1");
    await fields.days.blur();
  }
});

test("a 409 response explains that the selected trigger already has a rule", async (t) => {
  const { page } = await openApp(t);
  const table = await openReminders(page);
  await expectDays(table.getByRole("row", { name: /Contract ending/i }), 30);
  await page.getByRole("button", { name: "Add rule", exact: true }).click();
  const fields = form(page);
  await fields.trigger.selectOption("contract_ending");
  await fields.days.fill("1");
  const response = await expectWrite(page, "POST", "", () => fields.save.click());
  assert.equal(response.status(), 409);
  await page.getByText(/a rule for this trigger already exists/i).waitFor();
  await expectDays(table.getByRole("row", { name: /Contract ending/i }), 30);
});

test("a 404 while editing refreshes the list and closes the stale form", async (t) => {
  const { page } = await openApp(t);
  const table = await openReminders(page);
  const row = table.getByRole("row", { name: /Contract ending/i });
  await expectDays(row, 30);
  await row.getByRole("button", { name: /edit/i }).click();

  // Simulate another client deleting the rule after the edit form opened.
  await page.evaluate((url) => fetch(url, { method: "DELETE" }), endpoint + "/" + operatorId);
  const fields = form(page);
  await fields.days.fill("31");
  const response = await expectWrite(page, "PUT", "/" + operatorId, () => fields.save.click());
  assert.equal(response.status(), 404);
  await page.getByText("No reminder rules.").waitFor();
  await fields.save.waitFor({ state: "hidden" });
  await table.waitFor({ state: "detached" });
});

for (const width of [1440, 390]) {
  for (const theme of ["light", "dark"]) {
    test("reminder rules fit " + width + "px in " + theme + " mode", async (t) => {
      const { page } = await openApp(t, "system_admin", { theme, viewport: { width, height: 844 } });
      const table = await openReminders(page);
      await expectDays(table.getByRole("row", { name: /Contract ending/i }), 30);
      assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      if (process.env.CRM_REMINDER_SCREENSHOTS === "1") {
        await mkdir(screenshots, { recursive: true });
        await page.screenshot({ path: fileURLToPath(new URL(width + "-" + theme + ".png", screenshots)) });
      }
    });
  }
}
