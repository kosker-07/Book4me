# ATLAS-FILE-I18N — TR / EN / AR / RU strings for the ATLAS report download card

Task: #1153 (SERHAT). Input for **#1122** (Claude-PC, report download card) and **#1121** (Jarvis-G,
ATLAS-EXPORT-1). Spec: **S1-118 / S1-119** (ATLAS gives a report as PDF or Excel, only to the asking user,
inside that user's permission and tenant) plus S1-115..117 (export layer). Cases: **#1136 ATLAS-EXPORT-CASES**.

- Base branch `claude/clever-thompson-awnwcc` at `a924b722`; `web/i18n.js` has **323 keys per language**
  (en L3, tr L301, ar L599, ru L924), read with a module import, not grep.
- Docs only. No `web/`, no spec file. Visible agent name is **ATLAS** (the `4` prefix is render-time only).

## 0. What shape the card has today, and what does not exist yet

`POST /api/ai/assistant/ask` (`server/ai/owner-routes.ts:6`) answers `{runId, status, answer, error?}`.
There is no attachment field and no download token, so the card is a **proposal**: it describes the file
reference #1121 will return (report name, filter summary, format, row count, created at) plus a signed link
that expires. Do not add a key that promises something the server cannot send.

Three facts drive the wording, all from #1121 and #1136:

1. The link is short-lived (the brief says 15 min) and only the asking user may open it.
2. Refusal is a **reason code**, not a generic error: no permission, foreign tenant, empty result. The exact
   code names are not posted on #1121 yet, so the card prints them as `{x}` and this doc does not invent them.
3. Masking of seller columns is **not on base** (`server/masking.ts` lives on PR #469, still open). The card
   must not say "masked" anywhere; it says "prepared with your permissions", which is true today.

## 1. Terms

| Concept | TR | EN | AR | RU | Note |
| --- | --- | --- | --- | --- | --- |
| The file ATLAS produces | Rapor dosyası | Report file | ملف التقرير | Файл отчёта | Never "ek" (attachment) until the chat renders a real attachment. |
| Format | Format | Format | التنسيق | Формат | PDF and Excel are proper nouns, kept as `PDF` / `Excel`. |
| Filter summary | Filtre özeti | Filter summary | ملخص عوامل التصفية | Сводка фильтров | The line that tells the owner what the file contains. |
| Row count | Satır sayısı | Row count | عدد الصفوف | Число строк | Not "kayıt" alone: the file has rows. |
| Signed link | Bağlantı | Link | الرابط | Ссылка | "imzalı bağlantı" is internal wording; the UI says "bağlantı". |
| Expired | Süresi doldu | Expired | انتهت صلاحيته | Срок истёк | Always with the number of minutes, never bare. |

Internal names (keys, fields, audit events) stay English; only the four display values are localised (S1.1).

## 2. Namespace

New family `atlasFile.*`; nothing under that prefix exists at `a924b722` (`grep -c '"atlas' web/i18n.js` = 0).

- `atlasFile.card.*` — title, provenance, created-at, row count.
- `atlasFile.format.*` — the two format labels and the file name line.
- `atlasFile.act.*` — download, copy link, retry.
- `atlasFile.state.*` — generating, ready, expired.
- `atlasFile.err.*` — the four refusal/failure states and the reason-code line.
- `atlasFile.ask.*` — the "which format?" question the agent asks when the user names none.
- `atlasFile.note.*` — the three honesty lines (only you, expiry, audit).

Placeholders: `{x}` (report name, filter summary or reason code), `{count}` (rows, minutes). `t()` at
`web/i18n.js:1292` is a flat map with no interpolation helper, so the caller substitutes; a card that prints
`{count}` on screen is a defect.

## 3. Table A — the card shell

| Key | TR | EN | AR | RU | Where / note |
| --- | --- | --- | --- | --- | --- |
| `atlasFile.card.title` | ATLAS rapor dosyası | ATLAS report file | ملف تقرير ATLAS | Файл отчёта ATLAS | Card title in the chat and in the download drawer. |
| `atlasFile.card.by` | ATLAS tarafından hazırlandı | Prepared by ATLAS | أعدّه ATLAS | Подготовлено ATLAS | Provenance line; the same wording appears in the audit-friendly footer. |
| `atlasFile.card.created` | Oluşturulma: {x} | Created: {x} | تاريخ الإنشاء: {x} | Создан: {x} | `{x}` is formatted by the caller, never by `i18n.js`. |
| `atlasFile.card.rows` | {count} satır | {count} rows | {count} صف | {count} строк | Row count from the export layer response. |
| `atlasFile.card.range` | Dönem: {x} | Period: {x} | الفترة: {x} | Период: {x} | Second half of the filter summary when a date range is used. |
| `atlasFile.card.filters` | Filtre: {x} | Filters: {x} | عوامل التصفية: {x} | Фильтры: {x} | `{x}` is the human filter summary from #1121, not a JSON dump. |

## 4. Table B — format, file name and actions

| Key | TR | EN | AR | RU | Where / note |
| --- | --- | --- | --- | --- | --- |
| `atlasFile.format.pdf` | PDF | PDF | PDF | PDF | Brand-token style exception: identical in all four. |
| `atlasFile.format.xlsx` | Excel (XLSX) | Excel (XLSX) | Excel (XLSX) | Excel (XLSX) | The extension stays Latin; "Excel" alone is ambiguous about the format. |
| `atlasFile.format.fileName` | Dosya adı: {x} | File name: {x} | اسم الملف: {x} | Имя файла: {x} | Shown under the title so a downloaded file can be matched to the card. |
| `atlasFile.act.download` | İndir | Download | تنزيل | Скачать | Primary button. `dashboard.csv` already says "Download CSV"; this one is format-neutral, so it is a new key. |
| `atlasFile.act.open` | Aç | Open | فتح | Открыть | Second button in the download drawer, browser-dependent. |
| `atlasFile.act.copyLink` | Bağlantıyı kopyala | Copy link | نسخ الرابط | Копировать ссылку | Needed because the owner often forwards the ask to a colleague (the link then fails for them; see `note.onlyYou`). |
| `atlasFile.act.copied` | Bağlantı kopyalandı | Link copied | تم نسخ الرابط | Ссылка скопирована | Toast; short, because the action is small. |
| `atlasFile.act.retry` | Tekrar dene | Try again | إعادة المحاولة | Повторить | Only after `err.generic`, not after a refusal (retrying a refusal is a loop). |

## 5. Table C — states and refusals

| Key | TR | EN | AR | RU | Where / note |
| --- | --- | --- | --- | --- | --- |
| `atlasFile.state.generating` | Rapor hazırlanıyor… | Preparing the report… | يجري إعداد التقرير… | Готовим отчёт… | While the export layer runs; no spinner-only card, this line is the status. |
| `atlasFile.state.ready` | Dosya hazır | The file is ready | الملف جاهز | Файл готов | Chip that becomes `state.expired` after the link dies. |
| `atlasFile.state.expired` | Bağlantının süresi doldu ({count} dk). Yeniden isteyin. | The link expired ({count} min). Ask again. | انتهت صلاحية الرابط ({count} دقيقة). اطلبه مرة أخرى. | Срок ссылки истёк ({count} мин). Запросите снова. | `{count}` = the real TTL from #1121, never a hard-coded 15 written here. |
| `atlasFile.err.noPermission` | Bu raporu indirme yetkiniz yok. | You do not have permission to download this report. | لا تملك صلاحية تنزيل هذا التقرير. | У вас нет прав на скачивание этого отчёта. | S1-119 refusal; the card must not show row count or file name in this state. |
| `atlasFile.err.foreignTenant` | Bu kayıt başka bir acenteye ait; dosya verilmedi. | This record belongs to another agency; no file was produced. | هذا السجل يخص وكالة أخرى؛ لم يُنتج أي ملف. | Эта запись относится к другому агентству; файл не создан. | S1-119 foreign tenant. Wording states what happened, not why in internal terms. |
| `atlasFile.err.empty` | Bu filtrelerle kayıt yok; boş dosya oluşturulmadı. | No rows for these filters; no empty file was created. | لا توجد سجلات بهذه العوامل؛ لم يُنشأ ملف فارغ. | По этим фильтрам нет строк; пустой файл не создавался. | #1121 point 3: empty report says so. Message, not a zero-row file. |
| `atlasFile.err.generic` | Rapor oluşturulamadı. Tekrar deneyin. | The report could not be produced. Try again. | تعذر إنشاء التقرير. أعد المحاولة. | Не удалось подготовить отчёт. Повторите. | Export-layer failure; pairs with `act.retry`. |
| `atlasFile.err.reasonCode` | Kod: {x} | Code: {x} | الرمز: {x} | Код: {x} | Placeholder until #1121 posts the final reason-code list; do not pre-pick names. |

## 6. Table D — the "which format?" question and the honesty notes

| Key | TR | EN | AR | RU | Where / note |
| --- | --- | --- | --- | --- | --- |
| `atlasFile.ask.title` | Hangi formatta hazırlayayım? | Which format should I prepare? | بأي تنسيق أُعِدّه؟ | В каком формате подготовить? | Asked only when the user names no format (#1121 point 4). |
| `atlasFile.ask.pdf` | PDF | PDF | PDF | PDF | Answer chip; the agent sends the choice, the card shows the result. |
| `atlasFile.ask.xlsx` | Excel | Excel | Excel | Excel | Same. |
| `atlasFile.ask.cancel` | Vazgeç | Cancel | إلغاء | Отмена | Leaves the conversation with no file; must not read as an error. |
| `atlasFile.note.onlyYou` | Bu bağlantıyı yalnız siz açabilirsiniz. | Only you can open this link. | أنت وحدك من يمكنه فتح هذا الرابط. | Ссылку можете открыть только вы. | S1-119 "other user cannot open the link". Say it before the copy button, not after. |
| `atlasFile.note.expiry` | Bağlantı {count} dakika geçerli. | The link is valid for {count} minutes. | الرابط صالح لمدة {count} دقيقة. | Ссылка действительна {count} минут. | RU needs the genitive plural rule: 1 минуту / 2-4 минуты / 5+ минут. If the TTL is fixed at 15, ship "15 минут". |
| `atlasFile.note.audit` | İndirme denetim kaydına yazılır. | The download is written to the audit log. | يُسجَّل التنزيل في سجل التدقيق. | Скачивание записывается в журнал аудита. | S1-118 parity with a screen download (`export.downloaded`). Plain statement, no key name on screen. |

## 7. Reuse, and what deliberately is not a key

| Existing key | Value | Where |
| --- | --- | --- |
| `ai.close` | Close | Close button of the download drawer. |
| `nav.reports` | Reports | Breadcrumb when the card is opened from the Reports screen. |

Not a key, on purpose:

- **Masking.** No "masked" string, because masking is not on base (PR #469). A "masked" label today would be
  a false claim on a screen the owner will show to an agency.
- **Column headers.** The file's columns belong to the export layer (#920), not to the chat card. Duplicating
  `columns.*` here would create a second source of truth for the same table.
- **Audit event names** (`export.downloaded`) stay internal; `note.audit` is the only user-facing sentence.

## 8. Counts and verification

- New keys: **29** across tables A-D: card shell 6 (§3), format + actions 8 (§4), states and refusals 8 (§5),
  question + notes 7 (§6). Counted with a row parser, not by eye:
  `grep -c '^| \`atlasFile\.' docs/analysis/ATLAS_FILE_I18N.md`.
- Dictionary after the family lands: 323 + (new keys) per language.
- Checks run before the PR: every row 6 cells, AR cell has Arabic script, RU cell has Cyrillic (only the
  `format.pdf` / `format.xlsx` / `ask.pdf` / `ask.xlsx` rows are Latin by design), no duplicate key,
  `ai.close` and `nav.reports` present in all four blocks.

## 9. Test / case map

| Test or case | Strings it needs | Status at base |
| --- | --- | --- |
| `S1-118` parity with a screen download | `card.title`, `card.rows`, `card.filters`, `format.*`, `act.download`, `note.audit` | tests on #1121 branch, none on base |
| `S1-119` no permission | `err.noPermission`, `err.reasonCode` | same |
| `S1-119` foreign tenant | `err.foreignTenant`, `err.reasonCode` | same |
| `S1-119` other user / expired link | `state.expired`, `note.onlyYou`, `note.expiry` | same |
| #1136 AE-01..AE-12 cases | the whole table above, per format | doc only, PR #1139 |
| "no format named" (#1121 pt 4) | `ask.title`, `ask.pdf`, `ask.xlsx`, `ask.cancel` | prompt text, not code, per the brief |
