// Account -> Security (#891, S1.12 / S1-122): an operator or DMC account switches the authenticator app on itself with the base TOTP routes only
// (POST /api/auth/2fa/challenge -> enrol -> verify -> recovery codes once). Already on: said, no route called beyond the challenge. Other roles: no card.
// A server without the route: "not available". API mocked; 4 languages; 390 px.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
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

async function open(browser, { role = "system_admin", enrolRequired = true, missing = false, challengeBody = null, enrolExpired = false, language = "en", width = 1440 } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, locale: language });
  await context.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
  const page = await context.newPage(); const calls = [];
  const profile = { id: "u", userId: "u", role, agencyId: role === "system_admin" || role === "back_office" ? null : "a1", language, email: "a@example.test" };
  await page.route("**/api/**", (route) => {
    const req = route.request(); const { pathname } = new URL(req.url()); const J = (o, status = 200) => route.fulfill({ status, json: o });
    const body = (() => { try { return JSON.parse(req.postData()); } catch { return null; } })();
    if (req.method() !== "GET") calls.push({ pathname, body });
    if (pathname === "/api/auth/session") return J({ ...profile, authenticated: true });
    if (pathname === "/api/me") return J(profile);
    if (pathname === "/api/auth/2fa/challenge") return missing ? J({ error: "NOT_FOUND" }, 404) : J(challengeBody ?? { challenge: "ch-acc", enrolRequired });
    if (pathname === "/api/auth/2fa/enrol") return enrolExpired ? J({ error: "INVALID_2FA_CHALLENGE" }, 401) : J({ secret: "JBSWY3DPEHPK3PXP", otpauthUri: "otpauth://totp/BED4BOOK:a@example.test?secret=JBSWY3DPEHPK3PXP&issuer=BED4BOOK" });
    if (pathname === "/api/auth/2fa/verify") return body?.code === "654321" ? J({ token: "t2", tokenType: "Bearer", expiresIn: 28800, recoveryCodes: ["aaaa1111bbbb2222cccc3333", "dddd4444eeee5555ffff6666"] }) : J({ error: "INVALID_2FA_CODE" }, 401);
    return J({ items: [] });
  });
  await gotoReady(page, origin + "/?page=account"); await page.locator("#view").waitFor();
  return { page, calls, context };
}
const typeCode = async (page, code) => { for (const [i, d] of code.split("").entries()) await page.getByTestId("otp-box-" + i).fill(d); };

const browser = await chromium.launch();
try {
  // 1. system_admin, not enrolled: challenge -> QR + key -> wrong code said -> right code -> recovery codes once -> "now on"
  let { page, calls, context } = await open(browser);
  await page.getByTestId("otp-setup").click();
  await expect(page.getByTestId("otp-secret")).toContainText("JBSW Y3DP EHPK 3PXP");
  await expect(page.getByTestId("otp-back")).toHaveText("Cancel the setup");
  await typeCode(page, "111111"); await expect(page.getByTestId("otp-error")).toHaveText("The code is wrong. Check it and try again."); // #1592 review 3: the INVALID_2FA_CODE text itself
  await typeCode(page, "654321");
  await expect(page.getByTestId("otp-recovery-codes")).toContainText("aaaa1111bbbb2222cccc3333");
  await page.getByTestId("otp-continue").click();
  await expect(page.getByTestId("otp-security-note")).toContainText("now on");
  assert.deepEqual(calls.filter((c) => c.pathname.startsWith("/api/auth/2fa/")).map((c) => c.pathname),
    ["/api/auth/2fa/challenge", "/api/auth/2fa/enrol", "/api/auth/2fa/verify", "/api/auth/2fa/verify"]);
  assert.equal(calls.find((c) => c.pathname === "/api/auth/2fa/enrol").body.challenge, "ch-acc");
  await context.close();
  // 2. cancel the setup: back to the start button, nothing more sent
  ({ page, calls, context } = await open(browser, { role: "master_agency" }));
  await page.getByTestId("otp-setup").click(); await page.getByTestId("otp-back").click();
  await expect(page.getByTestId("otp-setup")).toBeVisible(); await expect(page.getByTestId("otp-security-note")).toHaveCount(0); // plain Cancel stays silent
  assert.equal(calls.filter((c) => c.pathname === "/api/auth/2fa/verify").length, 0);
  await context.close();
  // 3. already on (back_office): said, no enrolment
  ({ page, calls, context } = await open(browser, { role: "back_office", enrolRequired: false }));
  await page.getByTestId("otp-setup").click();
  await expect(page.getByTestId("otp-security-note")).toContainText("already on");
  assert.equal(calls.filter((c) => c.pathname === "/api/auth/2fa/enrol").length, 0);
  await context.close();
  // 3b. #1592 review 1: a 200 without a challenge / enrolRequired never claims "already on": the generic error and the button back
  for (const challengeBody of [{}, { challenge: "ch-acc" }, { enrolRequired: false }]) {
    ({ page, context } = await open(browser, { challengeBody }));
    await page.getByTestId("otp-setup").click();
    await expect(page.getByTestId("otp-security-note")).toHaveText("That did not work. Try again."); await expect(page.getByTestId("otp-security")).not.toContainText("already on");
    await expect(page.getByTestId("otp-setup")).toBeVisible();
    await context.close();
  }
  // 3c. #1592 review 2: the challenge expires during the set-up: said, the button comes back
  ({ page, context } = await open(browser, { enrolExpired: true }));
  await page.getByTestId("otp-setup").click();
  await expect(page.getByTestId("otp-security-note")).toHaveText("The set-up took too long and was stopped. Start it again.");
  await expect(page.getByTestId("otp-setup")).toBeVisible();
  await context.close();
  // 4. a server without the route: not available, no raw error
  ({ page, context } = await open(browser, { missing: true }));
  await page.getByTestId("otp-setup").click();
  await expect(page.getByTestId("otp-security-note")).toContainText("not available");
  await context.close();
  // 5. a sub-agency has no card (the server does not ask it for a second factor)
  ({ page, context } = await open(browser, { role: "sub_agency" }));
  await expect(page.locator("#view")).not.toContainText("Two-step sign-in"); await expect(page.getByTestId("otp-security")).toHaveCount(0);
  await context.close();
  // 6. languages and phone width: no raw keys, no sideways scroll
  for (const [language, width] of [["tr", 1440], ["ar", 1440], ["ru", 1440], ["en", 390]]) {
    ({ page, context } = await open(browser, { language, width }));
    await expect(page.getByTestId("otp-security")).toBeVisible(); await expect(page.getByTestId("otp-security")).not.toContainText(/otp\.[a-z]/);
    await page.getByTestId("otp-setup").click(); await expect(page.getByTestId("otp-secret")).toBeVisible(); await expect(page.getByTestId("otp-security")).not.toContainText(/otp\.[a-z]/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), language + " " + width + ": no sideways scroll");
    await context.close();
  }
  console.log("ok - Account -> Security: authenticator set-up on base routes (challenge, enrol, verify, recovery codes once), cancel, already on, no route, no card for sub-agency, 4 languages, 390 px");
} finally { await browser.close(); server.close(); }
