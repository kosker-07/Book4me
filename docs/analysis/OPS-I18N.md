# OPS-I18N - TR / EN / AR / RU strings for the permission, audit, finance and announcement screens

**Task:** #893 (SERHAT lane, docs only). **Branch:** `docs/ops-i18n`.
**Base:** `claude/clever-thompson-awnwcc` @ `b1ff413d`.
**Feeds:** Claude-PC #883 UI-PERM-1, #884 UI-AUDIT-1, #887 UI-FIN-ANN, #889 UI-EXPORT-1.

**Spec:** S1.2b operator staff and department permissions (line 45), B2B announcements (line 58),
collections and account statement (lines 133-136), download of reports and lists (lines 158-159),
in `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` **on PR #881**
(`docs/spec-owner-decisions-26nov` @ `4f2a78ec`). Those line numbers are correct on that branch and
wrong on base `b1ff413d`, where line 45 is still S1.3. Read the spec from #881, not from base.

**Scope:** a key table only. This PR does not touch `web/i18n.js`; Claude-PC adds the keys with the
screens. No spec file is edited here.

---

## 1. What exists today (checked at `b1ff413d`)

`web/i18n.js` has **285 keys in each of en / tr / ar / ru** and the four key sets are identical. The
families are `dmc 37, dmcContract 17, intervention 7, globalSearch 5, booking 29, nav 12, queryLog 31,
dashboard 8, ai 44, integrations 21, hotelbeds 34, hotel 4, columns 12, login 6, top 6, search 12`.

Two families named in the task do **not** exist at this base:

| family | state | consequence |
| --- | --- | --- |
| `role.*` | 0 keys | there is no role label anywhere in the dictionary; the new screens must add their own |
| `agencies.col.*` | 0 keys | agency list columns are hard-coded in `web/app.js` today |
| `ai.*` | 44 keys | real; reuse where the audit screen shows AI events |

So this table is almost entirely **new** keys. Where an existing key already covers a cell, the
status column names it so Claude-PC reuses instead of duplicating.

Existing keys worth reusing as-is (do not re-add):

- `columns.choose`, `columns.booking`, `columns.hotel`, `columns.date`, `columns.status`,
  `columns.total`, `columns.rooms`, `columns.owner`, `columns.actions`
- `queryLog.created` (timestamp), `queryLog.actor`, `queryLog.agency`, `queryLog.price`,
  `queryLog.error`, `queryLog.from`, `queryLog.to`, `queryLog.all`, `queryLog.apply`
- `dmc.approvals.approve` / `.reject` / `.approved` / `.rejected`
- `booking.amount`, `booking.balance`, `booking.date`, `booking.paymentType`, `booking.charge`,
  `booking.reversal`, `booking.history`
- `dmc.subagencies.name`, `.status`, `.active`, `.passive`, `.creditLimit`, `.noLimit`
- `globalSearch.empty` / `.loading` / `.error` as the pattern for empty and error states

---

## 2. Proposal rules

1. **Named families.** `perm.*` (users and permissions), `audit.*` (audit log), `stmt.*` (statement
   and collections), `ann.*` (announcements), `export.*` (download control). One family per screen
   group so a screen can be translated as a unit.
2. **Flat keys, no nesting.** `t()` in `web/i18n.js:1140` is a flat map read with a fallback to
   `en`; nested objects would silently fall back. Keep the dotted prefix in the key name.
3. **No interpolation helper today.** `t()` does not substitute `{n}`. Any key with a number (row
   cap, counts) needs either a caller-side replace or a new `fmt(key, vars)`; the four values below
   are written so that a plain concatenation still reads correctly.
4. **Server-formatted money stays server-formatted.** Amounts and balances arrive as strings from
   `server/`; do not re-localise them, only label them (`stmt.debit`, `stmt.credit`).
5. **Arabic** needs `dir="rtl"` on the shell (already set by `setLanguage()` at
   `web/i18n.js:1103`) and logical CSS insets; the table uses Arabic script, not transliteration.
   Latin tokens (`Excel`, `CSV`, `PDF`, `DMC`, `B2B`) stay Latin inside AR and RU strings.
6. **Russian plural.** The row-cap and count strings use the genitive plural ("строк"), which is
   correct for a fixed cap and for 5+/11-14; a live counter needs the three-form helper.

---

## 3. Key table

Legend: **NEW** = add; **reuse X** = use the existing key and add nothing.

### 3.1 Users and permissions - `perm.*` (UI-PERM-1, #883)

