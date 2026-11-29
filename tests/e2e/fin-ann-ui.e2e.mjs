// UI-FIN-ANN (#887): account statement (S1-108/109) and announcements (S1-019). API mocked with the shapes of feature/fin-stmt-1-statement and feature/ann-1-announcements.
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

const calls = [], requests = [];
const announcements = () => [
  { id: "a1", titleText: "Maintenance tonight", bodyText: "The system is down from 02:00 to 03:00.", importance: "important", publishAt: "2026-11-26T08:00:00Z", readAt: null },
  { id: "a2", titleText: "New rates", bodyText: "Winter rates are online.", importance: "normal", publishAt: "2026-11-25T08:00:00Z", readAt: "2026-11-25T09:00:00Z" },
];
async function open(browser, { role = "master_agency", language = "en", width = 1440, path = "dashboard" } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, locale: language });
  await context.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
  const page = await context.newPage();
  const profile = { id: "u", userId: "u", role, agencyId: role === "system_admin" ? null : "a1", language };
  await page.route("**/api/**", (route) => {
    const req = route.request(); const { pathname, search } = new URL(req.url()); const J = (o) => route.fulfill({ json: o });
    if (req.method() !== "GET") calls.push({ method: req.method(), pathname, body: (() => { try { return JSON.parse(req.postData()); } catch { return null; } })() });
    requests.push(pathname + search);
    if (pathname === "/api/auth/session") return J({ ...profile, authenticated: true });
    if (pathname === "/api/me") return J(profile);
    if (pathname === "/api/dmc/permissions") return J({ modules: { hotel: true, reservations: true, finance: true, transfer: true, tour: true, reports: true, crm: true } });
    if (pathname === "/api/ai/agents") return J({ configured: false, items: [] });
    if (pathname === "/api/dmc/subagencies") return J({ items: [{ id: "p1", name: "Sub One" }, { id: "p2", name: "Sub Two" }] });
    if (pathname === "/api/admin/agencies") return J({ items: [{ id: "m1", name: "Acme DMC", type: "master" }, { id: "p1", name: "Sub One", type: "sub" }] });
    if (pathname === "/api/finance/statement") {
      const fmt = new URLSearchParams(search).get("format");
      if (fmt === "csv" || fmt === "pdf") return route.fulfill({ status: 200, contentType: fmt === "csv" ? "text/csv" : "application/pdf", body: "x" });
      return J({ book: "own", party: { id: "p1", name: "Sub One", type: "sub" }, currency: "EUR", opening: { balance: "100.00" }, closing: { balance: "120.00" },
        rows: [{ id: "r1", date: "2026-11-01", ref: "BK-1", description: "Booking BK-1", debit: "50.00", credit: "0.00", balance: "150.00" }, { id: "r2", date: "2026-11-05", ref: "", description: "Payment received", debit: "0.00", credit: "30.00", balance: "120.00" }] });
    }
    if (pathname === "/api/announcements/sent") return J({ items: [{ id: "s1", titleText: "Winter rates", bodyText: "Online now", audienceType: "all_sub", importance: "normal", publishAt: "2026-11-25T08:00:00Z", expiresAt: null }] });
    if (pathname === "/api/announcements" && req.method() === "GET") return J({ items: announcements() });
    if (pathname === "/api/announcements" && req.method() === "POST") return route.fulfill({ status: 201, json: { id: "new" } });
    if (pathname.startsWith("/api/announcements/")) return route.fulfill({ status: 204, body: "" });
    return J({ items: [] });
  });
  await page.goto(origin + "/?page=" + path);
  await page.locator("#view").waitFor();
  return page;
}

