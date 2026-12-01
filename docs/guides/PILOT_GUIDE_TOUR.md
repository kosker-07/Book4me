# Pilot rehberi — Turlar (DMC ve alt acente)

Şartname: **S1.29** (tur ürünü yükleme, tur satışı, tur operasyonu), V1 kapsamı — owner kararı
27 Kasım 2026. Test ID'leri S1-300..S1-311. Bu bölüm otel (#794) ve transfer (#1030) bölümlerinin
devamıdır; aynı mantık, aynı ekran dili.

> Durum notu: tur satış ekranı ve tur operasyon ekranı bu sürümde **UI #1191 bekliyor**. API ve
> kurallar hazır olduğu yerde "API hazır" diye işaretlendi; ekranı olmayan adımı pilot sırasında
> "ekran yok" olarak işaretleyin, hata olarak yazmayın.

## 1. Kapsam ve roller

| Kim | Ne yapar | Not |
| --- | --- | --- |
| Operatör (Operasyon departmanı) | BED4BOOK turu yükler, kendi turunun operasyonunu yürütür | Ürün menüsünde tur yoktur; yükleme Operasyon'dadır (S1.30) |
| DMC (Operasyon alanı) | Kendi turunu yükler, kendi turunun operasyonunu yürütür | Yalnız kendi alt acentelerine satar |
| Alt acente | Tur arar, satın alır, voucher indirir | Yalnız kendisine açılmış turları görür |
| Back office | Operasyonu yürütebilir | Satış yapamaz (tur satışı acente rolüdür) |

Kapsam kapısı: sözleşmesinde **Tour** servisi ve paketinde tur modülü olmayan DMC tur menüsünü,
aramayı ve API'yi görmez (S1.5, S1.6). Yabancı kayda erişim **404** döner, 403 değil (S1.1).

## 2. Tur ürünü yükleme

Yeri: **Operasyon** (operatör) veya DMC'nin kendi Operasyon alanı. Form ve Excel ile girilir; Excel'i
sistemin kendi kodu okur, **hatalı satır yayına çıkmaz** (S1.23 ilkesi, S1-301).

Zorunlu alanlar (eksikse `400` ve hiçbir kayıt yazılmaz — S1-300):

- tur adı, bölge, tür (yarım gün / tam gün / çok günlük)
- çalıştığı günler, başlangıç saati, süre
- diller, dahil / hariç hizmetler
- özel (private) / grup (paylaşımlı)
- kalkış başına en az ve en çok kişi (kapasite)
- geçerlilik dönemleri
- **alınış noktaları**: otel veya bölge bazında alınış yeri ve saati
- **fiyat**: dönem bazında yetişkin / çocuk / bebek fiyatı; çocuk yaş bantlarını yükleyen belirler
- iptal tipi ve koşulları (fiyatı yükleyen belirler)

Ürün sahipliği: operatör yüklerse ürün BED4BOOK'undur, DMC yüklerse kendisinindir (S1.26).

## 3. Kalkışlar ve kapasite

- Her **tur + tarih** bir kalkıştır ve kendi kapasitesi vardır.
- Kapasite dolunca yeni satış yapılmaz; eşzamanlı satışta kapasite aşılmaz (otel kontenjanıyla aynı
  kilit ilkesi, S1-305).
- Operasyon tur veya kalkış bazında satışı **açar / kapatır**. Kapalı kalkışta yeni satış ve yeni
  voucher üretilmez; önceki kayıtlar izlenebilir kalır (S1-306).
- En az kişi sayısına ulaşmayan kalkış için operasyon **"iptal et"** veya **"birleştir"** kararı verir.
  İptalde acenteye ve otele e-posta gider; ücret etkisi yükleyenin iptal koşuluna göredir (S1-307).

## 4. Arama ve satış

Arama alanları: **tarih, bölge veya otel, kişi sayısı (çocuk yaşlarıyla), dil**.

Sonuç satırında gösterilmesi gerekenler: tur adı, tarih ve saat, **alınış yeri ve saati**, dil,
fiyat, iptal koşulu, **kalan kapasite** (S1-303).

