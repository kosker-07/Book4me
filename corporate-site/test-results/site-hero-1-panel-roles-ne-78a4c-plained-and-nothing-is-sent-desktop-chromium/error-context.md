# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: site-hero-1.spec.cjs >> panel: roles, needs, contact; missing input is explained and nothing is sent
- Location: tests/site-hero-1.spec.cjs:52:1

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: locator.check: Test timeout of 30000ms exceeded.
Call log:
  - waiting for getByTestId('partner-need-hotel')
    - locator resolved to <input type="checkbox" name="partner-need" data-testid="partner-need-hotel"/>
  - attempting click action
    - waiting for element to be visible, enabled and stable
    - element is visible, enabled and stable
    - scrolling into view if needed
    - done scrolling
    - performing click action
    - click action done
    - waiting for scheduled navigations to finish
    - navigations have finished

```

# Page snapshot

```yaml
- generic [ref=e1]:
  - banner [ref=e2]:
    - generic [ref=e3]:
      - link "BED4BOOK ana sayfa" [ref=e4] [cursor=pointer]:
        - /url: "#marketplace"
        - img "bed4book.com — hotel wholesale platform" [ref=e5]
      - navigation "Ana menü" [ref=e6]:
        - link "Ana Sayfa" [ref=e7] [cursor=pointer]:
          - /url: "#marketplace"
        - link "Hakkımızda" [ref=e8] [cursor=pointer]:
          - /url: "#about"
        - group [ref=e9]:
          - generic "Çözümler ⌄" [ref=e10] [cursor=pointer]
        - link "Yol Haritası" [ref=e11] [cursor=pointer]:
          - /url: "#roadmap"
        - link "İletişim" [ref=e12] [cursor=pointer]:
          - /url: "#contact"
        - generic [ref=e13]:
          - generic [ref=e14]: Dil / Language
          - combobox "Dil / Language" [ref=e15] [cursor=pointer]:
            - option "TR" [selected]
            - option "EN"
            - option "AR"
            - option "RU"
        - link "B2B Giriş" [ref=e16] [cursor=pointer]:
          - /url: https://agent.bed4book.com/app/
  - main [ref=e17]:
    - generic [ref=e19]:
      - generic [ref=e20]: GLOBAL SEYAHAT PAZARYERİ
      - generic [ref=e22]:
        - generic [ref=e23]:
          - heading "Ürün, teknoloji ve satış desteği tek platformda." [level=1] [ref=e24]
          - paragraph [ref=e25]: Otel, transfer ve tur ürünlerinizi tek yerden yönetin.
          - generic [ref=e26]:
            - link "B2B Giriş" [ref=e27] [cursor=pointer]:
              - /url: https://agent.bed4book.com/app/
            - link "Platformu Keşfet" [ref=e28] [cursor=pointer]:
              - /url: "#v2-solutions"
          - link "Pilot hedefi · Aralık 2026" [ref=e29] [cursor=pointer]:
            - /url: "#roadmap"
        - generic [ref=e30]:
          - img "Türkiye’den dünyaya temsili bağlantıları gösteren etkileşimli üç boyutlu küre" [ref=e32]
          - generic [ref=e34]:
            - button "Dönüşü durdur" [ref=e35] [cursor=pointer]
            - link "NASA Blue Marble" [ref=e36] [cursor=pointer]:
              - /url: https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-map/
        - region "Partnerimiz Olun" [ref=e38]:
          - heading "Partnerimiz Olun" [level=2] [ref=e40]
          - paragraph [ref=e41]: Üç kısa adımda bize ulaşın, ekibimiz size dönsün.
          - form "Partnerimiz Olun" [ref=e42]:
            - group "1 · Siz kimsiniz?" [ref=e43]:
              - generic [ref=e45]:
                - generic [ref=e46]:
                  - radio "DMC" [checked] [ref=e47] [cursor=pointer]
                  - generic [ref=e48]: DMC
                - generic [ref=e49]:
                  - radio "Acente" [ref=e50] [cursor=pointer]
                  - generic [ref=e51]: Acente
                - generic [ref=e52]:
                  - radio "Otel" [ref=e53] [cursor=pointer]
                  - generic [ref=e54]: Otel
                - generic [ref=e55]:
                  - radio "Teknoloji ortağı" [ref=e56] [cursor=pointer]
                  - generic [ref=e57]: Teknoloji ortağı
            - group "2 · Neye ihtiyacınız var?" [ref=e58]:
              - generic [ref=e60]:
                - generic [ref=e61]:
                  - checkbox "Otel rezervasyonu" [checked] [active] [ref=e62] [cursor=pointer]
                  - generic [ref=e63]: Otel rezervasyonu
                - generic [ref=e64]:
                  - checkbox "Teknoloji ve entegrasyon" [ref=e65] [cursor=pointer]
                  - generic [ref=e66]: Teknoloji ve entegrasyon
            - group "3 · İletişim bilgileriniz" [ref=e67]:
              - generic [ref=e69]:
                - generic [ref=e70]:
                  - generic [ref=e71]: Şirket adı
                  - textbox "Şirket adı" [ref=e72]
                - generic [ref=e73]:
                  - generic [ref=e74]: Yetkili kişi
                  - textbox "Yetkili kişi" [ref=e75]
                - generic [ref=e76]:
                  - generic [ref=e77]: E-posta
                  - textbox "E-posta" [ref=e78]
                - generic [ref=e79]:
                  - generic [ref=e80]: Telefon
                  - textbox "Telefon" [ref=e81]
              - paragraph [ref=e82]: E-posta veya telefondan biri yeterli.
            - alert [ref=e83]: Lütfen rolünüzü ve ihtiyacınızı seçin; şirket adı, yetkili kişi ve e-posta ya da telefon girin.
            - button "Gönder" [ref=e84]
    - region "Özellikler / Features" [ref=e85]:
      - list [ref=e87]:
        - listitem [ref=e88]: Merkezi Pazaryeri
        - listitem [ref=e89]: Akıllı Dağıtım
        - listitem [ref=e90]: Kontrat ve Fiyat Yönetimi
        - listitem [ref=e91]: API ve Entegrasyon
        - listitem [ref=e92]: Yapay Zekâ ve Otomasyon (onaylı akışlar)
        - listitem [ref=e93]: 7/24 Operasyon
    - generic [ref=e95]:
      - heading "Tanıtım videosu" [level=2] [ref=e96]
      - img "Video yakında / Video coming soon" [ref=e97]:
        - generic [ref=e98]: Yakında
    - generic [ref=e101]:
      - generic [ref=e102]:
        - generic [ref=e103]: BED4BOOK / ECOSYSTEM
        - heading "Turizm operasyonu ve satış için çözümler" [level=2] [ref=e104]
        - paragraph [ref=e105]: Platform operatörü dağıtım kurallarını yönetir. DMC'ler hem tedarik hem satın alma tarafında yer alabilir; ticari tarafların kimlikleri korunur.
      - generic [ref=e106]:
        - link "01 / MARKETPLACE Merkezi Pazaryeri Otel, transfer ve tur ürünlerinizi yetkili DMC ve alt acentelere açın. Ticari tarafların kimlikleri ve sözleşme koşulları korunur. Detayları keşfet →" [ref=e107] [cursor=pointer]:
          - /url: "#detail-marketplace"
          - generic [aria-hidden] [ref=e108]: ◉
          - generic [ref=e109]: 01 / MARKETPLACE
          - heading "Merkezi Pazaryeri" [level=3] [ref=e110]
          - paragraph [ref=e111]: Otel, transfer ve tur ürünlerinizi yetkili DMC ve alt acentelere açın. Ticari tarafların kimlikleri ve sözleşme koşulları korunur.
          - generic [ref=e112]: Detayları keşfet →
        - link "02 / DISTRIBUTION Akıllı Dağıtım Kontenjanı, fiyatı ve stop-sale koşullarını oda, tarih ve pazara göre dağıtın. Detayları keşfet →" [ref=e113] [cursor=pointer]:
          - /url: "#detail-distribution"
          - generic [aria-hidden] [ref=e114]: ⌁
          - generic [ref=e115]: 02 / DISTRIBUTION
          - heading "Akıllı Dağıtım" [level=3] [ref=e116]
          - paragraph [ref=e117]: Kontenjanı, fiyatı ve stop-sale koşullarını oda, tarih ve pazara göre dağıtın.
          - generic [ref=e118]: Detayları keşfet →
        - link "03 / CONTRACTS Kontrat ve Fiyat Yönetimi Kontrat koşullarını bir yerde tutun. Gelen SPO’nun hangi oda, tarih ve pazarlarda geçerli olduğunu kontrol edin. Cari, komisyon ve tahsilat takibi de aynı yerde. Detayları keşfet →" [ref=e119] [cursor=pointer]:
          - /url: "#detail-contracts"
          - generic [aria-hidden] [ref=e120]: ▤
          - generic [ref=e121]: 03 / CONTRACTS
          - heading "Kontrat ve Fiyat Yönetimi" [level=3] [ref=e122]
          - paragraph [ref=e123]: Kontrat koşullarını bir yerde tutun. Gelen SPO’nun hangi oda, tarih ve pazarlarda geçerli olduğunu kontrol edin. Cari, komisyon ve tahsilat takibi de aynı yerde.
          - generic [ref=e124]: Detayları keşfet →
        - link "04 / TECHNOLOGY API ve Entegrasyon Ürün, fiyat ve müsaitlik bilgisini sisteme yükleyin. Dış sistem bağlantıları, entegrasyonlar hazır oldukça açılır. Detayları keşfet →" [ref=e125] [cursor=pointer]:
          - /url: "#detail-technology"
          - generic [aria-hidden] [ref=e126]: ⌘
          - generic [ref=e127]: 04 / TECHNOLOGY
          - heading "API ve Entegrasyon" [level=3] [ref=e128]
          - paragraph [ref=e129]: Ürün, fiyat ve müsaitlik bilgisini sisteme yükleyin. Dış sistem bağlantıları, entegrasyonlar hazır oldukça açılır.
          - generic [ref=e130]: Detayları keşfet →
        - link "05 / AI Yapay Zekâ ve Otomasyon Talebi doğal dille iletin. Agent bir öneri hazırlar, eksik bilgiyi sorar; işlem onay kuyruğundan geçer. Detayları keşfet →" [ref=e131] [cursor=pointer]:
          - /url: "#detail-ai"
          - generic [aria-hidden] [ref=e132]: ✧
          - generic [ref=e133]: 05 / AI
          - heading "Yapay Zekâ ve Otomasyon" [level=3] [ref=e134]
          - paragraph [ref=e135]: Talebi doğal dille iletin. Agent bir öneri hazırlar, eksik bilgiyi sorar; işlem onay kuyruğundan geçer.
          - generic [ref=e136]: Detayları keşfet →
      - paragraph [ref=e137]: "Not: Bazı platform özellikleri geliştirme veya planlama aşamasındadır."
    - generic [ref=e139]:
      - heading "Rutin işler için örnek akış" [level=2] [ref=e140]
      - paragraph [ref=e141]: Hedefimiz, birkaç kişinin yürüttüğü rutin işlemleri agent ve otomasyonlarla karşılamak. Pilot sırasında tekrarlanan operasyonlara harcanan personel zamanını en az %80 azaltma hedefini ölçeceğiz.
      - generic [ref=e142]:
        - heading "Örnek iş akışı" [level=3] [ref=e143]
        - group "İş akışı örnekleri" [ref=e144]:
          - button "Otel SPO" [pressed] [ref=e145] [cursor=pointer]
          - button "Stop-sale" [ref=e146] [cursor=pointer]
        - list [ref=e147]:
          - listitem [ref=e148]: SPO geldi. Agent oteli, oda tipini, tarihleri, indirimi ve satış koşullarını çıkarır.
          - listitem [ref=e149]: Agent etkilenen fiyat ve pazarları gösterir. Eksik koşul varsa sorar.
          - listitem [ref=e150]: Yetkili onayıyla teklif satışa açılır ve işlem kaydedilir.
        - button "Onay sonucunu göster" [ref=e151]
        - status [ref=e152]
    - generic [ref=e154]:
      - heading "Yol Haritası" [level=2] [ref=e155]
      - paragraph [ref=e156]: Aşağıdaki tarihler planlama hedefidir. İlerleme, doğrulanmış teslimatlarla güncellenir.
      - generic [ref=e157]:
        - article [ref=e158]:
          - heading "İlk ticari sürümün yazılım ilerlemesi" [level=3] [ref=e159]
          - strong [ref=e160]: "%53"
          - progressbar "Yazılım ilerlemesi" [ref=e161]
          - paragraph [ref=e162]: 10/19 plan adımı doğrulandı. Her adım eşit ağırlıklı.
          - time [ref=e163]: "Son güncelleme: 17 Kasım 2026"
          - group [ref=e164]:
            - generic "Sürüm adımlarını gör" [ref=e165] [cursor=pointer]
        - article [ref=e166]:
          - heading "Kontrollü otel pilotu" [level=3] [ref=e167]
          - strong [ref=e168]: 3/7 pilot adımı
          - paragraph [ref=e169]: Hedef aralığının başlangıcına 16 gün kaldı.
          - group [ref=e170]:
            - generic "Pilot adımlarını gör" [ref=e171] [cursor=pointer]
      - generic [ref=e172]:
        - article [ref=e173]:
          - heading "Aralık 2026 · Otel pilotu" [level=3] [ref=e174]
          - paragraph [ref=e175]: Seçili iş ortaklarıyla ürün yükleme, fiyat, kontenjan, satış ve rezervasyon doğrulaması.
        - article [ref=e176]:
          - heading "Ocak 2027 · İlk ticari açılış" [level=3] [ref=e177]
          - paragraph [ref=e178]: Pilot sonuçları, finans ve canlıya geçiş kontrolleri tamamlandığında kademeli açılış.
        - article [ref=e179]:
          - heading "Şubat–Mart 2027 · Agent ve çok ürünlü satış" [level=3] [ref=e180]
          - paragraph [ref=e181]: Önce SPO, stop-sale ve fiyat onayları. Transfer ve tur akışları entegrasyonlar hazır oldukça.
    - generic [ref=e183]:
      - heading "İletişim" [level=2] [ref=e184]
      - paragraph [ref=e185]: Pilot, ürün tedariki, teknoloji entegrasyonu veya ticari iş ortaklığı için BED4BOOK ekibiyle iletişime geçin.
      - generic [ref=e186]:
        - strong [ref=e187]: Isa Köşker
        - text: — Kurucu
        - link "+90 532 725 31 07" [ref=e188] [cursor=pointer]:
          - /url: tel:+905327253107
        - text: ·
        - link "founder@bed4book.com" [ref=e189] [cursor=pointer]:
          - /url: mailto:founder@bed4book.com?subject=BED4BOOK%20Partnership
        - text: ·
        - link "www.bed4book.com" [ref=e190] [cursor=pointer]:
          - /url: https://www.bed4book.com
    - generic [ref=e192]:
      - heading "Hakkımızda" [level=2] [ref=e193]
      - paragraph [ref=e194]: BED4BOOK, seyahat şirketlerine ürün, teknoloji ve satış desteğini aynı platformda sunar. Otel, transfer ve tur ürünleri tek yerde yönetilir ve yetkili iş ortaklarına satışa açılır.
      - generic [ref=e195]:
        - article [ref=e196]:
          - heading "Ürün desteği" [level=3] [ref=e197]
          - paragraph [ref=e198]: Oda, transfer rotası ve tur kapasitesini tek yerde toplayın. Kontrat, tarih ve satış koşullarını ürünle birlikte yönetin.
        - article [ref=e199]:
          - heading "Teknoloji desteği" [level=3] [ref=e200]
          - paragraph [ref=e201]: Talebinizi kendi kelimelerinizle yazın. Agent değişikliği hazırlar, eksik koşulları sorar ve onaylanan işlemi sistem uygular. Günlük talep için Excel veya PDF hazırlama adımı kalkar.
        - article [ref=e202]:
          - heading "Satış desteği" [level=3] [ref=e203]
          - paragraph [ref=e204]: Fiyatı, pazarı ve satışa açık stoğu birlikte kontrol edin. Yeni fırsatları daha hızlı yayınlayın ve ekibin zamanını satış görüşmelerine ayırın.
  - contentinfo [ref=e205]:
    - generic [ref=e206]:
      - generic [ref=e207]: © 2026 BED4BOOK · Global Travel Marketplace & Technology
      - generic [ref=e208]:
        - text: Isa Köşker ·
        - link "+90 532 725 31 07" [ref=e209] [cursor=pointer]:
          - /url: tel:+905327253107
        - text: ·
        - link "founder@bed4book.com" [ref=e210] [cursor=pointer]:
          - /url: mailto:founder@bed4book.com
        - text: ·
        - link "www.bed4book.com" [ref=e211] [cursor=pointer]:
          - /url: https://www.bed4book.com
      - generic [ref=e212]: TRAVEL TECHNOLOGY | HOTEL MARKETPLACE | GLOBAL DISTRIBUTION
