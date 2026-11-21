// Serve web/ at /app/ and run with BASE_URL pointing to that local server.
// Auth responses are mocked so TOTP enforcement and a database are unnecessary.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { chromium } from "playwright";

const base = process.env.BASE_URL || "http://127.0.0.1:3000";
const challenge = "fixture-challenge";
const secret = "JBSWY3DPEHPK3PXP";
const otpauthUri = `otpauth://totp/BED4BOOK:fixture?secret=${secret}&issuer=BED4BOOK`;
const recoveryCodes = Array.from({ length: 8 }, (_, index) => String(index + 1).padStart(24, "0"));
const session = { authenticated: true, role: "system_admin", userId: "fixture-admin", agencyId: null };
let browser;

before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function withLogin({ enrolRequired = false, verify, recover }, run) {
  const context = await browser.newContext({ locale: "en-US", permissions: ["clipboard-read", "clipboard-write"] });
  const page = await context.newPage();
  page.setDefaultTimeout(4000);
  let authenticated = false;
  const requests = [];
  try {
    await page.route("**/api/**", async route => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      const body = request.postDataJSON();
      const reply = (json, status = 200) => route.fulfill({ status, json });
      const signIn = (extra = {}) => {
        authenticated = true;
        return reply({ token: "fixture-token", tokenType: "Bearer", expiresIn: 28800, ...extra });
      };
      switch (path) {
        case "/api/auth/session":
          return reply(authenticated ? session : { authenticated: false });
        case "/api/me":
          return reply(authenticated ? { ...session, language: "en" } : { error: "INVALID_SESSION" }, authenticated ? 200 : 401);
        case "/api/auth/login":
          return reply({ twoFactorRequired: true, enrolRequired, challenge });
        case "/api/auth/2fa/enrol":
          requests.push({ path, body, method: request.method() });
          return reply({ secret, otpauthUri });
        case "/api/auth/2fa/verify": {
          requests.push({ path, body, method: request.method() });
          const error = verify?.(body);
          return error ? reply({ error: error.code }, error.status) : signIn(enrolRequired ? { recoveryCodes } : {});
        }
        case "/api/auth/2fa/recover":
          requests.push({ path, body, method: request.method() });
          return recover?.(body) ? signIn() : reply({ error: "INVALID_RECOVERY_CODE" }, 401);
        default:
          return reply({});
      }
    });
    await page.goto(base + "/app/");
    await page.getByTestId("login-email").fill("fixture@example.test");
    await page.getByTestId("login-password").fill("fixture-password");
    await page.getByTestId("login-submit").click();
    await run(page, requests);
  } finally {
    await context.close();
  }
}

async function submitCode(page, code) {
  const input = page.getByRole("textbox", { name: /6-digit code/i });
  await input.fill(code);
  await page.getByRole("button", { name: /^verify$/i }).click();
}

test("S1-122-UI-a: sign-in prompts for a six-digit code and shows rejection and lockout", async () => {
  await withLogin({
    verify: body => body.code === "111111"
      ? { code: "INVALID_2FA_CODE", status: 401 }
      : { code: "TOO_MANY_2FA_ATTEMPTS", status: 429 }
  }, async (page, requests) => {
    await submitCode(page, "111111");
    await page.getByText(/invalid.*code|code.*incorrect|INVALID_2FA_CODE/i).waitFor();
    await submitCode(page, "222222");
    await page.getByText(/too many.*attempts|locked out|TOO_MANY_2FA_ATTEMPTS/i).waitFor();
    assert.equal(await page.locator("#app").isVisible(), false);
    assert.deepEqual(requests.map(({ path, method, body }) => ({ path, method, body })), [
      { path: "/api/auth/2fa/verify", method: "POST", body: { challenge, code: "111111" } },
      { path: "/api/auth/2fa/verify", method: "POST", body: { challenge, code: "222222" } }
    ]);
  });
});

