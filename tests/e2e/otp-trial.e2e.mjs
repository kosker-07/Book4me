// UI-OTP-1 minimum for the staging trial of mandatory 2FA (#891, S1.12). Base TOTP routes only. API mocked.
// Enforce ON: the login returns { twoFactorRequired, enrolRequired, challenge } and no token -> code step / recovery code / first-time enrolment (QR + secret + confirm + recovery codes).
// Enforce OFF: the login returns the session straight away and no second step appears.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { expect } from "playwright/test";
import { gotoReady } from "./_ready.mjs"; // CI-WEB-FLAKE-1 (#1595): wait for the app's first render after goto; assertions unchanged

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
const profile = { id: "u", userId: "u", role: "system_admin", agencyId: null, language: "en" };
async function open(browser, { login, language = "en", width = 1440 } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, locale: language });
  await context.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
  const page = await context.newPage();
  let authed = false;
  await page.route("**/api/**", (route) => {
    const req = route.request(); const { pathname } = new URL(req.url()); const J = (o, status = 200) => route.fulfill({ status, json: o });
    const body = (() => { try { return JSON.parse(req.postData()); } catch { return null; } })();
    if (req.method() !== "GET") calls.push({ method: req.method(), pathname, body });
    if (pathname === "/api/auth/session") return J(authed ? { ...profile, authenticated: true } : { authenticated: false });
    if (pathname === "/api/me") return authed ? J(profile) : J({ error: "UNAUTHENTICATED" }, 401);
    if (pathname === "/api/auth/login") { if (!login.twoFactorRequired) authed = true; return J(login.twoFactorRequired ? login : { token: "t", user: { id: "u", email: "a@example.test", role: "system_admin" } }); }
    if (pathname === "/api/auth/2fa/email/send") return login.sendError ? J({ error: login.sendError }, 429) : J({ ok: true, expiresIn: 600 });
    if (pathname === "/api/auth/2fa/email/verify") { if (body.code === "123456") { authed = true; return J({ token: "t", user: { id: "u", email: "a@example.test", role: "system_admin" } }); } return J({ error: "INVALID_OTP_CODE" }, 401); }
    if (pathname === "/api/auth/2fa/enrol") return login.expired ? J({ error: "INVALID_2FA_CHALLENGE" }, 401) : J({ secret: "JBSWY3DPEHPK3PXP", otpauthUri: "otpauth://totp/BED4BOOK:a@example.test?secret=JBSWY3DPEHPK3PXP&issuer=BED4BOOK" });
    if (pathname === "/api/auth/2fa/verify") {
      if (login.expired) return J({ error: "INVALID_2FA_CHALLENGE" }, 401);
      if (body.code === "654321") { authed = true; return J({ token: "t", tokenType: "Bearer", expiresIn: 28800, ...(login.enrolRequired ? { recoveryCodes: ["aaaa1111bbbb2222cccc3333", "dddd4444eeee5555ffff6666"] } : {}) }); }
      return J({ error: "INVALID_2FA_CODE" }, 401);
    }
    if (pathname === "/api/auth/2fa/recover") { if (body.recoveryCode === "RC-1") { authed = true; return J({ token: "t" }); } return J({ error: "INVALID_RECOVERY_CODE" }, 401); }
    if (pathname === "/api/ai/agents") return J({ configured: false, items: [] });
    return J({ items: [] });
  });
  await gotoReady(page, origin + "/?page=dashboard");
  return page;
}
const signIn = async (page) => {
  await page.getByTestId("login-email").fill("a@example.test"); await page.getByTestId("login-password").fill("long-enough-password-1");
  await page.getByTestId("login-submit").click();
};
const typeCode = async (page, code) => { for (const [i, d] of code.split("").entries()) await page.getByTestId("otp-box-" + i).fill(d); };
const gate = (extra = {}) => ({ twoFactorRequired: true, enrolRequired: false, challenge: "ch1", ...extra });

