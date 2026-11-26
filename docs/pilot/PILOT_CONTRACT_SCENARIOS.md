# PILOT-CONTRACT — kendi otel sözleşmesini yükleme pilot senaryoları S83–S94

Kapsam: V1 otel akışı, **kendi sözleşmeleri** (M2). Yükleme → arama → rezervasyon zinciri.
Format: `docs/pilot/PILOT_TRF_SCENARIOS.md` (PR #945), `docs/pilot/PILOT_ONB_SCENARIOS.md` (PR #962).
Docs only; spec, `server/`, `web/` değişmez.

Spec: `docs/BED4BOOK_Proje_Sartnamesi.md` satır 25–80 (kapsam, admin akışı, kriterler),
`docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` satır 20 (Product & Contracts),
`docs/BED4BOOK_IS_PLANI.md` satır 46; arama durumları
`docs/Cloude_Book4me_Arama_Motoru_Teknik_Sartname.md` §8. Base: `93b06085`.

Verdict ölçütü: **PASS-READY** = base'de kod + o davranışı koşan test; **PARTIAL** = kod var, test yok ya da
zincirin bir halkası eksik; **BLOCKED-NOT-BUILT** = base'de kod yok.

## 0. Spec eşlemesi

Bu doküman yeni ID önermiyor. Senaryoların hangi spec maddesine ve hangi test ID'sine bağlandığı:

| Senaryo | Spec maddesi | Test ID | Base'de ID etiketli test |
| --- | --- | --- | --- |
| S83–S86, S88, S90, S91, S94 | §S1.3 DMC paneli, My Products ("kendi otellerini, kontratlarını, fiyat ve allotment girişlerini, SPO/EB/stop-sale durumlarını yükleme/yönetme"), satır 60, test ID satırı 79 | S1-021 | `special-offers.integration.test.ts:119`, `:140`; `p5-t4-combination-recompute.integration.test.ts:1` |
| S87 | Ayrı ID yok; S1-021 allotment yönetiminin rezervasyon tarafı | S1-021 (dolaylı) | `booking.integration.test.ts:144`, `:425-443` (ID etiketi taşımıyor) |
| S89 | Ayrı ID yok; S1-021 + S1-214 (çocuk yaş bandı) | S1-021 / S1-214 | `p5-t4-combination-recompute.integration.test.ts`, `child-age-bands.integration.test.ts` |
| S92 | §S1.26 Ürün sahipliği ve satışa açma, satır 349, test ID satırı 361 | S1-252 / S1-253 / S1-254 | base'de **yok**; kırmızı spec PR #897 dalında |
| S93 | §S1.1 Üç panel ve görünürlük sınırları, satır 6, test ID satırı 14 | S1-002 / S1-003 | `tenant-404-admin-j16c.integration.test.ts`; S1-022 için `special-offers.integration.test.ts:151` |

Bulgu: §S1.3 kendi ürün yükleme akışını **tek kaba ID** ile (S1-021) kapsıyor; Excel satır hatası (S85),
tarih aralıklı stop-sale (S90) ve SPO'nun fiyata etkisi (S88) için ayrı ID yok. Transfer ve uçuş
sözleşmesinde karşılığı olan satır bazlı hata kimlikleri (S1-201, S1-151) burada yok; yani "kendi otel
sözleşmesi" akışı, transfer ve uçuş sözleşmesi akışlarından daha az test ID'si taşıyor. S83–S94 numaraları
bu boşluğa yeni ID eklemez, yalnız ölçer.

## 1. Roller

| Kısa ad | Rol | Not |
| --- | --- | --- |
| OP | `system_admin` | Tüm `/api/admin/*` |
| BO | `back_office` | `managers` = OP + BO (`server/contract-routes.ts:6` bölgesi) |
| DMCA | `master_agency` | Kendi otelini yükler; yabancı otel 404 |
| SA | `sub_agency` | Yükleme yok; yalnız arama/rezervasyon |

## 2. Senaryo dizini

| # | Senaryo | Rol | Spec ID | Bugün beklenen | Kanıt (base `93b06085`) |
| --- | --- | --- | --- | --- | --- |
| S83 | Otel + oda + pansiyon + görseller (form) | DMCA/OP | S1-021 | PARTIAL | `POST /api/admin/hotels` `server/admin-routes.ts:116` (gövdede `images`), `POST /api/admin/hotels/:id/rooms` `:205` |
| S84 | Sözleşme + tarih aralıklı fiyat planı (form) | OP/BO | S1-021 | PARTIAL | `POST /api/admin/hotels/:id/contracts` `server/contract-routes.ts:44`, `POST /api/admin/contracts/:id/rate-plans` `:109` |
| S85 | Aynı yükleme Excel/CSV ile; satır bazlı hata | OP/BO | S1-021 | PASS-READY | `POST /api/contracts/import/preview` `server/contract-import-routes.ts:40`, `POST /api/contracts/import/:id/confirm` `:71`, `tests/server/contract-import.integration.test.ts` |
| S86 | Allotment + release günleri | OP/BO | S1-021 | PARTIAL | Takvim ucu `server/admin-routes.ts:446-533` (400 gün sınırı, `allotment >= reserved`) |
| S87 | Aşırı satış rezervasyonda reddedilir | SA | S1-021 (dolaylı) | PASS-READY | `server/app.ts:689-693` (`ALLOTMENT_UNAVAILABLE`), `tests/server/booking.integration.test.ts:144/425-443` |
| S88 | SPO / erken rezervasyon fiyata yansır | OP/BO | S1-021 | PARTIAL | CRUD `server/admin-routes.ts:334-435`, `tests/server/special-offers.integration.test.ts`; **fiyat okuma yok** |
| S89 | Kombinasyon fiyatı | OP/BO | S1-021 / S1-214 | PARTIAL | `server/occupancy-pricing.ts`, `tests/server/p5-t4-combination-recompute.integration.test.ts` (doluluk kombinasyonu; erken rezervasyon kombinasyonu değil) |
| S90 | Tarih aralığı stop-sale → arama teklif döndürmez, mevcut rezervasyonlar kalır | OP/BO | S1-021 | BLOCKED-NOT-BUILT | Tarih aralıklı stop-sale yok; yalnız plan `active` bayrağı |
| S91 | Plan kapanınca arama teklif döndürmez | OP/BO | S1-021 | PARTIAL | `PATCH /api/admin/rate-plans/:id` `server/admin-routes.ts:301`; arama `active` şartı `server/app.ts:254-283`; audit `rate_plan.stop_sale` `:319` |
| S92 | Yalnız doğru alıcılara açık (S1.26) | OP/DMCA | S1-252 / S1-254 | PARTIAL | `agency_hotel_sales` yayın sayımı `server/admin-routes.ts:107`; sahiplik/açık satış #897/#947 |
| S93 | Kendi oteli dışındaki kayda erişim yok | DMCA | S1-002 / S1-003 | PARTIAL | `server/admin-routes.ts:68-72` (`owner_agency_id` filtreleri); `tenant-404-route-inventory.md` 45 satırın 40'ı beklemede |
| S94 | Sözleşme dışı tarih → teklif yok | SA | S1-021 | PARTIAL | Arama SQL'i sözleşme `active` + tarih aralığı ister `server/app.ts:254-283`; doğrudan test yok |

---

## S83 — Otel, oda, pansiyon, görseller

**Adımlar:** DMCA `POST /api/admin/hotels` ile ad, konum, kategori, açıklama, olanaklar, `images`, operasyon
notu gönderir. Sonra `POST /api/admin/hotels/:id/rooms` ile iki oda ve pansiyon tipini ekler. `GET /api/admin/hotels`
ile sayımları okur (`room_count`, `rate_plan_count`).
**Beklenen:** otel `owner_agency_id` ile DMC'ye bağlanır; oda ve pansiyon kaydı görünür; zorunlu alan eksikse 400.
**Bugün:** PARTIAL. Uçlar var (`server/admin-routes.ts:116`, `:205`), audit `AUDITED_TABLES` listesinde
(`:75`). Yükleme ucunu koşturan test yok; `hotel-inventory-verification.integration.test.ts` otel kaydını
rezervasyon tarafından kullanır, admin formunu değil.

## S84 — Sözleşme ve fiyat planı (form)

**Adımlar:** `POST /api/admin/hotels/:id/contracts` ile geçerlilik aralığı + para birimi; ardından
`POST /api/admin/contracts/:id/rate-plans` ile oda, pansiyon, iptal kuralları ve fiyat. `GET /api/admin/contracts/:id/eligibility`
ile uygunluk okunur.
**Beklenen:** sözleşme DMC sahipliğinde açılır; tarih aralığı dışı fiyat planı 400/409 verir; uygunluk yanıtı
uluslararası kuralları listeler.
**Bugün:** PARTIAL. Uçlar `server/contract-routes.ts:44/64/74/84/109/169`. Formu koşturan test yok;
`contract-import.integration.test.ts` aynı tablolara import yoluyla yazıyor.

## S85 — Excel/CSV import, satır bazlı hata

**Adımlar:** Bozuk iki satır (bilinmeyen oda, negatif fiyat) içeren dosya `POST /api/contracts/import/preview`
ile önizlenir; hata listesi okunur; dosya düzeltilip `POST /api/contracts/import/:id/confirm` ile yazılır;
`GET /api/contracts/imports` geçmişi gösterir.
**Beklenen:** her hatalı satır kendi satır numarasıyla döner (`errors`), geçerli satırlar yazılmaz; sınırlar:
`MAX_ROWS_PER_IMPORT`, `MAX_BYTES` (413), bozuk xlsx 422 `INVALID_XLSX`.
**Bugün:** PASS-READY. `server/contract-import-routes.ts:36` `{ errors, warnings }` döndürür, `:43-47`
dosya sınırları ve 422; `tests/server/contract-import.integration.test.ts` bu akışı koşar.

## S86 — Allotment ve release

**Adımlar:** Takvim ucuna (`server/admin-routes.ts:446`) 30 gün için fiyat + allotment yazılır; sonra bir günün
allotment'ı `reserved` altına indirilmeye çalışılır; 401 günlük aralık denenir.
**Beklenen:** yazım atomik; `ALLOTMENT_BELOW_RESERVED`; 400 günden uzun aralık `DATE_RANGE_TOO_LONG`;
liste 1000 satırla sınırlı.
**Bugün:** PARTIAL. Kurallar kodda ve yorumda (`:446-533`), test yok — bu üç sınırın hiçbiri test edilmiyor.
Release günü (`release_days`) gece bazında saklanıyor (`server/migrations/022_occupancy_pricing.sql:9`),
arama yanıtında `rel` olarak dönüyor (`server/app.ts:269`) ve import/ takvim yazımıyla giriliyor
(`server/contract-import-routes.ts:124-127`). **Düzeltme (26 Kasım 2026): release aramada UYGULANIR.**
`stayRestriction()` (`server/app.ts:321-327`) varış gecesinin `rel` değerini okur; `daysBetween(today, checkIn) < rel` ise `RELEASE_PASSED` döner ve arama filtresi bu sonucu kullanır (`server/app.ts:484`). Aynı kontrol teklif/draft tazelemesinde (`currentTotalMinor`, `:735`) ve rezervasyonda (`reserveNights`, `:695`) yeniden çalışır, `409 STAY_RESTRICTED` üretir; ancak `:735` `max_stay_nights` argümanını geçmez, orada üst sınır sözleşme değeri değil 21 gece varsayılanıdır. Tek istisna `revalidateContract()` (`:646-647`) yalnız `MAX_STAY` bakar. Test: arama tarafı `occupancy-booking.integration.test.ts:81` (X11) ile korunuyor; teklif/rezervasyon tarafında `RELEASE_PASSED`/`MIN_STAY` için ID'li test yok (öneri: `HINV-REL-2`, `HINV-MIN-2`).

## S87 — Aşırı satış reddi

**Adımlar:** Son 1 odalık günde iki paralel rezervasyon; ikincisi `POST /api/agency/bookings`.
**Beklenen:** ikinci istek `409 ALLOTMENT_UNAVAILABLE`; oda stoğu `reserved` üstüne çıkmaz; ilk rezervasyon bozulmaz.
**Bugün:** PASS-READY. Koşullu `UPDATE inventory_daily ... WHERE allotment - reserved >= $3`
(`server/app.ts:689-690`), `rowCount !== 1` → 409 (`:693`), çok gecelik eksik satır kontrolü `:734`.
Test: `tests/server/booking.integration.test.ts:144` ve çoklu oda/oversell senaryosu `:425-443`.

## S88 — SPO / erken rezervasyon

**Adımlar:** OP `POST /api/admin/hotels/:hotelId/special-offers` ile
`{type:"long_stay", pct:15, minNights:3, stayFrom, stayTo, saleFrom, saleTo, active:true, roomIds:[…]}`
gönderir (`server/admin-routes.ts:390`; gövde anahtarları camelCase, bilinmeyen anahtar `400
INVALID_SPECIAL_OFFER`, `:341-346`; `type` kümesi `:327`). SA aynı otelde 3 gecelik arama yapar;
fiyat SPO'suz fiyatla karşılaştırılır.
**Beklenen:** uygun aramada fiyat SPO kadar düşer; aralık dışı aramada etki yok.
**Bugün:** PARTIAL — **pilot için en önemli eksik**. Tablo ve CRUD var
(`server/admin-routes.ts:334-435`, `085_special_offers.sql:32`, test `special-offers.integration.test.ts`),
ama `special_offers` **fiyatlama ve aramada okunmuyor**: `git grep special_offers server/` yalnız
`admin-routes.ts` satırlarını verir; `server/app.ts`, `server/quotes.ts`, `server/occupancy-pricing.ts` içinde
tek satır yok. Yani SPO kaydedilir, fiyata yansımaz. Pilot senaryosunda bu adım "FAIL" değil
"kaydedildi, fiyat değişmedi" olarak raporlanır.

## S89 — Kombinasyon fiyatı

**Adımlar:** İki oda + iki yetişkin + bir çocuk (yaş 8) ile arama; doluluk bazlı fiyat ile tek kişilik fiyat
karşılaştırılır. Sonra SPO + uzun konaklama birlikte denenir.
**Beklenen:** en uygun kombinasyon tek fiyat olarak döner; kırılım (oda/kişi) gösterilir.
**Bugün:** PARTIAL. Doluluk kombinasyonu var ve test ediliyor
(`server/occupancy-pricing.ts`, `tests/server/p5-t4-combination-recompute.integration.test.ts`); erken
rezervasyon/SPO ile kombinasyon yok, çünkü S88 fiyatlama tarafı eksik.

## S90 — Tarih aralığı stop-sale

**Adımlar:** OP 10–14 Aralık için satışı kapatır; SA 12 Aralık araması yapar; mevcut rezervasyon listesi okunur.
**Beklenen:** aramada o otel için teklif yok (§8 "hiç geçerli teklif yoksa sonuç bulunamadı", spec satır 172);
tarih dışı aramada teklif döner; mevcut rezervasyonlar iptal olmaz.
**Bugün:** BLOCKED-NOT-BUILT. Tarih aralıklı stop-sale alanı yok: `inventory_daily` yalnız fiyat/allotment
tutar, `rate_plans.active` plandaki bütün tarihleri kapatır (`server/admin-routes.ts:301`). Bu yüzden S90
çalıştırılamaz; S91 onun yerine geçer. Geçici çözüm: kapatılacak gecelerin `allotment` değerini 0 yapmak
(arama filtresi `allotment - reserved >= $4` olduğu için teklif düşer) — kalıcı bir alan değildir, pilot
kaydında "workaround" olarak işaretlenir.

## S91 — Planda satış kapatma

**Adımlar:** `PATCH /api/admin/rate-plans/:id` `{active:false}`; SA araması; `GET /api/admin/audit` kontrolü.
**Beklenen:** aramada teklif yok (`server/app.ts:254` "Published, active, bookable"); audit'te
`rate_plan.stop_sale`; tekrar açınca teklif döner.
**Bugün:** PARTIAL. Davranış kodda var (`server/app.ts:254-283` araması `active` ister, audit
`server/admin-routes.ts:319`), ama bu iki ucu birlikte koşan test yok; arama testleri aktif plan varsayıyor.

## S92 — Yalnız doğru alıcılara açık (S1.26)

**Adımlar:** DMCA otelini yalnız kendi alt acentelerine yayınlar (`agency_hotel_sales`); başka DMC'nin SA
hesabıyla arama yapılır.
**Beklenen:** yabancı SA teklif görmez; sahip DMC ve seçili alıcılar görür; aynı otel için mükerrer satır yok.
**Bugün:** PARTIAL. Yayın kaydı ve sayımı var (`server/admin-routes.ts:107`), ama açık satış görünürlüğü
#897 (OWN-1) ve #947 hattında; base'de "yalnız seçili alıcı" filtresini koşan test yok. Bu senaryo
`docs/pilot/PILOT_OWN_SCENARIOS.md` (PR #955, S40–S47) ile aynı kaydı iki kez üretmemeli: S92 yükleme tarafını,
PILOT-OWN arama/alım tarafını kapsar.

## S93 — Sahiplik sınırı

**Adımlar:** DMCA kendi otelini `GET /api/admin/contracts/:id` ile okur; PEER DMC aynı kimliği dener; rastgele
UUID denenir.
**Beklenen:** kendi kaydı 200; yabancı ve var olmayan kimlik **aynı** 404 gövdesi.
**Bugün:** PARTIAL. Sahiplik filtreleri sorgularda var (`server/admin-routes.ts:68-72`, `RATE_PLAN_SQL` `:69-72`),
kiracı 404 testleri `dmc-isolation.integration.test.ts` içinde; ancak `tenant-404-route-inventory.md` 45 uç
satırının 40'ı "Pending PG execution", yani yükleme uçlarının çoğu bu kural için kanıtsız.

## S94 — Sözleşme dışı tarih

**Adımlar:** Sözleşme aralığı 1 Ocak–31 Mart; SA 5 Nisan araması yapar; sonra 20 Şubat.
**Beklenen:** Nisan için teklif yok; Şubat için teklif var.
**Bugün:** PARTIAL. Arama SQL'i sözleşme `active` + tarih aralığı şartını kuruyor (`server/app.ts:254-283`),
doğrudan test yok; S91 ile aynı test boşluğunu paylaşır.

---

## 3. Kanıt tablosu

| Davranış | Kod | Test |
| --- | --- | --- |
| Otel + görsel + oda | `server/admin-routes.ts:116/205` | yok (dolaylı: `hotel-inventory-verification`) |
| Sözleşme + fiyat planı | `server/contract-routes.ts:44/109` | yok |
| Import önizleme/onay | `server/contract-import-routes.ts:36/40/71` | `contract-import.integration.test.ts` |
| Takvim (allotment/fiyat) | `server/admin-routes.ts:446-533` | yok |
| Release gunu saklanir ve aramada uygulanir (`stayRestriction` :321-327 -> :484; teklif/rezervasyonda :735/:695) | `022_occupancy_pricing.sql:9`, `server/app.ts:321-327`, `:484` | arama: `occupancy-booking.integration.test.ts:81` (X11); teklif/rezervasyon: yok |
| Oversell reddi | `server/app.ts:689-693/734` | `booking.integration.test.ts:144/425-443` |
| SPO CRUD | `server/admin-routes.ts:334-435` | `special-offers.integration.test.ts` |
| SPO fiyat etkisi | **yok** | yok |
| Doluluk kombinasyonu | `server/occupancy-pricing.ts` | `p5-t4-combination-recompute.integration.test.ts` |
| Tarih aralıklı stop-sale | **yok** | yok |
| Plan kapatma | `server/admin-routes.ts:301/319`, `server/app.ts:254` | yok |
| Yayın/alıcı filtresi | `server/admin-routes.ts:107` | yok (S1.26 #897/#947) |
| Kiracı 404 | `server/admin-routes.ts:68-72` | `dmc-isolation...`, envanter 5/45 |

## 4. Blokaj ve öncelik

1. **S88** (SPO fiyata yansımıyor) V1 pilotun ticari vaadini bozan tek gerçek boşluk; kod işi
   `server/quotes.ts` / `server/app.ts` fiyatlama yolunda.
2. **S90** tarih aralıklı stop-sale hiç yok; S91 geçici çözüm.
3. **S86/S91/S94** kod var, test yok: pilot turundan önce üç test yazılmalı.
4. **S93** envanter kapsamı: yükleme uçları için 404 kanıtı yok.

## 5. Çalıştırma kaydı

`senaryo | rol | tarih-saat (UTC) | sonuç | HTTP kodu / görünen metin | kanıt`
BLOCKED-NOT-BUILT satırı FAIL sayılmaz; S88 gibi "kaydedildi, etkisi yok" satırı ayrı işaretlenir
(`SAVED-NO-EFFECT`).

## 6. English (condensed)

Twelve scenarios S83–S94 for loading one's own hotel contracts: hotel/room/board/images, contract plus date
ranged rate plans by form and by Excel import, allotment and release, oversell refusal, SPO, combination
price, stop-sale, buyer visibility (S1.26), ownership scope and contract-date guard. One scenario is
PASS-READY on base: the import path with per-row errors (`contract-import.integration.test.ts`) and the
oversell refusal (`app.ts:689-693`, `booking.integration.test.ts:144`). The important gap is SPO: the table
and CRUD exist (`admin-routes.ts:334-435`, tested) but nothing in `server/app.ts`, `server/quotes.ts` or
`server/occupancy-pricing.ts` reads `special_offers`, so a saved offer never changes a price. Date-range
stop-sale does not exist at all; only the whole rate plan can be switched off. Calendar limits (400 days,
allotment not below reserved, 1000 rows) and the contract-validity search guard have no test. Tenant-404
coverage for the loading endpoints is 5 of 45 inventory rows.

Spec trace (section 0): the whole own-product loading path hangs on one coarse clause ID, S1-021 in S1.3
(line 60, test IDs line 79); buyer visibility is S1.26, test IDs S1-252 / S1-253 / S1-254 (line 349, IDs line
361) and has no test on base; tenant isolation is S1-002 / S1-003 (S1.1, line 6, IDs line 14), covered by
`tenant-404-admin-j16c.integration.test.ts`. Per-row syntax errors (S85), date-range stop-sale (S90) and the
SPO price effect (S88) have no ID of their own, while the transfer and flight contract clauses do have one
(S1-201, S1-151).
