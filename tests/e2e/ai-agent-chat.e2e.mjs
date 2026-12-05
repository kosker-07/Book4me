// #723 AI agents: eight named icons (no "4" in visible names), real chat on POST /api/ai/assistant/ask with sending / answer / error states,
// Enter sends, Shift+Enter adds a line, IME composition never sends, a long answer keeps the input visible. API mocked.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { expect } from "playwright/test";
import { gotoReady } from "./_ready.mjs"; // CI-WEB-FLAKE-1 (#1595): wait for the app's first render after goto; assertions unchanged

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
const NAMES = ["ATLAS", "GUARD", "YIELD", "DESK", "LEDGER", "LINK", "SCOUT", "CARE"];

async function open(browser, { language = "en", width = 1440, height = 900, ask }) {
  const page = await browser.newPage({ viewport: { width, height }, locale: language });
  const profile = { id: "u", userId: "u", role: "system_admin", agencyId: null, language };
  const asks = [];
  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/ai/agents") return route.fulfill({ json: { configured: true, items: [{ id: "owner-assistant", enabled: true }] } });
    if (pathname === "/api/auth/session") return route.fulfill({ json: { ...profile, authenticated: true } });
    if (pathname === "/api/me") return route.fulfill({ json: profile });
    if (pathname === "/api/ai/assistant/ask") { asks.push(route.request().postDataJSON()); return ask(route, asks.length); }
    return route.fulfill({ json: { items: [] } });
  });
  const [session, agents] = await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === "/api/auth/session"),
    page.waitForResponse(response => new URL(response.url()).pathname === "/api/ai/agents"),
    gotoReady(page, origin + "/?page=agencies", { expect: "app" }),
  ]);
  expect(session.ok()).toBe(true);
  expect((await session.json()).authenticated).toBe(true);
  expect(agents.ok()).toBe(true);
  const capability = await agents.json();
  expect(capability.configured).toBe(true);
  expect(capability.items).toEqual(expect.arrayContaining([expect.objectContaining({ id: "owner-assistant", enabled: true })]));
  const drawer = page.locator("#header-atlas-drawer");
  if (!(await drawer.isVisible())) await page.locator("#aiAssistBtn").click();
  await expect(drawer).toBeVisible();
  return { page, drawer, asks, box: drawer.getByRole("textbox") };
}

