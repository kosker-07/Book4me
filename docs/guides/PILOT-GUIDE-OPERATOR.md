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

---

## 15. Русская версия (RU) — разделы 1-13

Ниже — русская версия разделов 1-13. Это не дословный перевод: те же шаги, короче. Пути к коду, имена
экранов на турецком (`Yönetim`, `Acenteler`), статусы и идентификаторы остаются латиницей, чтобы их можно
было искать в системе. Обозначение «скоро» одинаково во всех четырёх языках: TR `yakında` = EN `soon` =
RU `скоро` = AR `قريبًا`. Имена агентов пишутся без префикса: `ATLAS`, не `4ATLAS`.

### 15.1 Вход

1. Электронная почта + пароль, затем код 2FA. Обязательные роли: `system_admin`, `back_office`,
   `master_agency` (`server/app.ts:139-141`, `server/totp-routes.ts:8`). При первом входе регистрация
   2FA обязательна: если код не приходит, открывается экран регистрации, пропустить его нельзя.
2. Порядок меню: **Panel → Yönetim → Ürün ve Sözleşmeler → Dağıtım ve Fiyatlama → Rezervasyonlar →
   Operasyon → Uçuş → Finans → Ticari → İK → Entegrasyonlar**, затем отчёты (S1.2/S1.3, S1.22).
3. Панель — экран, где постоянно находится ATLAS (S1.22, правило 11).

### 15.2 Новый DMC (S1.5)

1. **Yönetim → Acenteler → Yeni.** Запрос `POST /api/admin/agencies` (`server/admin-routes.ts:738`), роли
   `system_admin` или `master_agency`.
2. Обязательные поля: название, тип (`dmc` / `master_agency`), страна, валюта, услуги по договору. Пакет
   назначается через `PUT /api/admin/agencies/:id/modules` (`:697`).
3. Открытие панели зависит от трёх записей, одной карточки агентства недостаточно: один `dmc_contracts`
   (079), две `dmc_signatures` (080) и четыре `dmc_documents` (081) в утверждённом состоянии; проверка —
   `server/http.ts:104-142`. Если чего-то нет, DMC входит, но панель пустая. Это не ошибка, а
   fail-closed.
4. Подпись договора ставит DMC; оператор видит подписанную запись через `GET /api/admin/agencies/:id`
   (`:712`). До загрузки документов DMC не может загружать продукты (правило объёма S1.5).
5. Приостановка: `POST /api/admin/agencies/:id/suspend` (`:819`), возврат — `:842`. Оба действия
   пишутся в аудит.

### 15.3 Кредитный лимит (S1.7)

1. Цепочка трёх уровневая: **платформа → DMC → суб-агентство**. Каждый уровень отвечает перед верхним.
2. Лимит DMC хранится в карточке агентства (`agencies.credit_limit_eur`, EUR). Изменение —
   `PATCH /api/admin/agencies/:id` (`server/admin-routes.ts:758`).
3. Лимит суб-агентства задаёт **DMC**: `PATCH /api/dmc/subagencies/:id` (`server/dmc-routes.ts:63`,
   запись лимита `:84`). Оператор на этом экране ничего не меняет: увидел неверный лимит — сказал DMC.
4. Проверка в момент бронирования: если открытая сумма + новая > лимита, бронь создаётся в статусе
   `awaiting_credit_approval` (`server/app.ts:764`, `:847`).
5. Набор статусов фиксирован: `draft, awaiting_credit_approval, pending, approved, rejected, cancelled`
   (`030_credit_limit_approval.sql:9`).

### 15.4 Одобрение запроса сверх лимита

1. Одобряет **DMC**: `POST /api/dmc/credit-approvals/:id/approve` (`server/app.ts:942`) и `.../reject`
   (`:976`), обе — `roles("master_agency")` + `requireAgency`, поэтому сессия оператора получает 403.
   При одобрении статус `awaiting_credit_approval → pending`, аудит `booking.credit_approved` (`:968`);
   при отказе — `→ rejected`, аудит `booking.rejected` (`booking-transition.ts:41`).
2. Рычаг оператора — не кнопка одобрения, а **сам лимит** (§15.3.2). Повторяющиеся запросы сверх лимита
   означают, что лимит задан неверно: исправляйте лимит, а не одобряйте.
