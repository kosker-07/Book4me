# PILOT-GUIDE-OPERATOR — operatör (platform sahibi) pilot rehberi

Base: `claude/clever-thompson-awnwcc` @ **`d7d9b233`** (2026-11-25). Issue: #839. Docs only.
Kardeş rehberler: `PILOT-GUIDE-DMC.md` (#790), `PILOT-GUIDE-AGENCY.md` (#791). Aynı yapı: numaralı adımlar,
ekran adı, spec bölümü, kanıt satırı. §14 İngilizce özet; birebir çeviri değil, aynı 13 başlığın kısa hâli.

Ekran adları menü satırıdır (S1.2/S1.3). Bu rehberde "Yönetim" = operatör menüsündeki **Management** departmanı.
Ajan adları düz yazılır: ATLAS, 4DESK.

## 1. Operatör menüsü ve giriş

1. Giriş: e-posta + şifre, ardından 2FA kodu. Zorunlu roller `system_admin`, `back_office`, `master_agency`
   (`server/app.ts:139-141`, `server/totp-routes.ts:8`). İlk girişte kayıt zorunlu: kod gelmezse
   kayıt ekranı çıkar, atlanamaz.
2. Menü sırası: **Panel → Yönetim → Ürün ve Sözleşmeler → Dağıtım ve Fiyatlama → Rezervasyonlar → Operasyon →
   Uçuş → Finans → Ticari → İK → Entegrasyonlar**, sonra Raporlar (S1.2/S1.3, S1.22).
3. Panel, ATLAS'ın sabit durduğu ekrandır (S1.22 kural 11). Operatör ana panelinde canlı göstergeler, uyarılar ve
   soru alanı birlikte gelir.

## 2. Yeni DMC açma (S1.5)

1. **Yönetim → Acenteler → Yeni.** Kayıt `POST /api/admin/agencies` (`server/admin-routes.ts:738`), rol
   `system_admin` veya `master_agency`.
2. Zorunlu alanlar: ad, tip (`dmc` / `master_agency`), ülke, para birimi, sözleşme hizmetleri. Paket ataması
   `PUT /api/admin/agencies/:id/modules` (`:697`).
3. **Panelin açılması üç kayda bağlıdır, acente kaydı tek başına yetmez:** bir `dmc_contracts` (079), iki
   `dmc_signatures` (080) ve dört `dmc_documents` (081) onaylı durumda olmalı; kapı
   `server/http.ts:104-142`. Eksikse DMC giriş yapar ama panel boş açılır — bu bir hata değil, fail-closed kapıdır.
4. Sözleşme imzası: DMC panelden imzalar, operatör imzalı kaydı `GET /api/admin/agencies/:id` (`:712`) ile görür.
   Belge yüklemesi tamamlanmadan DMC ürün yükleyemez (S1.5 kapsam kuralı).
5. Askıya alma: `POST /api/admin/agencies/:id/suspend` (`:819`), geri alma `:842`. İkisi de audit'e yazılır.

## 3. Kredi limiti (S1.7 kredi zinciri)

1. Zincir üç katmanlıdır: **platform → DMC → alt acente**. Her katman bir üstüne karşı sorumludur.
2. DMC'nin kendi limiti acente kaydında tutulur (`agencies.credit_limit_eur`, EUR). Değişiklik
   `PATCH /api/admin/agencies/:id` (`server/admin-routes.ts:758`).
3. Alt acentenin limitini **DMC** belirler: `PATCH /api/dmc/subagencies/:id`
   (`server/dmc-routes.ts:63`, limit yazımı `:84`). Operatör bu ekranda işlem yapmaz; yanlış limit görürse
   DMC'ye söyler, kendisi değiştirmez.
4. Limit kontrolü rezervasyon anında yapılır: mevcut açık tutar + yeni tutar > limit ise rezervasyon
   `awaiting_credit_approval` durumunda açılır (`server/app.ts:764`, `:847`).
5. Durum kümesi sabittir: `draft, awaiting_credit_approval, pending, approved, rejected, cancelled`
   (`030_credit_limit_approval.sql:9`).

## 4. Limit üstü talebi onaylama

1. Onay **DMC'nin** işidir: `POST /api/dmc/credit-approvals/:id/approve` (`server/app.ts:942`) ve
   `.../reject` (`:976`), ikisi de `roles("master_agency")` + `requireAgency`; operatör oturumu 403 alır.
   Onayda durum `awaiting_credit_approval → pending`, not "Credit approved by DMC" (`:966`), audit
   `booking.credit_approved` (`:968`); rette durum `→ rejected`, not "Credit rejected by DMC" (`:982`),
   audit `booking.rejected` (`booking-transition.ts:41`).
2. Operatörün kaldıracı onay düğmesi değil, **limitin kendisidir** (§3.2). Tekrarlayan limit üstü talepler
   limitin yanlış kurulduğunu gösterir; onaylamak yerine limiti düzeltin.
3. Operatör görünümü: Rezervasyonlar listesinde `awaiting_credit_approval` satırları yaşlarıyla görünür.
   Bekleme süresi uzuyorsa DMC'ye hatırlatma gider (§11).
4. Pilot sırasında limit üstü bir talep **reddedilmemeli**, onaylanmalı veya limit düzeltilmeli; reddedilen talep
   pilot verisini bozar (müşteri kaybı, sıfırlanmış sepet).

## 5. Stop-sale izleme

1. Stop-sale ayrı bir tablo değildir: `rate_plans.active = false` (`server/admin-routes.ts:319`
   `rate_plan.stop_sale` yazar).
2. Bu yüzden "hangi otelde satış kapalı" sorusunun cevabı **rate plan** seviyesindedir, otel seviyesinde değil.
   Bir otel listelenmiyorsa önce planın aktifliğine, sonra kontrat tarihine bakın.
3. Aramada satırın görünmesi altı koşula bağlıdır: aktif otel, aktif rate plan, tarih aralığı, allotment,
   satış fiyatı, **aktif para birimi** (`server/app.ts:275`, `JOIN currencies cur ... AND cur.active`).
   Kur pasifse otel dolu olsa da görünmez — pilotun en sık "kayıp otel" nedeni budur.

## 6. Allotment izleme

1. Takvim yazımı `server/admin-routes.ts:465-533`. Üç sert kural:
   - tek kayıtta en fazla **400 gün** (`DATE_RANGE_TOO_LONG`),
   - allotment `reserved` değerinin altına inemez (`ALLOTMENT_BELOW_RESERVED`),
   - liste en fazla **1000 satır** döner.
2. Üçünün de testi yok (base `d7d9b233`). Pilot öncesi elle denenmeli.
3. Allotment biten gün aramada görünmez; "otel dolu" ile "allotment bitti" operatör için aynı sonucu verir,
   ayırt etmek için takvime bakılır.

## 7. Denetim kaydı (audit log)

1. Ekran: **Yönetim → Denetim**. Uç `GET /api/admin/audit` (`server/audit-read-routes.ts:31`), roller
   `system_admin`, `back_office`.
2. Sorgu rolün kapsamına göre sabitlenir (`:21-22`): DMC ve alt acente yalnız kendi kayıtlarını görür, operatör
   platformu görür. Kapsam istemciden gelen bir parametre değildir, SQL'e gömülüdür.
3. Pilot kanıtı için üç olay yeter: `booking.created`, `auth.2fa_disabled`, `agency.suspended`. Üçü de aynı
   ekranda, aktör ve hedef acente ile görünür.

## 8. Kullanıcı 2FA sıfırlama

1. Uç: `POST /api/admin/users/:id/2fa/disable` (`server/totp-routes.ts:57`), **yalnız `system_admin`**.
2. Yaptığı: `totp_enabled=false`, `totp_secret_enc=NULL`, kurtarma kodları `[]`, `token_version+1`.
   Sonuç: kullanıcının tüm oturumları düşer, bir sonraki girişte kayıt yeniden zorunludur.
3. Audit kaydı `auth.2fa_disabled`, hedef acente ile yazılır. Kayıt yoksa işlem yapılmamıştır.
4. Kapsam: yalnız `system_admin`, `back_office`, `master_agency` rolleri. Alt acente kullanıcısı için uç 404
   döner; o kullanıcının 2FA'sı yoktur.

## 9. ATLAS: oku ve öner, onayla veya reddet

1. Soru ucu: `POST /api/ai/assistant/ask` (`server/ai/owner-routes.ts:6`). Bugün **yalnız `system_admin`**;
   DMC ve alt acente 404 `NOT_FOUND`, diğer roller 403 alır (`:7-11`). Operatör pilotu bu yüzden tek başına
   çalıştırılabilir, DMC tarafı beklemede.
2. Cevap zarfı: `{runId, status, answer, error?}`. Ekranda "AI not configured" yazsa bile gerçek nedeni
   `GET /api/ai/runs/<runId>` verir (`server/ai/center-routes.ts:100`); ekran metni kanıt değildir.
3. ATLAS kayıt değiştirmez. Her değişiklik önce öneri kartı olarak gelir (S1-193); onay/red
   `GET /api/ai/approvals`, `POST /api/ai/approvals/:id/approve|reject` (`:60`, `:70`).
4. Öneri kartını okurken üç şeyi kontrol edin: hangi kayıt, hangi alan, eski → yeni değer. Üçü yoksa reddedin.
5. Onaylanan öneri uygulanır ve audit'e yazılır. Reddedilen öneri kaybolur; tekrar denemek yeni öneri üretir.
6. ATLAS'ın yetkisi `server/ai/agents/registry.ts:36-44` (`commonPolicy`): para, fiyat, marj, iptal, iade,
   sözleşme, kullanıcı ve yetki değişikliği onaysız yapılamaz; cevap kendiliğinden gönderilmez.
7. 40 soruluk pilot kontrol listesi: `docs/analysis/ATLAS-QA-SET.md` (#838). Puanlama kuralı orada §7.

## 10. Günlük AI maliyeti (yalnız operatör)

1. Maliyet `server/ai/cost.ts` içinde hesaplanır: token × `PRICES` (EUR / milyon token), `listAiCosts()`.
2. Bu fonksiyon **tenant kapsamında `OPERATOR_ONLY` atar** (`:40-41`): DMC kendi AI harcamasını göremez.
3. **Bugün bunun için HTTP ucu yok** — ekran ve uç "yakında". Pilot sırasında sayı gerekiyorsa
   `ai_runs` tablosundan token toplamı alınır; bu bir operatör işidir, ekrandan yapılmaz.
4. Bütçe uyarıları platform genelinde 70 / 90 / 100 (`server/ai/budget.ts:8,46`) ve tek seferliktir (GL5-2,
   `tests/server/gl5-ai-budget-caps.test.ts:131`).
5. `ai_runs` tablosunda `user_id` yoktur: "kullanıcı başına maliyet" bu base'de hesaplanamaz, istenirse
   "yakında" denir.

## 11. Pilot sorunlarını bildirme

1. Tek kanal: `docs/analysis/PILOT-SUPPORT.md` (#825) — oradaki form ve öncelik tablosu geçerli.
2. Her bildirimde bulunması gerekenler: UTC zaman, rol, ekran, adım numarası (bu rehberdeki §), ve varsa
   `runId` / rezervasyon numarası. Ekran görüntüsü zorunlu.
3. Operatör hatası (yanlış limit, yanlış stop-sale) ile ürün hatası ayrı işaretlenir; ilki veri düzeltmesi,
   ikincisi geliştirme talebi.
4. Pilot sırasında canlı veri düzeltmesi yalnız audit kaydı bırakacak şekilde yapılır; doğrudan SQL ile
   düzeltme yapılmaz.

## 12. Pilot öncesi kontrol listesi (operatör)

| # | Kontrol | Nasıl | Durum |
|---|---|---|---|
| 1 | 7 pilot girişi çalışıyor | giriş + 2FA | açık |
| 2 | DMC paneli açılıyor (sözleşme + 2 imza + 4 belge) | §2.3 | açık |
| 3 | Alt acente limitleri doğru | §3.3 | açık |
| 4 | Stop-sale'de yanlış otel yok | §5.1 | açık |
| 5 | Allotment 400 / reserved / 1000 kuralları elle denendi | §6 | açık |
| 6 | ATLAS 40 soru seti bir kez koşuldu | §9.7 | açık |
| 7 | AI maliyeti için ekran yok, kabul edildi | §10.3 | yakında |

## 13. Kanıt tablosu

| Davranış | Kod | Test (base) |
|---|---|---|
| Operatör menüsü departmanlı | `web/app.js` nav yapısı | `tests/e2e/department-menu.e2e.mjs` |
| Acente açma / askıya alma | `server/admin-routes.ts:738,819,842` | `tests/server/agency-hierarchy.integration.test.ts` + `dmc-admin-gate.integration.test.ts` |
| DMC panel kapısı | `server/http.ts:104-142` | `tests/server/dmc-gates.integration.test.ts` |
| Kredi zinciri, durum kümesi | `server/app.ts:759-765,846-847`, `030_credit_limit_approval.sql:9` | `tests/server/dmc-credit.integration.test.ts` |
| Limit üstü onay DMC'de | `server/app.ts:942,976` | aynı dosya |
| Stop-sale = rate_plan.active | `server/admin-routes.ts:319` | yok (elle) |
| Allotment 400/reserved/1000 | `server/admin-routes.ts:465-533` | yok (elle) |
| Audit kapsamı SQL'e gömülü | `server/audit-read-routes.ts:21-22,31` | `tests/server/f6-audit.integration.test.ts` |
| 2FA sıfırlama oturum düşürür | `server/totp-routes.ts:57` | `tests/server/f4-totp.integration.test.ts` |
| ATLAS operatör-only | `server/ai/owner-routes.ts:6-11` | `tests/server/ai-center.integration.test.ts` |
| Öneri onay/red | `server/ai/center-routes.ts:60,70` | `tests/server/ai-ma1.test.ts` |
| Maliyet operatör-only | `server/ai/cost.ts:40-41` | yok |
| Bütçe eşikleri 70/90/100 | `server/ai/budget.ts:8,46` | `tests/server/gl5-ai-budget-caps.test.ts:131` |

---

## 14. English summary (condensed, not a mirror)

Operator pilot guide, same 13 topics. Base `d7d9b233`.

1. **Login.** Email + password + 2FA. Enforced for `system_admin`, `back_office`, `master_agency`
   (`server/app.ts:139-141`). First login forces enrolment.
2. **Menu.** Panel → Management → Product & Contracts → Distribution & Pricing → Reservations → Operations →
   Flight → Finance → Commercial → HR → Integrations → Reports (S1.2/S1.3, S1.22).
3. **Open a DMC (S1.5).** `POST /api/admin/agencies` (`admin-routes.ts:738`); modules at `:697`. The panel opens
   only with one `dmc_contracts` (079), two `dmc_signatures` (080) and four `dmc_documents` (081) approved — gate
   `server/http.ts:104-142`. A DMC that logs in to an empty panel is fail-closed, not broken.
4. **Credit line (S1.7).** Three layers: platform → DMC → sub-agency. The DMC limit lives on the agency row
   (`credit_limit_eur`, `PATCH /api/admin/agencies/:id`). The sub-agency limit is the **DMC's** to set
   (`PATCH /api/dmc/subagencies/:id`, `dmc-routes.ts:63,84`) — the operator does not edit it there.
5. **Approve an over-limit request.** The approval is the DMC's: `POST /api/dmc/credit-approvals/:id/approve`
   (`app.ts:942`) and `/reject` (`:976`), both `master_agency`-only, so an operator session gets 403. The
   operator's lever is the credit ceiling, not the approve button. Repeated requests mean a wrong limit.
6. **Stop-sale.** No stop-sale table: `rate_plans.active = false` (`admin-routes.ts:319`). A missing hotel in
   search is usually a **passive currency**: the join needs `currencies.active` (`app.ts:275`).
7. **Allotment.** `admin-routes.ts:465-533`: max 400 days per save (`DATE_RANGE_TOO_LONG`), never below `reserved`
   (`ALLOTMENT_BELOW_RESERVED`), list capped at 1000 rows. None of the three has a test.
8. **Audit log.** `GET /api/admin/audit`, `system_admin` + `back_office` only; scope is fixed inside the SQL
   (`audit-read-routes.ts:21-22,31`).
9. **2FA reset.** `POST /api/admin/users/:id/2fa/disable`, `system_admin` only (`totp-routes.ts:57`): clears the
   secret and recovery codes, bumps `token_version` so every session drops, audits `auth.2fa_disabled`.
10. **ATLAS read + propose.** `POST /api/ai/assistant/ask` is `system_admin` only today (`owner-routes.ts:6-11`).
    Answers carry `runId`; a failed run explains itself only in `GET /api/ai/runs/:id`. Proposals are approved or
    rejected at `GET /api/ai/approvals` + `POST /api/ai/approvals/:id/approve|reject` (`center-routes.ts:60,70`).
    The 40-question check is `docs/analysis/ATLAS-QA-SET.md`.
11. **Daily AI cost.** `listAiCosts()` is `OPERATOR_ONLY` for any tenant scope; **no HTTP route exists yet** —
    coming. Budget alerts 70 / 90 / 100 are platform-wide; `ai_runs` has no `user_id`, so cost per user cannot
    be produced.
12. **Report pilot problems.** `docs/analysis/PILOT-SUPPORT.md` (#825): UTC time, role, screen, step, `runId` or
    booking number, screenshot. Operator mistakes and product defects are tagged separately.
13. **Pre-pilot checklist** is §12; items 2, 5 and 7 need manual checks because they have no test at this base.

Graphify: not connected in this worker; the review on this PR is read over REST and recorded in the PR body.