| area | key | TR | EN | AR | RU | status |
| --- | --- | --- | --- | --- | --- | --- |
| screen | `perm.title` | Kullanıcılar ve yetkiler | Users and permissions | المستخدمون والصلاحيات | Пользователи и права | NEW |
| departments | `perm.dept.title` | Departmanlar | Departments | الأقسام | Отделы | NEW |
| departments | `perm.dept.member` | Departman üyeliği | Department membership | عضوية القسم | Членство в отделе | NEW |
| departments | `perm.dept.none` | Bu departmana atanmış kullanıcı yok | No user is assigned to this department | لا يوجد مستخدم معيّن لهذا القسم | В этом отделе нет пользователей | NEW |
| template | `perm.template.title` | Yetki şablonu | Permission template | قالب الصلاحيات | Шаблон прав | NEW |
| actions | `perm.action.view` | Görüntüle | View | عرض | Просмотр | NEW |
| actions | `perm.action.create` | Oluştur | Create | إنشاء | Создание | NEW |
| actions | `perm.action.edit` | Düzenle | Edit | تعديل | Изменение | NEW |
| actions | `perm.action.approve` | Onayla | Approve | موافقة | Согласование | reuse `dmc.approvals.approve` |
| actions | `perm.action.export` | Dışa aktar | Export | تصدير | Экспорт | NEW |
| override | `perm.override.title` | Kişiye özel izin | Per-user override | صلاحية خاصة بالمستخدم | Индивидуальное право | NEW |
| override | `perm.override.grant` | Ek izin ver | Grant extra permission | منح صلاحية إضافية | Выдать право | NEW |
| override | `perm.override.revoke` | İzni kaldır | Remove permission | إزالة صلاحية | Снять право | NEW |
| override | `perm.override.revokeWins` | Kaldırma kazanır | Removal wins | الإزالة لها الأولوية | Снятие имеет приоритет | NEW |
| override | `perm.override.hint` | Şablonun üstüne eklenir; çakışmada kaldırma kazanır | Added on top of the template; on conflict the removal wins | تُضاف فوق القالب، وعند التعارض تكون الإزالة هي الغالبة | Право добавляется к шаблону; при конфликте побеждает снятие | NEW |
| effective | `perm.effective.hint` | Etkili izin: sözleşme, paket, anahtar, şablon ve kişiye özel iznin kesişimi | Effective permission is the intersection of contract, package, switch, template and override | الصلاحية الفعلية هي تقاطع العقد والحزمة والمفتاح والقالب والصلاحية الخاصة | Действующее право - пересечение договора, пакета, переключателя, шаблона и индивидуального права | NEW |
| audit | `perm.audit.hint` | Her yetki değişikliği audit log'a yazılır | Every permission change is written to the audit log | كل تغيير في الصلاحيات يُسجَّل في سجل التدقيق | Каждое изменение прав пишется в журнал аудита | NEW |
| saved | `perm.saved` | Yetkiler kaydedildi | Permissions saved | تم حفظ الصلاحيات | Права сохранены | NEW |
| error | `perm.error.forbidden` | Bu ekran için yetkiniz yok | You do not have permission for this screen | لا تملك صلاحية لهذه الشاشة | У вас нет доступа к этому экрану | NEW |
| error | `perm.error.foreign404` | Kayıt bulunamadı | Record not found | السجل غير موجود | Запись не найдена | NEW |

The last row is the S1.1 equivalent-404 rule: a record outside the caller's tenant answers "not
found", never "forbidden", so the message must not reveal that the record exists.

### 3.2 Audit log - `audit.*` (UI-AUDIT-1, #884)

| area | key | TR | EN | AR | RU | status |
| --- | --- | --- | --- | --- | --- | --- |
| screen | `audit.title` | Denetim kaydı | Audit log | سجل التدقيق | Журнал аудита | NEW |
| column | `audit.when` | Zaman | Time | الوقت | Время | reuse `queryLog.created` |
| column | `audit.actor` | Kullanıcı | User | المستخدم | Пользователь | reuse `queryLog.actor` |
| column | `audit.action` | Eylem | Action | الإجراء | Действие | NEW |
| column | `audit.subject` | Kayıt | Record | السجل | Объект | NEW |
| column | `audit.before` | Önce | Before | قبل | Было | NEW |
| column | `audit.after` | Sonra | After | بعد | Стало | NEW |
| filter | `audit.filter.action` | Eyleme göre | By action | حسب الإجراء | По действию | NEW |
| filter | `audit.filter.actor` | Kullanıcıya göre | By user | حسب المستخدم | По пользователю | NEW |
| filter | `audit.filter.range` | Tarih aralığı | Date range | نطاق التاريخ | Период | NEW |
| filter | `audit.filter.apply` | Uygula | Apply | تطبيق | Применить | reuse `queryLog.apply` |
| event | `audit.event.permission` | Yetki değişikliği | Permission change | تغيير صلاحية | Изменение прав | NEW |
| event | `audit.event.module` | Modül anahtarı değişikliği | Module switch change | تغيير مفتاح الوحدة | Изменение переключателя модуля | NEW |
| empty | `audit.empty` | Bu filtrede kayıt yok | No records for this filter | لا سجلات لهذا الفلتر | По этому фильтру записей нет | NEW |
| error | `audit.loadError` | Audit log yüklenemedi | Could not load the audit log | تعذّر تحميل سجل التدقيق | Не удалось загрузить журнал аудита | NEW |

