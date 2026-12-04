// #730 SEARCH-F2: filter panel built from real response data; hidden groups stay hidden; chips, URL, mobile sheet, RTL.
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

// Eight deterministic offers. Today's response: price, category, board text, cancellation policy, payment terms only.
const base = [
  ["Alpha", "5", "All Inclusive", 900, 5], ["Beta", "5", "Half Board", 700, 0], ["Gamma", "4", "All Inclusive", 500, 5],
  ["Delta", "4", "Bed & Breakfast", 300, 0], ["Epsilon", "3", "Bed & Breakfast", 200, 5], ["Zeta", "3", "Half Board", 150, 0],
  ["Eta", "5", "Bed & Breakfast", 800, 5], ["Theta", "4", "Half Board", 400, 0],
];
const today = () => base.map(([name, category, board, total, days], i) => ({
  quoteId: "q" + i, hotel: { id: "h" + i, name: name + " Hotel", location: "Antalya", category }, room: { name: "Room" }, board,
  cancellationPolicy: { freeUntilDays: days }, paymentTerms: { dueDaysBeforeCheckIn: 7 }, checkIn: "2026-12-10", checkOut: "2026-12-13", rooms: 1, nationalities: ["TR"],
  total: String(total), currency: "EUR", payment: { currency: "EUR", total: String(total) },
}));
// After #729: normalised codes, amenity keys, explicit cancellation flag, distance.
const future = () => today().map((o, i) => ({ ...o, boardCode: ["AI", "HB", "AI", "BB", "BB", "HB", "BB", "HB"][i], freeCancellation: i % 2 === 0, amenities: ["wifi", "pool", "beach", "spa", "parking", "kidsclub", "fitness", "restaurant"].slice(0, 2 + (i % 7)), distanceKm: { centre: 1 + i, airport: null } }));

