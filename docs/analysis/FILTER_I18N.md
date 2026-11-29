# FILTER-I18N - the shared list/report filter panel in TR/EN/AR/RU

Task #1290. Scope: the strings the shared filter panel shows, in four languages, plus the strings its
five call sites add around it. Non-code audit: no change to `web/` or `server/`.

Measured on PR #1284 (`ui/claude-pc-listfilter`) at `a82a78af`, which is 21 files over its own base
`7583d156`. Repo base at measurement time: `88ab760f`. Every line number in this doc is at `a82a78af`.

Method: import the dictionary from that head with node and read keys/values directly (not grep), then
read the panel module and the four caller diffs line by line. Reproduction commands are in section 10.

## 1. What ships today

| Item | Value at `a82a78af` |
| --- | --- |
| Dictionary size | 1677 keys per language, en/tr/ar/ru key sets identical (base `7583d156`: 1644) |
| New keys in the PR | 33 `lf.*` keys x 4 languages = +132 lines in `web/i18n.js` |
| Panel module | `web/list-filter.js` (189 lines), 17 `t()` calls, 1 literal (`"x"` glyph on the delete button) |
| Missing keys for the panel itself | 0 - all 17 keys the module asks for exist in all four languages |
| Placeholder parity | 33/33 keys carry the same `{n}` / `{total}` / `{name}` tokens in all four languages |
| Arabic / Cyrillic coverage | 33/33 AR values have Arabic script, 33/33 RU values have Cyrillic |
| Unkeyed strings around the panel | 24 distinct Turkish strings (11 contract-import, 6 reports, 7 status map) + 1 unkeyed `No` + 5 machine codes (finance kinds) - section 4 |

So the panel module is translated. The failures are in the code around it: five screens hand it Turkish
labels and Turkish CSV headers, and two dropdowns are labelled from a Turkish constant map.

## 2. Shipped keys, all four languages

Status column: `used` = the module reads it; the caller column names where the screen supplies it.

| key | EN | TR | AR | RU | status |
| --- | --- | --- | --- | --- | --- |
| `lf.title` | Filters | Filtreler | عوامل التصفية | Фильтры | used, panel heading + aria-label |
| `lf.text` | Search text | Metin ara | بحث نصي | Текст | used, free-text group |
| `lf.date` | Date | Tarih | التاريخ | Дата | used, date group legend |
| `lf.dateType` | Date type | Tarih türü | نوع التاريخ | Тип даты | used, only when a screen has 2+ date types |
| `lf.from` | From | Başlangıç | من | С | used, range start |
| `lf.to` | To | Bitiş | إلى | По | used, range end |
| `lf.fields` | Fields | Alanlar | الحقول | Поля | used, field group legend |
| `lf.any` | Any | Hepsi | الكل | Любое | used, empty option of every select |
| `lf.serverMissing` | server filter missing | sunucu filtresi eksik | مرشح الخادم غير متوفر | серверный фильтр отсутствует | used, note under a disabled field |
| `lf.saved` | Saved filters | Kayıtlı filtreler | المرشحات المحفوظة | Сохранённые фильтры | used |
| `lf.saveName` | Name | Ad | الاسم | Название | used, saved-filter name input |
| `lf.save` | Save this filter | Bu filtreyi kaydet | حفظ هذا المرشح | Сохранить фильтр | used |
| `lf.delete` | Delete saved filter {name} | {name} kayıtlı filtresini sil | حذف المرشح المحفوظ {name} | Удалить сохранённый фильтр {name} | used, aria-label |
| `lf.clear` | Clear all | Hepsini temizle | مسح الكل | Сбросить всё | used |
| `lf.download` | Download filtered rows | Filtrelenen satırları indir | تنزيل الصفوف المصفاة | Скачать отфильтрованные строки | used, CSV button |
| `lf.count` | {n} of {total} rows | {total} satırın {n} tanesi | {n} من {total} صف | {n} из {total} строк | used, live result line |
| `lf.overLimit` | More than {n} rows: filtering needs the server; this list is not filtered here. | {n} satırdan fazla: filtreleme sunucuda yapılmalı; bu liste burada filtrelenmiyor. | أكثر من {n} صف: يلزم التصفية على الخادم؛ هذه القائمة غير مصفاة هنا. | Больше {n} строк: фильтрация должна идти на сервере; здесь список не фильтруется. | used, over-500 note |
| `lf.checkIn` | Check-in | Giriş | الوصول | Заезд | used, booking date type |
| `lf.checkOut` | Check-out | Çıkış | المغادرة | Выезд | used, booking date type |
| `lf.booked` | Booking date | Rezervasyon tarihi | تاريخ الحجز | Дата брони | used, booking date type |
| `lf.hotel` | Hotel | Otel | الفندق | Отель | used, hotels/imports/reports |
| `lf.agency` | Agency (seller or buyer) | Acente (satıcı veya alıcı) | الوكالة (البائع أو المشتري) | Агентство (продавец или покупатель) | used, bookings/reports |
| `lf.region` | Region | Bölge | المنطقة | Регион | used, hotels text field |
| `lf.stars` | Stars | Yıldız | النجوم | Звёзды | used, hotels, serverMissing |
| `lf.saleTarget` | Open-for-sale target | Satışa açık hedef | هدف البيع المفتوح | Цель открытой продажи | used, hotels, serverMissing |
| `lf.contractValid` | Contract validity | Sözleşme geçerliliği | صلاحية العقد | Срок договора | used, hotels, serverMissing |
| `lf.stopSale` | Stop-sale active | Aktif stop-sale | إيقاف البيع نشط | Стоп-сейл активен | used, hotels, serverMissing |
| `lf.supplier` | Supplier | Tedarikçi | المورّد | Поставщик | used, bookings, serverMissing |
| `lf.payment` | Payment state | Ödeme durumu | حالة الدفع | Статус оплаты | used, bookings, serverMissing |
| `lf.exceptions` | Exception count | İstisna sayısı | عدد الاستثناءات | Число исключений | used, imports, serverMissing |
| `lf.movementType` | Movement type | Hareket türü | نوع الحركة | Тип движения | used, finance select label |
| `lf.currency` | Currency | Para birimi | العملة | Валюта | used, reports text field |
| `lf.productType` | Product type | Ürün türü | نوع المنتج | Тип продукта | used, reports, serverMissing |

