// #859 CRM-UI-1: sales pipeline and reminder rules on the existing APIs (mocked), module gate, view-only operator, four languages.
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
const UUID = n => `00000000-0000-4000-8000-00000000000${n}`;

function backend({ crmEnabled = true } = {}) {
  const state = {
    calls: [],
    opps: [
      { id: UUID(1), agencyId: UUID(9), accountAgencyId: UUID(2), name: "Sunrise Reisen", stage: "lead", ownerId: "me", nextStep: "Call on Monday", stageDays: 3, stalled: false, lostReason: null, lostNote: null },
      { id: UUID(3), agencyId: UUID(9), accountAgencyId: UUID(4), name: "Nordic Holidays", stage: "offer", ownerId: "other", nextStep: null, stageDays: 20, stalled: true, lostReason: null, lostNote: null },
      { id: UUID(5), agencyId: UUID(9), accountAgencyId: UUID(2), name: "Won Agency", stage: "active_customer", ownerId: "me", nextStep: null, stageDays: 1, stalled: false, lostReason: null, lostNote: null },
    ],
    rules: [{ id: UUID(6), trigger: "contract_ending", daysBefore: 30, active: true }],
  };
  state.handler = (route, role, modules, language = "en") => {
    const request = route.request(); const { pathname } = new URL(request.url()); const method = request.method();
    const profile = { id: "me", userId: "me", role, agencyId: role === "master_agency" ? UUID(9) : null, language };
    if (pathname === "/api/auth/session") return route.fulfill({ json: { ...profile, authenticated: true } });
    if (pathname === "/api/me") return route.fulfill({ json: profile });
    if (pathname === "/api/dmc/permissions") return route.fulfill({ json: { modules } });
    if (pathname === "/api/dmc/subagencies") return route.fulfill({ json: { items: [{ id: UUID(2), name: "Sunrise Reisen" }, { id: UUID(4), name: "Nordic Holidays" }] } });
    if (pathname === "/api/admin/agencies") return route.fulfill({ json: { items: [{ id: UUID(2), name: "Sunrise Reisen", type: "sub" }] } });
    if (pathname === "/api/ai/agents") return route.fulfill({ status: 404, json: {} });
    if (pathname.startsWith("/api/crm/") && !crmEnabled) return route.fulfill({ status: 403, json: { error: "CRM_NOT_ENABLED" } });
    const body = request.postDataJSON?.() ?? null;
    if (pathname === "/api/crm/opportunities" && method === "GET") return route.fulfill({ json: { items: state.opps } });
    if (pathname === "/api/crm/opportunities" && method === "POST") {
      state.calls.push(["POST opp", body]);
      state.opps.push({ id: UUID(7), agencyId: UUID(9), accountAgencyId: body.accountAgencyId, name: body.name, stage: "lead", ownerId: "me", nextStep: body.nextStep ?? null, stageDays: 0, stalled: false });
      return route.fulfill({ status: 201, json: {} });
    }
    const opp = pathname.match(/^\/api\/crm\/opportunities\/(.+)$/);
    if (opp && method === "PATCH") {
      state.calls.push(["PATCH opp", body]);
      const item = state.opps.find(o => o.id === opp[1]);
      Object.assign(item, body.stage ? { stage: body.stage, stalled: false, stageDays: 0, ...(body.lostReason ? { lostReason: body.lostReason, lostNote: body.lostNote ?? null } : {}) } : { nextStep: body.nextStep });
      return route.fulfill({ json: item });
    }
    if (pathname === "/api/crm/reminder-rules" && method === "GET") return route.fulfill({ json: { items: state.rules } });
    if (pathname === "/api/crm/reminder-rules" && method === "POST") {
      state.calls.push(["POST rule", body]);
      if (state.rules.some(r => r.trigger === body.trigger && r.daysBefore === body.daysBefore)) return route.fulfill({ status: 409, json: { error: "RULE_EXISTS" } });
      state.rules.push({ id: UUID(8), ...body, active: true });
      return route.fulfill({ status: 201, json: {} });
    }
    const rule = pathname.match(/^\/api\/crm\/reminder-rules\/(.+)$/);
    if (rule && method === "PUT") { state.calls.push(["PUT rule", body]); Object.assign(state.rules.find(r => r.id === rule[1]), body); return route.fulfill({ json: {} }); }
    if (rule && method === "DELETE") { state.calls.push(["DELETE rule", rule[1]]); state.rules = state.rules.filter(r => r.id !== rule[1]); return route.fulfill({ status: 204, body: "" }); }
    return route.fulfill({ json: { items: [] } });
  };
  return state;
}
let browser;
async function open({ role = "master_agency", modules = { crm: true }, language = "en", width = 1440, page: start = "crm-pipeline", crmEnabled = true }) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, locale: language });
  const state = backend({ crmEnabled });
  await page.route("**/api/**", route => state.handler(route, role, modules, language));
  await page.goto(origin + "/?page=" + start);
  return { page, state };
}
try {
  browser = await chromium.launch();
  // DMC with the CRM module on: Commercial -> CRM is in the menu and the pipeline works
  let { page, state } = await open({});
  await expect(page.getByTestId("nav-department-commercial")).toBeVisible();
  await expect(page.locator("#pageTitle")).toHaveText("Sales pipeline");
  await expect(page.getByTestId("crm-column-lead").getByTestId("crm-card")).toHaveCount(1);
  await expect(page.getByTestId("crm-column-offer").locator(".crm-badge")).toHaveText("Stalled for 20 days");
  await expect(page.getByTestId("crm-column-offer").getByTestId("crm-card")).toHaveClass(/is-stalled/);
  // a won customer can no longer move or be marked lost (terminal stage); its next step stays editable
  await expect(page.getByTestId("crm-column-active_customer").getByTestId("crm-move")).toHaveCount(0);
  await expect(page.getByTestId("crm-column-active_customer").getByTestId("crm-lost")).toHaveCount(0);
  // create: empty submit shows inline errors and sends nothing; a valid one posts
  await page.getByRole("button", { name: "Add opportunity" }).click();
  await expect(page.locator(".crm-error").first()).not.toBeEmpty();
  expect(state.calls).toEqual([]);
  await page.getByLabel(/^Name/).fill("Blue Bay Tours");
  await page.getByLabel(/^Customer account/).selectOption({ label: "Nordic Holidays" });
  await page.getByLabel(/^Next step/).fill("Send contract");
  await page.getByRole("button", { name: "Add opportunity" }).click();
  await expect(page.getByTestId("crm-column-lead").getByTestId("crm-card")).toHaveCount(2);
  await expect.poll(() => state.calls[0]).toEqual(["POST opp", { name: "Blue Bay Tours", accountAgencyId: UUID(4), nextStep: "Send contract" }]);
  // move without dragging: a button moves the card one stage forward
  await page.getByTestId("crm-column-lead").getByTestId("crm-card").first().getByTestId("crm-move").click();
  await expect(page.getByTestId("crm-column-meeting").getByTestId("crm-card")).toHaveCount(1);
  await expect.poll(() => state.calls[1]).toEqual(["PATCH opp", { stage: "meeting" }]);
  // #807 REJ-FIX: after the redraw the move is announced in the live region and the keyboard focus sits on the moved card (in its new column)
  await expect(page.locator(".crm-live[role=status]")).toContainText("moved to Meeting");
  expect(await page.evaluate(() => document.activeElement?.closest("[data-testid^=crm-column-]")?.dataset.testid)).toBe("crm-column-meeting");
  // #807 REJ-FIX (S1-115): the pipeline has a Download that asks the server's CSV export
  { const req = page.waitForRequest((r) => r.url().includes("/api/crm/opportunities?format=csv"));
    await page.getByTestId("crm-pipeline-download").click(); await req; }
  // lost needs a reason; "Other" also needs a note
  const offerCard = page.getByTestId("crm-column-offer").getByTestId("crm-card");
  await offerCard.getByTestId("crm-lost").click();
  const dialog = page.locator("dialog.crm-dialog");
  await dialog.getByRole("button", { name: "Mark as lost" }).click();
  await expect(dialog.locator(".crm-error").first()).toHaveText("Choose why it was lost.");
  await dialog.getByLabel(/^Reason/).selectOption("other");
  await dialog.getByRole("button", { name: "Mark as lost" }).click();
  await expect(dialog.locator(".crm-error").nth(1)).toHaveText("Add a note when the reason is Other.");
  expect(state.calls.filter(c => c[1].stage === "lost")).toEqual([]);
  await dialog.getByLabel(/^Note/).fill("Chose another operator");
  await dialog.getByRole("button", { name: "Mark as lost" }).click();
  await expect(page.getByTestId("crm-column-lost").getByTestId("crm-card")).toContainText("Chose another operator");
  await expect.poll(() => state.calls.at(-1)).toEqual(["PATCH opp", { stage: "lost", lostReason: "other", lostNote: "Chose another operator" }]);
  await page.close();

  // operator: read-only view
  ({ page } = await open({ role: "system_admin", modules: {} }));
  await expect(page.getByTestId("crm-pipeline")).toContainText("View only");
  await expect(page.getByTestId("crm-add-form")).toHaveCount(0);
  await expect(page.getByTestId("crm-move")).toHaveCount(0);
  await page.close();

  // module off: no menu entry, the URL falls back, and a closed module answers with a translated message
  ({ page } = await open({ modules: { hotel: true } }));
  await expect(page.getByTestId("nav-department-commercial")).toHaveCount(0);
  await expect(page.locator("#pageTitle")).not.toHaveText("Sales pipeline");
  await page.close();
  ({ page } = await open({ crmEnabled: false }));
  await expect(page.getByTestId("crm-pipeline")).toContainText("The CRM module is not switched on for your account.");
  await page.close();

  // reminder rules
  // #807 note: a DMC's own opportunity (its own agency as the account) names the company instead of an empty line
  { const own = await open({});
    own.state.opps.push({ id: UUID(11), agencyId: UUID(9), accountAgencyId: UUID(9), name: "Own Direct", stage: "lead", ownerId: "me", nextStep: null, stageDays: 0, stalled: false, lostReason: null, lostNote: null });
    await own.page.reload();
    await expect(own.page.getByTestId("crm-card").filter({ hasText: "Own Direct" }).locator(".crm-account")).toHaveText("Your own company");
    await own.page.close(); }
  ({ page, state } = await open({ page: "crm-reminders" }));
  await expect(page.getByTestId("crm-reminders")).toContainText("your own mail settings");
  await expect(page.getByTestId("crm-rule")).toHaveCount(1);
  // #807 REJ-FIX (S1-115): the reminder rules have a Download built in the page from the rows on screen
  // #807 REJ-FIX: switch the rule off first, so the file must say "Inactive" like the screen (the old code wrote "On")
  await page.getByTestId("crm-rule").first().getByRole("switch").click(); await expect(page.getByTestId("crm-rule").first().getByRole("switch")).toHaveAttribute("aria-checked", "false");
  { const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("crm-rules-download").click()]);
    const csv = (await (await import("node:fs/promises")).readFile(await dl.path(), "utf8")).replace("\ufeff", "").trim().split(/\r?\n/);
    expect(csv.length).toBe(2); expect(csv[0]).toContain("When"); expect(csv[1]).toMatch(/"Inactive"/); }
  await page.getByTestId("crm-rule").first().getByRole("switch").click(); await expect(page.getByTestId("crm-rule").first().getByRole("switch")).toHaveAttribute("aria-checked", "true"); // back on for the steps below
  state.calls.length = Math.max(0, state.calls.length - 2); // the two switch calls above are not part of the later call checks
  await page.getByLabel(/^Days before/).fill("0");
  await page.getByRole("button", { name: "Add rule" }).click();
  await expect(page.locator(".crm-error").last()).toHaveText("The rule is not valid. Days must be between 1 and 365.");
  expect(state.calls).toEqual([]);
  await page.getByLabel(/^Days before/).fill("30");
  await page.getByRole("button", { name: "Add rule" }).click(); // same trigger + days already exists
  await expect(page.locator(".crm-error").last()).toHaveText("A rule for this trigger and number of days already exists.");
  await page.getByLabel(/^Days before/).fill("14");
  await page.getByRole("button", { name: "Add rule" }).click();
  await expect(page.getByTestId("crm-rule")).toHaveCount(2);
  await page.getByTestId("crm-rule").first().getByRole("switch").click();
  await expect.poll(() => state.calls.at(-1)).toEqual(["PUT rule", { active: false }]);
  await page.getByTestId("crm-rule").first().getByRole("button", { name: "Delete rule" }).click();
  await page.locator("dialog.crm-dialog").getByRole("button", { name: "Delete rule" }).click();
  await expect(page.getByTestId("crm-rule")).toHaveCount(1);
  await page.close();

  // customer 360 has no API: a muted panel lists the fields the specification asks for
  ({ page } = await open({ page: "crm-360" }));
  await expect(page.getByTestId("crm-customer360").locator(".crm-fields li")).toHaveCount(13); // CHANGED on purpose (#944): the panel now also lists the account's open opportunities, so only the 13 muted fields are counted
  // CHANGED on purpose (S1-371, lead #1583 review 15:28Z names crm.soon.note): the same muted state, in user wording instead of "not connected yet: the server has no API"
  await expect(page.getByTestId("crm-customer360")).toContainText("coming soon");
  await page.close();

  // four languages, Arabic mirrored, phone width without sideways scroll
  for (const [language, stage] of [["tr", "Aday"], ["ar", "عميل محتمل"], ["ru", "Лид"]]) {
    ({ page } = await open({ language }));
    await expect(page.getByTestId("crm-column-lead").locator("h2")).toContainText(stage);
    if (language === "ar") await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await page.close();
  }
  ({ page } = await open({ width: 390 }));
  await expect(page.getByTestId("crm-pipeline")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "no sideways page scroll at 390px").toBe(true);
  await page.close();
  console.log("ok - #859 CRM UI: pipeline (create, move without drag, lost needs reason), reminder rules, module gate, view-only operator, 4 languages");
} finally {
  await browser?.close();
  await new Promise((resolve, reject) => server.close(e => e ? reject(e) : resolve()));
}
