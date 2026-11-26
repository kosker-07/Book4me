// UI-OTP-1 (#891, spec S1.12): login second step (app code / e-mail code), 6-box input, resend countdown, error states, recovery code, Account -> Security.
// API mocked with the shapes of feature/otp-1-email and the TOTP routes.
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

const calls = [];
const profile = { id: "u", userId: "u", role: "system_admin", agencyId: null, language: "en", departments: [], modules: [] };
async function open(browser, { login, language = "en", width = 1440, signedIn = false } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, locale: language });
  await context.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
  const page = await context.newPage();
  let authed = signedIn;
  await page.route("**/api/**", (route) => {
    const req = route.request(); const { pathname } = new URL(req.url()); const J = (o, status = 200) => route.fulfill({ status, json: o });
    const body = (() => { try { return JSON.parse(req.postData()); } catch { return null; } })();
    if (req.method() !== "GET") calls.push({ method: req.method(), pathname, body });
    if (pathname === "/api/auth/session") return J(authed ? { ...profile, authenticated: true } : { authenticated: false });
    if (pathname === "/api/me") return authed ? J(profile) : J({ error: "UNAUTHENTICATED" }, 401);
    if (pathname === "/api/auth/login") { if (!login.twoFactorRequired) authed = true; return J(login); }
    if (pathname === "/api/auth/2fa/email/send") return login.sendError ? J({ error: login.sendError }, 429) : J({ ok: true, expiresIn: 600 });
    if (pathname === "/api/auth/2fa/email/verify") {
      if (login.expired) return J({ error: "INVALID_2FA_CHALLENGE" }, 401);
      if (body.code === "123456") { authed = true; return J({ token: "t", user: { id: "u", email: "a@example.test", role: "system_admin" } }); }
      return J({ error: "INVALID_OTP_CODE" }, 401);
    }
    if (pathname === "/api/auth/2fa/verify") { if (body.code === "654321") { authed = true; return J({ token: "t" }); } return J({ error: "INVALID_2FA_CODE" }, 401); }
    if (pathname === "/api/auth/2fa/recover") { if (body.recoveryCode === "RC-1") { authed = true; return J({ token: "t" }); } return J({ error: "INVALID_RECOVERY_CODE" }, 401); }
    if (pathname === "/api/auth/2fa/challenge") return J({ challenge: "c0", enrolRequired: false });
    if (pathname === "/api/auth/2fa/email/challenge") return J({ challenge: "c1", methods: ["email", "totp"], secondFactor: "email" });
    if (pathname === "/api/auth/2fa/method") return J({ ok: true, secondFactor: body.method });
    if (pathname === "/api/ai/agents") return J({ configured: false, items: [] });
    if (pathname === "/api/announcements") return J({ items: [] });
    return J({ items: [] });
  });
  await page.goto(origin + "/?page=" + (signedIn ? "account" : "dashboard"));
  return page;
}
const signIn = async (page) => {
  await page.getByTestId("login-email").fill("a@example.test"); await page.getByTestId("login-password").fill("long-enough-password-1");
  await page.getByTestId("login-submit").click();
};
const twoFactor = (extra = {}) => ({ twoFactorRequired: true, enrolRequired: false, methods: ["email", "totp"], secondFactor: "email", challenge: "ch1", ...extra });