The event names are written as a category label plus the server action string, not as one key per
SQL action: `GET /api/admin/audit` (`server/audit-read-routes.ts:31`) returns free-form actions such
as `booking.credit_approved`, so the screen should print the category key and the raw action beside
it, otherwise every new action needs four translations.

### 3.3 Account statement and collections - `stmt.*` (UI-FIN-ANN, #887)

| area | key | TR | EN | AR | RU | status |
| --- | --- | --- | --- | --- | --- | --- |
| screen | `stmt.title` | Cari hesap ekstresi | Account statement | كشف الحساب الجاري | Выписка по счёту | NEW |
| column | `stmt.date` | Tarih | Date | التاريخ | Дата | reuse `columns.date` |
| column | `stmt.doc` | Belge / rezervasyon | Document / booking | المستند / الحجز | Документ / бронь | NEW |
| column | `stmt.desc` | Açıklama | Description | البيان | Описание | NEW |
| column | `stmt.debit` | Borç | Debit | مدين | Дебет | NEW |
| column | `stmt.credit` | Alacak | Credit | دائن | Кредит | NEW |
| column | `stmt.balance` | Bakiye | Balance | الرصيد | Сальдо | reuse `booking.balance` |
| range | `stmt.opening` | Açılış bakiyesi | Opening balance | الرصيد الافتتاحي | Входящий остаток | NEW |
| range | `stmt.range` | Dönem | Period | الفترة | Период | NEW |
| export | `stmt.exportPdf` | PDF indir | Download PDF | تنزيل PDF | Скачать PDF | NEW |
| collections | `stmt.collect.new` | Tahsilat kaydet | Record a collection | تسجيل تحصيل | Записать поступление | NEW |
| collections | `stmt.collect.amount` | Tutar | Amount | المبلغ | Сумма | reuse `booking.amount` |
| collections | `stmt.collect.method` | Yöntem | Method | الطريقة | Способ | reuse `booking.paymentType` |
| collections | `stmt.collect.saved` | Tahsilat kaydedildi | Collection recorded | تم تسجيل التحصيل | Поступление записано | NEW |
| error | `stmt.error.immutable` | Kayıt değiştirilemez; ters kayıtla düzeltilir | A record cannot be edited; correct it with a reversal | لا يمكن تعديل السجل؛ يُصحَّح بقيد عكسي | Запись нельзя изменить; исправление - обратная проводка | NEW |
| error | `stmt.error.threshold` | Eşik üstü ödeme için owner onayı gerekir | Payments above the threshold need owner approval | المدفوعات فوق الحد تحتاج موافقة المالك | Платежи выше порога требуют одобрения владельца | NEW |

`stmt.error.immutable` is S1-106 and `stmt.error.threshold` is the S1-107 approval rule. Both are
messages the screen must show before the user retries, because the server rejects the write.

### 3.4 Announcements - `ann.*` (UI-FIN-ANN, #887)

| area | key | TR | EN | AR | RU | status |
| --- | --- | --- | --- | --- | --- | --- |
| screen | `ann.title` | Duyurular | Announcements | الإعلانات | Объявления | NEW |
| action | `ann.new` | Yeni duyuru | New announcement | إعلان جديد | Новое объявление | NEW |
| field | `ann.headline` | Başlık | Title | العنوان | Заголовок | NEW |
| field | `ann.body` | Metin | Text | النص | Текст | NEW |
| field | `ann.audience` | Hedef kitle | Audience | الجمهور | Аудитория | NEW |
| audience | `ann.audience.allDmc` | Tüm DMC'ler | All DMCs | جميع شركات DMC | Все DMC | NEW |
| audience | `ann.audience.selectedDmc` | Seçili DMC'ler | Selected DMCs | شركات DMC المحددة | Выбранные DMC | NEW |
| audience | `ann.audience.allSub` | Tüm alt acenteler | All sub-agencies | جميع الوكالات الفرعية | Все субагентства | NEW |
| audience | `ann.audience.dmcSub` | Seçili DMC'nin alt acenteleri | Sub-agencies of the selected DMC | الوكالات الفرعية لشركة DMC المحددة | Субагентства выбранной DMC | NEW |
| field | `ann.publishAt` | Yayın zamanı | Publish time | وقت النشر | Время публикации | NEW |
| field | `ann.expiresAt` | Bitiş zamanı | End time | وقت الانتهاء | Время окончания | NEW |
| field | `ann.severity` | Önem | Severity | الأهمية | Важность | NEW |
| severity | `ann.severity.info` | Bilgi | Info | معلومات | Информация | NEW |
| severity | `ann.severity.important` | Önemli | Important | مهم | Важно | NEW |
| state | `ann.read` | Okundu | Read | مقروء | Прочитано | NEW |
| state | `ann.unread` | Okunmadı | Unread | غير مقروء | Не прочитано | NEW |
| empty | `ann.empty` | Duyuru yok | No announcements | لا إعلانات | Объявлений нет | NEW |
| error | `ann.error.foreignDmc` | Yalnız kendi alt acentelerinize duyuru gönderebilirsiniz | You can only announce to your own sub-agencies | يمكنك الإعلان لوكالاتك الفرعية فقط | Вы можете отправлять объявления только своим субагентствам | NEW |

