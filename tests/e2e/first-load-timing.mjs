// CI-WEB-FLAKE-1 (#1595) measurement, not a test of the UI: prints how long the app's first load takes on the runner (10 opens of the search page,
// mocked API, same page as search-tabs.e2e). Fails only when the app never becomes ready.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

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


import { performance } from "node:perf_hooks";
import { gotoReady } from "./_ready.mjs";
const browser = await chromium.launch(); const rows = [];
try {
  for (let k = 0; k < 10; k++) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.route("**/api/**", (route) => { const { pathname } = new URL(route.request().url()); const profile = { id: "u", userId: "u", role: "sub_agency", agencyId: "a1", language: "en" };
      if (pathname === "/api/auth/session") return route.fulfill({ json: { ...profile, authenticated: true } }); if (pathname === "/api/me") return route.fulfill({ json: profile });
      if (pathname === "/api/ai/agents") return route.fulfill({ status: 404, json: {} }); return route.fulfill({ json: { items: [] } }); });
    // first navigation: until the page's load event; second navigation (same page, now cached): until the app's own ready signal
    const t0 = performance.now(); await page.goto(origin + "/?page=search"); const tLoad = performance.now();
    await gotoReady(page, origin + "/?page=search", { expect: "app" }); const tApp = performance.now();
    await page.getByRole("tablist").waitFor({ state: "visible", timeout: 60000 }); const tTabs = performance.now();
    rows.push([Math.round(tLoad - t0), Math.round(tApp - tLoad), Math.round(tTabs - tApp), Math.round(tTabs - t0)]); await page.close();
  }
} finally { await browser.close(); server?.close?.(); }
const col = (i) => rows.map((r) => r[i]).sort((a, b) => a - b);
console.log("CI-WEB-FLAKE-1 first-load timing on this runner, 10 opens of ?page=search (1st goto to load event / 2nd goto to app ready / app ready to tab list / total ms):", rows.map((r) => r.join("/")).join("  "));
for (const [i, n] of [[0, "1st goto to load event"], [1, "2nd goto to app ready"], [2, "app ready to tab list"], [3, "total"]]) { const c = col(i); console.log(n, "median", c[5], "max", c[9]); }
