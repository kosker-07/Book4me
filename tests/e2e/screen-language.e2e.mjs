// Language check (owner priority 2): on every audited screen no visible text is in another language than the chosen one
// (no Turkish in EN / AR / RU, no English sentences in TR / AR / RU). API mocked, empty data: it checks every label, placeholder, aria-label and title.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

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
const SCREENS = ["dashboard", "bookings", "search", "hotels", "contract-import", "markets", "agencies", "platform-settings", "currencies", "finance", "distribution", "integrations", "query-log", "reports", "account", "ai-center", "dmc-management", "audit-log", "crm-pipeline", "crm-reminders", "crm-360", "department-management", "department-reservations", "department-finance"];
const TURKISH = /[çğıöşüÇĞİÖŞÜ]|\b(kaydet|sil|iptal|yeni|şirket|rezervasyon|otel|acente|kullanıcı|ekle|düzenle|oluştur|yükle|tarih|durum|toplam|açıklama|hesap|ayar|liste|bulunamadı|bulunmuyor|zorunlu)\b/i;
const ENGLISH = /\b(the|and|for|with|your|not|save|delete|add|new|list|name|date|status|total|search|booking|hotel|agency|user|currency|market|settings|balances|ledger|filter)\b/i;
const failures = [];
const browser = await chromium.launch();
try {
  for (const language of ["en", "tr", "ar", "ru"]) {
    for (const screen of SCREENS) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: language === "tr" ? "tr-TR" : language });
      await context.addInitScript((l) => { try { localStorage.setItem("bed4book.language", l); localStorage.setItem("b4b-lang", l); } catch {} }, language);
      const page = await context.newPage();
      const profile = { userId: "u", id: "u", role: "system_admin", agencyId: null, language };
      await page.route("**/api/**", (route) => {
        const { pathname } = new URL(route.request().url());
        if (pathname === "/api/auth/session") return route.fulfill({ json: { ...profile, authenticated: true } });
        if (pathname === "/api/me") return route.fulfill({ json: profile });
        if (pathname === "/api/ai/agents") return route.fulfill({ json: { configured: true, items: [] } });
        if (pathname === "/api/admin/agencies") return route.fulfill({ json: { items: [{ id: "a1", name: "Demo DMC", type: "master", active: true }] } });
        // #946 review 2: non-empty report and import-history rows, so their table headers, status cells and the missing-rate line are checked too
        if (pathname === "/api/reports/sales") return route.fulfill({ json: { totals: { bookings: 2, countedBookings: 2, totalEur: "200.00", missingRate: 2 },
          items: [{ booking_no: "B4B-1", status: "pending", check_in: "2027-05-01", check_out: "2027-05-04", hotel_name: "Rixos Lara", seller: "Demo DMC", buyer: "Demo DMC", total: "300.00", currency: "EUR", total_eur: "300.00" },
            { booking_no: "B4B-2", status: "rejected", check_in: "2027-06-01", check_out: "2027-06-03", hotel_name: "Rixos Lara", seller: "Demo DMC", buyer: "Demo DMC", total: "200.00", currency: "EUR", total_eur: null }] } });
        if (pathname === "/api/contracts/imports") return route.fulfill({ json: { items: [{ id: "i1", file_name: "rixos.xlsx", status: "confirmed", created_at: "2026-11-20T10:00:00Z", result: { hotels: [{ name: "Rixos Lara" }] } },
          { id: "i2", file_name: "lara.xlsx", status: "preview", created_at: "2026-11-21T10:00:00Z", result: null }] } });
        return route.fulfill({ json: { items: [], totals: {}, modules: {} } });
      });
      await page.goto(origin + "/?page=" + screen);
      // a loaded host can leave #view hidden for a long time: say which screen it was, and load it once more before failing
      try { await page.locator("#view").waitFor({ timeout: 15000 }); }
      catch { console.log("slow screen, loading again:", language, screen); await page.goto(origin + "/?page=" + screen); await page.locator("#view").waitFor({ timeout: 30000 }); }
      await page.waitForTimeout(700);
      const texts = await page.evaluate(() => {
        const found = new Set(); const walker = document.createTreeWalker(document.querySelector("#view"), NodeFilter.SHOW_TEXT);
        for (let n; (n = walker.nextNode());) { const t = n.textContent.trim(); const p = n.parentElement; if (t.length > 1 && p && getComputedStyle(p).display !== "none" && !["SCRIPT", "STYLE"].includes(p.tagName)) found.add(t); }
        for (const e of document.querySelectorAll("#view [placeholder],#view [aria-label],#view [title]")) for (const k of ["placeholder", "aria-label", "title"]) { const v = e.getAttribute(k); if (v && v.length > 1) found.add(v); }
        return [...found];
      });
      // product and agent names (ATLAS, LEDGER ...) are written in capitals in every language
      // Curaçao is the correct English CLDR country name, not Turkish UI text.
      const englishCuracao = language === "en" && screen === "markets" ? new Intl.DisplayNames(["en"], { type: "region" }).of("CW") : null;
      const wrong = texts.filter((t) => t !== englishCuracao).filter((t) => !/^[A-Z0-9 ]+$/.test(t)).filter((t) => language === "en" ? TURKISH.test(t)
        : language === "tr" ? /^[A-Za-z][A-Za-z ,.'&()\/:-]{4,}$/.test(t) && ENGLISH.test(t) && !TURKISH.test(t)
        : (/[A-Za-z]{4,}/.test(t) && !(language === "ar" ? /[ء-ي]/ : /[Ѐ-ӿ]/).test(t) && ENGLISH.test(t)) || TURKISH.test(t));
      if (wrong.length) failures.push(`${language} ${screen}: ${wrong.slice(0, 4).join(" | ")}`);
      // #946 review 1: the "no exchange rate" line shows on the report (it was reading the i18n function instead of the totals)
      if (screen === "reports" && !(await page.getByTestId("report-missing-rate").count())) failures.push(`${language} reports: the missing-rate line is not shown`);
      await context.close();
    }
  }
  // #946 review F2: switch TR -> EN with the top-bar control on the report: the status filter options and the status cells follow (no reload)
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "tr-TR" });
    await context.addInitScript(() => { try { localStorage.setItem("bed4book.language", "tr"); localStorage.setItem("b4b-lang", "tr"); } catch {} });
    const page = await context.newPage();
    const profile = { userId: "u", id: "u", role: "system_admin", agencyId: null, language: "tr" };
    await page.route("**/api/**", (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname === "/api/auth/session") return route.fulfill({ json: { ...profile, authenticated: true } });
      if (pathname === "/api/me/language") return route.fulfill({ json: { language: JSON.parse(route.request().postData()).language } }); // the switch is saved first
      if (pathname === "/api/me") return route.fulfill({ json: profile });
      if (pathname === "/api/reports/sales") return route.fulfill({ json: { totals: { bookings: 1, countedBookings: 1, totalEur: "300.00", missingRate: 0 },
        items: [{ booking_no: "B4B-1", status: "pending", check_in: "2027-05-01", check_out: "2027-05-04", hotel_name: "Rixos Lara", seller: "Demo DMC", buyer: "Demo DMC", total: "300.00", currency: "EUR", total_eur: "300.00" }] } });
      return route.fulfill({ json: { items: [], totals: {}, modules: {} } });
    });
    await page.goto(origin + "/?page=reports");
    const cell = page.getByTestId("report-table").locator("tr").nth(1).locator("td").nth(1);
    await cell.waitFor(); if ((await cell.textContent()) !== "Bekliyor") failures.push("reports tr: status cell is " + (await cell.textContent()));
    // the top-bar language control: one dropdown on this line (#1541, S1-348), the user-menu buttons on older lines
    if (await page.getByTestId("hdr-lang").count()) await page.getByTestId("hdr-lang").selectOption("en");
    else { await page.locator("#userMenuToggle").click(); await page.getByTestId("lang-en").click(); }
    await page.waitForTimeout(800);
    const cellEn = page.getByTestId("report-table").locator("tr").nth(1).locator("td").nth(1); await cellEn.waitFor();
    if ((await cellEn.textContent()) !== "Pending") failures.push("reports tr -> en: the status cell stayed '" + (await cellEn.textContent()) + "'");
    const opts = await page.locator("#view select option").allTextContents();
    if (!opts.includes("Pending") || opts.includes("Bekliyor")) failures.push("reports tr -> en: status options " + opts.join("/"));
    await context.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.error("mixed-language text found:\n" + failures.join("\n")); process.exit(1); }
console.log("ok - " + SCREENS.length + " screens x 4 languages: no text in the wrong language");