```

# Test source

```ts
  1   | // #1411 SITE-HERO-1 (owner order 28 Nov 13:40 + 13:55): the live design stays; the hero is headline | globe | "Partnerimiz Olun"; small removals; Hakkimizda moves to the bottom.
  2   | const { test, expect } = require('@playwright/test');
  3   | const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
  4   | const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  5   | test.beforeEach(({ isMobile }) => test.skip(isMobile, 'the shared phone emulation lays the page out at 1425 px because the dev server also serves header-unified.svg (the live image does not ship it); 390 px is checked in the desktop project'));
  6   | // CHANGED on purpose (SITE-HEADER-FIX-1 #1546, owner decision 29 Nov, S1-348): the header gains the ONE language dropdown (before B2B Giris); the rest of the header is byte-for-byte the same, pinned again below
  7   | // CHANGED on purpose again (#1551 REJ-FIX, S1-242): the dropdown gains AR and RU and the header strings gain data-ar / data-ru; with those two additions removed the header hashes to the previous pin 1d4c4d64…
  8   | const BASE_HEADER_SHA = 'c6e4002868f1add0b88db2323b67f5bd1354f2544f76ea0f30017dca6277db99'; // sha256 of the <header>...</header> markup of the base (= live) page minus ONE dropdown link, "Global İş Ortaklıkları" (owner order 28 Nov 18:15: Global is removed completely); base sha was bc8fdb79...
  9   | 
  10  | test('header markup equals the live base minus the removed Global dropdown link (logo, menu order, TR/EN, B2B Giris untouched)', () => {
  11  |   const header = html.match(/<header>.*?<\/header>/s)[0];
  12  |   expect(crypto.createHash('sha256').update(header).digest('hex')).toBe(BASE_HEADER_SHA);
  13  | });
  14  | test('menu order is exactly: Ana Sayfa, Hakkimizda, Cozumler, Yol Haritasi, Iletisim, B2B Giris', () => {
  15  |   const nav = html.match(/<nav class="b4b-menu".*?<\/nav>/s)[0];
  16  |   const wide = [...nav.matchAll(/<(?:a|span) class="b4b-wide"[^>]*>([^<]+)</g)].map((m) => m[1]);
  17  |   expect(wide).toEqual(['Ana Sayfa', 'Hakkımızda', 'Çözümler', 'Yol Haritası', 'İletişim']);
  18  |   expect(nav).toMatch(/<a class="btn" href="https:\/\/agent\.bed4book\.com\/app\/"[^>]*>B2B Giriş<\/a><\/nav>/);
  19  | });
  20  | test('removed texts are gone: no "Global baglantilarimiz" anywhere, no "Talebinizi yazin / Siz onaylayin" sentence in the hero, old panel name unused', async ({ page }) => {
  21  |   await page.goto('/'); await page.waitForTimeout(800);
  22  |   expect(await page.locator('body').innerText()).not.toMatch(/Global Ba[ğg]lant/i);
  23  |   expect(await page.locator('body').innerText()).not.toMatch(/Siz onaylay[ıi]n|Talebinizi yaz[ıi]n/i); // PREVIEW-QA-3 D2: also the #workflows heading
  24  |   expect(html).not.toMatch(/global-network|Başvuru Paneli|Talebinizi yazın, agent işlemi hazırlasın|Siz onaylayın|You approve\. BED4BOOK/);
  25  |   await page.getByTestId('site-lang').selectOption('en'); // CHANGED on purpose (S1-348): one dropdown in the header replaces the TR/EN buttons
  26  |   expect(await page.locator('body').innerText()).not.toMatch(/Our Global Connectivity/i);
  27  |   expect(await page.locator('body').innerText()).not.toMatch(/You approve|Write your request and let the agent/i);
  28  | });
  29  | for (const [w, h] of [[1440, 900], [1366, 768]]) {
  30  |   test('hero fits one screen at ' + w + 'x' + h + ': globe in the centre, Partnerimiz Olun on the right, no scrolling', async ({ page, isMobile }) => {
  31  |     test.skip(isMobile, 'desktop sizes only; phones stack the three blocks (checked below)');
  32  |     await page.setViewportSize({ width: w, height: h }); await page.goto('/'); await page.waitForTimeout(1500);
  33  |     const m = await page.evaluate(() => { const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; }; return { globe: r('.v3-globe'), panel: r('.pt'), copy: r('.v2-hero > div:first-child'), send: r('[data-testid=partner-send]'), vw: innerWidth }; });
  34  |     expect(m.globe.t).toBeGreaterThanOrEqual(0); expect(m.globe.b).toBeLessThanOrEqual(h); expect(m.panel.b).toBeLessThanOrEqual(h); expect(m.send.b).toBeLessThanOrEqual(h);
  35  |     const centre = (m.globe.l + m.globe.r) / 2; expect(Math.abs(centre - m.vw / 2)).toBeLessThan(m.vw * 0.12); // globe is in the middle
  36  |     expect(m.panel.l).toBeGreaterThan(m.globe.r - 4); expect(m.copy.r).toBeLessThan(m.globe.l + 4); // copy | globe | panel
  37  |     await expect(page.locator('.pt h2')).toHaveText('Partnerimiz Olun');
  38  |   });
  39  | }
  40  | test('Hakkimizda is the last section and the menu link still reaches it; no page error', async ({ page }) => {
  41  |   const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  42  |   await page.goto('/'); await page.waitForTimeout(800);
  43  |   const ids = await page.locator('main > section:not(.v2-detail)').evaluateAll((s) => s.map((e) => e.id));
  44  |   expect(ids[ids.length - 1]).toBe('about'); expect(ids).toContain('roadmap'); expect(ids).toContain('contact'); expect(ids).not.toContain('global-network');
  45  |   await page.locator('header nav a.b4b-wide[href="#about"]').click(); await expect(page.locator('#about')).toBeInViewport();
  46  |   expect(errors).toEqual([]);
  47  | });
  48  | test('Cozumler keeps its title and only claims V1 scope (no flight, no distribution-network promise)', async ({ page }) => {
  49  |   await page.goto('/'); const t = await page.locator('#v2-solutions').innerText();
  50  |   expect(t).toContain('Turizm operasyonu ve satış için çözümler'); expect(t).not.toMatch(/uçuş|yeni pazarlara ürün dağıtımı/i);
  51  | });
  52  | test('panel: roles, needs, contact; missing input is explained and nothing is sent', async ({ page }) => {
  53  |   let posted = 0; await page.route('**/api/public/applications', (r) => { posted++; r.fulfill({ status: 201, contentType: 'application/json', body: '{"id":"x"}' }); });
  54  |   await page.goto('/'); await page.waitForTimeout(800);
  55  |   await page.getByTestId('partner-send').click(); await expect(page.getByTestId('partner-error')).toContainText('rolünüzü ve ihtiyacınızı'); expect(posted).toBe(0);
> 56  |   await page.getByTestId('partner-role-dmc').check(); await page.getByTestId('partner-need-hotel').check();
      |                                                                                                    ^ Error: locator.check: Test timeout of 30000ms exceeded.
  57  |   await page.getByTestId('partner-company').fill('Test Travel'); await page.getByTestId('partner-person').fill('Test Kisi'); await page.getByTestId('partner-email').fill('not-an-email');
  58  |   await page.getByTestId('partner-send').click(); await expect(page.getByTestId('partner-error')).toContainText('geçerli'); expect(posted).toBe(0);
  59  | });
  60  | test('panel sends the contract of PR #1261 (type, details.needs, contact, language) and shows a thank-you', async ({ page }) => {
  61  |   let body; await page.route('**/api/public/applications', (r) => { body = r.request().postDataJSON(); r.fulfill({ status: 201, contentType: 'application/json', body: '{"id":"x"}' }); });
  62  |   await page.goto('/'); await page.waitForTimeout(800);
  63  |   await page.getByTestId('partner-role-hotel').check(); await page.getByTestId('partner-need-hotel').check(); await page.getByTestId('partner-need-tech').check(); await page.getByTestId('partner-tech-api').check();
  64  |   await page.getByTestId('partner-company').fill('Test Travel'); await page.getByTestId('partner-person').fill('Test Kisi'); await page.getByTestId('partner-phone').fill('+90 000 000 00 00');
  65  |   await page.getByTestId('partner-send').click(); await expect(page.getByTestId('partner-thanks')).toBeVisible();
  66  |   expect(body).toMatchObject({ type: 'both', details: { needs: ['api'], partnerRole: 'hotel' }, contact: { company: 'Test Travel', person: 'Test Kisi', phone: '+90 000 000 00 00' }, language: 'tr' });
  67  | });
  68  | test('panel: when the endpoint fails nothing is lost: a ready e-mail with every value', async ({ page }) => {
  69  |   await page.route('**/api/public/applications', (r) => r.abort());
  70  |   await page.goto('/'); await page.waitForTimeout(800);
  71  |   await page.getByTestId('partner-role-agency').check(); await page.getByTestId('partner-need-hotel').check();
  72  |   await page.getByTestId('partner-company').fill('Test Travel'); await page.getByTestId('partner-person').fill('Test Kisi'); await page.getByTestId('partner-email').fill('kisi@example.test');
  73  |   await page.getByTestId('partner-send').click(); await expect(page.getByTestId('partner-fallback')).toBeVisible();
  74  |   const href = await page.getByTestId('partner-mailto').getAttribute('href'); expect(href).toContain('mailto:founder@bed4book.com'); expect(decodeURIComponent(href)).toContain('Test Travel');
  75  |   await page.getByTestId('partner-back').click(); await expect(page.getByTestId('partner-company')).toHaveValue('Test Travel'); // the form comes back as it was typed
  76  | });
  77  | test('panel speaks TR, EN, AR (right to left) and RU through the one header dropdown; no own language buttons', async ({ page }) => {
  78  |   await page.goto('/'); await page.waitForTimeout(800);
  79  |   const titles = { en: 'Become a Partner', ar: 'كن شريكنا', ru: 'Станьте нашим партнёром', tr: 'Partnerimiz Olun' };
  80  |   // CHANGED on purpose (SITE-HEADER-FIX-1 #1546, S1-348): the panel has no own buttons; the header dropdown drives it. The original four-language assertions are unchanged
  81  |   await expect(page.locator('[data-testid^="partner-lang-"]')).toHaveCount(0);
  82  |   for (const [code, title] of Object.entries(titles)) { await page.getByTestId('site-lang').selectOption(code); await expect(page.locator('.pt h2')).toHaveText(title); await expect(page.locator('.pt')).toHaveAttribute('dir', code === 'ar' ? 'rtl' : 'ltr'); }
  83  |   await page.getByTestId('site-lang').selectOption('en'); // CHANGED on purpose (S1-348): one dropdown in the header replaces the TR/EN buttons
  84  |   await expect(page.locator('.pt h2')).toHaveText('Become a Partner');
  85  | });
  86  | test('at 390 px the three hero blocks stack and the panel fits the screen width', async ({ page, isMobile }) => {
  87  |   test.skip(isMobile, 'the phone project is not resized; the desktop project checks 390 px');
  88  |   await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/'); await page.waitForTimeout(1200);
  89  |   const box = await page.locator('.pt').boundingBox(); expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(390 + 1);
  90  |   await page.locator('.pt').scrollIntoViewIfNeeded(); await expect(page.getByTestId('partner-send')).toBeVisible();
  91  | });
  92  | test('PREVIEW-QA-3 D1: the page never scrolls sideways (header ribbon is clipped) at 1440, 1366 and 390', async ({ page }) => {
  93  |   for (const w of [1440, 1366, 390]) { await page.setViewportSize({ width: w, height: 900 }); await page.goto('/'); await page.waitForTimeout(1500); expect(await page.evaluate(() => document.documentElement.scrollWidth), 'scrollWidth at ' + w).toBeLessThanOrEqual(w); }
  94  | });
  95  | test('owner order 28 Nov 18:15: no Global partnership section, card, link or text; no flight claim anywhere; Iletisim is only founder@bed4book.com', async ({ page }) => {
  96  |   expect(html).not.toMatch(/detail-global|Global İş Ortakl|Global Partnership|Global Partner Network|Global bağlant|Global Bağlant/i);
  97  |   expect(html).not.toMatch(/[Uu]çuş|[Ff]light/); // flights are not in V1: hero, about, cards, roadmap, workflow example, milestones
  98  |   await page.goto('/#detail-global'); await page.waitForTimeout(600);
  99  |   expect(await page.locator('main > section:not(.v2-detail):visible').count()).toBeGreaterThan(3); // the page still shows normally (the removed hash is not a detail page)
  100 |   expect(await page.locator('body').innerText()).not.toMatch(/Global İş Ortakl|Global bağlant/i);
  101 |   expect(await page.locator('#v2-solutions a.v2-glass-link').count()).toBe(5); // the Cozumler cards without the Global one
  102 |   const contact = await page.locator('#contact').innerText(); expect(contact).toContain('founder@bed4book.com');
  103 |   // CHANGED on purpose (SITE-HOME-2 #1560, owner decision 29 Nov, S1.30 §5.8 / S1-366): the contact section now also shows the founder's phone and the site address;
  104 |   // the 28 Nov rule (one e-mail only, no other address) still holds for e-mail
  105 |   expect([...new Set(contact.match(/[\w.+-]+@[\w-]+\.[\w.]+/g))]).toEqual(['founder@bed4book.com']); expect(contact).toContain('+90 532 725 31 07');
  106 | });
  107 | 
```