let browser;
try {
  browser = await chromium.launch();

  // eight icons: names without a "4", one design language, one distinct glyph each
  {
    const page = await browser.newPage();
    await page.route("**/*", async (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname === "/") return route.fulfill({ contentType: "text/html", body: "<body></body>" });
      try { return route.fulfill({ body: await readFile(new URL(pathname.slice(1), webRoot)), contentType: types[pathname.slice(pathname.lastIndexOf("."))] ?? "application/octet-stream" }); } catch { return route.fulfill({ status: 404, body: "" }); }
    });
    await page.goto(origin + "/");
    const icons = await page.evaluate(async () => {
      const { agents, agentIcon } = await import("/ai-agent-icons.js");
      return agents.map((a) => { const holder = document.createElement("div"); holder.innerHTML = agentIcon(a); const svg = holder.firstElementChild;
        return { name: a.name, written: svg.querySelector("text")?.textContent, glyphs: svg.querySelector("g[stroke]")?.innerHTML ?? "image", frame: !!svg.querySelector(".ai-agent-glass") }; });
    });
    expect(icons.map((i) => i.name)).toEqual(NAMES);
    for (const icon of icons) { expect(icon.written, "name is written on the icon").toBe(icon.name); expect(icon.written.startsWith("4")).toBe(false); expect(icon.frame).toBe(true); }
    expect(new Set(icons.map((i) => i.glyphs)).size, "eight different glyphs").toBe(8);
    await page.close();
  }

  // Browser uses the explicit server challenge, never sends consent implicitly and asks no more once server returns a result.
  for (const [language, label, width] of [["tr","Onayla",1280],["en","Approve",1280],["ar","موافقة",390],["ru","Подтвердить",390]]) {
    const id="11111111-1111-4111-8111-111111111111";
    const {page,drawer,box,asks}=await open(browser,{language,width,ask:(route,n)=>route.fulfill({json:n===1
      ? {status:"consent_required",consentId:id}
      : {status:"done",answer:n===2?"Synthetic first answer":"Synthetic next answer"}})});
    await box.fill("First synthetic request"); await box.press("Enter");
    const approve=drawer.getByRole("button",{name:label,exact:true});
    await expect(approve).toBeVisible();
    expect(asks).toHaveLength(1);
    expect(asks[0]).toMatchObject({question:"First synthetic request"});
    expect(asks[0]).not.toHaveProperty("consent");
    await approve.click();
    await expect(drawer.getByText("Synthetic first answer")).toBeVisible();
    expect(asks[1]).toMatchObject({question:"First synthetic request",consent:{id,approve:true}});
    await box.fill("Next synthetic request"); await box.press("Enter");
    await expect(drawer.getByText("Synthetic next answer")).toBeVisible();
    await expect(approve).toHaveCount(0);
    expect(asks).toHaveLength(3);
    expect(asks[2]).toMatchObject({question:"Next synthetic request"});
    expect(asks[2]).not.toHaveProperty("consent");
    await page.close();
  }

  // sending -> answer: the agent that speaks has its icon and name on the message, the answer is labelled
  {
    const { page, drawer, box } = await open(browser, { ask: async (route) => { await new Promise((r) => setTimeout(r, 500)); return route.fulfill({ json: { status: "done", answer: "**Done.** All good." } }); } });
    await box.fill("Daily brief");
    await box.press("Enter");
    await expect(drawer.locator(".ai-chat-sending")).toHaveText("Thinking…");
    await expect(drawer.getByRole("button", { name: "Ask", exact: true })).toBeDisabled();
    await expect(drawer.locator(".ai-msg-user")).toHaveText("Daily brief");
    const reply = drawer.locator(".ai-msg-agent");
    await expect(reply.locator(".ai-answer .ai-answer-label")).toHaveText("AI-generated answer");
    await expect(reply.locator(".ai-chat-answer strong")).toHaveText("Done.");
    await expect(reply.locator(".ai-msg-name")).toHaveText("ATLAS");
    await expect(reply.locator(".ai-msg-mark svg")).toHaveCount(1);
    await expect(box).toHaveValue("");
    await page.close();
  }

  // keys: Enter sends once, Shift+Enter adds a line, an IME composition Enter and Enter while sending do nothing
  {
    // the answer is held until the test releases it (a fixed 400 ms delay raced on a loaded CI host)
    let release; const held = new Promise((r) => { release = r; });
    const { page, asks, box } = await open(browser, { ask: async (route) => { await held; return route.fulfill({ json: { status: "done", answer: "ok" } }); } });
    await box.fill("line one");
    await box.press("Shift+Enter");
    await box.type("line two");
    expect(await box.inputValue()).toBe("line one\nline two");
    expect(asks.length, "Shift+Enter does not send").toBe(0);
    await box.evaluate((el) => el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true, cancelable: true })));
    expect(asks.length, "Enter inside an IME composition does not send").toBe(0);
    expect(await box.inputValue()).toBe("line one\nline two");
    await box.press("Enter");
    await expect.poll(() => asks.length).toBe(1);
    expect(asks[0].question).toBe("line one\nline two");
    await box.fill("second");
    await box.press("Enter");
    await page.waitForTimeout(100);
    expect(asks.length, "Enter while an answer is pending does nothing").toBe(1);
    release();
    await page.close();
  }

  // error: the translated real error stays in the thread with a retry; retry asks again, the question is not duplicated
  {
    let failing = true;
    const { page, drawer, asks, box } = await open(browser, { ask: (route) => failing ? route.fulfill({ status: 503, json: { error: "AI_UNAVAILABLE" } }) : route.fulfill({ json: { status: "done", answer: "Back again." } }) });
    await box.fill("Critical alerts");
    await box.press("Enter");
    const error = drawer.locator(".ai-chat-error");
    await expect(error).toBeVisible();
    await expect(error).toHaveAttribute("role", "alert");
    expect((await error.locator("p").textContent()).trim().length).toBeGreaterThan(0);
    await page.waitForTimeout(1500);
    await expect(error, "the error does not disappear on its own").toBeVisible();
    failing = false;
    await error.getByRole("button", { name: "Try again" }).click();
    await expect(drawer.locator(".ai-chat-answer")).toContainText("Back again.");
    await expect(drawer.locator(".ai-chat-error")).toHaveCount(0);
    await expect(drawer.locator(".ai-msg-user")).toHaveCount(1);
    expect(asks.map((a) => a.question)).toEqual(["Critical alerts", "Critical alerts"]);
    await page.close();
  }

  // a long answer: the thread scrolls and the input stays on screen (desktop and 390 px)
  for (const [width, height] of [[1440, 900], [390, 700]]) {
    const long = Array.from({ length: 70 }, (_, i) => "Line " + (i + 1) + " of a long answer").join("\n\n");
    const { page, drawer, box } = await open(browser, { width, height, ask: (route) => route.fulfill({ json: { status: "done", answer: long } }) });
    await box.fill("Long please");
    await box.press("Enter");
    await expect(drawer.locator(".ai-chat-answer")).toContainText("Line 70");
    const geometry = await page.evaluate(() => { const thread = document.querySelector("#header-atlas-drawer .ai-thread"); const input = document.querySelector("#header-atlas-drawer textarea").getBoundingClientRect();
      return { scrolls: thread.scrollHeight > thread.clientHeight, inputBottom: input.bottom, inputTop: input.top, viewport: window.innerHeight }; });
    expect(geometry.scrolls, "the thread scrolls (" + width + ")").toBe(true);
    expect(geometry.inputTop >= 0 && geometry.inputBottom <= geometry.viewport, "input stays visible (" + width + ")").toBe(true);
    await page.close();
  }

  // four languages and RTL: the chat strings exist in each, no raw keys
  for (const [language, hint, dir] of [["tr", "Enter gönderir, Shift+Enter yeni satır ekler", "ltr"], ["ar", "Enter للإرسال، Shift+Enter لسطر جديد", "rtl"], ["ru", "Enter отправляет, Shift+Enter — новая строка", "ltr"]]) {
    const { page, drawer } = await open(browser, { language, ask: (route) => route.fulfill({ json: { status: "done", answer: "x" } }) });
    await expect(drawer.locator(".ai-chat-hint")).toHaveText(hint);
    expect(await page.evaluate(() => document.documentElement.dir)).toBe(dir);
    expect(await drawer.innerText()).not.toMatch(/\bai\.chat\./);
    await page.close();
  }
  console.log("ok - #723 agent icons and chat: states, keys, IME, error retry, long answer, 4 languages");
} finally {
  await browser?.close();
  server.close();
}