let browser;
async function open({ offers, locale = "en-US", width = 1440, height = 900, requests, status = "pending", voucherRequests = [], cancellationPolicy = null, cancelRequests = [], cancelError = false, financeMode = false, ledgerRequests = [] }) {
  const page = await browser.newPage({ viewport: { width, height }, locale });
  const lang = locale.slice(0, 2);
  await page.route("**/api/**", route => {
    const { pathname } = new URL(route.request().url());
    const profile = { id: "ag", userId: "ag", role: financeMode ? "system_admin" : "sub_agency", agencyId: "a1", language: lang };
    if (pathname === "/api/auth/session") return route.fulfill({ json: { ...profile, authenticated: true } });
    if (pathname === "/api/finance/balances") return route.fulfill({json:{items:[{party_kind:"ai_provider_payable",currency:"EUR",debit:0,credit:10,balance:-10}]}});
    if (pathname === "/api/finance/ledger") { ledgerRequests.push(new URL(route.request().url()).search); return route.fulfill({json:{entries:[{postedAt:"2026-11-01T00:00:00Z",kind:"expense",currency:"EUR",lines:[{partyKind:"expense",debit:10,credit:0}]}]}}); }
    if (pathname === "/api/me") return route.fulfill({ json: profile });
    if (pathname === "/api/agency/bookings" && route.request().method() === "POST") { requests.push(route.request().postDataJSON()); return route.fulfill({json:{id:"b1"}}); }
    const booking = {id:"b1",booking_no:"BK-1",hotel_name:"Alpha Hotel",status,cancellation_policy:cancellationPolicy,total:"1190.70",currency:"EUR",check_in:"2026-12-10",check_out:"2026-12-13",nights:[],history:[],payments:[]};
    if (pathname === "/api/agency/bookings/b1/cancel") { cancelRequests.push(pathname); if (cancelError) return route.fulfill({status:409,json:{error:"CANCEL_TEST_ERROR",message:"Cancellation rejected by server"}}); status = "cancelled"; return route.fulfill({json:{status:"cancelled"}}); }
    if (pathname === "/api/agency/bookings/b1/voucher") { voucherRequests.push(pathname); return route.fulfill({body:"%PDF-1.4",contentType:"application/pdf"}); }
    if (pathname === "/api/agency/bookings/b1") return route.fulfill({json:booking});
    if (pathname === "/api/agency/bookings") return route.fulfill({json:{items:[booking]}});
    if (pathname === "/api/agency/searches") return route.fulfill({ json: { results: offers, pagination: { page: 1, limit: 50, total: offers.length, hasMore: false } } });
    return route.fulfill({ json: { items: [] } });
  });
  if(financeMode){await gotoReady(page,origin+"/?page=finance");return page;}
  await gotoReady(page, origin + "/?page=search");
  await page.getByTestId("search-submit").click();
  await expect(page.getByTestId("result-card")).toHaveCount(offers.length);
  return page;
}
try {
  browser = await chromium.launch();
  for (const locale of ["tr-TR","en-US","ar-SA","ru-RU"]) {
    const requests = [];
    const page = await open({offers:today().slice(0,1),locale,requests});
    await page.getByTestId("book-button").first().click();
    const note = page.getByTestId("guest-operationNote");
    await expect(note).toBeVisible();
    expect(await note.evaluate(n=>n.required)).toBe(false);
    const first = page.getByTestId("guest-firstName");
    expect(await first.evaluate(n=>n.required)).toBe(true);
    for (const input of await page.locator("form [data-testid^=guest-]:not([data-testid=guest-operationNote])").all()) expect(await input.evaluate(n=>n.required)).toBe(true);
    await page.getByTestId("booking-submit").click();
    expect(requests).toHaveLength(0);
    expect(await first.evaluate(n=>n.validity.valueMissing)).toBe(true);
    expect(await first.evaluate(n=>n.validationMessage)).toBe({"tr-TR":"Bu alan zorunludur.","en-US":"This field is required.","ar-SA":"هذا الحقل مطلوب.","ru-RU":"Это обязательное поле."}[locale]);
    await first.fill("Test");
    await page.getByTestId("guest-lastName").fill("Guest");
    await page.getByTestId("guest-email").fill("test@example.com");
    await page.getByTestId("guest-phone").fill("5551234567");
    for (const input of await page.locator("[data-testid^='guest-other-']").all()) await input.fill("Guest");
    await page.getByTestId("booking-submit").click();
    await expect.poll(()=>requests.length).toBe(1);
    expect(requests[0].operationNote ?? "").toBe("");
    await page.close();
  }
  for (const locale of ["tr-TR","en-US"]) {
    const price = locale === "tr-TR" ? "1.190,70 EUR" : "1,190.70 EUR";
    const page = await open({offers:today().slice(0,1).map(o=>({...o,total:"1190.70",payment:{currency:"EUR",total:"1190.70"}})),locale,requests:[]});
    await expect(page.getByTestId("result-card").first()).toContainText(price);
    await page.getByTestId("result-detail").first().click();
    await expect(page.getByText((locale==="tr-TR"?"Toplam: ":"Total: ")+price,{exact:true})).toBeVisible();
    await page.getByTestId("book-button").first().click();
    await expect(page.getByText((locale==="tr-TR"?"Toplam: ":"Total: ")+price,{exact:true}).first()).toBeVisible();
    await gotoReady(page, origin + "/?page=bookings");
    await expect(page.getByTestId("booking-row").first()).toContainText(price);
    await page.getByTestId("booking-detail").first().click();
    await expect(page.locator("#view")).toContainText(price);
    await expect(page.getByText((locale==="tr-TR"?"Toplam: ":"Total: ")+price,{exact:true}).first()).toBeVisible();
    await page.close();
  }
  for (const locale of ["tr-TR","en-US","ar-SA","ru-RU"]) {
    const voucherRequests = [];
    const page = await open({offers:today().slice(0,1),locale,requests:[],voucherRequests});
    await gotoReady(page, origin + "/?page=booking-detail&id=b1");
    const voucher = page.getByTestId("voucher-button");
    await expect(voucher).toBeDisabled();
    await expect(page.getByTestId("proforma-button")).toBeEnabled();
    await expect(page.locator("#voucher-unavailable")).toHaveText({"tr-TR":"Voucher yalnızca onaylı rezervasyonda alınabilir.","en-US":"Voucher is available only for approved bookings.","ar-SA":"القسيمة متاحة فقط للحجوزات المؤكدة.","ru-RU":"Ваучер доступен только для подтверждённых бронирований."}[locale]);
    await voucher.evaluate(b=>b.click());
    expect(voucherRequests).toHaveLength(0);
    await page.close();
  }
  const approved = await open({offers:today().slice(0,1),requests:[],status:"approved"});
  await gotoReady(approved, origin + "/?page=booking-detail&id=b1");
  await expect(approved.getByTestId("voucher-button")).toBeEnabled();
  await expect(approved.locator("#voucher-unavailable")).toHaveCount(0);
  await approved.close();
  for (const cancellationPolicy of [{freeUntilDays:7,penaltyType:"percent",penaltyValue:25},null]) {
    const cancelRequests = [];
    const page = await open({offers:today().slice(0,1),locale:"tr-TR",requests:[],cancellationPolicy,cancelRequests});
    await gotoReady(page, origin + "/?page=booking-detail&id=b1");
    await page.getByTestId("cancel-button").click();
    const notice = page.locator("#view .notice").first();
    await expect(notice).toContainText(cancellationPolicy ? "Girişe 7 gün kalana kadar ücretsiz iptal; sonrasında: 25%." : "İptal koşulları mevcut değil.");
    if (!cancellationPolicy) await expect(notice.locator("p.muted")).toHaveText("İptal koşulları mevcut değil.");
    else await expect(notice.locator("p.muted")).toHaveCount(0);
    expect(cancelRequests).toHaveLength(0);
    await notice.getByRole("button",{name:"Vazgeç",exact:true}).click();
    expect(cancelRequests).toHaveLength(0);
    await page.close();
  }
  for (const cancelError of [false,true]) {
    const cancelRequests = [];
    const page = await open({offers:today().slice(0,1),locale:"tr-TR",requests:[],cancelRequests,cancelError});
    await gotoReady(page, origin + "/?page=booking-detail&id=b1");
    await page.getByTestId("cancel-button").click();
    await page.getByRole("button",{name:"Onayla",exact:true}).click();
    await expect.poll(()=>cancelRequests.length).toBe(1);
    if (cancelError) {
      await expect(page.getByText("Cancellation rejected by server",{exact:false})).toBeVisible();
      await expect(page.getByText("Rezervasyon başarıyla iptal edildi.",{exact:true})).toHaveCount(0);
      await expect(page.getByTestId("cancel-button")).toBeVisible();
    } else {
      await expect(page.getByText("Rezervasyon başarıyla iptal edildi.",{exact:true})).toBeVisible();
      await expect(page.getByTestId("cancel-button")).toHaveCount(0);
    }
    await page.close();
  }
  for (const [locale, expected] of [
    ["en-US","Try different dates or a longer stay. Minimum stay, release and stop-sale rules may affect availability."],
    ["tr-TR","Farklı tarihler veya daha uzun konaklama deneyin. Minimum konaklama, release ve stop-sale koşulları müsaitliği etkileyebilir."],
    ["ar-SA","جرّب تواريخ مختلفة أو إقامة أطول. قد تؤثر شروط الحد الأدنى للإقامة وفترة التحرير وإيقاف البيع على التوافر."],
    ["ru-RU","Попробуйте другие даты или более длительное проживание. Минимальный срок проживания, release и stop-sale могут влиять на доступность."]
  ]) {
    const page = await open({offers:[],locale,requests:[]});
    await expect(page.getByTestId("empty-availability-hint")).toHaveText(expected);
    await expect(page.locator(".results-main .empty > div")).toBeVisible();
    await page.close();
  }
  const filtered = await open({offers:today().slice(0,1),requests:[]});
  await filtered.getByTestId("filter-location").fill("No matching hotel");
  await expect(filtered.getByTestId("result-card")).toHaveCount(0);
  await expect(filtered.getByTestId("empty-availability-hint")).toHaveCount(0);
  await filtered.close();
  const english = await open({offers:today().slice(0,1),locale:"en-US",requests:[],status:"cancelled"});
  await gotoReady(english, origin + "/?page=bookings");
  await expect(english.getByTestId("booking-row").first()).toContainText("Cancelled");
  await expect(english.getByTestId("booking-row").first()).not.toContainText("İptal edildi");
  await expect(english.getByTestId("booking-detail").first()).toHaveText("Details");
  await english.close();
  for (const [locale,label] of [["en-US","Rooms and guests"],["tr-TR","Oda ve misafirler"],["ar-SA","الغرف والضيوف"],["ru-RU","Номера и гости"]]) {
    const page = await open({offers:today().slice(0,1),locale,requests:[]});
    await expect(page.getByText(label,{exact:true}).first()).toBeVisible();
    await expect(page.getByText("Misafirler & Oda",{exact:true})).toHaveCount(0);
    await page.close();
  }
  for (const width of [360,390]) {
    const page = await open({offers:today().slice(0,1),width,requests:[]});
    const logo = page.locator(".logo-link");
    const menu = page.locator("#menuToggle");
    await expect(logo).toBeVisible();
    await expect(menu).toBeVisible();
    const a = await logo.boundingBox(), b = await menu.boundingBox();
    expect(a.x).toBeGreaterThanOrEqual(0);
    expect(a.x+a.width).toBeLessThanOrEqual(width);
    expect(a.x+a.width<=b.x || b.x+b.width<=a.x || a.y+a.height<=b.y || b.y+b.height<=a.y).toBe(true);
    expect(await logo.evaluate(e=>getComputedStyle(e).backgroundImage)).toContain("bed4book-logo.png");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.close();
  }
  for(const [locale,payable,expense,range,previous] of [["en-US","AI provider payable","Expense","Select start date","Previous month"],["tr-TR","Yapay zekâ sağlayıcısına borç","Gider","Başlangıç tarihini seçin","Önceki ay"]]){
    const ledgerRequests=[];
    const page=await open({offers:[],locale,requests:[],financeMode:true,ledgerRequests});
    await expect(page.getByRole("cell",{name:payable,exact:true})).toBeVisible();
    await expect(page.getByRole("cell",{name:expense,exact:true}).first()).toBeVisible();
    await expect(page.getByText("ai_provider_payable",{exact:true})).toHaveCount(0);
    await expect(page.getByText("expense",{exact:true})).toHaveCount(0);
    await expect(page.locator("input[type=date]")).toHaveCount(0);
    await page.getByRole("textbox",{name:range}).click();
    await expect(page.locator(".b4b-calendar:visible")).toBeVisible();
    await expect(page.getByRole("button",{name:previous})).toBeEnabled();
    await page.getByRole("button",{name:previous}).click();
    const day=page.locator(".b4b-calendar:visible .b4b-calendar-grid button").first();
    await expect(day).toBeEnabled();
    await day.click();
    const from=await page.getByRole("textbox",{name:range}).inputValue();
    expect(from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await page.locator(".finance-filters button[type=submit]").click();
    await expect.poll(()=>ledgerRequests.at(-1)).toContain("from="+from);
    expect(ledgerRequests.at(-1)).not.toContain("&to=");
    await page.locator(".finance-filters > button.ghost").click();
    await page.locator(".finance-filters button[type=submit]").click();
    await expect.poll(()=>ledgerRequests.at(-1)).toBe("?book=operator");
    const end=page.getByRole("textbox",{name:locale==="en-US"?"Select end date":"Bitiş tarihini seçin"});
    await end.click();
    await page.locator(".b4b-calendar:visible .b4b-calendar-grid button").last().click();
    const to=await end.inputValue();
    expect(to).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await page.locator(".finance-filters button[type=submit]").click();
    await expect.poll(()=>ledgerRequests.at(-1)).toContain("to="+to);
    expect(ledgerRequests.at(-1)).not.toContain("from=");
    await page.getByRole("textbox",{name:range}).click();
    await page.getByRole("button",{name:previous}).click();
    await page.locator(".b4b-calendar:visible .b4b-calendar-grid button").first().click();
    const start=await page.getByRole("textbox",{name:range}).inputValue();
    await page.locator(".finance-filters button[type=submit]").click();
    await expect.poll(()=>ledgerRequests.at(-1)).toContain("from="+start);
    expect(ledgerRequests.at(-1)).toContain("to="+to);
    const filter=page.locator(".finance-filters");
    expect(await filter.evaluate(e=>getComputedStyle(e).flexWrap)).toBe("nowrap");
    await page.close();
  }
} finally {
  await browser?.close();
  await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));
}