Reuse keys the panel also reads, all present before this PR: `l10n.status`, `l10n.date`,
`columns.hotel`, `columns.booking`, `columns.date`, `columns.status`, `columns.total`, `columns.owner`,
`columns.location`, `columns.rooms`, `columns.ratePlans`, `fin.party`, `fin.currency`, `fin.date`,
`fin.booking`, `fin.description`, `fin.debit`, `fin.credit` (18 keys, verified present in all four
languages).

## 3. Eleven new keys duplicate keys that already exist

These 11 `lf.*` keys are byte-identical in all four languages to a key already in the dictionary. They
could be reuse instead of new, which keeps 11 fewer rows in sync and makes the panel follow any later
wording change on the sharing key.

| new key | identical to (all four languages) |
| --- | --- |
| `lf.title` | `hs.f.title`, `hs.f.open` |
| `lf.date` | `columns.date`, `l10n.date`, `fin.date`, `booking.date`, `dash.colDate`, `stmt.col.date`, `tops.date`, `trf.load.col.date`, `trf.search.date` |
| `lf.from` | `queryLog.from`, `audit.from`, `stmt.from`, `aip.from`, `tour.from`, `inv.from`, `fin.from` |
| `lf.to` | `queryLog.to`, `audit.to`, `stmt.to`, `aip.to`, `tour.to`, `fin.to` |
| `lf.clear` | `hs.f.clear` |
| `lf.hotel` | `columns.hotel`, `tops.hotel`, `dmc.approvals.hotel` |
| `lf.currency` | `fin.currency`, `stmt.currency`, `tour.currency`, `mp.col.currency` |
| `lf.stars` | `l10n.stars`, `hs.f.star` |
| `lf.region` | `tops.region`, `tops.col.region`, `tour.col.region` |
| `lf.supplier` | `tops.supplier` |
| `lf.productType` | `hs.tab.aria` |

Near-duplicates, where EN and TR agree but AR (and sometimes RU) differs. Not defects, but they are the
same concept translated twice, so one of the two will drift:

| new key | existing key | AR on the existing key | AR on `lf.*` |
| --- | --- | --- | --- |
| `lf.hotel` | `dmc.contract.Hotel`, `hs.unknownHotel` | فندق | الفندق (with article) |
| `lf.checkIn` | `queryLog.checkIn` | تسجيل الوصول (registration) | الوصول (arrival) |
| `lf.checkOut` | `queryLog.checkOut` | تسجيل المغادرة | المغادرة |
| `lf.saveName` | `tops.col.name` | الاسم | الاسم |

`lf.checkIn` / `lf.checkOut` are the interesting pair: the panel uses the short hotel wording
(arrival/departure), the query log uses the registration wording. Both are correct for their screen, so
keep them separate; just do not "fix" one into the other later without checking both screens.

## 4. Strings the panel shows but no key exists for