test("S1-122-UI-b: enrolment shows a local QR and manual secret, then one-time recovery codes", async () => {
  await withLogin({ enrolRequired: true }, async (page, requests) => {
    const qr = page.getByRole("img", { name: /QR code/i });
    await qr.waitFor();
    assert.ok(await qr.evaluate(element => {
      if (element instanceof HTMLImageElement) return element.complete && element.naturalWidth > 0 &&
        /^(data:|blob:)/.test(element.currentSrc);
      return element instanceof SVGElement || element instanceof HTMLCanvasElement;
    }), "QR should render in the browser");
    const manualSecret = page.getByText(secret, { exact: true });
    await manualSecret.waitFor();
    await submitCode(page, "123456");
    await manualSecret.waitFor({ state: "hidden" });
    for (const code of recoveryCodes) await page.getByText(code, { exact: true }).waitFor();
    assert.equal(await page.locator("#app").isVisible(), false);

    await page.getByRole("button", { name: /^copy(?: recovery codes)?$/i }).click();
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    assert.ok(recoveryCodes.every(code => clipboard.includes(code)), "clipboard should contain every recovery code");

    const downloadEvent = page.waitForEvent("download");
    await page.getByRole("button", { name: /^download(?: recovery codes)?$/i }).click();
    const download = await downloadEvent;
    const content = await readFile(await download.path(), "utf8");
    assert.ok(recoveryCodes.every(code => content.includes(code)), "download should contain every recovery code");
    await download.delete();

    await page.getByRole("button", { name: /I saved them/i }).click();
    await page.locator("#app").waitFor({ state: "visible" });
    await page.reload();
    await page.locator("#app").waitFor({ state: "visible" });
    for (const code of recoveryCodes) assert.equal(await page.getByText(code, { exact: true }).count(), 0);
    assert.deepEqual(requests, [
      { path: "/api/auth/2fa/enrol", method: "POST", body: { challenge } },
      { path: "/api/auth/2fa/verify", method: "POST", body: { challenge, code: "123456" } }
    ]);
  });
});

test("S1-122-UI-c: a recovery code completes sign-in", async () => {
  let receivedRecoveryCode = false;
  await withLogin({
    recover: body => {
      receivedRecoveryCode = body.challenge === challenge && body.recoveryCode === recoveryCodes[0];
      return receivedRecoveryCode;
    }
  }, async (page, requests) => {
    await page.getByText(/use a recovery code/i, { exact: true }).click();
    await page.getByRole("textbox", { name: /^recovery code$/i }).fill(recoveryCodes[0]);
    await page.getByRole("button", { name: /^(verify|sign in|continue)$/i }).click();
    await page.locator("#app").waitFor({ state: "visible" });
    assert.ok(receivedRecoveryCode, "recovery should submit the challenge and entered code");
    assert.deepEqual(requests.map(({ path, method }) => ({ path, method })), [
      { path: "/api/auth/2fa/recover", method: "POST" }
    ]);
  });
});

for (const role of ["system_admin", "back_office", "master_agency", "sub_agency"]) {
  test(`S1-122-UI-d: disable 2FA access for ${role}`, async () => {
    const page = await browser.newPage({ locale: "en-US" });
    page.setDefaultTimeout(4000);
    const requests = [];
    const target = { id: "fixture-target", email: "target@example.test", role: "master_agency", active: true };
    const subAgency = { id: "fixture-sub", email: "sub@example.test", role: "sub_agency", active: true };
    const user = { authenticated: true, role, userId: "fixture-viewer", agencyId: null, language: "en" };
    try {
      await page.route("**/api/**", route => {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        if (path.endsWith("/2fa/disable")) {
          requests.push([request.method(), path]);
          return route.fulfill({ json: { ok: true, sessionsRevoked: true } });
        }
        const responses = {
          "/api/auth/session": user,
          "/api/me": user,
          "/api/admin/agencies": { items: [] },
          "/api/admin/users": { items: [target, subAgency] }
        };
        return route.fulfill({ json: responses[path] || {} });
      });
      const route = role === "master_agency" ? "dmc-subagencies" : "agencies";
      await page.goto(base + "/app/?page=" + route);
      await page.locator("#app").waitFor({ state: "visible" });
      if (role === "master_agency") await page.getByTestId("dmc-sub-name").waitFor();
      else if (role === "sub_agency") await page.getByRole("heading", { name: /search/i }).first().waitFor();
      else await page.getByText(target.email, { exact: true }).waitFor();

      const disable = page.getByRole("button", { name: "Disable 2FA", exact: true });
      if (role !== "system_admin") {
        assert.equal(await disable.count(), 0);
        assert.deepEqual(requests, []);
        return;
      }

      assert.equal(await page.getByRole("row").filter({ hasText: subAgency.email }).getByRole("button", { name: "Disable 2FA" }).count(), 0);
      page.once("dialog", dialog => dialog.dismiss());
      await disable.click();
      assert.deepEqual(requests, []);
      page.once("dialog", dialog => dialog.accept());
      await disable.click();
      await page.getByText(/sessions revoked/i).waitFor();
      assert.deepEqual(requests, [["POST", "/api/admin/users/fixture-target/2fa/disable"]]);
    } finally {
      await page.close();
    }
  });
}
