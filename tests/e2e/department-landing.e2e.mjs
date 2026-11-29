// #756 rebuild: every operator department (spec S1.2) is its own area with a landing page listing ALL of its modules.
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

// department id -> [English name, number of modules for system_admin (spec S1.2 lists), built modules]
const departments = {
  management: ["Management", 7, 6] /* CHANGED on purpose (UI-S130-1 #1541, S1.30 §2): agencies left the menu, module prices moved to Finance (9/8 -> 7/6) */ /* CHANGED on purpose (#883): Users and permissions is a screen; CHANGED on purpose (#1188): Module prices is an operator-only screen; CHANGED on purpose (#1207): AI module settings is listed (screen of #1200); CHANGED on purpose (#1200): its panels exist inside the AI Center, so it is connected */, reservations: ["Reservations", 6, 3] /* CHANGED on purpose (#944): Support is a screen now */, "product-contracts": ["Product", 14, 10] /* CHANGED on purpose (UI-S130-1 #1541, S1.30 §2): renamed Product; transfer and tour loading moved to Operations (16/12 -> 14/10) */ /* CHANGED on purpose (#905): Transfer contract upload is a module; CHANGED on purpose (#1191): Tour upload is a module; CHANGED on purpose (#1207): Product holds the whole hotel product (rooms, rate plans, allotment, stop-sale, SPO, policies, cancellation, price list, publish), spec table in docs/ui-reference/dept-2/RESEARCH.md */,
  "distribution-pricing": ["Distribution & Pricing", 5, 1], finance: ["Finance", 10, 4] /* CHANGED on purpose (UI-S130-1 #1541, S1.30 §2): module prices live here now (9/3 -> 10/4) */ /* CHANGED on purpose (#887): Account statement is a screen */, commercial: ["Commercial", 8, 5] /* CHANGED on purpose (#887): Announcements is a screen */,
  operations: ["Operations", 8, 4] /* CHANGED on purpose (UI-S130-1 #1541, S1.30 §2): transfer and tour loading live here now (6/2 -> 8/4) */ /* CHANGED on purpose (#906): Transfers is a screen; CHANGED on purpose (#1191): Tours is a screen */, "soon-flight": ["Charter", 7, 0] /* CHANGED on purpose (UI-S130-1 #1541, S1.30 §2): Flight is called Charter */, integrations: ["Integrations", 8, 3] /* CHANGED on purpose (#1207): query limits is listed; CHANGED on purpose (#1195): its screen exists, so it is connected */, reports: ["Reports", 7, 1], "soon-hr": ["HR", 4, 0],
};
const proposals = {}; // CHANGED on purpose (#1207, owner 27 Nov): the proposal cards are gone from the product UI (list kept in docs/ui-reference/dept-2/proposals.md)
const finance = { tr: ["Finans", "Defter ve bakiyeler"], ar: ["المالية", "دفتر الأستاذ والأرصدة"], ru: ["Финансы", "Книга учёта и балансы"] };