let browser;
try {
  browser = await chromium.launch();
  // enforce OFF: straight into the app, no second step
  let page = await open(browser, { login: {} });
  await signIn(page);
  await expect(page.locator("#app")).toBeVisible();
  await expect(page.getByTestId("otp-step")).toHaveCount(0);
  await page.close();
  // enforce ON with the e-mail code (owner's choice, server #928): masked address, sent on entry, resend with a countdown, wrong code, then a pasted code logs in
  page = await open(browser, { login: gate({ methods: ["email", "totp"], secondFactor: "email" }) });
  await signIn(page);
  await expect(page.getByTestId("otp-step")).toContainText("a•••@example.test");
  await expect.poll(() => calls.some((c) => c.pathname === "/api/auth/2fa/email/send" && c.body.challenge === "ch1")).toBe(true);
  await expect(page.getByTestId("otp-resend")).toBeDisabled();
  await expect(page.getByTestId("otp-resend")).toContainText("Send again in");
  await typeCode(page, "000000");
  await expect(page.getByTestId("otp-error")).toContainText("wrong or has expired");
  await page.getByTestId("otp-box-0").focus();
  await page.evaluate(() => { const box = document.querySelector('[data-testid="otp-box-0"]'); const dt = new DataTransfer(); dt.setData("text", "123456"); box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); });
  await expect(page.locator("#app")).toBeVisible();
  expect(calls.filter((c) => c.pathname === "/api/auth/2fa/email/verify").pop().body).toEqual({ challenge: "ch1", code: "123456" });
  await page.close();
  // a first-time account: the e-mail code comes first, the authenticator app is the second method (QR enrolment on request)
  page = await open(browser, { login: gate({ enrolRequired: true, methods: ["email", "totp"], secondFactor: "totp" }) });
  await signIn(page);
  await expect(page.getByTestId("otp-step")).toContainText("a•••@example.test");
  await expect(page.getByTestId("otp-use-app")).toHaveCount(0);
  await page.getByTestId("otp-setup-app").click();
  await expect(page.getByTestId("otp-qr")).toBeVisible();
  await page.getByTestId("otp-use-email").click();
  await expect(page.getByTestId("otp-resend")).toBeVisible();
  await page.close();
  // resend too soon: the code was already sent, the countdown runs
  page = await open(browser, { login: gate({ methods: ["email", "totp"], secondFactor: "email", sendError: "OTP_RESEND_TOO_SOON" }) });
  await signIn(page);
  await expect(page.getByTestId("otp-resend")).toContainText("Send again in");
  await page.close();
  // enforce ON, enrolled, a server without the e-mail method (no methods in the login): the app code step as before
  // enforce ON, enrolled: the code step sends the challenge and the code; a wrong code says so and clears the boxes
  page = await open(browser, { login: gate() });
  await signIn(page);
  await expect(page.getByTestId("otp-step")).toContainText("authenticator app");
  await expect(page.getByTestId("otp-box-0")).toHaveAttribute("autocomplete", "one-time-code");
  await expect(page.getByTestId("otp-box-0")).toHaveAttribute("inputmode", "numeric");
  await typeCode(page, "000000");
  await expect(page.getByTestId("otp-error")).toContainText("The code is wrong");
  await expect(page.getByTestId("otp-error")).toHaveAttribute("role", "alert");
  await expect(page.getByTestId("otp-box-0")).toHaveValue("");
  await page.getByTestId("otp-box-0").focus();
  await page.evaluate(() => { const box = document.querySelector('[data-testid="otp-box-0"]'); const dt = new DataTransfer(); dt.setData("text", "654 321"); box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); });
  await expect(page.locator("#app")).toBeVisible();
  expect(calls.filter((c) => c.pathname === "/api/auth/2fa/verify").pop().body).toEqual({ challenge: "ch1", code: "654321" });
  await page.close();
  // recovery code, then back to the password
  page = await open(browser, { login: gate() });
  await signIn(page);
  await page.getByTestId("otp-use-recovery").click();
  await page.getByTestId("otp-recovery-input").fill("BAD");
  await page.getByTestId("otp-recovery-go").click();
  await expect(page.getByTestId("otp-error")).toContainText("not valid or was already used");
  await page.getByTestId("otp-recovery-input").fill("RC-1");
  await page.getByTestId("otp-recovery-go").click();
  await expect(page.locator("#app")).toBeVisible();
  expect(calls.filter((c) => c.pathname === "/api/auth/2fa/recover").pop().body).toEqual({ challenge: "ch1", recoveryCode: "RC-1" });
  await page.close();
  page = await open(browser, { login: gate() });
  await signIn(page);
  await page.getByTestId("otp-back").click();
  await expect(page.getByTestId("login-email")).toBeVisible();
  await page.close();
  // first-time enrolment (enrolRequired): QR, key, confirming code, the recovery codes once, continue
  page = await open(browser, { login: gate({ enrolRequired: true }) });
  await signIn(page);
  await expect(page.getByTestId("otp-qr")).toBeVisible();
  expect(await page.getByTestId("otp-qr").evaluate((c) => c.width > 100 && c.height > 100)).toBe(true);
  await expect(page.getByTestId("otp-secret")).toContainText("JBSW Y3DP EHPK 3PXP");
  expect(calls.find((c) => c.pathname === "/api/auth/2fa/enrol").body).toEqual({ challenge: "ch1" });
  await typeCode(page, "654321");
  await expect(page.getByTestId("otp-recovery-codes")).toContainText("aaaa1111bbbb2222cccc3333");
  await expect(page.locator("#app")).toBeHidden();
  await page.getByTestId("otp-continue").click();
  await expect(page.locator("#app")).toBeVisible();
  await page.close();
  // the challenge expired: back to the password with a message
  page = await open(browser, { login: gate({ expired: true }) });
  await signIn(page);
  await typeCode(page, "123456");
  await expect(page.getByTestId("login-email")).toBeVisible();
  await expect(page.locator("#toast")).toContainText("took too long");
  await page.close();
  // languages and phone width
  for (const language of ["tr", "ar", "ru"]) {
    const p = await open(browser, { login: gate({ enrolRequired: true }), language });
    await signIn(p);
    await expect(p.getByTestId("otp-qr")).toBeVisible();
    await expect(p.getByTestId("otp-step")).not.toContainText(/otp\./);
    await p.close();
  }
  const phone = await open(browser, { login: gate(), width: 390 });
  await signIn(phone);
  await expect(phone.getByTestId("otp-box-5")).toBeVisible();
  expect(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  console.log("ok - 2FA trial: enforce on (code, recovery, enrolment) and enforce off");
} finally { await browser?.close(); server.close(); }
