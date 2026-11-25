// #721 UI-R3: agencies/users list is a real table grid with translated labels, compact actions, and a permission-gated delete.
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
const agencies = [
  { id: "a1", name: "Atlas DMC", type: "master", active: true },
  { id: "a2", name: "Sunrise Reisen", type: "sub", active: false, parent_agency_name: "Atlas DMC" },
];
const users = [{ id: "u1", email: "ops@atlas.example", role: "master_agency", agency_id: "a1", active: true }];
const labels = {
  en: { master: "Master agency", sub: "Sub-agency", active: "Active", passive: "Inactive", edit: "Edit", deactivate: "Deactivate", activate: "Activate", delete: "Delete" },
  tr: { master: "Ana acente", sub: "Alt acente", active: "Aktif", passive: "Pasif", edit: "Düzenle", deactivate: "Pasifleştir", activate: "Etkinleştir", delete: "Sil" },
  ar: { master: "وكالة رئيسية", sub: "وكالة فرعية", active: "نشط", passive: "غير نشط", edit: "تعديل", deactivate: "تعطيل", activate: "تفعيل", delete: "حذف" },
  ru: { master: "Головное агентство", sub: "Субагентство", active: "Активно", passive: "Неактивно", edit: "Изменить", deactivate: "Отключить", activate: "Включить", delete: "Удалить" },
};

let browser;
try {
  browser = await chromium.launch();
  for (const [language, l] of Object.entries(labels)) {
    for (const withDelete of [false, true]) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: language });
      const permissions = withDelete ? ["agencies.delete", "users.delete"] : undefined;
      const profile = { id: "op", userId: "op", role: "system_admin", agencyId: null, language, permissions };
      const deletes = [];
      await page.route("**/api/**", route => {
        const { pathname } = new URL(route.request().url());
        if (route.request().method() === "DELETE") { deletes.push(pathname); return route.fulfill({ json: {} }); }
        if (pathname === "/api/auth/session") return route.fulfill({ json: { ...profile, authenticated: true } });
        if (pathname === "/api/me") return route.fulfill({ json: profile });
        if (pathname === "/api/admin/agencies") return route.fulfill({ json: { items: agencies } });
        if (pathname === "/api/admin/users") return route.fulfill({ json: { items: users } });
        return route.fulfill({ json: { items: [] } });
      });
      await page.goto("http://127.0.0.1:" + server.address().port + "/?page=agencies");
      const table = page.locator("table.list").first();
      await expect(table).toBeVisible();
      // translated type labels, never the raw "master"/"sub"
      const body = table.locator("tbody tr");
      await expect(body.nth(0).locator("td").nth(1)).toHaveText(l.master);
      await expect(body.nth(1).locator("td").nth(1)).toHaveText(l.sub);
      await expect(table.locator("tbody")).not.toContainText(/\b(master|sub)\b/);
      await expect(body.nth(0).locator("td").nth(3)).toHaveText(l.active);
      await expect(body.nth(1).locator("td").nth(3)).toHaveText(l.passive);
      // real grid: every header cell shares its left edge (LTR) / right edge (RTL) with the cell below it
      const rtl = language === "ar";
      const heads = await table.locator("thead th").evaluateAll((cells, rtlMode) => cells.map(c => { const r = c.getBoundingClientRect(); return Math.round(rtlMode ? r.right : r.left); }), rtl);
      const first = await body.nth(0).locator("td").evaluateAll((cells, rtlMode) => cells.map(c => { const r = c.getBoundingClientRect(); return Math.round(rtlMode ? r.right : r.left); }), rtl);
      expect(heads.length).toBe(5);
      heads.slice(0, 4).forEach((x, i) => expect(Math.abs(x - first[i]), `column ${i} aligned in ${language}`).toBeLessThanOrEqual(1));
      // compact, separated row buttons
      const actions = body.nth(0).locator(".row-actions button");
      await expect(actions.nth(0)).toHaveText(l.edit);
      await expect(actions.nth(1)).toHaveText(l.deactivate);
      await expect(body.nth(1).locator(".row-actions button").nth(1)).toHaveText(l.activate);
      const boxes = await actions.evaluateAll(buttons => buttons.map(b => b.getBoundingClientRect()));
      expect(boxes[0].height, "compact button height").toBeLessThanOrEqual(36);
      const gap = rtl ? boxes[0].left - boxes[1].right : boxes[1].left - boxes[0].right;
      expect(gap, "buttons are not glued together").toBeGreaterThanOrEqual(4);
      expect(await page.evaluate(() => getComputedStyle(document.querySelector("table.list td")).textShadow)).toBe("none");
      // Sil: only with the permission flag, confirm dialog names the record, nothing sent before confirming
      const del = body.nth(0).getByRole("button", { name: l.delete, exact: true });
      if (!withDelete) {
        await expect(del).toHaveCount(0);
      } else {
        await del.click();
        const dialog = page.locator("dialog.confirm-dialog");
        await expect(dialog).toBeVisible();
        await expect(dialog).toContainText("Atlas DMC");
        expect(deletes).toEqual([]);
        await dialog.getByRole("button", { name: l.delete, exact: true }).click();
        await expect.poll(() => deletes).toEqual(["/api/admin/agencies/a1"]);
      }
      await page.close();
    }
  }
  // #778 review: the stacked 390px layout must keep column names on EVERY list table, not only agencies/users.
  for (const language of ["en", "tr"]) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: language });
    const profile = { id: "op", userId: "op", role: "system_admin", agencyId: null, language };
    await page.route("**/api/**", route => {
      const { pathname } = new URL(route.request().url());
      if (pathname === "/api/auth/session") return route.fulfill({ json: { ...profile, authenticated: true } });
      if (pathname === "/api/me") return route.fulfill({ json: profile });
      if (/\/bookings$/.test(pathname)) return route.fulfill({ json: { items: [
        { id: "b1", booking_no: "BK-1001", hotel_name: "Atlas Hotel", check_in: "2026-12-10", status: "approved", total: "540.00", currency: "EUR" },
        { id: "b2", booking_no: "BK-1002", hotel_name: "Bosphorus Suites", check_in: "2026-12-12", status: "pending", total: "320.00", currency: "EUR" },
      ] } });
      return route.fulfill({ json: { items: [] } });
    });
    await page.goto("http://127.0.0.1:" + server.address().port + "/?page=bookings");
    const table = page.locator("table.list").first();
    await expect(table).toBeVisible();
    await expect(table).toHaveClass(/stacked/);
    const headers = await table.locator("thead th").allInnerTexts();
    expect(headers.filter(Boolean).length, "booking table has named columns").toBeGreaterThanOrEqual(5);
    const row = table.locator("tr", { has: page.locator("td") }).first(); // some lists put rows directly under the table
    const labels = await row.locator("td").evaluateAll(cells => cells.map(c => c.dataset.label ?? null));
    expect(labels.slice(0, 5), "every data cell carries its column name at 390px").toEqual(headers.slice(0, 5));
    await expect(row.locator("td").first()).toHaveCSS("display", "flex");
    expect(await table.locator("thead").evaluate(el => el.getBoundingClientRect().width), "header row is visually removed").toBeLessThanOrEqual(1);
    const before = await row.locator("td").first().evaluate(el => getComputedStyle(el, "::before").content);
    expect(before).toContain(headers[0]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "no horizontal scroll").toBe(true);
    await page.close();
  }
  console.log("ok - #721 list tables: grid alignment, translated labels (en/tr/ar/ru), compact actions, permission-gated delete");
} finally {
  await browser?.close();
  await new Promise((resolve, reject) => server.close(e => e ? reject(e) : resolve()));
}
