# STAGING-CHECK-V1-LOGIN — giriş gerektiren pilot senaryoları

Yapan: Claude-PC (sahibin bilgisayarı), 25 Kasım 2026, ~23:15–00:30 TRT. Görev: #811.
Ortam: `https://agent.bed4book.com/app/` (staging). Senaryo kaynağı: PR #764 (`PILOT-ACCEPT.md`), engelli liste: PR #806 (`STAGING-CHECK-V1.md`).

## 0. Kapsam ve sınırlar (önce bunu oku)

- **Hesaplar:** sahibin verdiği 3 hesap: **operatör**, **DMC (Gpard)**, **alt acente**. `PILOT-ACCEPT.md` §2'deki 7 giriş (BO, DMCL, A1..A3, L1..L3) **yok**; ikinci kiracı ve back_office hesabı olmadığı için o senaryo adımları **çalıştırılmadı** ("hesap yok"). Yeni hesap açılmadı.
- **Veri değiştirilmedi:** rezervasyon, sözleşme, kredi limiti, ayar, acente/kullanıcı kaydı oluşturulmadı; dolayısıyla iptal edilecek test rezervasyonu yok. Tek istisna: dil geçişi için hesapların **dil tercihi** `en`'e çevrilip her koşudan sonra `tr`'ye geri alındı; son durumda üç hesap da `tr`.
- **Parola/e-posta:** hiçbir dosyada, görüntüde ya da logda yok. Ekran görüntülerinde e-postalar `•••@•••` ile maskeli.
- **Yöntem:** her rol için tüm menü ekranları (operatör 22, DMC 4, alt acente 4), **1440 ve 390 px**, **TR ve EN**; her ekranda yükleme, sayfa başlığı, hata iletisi, API ≥400, ham anahtar/JSON sızıntısı, yatay taşma ve boş ekran kontrol edildi. Ayrıca: ATLAS sohbeti, yetkisiz URL denemeleri, salt okunur API sayımları.
- **Staging sürümü eski:** arayüz cam tasarımı ve dil düzeltmeleri öncesi bir derleme (ör. filtre paneli yok, menü etiketleri çevrilmemiş). Bulguların bir kısmı açık PR'larda (#756 vb.) zaten düzeltildi; dağıtım olmadan staging'de görünür.

Doğrulama sözlüğü: **PASS** / **FAIL** / **NOT BUILT** (+ **NOT RUN**: çalıştırılamadı, nedeni notta).

## 1. Senaryolar

