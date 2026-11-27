# TOUR_CASES - tur urunu, tur satisi ve tur operasyonu icin islenmis vakalar (S1-300..S1-311)

Task: #1192 (SERHAT). Branch: `docs/tour-cases-i18n`. Base: `claude/clever-thompson-awnwcc` @ `ae098cda`.
Yalniz dokuman: bu PR `server/` ve `web/` davranisini degistirmez.

Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` **base'de S1.29 yok** (base 394 satir, son
baslik S1.27 `:363`). S1.29 metni PR **#1120** `docs/spec-atlas-export` @ `6a09a7a7` uzerinde:
baslik `:430`, govde `:431-468`, **Test ID satiri `:469`** (S1-300..S1-311). Butun satir numaralari
o commit'e gore.

Kod tarafi base'de **yok**. Vakalar iki PR'a dayanir:

| Etiket | Kaynak |
| --- | --- |
| `#1221` | `feature/tour-1` @ HEAD (TOUR-1/2): `server/tour-routes.ts`, `server/tour-sale-routes.ts`, `server/tours.ts`, `server/tour-sale.ts`, `165_tour_sale.sql` |
| `#1241` | `feature/tour-ops-1` (draft): tur operasyon paneli, rehber/arac/sofor atamasi |
| `#1206` | `ui/claude-pc-tour-1` (#1191): yukleme/liste/form ekrani |
| `YOK` | hicbir branch'te yok (asagida isaretli) |

Bugun base'de tur aramasi, tur rezervasyonu ve operasyon ekrani **yoktur**; "Beklenen API" kolonu
spec'in hedefidir, `Bugun` kolonu #1221/#1241 uzerinde okunan gercek koddur.

## A. Tur urunu yukleme (S1-300, S1-301, S1-302)

| ID | Vaka | Kurulum | Beklenen API | Bugun (branch) | Madde |
| --- | --- | --- | --- | --- | --- |
| TC-01 | Form ile yeni tur | `POST /api/admin/tours`, zorunlu alanlar dolu | 201 `{ tour }`; urun `active`, `sale_open=true` | #1221: 201, `tour-routes.ts:51` alan dogrulamasi | S1.29 §1 / S1-300 |
| TC-02 | Zorunlu alan eksik | `POST /api/admin/tours` `name` bos | 400 `TOUR_INVALID` + `fields`; hicbir satir yazilmaz | #1221: 400 `TOUR_INVALID` (`tour-routes.ts:51`) | S1-300 |
| TC-03 | Cocuk yasi bandi ters | `childBands` `minAge > maxAge` | 400 `TOUR_INVALID`, `fields.childBands` | #1221: ayni kol (`parseTourInput`) | S1-300 |
| TC-04 | Excel yukleme, 2 hatali satir | 12 satirlik dosya, 2 satirda fiyat bos | 200 ozet; 10 tur acilir, 2 satir hata listesinde, yayina cikmaz | #1221: `MAX_TOURS_PER_IMPORT = 500` (`tours.ts:13`), `server/tour-import/excel-reader.ts` | S1-301 |
| TC-05 | Excel 501 satir | limit ustu | 400, hicbir satir yazilmaz | #1221: `tours.ts:13` | S1-301 |
| TC-06 | Tour kapsami olmayan DMC yukler | DMC sozlesmesinde `contract_services` Tour yok | 403 `TOUR_NOT_ENABLED` | #1221: 403 (`tour-routes.ts:42-44`, `tourAllowed` `tours.ts:42`) | S1-302 |
| TC-07 | Baska DMC'nin turunu duzenler | tur `owner_agency_id` = A, cagiran B | 404 `NOT_FOUND` (403 degil) | #1221: 404 (`tour-routes.ts:59-61`) | S1-302 |
| TC-08 | Operatore yukleme, hedef DMC yok | platform-wide oturum, `ownerAgencyId` yok | 400 `OWNER_AGENCY_REQUIRED` | #1221: 400 (`tour-routes.ts:28`) | S1-302 |
| TC-09 | Platform sahibi tanimsiz | operator ortami, platform ajansi yok | 409 `PLATFORM_OWNER_MISSING` | #1221: 409 (`tour-routes.ts:37`) | S1-302 |

## B. Arama, fiyat zinciri ve muhur (S1-303, S1-311)

| ID | Vaka | Kurulum | Beklenen API | Bugun (branch) | Madde |
| --- | --- | --- | --- | --- | --- |
| TC-10 | Tek fiyatli arama | 2 yetiskin, cocuk yok | 200, fiyat = yetiskin x 2 (+markup) | #1221: `POST /api/agency/tours/search`, `buyer = sub_agency` (`tour-sale-routes.ts:17,56`) | S1-303 |
| TC-11 | Cocuk yas bandi | urun bandlari 4-6 ve 7-12, cocuk yasi 5 | cocuk fiyati 4-6 bandindan | #1221: `tourNetMinor` band sectigi `tour-sale.ts:49-53` | S1-303 |
| TC-12 | Bebek | yas 1 | bebek fiyati, ucretsizse 0 | #1221: `infant_price` kolonu `tour-sale.ts:49` | S1-303 |
| TC-13 | Banda girmeyen yas | cocuk yasi 16, en ust band 12 | 409 `CHILD_AGE_OUT_OF_RANGE` | #1221: 409 (`tour-sale.ts:53`) | S1-303 |
| TC-14 | Kendi alt acentesi gorur | DMC kendi turunu yukledi, alt acente ariyor | Sonucta `specialOffer=true` | #1221: `tourSealVisible` (`tour-sale.ts:45-46`, kullanim `:154`) | S1-311 |
| TC-15 | Pazar alicisi muhru gormez | ayni urun pazara acik, baska DMC aliyor | `specialOffer=false` | #1221: `owner_agency_id === buyerDmcId` sarti (`:46`) | S1-311 |
| TC-16 | Tour kapsami olmayan alici arar | alicinin `contract_services` Tour yok | 403 `TOUR_NOT_ENABLED` | #1221: 403 (`tour-sale-routes.ts:23`) | S1.29 §6 |

## C. Rezervasyon ve kapasite (S1-304, S1-305)

| ID | Vaka | Kurulum | Beklenen API | Bugun (branch) | Madde |
| --- | --- | --- | --- | --- | --- |
| TC-17 | Tek basina tur rezervasyonu | quote `kind=tour`, 2 yetiskin | 201; kredi/defter/proforma/voucher zinciri otel ile ayni | #1221: 201 (`tour-sale-routes.ts:73-108`) | S1-304 |
| TC-18 | Idempotency anahtari yok | baslik yok | 400 `IDEMPOTENCY_KEY_REQUIRED` | #1221: 400 (`:75`) | S1-304 |
| TC-19 | Quote suresi gecti | `exp` gecmis | 409 `QUOTE_EXPIRED` | #1221: 409 (`:77`) | S1-304 |
| TC-20 | Baska acentenin quote'u | quote `agencyId` != oturum | 403 `QUOTE_AGENCY_MISMATCH` | #1221: 403 (`:81`) | S1-304 |
| TC-21 | Otele bagli tur | `parentBookingId` var | 201, tur otel rezervasyonuna baglanir | #1221: 404 `PARENT_BOOKING_NOT_FOUND` yalniz yoksa (`:99`) | S1-304 |
| TC-22 | Kapasite tam dolu | `capacity=10`, `booked=10`, 2 kisi | 409 `TOUR_SOLD_OUT`; `booked` artmaz | #1221: `holdTourSeats` kosullu UPDATE (`tour-sale.ts:189-194`) | S1-305 |
| TC-23 | Eszamanli iki satis, 1 koltuk | `capacity=10`, `booked=9`, iki paralel istek | Biri 201, digeri 409; `booked` 10'u gecmez | #1221: tek UPDATE + `rowCount` kontrolu (`:190-194`) | S1-305 |
| TC-24 | Iptal koltugu birakir | aktif tur rezervasyonu iptal | 200; `booked` duser, `GREATEST(...,0)` alt sinir | #1221: `releaseTourSeats` (`tour-sale.ts:196-198`), iptal ucu `tour-sale-routes.ts:110` | S1-305 |

## D. Kalkislar, satisin kapatilmasi ve en az kisi (S1-306, S1-307)

| ID | Vaka | Kurulum | Beklenen API | Bugun (branch) | Madde |
| --- | --- | --- | --- | --- | --- |
| TC-25 | Kalkis olustur | `POST /api/admin/tours/:id/departures` `capacity=12` | 201 `{ departure }` | #1221: 201 (`tour-sale-routes.ts:131-142`) | S1-306 |
| TC-26 | Kapasite araligi disi | `capacity=0` veya `501` | 400 `VALIDATION_FAILED`, `fields.capacity="1..500"` | #1221: 400 (`:140`) | S1-306 |
| TC-27 | Kalkis satisini kapat | `PATCH /api/admin/tours/:id/sale` `{saleOpen:false, departureId}` | 200; yeni arama sonucu ve voucher engellenir, eski kayit izlenir | #1221: `setSaleOpen` (`tour-sale.ts:206+`), ucu `:146-153` | S1-306 |
| TC-28 | Kapali kalkista arama | `departures.sale_open=false` | Sonucta gorunmez (`d.sale_open` filtresi) | #1221: arama `WHERE ... AND d.sale_open` (`tour-sale.ts:129`) | S1-306 |
| TC-29 | Kapali kalkista rezervasyon | elde quote var, kalkis kapandi | 409 `TOUR_SOLD_OUT` (kosullu UPDATE 0 satir) | #1221: `:190-194` — **ayri kod yok**, kapanma ile doluluk ayni yaniti verir | S1-306 |
| TC-30 | En az kisi alti kalkis iptali | `minPax=6`, `booked=4`, operasyon "iptal et" | 200; acenteye ve otele e-posta, ucet yukleyenin kosuluna gore | **YOK** (#1241 kapsaminda degil) | S1-307 |
| TC-31 | En az kisi alti "birlestir" | ayni gun iki kalkis 4+5 kisi | Tek kalkisa birlesir, misafir listeleri tasinir | **YOK** | S1-307 |

## E. Operasyon, rehber ve cikti (S1-308, S1-309, S1-310)

| ID | Vaka | Kurulum | Beklenen API | Bugun (branch) | Madde |
| --- | --- | --- | --- | --- | --- |
| TC-32 | Rehber ata | kalkis + rehber id | 200; `guide_id` yazilir, durum `planlandi -> rehber atandi` | #1241 (draft) | S1-308 |
| TC-33 | Ayni rehber cakisan saat | rehber 09:00-13:00 turda, 10:00 turu atanir | 200 + **uyari**; atama engellenmez | #1241 (draft), spec "uyari verilir, kapasite asimi kaydedilmez" | S1-308 |
| TC-34 | Arac/sofor transferden atanir | `vehicles`/`drivers` kaydi | Atama kabul, ayni sofor cakismasi uyarir | #1241 (draft) | S1-308 |
| TC-35 | Rehber listesi indir | kalkis secili | CSV/PDF: misafir, otel, alinis saati, telefon, not | **YOK** | S1-310 |
| TC-36 | Otel bazinda alinis listesi | tarih + bolge | Otel bazinda gruplanmis liste | **YOK** | S1-310 |
| TC-37 | Gunluk tur raporu | tarih | Yapilan / gelmeyen / sorun notu | **YOK** | S1-310 |
| TC-38 | Alinis saati e-postasi | atama tamam | Acenteye ve otele e-posta | **YOK** (`documents-i18n`/`templates` tur sablonu icermiyor) | S1-310 |
| TC-39 | Durum gecisleri denetime yazilir | `basladi -> tamamlandi` | `audit` satiri kullanici + zaman | #1241 (draft) | S1-309 |
| TC-40 | No-show | `gelmedi` | 200; rapor "gelmeyen" sayar, kapasite serbest kalmaz | #1241 (draft) | S1-309 |

## F. Ozet

| Durum | Vaka |
| --- | --- |
| #1221 uzerinde calisiyor (10) | TC-01..TC-05, TC-10..TC-15, TC-17..TC-29 (TC-29 yanit kodu eksik) |
| #1221 kapsam / yukleme (5) | TC-06..TC-09 |
| #1241 draft (5) | TC-32..TC-34, TC-39, TC-40 |
| **YOK** (5) | TC-30, TC-31, TC-35..TC-38 |

Dikkat: TC-29'da "satis kapatildi" ile "kontenjan doldu" **ayni** `TOUR_SOLD_OUT` yanitini verir; spec
S1-306 ile S1-305'i ayirir. UI de `tour.error.SOLD_OUT` anahtarini arar, sunucu `TOUR_SOLD_OUT`
dondurur - `TOUR_I18N.md` §4'te kayitli.
