# PILOT_SEC — Güvenlik, gizlilik ve müdahale pilot senaryoları (S148–S160)

Sürüm: 2026-11-26 · Base: `a39becf4` · Lane: SERHAT (docs-only) · Kapsam: §S1.11 `S1-113`, §S1.12 `S1-120..S1-126`

Bu dosya 13 pilot senaryosu içerir: müdahale yetkileri (5), liste/export maskeleme (1), saklama (1),
admin şifre sıfırlama hiyerarşisi (2), audit izolasyonu (1), support oturumları (1), PITR/yedek (1),
oturum ömrü (1).

**2FA bu dosyada yok.** TOTP ve e-posta OTP akışları PILOT-2FA (#925) kapsamındadır; burada yalnız
şifre sıfırlama hiyerarşisi (`S1-123`) ve audit/oturum kuralları var.

Beklenen sonuç: 10 PASS-READY, 2 BLOCKED-NOT-BUILT (maskeleme S153, saklama S154), 1 OWNER
(PITR/yedek geri yükleme S159).

---

## 1. Spec haritası

| Bölüm | Spec satırı | Kabul kriteri | Test ID'leri |
| --- | --- | --- | --- |
| §S1.11 Ortak çalışma alanı ve müdahale yetkileri | 153 | 156 | `S1-110..114`, müdahale = **`S1-113`** (157) |
| §S1.12 Güvenlik, gizlilik ve üretim | 162 | 165 | `S1-120..S1-126` (168) |

Spec cümlesi (§S1.11 satır 154), müdahaleyi birebir tanımlar: "Rezervasyonu devralma, manuel fiyat
düzeltme, ceza affı ve tedarikçi değiştirme **kullanıcı bazlı açık müdahale yetkileri** gerektirir ve
audit'e kaydedilir; gizli tedarikçi kimliği DMC'ye açılmaz."

Saklama süresi sahibin 26 Kasım 2026 kararıyla **1461 gün (48 ay)** olarak sabitlendi; karar spec metnine
PR #797 ile girdi. §S1.12 satır 163 kuralı yine "veri kategorisi ve ülkeye göre tanımlanabilir saklama
süreleri" der — yani 1461 gün taban, kategori/ülke farkı ileride eklenebilir.

## 2. Rol matrisi

| Rol | Müdahale | Admin reset | Audit ekranı | Support |
| --- | --- | --- | --- | --- |
| `system_admin` | yetki verirse (4 ayrı hak) | DMC adminini sıfırlar (`/api/admin/users/:id/reset-password`) | tüm aktörler (`/api/admin/audit`) | DMC adına oturum açar |
| `back_office` | yetki verirse (4 ayrı hak) | aynı uç, aynı kural | tüm aktörler | yetki satırı varsa açar |
| `master_agency` (DMC admin) | yok | kendi kullanıcıları (`/api/dmc/users/:id/reset-password`) | kendi hiyerarşisi (`/api/dmc/audit`) | yok |
| `sub_agency` | yok | yok | yalnız kendi satırları (`/api/agency/audit`) | yok |

Kanıt: `server/permissions.ts:99-103` (`canIntervene` yalnız `system_admin`/`back_office`),
`server/password-reset-routes.ts:43-44`, `server/audit-read-routes.ts:31-33`.

## 3. Senaryolar

### S148 — Devralma (takeover) yetkisi

| Alan | Değer |
| --- | --- |
| Rol | `back_office`, yetki satırı yok → sonra `takeover` grant |
| Spec | §S1.11 satır 154, `S1-113` |
| Test | `S1-113a`, `S1-113b` (`tests/server/booking-intervention.integration.test.ts:93`, `:120`) |

Adımlar
1. Yetkisiz `back_office` ile bir rezervasyonda `POST /api/backoffice/bookings/:id/interventions`
   ve gövde `{"action":"takeover"}`.
2. Beklenen: `403 INTERVENTION_PERMISSION_REQUIRED`, gövdede `action`, rezervasyon satırı değişmez.
3. Operatör admin (`system_admin`) `PUT /api/operator/users/:id/intervention-rights` ile yalnız
   `takeover` verir; aynı çağrıyı tekrarla.
4. Beklenen: `200`, `bookings.taken_over_by` dolar, audit'te `booking.taken_over` satırı `before`/`after`
   ile yazılır. `before` değeri `null` olsa bile alan adı yazılır (`server/app.ts:1387-1392`).
5. DMC kullanıcısı aynı rezervasyonu açtığında `taken_over_by` görünmez (`server/app.ts:1070-1071`).

Durum: **PASS-READY**

### S149 — Manuel fiyat düzeltmesi: ondalık ve yuvarlama

| Alan | Değer |
| --- | --- |
| Rol | `back_office` + `price_correction` grant |
| Spec | §S1.11 satır 154 (`S1-113`) |
| Test | `S1-113b2` (`tests/server/booking-intervention.integration.test.ts:193`) |

Adımlar
1. `{"action":"price_correction","total":"100.505"}` → beklenen `400`, fiyat değişmez.
2. `{"action":"price_correction","total":"100.50"}` → `200`, `bookings.total = 100.50` (minor unit tam).
3. Audit `booking.price_corrected` satırında `before` eski toplam, `after` yeni toplam.
4. DMC tarafında `quoted_total` sabit kalır; müşteriye giden voucher tutarı değişmez.

Durum: **PASS-READY**

### S150 — Ceza affı (penalty waiver)

| Alan | Değer |
| --- | --- |
| Rol | `back_office` + `penalty_waiver` grant |
| Spec | §S1.11 satır 154 |
| Test | `S1-113b` (aynı dosya `:120`) |

Adımlar
1. İptal cezası hesaplanmış bir rezervasyonda `{"action":"penalty_waiver"}`.
2. Yetki yokken `403`, `penalty_waived_by` boş kalır.
3. Yetki varken `200`, `penalty_waived_by` aktörle dolar, audit `booking.penalty_waived`.
4. DMC görünümünde `penalty_waived_by` maskelenir; DMC yalnız "bir şey oldu" bilgisini alır.

Durum: **PASS-READY**

### S151 — Tedarikçi değiştirme reddi ve kimlik gizliliği

| Alan | Değer |
| --- | --- |
| Rol | `back_office` (+ `supplier_change` grant opsiyonel), DMC okuyucu |
| Spec | §S1.11 satır 154, satır 156 kabul kriteri |
| Test | `S1-113c` (`tests/server/booking-intervention.integration.test.ts:241`) |

Adımlar
1. Yetkisiz `{"action":"supplier_change","supplierAgencyId":"<uuid>"}` → `403`.
2. Yetkili çağrıda geçersiz uuid → `400 INVALID_SUPPLIER_AGENCY`; `type='master'` ve aktif olmayan
   acente de `400` (`server/app.ts:1402-1404`).
3. Geçerli acente → `200`, audit `booking.supplier_changed`, `before` eski `supplier_agency_id`.
4. DMC detay cevabında `supplier_agency_id` hiç dönmez; `history` satırlarındaki `before/after` içinden
   de ayıklanır (`server/app.ts:1070-1085`).
5. Regresyon: DMC cevabında `taken_over_by`, `penalty_waived_by`, `actor_id` anahtarları da yoktur.

Durum: **PASS-READY**

### S152 — Yetkinin verilmesi/kaldırılması ve audit izi

| Alan | Değer |
| --- | --- |
| Rol | `system_admin` (veren), `back_office` (alan) |
| Spec | §S1.11 satır 154 ("kullanıcı bazlı açık müdahale yetkileri") |
| Test | `S1-113b-d` (`tests/server/booking-intervention.integration.test.ts:268`) |

Adımlar
1. `GET /api/operator/users/:id/intervention-rights` → dört anahtar da `false` döner
   (`server/app.ts:1298-1303`, varsayılan kapalı).
2. `PUT` ile yalnız `price_correction: true`; diğer üç hak `false` kalır.
3. `back_office` oturumuyla `GET`/`PUT` → `404 NOT_FOUND` (`operatorAdmin`, `server/app.ts:1294-1296`).
4. Yetki kaldırıldıktan sonra aynı müdahale `403` döner; her değişiklik audit'te
   `user.intervention_rights_updated` olarak yazılır (`server/app.ts:1340`).
5. Tablo: `server/migrations/078_booking_intervention_rights.sql` (`user_intervention_permissions`),
   `INTERVENTION_SQL` her istekte yeniden okunur (`server/permissions.ts:106`).

Durum: **PASS-READY**

### S153 — Liste ve export maskeleme (S1-121)

| Alan | Değer |
| --- | --- |
| Rol | DMC admin, `back_office` |
| Spec | §S1.12 satır 163 (maskeleme), satır 167 (`S1-115..117` indirme kapsamı), `S1-073` |
| Test | **YOK** |

Adımlar
1. DMC rezervasyon listesinde ve CSV export'unda misafir e-posta/telefon alanlarının maskeli
   görünmesini bekle (`a***@example.com`, `+90 5** *** ** 12`).
2. Aynı satırı export et; maskenin dosyada da geçerli olduğunu doğrula.

Durum: **BLOCKED-NOT-BUILT.** Base `a39becf4`'te `grep -ril "mask" server/` **sıfır** dosya döner;
maskeleme modülü yok. Hazır PR **#469** `feature/sec1-field-masking` (`server/masking.ts` +
`tests/server/masking.integration.test.ts`, M120) **CONFLICTING** durumda ve base'e girmedi. Pilot
sırasında bu senaryo FAIL değil, "ürün yok" olarak işaretlenir.

