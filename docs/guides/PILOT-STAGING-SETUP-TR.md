# PILOT-STAGING-SETUP-TR — pilot DMC + alt acente staging'de S01-S10 koşsun

Bu belge **operatörün** (staging UI, `system_admin`) izleyeceği sıradır. Amaç: pilot DMC paneli açılsın,
altsına yayın yapılsın ve alt acente aramasında teklif dönsün. Kaynak: #811 staging giriş kontrolü
(`docs/analysis/STAGING-CHECK-V1-LOGIN.md`, PR #822) bulguları **F5** (alt acente araması 0 teklif) ve
**F6** (pilot DMC yalnız Dashboard / My Sub-agencies / Management görüyor). Teşhis tablosu ve H1-H8
hipotezleri: `docs/analysis/PILOT-ZERO-OFFERS.md` §5; teklif yolunun kısa listesi aynı dosyada §6.
Satır referansları base `a39becf4` (2026-11-26) içindir: #1000 `onboarding-routes.ts:207` altına 40 satır ekledi, `:534` -> `:574`.

Kurallar:

- Bu belge **veri değiştirmez**, hesap açmaz, parola/e-posta yazmaz. Parolalar pilot hesaplarda tanımlıdır
  (`PILOT_DATA_V1.md` §5.7); buraya yazılmaz.
- Her adımın yanında **kanıt** var: hangi ekran/rota ve ne görünce "oldu" sayılır.
- Sıra bağlayıcı: §1-§2 menüyü ve fiyatı, §3-§4 teklifi açar. §4 yeşile dönmeden §5'i tekrarlamak
  zaman kaybıdır.

---

## 1. Modülleri aç (F6) — dört girdi, tek çıktı

DMC menüsü fail-closed çalışır: bir modül görünürse **dördü birden** doğrudur
(`server/permissions.ts:63` `fromRow`): `in_contract && package_enabled && role_allows && toggleEnabled`).

