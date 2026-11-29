// UI-DENSITY-1 (#1577, owner 29 Nov, S1.34 / S1-368): one set of sizes on every list page, operator and DMC, 1440 x 900:
// body / table text 13 px, page title <= 18 px, table row <= 32 px, input / select / button <= 32 px, side menu <= 220 px.
// "15 rows fit without scrolling" (S1-368) is asserted since step 2 (S1-370: the fixed left filter panel is gone). Mocked API.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const origin = "http://density.test";
const rows = (n) => Array.from({ length: n }, (_, i) => ({ id: "b" + i, booking_no: "R-" + i, status: "confirmed", check_in: "2026-12-1" + (i % 9), hotel_name: "Hotel " + i, name: "Hotel " + i,
  location: "Antalya", seller: "Demo", buyer: "Agency", total: "900.00", currency: "EUR", code: "C" + i, active: true,
  role: "back_office", email: "u" + i + "@example.test", created_at: "2026-11-2" + (i % 9) + "T10:00:00Z", action: "update", entity_type: "booking", entity_id: "b" + i }));
const LISTS = { system_admin: ["bookings", "hotels", "currencies", "audit-log", "finance", "reports", "users-permissions"], master_agency: ["bookings", "hotels", "statement"] };
const browser = await chromium.launch();
const problems = [];
try {
  for (const [role, routes] of Object.entries(LISTS)) for (const route of routes) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.addInitScript(() => { try { localStorage.setItem("bed4book.language", "tr"); localStorage.setItem("b4b-lang", "tr"); } catch {} });
    await page.route("**/*", (r) => { const u = new URL(r.request().url()); if (u.origin !== origin) return r.abort();
      if (u.pathname === "/api/auth/session") return r.fulfill({ json: { authenticated: true, userId: "u", role, agencyId: role === "master_agency" ? "d1" : null, language: "tr" } });
      if (u.pathname === "/api/dmc/permissions") return r.fulfill({ json: { modules: { hotel: true, reservations: true, finance: true } } });
      if (u.pathname.startsWith("/api/")) return r.fulfill({ json: { items: rows(15), total: 15, rows: rows(15), totals: { bookings: 15, countedBookings: 15, totalEur: "13500.00" } } });
      return r.fulfill({ path: fileURLToPath(new URL("../../web" + (u.pathname === "/" ? "/index.html" : u.pathname), import.meta.url)) }); });
    await page.goto(origin + "/?page=" + route); await page.waitForTimeout(1200);
    const m = await page.evaluate(() => {
      const shown = (sel) => [...document.querySelectorAll(sel)].filter((e) => e.offsetParent && e.getBoundingClientRect().height > 0);
      const max = (els) => Math.max(0, ...els.map((e) => Math.round(e.getBoundingClientRect().height)));
      const cell = document.querySelector("#view td");
      const data = shown("#view table tr:has(td)");
      // S1-371 (#1577 step 4): no task number or developer text on the rendered page
      const note = (document.querySelector("#view")?.innerText ?? "").match(/#\d{3,}|sunucu filtresi eksik|server filter missing|Sunucu henüz göndermiyor|not connected yet \(|henüz bağlı değil \(|not in the API|API'de yok|has no API for|returned by the API|API tarafından döndürülen|için API yok/i); // + #1583 review 1 phrases
      // S1-372 (#1577 step 7) — CHANGED on purpose (#1591 review 1, lead 30 Nov 00:31 TRT): the line is now the live site's header-waves.svg layer
      // (100 % x 100 % of the bar; its stroke + glow start at 60/108 of the bar height), no canvas. The band is computed from that layer; every visible
      // header control and the logo box must end above it. No wave element and no header-waves.svg layer = a failure, never a silent pass.
      const hdrEl = document.querySelector("header.b4b-header"), hdr = hdrEl?.getBoundingClientRect();
      const waveEl = document.querySelector(".b4b-siri-wave"), layer = hdrEl && /header-waves\.svg/.test(getComputedStyle(hdrEl).backgroundImage);
      const bandTop = !hdr ? null : waveEl ? waveEl.getBoundingClientRect().top : layer ? hdr.top + hdr.height * 60 / 108 : null;
      const boxes = hdrEl ? [...hdrEl.querySelectorAll("button, select, input, a.logo-link, .logo-link")].filter((e) => e.checkVisibility() && e.getBoundingClientRect().width > 0) : [];
      const into = bandTop === null ? [] : boxes.filter((e) => e.getBoundingClientRect().bottom > bandTop + 1).map((e) => (e.id || e.className.split(" ")[0] || e.tagName) + " ends at " + Math.round(e.getBoundingClientRect().bottom) + " (band " + Math.round(bandTop) + ")");
      const waveBad = !hdr ? "no header" : bandTop === null ? "neither a wave element nor the header-waves.svg layer in the header" : into.length ? "reaches into the wave band: " + into.join(", ") : "";
      // #1589 item 2: a closed-row list is as wide as its content: on Hotels the status cell starts within 480 px of the name
      const hrow = document.querySelector("#view table.closed-rows tr:has(td)"); const gap = hrow && hrow.children[1] ? Math.round(hrow.children[1].getBoundingClientRect().left - hrow.children[0].getBoundingClientRect().left) : null;
      return { closedGap: gap, waveBad, note: note ? note[0] : "", listed: data.length, fifteenth: data.length >= 15 ? Math.round(data[14].getBoundingClientRect().bottom) : 9999, text: cell ? parseFloat(getComputedStyle(cell).fontSize) : 13, title: parseFloat(getComputedStyle(document.getElementById("pageTitle")).fontSize),
        row: max(shown("#view table tr:has(td)")), control: max(shown("#view input:not([type=checkbox]):not([type=radio]):not([type=range]), #view select, #view button")),
        side: Math.round(document.querySelector(".sidebar")?.getBoundingClientRect().width ?? 0) };
    });
    const where = role + " " + route;
    // #1583 review 4: the page must have rendered its list before anything is measured (an empty page would pass every size check)
    // S1-368 (step 2, S1-370: no fixed left filter panel): 15 list rows fit on a 1440 x 900 screen without scrolling
    if (m.fifteenth > 900) problems.push(`${where}: row 15 ends at ${m.fifteenth}px (15 rows must fit in 900 without scrolling)`);
    if (route === "hotels" && (m.closedGap === null || m.closedGap > 480)) problems.push(`${where}: hotel status starts ${m.closedGap}px after the name (<= 480, #1589)`);
    if (m.waveBad) problems.push(`${where}: ${m.waveBad} (S1-372)`);
    if (m.note) problems.push(`${where}: internal note on the page: "${m.note}" (S1-371)`);
    if (m.listed < 10) problems.push(`${where}: only ${m.listed} list rows rendered (>= 10 before measuring)`);
    if (m.text !== 13) problems.push(`${where}: table text ${m.text}px (13)`);
    if (m.title > 18) problems.push(`${where}: page title ${m.title}px (<= 18)`);
    if (m.row > 32) problems.push(`${where}: table row ${m.row}px (<= 32)`);
    if (m.control > 32) problems.push(`${where}: control ${m.control}px (<= 32)`);
    if (m.side > 220) problems.push(`${where}: side menu ${m.side}px (<= 220)`);
    await page.close();
  }
  // #1583 review 3: the size block is for a fine pointer; on a 390 px touch screen the existing 44 px touch rules still hold (button.sm, S1.25 touch)
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    await page.route("**/*", (r) => { const u = new URL(r.request().url()); if (u.origin !== origin) return r.abort();
      if (u.pathname === "/api/auth/session") return r.fulfill({ json: { authenticated: true, userId: "u", role: "system_admin", language: "tr" } });
      if (u.pathname.startsWith("/api/")) return r.fulfill({ json: { items: rows(15), total: 15, rows: rows(15), totals: { bookings: 15, countedBookings: 15, totalEur: "13500.00" } } });
      return r.fulfill({ path: fileURLToPath(new URL("../../web" + (u.pathname === "/" ? "/index.html" : u.pathname), import.meta.url)) }); });
    await page.goto(origin + "/?page=bookings"); await page.waitForTimeout(1200);
    // since step 2 (S1-370) the small buttons of the filter (Save) sit in the Filters popover: open it before measuring
    await page.getByTestId("lf-open").click(); await page.waitForTimeout(200);
    const small = await page.evaluate(() => [...document.querySelectorAll("#view button.sm")].filter((e) => e.offsetParent).map((e) => Math.round(e.getBoundingClientRect().height)));
    if (!small.length) problems.push("390 touch: no button.sm rendered on bookings");
    else if (Math.min(...small) < 44) problems.push(`390 touch: button.sm ${Math.min(...small)}px (>= 44 on a touch screen)`);
    await ctx.close();
  }
  // #1589 item 3: a small form card is as wide as its fields need: "new market group" <= 600 px at 1440
  {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.addInitScript(() => { try { localStorage.setItem("bed4book.language", "en"); localStorage.setItem("b4b-lang", "en"); } catch {} });
    await page.route("**/*", (r) => { const u = new URL(r.request().url()); if (u.origin !== origin) return r.abort();
      if (u.pathname === "/api/auth/session") return r.fulfill({ json: { authenticated: true, userId: "u", role: "system_admin", language: "en" } });
      if (u.pathname.startsWith("/api/")) return r.fulfill({ json: { items: [] } });
      return r.fulfill({ path: fileURLToPath(new URL("../../web" + (u.pathname === "/" ? "/index.html" : u.pathname), import.meta.url)) }); });
    await page.goto(origin + "/?page=markets"); await page.waitForTimeout(1200);
    const w = await page.evaluate(() => { const h = [...document.querySelectorAll("#view .card h2")].find((x) => /new market group/i.test(x.textContent)); return h ? Math.round(h.closest(".card").getBoundingClientRect().width) : null; });
    if (w === null || w > 600) problems.push(`markets: "new market group" card is ${w}px wide (<= 600, #1589)`);
    await page.close();
  }
  assert.deepEqual(problems, [], "S1-368 sizes");
  console.log("ok - S1-368 sizes on every list page (operator + DMC): text 13, title <= 18, row <= 32, controls <= 32, side menu <= 220, 15 rows fit at 1440 x 900; 44 px touch targets at 390");
} finally { await browser.close(); }