3. Во время пилота запрос сверх лимита **не отклоняют**: одобряют или правят лимит. Отказ портит данные
   пилота.

### 15.5 Стоп-продажи

1. Отдельной таблицы стоп-продаж нет: `rate_plans.active = false` (`server/admin-routes.ts:319` пишет
   `rate_plan.stop_sale`).
2. Поэтому «где продажи закрыты» — вопрос уровня **rate plan**, не отеля. Отель не виден в поиске? Сначала
   проверьте активность плана, затем сроки договора.
3. Строка появляется в поиске при шести условиях: активный отель, активный rate plan, диапазон дат,
   аллотмент, цена продажи, **активная валюта** (`server/app.ts:275`, `JOIN currencies cur ... AND
   cur.active`). Пассивная валюта — самая частая причина «пропавшего отеля» на пилоте.

### 15.6 Аллотмент

1. Запись календаря — `server/admin-routes.ts:465-533`. Три жёстких правила: не более **400 дней** за
   сохранение (`DATE_RANGE_TOO_LONG`), аллотмент не ниже `reserved` (`ALLOTMENT_BELOW_RESERVED`), список
   не более **1000 строк**.
2. Тестов на все три правила нет (base `d7d9b233`); перед пилотом проверяются вручную.
3. День с нулевым аллотментом в поиске не виден; для оператора «отель занят» и «аллотмент кончился» —
   один и тот же результат, различает их календарь.

### 15.7 Журнал аудита

1. Экран: **Yönetim → Denetim**. Эндпоинт `GET /api/admin/audit` (`server/audit-read-routes.ts:31`), роли
   `system_admin`, `back_office`.
2. Область видимости жёстко задана в SQL (`:21-22`): DMC и суб-агентство видят только свои записи,
   оператор — всю платформу. Это не параметр запроса.
3. Для доказательств пилота достаточно трёх событий: `booking.created`, `auth.2fa_disabled`,
   `agency.suspended`.

### 15.8 Сброс 2FA пользователя

1. Эндпоинт: `POST /api/admin/users/:id/2fa/disable` (`server/totp-routes.ts:57`), **только
   `system_admin`**.
2. Что делает: `totp_enabled=false`, `totp_secret_enc=NULL`, коды восстановления `[]`,
   `token_version+1`. Итог: все сессии пользователя закрываются, при следующем входе регистрация снова
   обязательна.
3. В аудит пишется `auth.2fa_disabled`. Нет записи — действие не выполнено.
4. Область: только роли `system_admin`, `back_office`, `master_agency`. Для пользователя суб-агентства
   эндпоинт отвечает 404: у него нет 2FA.

### 15.9 ATLAS: читает и предлагает

1. Вопрос: `POST /api/ai/assistant/ask` (`server/ai/owner-routes.ts:6`). Сегодня **только
   `system_admin`**; DMC и суб-агентство получают 404 `NOT_FOUND`, прочие роли — 403 (`:7-11`).
2. Ответ: `{runId, status, answer, error?}`. Даже если на экране «AI not configured», настоящую причину
   даёт `GET /api/ai/runs/<runId>` (`server/ai/center-routes.ts:100`). Текст на экране — не доказательство.
3. ATLAS не меняет записи. Любое изменение сначала приходит карточкой предложения (S1-193); одобрение и
   отказ — `GET /api/ai/approvals`, `POST /api/ai/approvals/:id/approve|reject` (`:60`, `:70`).
4. В карточке проверяйте три вещи: какая запись, какое поле, старое → новое значение. Нет трёх — отказ.
5. Одобренное предложение применяется и попадает в аудит; отклонённое исчезает, повтор создаёт новое.
6. Права ATLAS: `server/ai/agents/registry.ts:36-44` (`commonPolicy`) — деньги, цены, маржа, отмена,
   возврат, договоры, пользователи и права не меняются без одобрения; ответ сам не отправляется.
