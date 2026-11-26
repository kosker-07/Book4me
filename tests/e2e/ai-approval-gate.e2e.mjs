// D1 approval gate browser E2E: back_office may decide AI approvals but may not write agent configuration.
// The web UI workflow invokes only admin-login.e2e.mjs, so this runs as a chained import from there.
//
// A pending platform approval has no HTTP creation route (approvals are produced by the AI run pipeline),
// so the fixture row is seeded directly and removed again afterwards.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";

const BASE = process.env.BASE_URL || `http://127.0.0.1:${process.env.PORT || 3000}`;
const EMAIL = process.env.ADMIN_EMAIL;
const PASSWORD = process.env.ADMIN_PASSWORD;
assert.ok(EMAIL && PASSWORD, "ADMIN_EMAIL and ADMIN_PASSWORD are required");

const backOfficeEmail = `e2e-backoffice-${randomUUID().slice(0, 8)}@test.local`;
const backOfficePassword = "e2e-backoffice-password-2026";
const approvalId = randomUUID();
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();

const signIn = async (page, email, password) => {
  await page.goto(BASE + "/app/", { waitUntil: "networkidle" });
  await page.getByTestId("login-email").fill(email);
  await page.getByTestId("login-password").fill(password);
  const [response] = await Promise.all([
    page.waitForResponse(r => r.url() === BASE + "/api/auth/login" && r.request().method() === "POST"),
    page.getByTestId("login-submit").click(),
  ]);
  assert.ok(response.ok(), `sign-in for ${email} returned HTTP ${response.status()}`);
  await page.locator("#app").waitFor({ state: "visible" });
  await page.waitForLoadState("networkidle");
};

const browser = await chromium.launch();
try {
  const admin = await browser.newContext({ locale: "tr-TR", viewport: { width: 1280, height: 900 } });
  const adminPage = await admin.newPage();
  await signIn(adminPage, EMAIL, PASSWORD);

  // A back_office operator, created by the system administrator through the real API.
  const created = await adminPage.evaluate(async ([email, password]) => {
    const r = await fetch("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Requested-With": "bed4book" },
      body: JSON.stringify({ email, password, role: "back_office", departments: ["management"] }),
    });
    return { status: r.status, body: await r.json() };
  }, [backOfficeEmail, backOfficePassword]);
  assert.equal(created.status, 201, `back_office user creation: ${JSON.stringify(created.body)}`);

  await db.query(
    `INSERT INTO approval_queue(id, agent_id, tenant_id, action, payload, summary, risk, state)
     VALUES ($1, 'e2e-agent', NULL, 'e2e.action', '{}'::jsonb, 'E2E approval', 'medium', 'pending')`,
    [approvalId],
  );
  await admin.close();

  const run = async (name, email, password) => {
    const context = await browser.newContext({ locale: "tr-TR", viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push("pageerror: " + e.message));
    page.on("console", m => {
      if (m.type() === "error" && !/status of (401|403|404)/.test(m.text())) errors.push("console: " + m.text());
    });
    try {
      await signIn(page, email, password);
      const management = page.getByTestId("nav-department-management");
      await management.locator("summary").click();
      await management.getByTestId("nav-ai-center").click();
      await page.waitForLoadState("networkidle");
      await page.locator(".tabs button", { hasText: "Approvals" }).click();
      await page.getByText("E2E approval").waitFor({ state: "visible" });
      assert.deepEqual(errors, [], `${name}: browser errors`);
      return page;
    } catch (e) {
      await page.screenshot({ path: `e2e-${name.replace(/\W+/g, "-")}.png`, fullPage: true }).catch(() => {});
      console.log(`not ok - ${name}`);
      throw e;
    }
  };

  // 1) back_office: sees both decisions, because the server lets it approve — but no agent Save button.
  const boPage = await run("back_office approval gate", backOfficeEmail, backOfficePassword);
  assert.equal(await boPage.getByTestId("ai-approve").count(), 1, "back_office must see Approve");
  assert.equal(await boPage.getByTestId("ai-reject").count(), 1, "back_office must see Reject");
  assert.equal(await boPage.getByTestId("ai-agent-save").count(), 0, "back_office must not see the agent Save button");
  await boPage.locator(".tabs button", { hasText: "Agents" }).click();
  await boPage.waitForLoadState("networkidle");
  assert.equal(await boPage.getByTestId("ai-agent-save").count(), 0, "back_office must not see agent Save on the Agents tab");
  await boPage.locator(".tabs button", { hasText: "Approvals" }).click();
  await boPage.getByText("E2E approval").waitFor({ state: "visible" });
  await boPage.getByTestId("ai-reject").click();
  await boPage.getByText("No pending approvals").waitFor({ state: "visible" });
  const decided = await db.query("SELECT state FROM approval_queue WHERE id=$1", [approvalId]);
  assert.equal(decided.rows[0].state, "rejected", "the back_office decision must actually land");
  console.log("ok - back_office approval gate");

  // 2) Negative role: a DMC user must not see the AI Center entry at all.
  const dmcEmail = `e2e-dmc-${randomUUID().slice(0, 8)}@test.local`;
  const dmcContext = await browser.newContext({ locale: "tr-TR", viewport: { width: 1280, height: 900 } });
  const dmcPage = await dmcContext.newPage();
  try {
    const adminCtx = await browser.newContext({ locale: "tr-TR" });
    const adminPage = await adminCtx.newPage();
    await signIn(adminPage, EMAIL, PASSWORD);
    const dmcUser = await adminPage.evaluate(async (email) => {
      const master = await (await fetch("/api/admin/agencies", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Requested-With": "bed4book" },
        body: JSON.stringify({ name: "E2E Gate DMC " + Date.now(), type: "master" }),
      })).json();
      const sub = await (await fetch("/api/admin/agencies", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Requested-With": "bed4book" },
        body: JSON.stringify({ name: "E2E Gate Sub " + Date.now(), type: "sub", parentAgencyId: master.id }),
      })).json();
      const r = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Requested-With": "bed4book" },
        body: JSON.stringify({ email, password: "e2e-dmc-password-2026", role: "sub_agency", agencyId: sub.id }),
      });
      return { status: r.status, body: await r.json() };
    }, dmcEmail);
    await adminCtx.close();
    assert.equal(dmcUser.status, 201, `sub_agency user creation: ${JSON.stringify(dmcUser.body)}`);

    await signIn(dmcPage, dmcEmail, "e2e-dmc-password-2026");
    assert.equal(await dmcPage.getByTestId("nav-ai-center").count(), 0, "a DMC user must not see AI Center");
    assert.equal(await dmcPage.getByTestId("ai-approve").count(), 0, "a DMC user must not see Approve");
    assert.equal(await dmcPage.getByTestId("ai-reject").count(), 0, "a DMC user must not see Reject");
    console.log("ok - dmc role has no approval affordance");
  } finally {
    await dmcContext.close();
    await db.query("DELETE FROM users WHERE lower(email)=lower($1)", [dmcEmail]).catch(() => {});
  }
} finally {
  await db.query("DELETE FROM approval_queue WHERE id=$1", [approvalId]).catch(() => {});
  await db.query("DELETE FROM users WHERE lower(email)=lower($1)", [backOfficeEmail]).catch(() => {});
  await db.end();
  await browser.close();
}