24 distinct Turkish strings and 5 machine codes reach the screen without a key. Nine of them can reuse an
existing key; the other sixteen need a new one.

### 4.1 Reuse instead of new (9 strings already have a key)

| string today | screen | reuse key | note |
| --- | --- | --- | --- |
| Otel | contract-import `:42` head, reports `:44` head | `lf.hotel` | identical in four languages |
| Bölge | contract-import `:42` head | `lf.region` | |
| Para | contract-import `:42` head | `lf.currency` | |
| Oda | contract-import `:42` head | `columns.rooms` | key says "Rooms"/"Odalar"; header wants the singular, so either accept the plural or add `lf.room` |
| Giriş | reports `:44` head, CSV `:25` | `lf.checkIn` | |
| Çıkış | reports `:44` head, CSV `:25` | `lf.checkOut` | |
| Tutar | reports `:44` head, CSV `:25` | `columns.total` | |
| Taslak / Bekliyor / Onaylandı / Reddedildi / İptal edildi / Aktif / Pasif | `statusTR` at `web/app.js:2739` | `booking.status.draft`, `.pending`, `.approved`, `.rejected`, `.cancelled`, `status.active`, `status.passive` | 7 values, 7 existing keys, plus `booking.status.awaiting_credit_approval` which `statusTR` lacks |

### 4.2 Sixteen new keys

| # | where | string today | proposed key | EN | TR | AR | RU |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `web/contract-import.js:107` filter option | Kaydedildi | `lf.import.saved` | Saved | Kaydedildi | تم الحفظ | Сохранено |
| 2 | `web/contract-import.js:107` filter option | Önizleme | `lf.import.preview` | Preview | Önizleme | معاينة | Предпросмотр |
| 3 | `web/contract-import.js:99` table + CSV header | Dosya | `lf.import.file` | File | Dosya | الملف | Файл |
| 4 | `web/contract-import.js:99` table + CSV header | Sonuç | `lf.import.result` | Result | Sonuç | النتيجة | Результат |
| 5 | `web/contract-import.js:80` CSV cell | `hotels.length + ' otel'` | `lf.import.hotels` | {n} hotels | {n} otel | {n} فندق | {n} отелей |
| 6 | `web/contract-import.js:42` preview head | Konsept | `lf.concept` | Concept | Konsept | المفهوم | Концепция |
| 7 | `web/contract-import.js:42` preview head | Gece | `lf.nights` | Nights | Gece | ليالٍ | Ночей |
| 8 | `web/contract-import.js:42` preview head | Uyarılar | `lf.warnings` | Warnings | Uyarılar | تحذيرات | Предупреждения |
| 9 | `web/reports.js:25` CSV header | No | `lf.report.no` | No | No | رقم | № |
| 10 | `web/reports.js:25` CSV header | Satıcı | `lf.report.seller` | Seller | Satıcı | البائع | Продавец |
| 11 | `web/reports.js:25` CSV header | Alıcı | `lf.report.buyer` | Buyer | Alıcı | المشتري | Покупатель |
| 12 | `web/finance.js` movement-type options | `booking` (machine code) | `fin.kind.booking` | Booking | Rezervasyon | حجز | Бронирование |
| 13 | `web/finance.js` movement-type options | `reversal` (machine code) | `fin.kind.reversal` | Reversal | Ters kayıt | قيد عكسي | Сторно |
| 14 | `web/finance.js` movement-type options | `payment_in` (machine code) | `fin.kind.payment_in` | Payment in | Tahsilat | دفعة واردة | Поступление |
| 15 | `web/finance.js` movement-type options | `payment_out` (machine code) | `fin.kind.payment_out` | Payment out | Ödeme | دفعة صادرة | Списание |
| 16 | `web/finance.js` movement-type options | `refund` (machine code) | `fin.kind.refund` | Refund | İade | استرداد | Возврат |

Sixteen keys x 4 languages = 64 values. `lf.nights` is a bare header, so `hs.nightsN` ("{n} nights") does
not fit; the number lives in its own table cell.

Ledger `kind` values today come from `ledger_entries.kind`, whose CHECK constraint is
`('booking','reversal')` (`server/migrations/050_finance_ledger.sql:18`); `refund` is already used in
`tests/e2e/list-filter-finance.e2e.mjs:35`, so a fifth value can appear. Use
`dictionaries[lang]["fin.kind." + kind] ?? kind` so an unknown kind falls back to the machine code
instead of printing `fin.kind.undefined`.

## 5. Findings

