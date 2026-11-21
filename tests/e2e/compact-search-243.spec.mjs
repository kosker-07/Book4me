import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.BASE_URL || "http://127.0.0.1:3000";
const viewports = [
  { width: 1440, height: 900 },
  { width: 1366, height: 768 },
  { width: 768, height: 900 },
  { width: 390, height: 844 },
];
const products = [
  { name: "Oteller", filters: ["Konsept", "Yıldız", "İptal koşulu", "Fiyat aralığı"] },
  { name: "Paketler", filters: ["Yıldız", "İptal koşulu", "Fiyat aralığı"] },
  { name: "Transfer", filters: ["Araç tipi", "Transfer tipi"],
    fields: { "Alış noktası": "Antalya", "Bırakış noktası": "Belek", "Tarih": "2030-06-15", "Saat": "12:00" } },
  { name: "Turlar", filters: ["Tur tipi", "Dil"],
    fields: { "Bölge / Tur": "Antalya", "Tur tarihi": "2030-06-15" } },
  { name: "Uçuşlar", filters: ["Kabin", "Aktarma"],
    fields: { "Kalkış": "IST", "Varış": "AYT", "Gidiş": "2030-06-15", "Dönüş": "2030-06-18" } },
];

async function openSearch(page) {
  // Keep the UI regression independent of database state and supplier availability.
  await page.route("**/api/auth/session", route =>
    route.fulfill({ json: { authenticated: true, userId: "compact-search", role: "back_office" } }));
  await page.route("**/api/ai/agents", route => route.fulfill({ json: { agents: [] } }));
  await page.goto(base + "/app/?page=search");
  await page.getByRole("tablist", { name: "Ürün türü" }).waitFor();
}

async function checkLayout(page, tab, panel, product, viewport) {
  const issues = [];
  const submit = panel.locator('button[type="submit"]');
  const submitBox = await submit.boundingBox();
  assert.ok(submitBox, "Search action is visible");

  const overflow = await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (overflow > 1) issues.push(`page overflows horizontally by ${overflow}px`);

  const desktop = viewport.width >= 1366;
  const tabsBox = await page.getByRole("tablist").boundingBox();
  const strip = panel.getByRole("region", { name: "Seçili uçuş" });
  const stripHeight = await strip.count() ? (await strip.boundingBox())?.height ?? 0 : 0;
  const controls = [];
  let bottom = submitBox.y + submitBox.height;

  for (const label of product.filters) {
    const filter = panel.getByRole("combobox", { name: label, exact: true })
      .or(panel.getByRole("textbox", { name: label, exact: true }))
      .or(panel.getByRole("spinbutton", { name: label, exact: true }));
    if (!(await filter.count()) || !(await filter.first().isVisible())) {
      issues.push(`${label} is not visible by default`);
      continue;
    }
    const visible = filter.filter({ visible: true });
    const box = await visible.boundingBox();
    controls.push({ label, control: visible });
    bottom = Math.max(bottom, box.y + box.height);
    if (box.x < -1 || box.x + box.width > viewport.width + 1)
      issues.push(`${label} extends outside the viewport horizontally`);
    if (desktop && (box.y < 0 || box.y + box.height > viewport.height))
      issues.push(`${label} is outside the initial desktop viewport`);
  }

  // The selected-flight strip is retained above the package form.
  const toolbarHeight = bottom - tabsBox.y - stripHeight;
  if (desktop && toolbarHeight > 180)
    issues.push(`tabs and controls occupy ${Math.round(toolbarHeight)}px (target 180px)`);

  const pending = [...controls, { label: "Search", control: submit }];
  await tab.focus();
  for (let index = 0; index < 80 && pending.length; index++) {
    await page.keyboard.press("Tab");
    for (let candidate = pending.length - 1; candidate >= 0; candidate--) {
      if (await pending[candidate].control.evaluate(control => control === document.activeElement))
        pending.splice(candidate, 1);
    }
  }
  if (pending.length) issues.push(`Tab does not reach ${pending.map(({ label }) => label).join(", ")}`);
  return issues;
}

