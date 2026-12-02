# PILOT_TOUR_SCENARIOS — tur ürünü, satışı ve operasyonu saha senaryoları

Task: #1192 (SERHAT), bölüm 3. Branch: `docs/pilot-tour-scenarios`. Base: `claude/clever-thompson-awnwcc` @ `ae098cda`.
Yalnız doküman; `server/` ve `web/` davranışı değişmez.

Biçim, `docs/pilot/PILOT_TRF_SCENARIOS.md` (PR #945) ve `docs/pilot/PILOT_2FA_SCENARIOS.md`
(PR #1171) ile aynıdır: `ID | amaç | ön koşul | adımlar | beklenen | spec | durum`.

## 0. Pilot indeksine eklenecek satır

Senaryo bloğu **S211–S220**. Blok 27 Kasım 2026 13:45Z'de boştur: `docs/pilot/*` içinde en yüksek
kullanılan numara `S210` (PILOT-MARKUP, PR #1161); `S123–S133`, `S171–S198` de dolu.

`PILOT_INDEX` (PR #1066, `docs/pilot-index`) tablosuna eklenecek satır:

```
| S211–S220 | Tur ürünü, satışı ve operasyonu (S1.29) | docs/pilot/PILOT_TOUR_SCENARIOS.md | pilot-tour-scenarios |
```

Çakışma çıkarsa numaraları taşı, satır metnini koru.

## 1. Durum özeti

| Durum | Senaryo |
| --- | --- |
| PASS-READY (staging'de bugün) | **0** |
| PARTIAL (ekran var, sunucu yok veya tersi) | S211, S212, S213 |
| BLOCKED-NOT-BUILT (staging'de kod yok) | S214–S220 |

Tur kodunun hiçbiri base'de yok. Staging base'den kurulduğu için S211–S220'nin tamamı, **#1221
(`feature/tour-1`) ve #1241 (`feature/tour-ops-1`, draft) merge edilmeden çalıştırılamaz.**
Senaryolar bu PR'lar merge edildiği gün koşturulacak şekilde yazıldı.

## 2. Senaryolar

| ID | Amaç | Ön koşul | Adımlar | Beklenen | spec | durum |
| --- | --- | --- | --- | --- | --- | --- |
| S211 | Tur ürününü panelden yükleme | DMC hesabı, sözleşmede Tour kapsamı | 1) Panel > Ürün ve Sözleşmeler > Turlar > Yeni 2) Zorunlu alanları doldur (ad, bölge, tür, gün, saat, süre, dil, min/max kişi, dönem, fiyat) 3) Kaydet | 201; ürün listede `Satışa açık` görünür | S1.29 §1 / S1-300 | BLOCKED-NOT-BUILT |
| S212 | Excel ile toplu yükleme, hatalı satır | 12 satırlık şablon, 2 satırda fiyat boş | 1) Excel sekmesi 2) Dosyayı seç 3) Önizle 4) Onayla | 10 tur açılır, 2 satır hata listesinde, hatalı satır yayına çıkmaz | S1-301 | BLOCKED-NOT-BUILT |
| S213 | Tour kapsamı olmayan DMC | İkinci DMC, sözleşmesinde Tour yok | 1) O hesapla giriş 2) Turlar menüsünü aç 3) Doğrudan `POST /api/admin/tours` dene | Menü görünmez veya boş; API `403 TOUR_NOT_ENABLED`; başka DMC'nin turu `404` | S1-302 | BLOCKED-NOT-BUILT |
| S214 | Tur arama ve fiyat zinciri | 1 tur, 2 dönem, 3 çocuk yaş bandı | 1) Acente oturumu 2) Arama sekmesi **Turlar** 3) Tarih + bölge + 2 yetişkin + 1 çocuk (yaş 5) + dil 4) Sonucu aç | Tur, tarih/saat, alınış yeri ve saati, dil, fiyat (markup dahil), iptal koşulu, kalan kapasite | S1.29 §2 / S1-303 | BLOCKED-NOT-BUILT |
| S215 | Tur rezervasyonu ve belgeler | S214'te bulunan teklif | 1) Teklifi seç 2) Misafir adlarını gir 3) Onayla 4) Proforma ve voucher indir | Rezervasyon `draft`/kredi akışı; defter kaydı; proforma numarası; voucher'da tur, tarih, alınış, dil, kişi, misafir adları | S1-304 | BLOCKED-NOT-BUILT |
| S216 | Kapasite dolunca satış yok | Kalkış kapasitesi 10, 10 kişi satıldı | 1) 2 kişilik yeni rezervasyon dene 2) Aynı anda ikinci tarayıcıdan da dene | İkisi de `409 TOUR_SOLD_OUT`; `booked` 10'u geçmez | S1-305 | BLOCKED-NOT-BUILT |
| S217 | Operations kalkış satışını kapatır | Aynı kalkışta açık satış + mevcut rezervasyon | 1) Operations > kalkışı kapat 2) Acente aramasında kontrol 3) Mevcut rezervasyonun voucher'ını indir | Yeni arama sonucu yok, yeni satış yok, yeni voucher yok; eski kayıtlar izlenebilir kalır | S1.29 §3 / S1-306 | BLOCKED-NOT-BUILT |
| S218 | En az kişi altı kalkış iptali | minPax 6, kalkışta 4 kişi | 1) Operations > "iptal et" 2) Bildirimleri kontrol et | Acenteye ve otele e-posta; ücret yükleyenin iptal koşuluna göre | S1-307 | BLOCKED-NOT-BUILT |
| S219 | Rehber/araç/şoför ataması ve çakışma | Günlük tur ekranı, 2 kalkış | 1) 09:00 kalkışına rehber ata 2) 10:00 kalkışına aynı rehberi ata 3) Aynı şoförü iki araca ata 4) Durumu `başladı` yap | Çakışmada **uyarı**; atama yine yapılır; durum geçişleri kullanıcı+zamanla denetime yazılır | S1.29 §4 / S1-308, S1-309 | BLOCKED-NOT-BUILT |
| S220 | Çıktılar, alınış e-postası ve mühür | S219 tamam | 1) Rehber listesini indir 2) Otel bazında alınış listesini indir 3) Günlük raporu indir 4) DMC kendi turu için alt acente oturumunda aramayı aç | Üç dosya iner; alınış saati e-postası gider; alt acente "Special Offer" mührünü görür, pazar alıcısı görmez | S1-310, S1-311 | BLOCKED-NOT-BUILT |