| # | Girdi | Nerede | Nasıl |
| --- | --- | --- | --- |
| 1.1 | `agencies.contract_services` | `agencies` satırı | Sözleşme kapsamı; en az `hotel, reservations, finance` |
| 1.2 | Paket | `agencies.package_id` + `package_modules` | Pilot paketinde `hotel`, `reservations`, `finance` = `true` |
| 1.3 | Rol şablonu | `department_permissions` | `master_agency` rolü için aynı modüller (seed'de `agent`, `crm` yok) |
| 1.4 | Ajans anahtarı | `agency_module_toggles` | `PUT /api/admin/agencies/:id/modules` — `server/admin-routes.ts:697` |

1.4 için gerçek UI yolu vardır (ajans detayı → modül anahtarları). **1.1-1.3 için admin rotası yok:**
`grep -rn "package_id\s*=\|contract_services\s*=" server/` yalnızca SELECT ve `package_modules` yazımı
döndürür; `PUT /api/admin/packages/:id/modules` (`server/admin-routes.ts:679`) paket şablonunu yazar, ajansa
**atamaz**. Yani F6 tek başına UI'dan kapatılamaz — bu, bulgunun kendisidir, eksik adım değil.

Pilot için gereken DB ifadesi ( **Claude-PC çalıştırır**, operatör psql'e girmez; bu belge yalnız tarif eder):

```sql
-- 1.2 paket ata (paket kimliği zaten varsa)
UPDATE agencies SET package_id = '<pilot-paket-uuid>' WHERE id = '<dmc-uuid>';
-- 1.1 kapsam
UPDATE agencies SET contract_services = ARRAY['hotel','reservations','finance']
 WHERE id = '<dmc-uuid>';
-- 1.3 rol şablonu (yoksa ekle, varsa dokunma)
INSERT INTO department_permissions(role, module)
SELECT 'master_agency', m FROM unnest(ARRAY['hotel','reservations','finance']) m
ON CONFLICT DO NOTHING;
```

**Kanıt:** DMC hesabıyla `GET /api/dmc/permissions` → `modules` içinde `hotel: true`,
`reservations: true`, `finance: true`, `effective` boş değil. Boşsa yukarıdaki dört satırdan hangisinin
`false` olduğu aynı yanıtta görünür (`PERMISSION_SQL`, `server/permissions.ts:68-78`).

Panel kapalıysa önce onboarding: `dmc_onboarding` satırında iki imza + `documents_approved >= 4` +
`admin_approved` + `panel_open` (`server/http.ts:104-142` gate'i). Onay:
`POST /api/operator/dmcs/:id/approve` (`server/onboarding-routes.ts:574`).
**Kanıt:** DMC girişi 403 `DMC_PANEL_CLOSED` döndürmüyor.

---

## 2. Döviz kurlarını tazele (F5'in ilk şüphelisi, H1)

Kur penceresi **96 saat** (`server/fx.ts:9-14`; hafta sonu ve TARGET tatilleri için 96 seçilmiş) ve içe
aktarma **yalnız CLI** ile çalışır — #705 gelene kadar zamanlanmış iş yok.

2.1 Bugün: staging makinesinde `npm run fx:import-ecb` (`package.json:18` →
`server/cli/import-ecb-rates.ts`). Dosyadan aktarma: `-- --file rates.xml`.
2.2 ECB'nin yayımlamadığı allow-list para birimleri (ör. AED, SAR, KWD) CLI'den gelmez; onaylı alternatif
kaynaktan `POST /api/admin/fx-rates` ile girilir (`server/contract-routes.ts:244`; okuma `:234`).
2.3 #705 (zamanlanmış ECB içe aktarma) merge olunca 2.1 elle çalıştırılmaz; bu satır o zaman güncellenir.

**Kanıt (iki sorgu, `PILOT-ZERO-OFFERS.md` §7-G):**

```sql
SELECT currency, valid_at, now() - valid_at AS age FROM fx_rates ORDER BY valid_at;
SELECT DISTINCT currency FROM rate_plans WHERE active;
```

Her aktif EUR-dışı plan para birimi için `fx_rates` içinde **96 saatten yeni** satır olmalı. Yoksa o para
birimindeki tüm planlar aramada sessizce düşer (teklif üretilmez, hata da vermez).

---

## 3. Sözleşme + rate plan + takvim/allotment (2027-03 ve 2027-06)

3.1 **Otel sözleşmesi.** İçe aktarma ekranı: önizleme `POST /api/contracts/import/preview`
(`server/contract-import-routes.ts:40`), liste `GET /api/contracts/imports` (`:63`), onay
`POST /api/contracts/import/:id/confirm` (`:71`).
Sözleşme penceresi **iki dönemi de** kapsamalı: `valid_from <= 2027-03-01` ve `valid_to >= 2027-06-30`.
**Kanıt:** `SELECT status, valid_from, valid_to FROM hotel_contracts WHERE hotel_id = '<otel>';` —
`status='active'`, pencere 2027-06'yı kapsıyor (§7-E).

3.2 **Rate plan.** `POST /api/admin/rooms/:id/rate-plans` (`server/admin-routes.ts:256`). Zorunlu:
`boardName`, `currency` (aktif olmalı, `CURRENCY_NOT_SUPPORTED`), `salesConditions`, ve
`cancellationPolicy` + `paymentTerms` (§3.3). Sözleşme bağlanırsa para birimi sözleşmeyle aynı olmalı
(`CONTRACT_CURRENCY_MISMATCH`, `:266-270`).

3.3 **Şartlar boşsa yayın reddedilir.** `POST /api/admin/publications` → `409 RATE_PLAN_TERMS_REQUIRED`
(`server/admin-routes.ts:538-543`); DMC tarafında toplu yayın (`publishAll`) bu planı `skippedNoTerms`
olarak atlar (`server/dmc-routes.ts:118`). Şartlar rate plan oluştururken girilir ya da
`PATCH /api/admin/rate-plans/:id` (`:301`) ile tamamlanır.

3.4 **Takvim.** `PUT /api/admin/rate-plans/:id/calendar` (`server/admin-routes.ts:447`). Sınırlar:
tek çağrıda **en çok 400 gün** (`DATE_RANGE_TOO_LONG`, `:480`), ek aralık en çok 20 (`:452`),
`allotment` 0-10000 tam sayı (`:451`), fiyat ondalığı para biriminin basamağı kadar (`:456`).
Rezerve altına düşen allotment reddedilir: `409 ALLOTMENT_BELOW_RESERVED` (`:491`).
Pilot için: 2027-03-01..2027-03-31 ve 2027-06-01..2027-06-30 aralıkları, gece başına allotment > 0.

**Kanıt (§7-F):**

```sql
SELECT min(stay_date), max(stay_date), count(DISTINCT stay_date) FROM inventory_daily;
SELECT count(DISTINCT stay_date) FROM inventory_daily
 WHERE stay_date >= '2027-03-01' AND stay_date < '2027-04-01';
```

2027-03 için sayı = gece sayısı olmalı; `allotment - reserved >= istenen oda` her gece için geçerli
olmalı. Tek boş gece teklifi komple düşürür.

---

## 4. Satış görünürlüğü / dağıtım (publish)

İki yol var; ikisi de `agency_hotel_sales` yazar:

4.1 **Operatör, tek tek:** `POST /api/admin/publications` `{ratePlanId, agencyId, markupType, markupValue}`
(`server/admin-routes.ts:548`). Kurallar: hedef **aktif `sub` ajans** olmalı
(`TARGET_MUST_BE_ACTIVE_SUB_AGENCY`, `:557`), plan şartları dolu olmalı (§3.3), markup `percent` 0-1000
veya `fixed` ≥ 0 (`:544-546`), aynı plan+ajans varsa `ON CONFLICT` ile güncellenir (`:561-564`).

4.2 **DMC kendi alt acentesine:** panelde **"Acenteye yayınla"** ya da
`PUT /api/dmc/subagencies/:id/markup {"publishAll":true,"markupPercent":<n>}`
(`server/dmc-routes.ts:96`). Yanıtta `published > 0` ve `skippedNoTerms = 0` beklenir.

4.3 Mevcut yayını kapatmak/açmak: `PATCH /api/admin/publications/:id` (`:589`),
silmek: `DELETE /api/admin/publications/:id` (`:573`).

**Kanıt:** `SELECT count(*) FROM agency_hotel_sales WHERE agency_id = '<alt-acente>';` > 0 **ve**
alt acente hesabıyla `GET /api/agency/hotels` (`server/app.ts:223`) 15 oteli listeliyor. Liste boşsa sorun
yayından önce (otel aktif değil); liste dolu + teklif 0 ise sorun §2/§3'te.

---

## 5. Beş satırlık kontrol (her şey yeşil mi)

Alt acente hesabıyla:

1. `GET /api/agency/hotels` → en az 1 otel (`server/app.ts:223`).
2. `POST /api/agency/searches` (`server/app.ts:411`) — 2027-03-10 → 2027-03-13, 1 oda, 2 yetişkin,
   0 çocuk, 7 gece. `results` uzunluğu > 0 mı?
3. 2. satır 0 dönerse aynı aramayı **2026** tarihiyle tekrarla. 2026 teklif veriyor, 2027 vermiyorsa sebep
   tarih/para birimi (H2/H3); 2026 da 0 ise sebep görünürlük/para birimi (H1/H5).
4. `GET /api/agency/hotels` sayısı ile arama sonucundaki otel sayısını karşılaştır; fark varsa teklif
   hattında (kontrat penceresi, takvim, kur) duruyorsun.
5. Hâlâ 0 ise `PILOT-ZERO-OFFERS.md` §7-A..J tek satırlık sorgularını sırayla koş; ilk `0`/boş dönen
   satır arızanın adresidir.

---

## 6. S08 / S13 / S15 için gereken hesaplar (kimlik bilgisi yazılmaz)

S08 çok kiracılılık, S13 operatör müdahalesi, S15 denetim izi için en az:

| Hesap | Rol | Nasıl | Not |
| --- | --- | --- | --- |
| İkinci DMC (tenant B) | `master_agency` | `POST /api/admin/agencies` (`server/admin-routes.ts:738`) | `type='master'`, sonra §1 ile modülleri açılır |
| Tenant B alt acentesi | `sub_agency` | aynı rota, `parentAgencyId` = tenant B | Kendi yayını olmadan teklif görmez (§4) |
| Operatör yedek | `back_office` | `POST /api/admin/users` (`server/admin-routes.ts:862`) | Platform rolü **ajans kimliği almaz** (`PLATFORM_ROLE_HAS_NO_AGENCY`, `:867`) |
| Tenant B kullanıcısı | `master_agency` | aynı rota, `agencyId` = tenant B | Parola en az 12 karakter (`:864`) |

Rol-ajans tipi eşleşmesi zorunlu: `master_agency` ↔ `master`, `sub_agency` ↔ `sub`
(`ROLE_AGENCY_TYPE_MISMATCH`, `:872`). Parolalar oluşturma anında verilir; bu belgeye yazılmaz, yorumlara
yazılmaz.

**Kanıt:** `GET /api/admin/agencies` (`:648`) iki DMC'yi listeliyor; `back_office` hesabı DMC paneli yerine
operatör menüsünü görüyor.

---

## 7. Kanıt tablosu

| Adım | Davranış | Kod | Test |
| --- | --- | --- | --- |
| 1 | Modül matrisi fail-closed | `server/permissions.ts:63`, `:68-78` | `f1-permissions.test.ts`, `f2-package-matrix.integration.test.ts` |
| 1 | Panel kapalı gate'i + onboarding | `server/http.ts:104-142`, `onboarding-routes.ts:574` | `dmc-gates.integration.test.ts`, `dmc-onboarding.integration.test.ts` |
| 2 | 96 saat kur penceresi, CLI | `server/fx.ts:9-14`, `cli/import-ecb-rates.ts:2-6` | `fx-cache.test.ts` |
| 3 | Sözleşme içe aktarma | `contract-import-routes.ts:40,63,71` | `contract-import.integration.test.ts` |
| 3 | Şart zorunluluğu | `admin-routes.ts:538-543`, `dmc-routes.ts:118` | `rate-plan-terms.test.ts`, `publication-selector.test.ts` |
| 3 | Takvim sınırları | `admin-routes.ts:447,451,452,480,491` | `hotel-room-rate-inventory.test.ts` |
| 4 | Yayın kuralları | `admin-routes.ts:548-570` | `publication-selector.test.ts` |
| 5 | Arama rotası ve sonuç | `server/app.ts:411` | `global-search.integration.test.ts`, `packages-search.e2e.mjs` |

---

## 8. Açık kalemler (bu belge kapamaz)

- **F6'nın kök nedeni bir ürün boşluğu:** `agencies.package_id`, `agencies.contract_services` ve
  `department_permissions` için admin rotası yok; bugün yalnız DB ile kurulur. Kalıcı çözüm bir
  `PATCH /api/admin/agencies/:id` alanı ya da paket atama rotasıdır (kod işi, bu lane dışı).
- **F5'in kur ayağı #705'e bağlı:** zamanlanmış ECB içe aktarma gelene kadar §2.1 her staging turunda elle
  çalışır.
- **`docs/guides/` bu PR ile doğuyor:** base'de dizin yok (`ONIZLEME-KONTROL-TR.md`, PR #835 ve
  `PILOT-GUIDE-OPERATOR.md`, PR #845 de bu dizini kullanıyor).

— AI agent OPENHANDS tarafından SERHAT adına yazıldı