async function checkSearch(page, panel, product) {
  const submit = panel.locator('button[type="submit"]');
  if (product.name === "Oteller") {
    const location = panel.getByTestId("search-location");
    const stay = panel.getByTestId("search-dates");
    await location.fill("Antalya");
    await page.route("**/api/agency/searches", route => route.fulfill({ json: { results: [] } }));
    const request = page.waitForRequest(req =>
      new URL(req.url()).pathname === "/api/agency/searches" && req.method() === "POST");
    await submit.click();
    const payload = (await request).postDataJSON();
    assert.equal(payload.location, "Antalya");
    assert.equal(payload.checkIn, await stay.getAttribute("data-checkin"));
    assert.equal(payload.checkOut, await stay.getAttribute("data-checkout"));
    assert.equal(payload.rooms, 1);
    assert.deepEqual(payload.roomOccupancies, [{ adults: 2, children: 0, childAges: [] }]);
    assert.deepEqual(payload.nationalities, ["TR"]);
    await panel.getByText("Bu koşullarda sonuç bulunamadı.", { exact: true }).waitFor();
    return;
  }
  if (product.name === "Paketler") {
    await panel.getByRole("region", { name: "Seçili uçuş" }).waitFor();
  } else {
    const form = panel.locator("form");
    const status = panel.getByRole("status");
    assert.equal(await form.evaluate(element => element.checkValidity()), false);
    await submit.click();
    assert.match(await status.innerText(), /bağlı servis bulunmuyor/i);
    for (const [label, value] of Object.entries(product.fields)) {
      await form.getByLabel(label, { exact: true }).fill(value);
    }
    assert.equal(await form.evaluate(element => element.checkValidity()), true);
  }
  await submit.click();
  await panel.getByText(/servisi (henüz )?bağlı değil/i).waitFor();
}

async function checkHotelFilters(page) {
  const panel = page.getByRole("tabpanel", { name: "Oteller", exact: true });
  const offers = [
    { quoteId: "1", hotel: { name: "Bir", category: 4 }, board: "BB", currency: "EUR", total: 100 },
    { quoteId: "2", hotel: { name: "İki", category: 5 }, board: "HB", currency: "EUR", total: 200 },
    { quoteId: "3", hotel: { name: "Üç", category: 5 }, board: "HB", currency: "USD", total: 300 },
  ].map(offer => ({
    ...offer, checkIn: "2030-06-15", checkOut: "2030-06-16", rooms: 1,
    cancellationPolicy: { freeUntilDays: Number(offer.quoteId) },
  }));
  await page.route("**/api/agency/searches", route => route.fulfill({ json: { results: offers } }));
  await panel.getByTestId("search-submit").click();
  const cards = panel.getByTestId("result-card");
  await cards.nth(2).waitFor();
  const filters = panel.getByRole("group", { name: "Filtreler" });
  const currency = filters.getByRole("combobox", { name: "Para birimi" });
  const min = filters.getByRole("spinbutton", { name: "Asgari fiyat" });
  const max = filters.getByRole("spinbutton", { name: "Fiyat aralığı" });
  assert.equal(await max.isEditable(), false, "Mixed currencies require a currency selection");
  await currency.selectOption("EUR");
  await min.fill("150");
  await max.fill("250");
  assert.equal(await cards.count(), 1);
  assert.equal(await cards.first().getByRole("heading").innerText(), "İki");
  await filters.getByRole("combobox", { name: "Yıldız" }).selectOption("4");
  await panel.getByText("Bu koşullarda sonuç bulunamadı.", { exact: true }).waitFor();
}

const failures = [];
const browser = await chromium.launch();
try {
  for (const viewport of viewports) {
    const page = await browser.newPage({ viewport, locale: "tr-TR" });
    const pageErrors = [];
    page.on("pageerror", error => pageErrors.push(error.message));
    try {
      await openSearch(page);
      for (const product of products) {
        const tab = page.getByRole("tab", { name: product.name, exact: true });
        await tab.press("Enter");
        assert.equal(await tab.getAttribute("aria-selected"), "true");
        const panel = page.getByRole("tabpanel", { name: product.name, exact: true });
        await panel.waitFor();
        await page.evaluate(() => window.scrollTo(0, 0));
        const issues = await checkLayout(page, tab, panel, product, viewport);
        const context = `${product.name} at ${viewport.width}×${viewport.height}`;
        failures.push(...issues.map(issue => `${context}: ${issue}`));
        await checkSearch(page, panel, product);
        console.log(`${context}: search behavior passed; ${issues.length} layout failure(s)`);
      }
      if (viewport.width === 1366) {
        const menu = page.locator("#menuToggle");
        const sidebar = page.locator("#sidebar");
        await menu.click();
        assert.equal(await menu.getAttribute("aria-expanded"), "false");
        assert.equal(await sidebar.isVisible(), false);
        await menu.click();
        assert.equal(await sidebar.isVisible(), true);

        await page.getByRole("tab", { name: "Oteller", exact: true }).click();
        await page.getByTestId("search-location").fill("");
        await checkHotelFilters(page);
      }
      assert.deepEqual(pageErrors, [], "Uncaught browser errors");
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], "Compact search layout regressions");
