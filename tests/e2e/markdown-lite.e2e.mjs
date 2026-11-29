// #807 REJ-FIX: renderMarkdown never hangs. A line that is only "#", "## " or "###   " used to stop the outer loop from advancing (the heading needs
// text, the paragraph refused a "#" line) and froze the tab on an ATLAS answer. Each case must return quickly; normal markdown still renders.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const origin = "http://markdown-lite.test";
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.route("**/*", (route) => { const { pathname } = new URL(route.request().url());
    if (pathname === "/") return route.fulfill({ contentType: "text/html", body: "<!doctype html><title>t</title>" });
    return route.fulfill({ path: fileURLToPath(new URL("../../web" + pathname, import.meta.url)) }); });
  await page.goto(origin + "/");
  const run = (md) => Promise.race([
    page.evaluate(async (text) => { const { renderMarkdown } = await import("/markdown-lite.js"); const box = document.createElement("div"); box.append(renderMarkdown(text)); return box.innerHTML; }, md),
    new Promise((_, reject) => setTimeout(() => reject(new Error("renderMarkdown hung on " + JSON.stringify(md))), 5000)),
  ]);
  for (const md of ["## ", "#", "###   ", "text\n## \nmore", "## \n## \n", "######"]) assert.equal(typeof await run(md), "string", JSON.stringify(md));
  const html = await run("## Title\n\nSome **bold** text\n- one\n- two\n\n| a | b |\n|---|---|\n| 1 | 2 |");
  assert.match(html, /<h3>Title<\/h3>/); assert.match(html, /<strong>bold<\/strong>/); assert.match(html, /<li>one<\/li>/); assert.match(html, /<td>2<\/td>/);
  assert.doesNotMatch(await run("text\n## \nmore"), /##/, "an empty heading is skipped, not printed");
  // #807 REJ-FIX: the ATLAS button's accessible name has no "4" in the page source either
  const indexHtml = await (await import("node:fs/promises")).readFile(fileURLToPath(new URL("../../web/index.html", import.meta.url)), "utf8");
  const atlasTag = (indexHtml.match(/<[^>]*id="aiAssistBtn"[^>]*>/) ?? [""])[0];
  assert.match(atlasTag, /aria-label="ATLAS"/, atlasTag); assert.doesNotMatch(indexHtml, /aria-label="4ATLAS"/);
  console.log("ok - renderMarkdown: empty headings never hang; headings, bold, lists and tables still render");
} finally {
  await browser.close();
}
