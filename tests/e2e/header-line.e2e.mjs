// #1589 item 6 (owner 29 Nov 22:15 TRT, S1-240 one header): the app's top line is the SAME line as the live www.bed4book.com header:
// the site's header-waves.svg (byte-identical file), painted the same way (bottom, 100 % x 100 % of the bar) with the same 1 px bottom border;
// no extra glowing bar (the old canvas ribbons). Compared with the corporate site in this repo (its header-waves.svg = the live file, checked
// 29 Nov 23:40 TRT). App: login page and a signed-in page, 1440 and 390.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const repo = new URL("../../", import.meta.url);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2" };
const server = createServer(async (request, response) => {
  let { pathname } = new URL(request.url, "http://localhost");
  if (pathname.startsWith("/api/")) { response.setHeader("Content-Type", "application/json");
    if (pathname === "/api/auth/session" || pathname === "/api/me") return response.end(request.headers.cookie?.includes("in=1") ? JSON.stringify({ authenticated: true, id: "u", userId: "u", role: "system_admin", language: "en" }) : (response.statusCode = 401, "{}"));
    return response.end('{"items":[]}'); }
  const root = pathname.startsWith("/site/") ? new URL("corporate-site/", repo) : new URL("web/", repo);
  if (pathname.startsWith("/site/")) pathname = pathname.slice(5);
  try { const file = new URL(pathname === "/" ? "index.html" : pathname.slice(1), root); if (!file.href.startsWith(root.href)) throw new Error("x");
    response.setHeader("Content-Type", types[file.pathname.slice(file.pathname.lastIndexOf("."))] ?? "application/octet-stream"); response.end(await readFile(file)); }
  catch { response.writeHead(404).end(); }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = "http://127.0.0.1:" + server.address().port;

const site = await readFile(new URL("corporate-site/header-waves.svg", repo), "utf8");
let app = ""; try { app = await readFile(new URL("web/assets/header-waves.svg", repo), "utf8"); } catch {}
assert.equal(app, site, "web/assets/header-waves.svg is the site's (live) header-waves.svg, byte for byte");

const line = () => {
  const h = document.querySelector("header"); const cs = getComputedStyle(h); const layers = cs.backgroundImage.split(/,(?![^(]*\))/).map((s) => s.trim());
  const i = layers.findIndex((l) => /header-waves\.svg/.test(l));
  const pick = (v) => (i < 0 ? "" : v.split(",").map((s) => s.trim())[i] ?? "");
  return { has: i >= 0, size: pick(cs.backgroundSize), pos: pick(cs.backgroundPosition), border: cs.borderBottomWidth + " " + cs.borderBottomStyle + " " + cs.borderBottomColor,
    canvas: [...document.querySelectorAll("header canvas")].filter((c) => c.getBoundingClientRect().height > 0).length,
    // S1-372 (#1591 review 1): the line's band starts at 60/108 of the bar (stroke + glow); every visible control and the logo box end above it
    into: (() => { const H = h.getBoundingClientRect(), band = H.top + H.height * 60 / 108; return [...h.querySelectorAll("button, select, input, .logo-link")].filter((e) => e.checkVisibility() && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().bottom > band + 1).map((e) => (e.id || e.className.split(" ")[0]) + "@" + Math.round(e.getBoundingClientRect().bottom) + ">" + Math.round(band)); })() };
};
const browser = await chromium.launch();
const failures = [];
try {
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const ctx = await browser.newContext({ viewport: { width, height } });
    const s = await ctx.newPage(); await s.goto(origin + "/site/"); await s.waitForTimeout(400); const ref = await s.evaluate(line);
    assert.ok(ref.has, "the site header paints header-waves.svg (" + width + ")");
    for (const [label, cookie] of [["login", ""], ["signed in", "in=1"]]) {
      if (cookie) await ctx.addCookies([{ name: "in", value: "1", url: origin }]);
      const p = await ctx.newPage(); await p.goto(origin + "/" + (cookie ? "?page=dashboard" : "")); await p.waitForTimeout(600);
      const m = await p.evaluate(line);
      for (const k of ["has", "size", "pos", "border"]) if (m[k] !== ref[k]) failures.push(`${width} ${label}: line ${k} ${JSON.stringify(m[k])} vs site ${JSON.stringify(ref[k])}`);
      if (m.canvas) failures.push(`${width} ${label}: an extra drawn line (canvas) in the header`);
      if (m.into.length) failures.push(`${width} ${label}: reaches into the line's band: ${m.into.join(", ")}`);
      await p.close();
    }
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
assert.deepEqual(failures, [], "app top line = live site line");
console.log("ok - app top line = the live site's header-waves.svg line (same file, bottom 100% x 100%, same border), no extra bar, nothing in its band (S1-372); login + app, 1440 + 390");
