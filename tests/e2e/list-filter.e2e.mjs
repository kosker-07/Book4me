// UI-DEPT-2 part E (#1207): the shared list filter component: text, date range (+type), fields, saved filters, clear-all, count, URL state, CSV of the FILTERED rows, server-missing note, 500-row rule.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { expect } from "playwright/test";
// CHANGED on purpose (S1.34 / S1-370, #1577): the filter fields sit in the "Filters" popover of the one-row filter bar, so a step opens it first (no assertion changed)
const openFilters = async (pg) => { if (await pg.getByTestId("lf-pop").first().isHidden()) await pg.getByTestId("lf-open").first().click(); };

const webRoot = new URL("../../web/", import.meta.url);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, "http://localhost");
  try {
    if (pathname === "/h.html") { response.setHeader("Content-Type", "text/html"); return response.end('<link rel="stylesheet" href="/styles.css"><main id="m"></main>'); }
    const file = new URL(pathname.slice(1), webRoot); if (!file.href.startsWith(webRoot.href)) throw new Error("x");
    response.setHeader("Content-Type", types[file.pathname.slice(file.pathname.lastIndexOf("."))] ?? "application/octet-stream"); response.end(await readFile(file));
  } catch { response.writeHead(404).end(); }
});
await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
const origin = "http://127.0.0.1:" + server.address().port;
const rows = [
  { id: "A1", hotel: "Rixos", status: "confirmed", booked: "2026-11-01", checkin: "2026-12-10", agency: "Demo", paid: true, region: "Antalya" },
  { id: "A2", hotel: "Calista", status: "cancelled", booked: "2026-11-05", checkin: "2026-12-20", agency: "Demo", paid: false, region: "Antalya" },
  { id: "A3", hotel: "Rixos", status: "confirmed", booked: "2026-11-20", checkin: "2026-11-25", agency: "Other", paid: false, region: "Bodrum" },
  { id: "=cmd", hotel: "Formula", status: "confirmed", booked: "2026-11-21", checkin: "2026-12-01", agency: "Other", paid: true, region: "Izmir" },
];
let browser;
try {
  browser = await chromium.launch();
  const open = async (language, width = 1440, search = "") => {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: language, acceptDownloads: true });
    await ctx.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
    const page = await ctx.newPage(); await page.goto(origin + "/h.html" + search);
    await page.evaluate(async (data) => {
      const i18n = await import("/i18n.js"); const lf = await import("/list-filter.js");
      window.__rows = data; const out = document.createElement("pre"); out.id = "out"; out.dataset.testid = "out";
      const f = lf.listFilter({ id: "res", userId: "u1", dateTypes: [{ key: "booked", label: "Booking" }, { key: "checkin", label: "Check-in" }],
        fields: [{ key: "status", label: "Status", type: "select", options: [["confirmed", "Confirmed"], ["cancelled", "Cancelled"]] }, { key: "paid", label: "Paid", type: "bool" }, { key: "supplier", label: "Supplier", type: "select", serverMissing: true, options: [["x", "X"]] }],
        csv: { name: "res.csv", columns: [{ key: "id", label: "Id" }, { key: "hotel", label: "Hotel" }] }, search: (r) => r.id + " " + r.hotel,
        onChange: () => { out.textContent = f.apply(data).map((r) => r.id).join(","); } });
      window.__f = f; document.getElementById("m").append(f.el, out); out.textContent = f.apply(data).map((r) => r.id).join(",");
      await i18n.setLanguage?.(language_());
      function language_() { return document.documentElement.lang || "en"; }
    }, rows);
    return { page, ctx };
  };
  { const { page, ctx } = await open("en");
    const out = page.getByTestId("out"); await expect(out).toHaveText("A1,A2,A3,=cmd"); await expect(page.getByTestId("lf-count")).toHaveText("4 of 4 rows");
    await page.getByTestId("lf-q").fill("rixos"); await expect(out).toHaveText("A1,A3"); await expect(page.getByTestId("lf-count")).toHaveText("2 of 4 rows");
    await openFilters(page); await page.getByTestId("lf-f-status").selectOption("confirmed"); await openFilters(page); await page.getByTestId("lf-f-paid").check(); await expect(out).toHaveText("A1");
    // URL state: the view can be shared
    expect(page.url()).toContain("res.q=rixos"); expect(page.url()).toContain("res.f.status=confirmed");
    await page.getByTestId("lf-clear").click(); await expect(out).toHaveText("A1,A2,A3,=cmd"); expect(page.url()).not.toContain("res.q");
    // date range with the date type: check-in vs booking
    await openFilters(page); await page.getByTestId("lf-datetype").selectOption("checkin"); await openFilters(page); await page.getByTestId("lf-from").fill("2026-12-01"); await openFilters(page); await page.getByTestId("lf-to").fill("2026-12-15"); await expect(out).toHaveText("A1,=cmd");
    await openFilters(page); await page.getByTestId("lf-datetype").selectOption("booked"); await expect(out).toHaveText("");
    await page.getByTestId("lf-clear").click();
    // a server-missing field is shown, marked, disabled, and never filters on the client
    // CHANGED on purpose (S1.34 / S1-371, #1577): a field the server cannot filter yet is not shown at all (no task number, no developer note)
    await expect(page.getByTestId("lf-missing-supplier")).toHaveCount(0); await expect(page.getByTestId("lf-f-supplier")).toHaveCount(0);
    // saved filters per user: save, clear, reload from storage, delete
    await openFilters(page); await page.getByTestId("lf-f-status").selectOption("cancelled"); await openFilters(page); if (await page.getByTestId("lf-save-name").isHidden()) await page.getByTestId("lf-saved-open").click(); /* CHANGED on purpose (#1589 item 7, owner 29 Nov 22:25 TRT): saved filters sit behind one closed "Save" control; the assertions are unchanged */ await page.getByTestId("lf-save-name").fill("Cancelled ones"); await openFilters(page); await page.getByTestId("lf-save").click();
    await page.getByTestId("lf-clear").click(); await expect(out).toHaveText("A1,A2,A3,=cmd");
    await openFilters(page); await page.getByTestId("lf-saved-use").click(); await expect(out).toHaveText("A2"); expect(await page.evaluate(() => Object.keys(localStorage).some((k) => k === "b4b-filters:u1:res"))).toBe(true);
    // download exports the FILTERED rows, formula-safe
    await page.getByTestId("lf-clear").click(); await page.getByTestId("lf-q").fill("rixos"); const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("lf-download").click()]);
    const text = (await (await import("node:fs/promises")).readFile(await dl.path(), "utf8")).replace("﻿", ""); expect(text.split("\r\n")).toEqual(["Id,Hotel", "A1,Rixos", "A3,Rixos"]);
    await page.getByTestId("lf-q").fill("formula"); const [dl2] = await Promise.all([page.waitForEvent("download"), page.getByTestId("lf-download").click()]);
    expect((await (await import("node:fs/promises")).readFile(await dl2.path(), "utf8")).includes("'=cmd")).toBe(true);
    await openFilters(page); await page.getByTestId("lf-saved-del").click().catch(() => {}); await ctx.close(); }
  { // #1583 review 3: a hidden (server-missing) field's value in the URL makes no chip and is not applied
    const { page, ctx } = await open("en", 1440, "?res.f.supplier=acme");
    await expect(page.getByTestId("lf-chip")).toHaveCount(0); await expect(page.getByTestId("lf-open")).toHaveText("Filters");
    await ctx.close(); }
  { // the shared link restores the filter
    const { page, ctx } = await open("en", 1440, "?res.f.status=cancelled"); await expect(page.getByTestId("out")).toHaveText("A2"); await expect(page.getByTestId("lf-f-status")).toHaveValue("cancelled"); await ctx.close(); }
  { // more than 500 rows: no silent client filtering
    const { page, ctx } = await open("en"); const n = await page.evaluate(() => { const big = Array.from({ length: 501 }, (_, i) => ({ id: "R" + i, hotel: "H", status: "confirmed", booked: "2026-11-01", checkin: "2026-12-01" })); window.__f.values.q = "zzz"; return window.__f.apply(big).length; });
    expect(n).toBe(501); await expect(page.getByTestId("lf-note")).toContainText("500"); await ctx.close(); }
  for (const [language, width] of [["tr", 1440], ["ar", 1440], ["ru", 1440], ["en", 390]]) {
    const { page, ctx } = await open(language, width); await page.evaluate(async (l) => { const i = await import("/i18n.js"); i.setLanguage?.(l); }, language);
    await page.waitForTimeout(300); await expect(page.getByTestId("list-filter-res")).not.toContainText(/\blf\.[a-zA-Z]/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), language + " " + width).toBe(true); await ctx.close();
  }
  console.log("ok - list filter: text, date range + type, fields, server-missing, saved filters, clear-all, count, URL state, CSV of filtered rows (formula-safe), 500-row rule, 4 languages, 390 px");
} finally { await browser?.close(); server.close(); }