| # | severity | finding | evidence |
| --- | --- | --- | --- |
| F1 | High | Status dropdown and status CSV column print hard-coded Turkish in EN/AR/RU. Both lists label options from the Turkish `statusTR` map, which also lacks `awaiting_credit_approval` (prints raw) and hotel `passive` | `web/app.js:2739` (`const statusTR`), `:1274` (booking options), `:1289` (booking CSV), `:2956` (hotel options) |
| F2 | High | Contract-import screen leaks Turkish in the panel options, the history table (head + cells), the preview card and the preview table head: 11 distinct words (`Kaydedildi`, `Önizleme`, `Dosya`, `Sonuç`, `otel` as both a suffix and a column head, `Bölge`, `Konsept`, `Para`, `Oda`, `Gece`, `Uyarılar`) | `web/contract-import.js:42`, `:80`, `:82`, `:83`, `:99`, `:103`, `:107` |
| F3 | Medium | Reports screen mixes keys and literals: the CSV header is fully Turkish while the on-screen table head mixes `t("l10n.status")` with `Giriş`, `Çıkış`, `Otel`, `Satıcı`, `Alıcı`, `Tutar`. A user in EN downloads a Turkish file | `web/reports.js:25` (CSV), `:44` (table head) |
| F4 | Medium | Movement-type options are raw enum codes, so every language shows `payment_in`, `reversal`, `refund` | `web/finance.js` (`const kinds=[...].map(v=>[v,v])`) |
| F5 | Medium | 11 of the 33 new keys duplicate an existing key exactly (section 3); the dictionary grows 1644 -> 1677 where 1666 would do | measured above |
| F6 | Low | `lf.any` means "any" in EN (`Any`) and RU (`Любое`) but "all" in TR (`Hepsi`) and AR (`الكل`). The option clears one filter, so both readings are usable; pick one so the four screens say the same thing | dictionary values |
| F7 | Medium | Arabic keeps the singular noun for every count: `{n} من {total} صف` and `أكثر من {n} صف`. Arabic needs the plural form (صفوف / صفًا) above two, and the flat dictionary has no plural support | `lf.count`, `lf.overLimit` AR values |
| F8 | Low | Russian `{n} из {total} строк` and English `{n} of {total} rows` are wrong for a total of 1 (`1 из 1 строки`, `1 of 1 row`). Same root cause as F7: no plural forms | `lf.count` |
| F9 | Low | `lf.serverMissing` is lowercase in EN/TR/RU while every sibling label starts uppercase. It is a note, so this is style, not a bug, but it reads as a system token | `lf.serverMissing` |
| F10 | Low | The saved-filter delete label puts a user-supplied name inside an AR/RU sentence. A Latin name reorders under bidi, so the screen reader may read the name backwards | `web/list-filter.js:146` |
| F11 | Low | The result line is `aria-live="polite"` and updates on every keystroke, so a screen reader announces the count and the sentence fragment on each character typed | `web/list-filter.js:159`, `:183` |
| F12 | Low | `<input type="date">` renders in the browser locale, not the app language, so a TR user on an en-US browser sees mm/dd/yyyy inside a Turkish panel. No app-side control short of a custom picker | `web/list-filter.js:112` |

Positive results worth keeping:

- The panel module itself is 100% `t()`: 17 calls, one literal (`"x"` on the delete button), no Turkish.
- `web/styles.css` additions use logical properties only (`text-align:start`, grid template, `gap`), so
  the panel mirrors correctly under `dir=rtl` and no `left`/`right` rule needs a twin.
- Placeholder tokens match across all four languages, so no interpolation can silently drop.
- `lf.delete` and `lf.count` replace their tokens by hand (`.replace("{name}", ...)`), which works, but a
  future translation that repeats a token would only get the first one replaced (see section 7).

## 6. RTL and bidi notes

1. The panel is mirrored by the grid, so no change is needed there. What is not mirrored: the `"x"`
   glyph on the saved-filter delete button. It is fine on both sides, but the button carries no
   `aria-label` when `lf.delete` fails to load, so keep the label path intact.
2. `lf.count` in Arabic starts with a Latin digit sequence. Inside an RTL paragraph a leading number
   renders at the right edge, which is correct, but the `{n} من {total}` order reads "n of total" left to
   right inside an RTL line. Wrap the digits (or the whole line) in an isolate: `\u2066...\u2069`, or set
   `dir="auto"` on the `p.lf-count`.
3. Dates in the URL state and in the CSV are ISO (`YYYY-MM-DD`), while the panel shows the browser's own
   date input format. That is acceptable and should stay ISO in the CSV; do not localise the CSV date
   column, or the file stops being machine-readable.
4. The saved-filter name is user text. Apply `\u2068...\u2069` (first-strong isolate) around `{name}` in
   `lf.delete`, or set `dir="auto"` on the delete button, so a Latin name does not reorder the sentence.