## 3. Kanıt tablosu

| Davranış | Kod (branch) | Test |
| --- | --- | --- |
| Tur yükleme ve alan doğrulama | `server/tour-routes.ts:51` (400 `TOUR_INVALID`) | red spec #1221 (migration 164) |
| Excel okuma | `server/tour-import/excel-reader.ts`, `tours.ts:13` (500 satır) | red spec #1221 |
| Tur kapsamı | `tourAllowed` `server/tours.ts:42`, `tour-routes.ts:42-44` | red spec #1221 |
| Arama ve fiyat | `server/tour-sale.ts:113-165` (`tourNetMinor` `:49`, bant hatası `:53`) | red spec #1221 |
| Kapasite | `holdTourSeats` `server/tour-sale.ts:189-194` (409 `TOUR_SOLD_OUT`) | red spec #1221 |
| Satışı kapatma | `setSaleOpen` `server/tour-sale.ts:206+`, uç `tour-sale-routes.ts:146-153` | red spec #1221 |
| Mühür | `tourSealVisible` `server/tour-sale.ts:45-46`, kullanım `:154` | red spec #1221 |
| Yükleme ekranı metinleri | `web/i18n.js` 56 `tour.*` anahtarı x 4 dil (PR #1206) | `tests/e2e/tour-load-ui.e2e.mjs` (#1206) |
| Operasyon panosu, atama, durumlar | PR #1241 (draft) | #1241 |
| En az kişi iptali/birleştirme, üç çıktı, alınış e-postası | **hiçbir branch'te yok** | yok |

## 4. Koşum notları

- Test verisi: bir DMC + bir alt acente + 1 tur (2 dönem, 3 yaş bandı, 2 alınış noktası) +
  1 kalkış (kapasite 10). Kredi limiti testin ilk adımında kontrol edilir; limit yoksa S215
  `awaiting_credit_approval` ile durur, bu FAIL değildir.
- S217 ve S216 aynı yanıtı (`TOUR_SOLD_OUT`) üretir; ayırt etmek için kapanış senaryosunda
  kalkış `booked < capacity` olmalı. Bu ayrım `docs/analysis/TOUR_CASES.md` TC-29'da kayıtlı (PR #1253).
- S220'nin mühür adımı AR arayüzde de kontrol edilir; mühür metni marka terimi olduğu için
  çevrilmez (`docs/analysis/TOUR_I18N.md` §6, PR #1253).
- E-posta adımlarında DMC SMTP ayarı yoksa sunucu `NO_DMC_MAIL_SETTINGS` ile atlar; bu durum
  BLOCKED-DATA olarak yazılır, FAIL değil.
