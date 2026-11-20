# P5 — Otel ürünü: SPO / erken rezervasyon, kombinasyon fiyatları, Excel yükleme, fiyat analizi

Analysis only. No product code. Backlog item from `docs/BED4BOOK_IS_PLANI.md` (Phase 5, S1.3):
"SPO / EB / stop-sale · combination prices · location database · .xls/.csv/Crystal import ·
market from the file · price analysis".

Spec source: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` § S1.3 (DMC paneli, My Products),
plus the rules that constrain it: § S1.1 step 5, § S1.13 (benchmark), § S1.8. Flight and transfer are
out of scope (TR1 is #223, flight is FL1/#234).

Branch: `analysis/p5-hotel-product`. Base: `claude/clever-thompson-awnwcc` (head `3a83cf1` at writing).
Format follows `docs/analysis/O5_admin_gate.md`.

## Step 1 — kural kural: ne var, ne YOK

### Okuma kapsamı (yalnız ada göre)

| Alan | Dosya |
| --- | --- |
| Sunucu fiyat zinciri | `server/app.ts` — `stayRestriction` (L299), `saleNightMinor` (L522), `nightNets` (L530), `currentTotalMinor` (L580), rezervasyon fiyat kontrolü (L707) |
| Kombinasyon (occupancy) fiyatı | `server/migrations/022_occupancy_pricing.sql`, `server/occupancy-pricing.ts` — `parseOccupancyKey`, `priceForOccupancy` |
| Pazar yeri zinciri | `server/pricing.ts` — `priceMarketplaceChain`, `priceCandidate`, `chooseWinners`, `platformFeeMinor` |
| Excel / CSV / PDF yükleme | `server/contract-import-routes.ts`, `server/contract-import/excel-reader.ts`, `grid-reader.ts`, `plan.ts`, `pdf-reader.ts` |
| Milliyet / pazar | `server/migrations/006_contracts_nationality.sql` (`market_groups`, `market_group_members`, `contract_nationality_rules`) |
| Stop-sale | `server/admin-routes.ts` — rate plan `active` alanı ve audit aksiyonu (L312) |
| Raporlar | `server/report-routes.ts` — `GET /api/reports/sales`, `GET /api/reports/sales.csv` |
| Modül anahtarları | `server/permissions.ts` — `MODULES`, `TOGGLE_GATED` (L43: `flight`, `hr`, `benchmark`) |
| Demo davranışı (referans) | `src/domain/product.js` (`PD.SPOT` L7, `PD.spoFor` L50, `PD.spoAdd` L51, `PD.stopAdd` L60, `PD.occM` L109, `PD.perOK` L110, `PD.baseN` L111, `PD.stayT` L114), `src/readers/xlparse.js` (`XP.occP` L12, `occ1` L13), `src/ui/v-product.js` (SPO sekmesi L70-72, fiyat zinciri L118-124) |
| Mevcut testler | `tests/server/contract-import-plan.test.ts`, `contract-import.integration.test.ts`, `contract-excel.test.ts`, `occupancy-pricing.test.ts`, `marketplace-price-chain.test.ts`, `marketplace-price-chain.integration.test.ts`, `tests/u006-crystal.js`, `tests/u007-pazar.js` |

### Tablodan önce belirleyici olgular

1. **Sunucu fiyat zinciri hazır ve kombinasyon fiyatını zaten biliyor.** `inventory_daily` satırı
   `min_stay`, `release_days` ve `occupancy_prices jsonb` taşır (migration 022). `stayRestriction`
   giriş gecesinde min-stay ve release kontrolü yapar; `nightNets` oda düzeni için
   `occupancy_prices`'tan gecelik oda fiyatı seçer; `saleNightMinor` net → satış (markup) çevirir;
   `currentTotalMinor` seyahat toplamını üretir ve rezervasyon anında tekrar hesaplayıp
   `PRICE_CHANGED` verir (L707). Bu zincir SPO indirimi, erken rezervasyon ve tarih aralıklı
   stop-sale için **mevcut genişleme noktasıdır**; değişiklik bu fonksiyonların girdisine eklenir.
2. **Demo SPO'yu tam olarak tanımlıyor, sunucuda yok.** Demo SPO kaydı
   `{type, pct, minN, sf, st, bf, bt, rooms, on}`: konaklama aralığı (`sf/st`), satış aralığı
   (`bf/bt`), minimum gece, oda kapsamı ve yüzde indirim. `PD.SPOT` türleri
   "Erken rezervasyon, Son dakika, Uzun konaklama, Balayı, İndirim" — **erken rezervasyon ayrı bir
   tablo değil, SPO'nun bir türüdür** (satış aralığı bugünden ileriye bakar). Uygulama sırası
   `PD.stayT` içinde: sezon fiyatı → pazar (milliyet) düzeltmesi → en yüksek uyan SPO indirimi →
   platform payı. Sunucuda bu adımlardan yalnız markup/platform payı (`pricing.ts`) vardır.
3. **Stop-sale sunucuda yalnız "rate plan pasif" demek.** `PATCH` rate plan `active` alanını
   çevirir ve audit'e `rate_plan.stop_sale` / `rate_plan.reactivated` yazar (`admin-routes.ts:312`).
   Tarih aralığı, oda bazı veya "belirli geceler kapalı, otel açık" durumu yok. Demo bunu
   `PD.stopAdd(hid, rooms, from, to, note)` ile gece listesi olarak tutar (`product.js:60`).
4. **Kombinasyon fiyatı sunucuda kısmen var.** Excel okuyucusu "2 PAX + 1 chd (00-11,99)" gibi
   etiketleri `occupancy(key)` ile ayrıştırır (`grid-reader.ts:212`, bilinmeyen etiket
   `UNKNOWN_OCCUPANCY` uyarısıyla atlanır), planlayıcı `occupancyPrices` + `minStays` + `releases`
   üretir (`plan.ts:10-11,40-48`). Demo ~140 yazımı çevirir (`xlparse.js occ1`). Eksik olan:
   taban fiyat ↔ kombinasyon türetme katsayısı ("baz fiyat değişince kombinasyonları katsayıyla
   güncelle", `v-product.js:124`) ve form/UI tarafı.
5. **Excel yükleme iki fazlı ve deterministik.** `POST /api/contracts/import/preview` yalnızca
   önizleme saklar; `POST /api/contracts/import/:id/confirm` tek transaction'da yazar; hatalı satır
   `errors[]` ile listelenir ve yayına çıkmaz. Sahiplik `ownerFor()` ile 404'e eşlenir.
   Format desteği xlsx (zip), csv grid ve metin PDF'tir; Crystal dosyası ayrı bir kod yolu değil
   (demo `tests/u006-crystal.js` bunu kapsar).
6. **"Dosyadan gelen pazar/milliyet" yok.** Okuyucu `name, region, concept, currency` alır
   (`GridHotel`); `contract_nationality_rules` tablosu vardır ama yükleme onu doldurmaz.
   Demo pazar kuralını (`h.mk.mode/list/adj`) ayrı ekrandan yönetir (`v-product.js` "Pazar ve iptal").
7. **Fiyat analizi yok.** Tek rapor `sales` ve `sales.csv`'dir; otel fiyat karşılaştırması/benchmark
   için `permissions.ts:43`'te anahtar (`benchmark`) vardır, arkasında route yoktur.

### Tablo: şartname cümlesi → test ID → mevcut `file:symbol` veya NOT BUILT → mevcut test

| # | Şartname / plan cümlesi | Test ID | Mevcut yer: sembol | Mevcut test |
| --- | --- | --- | --- | --- |
| 1 | S1.3: "Kendi otellerini, kontratlarını, fiyat ve allotment girişlerini, **SPO/EB**/stop-sale durumlarını yükleme/yönetme" | S1-020, S1-021 | Demo: `src/domain/product.js` — `PD.spoFor`, `PD.spoAdd`, `PD.spoTog`, `PD.spoDel`, `PD.SPOT`; UI `src/ui/v-product.js` — `VP.hSpo` (L70-72). Sunucu: **NOT BUILT** (SPO tablosu, route, fiyata uygulama yok) | Demo: `tests/u007-pazar.js` (dolaylı). Sunucu: **NONE** |
| 2 | Erken rezervasyon (EB) = bugünden ileri satış penceresi olan SPO | S1-021 | Demo: `PD.spoAdd` — `bf/bt` satış aralığı + `PD.spoFor` tarih filtresi; `PD.SPOT[0] = "Erken rezervasyon"`. Sunucu: **NOT BUILT** | Demo: `tests/u007-pazar.js`. Sunucu: **NONE** |
| 3 | Stop-sale: seçili oda/geceler satışa kapalı, otel açık kalır | S1-021 | Demo: `PD.stopAdd` (`product.js:60`), gece listesi `h.stops[].stop`. Sunucu: yalnız rate plan `active` bayrağı — `server/admin-routes.ts:309-314` (`rate_plan.stop_sale` audit) | Sunucu: `tests/server/hotel-inventory-verification.integration.test.ts` (pasif plan aramada çıkmaz). Tarih/oda bazlı stop-sale: **NONE** |
| 4 | Kombinasyon fiyatı: misafir düzenine (yetişkin + çocuk yaşı) uyan gecelik oda fiyatı | S1-021, S1-022 (izolasyon) | Sunucu: `inventory_daily.occupancy_prices` (migration 022), `server/occupancy-pricing.ts` — `parseOccupancyKey`, `priceForOccupancy`, `server/app.ts` — `nightNets` (L530); yükleme: `grid-reader.ts:212` `occupancy(key)`, `plan.ts` `occupancyPrices/minStays/releases` | `tests/server/occupancy-pricing.test.ts`, `tests/server/contract-import-plan.test.ts` |
| 5 | Baz fiyat değişince kombinasyon fiyatlarını katsayıyla güncelle | S1-021 | Demo: `src/ui/v-product.js:124` `M.rc` (katsayı ile güncelle). Sunucu: **NOT BUILT** (kalendar PUT toplu upsert yalnız girdiyi yazar) | **NONE** |
| 6 | Fiyat zinciri: taban → pazar düzeltmesi → indirim → markup → platform payı; mevcut oranlar için değişmez | S1-030, S1-035; S1-155 (uçuş ikizi) | Demo: `PD.stayT` (`product.js:114`). Sunucu: `server/pricing.ts` — `priceMarketplaceChain`, `priceCandidate`, `chooseWinners`, `platformFeeMinor`; `app.ts` — `currentTotalMinor` (L580), `saleNightMinor` (L522) | `tests/server/marketplace-price-chain.test.ts`, `marketplace-price-chain.integration.test.ts` |
| 7 | Excel/CSV/Crystal yükleme: geçerli satırlar yüklenir, hatalı satır listelenir ve yayına çıkmaz | S1-151 (uçuş ikizi), S1-005 (dosya izolasyonu) | Sunucu: `contract-import-routes.ts` preview/confirm, `plan.ts` — `planHotel`, `rowCount`, `MAX_ROWS_PER_IMPORT`, `grid-reader.ts` — `readGridPreview`, `skipped[]`, `GridWarning`; xlsx: `excel-reader.ts` — `zipMember`, `readExcelPreview`; PDF: `pdf-reader.ts` — `readPdfPreview` | `tests/server/contract-import-plan.test.ts`, `contract-import.integration.test.ts`, `contract-excel.test.ts`, `contract-pdf.test.ts` |
| 8 | Yükleme boyut/satır sınırı ve yabancı DMC dosyası 404 | S1-005, S1-002 | `contract-import-routes.ts` — `MAX_BYTES` (10 MB), `ownerFor()` (404 eşlemesi), `scope()` | `tests/server/contract-import.integration.test.ts` |
| 9 | "Dosyadan gelen pazar" (market from the file) | S1-021, S1-003 (rapor/arama izolasyonu) | **NOT BUILT.** `GridHotel` yalnız `region/concept/currency` taşır; `contract_nationality_rules` (006) yükleme ile dolmaz | **NONE** |
| 10 | Konum veritabanı (region/city eşlemesi) | S1-020 | Demo: `src/readers/xlparse.js` — `xIndex`, `xRegion` (INDEX sayfası → bölge). Sunucu: `GridHotel.region` metin olarak saklanır; ayrı konum tablosu **NOT BUILT** | Demo: `tests/u006-crystal.js`. Sunucu: **NONE** |
| 11 | Fiyat analizi (otel fiyat karşılaştırması / kârlılık) | S1-135 (benchmark yetkisi), S1-023 (DMC rapor kapsamı) | **NOT BUILT.** Yalnız `server/report-routes.ts:51,61` satış raporu; `permissions.ts:43` `benchmark` anahtarı var, route yok | `tests/server/f7-support-mode.integration.test.ts` (yalnız sales.csv) |
| 12 | Tüm okuma/yazma tenant + sahiplik denetimli; yabancı ID eşdeğer 404 | S1-002, S1-003, S1-022 | `server/http.ts` oturum/rol; `ownerFor`, `ownedHotel` deseni (`admin-routes.ts`) | `tests/server/dmc-isolation.integration.test.ts` |

### Kısa boşluk özeti (Step 2'nin girdisi)

1. SPO tablosu + route + `currentTotalMinor` içinde indirim adımı yok (satır 1-2).
2. Tarih/oda bazlı stop-sale yok; plan pasifleştirme kaba bir vekil (satır 3).
3. Kombinasyon fiyatı okuma ve yazma var, katsayılı toplu güncelleme ve form girişi yok (satır 5).
4. Yükleme pazar/milliyet bilgisini taşımıyor (satır 9); konum tablosu yok (satır 10).
5. Fiyat analizi hiç yok; `benchmark` anahtarı boş (satır 11).
6. Demo'daki SPO/stop-sale davranışı tek referanstır; sunucu testi yoktur (satır 1-3).

## Step 2 — boşluklar, şema ihtiyacı, yapım sırası

Para birimi kuralı: bütün tutarlar **minor units** (kuruş/cent) tam sayıdır; yüzde ve katsayılar
ondalık metin olarak saklanır, hesaplama tam sayı üzerinden yapılır. Mevcut oranlar için fiyat
zinciri **değişmez**: `marketplace-price-chain` testleri ve `currentTotalMinor` toplamları aynı kalır.

### P5-G1 — SPO ve erken rezervasyon (S1-021, S1-022)

**Bugün:** sunucuda SPO yok. Demo davranışı `PD.spoAdd` / `PD.spoFor` / `PD.stayT`.

Given bir otel ve rate planı, SPO kaydı `{type, pct, minN, sf, st, bf, bt, rooms[], on}` alanlarıyla
yönetilir (type = Erken rezervasyon | Son dakika | Uzun konaklama | Balayı | İndirim).
When arama girişi `sf..st` aralığında, satış tarihi `bf..bt` aralığında, gece sayısı `minN` üstünde ve
oda kapsamı uyuyorsa, Then uyan tekliflerden **en yüksek `pct`** uygulanır ve toplam
`currentTotalMinor` içinde indirimli döner.
Given uyan teklif yoksa, Then toplam bugünkü değerle **birebir aynı** olur (regresyon).
Given rezervasyon snapshot'ı alınmışsa, Then snapshot uygulanan `spo_id` + `pct` taşır; sonradan
teklif değişse de snapshot değişmez; rezervasyon anındaki yeniden hesap aynı sonucu verir, aksi
halde `PRICE_CHANGED`.
Given başka DMC'nin SPO'su, Then liste/arama/rapor/404 kuralı § S1.1 step 5 ile aynıdır.

**Şema:** yeni tablo `special_offers` (otel, tip, pct, min geceler, konaklama/satış aralığı, oda
kapsamı `special_offer_rooms`, aktif). Rezervasyon fiyat snapshot'ına teklif referansı + pct.
Tablo numarası Claude'a aittir.

### P5-G2 — Tarih ve oda bazlı stop-sale (S1-021)

**Bugün:** yalnız rate plan `active` (kaba vekil). Demo `PD.stopAdd` gece listesi tutar.

Given otel + oda (veya "tüm odalar"), When yükleyen `from..to` aralığı ve gerekçe girer,
Then o geceler aramada **satılmaz**, otelin diğer geceleri ve rate planları açık kalır.
Given aralık dışı gece, Then fiyat/toplam bugünküyle aynı.
Given aynı geceye iki stop-sale, Then kayıtlar birleşir; kaldırma sırası diğerini bozmaz (`stopSaleId`
ile silme).
Given yabancı DMC oteli, Then 404 (aynı gövde, aynı davranış).
Mevcut rate plan pasifleştirme davranışı korunur; audit aksiyonları `stop_sale.created` /
`stop_sale.deleted` olarak eklenir.

**Şema:** `hotel_stop_sales` (otel, oda kapsamı, `from_date`, `to_date`, gerekçe, oluşturan).
Arama filtresi `inventory_daily` join'inde uygulanır; `inventory_daily`'ye satır yazılmaz.

### P5-G3 — Kombinasyon fiyatı katsayılı toplu güncelleme (S1-021)

**Bugün:** `occupancy_prices` okuma/yazma var; baz fiyat değişince kombinasyonları güncelleyen yol yok.

Given bir rate planı ve gecelik baz fiyat, When yükleyen baz fiyatı değiştirir ve "kombinasyonları
katsayıyla güncelle" seçer, Then her occupancy anahtarı `baz × katsayı` ile **minor units** olarak
yeniden hesaplanır ve tek transaction'da yazılır.
Given seçenek kapalıysa, Then yalnız girilen hücre yazılır (bugünkü davranış).
Given kombinasyon etiketi bilinmiyor, Then satır yüklenmez ve `UNKNOWN_OCCUPANCY` listelenir
(mevcut davranış korunur).
Audit: tek kayıt, önce/sonra özeti (hücre sayısı + katsayı), tüm tutarlar değil.

**Şema:** katsayı saklanacaksa `inventory_daily` yanında ayrı tablo; katsayı saklanmadan her seferinde
girilen değerle hesaplanacaksa şema değişmez. Karar: tech lead (soru 7).

### P5-G4 — Dosyadan pazar/milliyet (S1-021, S1-003)

**Bugün:** `GridHotel` pazar taşımıyor; `contract_nationality_rules` var, yükleme doldurmuyor.

Given Excel'de pazar/milliyet sütunu, When satır geçerli ISO-2 ülke veya tanımlı pazar grubu taşır,
Then `contract_nationality_rules` satırı oluşur ve arama o milliyete göre fiyatlar.
Given sütun boş, Then otelin genel pazar kontratı geçerli (bugünkü davranış).
Given bilinmeyen ülke kodu, Then satır `errors[]` ile listelenir ve yayına çıkmaz.
Given iki DMC aynı dosyayı yükler, Then her kayıt kendi tenant'ında kalır; çapraz görünürlük yok.

**Şema:** mevcut `contract_nationality_rules` + `market_groups` yeterli olabilir; ülke kodu
doğrulaması `countries` tablosundan. Yeni tablo gerekiyorsa Claude karar verir.

### P5-G5 — Konum veritabanı (S1-020)

**Bugün:** `hotels.region` serbest metin. Demo `xIndex` / `xRegion` ile INDEX sayfasından bölge çıkarır.

Given yükleme dosyasında bölge metni ("KEMER", "BELEK", …), When normalize edilir, Then tanımlı konum
kaydına bağlanır (ülke → bölge → şehir).
Given eşleşme yok, Then otel **uyarı** ile serbest metinle yüklenir, hata değil.
Given konum kaydı silinmek istenir, Then kullanan otel varsa engellenir (RESTRICT).

**Şema:** `locations` (ülke, bölge, şehir, slug); `hotels.location_id` nullable. Numara Claude'a ait.

### P5-G6 — Fiyat analizi (S1-135, S1-023)

**Bugün:** yalnız satış raporu. `benchmark` anahtarı var, arkası boş.

Given yetkili kullanıcı, When otel + dönem seçer, Then gecelik net/satış fiyatı, ortalama, en düşük/en
yüksek ve aynı konum + yıldız + pansiyon grubundaki dağılım gösterilir; tutarlar minor units'ten
biçimlenir.
Given benchmark anahtarı DMC için kapalı, Then menü, endpoint ve dosya **404/403** döner (S1-135).
Given DMC kullanıcısı, Then yalnız kendi otelleri; başka DMC verisi toplama katılmaz (S1-003).
Given rapor CSV indirilir, Then aynı tenant filtresi uygulanır (S1-005).

**Şema:** okuma amaçlı görünüm/sorgu; yeni tablo gerekmez. Gerekirse `hotel_price_analysis` view'ı.

### Yapım sırası (küçük ürün görevleri)

| Görev | Kapsam | Önerilen sahip | Bağımlılık |
| --- | --- | --- | --- |
| P5-T1 | `special_offers` şeması + CRUD route + audit + tenant testleri | Codex-L (sunucu) | — |
| P5-T2 | SPO'nun `currentTotalMinor` / arama sonucuna uygulanması + snapshot + regresyon | Codex-L | P5-T1 |
| P5-T3 | `hotel_stop_sales` + arama filtresi + audit | Jarvis-D (sunucu) | — |
| P5-T4 | Kombinasyon fiyatı katsayılı yeniden hesap endpoint'i + testler | Jarvis-D | — |
| P5-T5 | Excel okuyucuya pazar/milliyet sütunu + planlayıcı + hata satırı | Codex-L | — |
| P5-T6 | `locations` tablosu + yükleme eşlemesi + uyarı yolu | Jarvis-D | P5-T5 (aynı okuyucu) |
| P5-T7 | Fiyat analizi raporu + `benchmark` kapısı + CSV | Jarvis-L | P5-T6 (konum grubu) |
| P5-T8 | Demo UI: SPO/stop-sale/pazar sekmeleri zaten var; rapor ekranı Türkçe metin + AI ikonu | Jarvis-L | P5-T7 |

Demo tarafı (`src/`) zaten SPO, stop-sale ve pazar kurallarını içeriyor; P5-T8 yalnız analiz
ekranını ekler. Sunucu görevlerinde ürün kodu sahibi ilgili worker'dır; bu PR kod içermez.

### Tech lead'e sorular (bloklamaz)

1. **SPO sırası:** indirim satış fiyatına, platform payından **önce** mi uygulanır (demo `PD.stayT`
   böyle)? Öneri: evet; snapshot `pct` + `spo_id` saklar.
2. **İade edilemez fiyat:** SPO iade edilemez rate plana da uygulanır mı (demo: evet)?
3. **Stop-sale kapsamı v1:** oda × tarih yeterli mi, yoksa rate plan/pansiyon bazı da gerekli mi?
4. **Pazar sütunu:** dosyadaki milliyet ISO-2 ülke kodlarına mı, yoksa pazar grubu adlarına mı
   eşlenir? İkisi de desteklenecek mi?
5. **Konum veritabanı:** şimdi tam ülke/bölge/şehir tablosu mu, yalnız Türkiye + yükleme sırasında
   normalize mi?
6. **Fiyat analizi karşılaştırma kümesi:** aynı konum + yıldız + pansiyon mu, yoksa yalnız aynı otel
   grubu mu (S1-137 mantığı)?
7. **Kombinasyon katsayısı:** katsayı saklanacak mı, yoksa her güncellemede girilen değer mi
   kullanılacak? Demo yalnız o anki katsayıyı kullanır.
8. **Yetki:** SPO/stop-sale/pazar yüklemesi `can load products` alt acente anahtarına bağlı mı
   (S1.3), yoksa yalnız DMC master kullanıcısına mı açık?

## Step 3 — Q4–Q6 decisions + test specs

Yazan: JARVIS-L2, 20 Kasım 2026. Kapsam: yalnız doküman. `server/`, `web/`, `src/`, migration değişmez.
Her soru için: kararı veren şartname cümlesi → cevap (**KARAR VERİLDİ**) veya **OWNER QUESTION** + en küçük
şartnameye uygun varsayılan → Given/When/Then. Şartnamede olmayan davranış yazılmaz.

**Graphify çapaları artık geçersiz:** `server/grid-reader.ts` ve `server/plan.ts` bu repoda yok (20 Kas 2026).
Gerçek çapalar her sorunun altında. `hotels.region` diye bir kolon da yok: serbest metin kolonu
`hotels.location` (`server/migrations/001_initial.sql:26`).

### Q4 — Pazar sütunu: ISO-2 ülke kodu mu, pazar grubu adı mı? (S1-021, S1-003)

**Kararı veren cümleler**

| # | Cümle | Kaynak |
| --- | --- | --- |
| A1 | `countries` — ISO 3166-1 alfa-2 (249 ülke) | `docs/NATIONALITY_PRICING_TR.md:55` |
| A2 | `market_groups`, `market_group_members` — "Adlandırılmış ülke grupları" | `:61` |
| A3 | `contract_nationality_rules` — "`include` / `exclude`; **hedef tek ülke ya da grup**" | `:62` |
| A4 | Uygunluk sırası: 1 hariç tutma (her zaman kazanır), 2 tam ülke dahil etme, 3 grup dahil etme, 4 kural yok (genel pazar) | `:85-88` |
| A5 | Excel yükleme: "geçerli satırlar yüklenir, hatalı satırlar listelenir ve **yayına çıkmaz**" (S1-151) | `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:193` |
| A6 | "Başka DMC'nin envanteri görünmez." (S1-003) | aynı dosya `:48` |

**Cevap: KARAR VERİLDİ — ikisi de desteklenir.** A3 hedefi "tek ülke ya da grup" diye iki türlü tanımlar;
yani soru "hangisi" değil, "hücre nasıl çözümlenir" sorusudur. Çözümleme sırası A4'teki uygunluk sırasının
aynısıdır, böylece yükleyici ile arama motoru aynı önceliği kullanır:

1. Hücre (trim + büyük harf) tam bir ISO-2 koda eşitse → `country_code` (tam ülke kuralı).
2. Değilse `market_groups.code` **veya** `market_groups.name` ile aksan/büyük-küçük harf katlamalı tam
   eşleşme → `market_group_id` (grup kuralı).
3. Aksi halde satır hatası: `errors[]`'e yazılır, hiçbir kural oluşmaz, satır yayına çıkmaz (A5).
4. **Çakışma** (grup `code` bir ISO-2 koda eşit — `^[A-Z0-9_-]{1,40}$` bunu yasaklamaz,
   `server/migrations/006_*.sql:126`): ülke kazanır. Gerekçe A4 sırası (adım 2 < adım 3). Bu bilinçli bir
   seçimdir, hata değildir.

**OWNER QUESTION (bloklamaz, en küçük varsayılan uygulanır):** tek hücrede birden çok değer (`DE,FR`).
Şartname hücre biçimini tanımlamıyor → varsayılan: **tek hedef**. Ayırıcı içeren hücre satır hatasıdır ve
`errors[]`'te izin verilen biçim (`ISO-2 kod veya pazar grubu adı`) yazılır. Çoklu değer desteklenmeyecek
denirse hiçbir şey değişmez; desteklenecek denirse her değer kendi kural satırını üretir.

**Şema:** değişiklik yok. A2/A3 tabloları `006`'da mevcut, `countries` 249 satırla dolu
(CI'da `countries=249`). **Migration gerekmez.**

**Bugünkü durum (çapa):** demo `MARKET` meta satırını okur ama yalnız **para birimi** çıkarır
(`src/readers/xlparse.js:47`, `:50`); milliyet/pazar kuralı üretmez. Sunucuda yükleme gövdesi hazır satır
alır, sütun eşlemesi yok (`server/contract-import-routes.ts:54` yalnız dosya adı başlığını okur). Yani
sütun ne demoda ne sunucuda var.

**Test spesifikasyonu (P5-T5)**

- **Q4-T1 (S1-021, A1/A3)** — Given yükleme satırında `MARKET` hücresi `DE`, When satır geçerli,
  Then `contract_nationality_rules` içinde `rule_type='include'`, `country_code='DE'`, `market_group_id IS NULL`
  olan tek satır oluşur; `DE` milliyetiyle arama bu fiyat planını görür, `FR` milliyeti varsayılan sıraya düşer.
- **Q4-T2 (S1-021, A3/A4)** — Given hücre tanımlı grup adı `BALKAN`, Then `market_group_id` dolu tek kural
  oluşur; gruba üye ülke fiyatı görür, üye olmayan görmez (`server/eligibility.ts:39 evaluateNationality`
  sırası korunur).
- **Q4-T3 (A4 adım 4)** — Given hücre boş, Then hiçbir kural yazılmaz ve otelin varsayılan genel pazar
  kontratı geçerli kalır (bugünkü davranış, regresyon testi).
- **Q4-T4 (S1-151, A5)** — Given hücre ne ISO-2 kod ne tanımlı grup (`XX`), Then satır `errors[]`'te
  listelenir, o satır için kural yazılmaz, kalan geçerli satırlar yüklenir, hatalı satır yayına çıkmaz.
- **Q4-T5 (S1-003, A6)** — Given A ve B DMC aynı dosyayı yükler, Then her kural kendi otelinin kontratında
  kalır (`hotels.owner_agency_id`, `001_initial.sql:24`); B, A'nın kuralını ne okur ne listeler; arama
  sonucu çapraz sızdırmaz.
- **Q4-T6 (çakışma)** — Given `market_groups.code = 'DE'` tanımlı **ve** hücre `DE`, Then kural tam ülke
  olarak yazılır, gruba bağlanmaz; grup kuralı ancak adıyla (`name`) yazıldığında oluşur.
- **Q4-T7 (varsayılan, OWNER QUESTION)** — Given hücre `DE,FR`, Then satır hata verir; test owner kararı
  gelirse birlikte iki kurala çevrilecek şekilde tek yerden güncellenebilir olmalı.

### Q5 — Konum veritabanı kapsamı (S1-020)

**Not:** Görev metni bu soruyu S1-020'ye bağlıyor, ama S1-020 "DMC menüsü" testidir
(`docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:64`). Bağlayıcı konum metni arama motoru
şartnamesindedir; aşağıdaki alıntılar oradan.

**Kararı veren cümleler**

| # | Cümle | Kaynak |
| --- | --- | --- |
| B1 | "### 3.1 Lokasyon arama — Arama motoru aşağıdaki lokasyon türlerini destekleyecek şekilde tasarlanmalıdır:" | `docs/Cloude_Book4me_Arama_Motoru_Teknik_Sartname.md:56-58` |
| B2 | "- Ülke, şehir, bölge/ilçe ve turistik destinasyon" | `:60` |
| B3 | Beklenen UX: autocomplete, yazım hatası toleransı, eş anlamlı/transliterasyon, çok dilli arama | `:66` |
| B4 | Otel kaydında "Otel adı, **konum**, yıldız/kategori … girilebilmelidir" | `docs/BED4BOOK_Teknik_Sartname.md:46` |
| B5 | Arama kartı alanı "**Bölge**/Otel" | `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:167` |

**Cevap: hiyerarşi KARAR VERİLDİ, kapsam OWNER QUESTION.**

- Hiyerarşi (B1/B2/B5): ülke → bölge/ilçe → şehir, turistik destinasyon dahil, aranabilir olmalı.
  Serbest metin bunu karşılamaz; normalize edilmiş kayıt tablosu gerekir.
- Kapsam (dünya mı yalnız Türkiye mi?) şartnamede yok → **OWNER QUESTION**. En küçük şartnameye uygun
  varsayılan: `locations` tablosu **küreseldir** (ISO ülke listesi zaten `countries`'te), satırlar
  **yüklemede görüldükçe** oluşur; Türkiye'ye özel seed, elle bölge listesi, harita/koordinat yok.
  Eşleşmeyen metin **uyarı** ile serbest metin olarak yüklenir, hata değil (G5'in kendi kuralı, B4'ün
  "konum girilebilmelidir" cümlesiyle uyumlu).

**Şema:** `locations` (id, country_code → `countries(code)`, region, city, slug) + `hotels.location_id`
nullable. **Migration gerekir; numarayı Claude verir** (repoda son numara `081`). Mevcut
`hotels.location text` korunur (serbest metin yolu ve geri uyum). Silme davranışı için örnek zaten var:
`contract_nationality_rules.market_group_id ... ON DELETE RESTRICT` (`006_*.sql:141`).

**Bugünkü durum (çapa):** `hotels.location text NOT NULL` (`001_initial.sql:26`) — bölge/ülke/şehir
kolonu yok. Demoda bölge, INDEX sayfasından eşleme ile serbest metin türetilir (`src/readers/xlparse.js:31
xRegion`, `:102 h.region = reg`; `:101`).

**Test spesifikasyonu (P5-T6)**

- **Q5-T1 (B2/B5)** — Given yükleme bölge metni `KEMER` ve `locations` içinde `TR / KEMER` var,
  When otel yüklenir, Then `hotels.location_id` o kayda bağlanır; "Kemer" ile bölge araması oteli döndürür.
- **Q5-T2 (varsayılan: on-demand)** — Given bölge metni ilk kez görülüyor, Then yükleme `locations`
  satırını oluşturur ve oteli bağlar; aynı metin ikinci yüklemede **yeni satır açmaz**, aynı kaydı kullanır
  (slug + `(country_code, region_slug, city_slug)` tekilliği).
- **Q5-T3 (G5)** — Given eşleşme yok (ülke bilinmiyor), Then otel **uyarı** ile `hotels.location` serbest
  metniyle yüklenir, `errors[]` boş kalır, `warnings[]` satırı gösterir; satır yayına çıkar.
- **Q5-T4 (RESTRICT)** — Given `locations` kaydını kullanan otel var, When silme denenir, Then silme
  engellenir (409); kullanan yoksa silinir ve audit'e yazılır.
- **Q5-T5 (S1-003, OWNER QUESTION varsayılanı)** — Given iki DMC aynı `KEMER` metnini yükler, Then
  varsayılan: `countries` küresel, `locations` **tenant kapsamlı**; A'nın konum kaydı B'nin listesinde
  görünmez. Farklı DMC aynı bölge için ayrı satır açar. Owner "küresel sözlük" derse tek satır paylaşılır,
  test tek yerden döner.
- **Q5-T6 (B3)** — Given bölge alanına `beleek`, When aranır, Then v1 asgarisi: normalize edilmiş
  önek/içerik eşleşmesi `BELEK`'i bulur. Tam yazım hatası toleransı (fuzzy) arama motoru fazının işidir;
  bu sliceta yapılmaz, test olarak da yazılmaz — kapsam dışı olduğu burada kayda geçer.

**Slice sonucu:** Q4 → migration yok, yalnız okuyucu + kural yazımı (P5-T5). Q5 → migration var
(`locations` + `hotels.location_id`) ve yükleme eşlemesi (P5-T6, P5-T5 okuyucusuna bağlı). Q6 ve
P5-T5..T7 slice planı Step 2'de.

### Q6 — Fiyat analizi karşılaştırma kümesi: konum + yıldız + pansiyon mu, aynı otel mi? (S1-135, S1-137)

**Kararı veren cümleler**

| # | Cümle | Kaynak |
| --- | --- | --- |
| C1 | "**Sonraki faz fiyat benchmark:** Sadece aynı otel karşılaştırılır (ör. Rixos–Rixos), operatör marjı dahil edilir. Yetki verilmiş DMC yalnız **kendi sırasını ve en iyi fiyatı** görür … rakip kimlikleri ve teklif detayları açılmaz. Operatör DMC bazında etkinleştirir." | `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:147` |
| C2 | Modül tablosu: "fiyat benchmark (**aynı otel karşılaştırması**, DMC bazında yetki — S1.13)" | `:22` |
| C3 | "Yalnız operatör DMC bazında açarsa; kurallar S1.13 (gelir payı, kimlik gizliliği)." | `:55` |
| C4 | Kabul/test: "sonraki faz benchmark kapısı … S1-135 benchmark yetkisi; … S1-137 aynı otel grubu" | `:150-151` |
| C5 | "yetkisiz veya anahtarı kapalı modül (… benchmark …) menüde ve API'de kapalıdır" (S1-190) | `:285` |
| C6 | "Başka DMC'nin envanteri görünmez." (S1-003) | `:48` |

**Cevap: KARAR VERİLDİ — yalnız aynı otel.** C1 ve C2 iki bağımsız yerde aynı şeyi söylüyor; C4 bunu
S1-137 test adıyla kilitliyor. §P5-G6'nın "aynı konum + yıldız + pansiyon grubundaki dağılım" cümlesi
şartnameyle **çelişiyor** ve üç nedenle uygulanmaz:

1. C1 açıkça "sadece aynı otel" diyor; konum+yıldız+pansiyon farklı otelleri kıyaslar, yani yasak kümeyi
   tanımlar.
2. Farklı otellerin fiyatını toplamak C6 (envanter görünmezliği) ile çelişir; anonimleştirilse bile
   C1'in "rakip kimlikleri ve teklif detayları açılmaz" kapısı için ayrı bir veri sözleşmesi gerekir ki
   şartnamede böyle bir toplama kümesi tanımlı değil.
3. C1 benchmark'ı "sonraki faz" olarak işaretliyor. v1'e toplama kümesi koymak, kapalı bir modülün veri
   borcunu şimdi ödemek olur (kapsam dışı = yapılmaz).

**v1 raporu (açık olan):** tek otel, seçilen dönem, otelin **kendi** satırları: gecelik net ve satış fiyatı,
ortalama, en düşük/en yüksek, oda × pansiyon kırılımı. Pansiyon kırılımı serbesttir: aynı otelin kendi
satırlarını böler, başka tenant verisi kullanmaz.

**Kapatılan modül (C3/C5):** benchmark anahtarı DMC için varsayılan kapalı → menüde yok, endpoint 404,
CSV 403. Açılırsa (operatör, DMC bazında) çıktı yalnız **kendi sırası + en iyi fiyat**; rakip kimliği,
teklif sayısı, teklif detayı yok; "anlık yüzde indirim" ayrı onay akışından geçer (S1-193 önizleme + onay).

**Şema:** yeni tablo gerekmez; gerekirse `hotel_price_analysis` view'ı (rapor yalnız okur). **Migration
gerekmez** — benchmark açıldığında gereken anonim toplama kümesi ayrı fazdır.

**Test spesifikasyonu (P5-T7)**

- **Q6-T1 (C1, C4/S1-137)** — Given DMC kullanıcısı ve benchmark kapalı, When rapor açılır,
  Then yalnız kendi otelinin satırları döner; başka otel/tenant satırı yok.
- **Q6-T2 (C1)** — Given aynı konum + yıldız + pansiyonda başka oteller var, Then bu oteller sonuca
  **girmez**; özet yalnız seçili otelin satırlarından hesaplanır (regresyon: "peer" alanı hiç dönmez).
- **Q6-T3 (C5/S1-190, S1-135)** — Given benchmark anahtarı DMC için kapalı, Then menüde görünmez,
  `GET` endpoint 404, CSV 403; audit'e yetkisiz deneme yazılır.
- **Q6-T4 (C3)** — Given operatör anahtarı açar, When DMC raporu çağırır, Then yalnız sıra + en iyi
  fiyat döner; rakip kimliği, teklif sayısı ve teklif detayı alanları yanıtta yok.
- **Q6-T5 (C6, S1-005)** — Given CSV indirilir, Then aynı tenant filtresi uygulanır; başka tenant
  satırı dosyada yok.
- **Q6-T6 (G6 biçim kuralı)** — Given tutarlar minor units, Then çıktı biçimlendirilmiş gösterilir ama
  hesaplama tam sayı üzerinden yapılır (yuvarlama farkı testi).

### P5-T5..T7 slice planı (Q4–Q6 kararlarıyla)

| Görev | Ne yapılır | Karar girdisi | Migration | Testler |
| --- | --- | --- | --- | --- |
| **P5-T5** | Yükleme okuyucuya pazar sütunu: hücre → `country_code` / `market_group_id`; çözülemeyen hücre satır hatası; kısmi başarı | Q4 | **Yok** (tablolar `006`) | Q4-T1..T7, S1-021, S1-151 |
| **P5-T6** | `locations` + `hotels.location_id`; yüklemede bölge/şehir eşlemesi, on-demand oluşturma, eşleşmezse uyarı ile serbest metin; RESTRICT silme | Q5 | **Var**, numara Claude'dan (repoda son: `081`) | Q5-T1..T6 |
| **P5-T7** | Fiyat analizi raporu (tek otel, dönem, oda × pansiyon), benchmark kapısı 404/403, CSV tenant filtresi | Q6 | **Yok** (gerekirse view) | Q6-T1..T6, S1-135, S1-137, S1-190 |
| **P5-T8** | Demo rapor ekranı: Türkçe metin, orijinal bed4book logosu/yerleşimi, AI yalnız animasyonlu AI ikonu (metin yok) | Q6 | — | Demo görsel kontrol |

**Değişen bağımlılıklar**

1. **P5-T6 → P5-T7 bağımlılığı kalktı.** Eski tablo P5-T7'yi "P5-T6 (konum grubu)"na bağlıyordu. Q6
   "yalnız aynı otel" dediği için rapor konum grubu kullanmıyor; P5-T7 artık yalnız kendi otelinin
   satırlarına bakıyor. P5-T6 bittiğinde rapora bölge filtresi eklenebilir ama bu **kabul kriteri değil**.
2. **P5-T5 → P5-T6 bağımlılığı duruyor.** İkisi aynı okuyucuya yazıyor; pazar sütunu kararı (satır
   hatalarını `errors[]`'e yazma) ile konum uyarı yolu (`warnings[]`) aynı satır işleme döngüsünde
   olmalı, yoksa aynı satır için iki farklı "yayına çıktı mı" sonucu doğar.
3. **P5-T8 yalnız P5-T7'ye bağlı**; pazar/konum ekranları P5-T5/T6 ile gelir, rapor ekranı ayrı.

**Okuyucu dosyaları (bugünkü çapalar):** demo `src/readers/xlparse.js:47` (`MARKET` meta) ve `:50`
(yalnız para birimi), `src/readers/pdfx.js:48` (`P_META` market/pazar), bölge için
`src/readers/xlparse.js:31` `xRegion`. Sunucu tarafı `server/contract-import-routes.ts` (sütun eşlemesi
henüz yok), kural yazımı `server/migrations/006_*.sql`, uygunluk `server/eligibility.ts:39`.

**Kabul kapısı (üç görev için ortak):** `node tools/build.js` + ilgili testler yeşil, `server/` ve `web/`
değişiklikleri Codex-L / Jarvis-D sahipliğinde ayrı PR, bu PR **yalnız doküman**.