let browser;
try {
  browser = await chromium.launch();
  // 1. e-mail code: masked address, code sent on entry, resend disabled with a countdown, a pasted code verifies on its own
  let page = await open(browser, { login: twoFactor() });
  await signIn(page);
  await expect(page.getByTestId("otp-step")).toContainText("a•••@example.test");
  await expect.poll(() => calls.some((c) => c.pathname === "/api/auth/2fa/email/send" && c.body.challenge === "ch1")).toBe(true);
  await expect(page.getByTestId("otp-resend")).toBeDisabled();
  await expect(page.getByTestId("otp-resend")).toContainText("Send again in");
  await expect(page.getByTestId("otp-box-0")).toHaveAttribute("autocomplete", "one-time-code");
  await expect(page.getByTestId("otp-box-0")).toHaveAttribute("inputmode", "numeric");
  await page.getByTestId("otp-box-0").focus();
  await page.evaluate(() => { const box = document.querySelector('[data-testid="otp-box-0"]'); const dt = new DataTransfer(); dt.setData("text", "123456"); box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); });
  await expect(page.locator("#app")).toBeVisible();
  expect(calls.find((c) => c.pathname === "/api/auth/2fa/email/verify").body).toEqual({ challenge: "ch1", code: "123456" });
  await page.close();
  // 2. wrong code: an alert says what is wrong, the boxes are cleared
  page = await open(browser, { login: twoFactor() });
  await signIn(page);
  for (const [i, d] of "000000".split("").entries()) await page.getByTestId("otp-box-" + i).fill(d);
  await expect(page.getByTestId("otp-error")).toContainText("wrong or has expired");
  await expect(page.getByTestId("otp-error")).toHaveAttribute("role", "alert");
  await expect(page.getByTestId("otp-box-0")).toHaveValue("");
  // 3. back to the password
  await page.getByTestId("otp-back").click();
  await expect(page.getByTestId("login-email")).toBeVisible();
  await page.close();
  // 4. app code first; switch to e-mail; recovery code
  page = await open(browser, { login: twoFactor({ secondFactor: "totp", methods: ["totp", "email"] }) });
  await signIn(page);
  await expect(page.getByTestId("otp-step")).toContainText("authenticator app");
  await expect(page.getByTestId("otp-use-email")).toBeVisible();
  await page.getByTestId("otp-use-recovery").click();
  await page.getByTestId("otp-recovery-input").fill("BAD");
  await page.getByTestId("otp-recovery-go").click();
  await expect(page.getByTestId("otp-error")).toContainText("not valid or was already used");
  await page.getByTestId("otp-recovery-input").fill("RC-1");
  await page.getByTestId("otp-recovery-go").click();
  await expect(page.locator("#app")).toBeVisible();
  await page.close();
  // 5. no app code set up: the e-mail code is used, no way to the app or recovery
  page = await open(browser, { login: twoFactor({ enrolRequired: true, secondFactor: "totp" }) });
  await signIn(page);
  await expect(page.getByTestId("otp-notice")).toContainText("No app code is set up");
  await expect(page.getByTestId("otp-use-app")).toHaveCount(0);
  await expect(page.getByTestId("otp-use-recovery")).toHaveCount(0);
  await page.close();
  // 6. the challenge expired: back to the password with a message
  page = await open(browser, { login: twoFactor({ expired: true }) });
  await signIn(page);
  for (const [i, d] of "123456".split("").entries()) await page.getByTestId("otp-box-" + i).fill(d);
  await expect(page.getByTestId("login-email")).toBeVisible();
  await expect(page.locator("#toast")).toContainText("took too long");
  await page.close();
  // 7. too soon to resend: the code was already sent, the countdown runs
  page = await open(browser, { login: twoFactor({ sendError: "OTP_RESEND_TOO_SOON" }) });
  await signIn(page);
  await expect(page.getByTestId("otp-resend")).toContainText("Send again in");
  await page.close();
  // 8. Account -> Security: confirm the current factor, then switch the method
  page = await open(browser, { login: {}, signedIn: true });
  await expect(page.getByTestId("otp-security")).toBeVisible();
  await page.getByTestId("otp-change").click();
  await expect(page.getByTestId("otp-security")).toContainText("E-mail code");
  await page.getByTestId("otp-method").selectOption("totp");
  for (const [i, d] of "123456".split("").entries()) await page.getByTestId("otp-security").getByTestId("otp-box-" + i).fill(d);
  await expect(page.getByTestId("otp-security")).toContainText("The sign-in now asks for: App code");
  expect(calls.find((c) => c.method === "PUT" && c.pathname === "/api/auth/2fa/method").body).toEqual({ challenge: "c1", method: "totp", code: "123456" });
  await page.close();
  // 9. Turkish, Arabic, Russian: no raw keys; 390 px: the six boxes fit
  for (const language of ["tr", "ar", "ru"]) {
    const p = await open(browser, { login: twoFactor(), language });
    await signIn(p);
    await expect(p.getByTestId("otp-step")).not.toContainText(/otp\./);
    await p.close();
  }
  const phone = await open(browser, { login: twoFactor(), width: 390 });
  await signIn(phone);
  await expect(phone.getByTestId("otp-box-5")).toBeVisible();
  expect(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  console.log("ok - login second step, recovery code, security method switch");
} finally { await browser?.close(); server.close(); }
