# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: site-header-fix-1.spec.cjs >> /: one logo and one language dropdown in the header
- Location: tests/site-header-fix-1.spec.cjs:5:3

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: locator.count: Test timeout of 30000ms exceeded.
```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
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
                  - radio "DMC" [ref=e47] [cursor=pointer]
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
                  - checkbox "Otel rezervasyonu" [ref=e62] [cursor=pointer]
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
            - alert [ref=e83]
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
  1  | // SITE-HEADER-FIX-1 (#1546, S1.30 §4.1-4.2, S1-322 / S1-348): every corporate-site page has ONE logo in the header and ONE language control, a dropdown in
  2  | // the header with the four languages (TR, EN, AR, RU), the same control and order as the app top bar.
  3  | const { test, expect } = require('@playwright/test');
  4  | for (const path of ['/', '/ai-first-solutions.html']) {
  5  |   test(`${path}: one logo and one language dropdown in the header`, async ({ page }) => {
  6  |     await page.goto(path); await page.waitForTimeout(600);
  7  |     const header = page.locator('header').first();
  8  |     // the header artwork paints the logo; the <img> is kept for the link but never painted as a second copy
  9  |     const painted = await header.locator('img').evaluateAll((imgs) => imgs.filter((i) => { const s = getComputedStyle(i); const r = i.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0 && r.width > 0; }).length);
  10 |     expect(painted, 'no second logo on top of the header artwork').toBe(0);
  11 |     const select = page.getByTestId('site-lang');
  12 |     await expect(select).toHaveCount(1);
  13 |     expect(await select.evaluate((el) => el.tagName)).toBe('SELECT');
  14 |     expect(await select.evaluate((el) => !!el.closest('header'))).toBe(true);
  15 |     expect(await select.locator('option').evaluateAll((o) => o.map((x) => x.value))).toEqual(['tr', 'en', 'ar', 'ru']); // app order, the four languages (S1-242 + S1-348; lead REJECTED review of #1551)
> 16 |     expect(await page.locator('[data-lang], .v2-langs, .pt-lang, [data-testid^="partner-lang-"]').count(), 'no other language control').toBe(0);
     |                                                                                                   ^ Error: locator.count: Test timeout of 30000ms exceeded.
  17 |     const before = await page.locator('html').getAttribute('lang');
  18 |     await select.selectOption(before === 'en' ? 'tr' : 'en');
  19 |     await expect(page.locator('html')).toHaveAttribute('lang', before === 'en' ? 'tr' : 'en');
  20 |     expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no sideways scroll').toBe(true);
  21 |   });
  22 | }
  23 | // S1-242 (lead REJECTED review of #1551): both pages speak TR / EN / AR / RU through the dropdown; AR turns the page right to left without sideways scroll
  24 | for (const [pagePath, sample] of [['/', { ar: 'اتصل بنا', ru: 'Контакты' }], ['/ai-first-solutions.html', { ar: 'اتصل بنا', ru: 'Контакты' }]]) {
  25 |   test(`${pagePath}: AR (right to left) and RU through the header dropdown`, async ({ page }) => {
  26 |     await page.goto(pagePath); await page.waitForTimeout(600);
  27 |     for (const code of ['ar', 'ru', 'tr']) {
  28 |       await page.getByTestId('site-lang').selectOption(code); await page.waitForTimeout(200);
  29 |       expect(await page.evaluate(() => document.documentElement.lang)).toBe(code);
  30 |       expect(await page.evaluate(() => document.documentElement.dir || 'ltr')).toBe(code === 'ar' ? 'rtl' : 'ltr');
  31 |       if (sample[code]) await expect(page.locator('header')).toContainText(sample[code]);
  32 |       expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  33 |     }
  34 |   });
  35 | }
  36 | 
```