# PILOT-BOOK — arama, rezervasyon, voucher ve iptal pilot senaryoları S109–S122

Kapsam: alt acente (SA) yolculuğunun tamamı — arama → teklif (signed quote) → rezervasyon → kredi onayı →
voucher/proforma → iptal. Operatör (OP) ve DMC (DMCA) yalnız izleme/onay kollarında görünür.
Format: `docs/pilot/PILOT_PERM_SCENARIOS.md` (PR #963), `docs/pilot/PILOT_CRM2_SCENARIOS.md` (PR #973).
Docs only; spec, `server/`, `web/` değişmez. Bu PR `docs/pilot/` dizinini oluşturur (base'de yok).

**Numara notu:** Bu set S109–S122 kullanır. Görev metni S95–S108 diyordu, ancak S95–S104 #967
(PILOT-CRM2, PR #973) tarafından kullanıldı. Koordinatör farklı bir aralık isterse 14 başlık toplu
yeniden numaralanır.

Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` — §S1.12 satır 162, §S1.13 satır 170,
§S1.14 satır 182, §S1.15 satır 188, §S1.16 satır 195 (arama), §S1.24 satır 330 (arama kuralları,
ID listesi 339). Base: `93b06085`.

Verdict ölçütü: **PASS-READY** = base'de kod + o davranışı koşan test; **PARTIAL** = kod var, test ya da
zincirin bir halkası eksik; **BLOCKED-NOT-BUILT** = base'de kod yok.

## 0. Zincir tek bakışta (base `93b06085`)

| Adım | Uç | Satır | Rol |
| --- | --- | --- | --- |
| Arama | `POST /api/agency/searches` | `server/app.ts:411` | `sub_agency`, `system_admin` |
| Rezervasyon | `POST /api/agency/bookings` (gövdede `quoteId`) | `server/app.ts:769` | `sub_agency` + `requireAgency` |
| Liste | `GET /api/agency/bookings` | `server/app.ts:992` | `sub_agency` |
| Detay | `GET /api/agency/bookings/:id` | `server/app.ts:1100` | `sub_agency` |
| İptal | `POST /api/agency/bookings/:id/cancel` | `server/app.ts:1109` | `sub_agency` |
| Voucher | `GET /api/agency/bookings/:id/voucher` | `server/app.ts:1444` | `sub_agency` |
| Proforma | `GET /api/agency/bookings/:id/proforma` | `server/app.ts:1535` | `sub_agency` |

Ayrı bir "teklif" ucu yoktur: fiyat `signQuote` ile imzalanır, rezervasyonda `verifyQuote` ile açılır
(`server/app.ts:14`, `:789-790`). Yani fiyat değişikliği ancak imza doğrulamasında görülür.

## 1. Roller

| Kısa ad | Rol | Bu zincirde |
| --- | --- | --- |
| SA | `sub_agency` | Arar, rezervasyon yapar, iptal eder, voucher/proforma indirir |
| DMCA | `master_agency` | Kredi onayını verir/reddeder (`POST /api/dmc/credit-approvals/:id/approve` ya da `/reject`) |
| OP | `system_admin` | Tüm rezervasyonlar, voucher/proforma; kredi onayı **veremez** |
| BO | `back_office` | Okur, voucher/proforma; kredi onayı veremez |

## 2. Senaryolar

Alanlar: **ID | amaç | ön koşul | adımlar | beklenen | spec | durum**.

### S109 — Arama teklif döndürür (görünürlük zinciri tam)
- **Amaç:** Yayınlanmış, stoklu, aktif para birimli otelin aramada görünmesi.
- **Ön koşul:** SA oturumu; otel SA'nın DMC'sine bağlı ve "Acenteye yayınla" yapılmış; hedef gecelerde
  `inventory_daily` satırı var (`allotment - reserved >= istenen oda`); para birimi `currencies.active`.
- **Adımlar:** Tarih ve yetişkin/çocuk sayısını gir, ara. Sonra sırayla (a) yayını kapat, (b) allotment'i 0
  yap, (c) para birimini pasife al ve her seferinde yeniden ara.
- **Beklenen:** Yalnız ilk hâlde teklif gelir. Her kapatmada sonuç kümesi küçülür, hata değil boş liste
  döner. Teklif yoksa "sonuç yok" ekranı çıkar.
- **Spec:** §S1.16 satır 195, S1-160. **Durum:** PASS-READY — `packages-search.e2e.mjs`,
  `marketplace-invariants.test.ts`.

### S110 — Arama kuralları: oda sayısı, konaklama, çocuk yaşı
- **Amaç:** Sınırların ve konaklama kurallarının aramada uygulanması.
- **Ön koşul:** En az bir otel; `min_stay`/`max_stay_nights`/`release_days` değerleri bilinen bir kontrat.
- **Adımlar:** (a) 6 oda iste, (b) 61 gece iste, (c) 18 yaşında çocuk gir, (d) `min_stay` altında gece
  iste, (e) `release_days` değerinden yakın giriş iste.
- **Beklenen:** (a)(b)(c) `400 VALIDATION_FAILED` (5 oda / 60 gece / 0-17 yaş); (d) `MIN_STAY`, (e)
  `RELEASE_PASSED`; konaklama üst sınırı kontrat değeri yoksa 21 gece (`DEFAULT_MAX_STAY_NIGHTS`).
- **Spec:** §S1.24 satır 330, S1-211, S1-213, S1-214. **Durum:** PASS-READY —
  `occupancy-booking.integration.test.ts`, `occupancy-pricing.test.ts`, `child-age-bands`,
  `rules.test.ts`.

### S111 — Stok ve satış durdurma
- **Amaç:** Satışa kapalı gecenin teklif üretmemesi.
- **Ön koşul:** SA oturumu; bir otel.
- **Adımlar:** (a) hedef gecenin allotment'ini `reserved` seviyesine indir, (b) `rate_plans.active=false`
  yap, (c) bir geceyi `inventory_daily`'den sil; her adımda ara.
- **Beklenen:** Üç durumda da o otel sonuçtan düşer (hata değil). Tarih aralığına özel satış durdurma
  yoktur; kapatma ya planın tamamını ya da tek gecenin stokunu etkiler.
- **Spec:** §S1.16 satır 195, S1-160. **Durum:** PARTIAL — kod var
  (`server/admin-routes.ts:301`, `server/app.ts:283` filtresi), tarih aralığı stop-sale testi yok.

### S112 — Özel teklif (SPO) fiyata yansır
- **Amaç:** Tanımlı özel teklifin arama ve rezervasyon fiyatında görünmesi.
- **Ön koşul:** Geçerli tarih aralığında `special_offers` + `special_offer_rooms` kaydı.
- **Adımlar:** Teklifi oluştur, ara, teklif fiyatı ile normal fiyatı karşılaştır.
- **Beklenen (istenen):** Teklif fiyatı uygulanır ve rezervasyonda korunur.
- **Beklenen (bugün):** Fiyat değişmez. `special_offers` yalnız yönetim CRUD'unda okunur
  (`server/admin-routes.ts:334-435`); `app.ts`, `quotes.ts` ve `occupancy-pricing.ts` tabloyu hiç okumaz.
- **Spec:** §S1.13 satır 170. **Durum:** BLOCKED-NOT-BUILT — kayıt var, fiyatlama yok. Pilot bunu
  "teklif uygulanmadı" olarak görürse bu bir hata kaydı değil, bilinen boşluktur.

### S113 — Tekliften rezervasyon: zorunlu alanlar ve doluluk eşleşmesi
- **Amaç:** Rezervasyonun yalnız imzalı teklifle ve teklifteki dolulukla açılması.
- **Ön koşul:** Geçerli `quoteId` (30 dk içinde üretilmiş); misafir bilgileri.
- **Adımlar:** (a) `Idempotency-Key` olmadan gönder, (b) dokuz misafir alanından birini boş bırak,
  (c) yetişkin sayısını tekliftekinden farklı gönder, (d) çocuk yaşlarını değiştir.
- **Beklenen:** (a) `400 IDEMPOTENCY_KEY_REQUIRED`, (b) `400 VALIDATION_FAILED` ve alan adı,
  (c)(d) `409 QUOTE_OCCUPANCY_MISMATCH`. Doğru gönderimde rezervasyon açılır.
- **Spec:** §S1.12 satır 162. **Durum:** PASS-READY — `booking.integration.test.ts`,
  `occupancy-booking.integration.test.ts`.

### S114 — Taslak rezervasyon
- **Amaç:** `draft: true` ile onaya düşmeden taslak açılması ve sonradan gönderilmesi.
- **Ön koşul:** S113'teki geçerli gövde.
- **Adımlar:** Taslak aç; listede gör; gönder; durum geçmişini kontrol et.
- **Beklenen:** Taslak `draft` durumunda açılır; gönderimde `pending` ya da limit aşıldıysa
  `awaiting_credit_approval` olur. Her geçiş `booking_status_history` ve audit'e yazılır.
- **Spec:** §S1.12 satır 162. **Durum:** PASS-READY — `booking.integration.test.ts` (taslak yolu).

### S115 — Kredi limiti aşımı ve DMC onayı
- **Amaç:** Limiti aşan rezervasyonun onaya düşmesi, DMC'nin onaylaması ya da reddetmesi.
- **Ön koşul:** SA'nın `credit_limit_eur` değeri rezervasyon tutarından küçük.
- **Adımlar:** Rezervasyonu gönder ve durumu kontrol et. Sonra DMCA oturumuyla onayla. Aynı akışı OP ve
  BO oturumuyla tekrarla.
- **Beklenen:** Durum `awaiting_credit_approval`; DMCA `POST /api/dmc/credit-approvals/:id/approve` ile
  `pending` durumuna geçer (`booking.credit_approved` audit), `/reject` ile `rejected` olur
  (`booking.rejected`). OP ve BO bu uçlarda `403` alır — operatör limiti değiştirebilir, onay veremez.
- **Spec:** §S1.12 satır 162; durum kümesi `030_credit_limit_approval.sql:9`. **Durum:** PASS-READY —
  `dmc-credit.integration.test.ts`, `booking.integration.test.ts`.

### S116 — Liste, detay ve tenant izolasyonu
- **Amaç:** SA'nın yalnız kendi rezervasyonlarını görmesi.
- **Ön koşul:** İki farklı acentenin rezervasyonu.
- **Adımlar:** SA listesini aç; başka acentenin rezervasyon id'siyle detay, voucher ve iptal dene.
- **Beklenen:** Liste kendi satırlarını döner (süzgeç yok, en yeni 500). Yabancı id'de detay, voucher ve
  iptal `404 BOOKING_NOT_FOUND` döner. OP listesi platform genelidir (`/api/backoffice/bookings`).
- **Spec:** §S1.12 satır 162. **Durum:** PASS-READY — `tenant-404-booking.integration.test.ts`,
  `booking.integration.test.ts` (11b).

### S117 — Arama ile rezervasyon arasında fiyat değişimi
- **Amaç:** Fiyat ya da stok değiştiğinde sessiz rezervasyon yapılmaması.
- **Ön koşul:** Alınmış `quoteId`; sonra fiyat ya da stok değiştirilmiş.
- **Adımlar:** Teklifi al, fiyatı değiştir, rezervasyonu gönder. Süresi geçmiş teklifle tekrarla.
- **Beklenen:** `409 PRICE_CHANGED` (stok yoksa `ALLOTMENT_UNAVAILABLE`), süre geçmişse
  `409 QUOTE_EXPIRED`. Kullanıcıya tek bir genel uyarı gösterilir; yeniden fiyat alma ekranı yoktur.
- **Spec:** §S1.12 satır 162, §S1.16 satır 195. **Durum:** PARTIAL — sunucu kodu ve `rules.test.ts`
  (süre) var; `PRICE_CHANGED` için ID etiketli test yok, panelde onay akışı yok (`web/app.js` tek cümle).

### S118 — Voucher yalnız onaylı rezervasyonda
- **Amaç:** Belgenin doğru durumda ve seçilen dilde üretilmesi.
- **Ön koşul:** Aynı rezervasyonun `pending`, `awaiting_credit_approval` ve `approved` hâlleri.
- **Adımlar:** Üç durumda voucher indir; belge dilini TR/EN/AR/RU olarak ayırıp tekrar indir.
- **Beklenen:** Yalnız `approved` durumunda PDF döner; diğerlerinde
  `409 VOUCHER_REQUIRES_APPROVED_BOOKING` ve mevcut durum gövdede gelir. Belge `document_language`
  alanına göre üretilir; Arapça metin bugün render edilemez (yazı tipi ve şekillendirme eksiği),
  etiketler İngilizceye düşer.
- **Spec:** §S1.14 satır 182. **Durum:** PARTIAL — kod var (`server/app.ts:1422`), AR/RU paritesi açık
  (VOUCHER-I18N, PR #834).

### S119 — Proforma yalnız pending/approved, sürüm ve yeniden düzenleme
- **Amaç:** Proforma numarasının tekilliği ve sürüm davranışı.
- **Ön koşul:** `pending` ve `approved` iki rezervasyon.
- **Adımlar:** İki kez indir (aynı içerik mi?), taslakta dene, OP ile yeniden düzenle.
- **Beklenen:** İlk istek sürüm 1 üretir (`PF-YYYY-000001`), sonraki istekler aynı belgeyi döner;
  `draft`/`cancelled`/`rejected` için `409`; OP `POST .../proforma/reissue` yeni sürüm üretir ve öncekine
  bağlar.
- **Spec:** §S1.14 satır 182, §S1.15 satır 188. **Durum:** PASS-READY — `phase1-api.integration.test.ts`,
  `j24-proforma-issuer.integration.test.ts`.

### S120 — İptal: taslak ve bekleyen rezervasyon
- **Amaç:** SA'nın kendi taslağını ya da bekleyen rezervasyonunu iptal etmesi.
- **Ön koşul:** `draft`, `awaiting_credit_approval` ve `pending` üç rezervasyon.
- **Adımlar:** Panelden iptal düğmesini kullan; sonra API'yi doğrudan çağır.
- **Beklenen:** Sunucu üç durumdan da iptali kabul eder (`server/app.ts:1112`). Panelde düğme yalnız
  `draft` ve `pending` için görünür (`web/app.js:1297`), yani `awaiting_credit_approval` iptali ekranda
  yoktur; API ile çalışır. İptal `booking_status_history` ve audit'e yazılır.
- **Spec:** §S1.13 satır 170. **Durum:** PARTIAL — sunucu PASS-READY
  (`booking.integration.test.ts` 11b), UI eksiği ayrı iş kalemi.

### S121 — Onaylı rezervasyonun iptali reddedilir
- **Amaç:** Yanlış durumda iptalin engellenmesi.
- **Ön koşul:** `approved` rezervasyon; ayrıca başka acentenin bir id'si.
- **Adımlar:** İptal çağrısını iki id ile yap.
- **Beklenen:** Onaylı kendi rezervasyonunda `409 CANCEL_NOT_ALLOWED` ve mevcut durum; yabancı id'de
  `404 BOOKING_NOT_FOUND`. Operatör müdahalesi (takeover, penalty waiver) ayrı uçlardadır
  (`server/app.ts:1281`).
- **Spec:** §S1.13 satır 170. **Durum:** PASS-READY — `booking.integration.test.ts`,
  `booking-intervention.integration.test.ts`.

### S122 — İptal cezası önizlemesi ve feragat
- **Amaç:** İptalden önce cezanın gösterilmesi.
- **Ön koşul:** İptal politikası tanımlı kontrat ve politika kesim tarihi geçmiş bir rezervasyon.
- **Adımlar:** Cezayı hesapla; cezadan feragat et; tekrar hesapla.
- **Beklenen:** Politika kesimine göre ceza tutarı döner; feragat audit'e yazılır
  (`booking.penalty_waived`) ve sonraki hesapta 0 olur. Panelde önizleme çağrısı yoktur; bu adım API ya
  da operatör tarafından yürütülür.
- **Spec:** §S1.13 satır 170. **Durum:** PARTIAL — kod var (`server/cancel-penalty-routes.ts`,
  `cancel-penalty.integration.test.ts`), `web/` çağırıcısı yok.

## 3. Verdict özeti

| Durum | Senaryolar | Adet |
| --- | --- | --- |
| PASS-READY | S109, S110, S113, S114, S115, S116, S119, S121 | 8 |
| PARTIAL | S111, S117, S118, S120, S122 | 5 |
| BLOCKED-NOT-BUILT | S112 | 1 |

Pilot koşulabilir: çekirdek zincir (arama → rezervasyon → kredi onayı → voucher/proforma → iptal)
base'de çalışıyor ve test edilmiş. Beklenen sapmalar: özel teklif fiyatlaması yok (S112), fiyat değişimi
onay ekranı yok (S117), Arapça belge yok (S118), `awaiting_credit_approval` iptal düğmesi yok (S120),
panelde ceza önizlemesi yok (S122).

## 4. Kanıt tablosu

| Davranış | Kod | Test |
| --- | --- | --- |
| Arama ve görünürlük | `server/app.ts:411`, filtre `:283` | `packages-search.e2e.mjs`, `marketplace-invariants.test.ts` |
| Oda, gece, yaş sınırları | `server/validation.ts:7`, `:71` | `occupancy-booking.integration.test.ts` |
| Konaklama kuralları | `server/app.ts:321-327`, `:319` | `rules.test.ts`, `occupancy-pricing.test.ts` |
| İmzalı teklif | `server/quotes.ts` `signQuote`/`verifyQuote`, `app.ts:789` | `rules.test.ts` (süre), `booking.integration.test.ts` |
| Rezervasyon ve kredi | `server/app.ts:759`, `:769`, `:846-847` | `booking.integration.test.ts`, `dmc-credit.integration.test.ts` |
| Durum kümesi | `030_credit_limit_approval.sql:9` | `booking.integration.test.ts` |
| Voucher | `server/app.ts:1418-1444` | `document-language.integration.test.ts`, `mail.test.ts` |
| Proforma | `server/app.ts:1535`, `PROFORMA_STATUSES` | `phase1-api.integration.test.ts` |
| İptal | `server/app.ts:1109-1124` | `booking.integration.test.ts` 11b |
| Ceza | `server/cancel-penalty-routes.ts` | `cancel-penalty.integration.test.ts` |
| Özel teklif | `server/admin-routes.ts:334-435` (yalnız CRUD) | `special-offers.integration.test.ts` (CRUD) |

## 5. Koşum notları

- 30 dakikalık teklif ömrü vardır (`server/quotes.ts`): S113 ve S117 adımları oturumlar arasında
  bekletilmemeli.
- `Idempotency-Key` zorunludur; aynı anahtarın tekrarı çift rezervasyon üretmemelidir (S113 tekrar testi).
- Operatör kredi onayı veremez (S115). Pilot ekibinde DMCA hesabı yoksa bu adım bloke olur; bu bir yetki
  kuralıdır, hata değildir.
- Belge indirmeleri PDF döndürür; AR/RU için S118'deki sınır geçerlidir.

## 6. Çapraz referanslar

- Rezervasyon, voucher ve proforma uçlarının rol matrisi: `docs/pilot/PILOT_PERM_SCENARIOS.md` (PR #963).
- CRM tarafındaki müşteri 360 ve vaka senaryoları: `docs/pilot/PILOT_CRM2_SCENARIOS.md` (PR #973).
- İptal cezası ve müdahale davranışı: `docs/analysis/PILOT_ACCEPT.md` (PR #764).
