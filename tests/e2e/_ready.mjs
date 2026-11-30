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

// #1595 next step (lead yes, 30 Nov 00:56Z): after a ready page, keep a small picture of what the screen shows (#view's first 200 chars, the
// visible headings, the API calls still pending), refreshed every second while the page lives. When the test then fails (the process exits
// with a non-zero code), the last picture of every watched page is printed, so a red says what the screen showed. Read-only: no assertion,
// no timeout and no flow of the test changes; it never makes a test pass or fail.
const watched = new Map(); // page -> { what, shot }
let exitHook = false;
function watch(page, what) {
  const pending = new Set();
  const short = (u) => u.replace(/^https?:\/\/[^/]+/, "");
  const onReq = (r) => { if (short(r.url()).startsWith("/api/")) pending.add(r); };
  const done = (r) => pending.delete(r);
  page.on("request", onReq); page.on("requestfinished", done); page.on("requestfailed", done);
  const entry = { what, shot: null };
  watched.set(page, entry);
  const tick = async () => {
    while (!page.isClosed()) {
      try {
        const s = await page.evaluate(() => ({
          url: location.pathname + location.search,
          view: (document.getElementById("view")?.innerText ?? "").replace(/\s+/g, " ").slice(0, 200),
          headings: [...document.querySelectorAll("h1, h2, [role=tablist], [role=tab]")].filter((e) => e.getClientRects().length).map((e) => (e.getAttribute("role") ? "[" + e.getAttribute("role") + "] " : "") + e.textContent.trim().slice(0, 40)).slice(0, 8),
        }));
        entry.shot = { ...s, pendingApi: [...pending].map((r) => short(r.url())).slice(0, 8), at: new Date().toISOString().slice(11, 19) };
      } catch { /* navigation in flight or page closing: keep the last picture */ }
      await new Promise((r) => setTimeout(r, 1000));
    }
    page.off("request", onReq); page.off("requestfinished", done); page.off("requestfailed", done);
  };
  tick();
  if (!exitHook) {
    exitHook = true;
    process.on("exit", (code) => {
      if (!code) return;
      for (const { what: w, shot } of watched.values()) if (shot) console.error(`[screen after ${w}] at ${shot.at}: ${JSON.stringify(shot)}`);
    });
  }
}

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
    watch(page, what);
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