let browser;
try {
  browser = await chromium.launch();
  // 1. DMC statement: pick a sub-agency, the table with opening and closing balance, CSV / PDF through the endpoint, muted payment monitor
  let page = await open(browser, { path: "statement" });
  await expect(page.getByTestId("stmt-party").locator("option")).toHaveText(["Sub One", "Sub Two"]);
  await expect(page.getByTestId("stmt-row")).toHaveCount(2);
  await expect(page.getByTestId("stmt-opening")).toContainText("100");
  await expect(page.getByTestId("stmt-closing")).toContainText("120");
  await expect(page.getByTestId("stmt-monitor")).toContainText("not connected");
  await page.getByTestId("stmt-from").fill("2026-11-01"); await page.getByTestId("stmt-currency").fill("eur");
  await page.getByTestId("stmt-show").click();
  await expect.poll(() => requests.some((r) => r.includes("/api/finance/statement?") && r.includes("from=2026-11-01") && r.includes("currency=EUR") && r.includes("party=p1"))).toBe(true);
  const csv = page.waitForRequest((r) => r.url().includes("format=csv"));
  await page.getByTestId("stmt-download-csv").click(); await csv;
  const pdf = page.waitForRequest((r) => r.url().includes("format=pdf"));
  await page.getByTestId("stmt-download-pdf").click(); await pdf;
  // #1140 review 6: statement dates day-first (EN 01/11/2026), never raw ISO
  await expect(page.getByTestId("stmt-row").first().locator("td").first()).toHaveText("01/11/2026");
  // #1140 review 3 (S1-115): a date changed without Show does not change the file: it keeps the query of the rows on screen
  await page.getByTestId("stmt-from").fill("2026-10-01");
  const kept = page.waitForRequest((r) => r.url().includes("format=csv"));
  await page.getByTestId("stmt-download-csv").click();
  const keptUrl = (await kept).url(); expect(keptUrl).toContain("from=2026-11-01"); expect(keptUrl).not.toContain("from=2026-10-01");
  await page.close();
  // 2. sub-agency: its own statement only, no party picker, no party in the request
  requests.length = 0;
  page = await open(browser, { role: "sub_agency", path: "statement" });
  await expect(page.getByTestId("stmt-party")).toHaveCount(0);
  await expect(page.getByTestId("stmt-row")).toHaveCount(2);
  expect(requests.filter((r) => r.startsWith("/api/finance/statement")).every((r) => !r.includes("party="))).toBe(true);
  await page.close();
  // 3. operator announcements: four audiences; chosen agencies need a pick; archive
  page = await open(browser, { role: "system_admin", path: "announcements" });
  await expect(page.getByTestId("ann-audience").locator("option")).toHaveCount(4);
  await page.getByTestId("ann-title-en").fill("Rates update"); await page.getByTestId("ann-body-en").fill("New winter rates.");
  await page.getByTestId("ann-audience").selectOption("agency_list");
  await page.getByTestId("ann-send").click();
  await expect(page.locator("#toast")).toContainText("Choose who receives it");
  await page.getByTestId("ann-chosen").selectOption("p1");
  await page.getByTestId("ann-importance").selectOption("important");
  // #1140 review 2 (S1-349): publish = a date field + a 24 h time text (no datetime-local); sent as one ISO instant
  await expect(page.locator("#view input[type=datetime-local]")).toHaveCount(0);
  await page.getByTestId("ann-publish").fill("2026-12-01"); await page.getByTestId("ann-publish-time").fill("09:30");
  await page.getByTestId("ann-send").click();
  await expect.poll(() => calls.filter((c) => c.method === "POST" && c.pathname === "/api/announcements").pop()?.body?.publishAt).toBe(await page.evaluate(() => new Date("2026-12-01T09:30:00").toISOString()));
  await expect.poll(() => calls.find((c) => c.method === "POST" && c.pathname === "/api/announcements")?.body).toMatchObject({ title: { en: "Rates update" }, body: { en: "New winter rates." }, audienceType: "agency_list", audienceIds: ["p1"], importance: "important" });
  await expect(page.getByTestId("ann-item")).toContainText("Winter rates");
  // #1140 review 4 (S1-323): Sent is a compact table with search, audience / importance filters and Download = the rows on screen
  await expect(page.getByTestId("ann-sent-table")).toBeVisible();
  await page.getByTestId("ann-sent-importance").selectOption("important"); await expect(page.getByTestId("ann-item")).toHaveCount(0);
  await page.getByTestId("ann-sent-importance").selectOption(""); await page.getByTestId("ann-sent-audience").selectOption("all_sub"); await expect(page.getByTestId("ann-item")).toHaveCount(1);
  await page.getByTestId("ann-sent-search").fill("nothing like it"); await expect(page.getByTestId("ann-item")).toHaveCount(0);
  await page.getByTestId("ann-sent-search").fill("winter"); await expect(page.getByTestId("ann-item")).toHaveCount(1);
  const [sentFile] = await Promise.all([page.waitForEvent("download"), page.getByTestId("ann-sent-download").click()]);
  const sentCsv = (await readFile(await sentFile.path(), "utf8")).replace("\ufeff", "").split("\r\n");
  expect(sentCsv.length).toBe(2); expect(sentCsv[1]).toContain("Winter rates");
  await page.getByTestId("ann-archive-s1").click();
  await expect.poll(() => calls.some((c) => c.pathname === "/api/announcements/s1/archive")).toBe(true);
  await page.close();
  // 4. DMC sender: two audiences, "my sub-agencies" is addressed to its own id
  page = await open(browser, { role: "master_agency", path: "announcements" });
  await expect(page.getByTestId("ann-audience").locator("option")).toHaveCount(2);
  await page.getByTestId("ann-title-tr").fill("Duyuru"); await page.getByTestId("ann-body-tr").fill("Metin");
  await page.getByTestId("ann-send").click();
  await expect.poll(() => calls.filter((c) => c.method === "POST" && c.pathname === "/api/announcements").pop()?.body).toMatchObject({ audienceType: "dmc_subs", audienceDmcId: "a1" });
  await page.close();
  // 5. receivers: the header bell is the box (badge, list, mark as read), the banner for an important unread item
  page = await open(browser, { role: "sub_agency", path: "dashboard" });
  await expect(page.getByTestId("ann-badge")).toHaveText("1");
  await expect(page.getByTestId("ann-banner")).toContainText("Maintenance tonight");
  await page.locator("#bellBtn").click();
  await expect(page.getByTestId("ann-entry")).toHaveCount(2);
  await page.getByTestId("ann-read-a1").click();
  await expect.poll(() => calls.some((c) => c.pathname === "/api/announcements/a1/read")).toBe(true);
  await expect(page.getByTestId("ann-badge")).toHaveCount(0);
  await expect(page.getByTestId("ann-banner")).toHaveCount(0);
  await page.close();
  // 7. #1140 review 5 (S1-321): a sub-agency opening announcements (also by address) gets the no-access state
  page = await open(browser, { role: "sub_agency", path: "announcements" });
  await expect(page.getByTestId("no-access")).toBeVisible(); await expect(page.getByTestId("ann-form")).toHaveCount(0);
  await page.close();
  // 8. #1140 review F2: the Sent file holds every row of the filter (not one page of 25); a mistyped time is refused, never sent as 00:00
  page = await open(browser, { role: "system_admin", path: "dashboard" });
  const many = Array.from({ length: 30 }, (_, i) => ({ id: "m" + i, titleText: "Notice " + i, bodyText: "", audienceType: i < 27 ? "all_sub" : "all_dmc", importance: "normal", publishAt: "2026-11-25T08:00:00Z", expiresAt: null }));
  await page.route("**/api/announcements/sent", (route) => route.fulfill({ json: { items: many } }));
  await page.goto(page.url().replace(/page=[^&]+/, "page=announcements"));
  await page.getByTestId("ann-sent-audience").selectOption("all_sub");
  await expect(page.getByTestId("ann-item")).toHaveCount(25); // one page on screen
  const [manyFile] = await Promise.all([page.waitForEvent("download"), page.getByTestId("ann-sent-download").click()]);
  expect((await readFile(await manyFile.path(), "utf8")).replace("\ufeff", "").split("\r\n").length).toBe(28); // header + all 27 matching rows
  const posts = calls.filter((c) => c.method === "POST" && c.pathname === "/api/announcements").length;
  await page.getByTestId("ann-title-en").fill("Timed"); await page.getByTestId("ann-body-en").fill("Body");
  await page.getByTestId("ann-publish").fill("2026-12-01"); await page.getByTestId("ann-publish-time").fill("9:30");
  await page.getByTestId("ann-send").click();
  await expect(page.locator("#toast")).toContainText("hh:mm");
  expect(calls.filter((c) => c.method === "POST" && c.pathname === "/api/announcements").length).toBe(posts);
  await page.close();
  // 6. languages and phone width
  for (const language of ["tr", "ar", "ru"]) {
    for (const path of ["statement", "announcements"]) {
      const p = await open(browser, { language, path });
      await expect(p.locator("#view")).not.toContainText(/stmt\.|ann\.|mod\./);
      await p.close();
    }
  }
  for (const path of ["statement", "announcements"]) {
    const phone = await open(browser, { width: 390, path });
    // polled (same condition): the page can still be laying out right after it opens, which made a one-shot measurement depend on timing
    await expect.poll(() => phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), { message: path + " at 390 px", timeout: 10000 }).toBe(true);
    await phone.close();
  }
  console.log("ok - account statement and announcements");
} finally { await browser?.close(); server.close(); }
