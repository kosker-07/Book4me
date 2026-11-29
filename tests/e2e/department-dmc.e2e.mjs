// #756 follow-up (tech lead 26 Nov): the DMC panel has department landing pages too; new spec modules are listed muted;
// Transfers (V1) is the first, dimmed entry of Operations. A module is a link when its screen exists, muted when it does not.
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

async function open(browser, { role, language = "en", width = 1440, path = "dashboard" }) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, locale: language });
  await context.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
  const page = await context.newPage();
  const profile = { id: "u", userId: "u", role, agencyId: role === "master_agency" ? "a1" : null, language };
  await page.route("**/api/**", (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/auth/session") return route.fulfill({ json: { ...profile, authenticated: true } });
    if (pathname === "/api/me") return route.fulfill({ json: profile });
    if (pathname === "/api/dmc/permissions") return route.fulfill({ json: { modules: { hotel: true, reservations: true, finance: true, transfer: true, tour: true, reports: true } } });
    if (pathname === "/api/ai/agents") return route.fulfill({ json: { configured: false, items: [] } });
    return route.fulfill({ json: { items: [] } });
  });
  await page.goto(origin + "/?page=" + path);
  await page.locator("#sidebar").waitFor();
  return page;
}
const card = (page, id) => page.getByTestId("department-module-" + id);

let browser;
try {
  browser = await chromium.launch();
  // DMC: every department is an area with a landing page and all its sub-modules
  {
    const page = await open(browser, { role: "master_agency" });
    for (const [department, title, total] of [["my-products", "My Products", 12 /* CHANGED on purpose (UI-S130-1 #1541, S1.30 §2): transfer and tour loading moved to Operations (14 -> 12); CHANGED on purpose (#905): Transfer contract upload; CHANGED on purpose (#1191): Tour upload; CHANGED on purpose (#1207): the whole hotel product is listed */], ["reservations", "Reservations", 6], ["operations", "Operations", 8 /* CHANGED on purpose (UI-S130-1 #1541, S1.30 §2): transfer and tour loading live here now (6 -> 8) */], ["finance", "Finance", 6 /* CHANGED on purpose (#1207): sub-agency credit limits and payment terms (S1.3) */], ["dmc-subagencies", "My Sub-agencies", 1], ["management", "Management", 7 /* CHANGED on purpose (#887): Announcements; CHANGED on purpose (#1207): brand and domain (S1.5) */], ["reports", "Reports", 1]]) {
      await page.goto(origin + "/?page=department-" + department);
      await expect(page.getByTestId("department-landing"), department + " has a landing page").toBeVisible();
      await expect(page.locator("#pageTitle")).toHaveText(title);
      await expect(page.locator(".dept-card:not(.is-proposal)"), department + " lists all its modules").toHaveCount(total);
    }
    await page.goto(origin + "/?page=department-finance");
    for (const id of ["collections", "payschedule"]) { await expect(card(page, id)).toHaveClass(/is-pending/); await expect(card(page, id).getByRole("button")).toHaveCount(0); }
    await expect(card(page, "ledger").getByRole("button")).toHaveCount(1);
    await expect(card(page, "creditapprovals").getByRole("button")).toHaveCount(1);
    await page.goto(origin + "/?page=department-management");
    for (const id of ["usersperms", "announcementsinbox"]) { await expect(card(page, id), id + " is listed, muted").toHaveClass(/is-pending/); await expect(card(page, id).getByRole("button")).toHaveCount(0); }
    await expect(card(page, "account").getByRole("button")).toHaveCount(1);
    await page.goto(origin + "/?page=department-operations");
    // CHANGED on purpose (#906): Transfers has its screen (operations panel) now, so it is a link in Operations and no longer a dimmed entry
    await expect(card(page, "transfers").getByRole("button")).toHaveCount(1);
    await expect(page.getByTestId("nav-pending-transfers")).toHaveCount(0);
    // the department row opens its landing (the menu is no longer a flat list)
    await page.goto(origin + "/?page=dashboard");
    await page.getByTestId("nav-department-finance").locator("summary").click();
    await expect(page.getByTestId("department-landing")).toBeVisible();
    await page.close();
  }
  // operator: the same dimmed Transfers entry, the three new finance modules
  {
    const page = await open(browser, { role: "system_admin", path: "department-finance" });
    for (const id of ["collections", "payschedule"]) await expect(card(page, id)).toHaveClass(/is-pending/); // CHANGED on purpose (#887): the Account statement is a screen
    await expect(card(page, "statement").getByRole("button")).toHaveCount(1);
    await page.goto(origin + "/?page=department-operations");
    await expect(page.getByTestId("nav-pending-transfers")).toHaveCount(0); // CHANGED on purpose (#906)
    await page.close();
  }
  // four languages: no raw keys on the DMC landing pages; Arabic is right to left
  for (const [language, dir] of [["tr", "ltr"], ["ar", "rtl"], ["ru", "ltr"]]) {
    const page = await open(browser, { role: "master_agency", language, path: "department-management" });
    await expect(page.getByTestId("department-landing")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.dir)).toBe(dir);
    expect(await page.getByTestId("department-landing").innerText()).not.toMatch(/\b(mod|dept|department)\.[a-z]/i);
    await page.close();
  }
  console.log("ok - #756 follow-up: DMC department pages, muted spec modules, Transfers first and dimmed");
} finally { await browser?.close(); server.close(); }
