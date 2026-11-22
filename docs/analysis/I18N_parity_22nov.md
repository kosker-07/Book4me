# I18N parity audit — operator / DMC screens (22 Nov 2026)

Issue: #483 (SERHAT, non-code lane). Base: `claude/clever-thompson-awnwcc` @ `aad816e`.
Scope: `web/i18n.js` dictionaries (tr/en/ar/ru) and the strings used by the screens
added since 15 Nov: operator sidebar, DMC onboarding, 2FA, audit log, AI Center.
This document is a patch list only. **No file under `web/` is changed by this PR.**

## Method

1. Parsed the four dictionaries in `web/i18n.js` (lines 3-826) and compared key sets.
2. Enumerated every route id in `navAdmin` / `navAgency` (`web/app.js:100-124`), every
   group id in `operatorDepartments` / `dmcDepartments` (`web/app.js:126-155`), and the
   extra operator items in `adminNav()` (`web/app.js:572-590`).
3. Checked each id against the dictionary keys (`nav.<id>`, `department.<id>`).
4. Scanned `web/dmc-panel.js`, `web/ai-center.js`, `web/index.html` for hardcoded UI text.
5. Proposals below are authored here. AR/RU wording is a proposal and needs a native
   review before it ships.

## Result summary

| Area | Keys today | Missing keys | Verdict |
|---|---|---|---|
| Dictionary parity (tr/en/ar/ru) | 218 in each of the 4 | 0 | PASS — `equalKeys()` is `true` |
| Operator sidebar group names | 0 `department.*` keys | 14 | FAIL in all 4 languages |
| Operator / DMC sidebar routes | 12 `nav.*` keys | 14 | FAIL in all 4 languages |
| Role names (`roleNames`) | 0 | 4 | FAIL in all 4 languages |
| DMC onboarding / sub-agencies (`web/dmc-panel.js`) | 0 | 37 | FAIL in all 4 languages (file has no `t()` at all) |
| AI Center (`web/ai-center.js`) | 31 `ai.*` keys | 0 | PASS — no hardcoded Turkish found |
| 2FA | 0 | 9 proposed | No `web/` UI at this base (F4 is server-only) |
| Audit log | 0 | 8 proposed | No `web/` UI at this base (F6 is server-only) |

Dictionary-to-dictionary parity is complete: all four dictionaries carry the same 218
keys. The gaps are between the dictionaries and the strings the UI actually renders.
Some UI labels are not keyed at all, and `navLabel()` cannot resolve a `department.*`
key even when one is added (see finding 1).

## Finding 1 — `navLabel()` prefixes `nav.` on an already-qualified key

`web/app.js:623-627`:

```js
function navLabel(id, fallback) {
  const key = "nav." + id;
  const label = t(key);
  return label === key ? fallback : label;
}
```