| Senaryo | Rol | Sonuç | Ekran | Not |
|---|---|---|---|---|
| S01 Sözleşme ve oran yükleme | DMC | NOT RUN | `dmc-1440-tr-dashboard` | DMC menüsünde **My Products yok** (yalnızca Dashboard, My Sub-agencies, Management). Ürün modülü bu hesapta kapalı görünüyor; senaryo başlatılamadı. İçe aktarma çağrısı yapılmadı. |
| S02 Kontenjan | DMC, A1 | NOT RUN | — | S01 ile aynı nedenle (ürün/oda yok). |
| S03 SPO | DMC, A1 | NOT RUN | — | Aynı. |
| S04 Stop-sale | DMC, A1 | NOT RUN | — | Aynı. |
| S05 Filtreli arama | A1 | **NOT BUILT** (staging) + FAIL (veri) | `sub-1440-tr-search` | Staging'de **filtre paneli yok** (PR #812 ile geliyor). Ayrıca alt acentenin araması **0 teklif** döndü: varsayılan tarihler, 2027-03-10/13, 2027-06-10/13; konum boş ve "Antalya". Operatör görünümünde 15 aktif otel var (CRYSTAL …). Arama yanıtında `facets`/`amenities` yok (#729 henüz dağıtılmadı). |
| S06 Rezervasyon | A1 | NOT RUN | `sub-1440-tr-bookings` | Teklif dönmediği için rezervasyon oluşturulamadı (misafir TEST senaryosu kuruldu, çalıştırılamadı). Rezervasyon listesi boş ("Henüz rezervasyon yok"). |
| S07 Voucher | A1, L1 | NOT RUN | — | Rezervasyon yok. |
| S08 İptal | A1, DMC, BO | NOT RUN | — | Rezervasyon yok; BO hesabı yok. |
| S09 DMC ve alt acente kaydı | OP, DMC | NOT RUN (ekran PASS) | `op-1440-tr-agencies` | Ekran yükleniyor: 4 acente (alt acente, Fenerbahçe pasif, Gpard, Test), 4 kullanıcı, oluşturma formları var. Kayıt oluşturmak veri değiştirdiği için **çalıştırılmadı**. |
| S10 Kredi zinciri | A2, DMC | NOT RUN | — | Kredi limiti değiştirilmez kuralı; DMC menüsünde kredi/onay ekranı yok (Finance modülü kapalı görünüyor). |
| S11 Defter (ledger) | OP, DMC | PASS (OP, salt okunur) | `op-1440-en-finance` | Operatör Finance: bakiyeler ve defter kayıtları listeleniyor ("AI cost …" kalemleri). DMC'de Finance yok. **390 px'te yatay taşma var** (bulgu F2). |
| S12 Ödeme takvimi | OP | NOT BUILT | — | Menüde ilgili ekran yok (PILOT-ACCEPT ile uyumlu). |
| S13 Proforma | A1, BO | NOT RUN | — | Rezervasyon yok; BO hesabı yok. |
| S14 Yetkiler | OP, DMC, A1 | PASS | — | Menü rol başına beklenenle uyumlu: OP tüm gruplar, DMC 4 ekran, alt acente 4 ekran. Yetkisiz `?page=` URL'leri (sub: agencies, ai-center, hotels, finance, dashboard; DMC: agencies, hotels, bookings, search, platform-settings) rolün ana ekranına düşüyor, içerik sızmıyor. Not: F4. |
| S15 Kiracı yalıtımı | A1, L1 | NOT RUN | — | İkinci kiracı hesabı **yok**. |
| S16 2FA | OP, DMC | NOT BUILT (arayüz) | `op-1440-tr-agencies` | Girişte 2FA istenmedi. "Hesabım" ekranında yalnızca şifre değiştirme var; 2FA kaydı/QR arayüzü yok. |
| S17 Denetim kaydı | OP, DMC, A1 | NOT BUILT (menüde) | — | Menüde denetim/audit ekranı yok (yalnızca "Query log"). |
| S18 ATLAS oku + öner | OP | PASS (okuma) / öner NOT RUN | `op-1440-tr-atlas`, `op-390-en-atlas` | Aşağıda §2. Cevaptaki biçimlendirme bozuk (F3). Onay/öneri akışı çalıştırılmadı. |

## 2. ATLAS sohbeti (operatör)

Soru: **"Bugünün özeti"**. Pencere açıldı (operatörde `4ATLAS`), soru `POST /api/ai/assistant/ask`.

| Ortam | HTTP | İlk cevap | Cevap |
|---|---|---|---|
| 1440 px, TR | 200 `status: done` | **3,39 sn** | 840 karakter; rezervasyon 0, gelir 0 EUR, AI maliyeti ≈0,0197 EUR, bekleyen onay bölümü |
| 390 px, EN | 200 `status: done` | **3,21 sn** | 699 karakter; tablo + "Detaylar" |

Hata kodu yok. Not: EN arayüzde de cevap Türkçe geldi (soru Türkçeydi). Cevap metni **işlenmemiş markdown** olarak gösteriliyor (`#`, `**`, `|---|`): F3.

## 3. Ekran taraması özeti (12 koşu)

| Rol | 1440 TR | 1440 EN | 390 TR | 390 EN |
|---|---|---|---|---|
| Operatör (22 ekran) | hata/sızıntı yok; dil karışık | hata/sızıntı yok; dil karışık | **Finance taşıyor** | **Finance taşıyor** |
| DMC (4 ekran) | temiz; dil karışık | temiz | temiz | temiz |
| Alt acente (4 ekran) | temiz; çevrilmemiş | temiz | temiz | temiz |

Hiçbir ekranda ham anahtar (`nav.…`), `[object Object]`, boş ekran, kırık API (≥400, F4 hariç) ya da JS hatası bulunmadı.

## 4. FAIL / bulgu listesi (tech lead görev açar)

