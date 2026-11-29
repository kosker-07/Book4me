// #1589 item 7 (owner 29 Nov 22:25 TRT, photo Hotels -> "Filtreler"; S1.34 one-line filters): the list filter panel never covers the list.
// It opens as ONE compact row under the search box and pushes the list down; opaque; nothing from the list paints through or above it;
// "saved filters" sit behind one small closed "Save" control. Hotels (closed rows) and Bookings, 1440; 390 no sideways scroll.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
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
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = "http://127.0.0.1:" + server.address().port;
const rows = Array.from({ length: 15 }, (_, i) => ({ id: "h" + i, booking_no: "R-" + i, status: i % 4 ? "active" : "inactive", check_in: "2026-12-1" + (i % 9), hotel_name: "Hotel " + i,
  name: ["Rixos", "Bodrum Bay", "Lara Palace", "Side Garden"][i % 4] + " " + (i + 1), location: ["Antalya", "Bodrum", "Side"][i % 3], region: ["Antalya", "Bodrum", "Side"][i % 3],
  seller: "Demo DMC", buyer: "Agency", total: "900.00", currency: "EUR", room_count: 3, rate_plan_count: 2, publication_count: 1, owner_agency_name: "BED4BOOK", active: true }));
async function open(browser, route, width = 1440) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  await page.addInitScript(() => { try { localStorage.setItem("bed4book.language", "tr"); localStorage.setItem("b4b-lang", "tr"); } catch {} });
  await page.route("**/api/**", (r) => { const { pathname } = new URL(r.request().url());
    if (pathname === "/api/auth/session" || pathname === "/api/me") return r.fulfill({ json: { authenticated: true, id: "u", userId: "u", role: "system_admin", language: "tr" } });
    return r.fulfill({ json: { items: rows, total: 15, rows } }); });
  await page.goto(origin + "/?page=" + route); await page.getByTestId("lf-open").first().waitFor();
  return page;
}
const browser = await chromium.launch();
const failures = [];
try {
  for (const route of ["hotels", "bookings"]) {
    const page = await open(browser, route);
    await expect(page.getByTestId("lf-pop").first()).toBeHidden(); // closed until asked for
    await page.getByTestId("lf-open").first().click();
    const pop = page.getByTestId("lf-pop").first(); await expect(pop).toBeVisible();
    // saved filters: behind one closed control
    await expect(page.getByTestId("lf-save-name")).toBeHidden(); await expect(page.getByTestId("lf-saved-open")).toBeVisible();
    const m = await page.evaluate(() => {
      const pop = document.querySelector('[data-testid="lf-pop"]'); const box = pop.getBoundingClientRect();
      const controls = [...pop.querySelectorAll("input, select, button, summary")].filter((c) => c.checkVisibility() && c.getBoundingClientRect().width > 0); // a closed "Save" box keeps its content unrendered
      const covered = controls.map((c) => { const r = c.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return pop.contains(hit) ? null : (c.dataset.testid || c.tagName) + " under " + (hit?.className || hit?.tagName); }).filter(Boolean);
      const firstRow = document.querySelector("#view table tbody tr, #view table tr:has(td)"); const bg = getComputedStyle(pop).backgroundColor; const alpha = /rgba\([^)]*,\s*([\d.]+)\)/.exec(bg)?.[1];
      return { height: Math.round(box.height), covered, rowTop: firstRow ? Math.round(firstRow.getBoundingClientRect().top) : null, popBottom: Math.round(box.bottom), opaque: alpha === undefined || Number(alpha) >= 0.98, bg };
    });
    if (m.height > 120) failures.push(`${route}: the open panel is ${m.height}px tall (<= 120)`);
    if (m.covered.length) failures.push(`${route}: covered controls: ${m.covered.join("; ")}`);
    if (m.rowTop === null || m.rowTop < m.popBottom) failures.push(`${route}: the first list row (${m.rowTop}) starts above the panel's bottom (${m.popBottom})`);
    if (!m.opaque) failures.push(`${route}: the panel is see-through (${m.bg})`);
    // the saved-filter control opens the name field and Save
    await page.getByTestId("lf-saved-open").click(); await expect(page.getByTestId("lf-save-name")).toBeVisible();
    await page.close();
  }
  const page = await open(browser, "hotels", 390); await page.getByTestId("lf-open").first().click();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "390: no sideways scroll");
  await page.close();
} finally { await browser.close(); server.close(); }
assert.deepEqual(failures, [], "filter panel");
console.log("ok - filter panel: one compact opaque row under the search box, pushes the list down, nothing over it, saved filters behind one control (Hotels, Bookings), 390 px");