Callers pass a fully-qualified key: `navLabel("department." + id, label)` at
`web/app.js:649, 654, 700`. The function then looks up `nav.department.management`,
which never exists, so it returns the hardcoded fallback. That is why the sidebar is
11 of 12 labels English in TR/AR/RU (also observed in the #321 QA run).

A key patch in `web/i18n.js` alone does not fix it. The follow-up code change in
`web/app.js` is:

```js
function navLabel(id, fallback) {
  const key = id.startsWith("nav.") || id.startsWith("department.") ? id : "nav." + id;
  const label = t(key);
  return label === key ? fallback : label;
}
```

This is a `web/` logic change, so it belongs to the Codex-L follow-up PR, not to this
audit.

## Finding 2 — operator sidebar group names (`department.*`)

All 14 group ids currently fall back to the hardcoded English label in
`operatorDepartments` / `dmcDepartments`. `missing in` = all four dictionaries.

| key | missing in | TR source | EN | AR | RU | used at |
|---|---|---|---|---|---|---|
| `department.dashboard` | tr, en, ar, ru | Panel | Dashboard | لوحة التحكم | Панель управления | app.js:127 |
| `department.management` | tr, en, ar, ru | Yönetim | Management | الإدارة | Управление | app.js:128 |
| `department.reservations` | tr, en, ar, ru | Rezervasyonlar | Reservations | الحجوزات | Бронирования | app.js:129 |
| `department.product-contracts` | tr, en, ar, ru | Ürün ve Sözleşmeler | Product & Contracts | المنتجات والعقود | Продукты и договоры | app.js:130 |
| `department.distribution-pricing` | tr, en, ar, ru | Dağıtım ve Fiyatlandırma | Distribution & Pricing | التوزيع والتسعير | Дистрибуция и цены | app.js:131 |
| `department.finance` | tr, en, ar, ru | Finans | Finance | المالية | Финансы | app.js:132 |
| `department.commercial` | tr, en, ar, ru | Ticari | Commercial | تجاري | Коммерция | app.js:133 |
| `department.operations` | tr, en, ar, ru | Operasyon | Operations | العمليات | Операции | app.js:134 |
| `department.soon-flight` | tr, en, ar, ru | Uçak | Flight | الطيران | Авиаперелёты | app.js:135 |
| `department.integrations` | tr, en, ar, ru | Entegrasyonlar | Integrations | التكاملات | Интеграции | app.js:136 |
| `department.reports` | tr, en, ar, ru | Raporlar | Reports | التقارير | Отчёты | app.js:137 |
| `department.soon-hr` | tr, en, ar, ru | İnsan Kaynakları | HR | الموارد البشرية | Кадры | app.js:138 |
| `department.my-products` | tr, en, ar, ru | Ürünlerim | My Products | منتجاتي | Мои продукты | app.js:142 (DMC) |
| `department.dmc-subagencies` | tr, en, ar, ru | Alt acentelerim | My Sub-agencies | وكالاتي الفرعية | Мои субагентства | app.js:146 (DMC) |

Note: `department.dashboard` is skipped for operators (`web/app.js:648` forces the
`dashboard` key), so it is only needed for the DMC sidebar. Adding it is harmless.

## Finding 3 — sidebar route labels (`nav.*`)

14 route ids have no `nav.*` key. Each one renders the hardcoded TR (operator) or EN
(agency) literal. `missing in` = all four dictionaries.

| key | missing in | TR source | EN | AR | RU | used at |
|---|---|---|---|---|---|---|
| `nav.finance` | tr, en, ar, ru | Cari | Finance | المالية | Финансы | app.js:120 |
| `nav.distribution` | tr, en, ar, ru | Pazar yeri dağıtımı | Marketplace distribution | توزيع السوق | Дистрибуция на маркетплейсе | app.js:582 |
| `nav.platform-settings` | tr, en, ar, ru | Şirket bilgileri | Company details | بيانات الشركة | Данные компании | app.js:576 |
| `nav.ai-center` | tr, en, ar, ru | AI Center | AI Center | مركز الذكاء الاصطناعي | Центр ИИ | app.js:584 |
| `nav.dmc-subagencies` | tr, en, ar, ru | Alt acentelerim | My Sub-agencies | وكالاتي الفرعية | Мои субагентства | app.js:587 |
| `nav.dmc-approvals` | tr, en, ar, ru | Kredi onayları | Credit approvals | موافقات الائتمان | Кредитные одобрения | app.js:588 |
| `nav.soon-transfer` | tr, en, ar, ru | Transfer · Yakında | Transfer · Coming soon | النقل · قريبًا | Трансфер · Скоро | app.js:117 |
| `nav.soon-tour` | tr, en, ar, ru | Tur · Yakında | Tours · Coming soon | الجولات · قريبًا | Туры · Скоро | app.js:118 |
| `nav.soon-flight` | tr, en, ar, ru | Uçak · Yakında | Flights · Coming soon | الطيران · قريبًا | Авиаперелёты · Скоро | app.js:119 |
| `nav.soon-rebooking` | tr, en, ar, ru | Rebooking · Yakında | Rebooking · Coming soon | إعادة الحجز · قريبًا | Повторное бронирование · Скоро | app.js:122 |
| `nav.soon-h2h` | tr, en, ar, ru | Entegrasyonlar / H2H · Yakında | Integrations / H2H · Coming soon | التكاملات / H2H · قريبًا | Интеграции / H2H · Скоро | app.js:123 |
| `nav.soon-brand` | tr, en, ar, ru | Platform markası · Yakında | Platform branding · Coming soon | العلامة التجارية للمنصة · قريبًا | Брендинг платформы · Скоро | app.js:124 |
| `nav.soon-my-products` | tr, en, ar, ru | Ürünlerim · Yakında | My Products · Coming soon | منتجاتي · قريبًا | Мои продукты · Скоро | app.js:103 |
| `nav.soon-balance` | tr, en, ar, ru | Cari · Yakında | Finance · Coming soon | المالية · قريبًا | Финансы · Скоро | app.js:105 |

`integrations.*` keys already exist for the Integrations screen. Only the sidebar label
`nav.integrations` was missing and it exists already.

## Finding 4 — role names and static HTML

| key | missing in | TR source | EN | AR | RU | used at |
|---|---|---|---|---|---|---|
| `role.system_admin` | tr, en, ar, ru | Sistem yöneticisi | System administrator | مسؤول النظام | Системный администратор | app.js:74 |
| `role.back_office` | tr, en, ar, ru | Operasyon | Operations | العمليات | Операции | app.js:75 |
| `role.master_agency` | tr, en, ar, ru | Ana acente | Master agency | الوكالة الرئيسية | Головное агентство | app.js:76 |
| `role.sub_agency` | tr, en, ar, ru | Acente | Agency | الوكالة | Агентство | app.js:77 |
| `aria.mainMenu` | tr, en, ar, ru | Ana menü | Main menu | القائمة الرئيسية | Главное меню | index.html:5 |

`web/index.html` also carries static TR text that never passes through `t()`:
`Rezervasyonlarım` (line 3), `Görünüm`, `Sistemle Aynı`, `Gündüz` (line 3), and the
`aria-label` on the menu toggle. The JS layer already has `top.appearance`,
`top.system`, `top.day`, `top.night`; the HTML needs to be empty and filled at boot.
That is a `web/index.html` change for the Codex-L PR.

## Finding 5 — DMC onboarding (`web/dmc-panel.js`)

The file has no `t()` import. Every label is a Turkish literal, so a master_agency
(DMC) user sees Turkish in all four languages. This is the largest gap: 21 proposed
keys.

| key | missing in | TR source | EN | AR | RU |
|---|---|---|---|---|---|
| `dmc.subagencies.new` | tr, en, ar, ru | Yeni alt acente | New sub-agency | وكالة فرعية جديدة | Новое субагентство |
| `dmc.subagencies.add` | tr, en, ar, ru | Alt acente ekle | Add sub-agency | إضافة وكالة فرعية | Добавить субагентство |
| `dmc.subagencies.title` | tr, en, ar, ru | Alt acentelerim | My sub-agencies | وكالاتي الفرعية | Мои субагентства |
| `dmc.subagencies.empty` | tr, en, ar, ru | Henüz alt acente yok. | No sub-agencies yet. | لا توجد وكالات فرعية بعد. | Субагентств пока нет. |
| `dmc.subagencies.name` | tr, en, ar, ru | Alt acente | Sub-agency | الوكالة الفرعية | Субагентство |
| `dmc.subagencies.status` | tr, en, ar, ru | Durum | Status | الحالة | Статус |
| `dmc.subagencies.creditLimit` | tr, en, ar, ru | Kredi limiti (EUR) | Credit limit (EUR) | حد الائتمان (EUR) | Кредитный лимит (EUR) |
| `dmc.subagencies.profitRate` | tr, en, ar, ru | Kâr oranı (%) | Profit rate (%) | نسبة الربح (%) | Норма прибыли (%) |
| `dmc.subagencies.active` | tr, en, ar, ru | Aktif · pasife al | Active · deactivate | نشط · إلغاء التنشيط | Активно · деактивировать |
| `dmc.subagencies.passive` | tr, en, ar, ru | Pasif · aktifleştir | Inactive · activate | غير نشط · تفعيل | Неактивно · активировать |
| `dmc.subagencies.openAll` | tr, en, ar, ru | Tüm otellerimi aç | Open all my hotels | فتح كل فنادقي | Открыть все мои отели |
| `dmc.subagencies.save` | tr, en, ar, ru | Kaydet | Save | حفظ | Сохранить |
| `dmc.subagencies.noLimit` | tr, en, ar, ru | Limitsiz | Unlimited | بلا حد | Без лимита |
| `dmc.subagencies.keep` | tr, en, ar, ru | Değiştirme | Keep unchanged | بدون تغيير | Не изменять |
| `dmc.subagencies.updated` | tr, en, ar, ru | yayın güncellendi | publications updated | تم تحديث النشر | публикаций обновлено |
| `dmc.subagencies.created` | tr, en, ar, ru | yeni yayın açıldı | new publications opened | تم فتح نشر جديد | новых публикаций открыто |
| `dmc.subagencies.skipped` | tr, en, ar, ru | fiyat planı koşulsuz olduğu için atlandı | rate plans skipped (no terms) | تم تخطي خطط الأسعار (بدون شروط) | тарифных планов пропущено (нет условий) |
| `dmc.subagencies.saved` | tr, en, ar, ru | kaydedildi. | saved. | تم الحفظ. | сохранено. |
| `dmc.subagencies.hint` | tr, en, ar, ru | Kâr oranı, bu alt acenteye açık olan tüm otellerinizin yayınlarına birlikte uygulanır; mevcut rezervasyonların fiyatı değişmez. Kredi limiti boş = limitsiz. | The profit rate applies to every publication of your hotels open to this sub-agency; existing bookings keep their price. Empty credit limit = unlimited. | تُطبَّق نسبة الربح على كل منشورات فنادقك المفتوحة لهذه الوكالة الفرعية؛ لا تتغير أسعار الحجوزات القائمة. حد ائتمان فارغ = بلا حد. | Норма прибыли применяется ко всем публикациям ваших отелей, открытым этому субагентству; цены существующих бронирований не меняются. Пустой кредитный лимит = без лимита. |
| `dmc.approvals.title` | tr, en, ar, ru | Kredi onayı bekleyen rezervasyonlar | Bookings awaiting credit approval | الحجوزات بانتظار موافقة الائتمان | Бронирования, ожидающие кредитного одобрения |
| `dmc.approvals.empty` | tr, en, ar, ru | Onay bekleyen rezervasyon yok. | No bookings awaiting approval. | لا توجد حجوزات بانتظار الموافقة. | Нет бронирований, ожидающих одобрения. |
| `dmc.approvals.booking` | tr, en, ar, ru | Rezervasyon | Booking | الحجز | Бронирование |
| `dmc.approvals.agency` | tr, en, ar, ru | Alt acente | Sub-agency | الوكالة الفرعية | Субагентство |
| `dmc.approvals.hotel` | tr, en, ar, ru | Otel | Hotel | الفندق | Отель |
| `dmc.approvals.dates` | tr, en, ar, ru | Tarih | Dates | التاريخ | Даты |
| `dmc.approvals.amount` | tr, en, ar, ru | Tutar | Amount | المبلغ | Сумма |
| `dmc.approvals.approve` | tr, en, ar, ru | Onayla | Approve | موافقة | Одобрить |
| `dmc.approvals.reject` | tr, en, ar, ru | Reddet | Reject | رفض | Отклонить |
| `dmc.approvals.approved` | tr, en, ar, ru | onaylandı. | approved. | تمت الموافقة. | одобрено. |
| `dmc.approvals.rejected` | tr, en, ar, ru | reddedildi. | rejected. | تم الرفض. | отклонено. |
| `dmc.approvals.hint` | tr, en, ar, ru | Onay bekleyen rezervasyon stok tutmaz; onayda fiyat ve kontenjan yeniden kontrol edilir. | A booking awaiting approval does not hold allotment; price and allotment are re-checked on approval. | الحجز بانتظار الموافقة لا يحجز حصة؛ يُعاد التحقق من السعر والحصة عند الموافقة. | Бронирование в ожидании одобрения не резервирует квоту; при одобрении цена и квота проверяются заново. |

The six error codes are also Turkish-only (`web/dmc-panel.js:5-6`):

| key | missing in | TR source | EN | AR | RU |
|---|---|---|---|---|---|
| `dmc.error.invalidMarkup` | tr, en, ar, ru | Kâr oranı 0 ile 100 arasında olmalı (en fazla 3 ondalık). | Profit rate must be between 0 and 100 (max 3 decimals). | يجب أن تكون نسبة الربح بين 0 و100 (بحد أقصى 3 منازل عشرية). | Норма прибыли должна быть от 0 до 100 (не более 3 знаков после запятой). |
| `dmc.error.invalidCreditLimit` | tr, en, ar, ru | Kredi limiti geçersiz. | Invalid credit limit. | حد الائتمان غير صالح. | Неверный кредитный лимит. |
| `dmc.error.subagencyInactive` | tr, en, ar, ru | Pasif alt acenteye yayın açılamaz. | Cannot publish to an inactive sub-agency. | لا يمكن النشر إلى وكالة فرعية غير نشطة. | Нельзя публиковать для неактивного субагентства. |
| `dmc.error.invalidSubagency` | tr, en, ar, ru | Alt acente bilgileri geçersiz. | Invalid sub-agency details. | بيانات الوكالة الفرعية غير صالحة. | Неверные данные субагентства. |
| `dmc.error.allotmentUnavailable` | tr, en, ar, ru | Kontenjan yetersiz; rezervasyon onaylanamadı. | Insufficient allotment; the booking could not be approved. | الحصة غير كافية؛ تعذرت الموافقة على الحجز. | Недостаточно квоты; бронирование не подтверждено. |
| `dmc.error.priceChanged` | tr, en, ar, ru | Fiyat değişmiş; rezervasyon onaylanamadı. | The price changed; the booking could not be approved. | تغيّر السعر؛ تعذرت الموافقة على الحجز. | Цена изменилась; бронирование не подтверждено. |

## Finding 6 — 2FA and audit log have no `web/` UI yet

There is no `twofa` / `totp` / `2fa` or `audit` reference anywhere under `web/` at
`aad816e`. F4 (TOTP) and F6 (audit) are server-side features with tests
(`tests/server/f4-totp.test.ts`, `tests/server/f6-audit.test.ts`). So these screens
have zero parity gaps today. The keys below are a proposal so the UI can ship
translated on the first day; mark them `PENDING UI` and do not add them before the
screen exists.

| key | missing in | TR source | EN | AR | RU |
|---|---|---|---|---|---|
| `twofa.title` | tr, en, ar, ru | İki adımlı doğrulama | Two-factor authentication | المصادقة الثنائية | Двухфакторная аутентификация |
| `twofa.enabled` | tr, en, ar, ru | İki adımlı doğrulama açık | Two-factor authentication is on | المصادقة الثنائية مفعّلة | Двухфакторная аутентификация включена |
| `twofa.setup` | tr, en, ar, ru | Kurulumu başlat | Start setup | بدء الإعداد | Начать настройку |
| `twofa.code` | tr, en, ar, ru | 6 haneli kod | 6-digit code | رمز من 6 أرقام | 6-значный код |
| `twofa.verify` | tr, en, ar, ru | Doğrula | Verify | تحقّق | Подтвердить |
| `twofa.recoveryCodes` | tr, en, ar, ru | Yedek kodlar | Recovery codes | رموز الاسترداد | Резервные коды |
| `twofa.error.invalidCode` | tr, en, ar, ru | Kod geçersiz. Tekrar deneyin. | Invalid code. Try again. | الرمز غير صالح. حاول مرة أخرى. | Неверный код. Попробуйте снова. |
| `twofa.error.tooMany` | tr, en, ar, ru | Çok fazla deneme. Daha sonra tekrar deneyin. | Too many attempts. Try again later. | محاولات كثيرة جدًا. حاول لاحقًا. | Слишком много попыток. Повторите позже. |
| `twofa.disable` | tr, en, ar, ru | İki adımlı doğrulamayı kapat | Turn off two-factor authentication | إيقاف المصادقة الثنائية | Отключить двухфакторную аутентификацию |
| `audit.title` | tr, en, ar, ru | Denetim kaydı | Audit log | سجل التدقيق | Журнал аудита |
| `audit.when` | tr, en, ar, ru | Zaman (UTC) | Time (UTC) | الوقت (UTC) | Время (UTC) |
| `audit.actor` | tr, en, ar, ru | Kullanıcı | User | المستخدم | Пользователь |
| `audit.action` | tr, en, ar, ru | İşlem | Action | الإجراء | Действие |
| `audit.target` | tr, en, ar, ru | Hedef | Target | الهدف | Объект |
| `audit.details` | tr, en, ar, ru | Ayrıntılar | Details | التفاصيل | Детали |
| `audit.empty` | tr, en, ar, ru | Kayıt yok. | No entries. | لا توجد سجلات. | Записей нет. |
| `audit.export` | tr, en, ar, ru | CSV indir | Download CSV | تنزيل CSV | Скачать CSV |

## AI Center — no gap

`web/ai-center.js` renders through `t()` and the dictionaries already carry 31 `ai.*`
keys (`ai.role.*`, `ai.state.*`, `ai.prompt.*` and the widget chrome). The only
untranslated AI Center string is the sidebar entry `AI Center`, covered by
`nav.ai-center` in finding 3.

## Patch list for the Codex-L follow-up

Four files, in this order. Do not reorder the dictionary insert order: AR/RU blocks are
one key per line, and inserting at the end of each block keeps diffs small.

1. `web/i18n.js` — add the 4 `role.*` keys, 14 `department.*`, 14 `nav.*`, 31 `dmc.*`,
   6 `dmc.error.*` and `aria.mainMenu` to all four blocks (rows above). Hold the
   `twofa.*` / `audit.*` rows until the screens exist.
2. `web/app.js` — fix `navLabel()` (finding 1), and read the four role names from
   `t("role." + code)` in `roleNames` usage.
3. `web/dmc-panel.js` — import `t` and replace every literal in findings 5 with the
   proposed key. `errorText` maps codes to keys, so the six messages stay in one place.
4. `web/index.html` — drop the static TR text from the topbar and set it from `t()` at
   boot (`top.appearance`, `top.system`, `top.day`, `aria.mainMenu`).

## Verification for the follow-up

```bash
# 1. Key parity must stay complete after the insert
node -e 'import("./web/i18n.js").then(m=>console.log("equalKeys:",m.equalKeys(),"keys:",Object.keys(m.dictionaries.en).length))'

# 2. No new hardcoded Turkish in these four files
grep -nE '[çğıöşüÇĞİÖŞÜ]' web/app.js web/dmc-panel.js web/index.html

# 3. Sidebar renders the localized group names in all four languages
#    (reuse the #321 harness: tools/ui-shots.e2e.mjs, lang selector)
```

## Owner questions

1. `department.commercial` shows the same `agencies` route as
   `department.management`. Keep both groups (current layout) or merge them? The key
   proposal works either way.
2. `nav.finance` falls back to `Cari`, which means "current account", not "finance".
   Confirm that the operator finance screen should stay `Cari` in TR (proposal keeps it)
   or switch to `Finans` to match `department.finance`.
3. AR/RU proposals need a native review before release. Should that review happen in the
   Codex-L PR or as a separate copy review round?