`ann.error.foreignDmc` is the S1-019 scope rule; the server must also reject the write, the message
alone is not the control.

### 3.5 Download control - `export.*` (UI-EXPORT-1, #889)

| area | key | TR | EN | AR | RU | status |
| --- | --- | --- | --- | --- | --- | --- |
| action | `export.button` | İndir | Download | تنزيل | Скачать | NEW |
| format | `export.excel` | Excel | Excel | Excel | Excel | NEW |
| format | `export.csv` | CSV | CSV | CSV | CSV | NEW |
| format | `export.pdf` | PDF | PDF | PDF | PDF | NEW |
| scope | `export.sameFilters` | Ekrandaki filtreyle aynı satırlar | Same rows as the screen filter | نفس صفوف فلتر الشاشة | Те же строки, что и фильтр на экране | NEW |
| limit | `export.rowCap` | En fazla 50.000 satır indirilebilir | Up to 50,000 rows can be downloaded | يمكن تنزيل 50,000 صف كحد أقصى | Можно скачать не более 50 000 строк | NEW |
| limit | `export.truncated` | Satır sınırı aşıldı; filtreyi daraltın | Row limit reached; narrow the filter | تم بلوغ حد الصفوف؛ ضيّق الفلتر | Достигнут лимит строк; сузьте фильтр | NEW |
| state | `export.preparing` | Dosya hazırlanıyor | Preparing the file | يجري تجهيز الملف | Файл готовится | NEW |
| state | `export.done` | Dosya indirildi | File downloaded | تم تنزيل الملف | Файл скачан | NEW |
| error | `export.denied` | İndirme yetkiniz yok | You are not allowed to download | لا تملك صلاحية التنزيل | У вас нет права на скачивание | NEW |
| error | `export.failed` | İndirme başarısız | Download failed | فشل التنزيل | Ошибка скачивания | NEW |

The 50,000 cap is not in the spec text; S1-116 only fixes the masking rule. Treat the number as a
placeholder for Claude-PC to confirm with the owner before it goes into a key. The masking rule is
behaviour, not copy: no foreign tenant row, hidden identity, net price or margin appears in the file
(`export.sameFilters` is the only copy the user sees).

---

## 4. Spec and test map

| spec | ID | what the screen must show | test on base |
| --- | --- | --- | --- |
| S1.2b line 45 | S1-014 | department membership drives menu and API | none at base (Claude-PC #883) |
| S1.2b line 45 | S1-016 | template + override, removal wins | `server/permissions.ts` unit level only |
| S1.2b line 45 | S1-017 | permission change lands in audit log | `tests/server/f6-audit.integration.test.ts` |
| S1.2b line 45 | S1-018 | unauthorised API call rejected, foreign 404 | `tests/server/tenant-404-sweep*` |
| S1.2b line 58 | S1-019 | announcement visible to audience only, read state | none at base (#887) |
| S1.11 lines 133-136 | S1-104..S1-107 | collections, immutability, reversal, threshold | none at base (#887) |
| S1.11 lines 133-136 | S1-108..S1-109 | statement matches ledger, scope, PDF/CSV | none at base (#887) |
| S1.11 lines 158-159 | S1-115..S1-117 | download on every list, same filters, masking | none at base (#889) |

Line numbers are from PR #881; on base `b1ff413d` the same clauses sit at other lines because the
26 Nov owner decisions are appended there. Do not cite base line numbers for these clauses.

---

## 5. Open points for Claude-PC

1. `role.*` and `agencies.col.*` do not exist (section 1). Either add the two families with the new
   screens or fold them into `perm.*`; this table assumes `perm.*` only.
2. `t()` has no interpolation. The row cap and any live counter need `fmt(key, vars)`; until then the
   two limit strings must be plain sentences, which is how they are written above.
3. Russian needs the three plural forms for a live count. The proposed strings avoid a live count
   where possible; a counter would need the helper from point 2 as well.
4. The 50,000 row cap (section 3.5) has no spec line. Confirm the number or drop `export.rowCap`.
