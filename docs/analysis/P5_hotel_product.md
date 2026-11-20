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