| # | Bulgu | Rol / ekran | Girdi → olan |
|---|---|---|---|
| F1 | **Dil karışıyor** | Operatör, DMC, alt acente; tüm ekranlar | TR seçiliyken menü/başlıklar İngilizce: operatörde AI Center, Finance, Flight, Integrations, Reports, HR; DMC'de Dashboard, My Sub-agencies, AI Center; alt acentede Search, Reservations, Finance, Account. EN seçiliyken Türkçe sızıyor: "Şirket bilgileri", "Platform markası · Yakında", "Pazar yeri dağıtımı", "Transfer · Yakında", "Tur · Yakında". (#756/#547 düzeltmelerini içeriyor, staging'e dağıtılmamış.) |
| F2 | **Finance 390 px'te yatay taşıyor** | Operatör → Finance (TR/EN) | 390 px'te sayfa genişliği görünüm alanını aşıyor (`op-390-en-finance-overflow`). Defter tablosu dar ekranda sığmıyor (#778 yığılmış düzeniyle ilgili). |
| F3 | **ATLAS cevabı biçimsiz** | Operatör → ATLAS penceresi | Cevap markdown olarak ham gösteriliyor: `# Bugünün Özeti **Rezervasyonlar** - …`, tablo `\|---\|`. |
| F4 | **Gereksiz 404 isteği** | Alt acente ve DMC, her sayfa yüklemesi | Uygulama operatöre özel `GET /api/ai/agents` çağrısını bu rollerde de yapıyor → 404. Kullanıcıya görünmüyor, konsol/log gürültüsü. |
| F5 | **Alt acente aramasında hiç teklif yok** | Alt acente → Search | 15 aktif otel olmasına rağmen 0 sonuç (tarihler 2027-03 ve 2027-06, konum boş/Antalya). Pilot veride sözleşme/oran/görünürlük (DMC ürün sahipliği, pazar yeri dağıtımı) eksik olabilir; doğrulanmalı. S05–S08'i bloke ediyor. |
| F6 | **DMC pilot hesabında ürün/rezervasyon/finans modülleri yok** | DMC → menü | Yalnızca Dashboard, My Sub-agencies, Management görünüyor. Pilot senaryoları (S01–S04, S10) başlatılamıyor; modül yetkileri pilot için açılmalı (kurulum). |
| F7 | "Yakında" ekranları ve yinelenen grup | Operatör menüsü | "Commercial" altında "Agencies and users" ikinci kez; Transfer/Tur/Platform markası yer tutucuları erişilebilir. (#756 bunları gizler.) |

## 5. Çalıştırılamayan senaryolar için gerekenler

1. Pilot DMC'ye ürün/rezervasyon/finans modüllerini açmak (F6) ve bir sözleşme+oran yüklemek.
2. Alt acentenin arama yaptığı tarihlerde teklif üretecek veri (F5).
3. İkinci kiracı (DMCL, L1) ve back_office hesabı (S15, S08, S13).
4. Bunlar hazır olunca S01–S08, S10, S13, S15 aynı betikle tekrar koşulabilir.

## 6. Ekran görüntüleri

`docs/qa/staging-check-login/screens/` (12 görüntü, e-postalar maskeli, parola alanı içeren giriş ekranı yok).

## Update 30 Nov

Re-walk on https://agent.bed4book.com/app/ with the three pilot logins (Claude-PC; no logins in this file; e-mail addresses masked).
Nothing was created or changed in this walk.

| # | Scenario | Role | Verdict | Finding | Screen | Spec |
|---|---|---|---|---|---|---|
| U1 | S19 ATLAS chat "Bugünün özeti" | operator | PASS | `POST /api/ai/assistant/ask` → 200; first answer **5.5 s** at 1440 TR and **5.4 s** at 390 EN ("Today's summary"); lists today's bookings, revenue, AI cost and approvals | `docs/qa/staging-check-login/screens/op-1440-tr-atlas-30nov.png` | S1-176b, S1-191..194 |
| U2 | S01–S04, S09, S10 (DMC half) | DMC | BLOCKED | `/api/dmc/permissions` gives **all nine modules false** for the pilot DMC. A module needs contract services ∩ package module ∩ role template ∩ user permission ∩ operator toggle (`server/permissions.ts`); with all nine off, the likely cause is no active contract / package (not checked in the DB). The DMC's API still reads its own 15 hotels (STAGING-QA-1 S01d, 27 Nov), so only the screens are closed; the menu shows only Panel, Management, My sub-agencies and product / booking pages land on the dashboard. Not unblocked on purpose (lead, #1196 section 6) | `docs/qa/staging-check-login/screens/dmc-1440-tr-menu-30nov.png` | S1-011, S1-052, S1.3 |
| U3 | S11 Ledger | operator | FAIL | party names shown as raw codes (`ai_provider_payable`, `expense`); the date filters show `mm/dd/yyyy` on the Turkish screen; "Filtrele" is an unstyled browser button | `docs/qa/staging-check-login/screens/op-1440-tr-finance-30nov.png` | S1-094, S1-103, S1.8 |
| U4 | S16 2FA | operator, DMC, sub-agency | FAIL (spec question) | none of the three pilot accounts is asked for a second factor at sign-in (operator is `system_admin`) | — | S1-122 |
