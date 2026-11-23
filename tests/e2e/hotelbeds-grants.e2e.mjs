// Run against a local static server serving web/. All API responses are mocked.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, expect } from "playwright/test";

const base = process.env.BASE_URL || "http://127.0.0.1:3999/";
const rulesPath = "/api/admin/distribution-rules";
const dmc = { id: "00000000-0000-4000-8000-000000000001", name: "Fixture DMC", type: "master", active: true };
const subAgency = { id: "00000000-0000-4000-8000-000000000002", name: "Fixture Sub Agency", type: "sub", active: true, parent_agency_id: dmc.id };
const connection = { id: "00000000-0000-4000-8000-000000000003", kind: "hotel_api", name: "Hotelbeds", status: "active" };
const languages = {
  tr: { title: "Kime açık", allow: "İzinli", deny: "Engelli", active: "Aktif" },
  en: { title: "Who has access", allow: "Allowed", deny: "Denied", active: "Active" },
  ar: { title: "من لديه حق الوصول", allow: "مسموح", deny: "محظور", active: "نشط" },
  ru: { title: "У кого есть доступ", allow: "Разрешено", deny: "Запрещено", active: "Активно" },
};
let browser;

before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function withPage({ language, width, role = "system_admin" }, run) {
  const context = await browser.newContext({ locale: language, viewport: { width, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const profile = { userId: connection.id, role, agencyId: { master_agency: dmc.id, sub_agency: subAgency.id }[role] ?? null, language };
  const rows = [{
    id: "00000000-0000-4000-8000-000000000004", supplier: "hotelbeds",
    seller_agency_id: null, hotel_id: null, buyer_agency_id: dmc.id, buyer_name: dmc.name, effect: "allow", active: true, note: "Fixture note",
  }];
  const writes = [];
  const ruleReads = [];
  try {
    await page.route("**/api/**", async (route) => {
      const request = route.request();
      const { pathname } = new URL(request.url());
      if (pathname === "/api/auth/session") return route.fulfill({ json: { ...profile, authenticated: true } });
      if (pathname === "/api/me") return route.fulfill({ json: profile });
      if (pathname === "/api/integrations") return route.fulfill({ json: { items: [connection] } });
      if (pathname === "/api/admin/agencies") return route.fulfill({ json: { items: [dmc, subAgency] } });
      if (pathname !== rulesPath && !pathname.startsWith(rulesPath + "/")) return route.fulfill({ json: {} });
      const method = request.method();
      if (method === "GET") ruleReads.push(pathname);
      if (role !== "system_admin") return route.fulfill({ status: 403, json: { error: "FORBIDDEN" } });
      if (method === "GET") return route.fulfill({ json: { items: rows } });
      const body = request.postDataJSON();
      writes.push({ method, body });
      if (method === "POST") {
        if (typeof body.platformMarginPercent !== "number") {
          return route.fulfill({ status: 400, json: { error: "PLATFORM_MARGIN_REQUIRED" } });
        }
        const buyer = [dmc, subAgency].find((agency) => agency.id === body.buyerAgencyId);
        const row = {
          id: "00000000-0000-4000-8000-000000000005", supplier: body.supplier,
          seller_agency_id: null, hotel_id: null, buyer_agency_id: buyer?.id ?? null, buyer_name: buyer?.name ?? null,
          effect: body.effect, active: body.active ?? true, note: body.note,
          platform_margin_percent: String(body.platformMarginPercent),
        };
        rows.push(row);
        return route.fulfill({ status: 201, json: row });
      }
      const index = rows.findIndex((row) => pathname === rulesPath + "/" + row.id);
      if (index < 0) return route.fulfill({ status: 404, json: { error: "NOT_FOUND" } });
      if (method === "DELETE") {
        rows.splice(index, 1);
        return route.fulfill({ status: 204 });
      }
      if (method !== "PATCH") return route.fulfill({ status: 405, json: { error: "METHOD_NOT_ALLOWED" } });
      if (rows[index].effect === "deny" && body.effect === "allow" && typeof body.platformMarginPercent !== "number") {
        return route.fulfill({ status: 400, json: { error: "PLATFORM_MARGIN_REQUIRED" } });
      }
      Object.assign(rows[index], { effect: body.effect, active: body.active });
      if (body.platformMarginPercent !== undefined) rows[index].platform_margin_percent = String(body.platformMarginPercent);
      return route.fulfill({ json: rows[index] });
    });
    await page.goto(new URL("?page=integrations", base).href);
    await run({ page, writes, ruleReads });
  } finally {
    await context.close();
  }
}

for (const [language, labels] of Object.entries(languages)) {
  for (const width of [390, 1440]) {
    const variant = language + " " + width;
    test("S4.14 operator manages Hotelbeds access " + variant, async () => {
      await withPage({ language, width }, async ({ page, writes }) => {
        const panel = page.getByTestId("hotelbeds-grants");
        await expect(panel.getByRole("heading", { name: labels.title, exact: true })).toBeVisible();
        const dmcRow = panel.getByRole("row").filter({ hasText: dmc.name });
        for (const value of [dmc.name, labels.allow, labels.active, "Fixture note"]) {
          await expect(dmcRow.getByText(value, { exact: true })).toBeVisible();
        }
        await panel.getByTestId("hotelbeds-grant-buyer").selectOption(subAgency.id);
        await panel.getByTestId("hotelbeds-grant-note").fill("Sub-agency fixture note");
        await panel.getByTestId("hotelbeds-grant-add").click();

        const subRow = panel.getByRole("row").filter({ hasText: subAgency.name });
        await expect(subRow.getByText(labels.allow, { exact: true })).toBeVisible();
        await expect(subRow.getByText("Sub-agency fixture note", { exact: true })).toBeVisible();
        await subRow.getByTestId("hotelbeds-grant-close").click();
        await expect(subRow.getByText(labels.deny, { exact: true })).toBeVisible();
        await subRow.getByTestId("hotelbeds-grant-reopen").click();
        await expect(subRow.getByText(labels.allow, { exact: true })).toBeVisible();
        await subRow.getByTestId("hotelbeds-grant-remove").click();
        await expect(subRow).toHaveCount(0);

        assert.deepEqual(writes.map(({ method }) => method), ["POST", "PATCH", "PATCH", "DELETE"]);
        const [add, close, reopen] = writes;
        assert.equal(add.body.supplier, "hotelbeds");
        assert.equal(add.body.buyerAgencyId, subAgency.id);
        assert.equal(add.body.effect, "allow");
        assert.equal(add.body.note, "Sub-agency fixture note");
        assert.equal(close.body.effect, "deny");
        assert.equal(reopen.body.effect, "allow");
      });
    });

    for (const role of ["master_agency", "sub_agency"]) {
      test("S4.14 " + role + " cannot access Hotelbeds grants " + variant, async () => {
        await withPage({ language, width, role }, async ({ page, ruleReads }) => {
          await expect.poll(() => new URL(page.url()).searchParams.get("page")).not.toBe("integrations");
          await expect(page.getByTestId("nav-integrations")).toHaveCount(0);
          await expect(page.getByTestId("hotelbeds-grants")).toHaveCount(0);
          assert.deepEqual(ruleReads, []);
          const status = await page.evaluate(async (path) => (await fetch(path)).status, rulesPath);
          assert.equal(status, 403);
          await expect(page.getByTestId("nav-integrations")).toHaveCount(0);
        });
      });
    }
  }
}

test("S4.14 confirms before granting access to every agency", async () => {
  await withPage({ language: "en", width: 390 }, async ({ page, writes }) => {
    const panel = page.getByTestId("hotelbeds-grants");
    const buyer = panel.getByTestId("hotelbeds-grant-buyer");
    const add = panel.getByTestId("hotelbeds-grant-add");
    await buyer.selectOption({ label: "Every agency" });

    page.once("dialog", (dialog) => dialog.dismiss());
    await add.click();
    assert.equal(writes.length, 0);

    page.once("dialog", (dialog) => dialog.accept());
    await add.click();
    const row = panel.getByRole("row").filter({ hasText: "Every agency" });
    await expect(row.getByText("Allowed", { exact: true })).toBeVisible();
    assert.equal(writes.length, 1);
    assert.equal(Object.hasOwn(writes[0].body, "buyerAgencyId"), false);

    await row.getByTestId("hotelbeds-grant-close").click();
    await expect(row.getByText("Denied", { exact: true })).toBeVisible();
    page.once("dialog", (dialog) => dialog.dismiss());
    await row.getByTestId("hotelbeds-grant-reopen").click();
    assert.equal(writes.length, 2);
    await expect(row.getByText("Denied", { exact: true })).toBeVisible();
  });
});
