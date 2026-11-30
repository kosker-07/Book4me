// CI-WEB-FLAKE-1 (#1595): one shared "the app is ready" wait after the first page.goto (and after a reload), so a test's first assertion (5 s)
// measures the screen, not the app's start-up on a busy runner. Ready = the app's own first render is done:
//   expect "app"   : the signed-in shell is shown with something drawn in #view (a signed-in fixture never passes on the sign-in screen),
//   expect "login" : the sign-in screen is shown,
//   expect "any"   : either (default).
// Nothing in web/ changes; no assertion changes; Playwright's default 30 s wait applies to this start-up only.
// When the app is not ready, the failure says what the page showed (URL, shell classes, page errors, failed requests), so a CI red is a finding,
// not "element not visible". READY_LOG=1 prints the start-up time of every call (the measurement step uses it).
const READY = (want) => {
  const shown = (el) => !!el && !el.hidden && !el.classList.contains("hidden") && el.getClientRects().length > 0;
  const app = document.getElementById("app"), view = document.getElementById("view"), login = document.getElementById("login");
  const inApp = shown(app) && !!view && view.childElementCount > 0, atLogin = shown(login);
  return want === "app" ? inApp : want === "login" ? atLogin : inApp || atLogin;
};

async function waitReady(page, what, navigate, { expect = "any", timeout = 30000 } = {}) {
  const errors = [], failed = [];
  const onError = (e) => errors.push(String(e?.message ?? e).slice(0, 200));
  const onFailed = (r) => failed.push(r.url().replace(/^https?:\/\/[^/]+/, "") + " " + (r.failure()?.errorText ?? ""));
  page.on("pageerror", onError); page.on("requestfailed", onFailed);
  const t0 = Date.now();
  try {
    await navigate();
    await page.waitForFunction(READY, expect, { timeout });
    if (process.env.READY_LOG) console.log(`ready (${expect}) ${Date.now() - t0} ms ${what}`);
  } catch (e) {
    const state = await page.evaluate(() => ({
      url: location.pathname + location.search, title: document.title,
      app: document.getElementById("app")?.className, login: document.getElementById("login")?.className,
      view: (document.getElementById("view")?.innerText ?? "").slice(0, 120), body: document.body?.className,
    })).catch(() => ({}));
    e.message += `\n[${what}] not ready (expect ${expect}) after ${Date.now() - t0} ms: ${JSON.stringify(state)}` +
      `\n[${what}] page errors: ${JSON.stringify(errors.slice(0, 5))}\n[${what}] failed requests: ${JSON.stringify(failed.slice(0, 8))}`;
    throw e;
  } finally { page.off("pageerror", onError); page.off("requestfailed", onFailed); }
}

export const gotoReady = (page, url, options) => waitReady(page, "gotoReady " + url.replace(/^https?:\/\/[^/]+/, ""), () => page.goto(url), options);
// the same wait and the same report after a reload (the user menu test reloads to check that the language is kept)
export const reloadReady = (page, options) => waitReady(page, "reloadReady", () => page.reload(), options);
