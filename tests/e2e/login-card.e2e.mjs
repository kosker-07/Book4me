// #912 (login page part): remember me (e-mail only), forgot password (who resets it), "no account? apply" link. API mocked.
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
const profile = { id: "u", userId: "u", role: "system_admin", agencyId: null, language: "en" };
async function newPage(context) {
  const page = await context.newPage(); let authed = false;
  await page.route("**/api/**", (route) => {
    const { pathname } = new URL(route.request().url()); const J = (o, s = 200) => route.fulfill({ status: s, json: o });
    if (pathname === "/api/auth/session") return J(authed ? { ...profile, authenticated: true } : { authenticated: false });
    if (pathname === "/api/me") return authed ? J(profile) : J({ error: "x" }, 401);
    if (pathname === "/api/auth/login") { authed = true; return J({ token: "t", user: { id: "u", email: "a@example.test", role: "system_admin" } }); }
    return J({ items: [] });
  });
  await page.goto(origin + "/");
  return page;
}
let browser;
try {
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US" });
  await context.addInitScript(() => { try { localStorage.setItem("bed4book.language", "en"); localStorage.setItem("b4b-lang", "en"); } catch {} });
  // the card: remember me, forgot password, the apply link to the commercial site
  let page = await newPage(context);
  await expect(page.getByTestId("login-remember")).toBeVisible();
  await expect(page.getByTestId("login-forgot")).toBeVisible();
  await expect(page.getByTestId("login-apply")).toHaveAttribute("href", "https://bed4book.com/#apply");
  await expect(page.getByTestId("login-forgot-help")).toBeHidden();
  await page.getByTestId("login-forgot").click();
  await expect(page.getByTestId("login-forgot-help")).toContainText("reset by your administrator");
  await expect(page.getByTestId("login-forgot")).toHaveAttribute("aria-expanded", "true");
  await page.getByTestId("login-forgot").click();
  await expect(page.getByTestId("login-forgot-help")).toBeHidden();
  // remember me keeps the e-mail only
  await page.getByTestId("login-email").fill("a@example.test"); await page.getByTestId("login-password").fill("long-enough-password-1");
  await page.getByTestId("login-remember").check(); await page.getByTestId("login-submit").click();
  await expect(page.locator("#app")).toBeVisible();
  const stored = await page.evaluate(() => JSON.stringify(Object.entries(localStorage)));
  expect(stored).toContain("a@example.test"); expect(stored).not.toContain("long-enough-password-1");
  await page.close();
  page = await newPage(context); // a new visit: the e-mail is back, the box is ticked, the password is empty
  await expect(page.getByTestId("login-email")).toHaveValue("a@example.test");
  await expect(page.getByTestId("login-remember")).toBeChecked();
  await expect(page.getByTestId("login-password")).toHaveValue("");
  await page.getByTestId("login-password").fill("long-enough-password-1"); await page.getByTestId("login-remember").uncheck(); await page.getByTestId("login-submit").click();
  await expect(page.locator("#app")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("b4b-remember-email"))).toBeNull(); // unticked: forgotten
  await page.close(); await context.close();
  // four languages and the phone
  for (const [language, width] of [["tr", 1440], ["ar", 1440], ["ru", 1440], ["en", 390]]) {
    const ctx = await browser.newContext({ viewport: { width, height: 844 }, locale: language });
    await ctx.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
    const p = await newPage(ctx);
    await expect(p.locator("#login")).not.toContainText(/login\./);
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), language + " " + width).toBe(true);
    await ctx.close();
  }
  console.log("ok - login card: remember me, forgot password, apply link");
} finally { await browser?.close(); server.close(); }