### S154 — Saklama süresi: 1461 gün sonra anonimleştirme (S1-120)

| Alan | Değer |
| --- | --- |
| Rol | `system_admin` (job'u izler) |
| Spec | §S1.12 satır 163, sahibin 1461 gün kararı (spec PR #797) |
| Test | **YOK** |

Adımlar
1. Çıkış tarihi 1461 günden eski bir rezervasyon hazırla.
2. Günlük saklama job'ından sonra misafir adı/e-postası geri döndürülemez biçimde anonimleşmiş olmalı;
   rezervasyon numarası, tutar ve muhasebe kayıtları korunmalı (hukuki saklama).
3. Job çalıştığını audit'e yazmalı; kaç satırın anonimleştiği görünmeli.

Durum: **BLOCKED-NOT-BUILT.** Base'de `retention`, `1461`, `anonym` aramaları `server/**` altında
saklama job'ına işaret etmiyor; tek `anonym` eşleşmesi `081_dmc_documents.sql` (DMC belgeleri) ve konuyla
ilgisiz. Saklama migration'ı **#436**'da kaldı (PR kapandı, birleşmedi).

### S155 — Admin reset hiyerarşisi: operatör → DMC admini (S1-123)

| Alan | Değer |
| --- | --- |
| Rol | `system_admin` / `back_office` |
| Spec | §S1.12 satır 163 ("operatör → DMC admini") |
| Test | `S1-123-L1..L6` (`tests/server/f5b-dmc-user-list.integration.test.ts:40-87`) |

Adımlar
1. `POST /api/admin/users/:id/reset-password` hedefi **yalnız** `role='master_agency'` ve aktif bir
   `type='master'` acentede ise `200` (`server/password-reset-routes.ts:17-19`).
2. Hedef alt acente kullanıcısı ise `404 NOT_FOUND` — operatör alt acente kullanıcısını sıfırlamaz.
3. Cevap geçici şifreyi **tek seferlik** döner (`oneTime:true`, `forcePasswordChange:true`,
   `sessionsRevoked:true`); `token_version` artar, eski çerez ölür.
4. Audit: `user.password_reset`, `targetAgencyId` hedef acente, `after.sessionsRevoked=true`.

Durum: **PASS-READY**

### S156 — DMC admini kendi kullanıcıları; e-posta reset akışı yok (S1-123)

| Alan | Değer |
| --- | --- |
| Rol | `master_agency`, `sub_agency`, `back_office` |
| Spec | §S1.12 satır 163 ("DMC admini → kendi kullanıcıları; bu aşamada e-posta reset akışı yoktur") |
| Test | `S1-123-L3`, `S1-123-L5` (`tests/server/f5b-dmc-user-list.integration.test.ts:57`, `:72`) |

Adımlar
1. DMC admini `POST /api/dmc/users/:id/reset-password` ile kendi kullanıcısını sıfırlar (`200`).
2. Başka DMC'nin kullanıcısı → `404` (kapsam `DMC_USER_SCOPE`, `server/password-reset-routes.ts:11`).
3. Alt acente ve operatör tokenları bu uca `403`.
4. Kullanıcıya açık "şifremi unuttum" bağlantısı **yoktur**: `server/` içinde tek `forgot` eşleşmesi
   `suppliers/hotelbeds/test-bookings.ts:2` yorumudur (şifreyle ilgisiz). Şifre sıfırlama yalnız admin
   üzerinden yapılır.
5. Her reset audit'e yazılır; geçici şifre audit gövdesine **yazılmaz**.

Durum: **PASS-READY**

### S157 — Audit izolasyonu: üç panel, üç kapsam (S1-124)

| Alan | Değer |
| --- | --- |
| Rol | `system_admin`/`back_office`, `master_agency`, `sub_agency` |
| Spec | §S1.12 satır 163 ("Her panel kendi kapsamına göre audit ekranı görür") |
| Test | `F6` ailesi (`tests/server/f6-audit.integration.test.ts:25`, `:28`, `:36`, `:41`) |

Adımlar
1. Operatör `/api/admin/audit` → tüm aktör rolleri, sayfalama (`server/audit-read-routes.ts:31`).
2. DMC `/api/dmc/audit` → yalnız `master_agency`/`sub_agency` aktörleri, kendi hiyerarşisi; operatör ve
   support aktörleri **hiç** görünmez (`:20-22` SQL kapsamı).
3. Alt acente `/api/agency/audit` → yalnız kendi aktörleri ve kendi `agency_id` satırları (`:22`).
4. Yabancı `actor` filtresi boş liste döner, hata değil (sızıntı yok).
5. DMC bir operatörün rezervasyonuna yaptığı müdahaleyi audit'te görmez; müdahale operatör audit'inde
   kalır. Bu tasarım gereğidir, FAIL değil.

Durum: **PASS-READY**

### S158 — Support oturumları yalnız operatör audit'inde (S1-124 / S1-063)

| Alan | Değer |
| --- | --- |
| Rol | `system_admin`/`back_office` (yetki satırı varsa), DMC admini (gözlemci) |
| Spec | §S1.12 satır 163 ("support oturumları yalnız operatör audit'inde görünür") |
| Test | `S1-063-2`, `S1-063-3` (`tests/server/f7-support-mode.integration.test.ts:75`, `:90`) |

Adımlar
1. Yetkili operatör `POST /api/operator/support-sessions` → `201`, token 15 dakika geçerli
   (`server/support-mode.ts:12`, `:34`).
2. Support tokenıyla bir DMC yazma işlemi yap.
3. Operatör audit'inde `support.started` + yazma satırı görünür.
4. DMC audit'inde, export'ta, mailde ve bildirimde support izi **yoktur** (`S1-063-3` bunu doğrular).
5. Yetkisiz operatör → `403 FORBIDDEN`; süresi dolmuş token → `401`.

Durum: **PASS-READY**

### S159 — PITR ve yedek geri yükleme (S1-125)

| Alan | Değer |
| --- | --- |
| Rol | OWNER (operatör altyapı) |
| Spec | §S1.12 satır 163, satır 165 kabul kriteri |
| Test | **YOK** — prosedür dokümanı var, otomatik test yok |

Adımlar
1. Railway/Postgres sağlayıcısında PITR açık mı, günlük ve haftalık yedek alınıyor mu kontrol et.
2. `infra/runbooks/backup-restore.md` adımlarıyla bir geri yükleme tatbikatı yap; RTO 2 saat / RPO 24 saat
   hedefini ölç (`docs/PRODUCTION_READINESS.md` §9.4).
3. Tatbikat tarihini ve sonucu yazılı kaydet.

Durum: **OWNER.** Pilot ekibi bu senaryoyu kendisi çalıştırmaz; sahibin tatbikat kaydı beklenir.
Kod tarafında yapılacak bir şey yok.

### S160 — 1 saat hareketsizlik ve yenileme (S1-126)

| Alan | Değer |
| --- | --- |
| Rol | herhangi bir kullanıcı |
| Spec | §S1.12 satır 163 ("Oturum 1 saat hareketsizlikte sonlanır; aktif kullanıcı sayfa yenilemesinde çıkış yapmaz") |
| Test | `S1-126 SI1..SI8` (`tests/server/session-idle.test.ts:29`, `:33`, `:34`, `:38`, `:42`, `:45`, `:49`, `:54`) |

Adımlar
1. Giriş yap, 5 dakika sonra `GET /api/me` → `200`, çerez yenilenir (SI1).
2. Tarayıcıyı yenile → oturum korunur (SI2).
3. 59 dakika hareketsiz bırak, sonra istek at → `200` (SI3, aktivite süreyi uzatır).
4. 60 dakikayı geç → `401`, yeniden giriş (SI4, SI7: `IDLE_TTL_SECONDS = 3600`).
5. Çıkış ve şifre değişikliği eski çerezi `token_version` üzerinden öldürür (SI5, SI6).
6. 12 saatlik mutlak üst sınır aşılırsa aktif kullanıcı bile yeniden giriş yapar
   (`BROWSER_SESSION_MAX_SECONDS`, `server/security.ts:7`).

Durum: **PASS-READY**

## 4. Özet

| Durum | Senaryolar | Adet |
| --- | --- | --- |
| PASS-READY | S148 S149 S150 S151 S152 S155 S156 S157 S158 S160 | 10 |
| BLOCKED-NOT-BUILT | S153 (maskeleme), S154 (saklama/anonimleştirme) | 2 |
| OWNER | S159 (PITR/yedek tatbikatı) | 1 |

## 5. Kapatılması gereken boşluklar

| # | Boşluk | Spec | Kanıt |
| --- | --- | --- | --- |
| 1 | Alan bazlı maskeleme yok (liste ve export) | §S1.12 satır 163, `S1-121` | `grep -ril mask server/` = 0; PR #469 CONFLICTING |
| 2 | Saklama süresi ve anonimleştirme job'ı yok | §S1.12 satır 163, `S1-120`; sahip kararı 1461 gün | `server/**` içinde `retention`/`1461` eşleşmesi yok; PR #436 kapandı |
| 3 | Operatör, DMC'nin alt acente kullanıcısını sıfırlayamıyor (tasarım) | §S1.12 satır 163 | `password-reset-routes.ts:17-19` yalnız `master_agency` |
| 4 | `back_office` müdahale yetkisi verebiliyor mu? Hayır — yalnız `system_admin` | §S1.11 satır 154 | `server/app.ts:1294-1296` |
| 5 | `S1-121`/`S1-120` için ID etiketli test yok | §S1.12 satır 168 | `git grep -l "S1-12[01]" tests/` boş |
| 6 | PITR tatbikatı için tarihli kayıt yok | §S1.12 satır 163/165 | `infra/runbooks/backup-restore.md` prosedür var, tatbikat kaydı yok |

3 ve 4 boşluk değil, tasarım kararıdır; pilot ekibinin "beklenen davranış" olarak bilmesi için yazıldı.

## 6. Kanıt tablosu

| Davranış | Kod | Test |
| --- | --- | --- |
| Dört müdahale hakkı, kullanıcı bazlı, fail-closed | `server/permissions.ts:85`, `:99-103` | `S1-113a`, `S1-113b` |
| Müdahale ucu ve audit `before`/`after` | `server/app.ts:1370`, `:1387-1392` | `S1-113b` |
| Fiyat ondalık kuralı | `server/app.ts:1361-1368` | `S1-113b2` |
| DMC'ye gizli kolonlar dönmez | `server/app.ts:1069-1085` | `S1-113c` |
| Yetki ver/kaldır, 404 ile gizleme | `server/app.ts:1292-1340` | `S1-113b-d` |
| Reset hiyerarşisi | `server/password-reset-routes.ts:11`, `:43-44` | `S1-123-L1..L6` |
| Audit kapsamı | `server/audit-read-routes.ts:20-22`, `:31-33` | `F6` ailesi |
| Support oturumu ve audit | `server/support-mode.ts:12`, `:24`, `:34` | `S1-063-2`, `S1-063-3` |
| Idle oturum | `server/security.ts:5`, `:7`; `server/http.ts:91` | `S1-126 SI1..SI8` |

Yazıldığı an: 2026-11-26T17:20Z · Base `a39becf4` · Kaynak: bu turda okunan dosya satırları.
