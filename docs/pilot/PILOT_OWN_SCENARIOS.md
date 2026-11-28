# PILOT-OWN — Ürün sahipliği ve satışa açma senaryoları S40–S47 (S1.26, S1-250..S1-257)

Base: `claude/clever-thompson-awnwcc` @ `93b06085` (2026-11-26). Yalnız doküman: kod yok, spec
düzenlemesi yok. Kardeş dokümanlar: `docs/pilot/PILOT_TRF_SCENARIOS.md` (PR #945, aynı satır biçimi) ve
`docs/analysis/PILOT-CRM-SCENARIOS.md` (PR #870). Bu dosya görevdeki yolu izler.

Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md`
- §S1.26 Ürün sahipliği ve satışa açma — başlık satır 349, sekiz kural 350–357, kabul kriterleri 359,
  test ID listesi satır 361 (`S1-250 .. S1-257`).

**Spec-ID notu.** Bu görevde verilen aralık doğru: `S1-250..S1-257` gerçekten §S1.26'da ve satır 361'de
duruyor. Uydurulmuş ID yok; bu doküman yeni ID önermiyor. Önerilecek bir spec satırı çıkmadı, bu yüzden
issue'ya spec önerisi de yazılmadı.

**Bugünkü durum (26 Kasım 2026, 10:17 UTC).** Server işi #897 OWN-1'de (Serhat-2,
`feature/own1-product-ownership`). O dalın başı `25d900d4` ve **tek dosya** taşıyor: sekiz testin
yazıldığı kırmızı spec (`tests/server/s1-250-257-product-ownership.integration.test.ts`). Migration 152 (fixture'ın beklediği BED4BOOK sahip kaydı), `agencies.is_platform_owner` kolonu ve uçların
hiçbiri henüz yok; base
`93b06085` üzerindeki en yüksek migration `112_ai_budget_caps.sql`. Yani S40–S47 bugün koşulursa dürüst
sonuç **BLOCKED-NOT-BUILT**, **FAIL** değil. Aşağıdaki "Bugün" satırları base'deki gerçek davranışı verir,
böylece #897 birleştikten sonra neyin değiştiği ölçülebilir.

## 1. Koşuya başlamadan — beş önkoşul

1. **#897 birleşsin.** Migration 152 tek bir BED4BOOK sahip kaydı açar
   (`agencies.is_platform_owner` bayrağı; dosya adını #897 belirler; `agencies.type` yine `master`/`sub` kalır, `001_initial.sql:6`
   CHECK'i değişmez). Fixture bu kaydı arar ve bulamazsa `seed()` düşer
   (`s1-250-257-product-ownership.integration.test.ts:51-56`).
2. **Sekiz testin altısı kırmızı, ikisi ayrıca skip'li.** S1-254 ve S1-255 testleri kendi skip
   gerekçesini taşır ("PR-B"), yani #897 tek başına onları yeşile çevirmez. Bir testin `{ skip }`
   korumalı olması "geçti" sayılmaz: `DATABASE_URL` yoksa test sessizce atlanır.
3. **#898 UI yazılmadı.** Bugün her adım API. Ekran satırları #898'e referanstır, pilot bugün onları
   ölçemez.
4. **Pilot hesapları.** `PILOT_DATA_V1.md` §5.7 (PR #755) yedi giriş verir; bu senaryolar altısını
   kullanır. **Veri setinde operatörün açtığı alt acente yok**; S47 onu kendi adımında açar.
5. **Postgres.** Testler `DATABASE_URL` ister; `CI=true` ile çalıştırın ki skip sessizce yeşil görünmesin.

## 2. Roller

| Etiket | Giriş (PILOT_DATA §5.7) | Rol | Bu senaryolardaki işi |
| --- | --- | --- | --- |
| OP | `pilot.ops@demo.bed4book.test` | `back_office` | ürün yükleme, satışa açma, alt acente açma, limit aşımı onayı |
| ADM | `pilot.operator@demo.bed4book.test` | `system_admin` | DMC adına yükleme negatifi, dağıtım kuralı, migration |
| DMCA | `admin@aegean.demo.bed4book.test` | `master_agency` (DMC Aegean) | kendi ürünü, kendi alt acenteleri |
| DMCL | `admin@levant.demo.bed4book.test` | `master_agency` (DMC Levant) | yabancı DMC; DMCA kaydı 404 |
| A1 | `a1@aegean.demo.bed4book.test` | `sub_agency` | DMCA'nın alıcısı |
| L1 | `l1@levant.demo.bed4book.test` | `sub_agency` | DMCL'in alıcısı; DMCA ürününü göremez |
| OPSUB | veri setinde yok | `sub_agency`, parent = BED4BOOK | S47'de OP açar |

İki rol ayrımı önemli: **OP `back_office`** gerçek yükleyendir ve `isPlatformWide` kapsamındadır
(`server/http.ts:15`); **ADM `system_admin`** yalnız negatif ve idari adımlarda gerekir. Bugün tek
operatör hesabıyla koşmak S1-250'nin yükleyen bacağını yanlış role yazar.

## 3. Senaryo dizini

| # | Alan | Rol | Spec ID | Bugün | ID'li otomatik test (PR #897) | Base'de |
| --- | --- | --- | --- | --- | --- | --- |
| S40 | Operatör yüklemesi BED4BOOK sahipli, sahip alanı yok | OP, ADM, A1 | S1-250 | BLOCKED-NOT-BUILT | `s1-250-257...` satır 113 | yok |
| S41 | DMC yüklemesi kendine, yabancı sahip yok sayılır | DMCA, DMCL, A1 | S1-251 | PARTIAL (kural tutuyor, test kırmızı) | satır 133 | yok |
| S42 | DMC satışa açma hedefleri: BED4BOOK + kendi alt acenteleri, yabancı 404 | DMCA, DMCL | S1-252 | PARTIAL | satır 153 | yok |
| S43 | Operatör listesinde DMC alt acentesi yok, kendi alt acentesi var | OP, DMCA | S1-253 | PARTIAL (bugün sızıntı var) | satır 179 | yok |
| S44 | DMC pazara açar / pasife alır; pasifte yeni satış yok, rezervasyon korunur | DMCA, L1, DMCL | S1-254 | PARTIAL + PR-B | satır 202 (ek skip) | yok |
| S45 | BED4BOOK sahipli üründe fiyat zinciri, marj, rapor, cari | OP, L1, DMCL | S1-255 | BLOCKED + PR-B | satır 247 (ek skip) | yok |
| S46 | Mevcut otellerin sahibi geçişte değişmez | ADM | S1-256 | BLOCKED-NOT-BUILT | satır 297 | yok |
| S47 | Operatörün açtığı alt acente: parent BED4BOOK, kredi/onay operatörde, DMC'ye 404 | OP, DMCA, OPSUB | S1-257 | PARTIAL | satır 315 | yok |

Sekiz ID'nin sekizi de #897 başında ID etiketli tek bir testle eşleşir. Base'de hiçbiri yok.

## 4. Senaryolar (TR)

### S40 — Operatörün yüklediği ürünün sahibi BED4BOOK'tur, formda ve API'de sahip seçimi yoktur
- **Amaç:** §S1.26 kural 1 (satır 350) ve kural 3; S1-250.
- **Rol:** OP (yükleyen), ADM (DMC adına deneme), A1 (rol negatifi).
- **Başlangıç verisi:** Migration 152'nin açtığı tek BED4BOOK kaydı; `platform_settings` dolu; OP oturumu.
- **Ekran:** #898 gelene kadar API. Formda "Sahip ana acente" alanının **olmaması** UI işidir (#898).
- **Adımlar:**
  1. OP: `POST /api/admin/hotels` gövde `{name, location}` — `ownerAgencyId` gönderilmez.
     Beklenen `201`; `hotels.owner_agency_id` = BED4BOOK kaydı.
  2. Yanıt gövdesini kontrol et: `ownerAgencyId` anahtarı **hiç dönmez** (sahip seçimi API yüzeyinde yok).
  3. OP: gövdede `ownerAgencyId: <DMCA>` ile tekrar → `201`, sahip yine BED4BOOK (sessizce yok sayılır).
  4. ADM: `ownerAgencyId: <DMCL>` ile → `201`, sahip yine BED4BOOK. Operatör DMC adına yükleyemez
     (kural 3; ayrı bir müdahale yetkisi V1 dışı).
  5. A1: aynı çağrı → `403` (uç `managers` ile korunur).
- **Beklenen:** Sahip daima BED4BOOK; gövdedeki değer ne doğrulanır ne uygulanır; yanıt sahip seçimi
  yüzeyi açmaz.
- **Spec:** §S1.26 satır 350 ve 352; ID satır 361.
- **Otomatik:** `s1-250-257-product-ownership.integration.test.ts:113` (S1-250 tek test, dört iddia).
- **Bugün:** `POST /api/admin/hotels` platform rolünde `ownerAgencyId` ister
  (`server/admin-routes.ts:119-120`, `400 OWNER_AGENCY_REQUIRED`) ve yanıt alanı geri yansıtır (`:131`).
  BED4BOOK kaydı olmadığı için OP 201 alamaz → BLOCKED-NOT-BUILT.

### S41 — DMC'nin yüklediği ürünün sahibi kendisidir, gövdedeki yabancı sahip yok sayılır
- **Amaç:** §S1.26 kural 2 (satır 351); S1-251.
- **Rol:** DMCA (yükleyen), DMCL (yabancı değer), A1 (rol negatifi).
- **Başlangıç verisi:** DMCA oturumu; aynı ürün ağacı (otel → oda → rate plan, 100 EUR/gece).
- **Adımlar:**
  1. DMCA: `POST /api/admin/hotels` → `201`, sahip DMCA.
  2. DMCA: gövdede `ownerAgencyId: <DMCL>` → `201`, sahip yine DMCA.
  3. DMCA: gövdede `ownerAgencyId: "not-a-uuid"` → `201` (alan API'nin parçası değil; 400'e dönüşmez).
  4. A1: aynı çağrı → `403`.
- **Beklenen:** Sahip = yükleyen DMC; gövde değeri doğrulanmaz, yok sayılır.
- **Spec:** §S1.26 satır 351; ID satır 361.
- **Otomatik:** `...test.ts:133` (S1-251).
- **Bugün:** Kural zaten tutuyor: platform rolü olmayan çağrıda sahip `req.auth.agencyId` olur
  (`admin-routes.ts:119`). Test yalnız fixture'daki BED4BOOK kaydını aradığı için kırmızı → **PARTIAL**,
  davranış hatası değil.

### S42 — DMC'nin satışa açma hedefleri: BED4BOOK pazarı + kendi alt acenteleri; yabancı hedef 404
- **Amaç:** §S1.26 kural 4 (satır 353) ve kural 6 (satır 355); S1-252.
- **Rol:** DMCA (satan), DMCL (yabancı), A1 (kendi alıcısı).
- **Başlangıç verisi:** DMCA ürünü; DMCA'nın bir alt acentesi, DMCL'in bir alt acentesi, OP'nin bir alt
  acentesi (S47'de açılır), BED4BOOK kaydı.
- **Adımlar:**
  1. DMCA: `GET /api/admin/publication-agencies?ratePlanId=<plan>` → `200`; `items[].id` içinde BED4BOOK
     kaydı ve DMCA'nın kendi alt acentesi **var**; DMCL'in alt acentesi, OP'nin alt acentesi, DMCL'in
     kendisi **yok**.
  2. DMCA: `POST /api/admin/publications` hedef `subB` (DMCL'in alt acentesi) → `404 NOT_FOUND`.
  3. Aynı çağrı hedef `subOp` (OP'nin alt acentesi) → `404`.
  4. Aynı çağrı hedef DMCL (master) → `404`.
  5. DMCA: hedef kendi alt acentesi `subA`, `markupType:"percent"`, `markupValue:10` → `201`,
     `agency_id = subA`.
- **Beklenen:** Liste yalnız BED4BOOK + kendi alt acenteleri; yabancı kimlik "yok" gibi 404 (S1.1).
- **Spec:** §S1.26 satır 353 ve 355; ID satır 361.
- **Otomatik:** `...test.ts:153` (S1-252).
- **Bugün:** Seçici DMC'ye yalnız otelin sahibiyle eşleşen alt acenteleri verir
  (`admin-routes.ts:619-628`); **BED4BOOK hedefi yok**. Yabancı hedef `400 TARGET_MUST_BE_ACTIVE_SUB_AGENCY`
  (master için) veya `409 TARGET_NOT_IN_HIERARCHY` (yabancı sub için, `:558`, `:637-647`) döner; istenen
  `404` değil → **PARTIAL**.

### S43 — Operatörün satışa açma listesinde DMC alt acenteleri yoktur, kendi açtıkları vardır
- **Amaç:** §S1.26 kural 5 (satır 354) ve kural 6; S1-253.
- **Rol:** OP (satan), DMCA (yabancı alt acente sahibi).
- **Başlangıç verisi:** OP ürünü (sahibi BED4BOOK), OP'nin kendi alt acentesi (`subOp`), DMCA'nın alt
  acentesi (`subA`).
- **Adımlar:**
  1. OP: `GET /api/admin/publication-agencies?ratePlanId=<plan>` → `200`; `subOp` listede **var**;
     `subA` **yok**; BED4BOOK kaydı **yok** (kendi alıcısı değil).
  2. OP: `POST /api/admin/publications` hedef `subA` → `404`.
  3. OP: hedef `subOp` → `201`.
- **Beklenen:** Operatör yalnız kendi açtığı alt acentelere satış açar; DMC'nin alt acentesi ne listede
  ne kabulde.
- **Spec:** §S1.26 satır 354 ve 355; ID satır 361.
- **Otomatik:** `...test.ts:179` (S1-253).
- **Bugün:** Seçici platform rollerinde `platform-wide` çalışır (`admin-routes.ts:623-627`), yani
  **bütün** aktif alt acenteler listelenir. Daha kötüsü: `POST /api/admin/publications` platform rolünde
  `publicationHierarchy(..., restrictToOwner=false)` çağırır (`:558`) ve yalnız `parent_agency_id` dolu mu
  diye bakar (`:637-647`); bu yüzden operatör bugün **DMCA'nın alt acentesine 201 ile yayın açabiliyor**.
  Bu bir eksik özellik değil, bugünkü bir kimlik sızıntısıdır; #897 kapatmalı, pilot FAIL olarak yazar.

### S44 — DMC ürününü pazara açar / pasife alır; pasifte yeni satış durur, mevcut rezervasyon korunur
- **Amaç:** §S1.26 kural 7 (satır 356); S1-254.
- **Rol:** DMCA (sahip), L1 (DMCL'in alt acentesi, pazar alıcısı), DMCL (yabancı satıcı negatifi).
- **Başlangıç verisi:** DMCA ürünü; ADM'in açtığı `allow` dağıtım kuralı (satıcı DMCA, alıcı DMCL,
  `platformMarginPercent: 10`); DMCA ürününün pazarda açık bir yayını; en az bir tamamlanmış arama.
- **Adımlar:**
  1. Pazar açıkken L1 araması `200`; sonuç listesinde DMCA ürünü ve `quoteId` var.
  2. L1 rezervasyonu `201`; `bookingId` alınır (voucher da alınabilir).
  3. DMCA: `GET /api/admin/hotels/<hotelId>` → `200`; `publications[]` içinde kendi pazar yayını
     (`id`, `active:true`). Ayrı bir "yayınları listele" ucu yok; otel detayı bu diziyi döner.
  4. DMCA: `PATCH /api/admin/publications/<publicationId>` `{active:false}` → `200`.
  5. L1 yeniden arar → `200`, **aynı ürün listede yok** (hata değil, boş sonuç).
  6. Mevcut rezervasyon: `GET /api/agency/bookings/<bookingId>` → `200`, durum değişmemiş;
     `GET .../voucher` → `200`.
  7. DMCL: aynı yayına `PATCH {active:false}` → `404` (yabancı satıcı dokunamaz).
- **Beklenen:** Sahip kendi yayınını pasife alır; yeni satış durur; mevcut rezervasyon ve voucher korunur.
- **Spec:** §S1.26 satır 356; ID satır 361.
- **Otomatik:** `...test.ts:202` — test kendi skip gerekçesini taşır ("PR-B: needs the DMC market on/off
  endpoint"). Yani #897 birleşse bile bu satır bugün yeşil olmaz.
- **Bugün:** Yayın pasifleştirme çalışır ve aramada `s.active` süzülür
  (`server/app.ts:284` ve `:624`); yayın satırı `active` bayrağıyla gelir
  (`010_distribution_rules.sql:82-84`); `PATCH` rezervasyon kontrolü
  yapmaz (yalnız `DELETE` yapar, `admin-routes.ts:575-581`), bu yüzden mevcut rezervasyon korunur.
  **Eksik olan pazar anahtarıdır:** pazar satırı `marketplace_distribution_rules`'tan üretilir
  (`010:86-101`) ve o kuralı yalnız operatör yazar (`server/distribution-routes.ts:14`). DMC'nin kendi
  ürünü için "pazara aç / pazardan çek" düğmesi yok → PARTIAL.

### S45 — BED4BOOK sahipli üründe fiyat zinciri, marj, rapor ve cari doğru çalışır
- **Amaç:** §S1.26 kural 8 (satır 357) ve kabul kriterleri; S1-255.
- **Rol:** OP (satıcı/sahip), L1 (alıcı), DMCL (alıcı defteri), ADM (dağıtım kuralı).
- **Başlangıç verisi:** BED4BOOK sahipli otel, 100 EUR/gece, 2 gece; ADM'in `allow` kuralı
  (satıcı BED4BOOK, alıcı DMCL, platform marjı %10); DMCL'e %20 alıcı marjı.
- **Adımlar:**
  1. L1 araması `200`; teklif `total = 2 × 132.00 = 264.00`; `platformMargin` ve `buyerMarkup` ayrı
     görünür (net → platform marjı → alıcı marjı; otel zinciriyle aynı).
  2. L1 rezervasyonu `201`; `total` 264.00.
  3. `booking_nights`: her gece `sell_price = 132`, `marketplace_platform_fee_percent` NULL (pazar
     satışı platform ücreti taşımaz).
  4. Proforma `200`; satıcı adı BED4BOOK (alıcı DMC'yi görmez, S1.8).
  5. `GET /api/reports/sales` (OP) `200`; satırda `seller` = BED4BOOK adı; `totals.totalEur > 0`.
  6. `GET /api/finance/balances` (OP) `200`; alıcı parti ("Bravo Sub") bakiyesi sıfır değil.
  7. `GET /api/finance/ledger?book=own` (DMCL) `200`; BED4BOOK marjı alıcı defterinde görünmez.
- **Beklenen:** BED4BOOK sahipli ürün, DMC ürünüyle aynı zinciri ve aynı muhasebe yolunu kullanır.
- **Spec:** §S1.26 satır 357; ID satır 361.
- **Otomatik:** `...test.ts:247` — ek skip ("PR-B: ledger seller CASE ...").
- **Bugün:** Defter satıcıyı `seller := b.owner_agency_id` diye yazar
  (`050_finance_ledger.sql:72`, `092_cancel_penalty.sql:105`); BED4BOOK kaydı olmadan bu satır temsil
  edilemez, kayıt eklendiğinde ise operatör defteri/raporu için satıcı CASE'i gerekir → BLOCKED + PR-B.

### S46 — Geçiş mevcut otellerin sahibini değiştirmez
- **Amaç:** §S1.26 kural 8'in "taşınmaz" kısmı; S1-256.
- **Rol:** ADM (migration koşusu).
- **Başlangıç verisi:** DMCA ve DMCL sahipli iki eski otel satırı.
- **Adımlar:**
  1. Önce/sonra: `SELECT id, owner_agency_id FROM hotels ORDER BY id`.
  2. Migration 152 yeniden uygulanır (idempotent olmalı).
  3. Sonuç kümesi bayt bayt aynı; BED4BOOK sahipli otel sayısı 0.
- **Beklenen:** Migration hiçbir mevcut oteli BED4BOOK'a çekmez; ikinci koşu zarar vermez.
- **Spec:** §S1.26 satır 357; ID satır 361.
- **Otomatik:** `...test.ts:297` (S1-256).
- **Bugün:** Migration dosyası yok → BLOCKED-NOT-BUILT.

### S47 — Operatörün açtığı alt acentenin ebeveyni BED4BOOK'tur; kredi ve limit aşımı onayı operatördedir, hiçbir DMC onu göremez
- **Amaç:** §S1.26 kural 5-6 (satır 354-355); S1-257.
- **Rol:** OP (açan/onaylayan), DMCA (yabancı DMC), OPSUB (yeni alt acente), A1 (kontrol).
- **Başlangıç verisi:** BED4BOOK kaydı; OP ürünü; `subOp` için kredi limiti (senaryo 0'a çeker).
- **Adımlar:**
  1. OP: `POST /api/admin/agencies` `{name, type:"sub", parentAgencyId:<DMCA>}` → `201`;
     dönen `parentAgencyId` **BED4BOOK** (gövdedeki DMC yok sayılır); DB'de de BED4BOOK.
  2. OP: `GET /api/admin/agencies` → kendi alt acentesi listede.
  3. DMCA: aynı liste → `subOp` **yok**, BED4BOOK kaydı **yok**.
  4. DMCA: `GET /api/admin/agencies/<subOp>` → `404`; `PATCH` → `404`.
  5. OP: `PATCH /api/admin/agencies/<subOp>` `{name:...}` → `200` (onboarding operatörde).
  6. OP: ürünü `subOp`'a yayınlar (`201`); limit 0'a çekilir; OPSUB rezervasyonu
     `awaiting_credit_approval`.
  7. DMCA: `GET /api/dmc/credit-approvals` → kayıt listede yok; `POST .../<bookingId>/approve` → `404`.
  8. OP: aynı kuyruk → kayıt listede; `approve` → `200`, rezervasyon `pending`.
- **Beklenen:** Operatörün alt ağacı yalnız operatöre görünür; onboarding, kredi limiti ve limit aşımı
  onayı operatörde; DMC'ye her yüzey 404.
- **Spec:** §S1.26 satır 354-355; ID satır 361.
- **Otomatik:** `...test.ts:315` (S1-257).
- **Bugün:** `POST /api/admin/agencies` yalnız `system_admin` + `master_agency` kabul eder
  (`admin-routes.ts:738`) → OP (`back_office`) bugün `403`. `system_admin` yolunda gövdedeki
  `parentAgencyId` **kullanılır** (`:741`), yani BED4BOOK zorlanmaz. Kredi onay uçları yalnız
  `master_agency` rolüne açık (`server/app.ts:931`, `:942`, `:976`) → operatör onaylayamaz → PARTIAL,
  üç ayrı boşluk.

## 5. Pilotun bugün kanıtlayamadıkları

| Boşluk | Madde | Engel |
| --- | --- | --- |
| BED4BOOK sahip kaydı ve migration 152 | S1-250..S1-257 | base'de yok; #897 |
| Server kodunun tamamı (uç davranışları) | S1-250..S1-253, S1-256, S1-257 | #897 başında yalnız kırmızı spec (`25d900d4`, tek dosya) |
| DMC için pazar aç/kapa anahtarı | S1-254 | uç yok; pazar görünürlüğü operatörün dağıtım kuralında |
| BED4BOOK sahipli satışın defter satırı | S1-255 | PR-B; `050:72` ve `092:105` satıcıyı `owner_agency_id` yazar |
| Ekranlar (yükleme formu, satışa açma, sahip etiketi) | S40–S47 | #898 yazılmadı |
| Pilot veri setinde operatör alt acentesi | S1-257 | `PILOT_DATA_V1` §5.7'de yok; senaryo kendisi açar |
| Operatörün DMC alt acentesine yayın açabilmesi | S1-253 | bugünkü kod açıyor (`admin-routes.ts:558`) — FAIL, eksik değil |

Bu tabloyu "FAIL" diye toptan puanlamayın: altı satır yapılmamış iş, son satır bugünkü bir hata.
Pilot raporunda her satır "kaydedildi / yapılmadı / hata" olarak işaretlenir.

## 6. Kanıt tablosu

| Davranış | Base kodu (`93b06085`) | Test (PR #897) |
| --- | --- | --- |
| platform rolü kapsamı (`back_office` dahil) | `server/http.ts:15` | S1-250 |
| operatör yüklemesi sahip ister (bugünkü hata) | `server/admin-routes.ts:116-131` | S1-250 |
| DMC'de sahip = oturumdaki acente | `server/admin-routes.ts:119` | S1-251 |
| yükleme rol kapısı (sub 403) | `server/admin-routes.ts:19`, `:116` | S1-250, S1-251 |
| satışa açma seçicisi (platform-wide / parent) | `server/admin-routes.ts:619-628` | S1-252, S1-253 |
| yabancı hedef: bugün 400/409 | `server/admin-routes.ts:557-558`, `:637-647` | S1-252, S1-253 |
| yayın pasifleştirme + mevcut rezervasyon | `server/admin-routes.ts:589-615` (PATCH), `:575-581` (DELETE) | S1-254 |
| aramada yayın süzgeci | `server/app.ts:284`, `:624`; `010_distribution_rules.sql:82-84` | S1-254 |
| pazar görünürlüğü yalnız operatör kuralında | `010_distribution_rules.sql:86-101`; `server/distribution-routes.ts:14` | S1-254 |
| defter satıcısı = otel sahibi | `050_finance_ledger.sql:72`; `092_cancel_penalty.sql:105` | S1-255 |
| satış raporu ve cari uçları | `server/report-routes.ts:66`; `server/finance-routes.ts:33`, `:53` | S1-255 |
| otel sahibi kolonu ve tip kısıtı | `001_initial.sql:6`, `:24` | S1-256 |
| alt acente açma rolü + parent | `server/admin-routes.ts:738-754` | S1-257 |
| kredi limiti onay uçları (master only) | `server/app.ts:931`, `:942`, `:976` | S1-257 |

## 7. Puanlama ve koşu sırası

- **PASS:** adımın beklenen kodu/görünen sonucu alındı.
- **FAIL:** kod var, beklenen davranış yok (ör. S43'te yabancı alt acenteye `201`).
- **BLOCKED-NOT-BUILT:** uç, migration veya ekran yok. Bugün S40, S44 (pazar bacağı), S45, S46 bu sınıfta.
- **BLOCKED-CREDENTIAL:** pilot girişi yok (bugün yok; yedi hesap `PILOT_DATA_V1` §5.7'de).
- Sıra: önce #897 birleşir (migration 152 + uçlar), sonra S40 → S47 API olarak koşulur; #898 birleşince
  aynı satırlar ekran üzerinden tekrarlanır. `DATABASE_URL` olmadan koşan test "yeşil" sayılmaz.

## 8. English reference (condensed — same scenarios, same endpoints)

Ownership rule of spec §S1.26 (lines 349-361, IDs S1-250..S1-257): whoever uploads a product owns it,
and no form or request chooses the owner. Today the server side is a red spec only: branch
`feature/own1-product-ownership` at `25d900d4` adds
`tests/server/s1-250-257-product-ownership.integration.test.ts` and nothing else. Migration
152 (one row with `agencies.is_platform_owner`) and every endpoint change come with the rest of
#897.

**S40 (S1-250).** An operator (`back_office`) uploads a hotel without `ownerAgencyId`; the row belongs to
the single BED4BOOK record and the 201 body carries no `ownerAgencyId` key. A supplied owner, whether
from the operator or from `system_admin`, is ignored. A sub-agency token is `403`. Today the same call
answers `400 OWNER_AGENCY_REQUIRED` (`admin-routes.ts:119-120`) because no BED4BOOK record exists.

**S41 (S1-251).** A DMC upload belongs to itself; a foreign or unparseable `ownerAgencyId` in the body is
ignored, not rejected. Already true today (`admin-routes.ts:119`); the test is red only because its
fixture needs the BED4BOOK row.

**S42 (S1-252).** `GET /api/admin/publication-agencies?ratePlanId=…` for a DMC lists the BED4BOOK record
plus its own sub-agencies, and nothing else. Publishing to a foreign DMC, a foreign sub-agency or an
operator sub-agency answers `404 NOT_FOUND`. Today the selector omits BED4BOOK and a foreign target
answers `400 TARGET_MUST_BE_ACTIVE_SUB_AGENCY` or `409 TARGET_NOT_IN_HIERARCHY`.

**S43 (S1-253).** The operator selector lists only sub-agencies the operator opened; a DMC sub-agency is
absent and a direct publication to it answers `404`. Today the operator is platform-wide: every active
sub-agency is listed, and `POST /api/admin/publications` really accepts a DMC's sub-agency with `201`
(`admin-routes.ts:558`) — a live privacy defect, not a missing feature.

**S44 (S1-254).** The owner opens and deactivates its market listing; while passive, a new search returns
no offer, and an existing booking plus voucher stay valid; a foreign seller gets `404`. Publication
deactivation already works and search filters `s.active` (`app.ts:284`, `:624`), but the market row is
synthesized from `marketplace_distribution_rules` (operator-only, `distribution-routes.ts:14`), so a DMC
has no per-product market switch. The test carries its own skip reason ("PR-B").

**S45 (S1-255).** A BED4BOOK-owned product keeps the hotel price chain (net + platform margin + buyer
markup; 2 nights at 100 + 10% + 20% = 264.00), writes no platform fee on the nights, names BED4BOOK as
the seller on the proforma and the sales report, and shows the buyer in the operator current account
without exposing the margin to the buyer. The ledger writes `seller := owner_agency_id`
(`050:72`, `092:105`), so a platform seller needs the PR-B CASE; the test is skipped for that reason.

**S46 (S1-256).** Re-applying migration 152 is idempotent and moves no hotel: the
owner rows before and after are identical and no legacy hotel points at BED4BOOK.

**S47 (S1-257).** `POST /api/admin/agencies` by the operator creates a sub-agency whose parent is
BED4BOOK even when the body names a DMC. The operator, and only the operator, lists, edits, publishes to
it and approves its over-limit bookings; a DMC gets `404` on the agency and its approval queue. Today the
route is `system_admin` + `master_agency` only (`admin-routes.ts:738`), a supplied parent is honoured for
`system_admin` (`:741`), and the credit-approval endpoints are `master_agency` only (`app.ts:931`).

**Scoring.** PASS, FAIL (code exists, behaviour wrong), BLOCKED-NOT-BUILT, BLOCKED-CREDENTIAL. A skipped
test is never a PASS. Run #897 first, then S40-S47 over the API, then repeat through the UI once #898
lands.