5. The reports table head is `dir`-safe but the currency cell appends a Latin code (`EUR`) after the
   number; inside an RTL cell put the code in a `<span dir="ltr">` if the tables ever mirror badly.

## 7. Interpolation and plural support

`t(key, locale = language)` is a flat dictionary read: `dictionaries[locale]?.[key] ?? dictionaries[en]?.[key] ?? key`.
There is no `fmt()` helper, so every caller replaces tokens itself:

- `web/list-filter.js:181`, `:183` - `.replace("{n}", ...)` and `.replace("{total}", ...)`
- `web/list-filter.js:146` - `.replace("{name}", s.name)`

Consequences for this panel:

1. A key that repeats a token only gets the first replacement. No current value repeats one, so this is a
   trap for future translators, not a live bug.
2. There is no plural form, so AR (section 5 F7) and the totals of 1 in EN/RU (F8) cannot be fixed with
   text alone. The minimal fix is a `fmt(key, vars)` that picks `key.one` / `key.other` when present; the
   panel then passes `{n, total}` and each language gets its own forms. That is a `web/i18n.js` change,
   outside this lane, so it is recorded as a proposal only.
3. Missing key -> English fallback -> then the raw key string. All 33 keys ship with the panel, so no
   fallback triggers today; a stale cached bundle is the only way to see `lf.hotel` on screen.

## 8. Test coverage of the four languages

| Area | What exists at `a82a78af` | Gap |
| --- | --- | --- |
| Panel behaviour | 6 e2e files (`tests/e2e/list-filter*.e2e.mjs`, 310 lines) cover filtering, URL state, CSV, saved filters, serverMissing notes | every assertion is EN-only; `list-filter.e2e.mjs:46` asserts `"4 of 4 rows"`, so the suite cannot run under TR/AR/RU |
| Dictionary parity | `equalKeys()` in `web/i18n.js` is used by `tests/e2e/ai-center-grid.e2e.mjs` | that file is not in any workflow's run list, so key drift would not fail CI |
| Placeholder parity | none | nothing fails if a translator drops `{total}` |
| Turkish leftovers | `tests/i18n-leftover.js` drives the legacy `dist/index.html` bundle | not wired to any script or workflow |
| Mixed scripts | none | no check that AR values contain Arabic or RU values Cyrillic |

Recommended, lowest cost first: one e2e run of `list-filter.reports.e2e.mjs` under `/app/?lang=ar`
asserting `dir=rtl` and the AR count line; a placeholder-parity assertion inside the existing
`ai-center-grid.e2e.mjs` `equalKeys()` block.

## 9. Suggested order of fixes

1. F1: replace `statusTR` in the two list screens with `booking.status.<status>` and
   `status.active|passive`, falling back to the raw code. Zero new keys, fixes bookings + hotels + their
   CSVs in one change.
2. F3: reports CSV and table head reuse `lf.hotel`, `lf.checkIn`, `lf.checkOut`, `columns.total`, plus 3
   new keys (`lf.report.no|seller|buyer`).
3. F2: contract-import, 8 new keys (4 import + 3 preview head + the `" otel"` template), reusing
   `lf.hotel|region|currency` and `columns.rooms` for the rest.
4. F4: finance, 5 `fin.kind.*` keys with a raw-code fallback.
5. F5: fold the 11 duplicates into reuse before the panel wording spreads to more screens.
6. F7/F8 via a `fmt()` helper with `one`/`other` forms; F10/F11 with an isolate and a debounce.

## 10. Reproduction

```bash
git show origin/ui/claude-pc-listfilter:web/i18n.js > /tmp/i18n.js
node --input-type=module -e 'const m=await import("/tmp/i18n.js");const d=m.dictionaries;
  console.log(Object.entries(d).map(([k,v])=>k+"="+Object.keys(v).length).join(" "));
  const lf=Object.keys(d.en).filter(k=>k.startsWith("lf."));console.log("lf keys",lf.length);'
```

```bash
git diff 7583d156 a82a78af -- web/i18n.js | grep '^+' | sed 's/^+//' | wc -l   # 133 = header + 132 values
git show origin/ui/claude-pc-listfilter:web/contract-import.js | sed -n '99,107p'
git show origin/ui/claude-pc-listfilter:web/reports.js | sed -n '25p;44p'
git show origin/ui/claude-pc-listfilter:web/app.js | sed -n '1274p;2739,2747p'
```

Counts in this doc were produced by those commands, not by hand: 33 keys, 4 languages, +132 lines,
1644 base keys, 11 exact duplicates, 13 proposed keys.