let browser;
async function open({ role = "system_admin", language = "en", width = 1440, page: start = "dashboard" }) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, locale: language });
  const profile = { id: "u", userId: "u", role, agencyId: role === "system_admin" ? null : "a1", language };
  await page.route("**/api/**", route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/auth/session") return route.fulfill({ json: { ...profile, authenticated: true } });
    if (pathname === "/api/me") return route.fulfill({ json: profile });
    if (pathname === "/api/dmc/permissions") return route.fulfill({ json: { modules: { hotel: true, reservations: true, finance: true } } });
    if (pathname === "/api/ai/agents") return route.fulfill({ status: 404, json: {} });
    return route.fulfill({ json: { items: [] } });
  });
  await page.goto(origin + "/?page=" + start);
  if (width > 850) await expect(page.locator("#sidebar")).toBeVisible();
  else await expect(page.locator("#menuToggle")).toBeVisible();
  return page;
}
const openMenu = async (page, width) => { if (width <= 850) await page.locator("#menuToggle").click(); };
try {
  browser = await chromium.launch();
  let page = await open({});
  for (const [id, [name, total, built]] of Object.entries(departments)) {
    const row = page.getByTestId("nav-department-" + id);
    await expect(row, name + " row exists in the menu").toBeVisible();
    await (await row.locator("summary").count() ? row.locator("summary") : row).click();
    await expect(page.locator("#pageTitle")).toHaveText(name);
    expect(new URL(page.url()).searchParams.get("page")).toBe("department-" + id);
    await expect(page.getByTestId("department-landing")).toBeVisible();
    await expect(page.getByTestId("department-count")).toHaveText(`${built} of ${total} modules connected`);
    await expect(page.locator(".dept-card:not(.is-proposal)")).toHaveCount(total);
    await expect(page.locator(".dept-card:not(.is-pending) button"), "only connected modules have an action").toHaveCount(built);
    await expect(page.locator(".dept-card.is-pending:not(.is-proposal) .dept-state")).toHaveCount(total - built);
    await expect(page.locator(".dept-card.is-pending button")).toHaveCount(0);
    // suggestions that are not in the specification are listed apart, marked, not counted, never clickable
    await expect(page.locator(".dept-card.is-proposal")).toHaveCount(proposals[id] ?? 0);
    await expect(page.locator(".dept-card.is-proposal .dept-state")).toHaveCount(proposals[id] ?? 0);
  }
  // Commercial holds CRM (S1.21): the pipeline, the reminder rules and the customer 360 panel are built on the CRM API; nothing is faked
  await page.getByTestId("nav-department-commercial").locator("summary").click();
  for (const name of ["CRM sales pipeline", "CRM reminder rules", "Customer 360 and satisfaction"]) await expect(page.locator(".dept-card h3", { hasText: name })).toBeVisible();
  // #756 fix (tech lead 26 Nov) + #896: Commercial is a real department; its DMC Management module opens the DMC management screen
  await expect(page.getByTestId("nav-department-commercial"), "Commercial is not a muted row").not.toHaveClass(/nav-soon-dept/);
  await expect(page.getByTestId("nav-commercial-dmc-management")).toBeVisible();
  await page.getByRole("button", { name: "Open DMC management" }).click();
  await expect(page.locator("#pageTitle")).toHaveText("DMC management");
  await page.getByTestId("nav-department-commercial").click();
  // a connected module opens its screen
  await page.getByTestId("nav-department-product-contracts").locator("summary").click();
  await page.getByRole("button", { name: "Open Hotels" }).click();
  await expect(page.locator("#pageTitle")).toHaveText("Hotels");
  // keyboard: Enter on a department row opens its landing page
  await page.getByTestId("nav-department-finance").locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#pageTitle")).toHaveText("Finance");
  await page.close();

  // four languages; Arabic mirrors; phone width
  for (const language of ["tr", "ar", "ru"]) {
    page = await open({ language, page: "department-finance" });
    await expect(page.getByTestId("department-landing")).toBeVisible();
    await expect(page.locator("#pageTitle")).toHaveText(finance[language][0]);
    await expect(page.locator(".dept-card h3", { hasText: finance[language][1] })).toBeVisible();
    await expect(page.getByTestId("department-count")).toHaveText(/\d/);
    if (language === "ar") {
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
      const xs = await page.locator(".dept-card").evaluateAll(cards => cards.slice(0, 2).map(c => Math.round(c.getBoundingClientRect().x)));
      expect(xs[0], "first card sits to the right of the second in RTL").toBeGreaterThan(xs[1]);
    }
    await page.close();
  }
  // phone: tapping a department keeps the drawer open and shows its modules; choosing one closes the drawer (regression found by admin-login in CI)
  page = await open({ width: 390 });
  await page.locator("#menuToggle").click();
  await page.getByTestId("nav-department-product-contracts").locator("summary").click();
  await expect(page.locator("#sidebar")).toHaveClass(/open/);
  await expect(page.getByTestId("nav-hotels")).toBeVisible();
  await page.getByTestId("nav-hotels").click();
  await expect(page.locator("#pageTitle")).toHaveText("Hotels");
  await expect(page.locator("#sidebar")).not.toHaveClass(/open/);
  await page.close();
  page = await open({ width: 390, page: "department-commercial" });
  await expect(page.getByTestId("department-landing")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "no sideways scroll at 390px").toBe(true);
  await page.close();
  // CHANGED on purpose (tech lead 26 Nov, #756 follow-up item 2): this line used to say "a DMC has no landing pages". S1.3 / S1.2b section 6
  // and the owner's rule ("every department its own area with all its sub-modules") apply to the DMC panel too, so a DMC department row opens its landing page.
  page = await open({ role: "master_agency" });
  await page.getByTestId("nav-department-finance").locator("summary").click().catch(() => {});
  await expect(page.getByTestId("department-landing")).toBeVisible();
  await page.close();
  console.log("ok - #756 department areas: every S1.2 department has a landing page with all modules (en/tr/ar/ru, RTL, 390px)");
} finally {
  await browser?.close();
  await new Promise((resolve, reject) => server.close(e => e ? reject(e) : resolve()));
}