Fiyat zinciri otelle aynıdır: yetişkin / çocuk yaş bandı / bebek, üzerine markup (S1.10). Acentenin
müşteri kârı (%) alanı turlarda da çalışır (S1.24b).

Rezervasyon tek başına veya bir **otel rezervasyonuna bağlı** yapılabilir. Kredi onayı, defter,
proforma ve voucher kuralları otelle aynıdır (S1.4, S1.9, S1-304):

1. Acente satın alır; limit aşılırsa rezervasyon **kredi onayı bekliyor** durumunda kalır.
2. Onay DMC'nindir (`POST /api/dmc/credit-approvals/:id/approve`); operatör kredi onaylayamaz,
   yalnız DMC tavanını değiştirebilir.
3. Onaydan sonra proforma ve voucher üretilebilir. Voucher'da **tur, tarih, alınış yeri ve saati,
   dil, kişi sayısı ve misafir adları** yer alır.

Bilinen sınır (pilot sırasında beklenen): tur satışı yalnız **iki ondalıklı** para birimlerini
işler. JPY, KWD gibi para birimleri tur aramasında sonuç döndürmez; otel aramasında döner. Tutar
dönüşümü düzeltilene kadar (görev #1327) bu iki para birimiyle tur senaryosu açmayın.

## 5. Tur operasyonu (Operations / Guiding)

**Günlük tur ekranı:** tarih seçilir; kalkışlar, kişi sayıları ve otel bazında alınış listesi
görünür. Süzgeçler: bölge, tur, dil, durum, **atanmamışlar**.

**Atama:**

- **Rehber**: rehber listesinde ad, diller, telefon ve lisans no tutulur. Aynı kişi transferde
  karşılama görevlisi olarak da kullanılabilir.
- **Araç ve şoför**: transfer kaynaklarından atanır.
- Aynı rehber, araç veya şoför çakışan saatte ikinci işe atanırsa **uyarı** verilir. Uyarı kararı
  engellemez, ama kayda geçer (S1-308).
- İstenirse bir **tedarikçi** seçilir; o durumda yalnız tedarikçi adı ve iletişimi tutulur.

**Durumlar:** `planlandı → rehber atandı → başladı → tamamlandı`; ayrıca `gelmedi (no-show)` ve
`iptal`. Her geçiş kullanıcı ve zamanla denetime yazılır (S1-309).

**Rehber kasası:** rehberin voucher ile satışı ve kasası S1.9'daki gibidir; V1'de panelden girilir.
Rehber mobil uygulaması V1 sonrasındadır.

## 6. Çıktılar ve bildirimler

İndirilebilir üç çıktı (S1-310, indirme kuralları S1-115..117):

| Çıktı | İçerik |
| --- | --- |
| Rehber listesi | kalkış bazında misafir, otel, alınış saati, telefon, not |
| Alınış listesi | otel bazında, o günün tüm turları |
| Günlük tur raporu | yapılan, gelmeyen, sorun notu |

Alınış saati acenteye ve otele e-postayla bildirilir (S1.9).

## 7. Gizlilik ve "Special Offer"

DMC'nin kendi turu **yalnız kendi alt acentelerine** ve **"Special Offer" mührüyle** görünür
(S1.26 madde 9, S1-311). Tedarikçi kimliği, net fiyat, marj ve başka acentenin verisi hiçbir tur
ekranında görünmez (S1.8). Başka DMC'nin turu bu DMC için **404**'tür.

## 8. Sık karşılaşılan durumlar

| Belirti | Anlamı | Ne yapılır |
| --- | --- | --- |
| Tur menüsü görünmüyor | Sözleşmede Tour servisi veya pakette tur modülü yok | Operatör `PUT /api/admin/agencies/:id/modules` ile modülü açar; sözleşme kapsamı imzalı olmalı |
| Arama boş dönüyor, tur kayıtlı | Kalkış yok, tarih dışında, satış kapalı ya da para birimi iki ondalıklı değil | Kalkış ve geçerlilik dönemini kontrol edin; satışı açın |
| "Kapasite dolu" | Kalkış kapasitesi doldu | Yeni kalkış açın veya mevcut kalkışın kapasitesini yükleyen artırır |
| Voucher üretilmiyor | Kalkış kapalı, kredi onayı bekliyor ya da rezervasyon `draft` | Durum ve kalkış satış durumunu kontrol edin |
| Yabancı tur 404 | Kayıt bu acentenin kapsamında değil | Beklenen davranış; hata değil |

## 9. Ekran durumu (pilot için)

| Adım | Durum |
| --- | --- |
| Tur ürünü yükleme (form + Excel) | UI #1191 bekliyor |
| Tur arama ve sonuç listesi | UI #1191 bekliyor; API hazır |
| Tur rezervasyonu, proforma, voucher | UI #1191 bekliyor; API hazır |
| Günlük tur ekranı, atama, durum geçişleri | UI #1191 bekliyor; API hazır |
| Rehber listesi / alınış listesi / günlük rapor | UI #1191 bekliyor |

Pilot sırasında bu satırlar "ekran yok" olarak işaretlenir; kural hatası ile eksik ekran ayrı yazılır.

---

# Tour chapter — English summary

Spec **S1.29**, V1 scope (owner decision 27 Nov 2026), test IDs S1-300..S1-311. Sales and operations
screens are pending **UI #1191**; the rules below are the contract the screens must follow.

1. **Loading a tour.** Done in Operations (operator) or the DMC's own Operations area, by form or
   Excel; an invalid Excel row is never published. Required: name, region, type (half / full / multi
   day), operating days, start time, duration, languages, included and excluded services,
   private or shared, min and max pax per departure, validity periods, pickup points with times,
   per-period adult / child / infant prices (the loader defines child age bands), and the
   cancellation type and terms. Missing fields answer `400` and write nothing (S1-300, S1-301).
2. **Departures and capacity.** Each tour plus date is a departure with its own capacity. A full
   departure takes no new sale, and concurrent sales never exceed capacity (S1-305). Operations opens
   or closes sales per tour or departure; a closed departure takes no new sale and no new voucher,
   while earlier records stay readable (S1-306). A departure below minimum pax is cancelled or merged
   by operations; cancellation mails the agency and the hotel, and the fee follows the loader's terms
   (S1-307).
3. **Search and sale.** Search by date, region or hotel, pax with child ages, and language. The result
   row shows tour, date and time, pickup place and time, language, price, cancellation terms and
   remaining capacity (S1-303). The price chain (adult / child band / infant, then markup) and the
   agency customer-markup field work as in hotels. Booking may stand alone or attach to a hotel
   booking; credit, ledger, proforma and voucher follow the hotel rules, and the voucher prints tour,
   date, pickup place and time, language, pax and guest names (S1-304). Known limit: tour sale accepts
   two-decimal currencies only, so a JPY or KWD tour scenario returns no result until #1327 lands.
4. **Operations.** A daily screen lists departures, pax counts and the pickup list per hotel, with
   filters for region, tour, language, status and unassigned. Assign a guide (name, languages, phone,
   licence number; the same person can greet transfers), a vehicle and a driver from transfer
   resources, and optionally a supplier (name and contact only). A clashing guide, vehicle or driver
   raises a warning (S1-308). Status chain is `planned -> guide assigned -> started -> completed`,
   plus `no-show` and `cancelled`, every transition audited with user and time (S1-309).
5. **Outputs.** Guide list (guests, hotel, pickup time, phone, note), hotel pickup list, and the daily
   report (done, no-show, problem note) are downloadable (S1-310). The pickup time goes to the agency
   and the hotel by e-mail.
6. **Access.** No Tour service in the contract or no tour module in the package means no menu, no
   search and no API (S1.5, S1.6); a foreign record answers `404` (S1.1). A DMC's own tour is visible
   only to its own sub-agencies and carries the "Special Offer" stamp (S1-311); supplier identity, net
   prices and margins stay hidden (S1.8).