7. Список 40 вопросов: `docs/analysis/ATLAS-QA-SET.md` (#838).

### 15.10 Суточная стоимость ИИ (только оператор)

1. Стоимость считает `server/ai/cost.ts`: токены × `PRICES` (EUR за миллион токенов), `listAiCosts()`.
2. Для tenant-области функция выбрасывает `OPERATOR_ONLY` (`:40-41`): DMC не видит своих расходов на ИИ.
3. **HTTP-эндпоинта пока нет** — экран «скоро». Если число нужно на пилоте, сумма токенов берётся из
   `ai_runs`, это работа оператора, а не экрана.
4. Оповещения о бюджете платформенные: 70 / 90 / 100 (`server/ai/budget.ts:8,46`), однократные (GL5-2,
   `tests/server/gl5-ai-budget-caps.test.ts:131`).
5. В `ai_runs` нет `user_id`: «стоимость на пользователя» на этом base не вычисляется.

### 15.11 Как сообщать о проблемах пилота

1. Один канал: `docs/analysis/PILOT-SUPPORT.md` (#825) — форма и таблица приоритетов оттуда.
2. В каждом сообщении: время UTC, роль, экран, номер шага (§ этого руководства), при наличии `runId` или
   номер брони. Скриншот обязателен.
3. Ошибка оператора (неверный лимит, неверные стоп-продажи) и дефект продукта помечаются отдельно: первое —
   исправление данных, второе — задача разработки.
4. Правка живых данных на пилоте делается только так, чтобы осталась запись в аудите; напрямую через SQL
   не правится.

### 15.12 Чек-лист перед пилотом

| # | Проверка | Как | Состояние |
|---|---|---|---|
| 1 | Все 7 пилотных входов работают | вход + 2FA | открыто |
| 2 | Панель DMC открывается (договор + 2 подписи + 4 документа) | §15.2.3 | открыто |
| 3 | Лимиты суб-агентств верны | §15.3.3 | открыто |
| 4 | В стоп-продажах нет лишних отелей | §15.5.1 | открыто |
| 5 | Правила аллотмента 400 / reserved / 1000 проверены вручную | §15.6 | открыто |
| 6 | Набор из 40 вопросов ATLAS прогнан один раз | §15.9.7 | открыто |
| 7 | Экрана стоимости ИИ нет, это принято | §15.10.3 | скоро |

### 15.13 Таблица доказательств

Коды, тесты и строки кода — те же, что в §13: меню — `tests/e2e/department-menu.e2e.mjs`; открытие и
приостановка агентства — `agency-hierarchy.integration.test.ts`, `dmc-admin-gate.integration.test.ts`;
проверка панели DMC — `dmc-gates.integration.test.ts`; кредитная цепочка — `dmc-credit.integration.test.ts`;
аудит — `f6-audit.integration.test.ts`; сброс 2FA — `f4-totp.integration.test.ts`; ATLAS — `ai-center.integration.test.ts`,
`ai-ma1.test.ts`; бюджет — `gl5-ai-budget-caps.test.ts:131`. У стоп-продаж, аллотмента и стоимости ИИ
автотестов нет — только ручная проверка.

---

## 16. النسخة العربية (AR) — الأقسام 1-13

تُقرأ هذه النسخة من اليمين إلى اليسار، لكن مسارات الكود والثوابت والحالات تبقى لاتينية كما هي، حتى يمكن
البحث عنها في النظام. أسماء الشاشات التركية (`Yönetim`, `Acenteler`) تبقى كما تظهر في الواجهة. علامة
«قريبًا» موحّدة في اللغات الأربع: TR `yakında` = EN `soon` = RU `скоро` = AR `قريبًا`. أسماء الوكلاء تُكتب
بدون بادئة: `ATLAS` وليس `4ATLAS`.

ملاحظة تنسيق: في الواجهات العربية يجب أن يضبط القالب `dir="rtl"`، وتُعكس علامة السهم في مسار التنقّل،
ويُلغى `text-transform: uppercase` و`letter-spacing`، وتبقى الرموز اللاتينية (`B2B`, `DMC`, `S1-193`)
منفصلة عن اتجاه النص.

### 16.1 الدخول

1. بريد إلكتروني + كلمة مرور، ثم رمز 2FA. الأدوار الإلزامية: `system_admin`, `back_office`,
   `master_agency` (`server/app.ts:139-141`, `server/totp-routes.ts:8`). في أول دخول يكون التسجيل إلزاميًا:
   إذا لم يصل الرمز يظهر شاشة التسجيل، ولا يمكن تخطّيها.
2. ترتيب القائمة: **Panel → Yönetim → Ürün ve Sözleşmeler → Dağıtım ve Fiyatlama → Rezervasyonlar →
   Operasyon → Uçuş → Finans → Ticari → İK → Entegrasyonlar**، ثم التقارير (S1.2/S1.3, S1.22).
3. لوحة التحكم هي الشاشة التي يبقى فيها ATLAS دائمًا (S1.22، القاعدة 11).

### 16.2 إنشاء DMC جديد (S1.5)

1. **Yönetim → Acenteler → Yeni.** الطلب `POST /api/admin/agencies` (`server/admin-routes.ts:738`)،
   بالأدوار `system_admin` أو `master_agency`.
2. الحقول الإلزامية: الاسم، النوع (`dmc` / `master_agency`)، البلد، العملة، خدمات العقد. تُسند الحزمة عبر
   `PUT /api/admin/agencies/:id/modules` (`:697`).
3. فتح اللوحة يعتمد على ثلاثة سجلات، وبطاقة الوكالة وحدها لا تكفي: سجل `dmc_contracts` واحد (079)،
   وتوقيعان `dmc_signatures` (080)، وأربعة `dmc_documents` (081) في حالة معتمدة؛ الفحص في
   `server/http.ts:104-142`. إذا نقص شيء يدخل الـ DMC لكن اللوحة تفتح فارغة — هذا سلوك fail-closed لا خطأ.
4. توقيع العقد يقوم به الـ DMC؛ ويرى المشغّل السجل الموقّع عبر `GET /api/admin/agencies/:id` (`:712`).
   وقبل رفع المستندات لا يستطيع الـ DMC تحميل المنتجات (قاعدة نطاق S1.5).
5. الإيقاف: `POST /api/admin/agencies/:id/suspend` (`:819`)، والإرجاع `:842`. كلاهما يُسجَّل في التدقيق.

### 16.3 حد الائتمان (S1.7)

1. السلسلة من ثلاثة مستويات: **المنصّة → الـ DMC → الوكالة الفرعية**. كل مستوى مسؤول أمام المستوى الأعلى.
2. حد الـ DMC محفوظ في بطاقة الوكالة (`agencies.credit_limit_eur`، باليورو). التغيير عبر
   `PATCH /api/admin/agencies/:id` (`server/admin-routes.ts:758`).
3. حدّ الوكالة الفرعية يضبطه **الـ DMC**: `PATCH /api/dmc/subagencies/:id` (`server/dmc-routes.ts:63`،
   وكتابة الحد `:84`). المشغّل لا يعدّل هنا؛ إن رأى حدًّا خاطئًا يبلّغ الـ DMC.
4. الفحص يحدث لحظة الحجز: إذا كان المبلغ المفتوح + الجديد أكبر من الحد تُفتح الحجوزات بحالة
   `awaiting_credit_approval` (`server/app.ts:764`، `:847`).
5. مجموعة الحالات ثابتة: `draft, awaiting_credit_approval, pending, approved, rejected, cancelled`
   (`030_credit_limit_approval.sql:9`).

### 16.4 الموافقة على طلب يتجاوز الحد

1. الموافقة من عمل **الـ DMC**: `POST /api/dmc/credit-approvals/:id/approve` (`server/app.ts:942`) و
   `.../reject` (`:976`)، وكلاهما `roles("master_agency")` + `requireAgency`، لذا تحصل جلسة المشغّل على
   403. عند الموافقة تنتقل الحالة `awaiting_credit_approval → pending` مع تدقيق
   `booking.credit_approved` (`:968`)؛ وعند الرفض `→ rejected` مع تدقيق `booking.rejected`
   (`booking-transition.ts:41`).
2. أداة المشغّل ليست زر الموافقة بل **الحد نفسه** (§16.3.2). تكرار الطلبات فوق الحد يعني أن الحد خاطئ:
   صحّح الحد ولا توافق.
3. أثناء التجربة الأولى لا يُرفض طلب يتجاوز الحد: إمّا الموافقة أو تصحيح الحد. الرفض يفسد بيانات التجربة.

### 16.5 مراقبة إيقاف البيع

1. لا يوجد جدول منفصل لإيقاف البيع: `rate_plans.active = false` (`server/admin-routes.ts:319` يكتب
   `rate_plan.stop_sale`).
2. لذلك سؤال «أين أُوقف البيع» يخصّ **خطة السعر** لا الفندق. فندق غير ظاهر في البحث؟ افحص أولًا نشاط الخطة
   ثم مدّة العقد.
3. ظهور السطر في البحث مشروط بستة شروط: فندق نشط، خطة سعر نشطة، نطاق التواريخ، التخصيص (allotment)، سعر
   البيع، و**عملة نشطة** (`server/app.ts:275`، `JOIN currencies cur ... AND cur.active`). العملة غير النشطة
   هي السبب الأكثر شيوعًا لـ«فندق مفقود» في التجربة.

### 16.6 متابعة التخصيص (allotment)

1. كتابة التقويم في `server/admin-routes.ts:465-533`. ثلاث قواعد صارمة: **400 يوم** كحد أقصى في الحفظ
   الواحد (`DATE_RANGE_TOO_LONG`)، ولا ينزل التخصيص تحت `reserved` (`ALLOTMENT_BELOW_RESERVED`)، والقائمة
   بحد **1000 سطر**.
2. لا اختبارات للقواعد الثلاث على هذا الـ base (`d7d9b233`)؛ تُفحص يدويًا قبل التجربة.
3. اليوم الذي ينتهي تخصيصه لا يظهر في البحث؛ «الفندق ممتلئ» و«انتهى التخصيص» نتيجة واحدة للمشغّل،
   والتمييز يكون من التقويم.

### 16.7 سجل التدقيق

1. الشاشة: **Yönetim → Denetim**. المسار `GET /api/admin/audit` (`server/audit-read-routes.ts:31`)،
   الأدوار `system_admin`, `back_office`.
2. النطاق مثبّت داخل SQL (`:21-22`): الـ DMC والوكالة الفرعية ترى سجلاتها فقط، والمشغّل يرى المنصّة. النطاق
   ليس معاملًا يرسله العميل.
3. لكفاية دليل التجربة ثلاث أحداث: `booking.created`, `auth.2fa_disabled`, `agency.suspended`.

### 16.8 إعادة تعيين 2FA للمستخدم

1. المسار: `POST /api/admin/users/:id/2fa/disable` (`server/totp-routes.ts:57`)، **لـ `system_admin` فقط**.
2. ما يفعله: `totp_enabled=false`، `totp_secret_enc=NULL`، رموز الاستعادة `[]`، و`token_version+1`. النتيجة:
   كل جلسات المستخدم تُغلق، ويُطلب التسجيل من جديد عند الدخول التالي.
3. يُكتب في التدقيق `auth.2fa_disabled`. لا سجل يعني أن العملية لم تحدث.
4. النطاق: أدوار `system_admin`, `back_office`, `master_agency` فقط. مستخدم الوكالة الفرعية يحصل على 404
   لأن لديه لا يملك 2FA.

### 16.9 ATLAS: يقرأ ويقترح

1. السؤال: `POST /api/ai/assistant/ask` (`server/ai/owner-routes.ts:6`). اليوم **لـ `system_admin` فقط**؛
   الـ DMC والوكالة الفرعية تحصلان على 404 `NOT_FOUND`، وبقية الأدوار 403 (`:7-11`).
2. الرد: `{runId, status, answer, error?}`. حتى لو ظهر «AI not configured» على الشاشة، السبب الحقيقي يأتي من
   `GET /api/ai/runs/<runId>` (`server/ai/center-routes.ts:100`). نص الشاشة ليس دليلًا.
3. ATLAS لا يعدّل السجلات. كل تغيير يصل أولًا كبطاقة اقتراح (S1-193)؛ والقبول أو الرفض عبر
   `GET /api/ai/approvals` و`POST /api/ai/approvals/:id/approve|reject` (`:60`، `:70`).
4. افحص في البطاقة ثلاثة أشياء: أي سجل، أي حقل، القيمة القديمة → الجديدة. إن غاب أحدها فارفض.
5. الاقتراح المقبول يُنفَّذ ويُسجَّل في التدقيق؛ والمرفوض يختفي، وإعادة المحاولة تُنشئ اقتراحًا جديدًا.
6. صلاحيات ATLAS في `server/ai/agents/registry.ts:36-44` (`commonPolicy`): المال والسعر والهامش والإلغاء
   والاسترداد والعقود والمستخدمون والصلاحيات لا تتغيّر بدون موافقة؛ ولا يُرسل الرد من تلقاء نفسه.
7. قائمة الأربعين سؤالًا: `docs/analysis/ATLAS-QA-SET.md` (#838).

### 16.10 التكلفة اليومية للذكاء الاصطناعي (للمشغّل فقط)

1. تُحسب التكلفة في `server/ai/cost.ts`: الرموز × `PRICES` (يورو لكل مليون رمز)، عبر `listAiCosts()`.
2. هذه الدالة ترمي `OPERATOR_ONLY` لأي نطاق مستأجر (`:40-41`): الـ DMC لا يرى إنفاقه على الذكاء الاصطناعي.
3. **لا يوجد مسار HTTP بعد** — الشاشة «قريبًا». إن لزم الرقم في التجربة تُجمع الرموز من `ai_runs`، وهذا عمل
   مشغّل لا عمل شاشة.
4. تنبيهات الميزانية على مستوى المنصّة: 70 / 90 / 100 (`server/ai/budget.ts:8,46`) ولمرّة واحدة (GL5-2،
   `tests/server/gl5-ai-budget-caps.test.ts:131`).
5. لا يوجد `user_id` في `ai_runs`: «التكلفة لكل مستخدم» غير قابلة للحساب على هذا الـ base.

### 16.11 الإبلاغ عن مشاكل التجربة

1. قناة واحدة: `docs/analysis/PILOT-SUPPORT.md` (#825) — النموذج وجدول الأولويات هناك.
2. في كل بلاغ: وقت UTC، الدور، الشاشة، رقم الخطوة (§ من هذا الدليل)، وعند الحاجة `runId` أو رقم الحجز.
   لقطة الشاشة إلزامية.
3. خطأ المشغّل (حد خاطئ، إيقاف بيع خاطئ) وعيب المنتج يُوسمان بشكل منفصل: الأول تصحيح بيانات، والثاني طلب
   تطوير.
4. تصحيح البيانات الحيّة في التجربة يتم فقط بطريقة تترك سجل تدقيق؛ ولا يُصحَّح مباشرة عبر SQL.

### 16.12 قائمة التحقق قبل التجربة

| # | الفحص | الطريقة | الحالة |
|---|---|---|---|
| 1 | دخول الحسابات السبع يعمل | دخول + 2FA | مفتوح |
| 2 | لوحة الـ DMC تفتح (عقد + توقيعان + 4 مستندات) | §16.2.3 | مفتوح |
| 3 | حدود الوكالات الفرعية صحيحة | §16.3.3 | مفتوح |
| 4 | لا فنادق خاطئة في إيقاف البيع | §16.5.1 | مفتوح |
| 5 | قواعد التخصيص 400 / reserved / 1000 جُرّبت يدويًا | §16.6 | مفتوح |
| 6 | مجموعة الأربعين سؤالًا لـ ATLAS نُفّذت مرّة | §16.9.7 | مفتوح |
| 7 | لا شاشة لتكلفة الذكاء الاصطناعي، وهذا مقبول | §16.10.3 | قريبًا |

### 16.13 جدول الأدلة

الرموز والاختبارات وأرقام الأسطر هي نفسها في §13: القائمة — `tests/e2e/department-menu.e2e.mjs`؛ فتح الوكالة
وإيقافها — `agency-hierarchy.integration.test.ts`, `dmc-admin-gate.integration.test.ts`؛ بوابة لوحة الـ DMC —
`dmc-gates.integration.test.ts`؛ سلسلة الائتمان — `dmc-credit.integration.test.ts`؛ التدقيق —
`f6-audit.integration.test.ts`؛ إعادة تعيين 2FA — `f4-totp.integration.test.ts`؛ ATLAS —
`ai-center.integration.test.ts`, `ai-ma1.test.ts`؛ الميزانية — `gl5-ai-budget-caps.test.ts:131`. أما إيقاف
البيع والتخصيص وتكلفة الذكاء الاصطناعي فلا اختبارات آلية لها، والفحص يدوي فقط.
