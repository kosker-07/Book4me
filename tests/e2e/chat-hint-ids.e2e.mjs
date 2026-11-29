// #807 review note: two chat windows of the same agent on one page get different hint ids, each question field points at its own hint.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const origin = "http://chat-hint-ids.test";
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.route("**/*", (route) => { const { pathname } = new URL(route.request().url());
    if (pathname === "/") return route.fulfill({ contentType: "text/html", body: "<!doctype html><title>t</title>" });
    return route.fulfill({ path: fileURLToPath(new URL("../../web" + pathname, import.meta.url)) }); });
  await page.goto(origin + "/");
  const r = await page.evaluate(async () => { const { ownerAssistantWidget } = await import("/owner-assistant.js");
    for (let i = 0; i < 2; i++) { const box = document.createElement("div"); document.body.append(box); ownerAssistantWidget({ parent: box, api: async () => ({}), errText: String }); }
    const hints = [...document.querySelectorAll(".ai-chat-hint")].map((h) => h.id);
    const described = [...document.querySelectorAll("[aria-describedby^='ai-chat-hint-']")].map((q) => q.getAttribute("aria-describedby"));
    return { hints, described }; });
  assert.equal(r.hints.length, 2); assert.notEqual(r.hints[0], r.hints[1], "unique hint ids: " + r.hints.join(", "));
  assert.deepEqual(r.described, r.hints, "each question points at its own hint");
  console.log("ok - chat hint ids are unique per window");
} finally { await browser.close(); }
