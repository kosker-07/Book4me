# PILOT-BOOK — arama, rezervasyon, voucher ve iptal pilot senaryolari S109-S122

Kapsam: alt acente (SA) yolculugunun tamami — arama -> teklif (signed quote) -> rezervasyon -> kredi onayi ->
voucher/proforma -> iptal. Operator (OP) ve DMC (DMCA) yalniz izleme/onay kollarinda gorunur.
Format: `docs/pilot/PILOT_PERM_SCENARIOS.md` (PR #963), `docs/pilot/PILOT_CRM2_SCENARIOS.md` (PR #973).
Docs only; spec, `server/`, `web/` degismez. Bu PR `docs/pilot/` dizinini olusturur (base'de yok).

**Numara notu:** Bu set S109-S122 kullanir. Gorev metni S95-S108 diyordu, ancak S95-S104 #967
(PILOT-CRM2, PR #973) tarafindan kullanildi. Koordinator farkli bir aralik isterse 14 baslik toplu
yeniden numaralanir.

Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` — S1.12 satir 162, S1.13 satir 170,
S1.14 satir 182, S1.15 satir 188, S1.16 satir 195 (arama), S1.24 satir 330 (arama kurallari,
ID listesi 339). Base: `93b06085`.

Verdict olcutu: **PASS-READY** = base'de kod + o davranisi kosan test; **PARTIAL** = kod var, test ya da
zincirin bir halkasi eksik; **BLOCKED-NOT-BUILT** = base'de kod yok.

## 0. Zincir tek bakista (base `93b06085`)

| Adim | Uc | Satir | Rol |
| --- | --- | --- | --- |
| Arama | `POST /api/agency/searches` | `server/app.ts:411` | `sub_agency`, `system_admin` |
| Rezervasyon | `POST /api/agency/bookings` (govdede `quoteId`) | `server/app.ts:769` | `sub_agency` + `requireAgency` |
| Liste | `GET /api/agency/bookings` | `server/app.ts:992` | `sub_agency` |
| Detay | `GET /api/agency/bookings/:id` | `server/app.ts:1100` | `sub_agency` |
| Iptal | `POST /api/agency/bookings/:id/cancel` | `server/app.ts:1109` | `sub_agency` |
| Voucher | `GET /api/agency/bookings/:id/voucher` | `server/app.ts:1444` | `sub_agency` |
| Proforma | `GET /api/agency/bookings/:id/proforma` | `server/app.ts:1535` | `sub_agency` |

Ayri bir "teklif" ucu yoktur: fiyat `signQuote` ile imzalanir, rezervasyonda `verifyQuote` ile acilir
(`server/app.ts:14`, `:789-790`). Yani fiyat degisikligi ancak imza dogrulamasinda gorulur.

## 1. Roller

| Kisa ad | Rol | Bu zincirde |
| --- | --- | --- |
| SA | `sub_agency` | Arar, rezervasyon yapar, iptal eder, voucher/proforma indirir |
| DMCA | `master_agency` | Kredi onayini verir/reddeder (`POST /api/dmc/credit-approvals/:id/approve` ya da `/reject`) |
| OP | `system_admin` | Tum rezervasyonlar, voucher/proforma; kredi onayi **veremez** |
| BO | `back_office` | Okur, voucher/proforma; kredi onayi veremez |

## 2. Senaryolar

Alanlar: **ID | amac | on kosul | adimlar | beklenen | spec | durum**.

### S109 — Arama teklif dondurur (gorunurluk zinciri tam)
- **Amac:** Yayinlanmis, stoklu, aktif para birimli otelin aramada gorunmesi.
- **On kosul:** SA oturumu; otel SA'nin DMC'sine bagli ve "Acenteye yayinla" yapilmis; hedef gecelerde
  `inventory_daily` satiri var (`allotment - reserved >= istenen oda`); para birimi `currencies.active`.
- **Adimlar:** Tarih + yetiskin/cocuk gir, ara. Sonra sirayla (a) yayini kapat, (b) allotment'i 0 yap,
  (c) para birimini pasife al ve her seferinde yeniden ara.
- **Beklenen:** Yalniz ilk halde teklif gelir. Her kapatmada sonuc kumesi kuculur, hata degil bos liste
  doner. Teklif yoksa "sonuc yok" ekrani cikar.
- **Spec:** S1.16 satir 195, S1-160. **Durum:** PASS-READY — `packages-search.e2e.mjs`,
  `marketplace-invariants.test.ts`.

### S110 — Arama kurallari: oda sayisi, konaklama, cocuk yasi
- **Amac:** Sinirlarin ve konaklama kurallarinin aramada uygulanmasi.
- **On kosul:** En az bir otel; `min_stay`/`max_stay_nights`/`release_days` degerleri bilinen bir kontrat.
- **Adimlar:** (a) 6 oda iste, (b) 61 gece iste, (c) 18 yasinda cocuk gir, (d) `min_stay` altinda gece iste,
  (e) `release_days`'ten yakin giris iste.
- **Beklenen:** (a)(b)(c) `400 VALIDATION_FAILED` (5 oda / 60 gece / 0-17 yas); (d) `MIN_STAY`,
  (e) `RELEASE_PASSED`; konaklama ust siniri kontrat degeri yoksa 21 gece (`DEFAULT_MAX_STAY_NIGHTS`).
- **Spec:** S1.24 satir 330, S1-211, S1-213, S1-214. **Durum:** PASS-READY —
  `occupancy-booking.integration.test.ts`, `occupancy-pricing.test.ts`, `child-age-bands`,
  `rules.test.ts`.

### S111 — Stok ve satis durdurma
- **Amac:** Satisa kapali gecenin teklif uretmemesi.
- **On kosul:** SA oturumu; bir otel.
- **Adimlar:** (a) hedef gecenin allotment'ini `reserved` seviyesine indir, (b) `rate_plans.active=false`
  yap, (c) bir geceyi `inventory_daily`'den sil, her adimda ara.
- **Beklenen:** Uc durumda da o otel sonuctan duser (hata degil). Tarih araligina ozel satis durdurma
  yoktur; kapatma ya planin tamamini ya da tek gecenin stokunu etkiler.
- **Spec:** S1.16 satir 195, S1-160. **Durum:** PARTIAL — kod var
  (`server/admin-routes.ts:301`, `server/app.ts:283` filtre), tarih araligi stop-sale testi yok.

### S112 — Ozel teklif (SPO) fiyata yansir
- **Amac:** Tanimli ozel teklifin arama/rezervasyon fiyatinda gorunmesi.
- **On kosul:** Gecerli tarih araliginda `special_offers` + `special_offer_rooms` kaydi.
- **Adimlar:** Teklifi olustur, ara, teklif fiyati ile normal fiyati karsilastir.
- **Beklenen (istenen):** Teklif fiyati uygulanir ve rezervasyonda korunur.
- **Beklenen (bugun):** Fiyat degismez. `special_offers` yalniz yonetim CRUD'unda okunur
  (`server/admin-routes.ts:334-435`); `app.ts`, `quotes.ts`, `occupancy-pricing.ts` tabloyu hic okumaz.
- **Spec:** S1.13 satir 170. **Durum:** BLOCKED-NOT-BUILT — kayit var, fiyatlama yok. Pilot bunu
  "teklif uygulanmadi" olarak gorurse bu bir hata kaydi degil, bilinen bosluktur.

### S113 — Tekliften rezervasyon: zorunlu alanlar ve doluluk eslesmesi
- **Amac:** Rezervasyonun yalniz imzali teklifle ve teklifteki dolulukla acilmasi.
- **On kosul:** Gecerli `quoteId` (30 dk icinde uretilmis); misafir bilgileri.
- **Adimlar:** (a) `Idempotency-Key` olmadan gonder, (b) dokuz misafir alanindan birini bos birak,
  (c) yetiskin sayisini tekliftekinden farkli gonder, (d) cocuk yaslarini degistir.
- **Beklenen:** (a) `400 IDEMPOTENCY_KEY_REQUIRED`, (b) `400 VALIDATION_FAILED` + alan adi,
  (c)(d) `409 QUOTE_OCCUPANCY_MISMATCH`. Dogru gonderimde rezervasyon acilir.
- **Spec:** S1.12 satir 162. **Durum:** PASS-READY — `booking.integration.test.ts`,
  `occupancy-booking.integration.test.ts`.

### S114 — Taslak rezervasyon
- **Amac:** `draft: true` ile onaya dusmeden taslak acilmasi, sonradan gonderilmesi.
- **On kosul:** S113'teki gecerli govde.
- **Adimlar:** Taslak ac; listede gor; gonder; durum gecmisini kontrol et.
- **Beklenen:** Taslak `draft` durumunda acilir; gonderimde `pending` ya da limit asildiysa
  `awaiting_credit_approval` olur. Her gecis `booking_status_history` ve audit'e yazilir.
- **Spec:** S1.12 satir 162. **Durum:** PASS-READY — `booking.integration.test.ts` (taslak yolu).

### S115 — Kredi limiti asimi ve DMC onayi
- **Amac:** Limiti asan rezervasyonun onaya dusmesi, DMC'nin onaylamasi/reddetmesi.
- **On kosul:** SA'nin `credit_limit_eur` degeri rezervasyon tutarindan kucuk.
- **Adimlar:** Rezervasyonu gonder; durumu kontrol et. Sonra DMCA oturumuyla onayla. Ayni akisi OP ve
  BO oturumuyla tekrarla.
- **Beklenen:** Durum `awaiting_credit_approval`; DMCA `POST /api/dmc/credit-approvals/:id/approve`
  ile `pending`'e gecer (`booking.credit_approved` audit), `/reject` ile `rejected`
  (`booking.rejected`). OP/BO bu uclarda `403` alir — operator limiti degistirebilir, onay veremez.
- **Spec:** S1.12 satir 162; durum kumesi `030_credit_limit_approval.sql:9`. **Durum:** PASS-READY —
  `dmc-credit.integration.test.ts`, `booking.integration.test.ts`.

### S116 — Liste, detay ve tenant izolasyonu
- **Amac:** SA'nin yalniz kendi rezervasyonlarini gormesi.
- **On kosul:** Iki farkli acentenin rezervasyonu.
- **Adimlar:** SA listesini ac; baska acentenin rezervasyon id'siyle detay, voucher ve iptal dene.
- **Beklenen:** Liste kendi satirlarini doner (suzgec yok, en yeni 500). Yabanci id'de detay/voucher/iptal
  `404 BOOKING_NOT_FOUND`. OP listesi platform genelidir (`/api/backoffice/bookings`).
- **Spec:** S1.12 satir 162. **Durum:** PASS-READY — `tenant-404-booking.integration.test.ts`,
  `booking.integration.test.ts` (11b).

### S117 — Arama ile rezervasyon arasinda fiyat degisimi
- **Amac:** Fiyat/stok degistiginde sessiz rezervasyon yapilmamasi.
- **On kosul:** Alinmis `quoteId`; sonra fiyat ya da stok degistirilmis.
- **Adimlar:** Teklifi al, fiyati degistir, rezervasyonu gonder. Suresi gecmis teklifle tekrarla.
- **Beklenen:** `409 PRICE_CHANGED` (stok yoksa `ALLOTMENT_UNAVAILABLE`), sure gecmisse
  `409 QUOTE_EXPIRED`. Kullaniciya tek bir genel uyari gosterilir; yeniden fiyat alma ekrani yoktur.
- **Spec:** S1.12 satir 162, S1.16 satir 195. **Durum:** PARTIAL — sunucu kodu ve `rules.test.ts`
  (sure) var; `PRICE_CHANGED` icin ID etiketli test yok, panelde onay akisi yok
  (`web/app.js` tek cumle).

### S118 — Voucher yalniz onayli rezervasyonda
- **Amac:** Belgenin dogru durumda ve secilen dilde uretilmesi.
- **On kosul:** Ayni rezervasyonun `pending`, `awaiting_credit_approval`, `approved` halleri.
- **Adimlar:** Uc durumda voucher indir; belge dilini TR/EN/AR/RU olarak ayirip tekrar indir.
- **Beklenen:** Yalniz `approved` durumunda PDF doner; digerlerinde `409 VOUCHER_REQUIRES_APPROVED_BOOKING`
  ve mevcut durum govdede. Belge `document_language` alanina gore uretilir; Arapca metin bugun
  render edilemez (yazi tipi/sekillendirme eksigi), etiketler Ingilizceye duser.
- **Spec:** S1.14 satir 182. **Durum:** PARTIAL — kod var (`server/app.ts:1422`), AR/RU paritesi acik
  (VOUCHER-I18N, PR #834).

### S119 — Proforma yalniz pending/approved, surum ve yeniden duzenleme
- **Amac:** Proforma numarasinin tekilligi ve surum davranisi.
- **On kosul:** `pending` ve `approved` iki rezervasyon.
- **Adimlar:** Iki kez indir (ayni icerik mi?), taslakta dene, OP ile yeniden duzenle.
- **Beklenen:** Ilk istek surum 1 uretir (`PF-YYYY-000001`), sonraki istekler ayni belgeyi doner;
  `draft`/`cancelled`/`rejected` icin `409`; OP `POST .../proforma/reissue` yeni surum uretir ve oncekine
  baglar.
- **Spec:** S1.14 satir 182, S1.15 satir 188. **Durum:** PASS-READY — `phase1-api.integration.test.ts`,
  `j24-proforma-issuer.integration.test.ts`.

### S120 — Iptal: taslak ve bekleyen rezervasyon
- **Amac:** SA'nin kendi taslagini/bekleyenini iptal etmesi.
- **On kosul:** `draft`, `awaiting_credit_approval`, `pending` uc rezervasyon.
- **Adimlar:** Panelden iptal dugmesini kullan; sonra API'yi dogrudan cagir.
- **Beklenen:** Sunucu uc durumdan da iptali kabul eder (`server/app.ts:1112`). Panelde dugme yalniz
  `draft` ve `pending` icin gorunur (`web/app.js:1297`), yani `awaiting_credit_approval` iptali
  ekranda yoktur — API ile calisir. Iptal `booking_status_history` + audit'e yazilir.
- **Spec:** S1.13 satir 170. **Durum:** PARTIAL — sunucu PASS-READY
  (`booking.integration.test.ts` 11b), UI eksigi ayri is kalemi.

### S121 — Onayli rezervasyonun iptali reddedilir
- **Amac:** Yanlis durumda iptalin engellenmesi.
- **On kosul:** `approved` rezervasyon; ayrica baska acentenin bir id'si.
- **Adimlar:** Iptal cagrisini iki id ile yap.
- **Beklenen:** Onayli kendi rezervasyonunda `409 CANCEL_NOT_ALLOWED` + mevcut durum; yabanci id'de
  `404 BOOKING_NOT_FOUND`. Operator mudahalesi (takeover/penalty waiver) ayri uclardadir
  (`server/app.ts:1281`).
- **Spec:** S1.13 satir 170. **Durum:** PASS-READY — `booking.integration.test.ts`,
  `booking-intervention.integration.test.ts`.

### S122 — Iptal cezasi onizlemesi ve feragat
- **Amac:** Iptalden once cezanin gosterilmesi.
- **On kosul:** Iptal politikasi tanimli kontrat + politika kesim tarihi gecmis bir rezervasyon.
- **Adimlar:** Cezayi hesapla; cezayi feragat et; tekrar hesapla.
- **Beklenen:** Politika kesimine gore ceza tutari doner; feragat audit'e yazilir
  (`booking.penalty_waived`) ve sonraki hesapta 0 olur. Panelde onizleme cagrisi yoktur; bu adim
  API/operator tarafindan yurutulur.
- **Spec:** S1.13 satir 170. **Durum:** PARTIAL — kod var (`server/cancel-penalty-routes.ts`,
  `cancel-penalty.integration.test.ts`), `web/` cagiricisi yok.

## 3. Verdict ozeti

| Durum | Senaryolar | Adet |
| --- | --- | --- |
| PASS-READY | S109, S110, S113, S114, S115, S116, S119, S121 | 8 |
| PARTIAL | S111, S117, S118, S120, S122 | 5 |
| BLOCKED-NOT-BUILT | S112 | 1 |

Pilot kosulabilir: cekirdek zincir (arama -> rezervasyon -> kredi onayi -> voucher/proforma -> iptal)
base'de calisiyor ve test edilmis. Beklenen sapmalar: ozel teklif fiyatlamasi yok (S112), fiyat degisimi
onay ekrani yok (S117), Arapca belge yok (S118), `awaiting_credit_approval` iptal dugmesi yok (S120),
panelde ceza onizlemesi yok (S122).

## 4. Kanit tablosu

| Davranis | Kod | Test |
| --- | --- | --- |
| Arama + gorunurluk | `server/app.ts:411`, filtre `:283` | `packages-search.e2e.mjs`, `marketplace-invariants.test.ts` |
| Oda/gece/yas sinirlari | `server/validation.ts:7`, `:71` | `occupancy-booking.integration.test.ts` |
| Konaklama kurallari | `server/app.ts:321-327`, `:319` | `rules.test.ts`, `occupancy-pricing.test.ts` |
| Imzali teklif | `server/quotes.ts` `signQuote`/`verifyQuote`, `app.ts:789` | `rules.test.ts` (sure), `booking.integration.test.ts` |
| Rezervasyon + kredi | `server/app.ts:759`, `:769`, `:846-847` | `booking.integration.test.ts`, `dmc-credit.integration.test.ts` |
| Durum kumesi | `030_credit_limit_approval.sql:9` | `booking.integration.test.ts` |
| Voucher | `server/app.ts:1418-1444` | `document-language.integration.test.ts`, `mail.test.ts` |
| Proforma | `server/app.ts:1535`, `PROFORMA_STATUSES` | `phase1-api.integration.test.ts` |
| Iptal | `server/app.ts:1109-1124` | `booking.integration.test.ts` 11b |
| Ceza | `server/cancel-penalty-routes.ts` | `cancel-penalty.integration.test.ts` |
| Ozel teklif | `server/admin-routes.ts:334-435` (yalniz CRUD) | `special-offers.integration.test.ts` (CRUD) |

## 5. Kosum notlari

- 30 dakikalik teklif omru vardir (`server/quotes.ts`): S113/S117 adimlari oturumlar arasinda
  bekletilmemeli.
- `Idempotency-Key` zorunludur; ayni anahtarin tekrari cift rezervasyon uretmemelidir (S113 tekrar testi).
- Operator kredi onayi veremez (S115). Pilot ekibinde DMCA hesabi yoksa bu adim bloke olur — bu bir
  yetki kuralidir, hata degildir.
- Belge indirmeleri PDF dondurur; AR/RU icin S118'deki sinir gecerlidir.

## 6. Yeniden kullanilan capraz referanslar

- Rezervasyon/voucher/proforma uclarinin rol matrisi: `docs/pilot/PILOT_PERM_SCENARIOS.md` (PR #963).
- CRM tarafindaki musteri 360 / vaka senaryolari: `docs/pilot/PILOT_CRM2_SCENARIOS.md` (PR #973).
- Iptal cezasi ve mudahale davranisi: `docs/analysis/PILOT_ACCEPT.md` (PR #764).
