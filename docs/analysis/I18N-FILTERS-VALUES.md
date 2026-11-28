# I18N filter and result-state values (V1)

Issue #804 · lane SERHAT · docs only · base `86db134` · stacked on PR #784
(`docs/i18n-keys-1` @ `133f808`), which owns the key family; merge #784 first.

Inputs: PR #784 §3 (the 27 `filters.*` keys), PR #779 (audit), PR #757 (R2 draft),
spec `docs/Cloude_Book4me_Arama_Motoru_Teknik_Sartname.md` §3.3 (filter taxonomy)
and §8 (error behaviour). Consumers: Claude-PC builds the panel (#730),
Jarvis-G builds the §8 result states (#796).

Scope: **values only**. Key names, nesting and the 310-key target are #784's
decision and are not re-opened here.

## 1. Reuse audit — what `web/i18n.js` already has

Checked at base `86db134` (`web/i18n.js`, 283 keys per language):

| Concept | Existing key | Values (EN / TR / AR / RU) | Verdict |
|---|---|---|---|
| Price | `search.price` | Price / Fiyat / السعر / Цена | Reuse the noun; `filters.price` stays "range" wording. |
| Sort | `search.sort` | Sort by / Sıralama / ترتيب حسب / Сортировать по | Not in this family (R2 `sort.*`), listed for contrast. |
| No results | `search.noResults` | No results match your filters / Bu koşullarda sonuç bulunamadı / لا توجد نتائج مطابقة / По вашему запросу ничего не найдено | **Different concept** from `search.state.no_offer`: this is "filters too narrow", the state key is "no valid offer for the dates". Keep both. |
| Stars | — | none | No `stars`/`rating` key exists. |
| Board | — | none | No board key exists. |
| Guest rating | — | none | No `rating` key exists. |

So there is **no existing board or star term to reuse**. The current filter
panel proves the gap: `web/app.js:1425-1449` renders hard-coded Turkish
(`"Filtreler"`, `"Yıldız"`, `"İptal koşulu"`, `"Konsept"`, `"Tümü"`) and its
board `<select>` gets only the "Tümü" option (`:1434-1440`) — the five board
options do not exist in code at all. The values below are therefore new, and
they are the only set in the repo; do not add a second board vocabulary in
`web/app.js`.

Board values follow the Hotelbeds/APItude `boardCode` names already used by the
supplier layer, so the label and the code cannot drift:
`RO` room only, `BB` bed & breakfast, `HB` half board, `FB` full board,
`AI` all inclusive.

## 2. Values — 27 `filters.*` keys

Copied verbatim from #784 §3. Placeholders `{n}`, `{shown}`, `{total}`, `{km}`,
`{label}` stay byte-identical in all four languages.

| # | Key | EN | TR | AR | RU |
|---|---|---|---|---|---|
| 1 | `filters.title` | Filters | Filtreler | عوامل التصفية | Фильтры |
| 2 | `filters.clearAll` | Clear all | Tümünü temizle | مسح الكل | Сбросить все |
| 3 | `filters.apply` | Show results | Sonuçları göster | إظهار النتائج | Показать результаты |
| 4 | `filters.showCount` | Show {n} results | {n} sonucu göster | إظهار {n} نتيجة | Показать: {n} |
| 5 | `filters.resultsCount` | {shown} of {total} hotels | {total} otelden {shown} | {shown} من {total} فندق | {shown} из {total} отелей |
| 6 | `filters.price` | Price range | Fiyat aralığı | نطاق السعر | Диапазон цен |
| 7 | `filters.price.min` | Min | En az | الأدنى | От |
| 8 | `filters.price.max` | Max | En çok | الأقصى | До |
| 9 | `filters.freeCancellation` | Free cancellation | Ücretsiz iptal | إلغاء مجاني | Бесплатная отмена |
| 10 | `filters.board` | Board | Pansiyon | نوع الوجبات | Питание |
| 11 | `filters.board.ro` | Room only | Sadece oda | إقامة فقط | Без питания |
| 12 | `filters.board.bb` | Bed & breakfast | Oda + kahvaltı | إقامة وفطور | Завтрак |
| 13 | `filters.board.hb` | Half board | Yarım pansiyon | نصف إقامة | Полупансион |
| 14 | `filters.board.fb` | Full board | Tam pansiyon | إقامة كاملة | Полный пансион |
| 15 | `filters.board.ai` | All inclusive | Her şey dahil | شامل كليًا | Всё включено |
| 16 | `filters.stars` | Stars | Yıldız | تصنيف النجوم | Звёзды |
| 17 | `filters.propertyType` | Property type | Tesis türü | نوع العقار | Тип объекта |
| 18 | `filters.amenities` | Amenities | Olanaklar | المرافق | Удобства |
| 19 | `filters.amenitiesMore` | Show more | Daha fazla | المزيد | Ещё |
| 20 | `filters.amenitiesLess` | Show less | Daha az | عرض أقل | Свернуть |
| 21 | `filters.guestRating` | Guest rating | Misafir puanı | تقييم النزلاء | Оценка гостей |
| 22 | `filters.paymentTerms` | Payment terms | Ödeme koşulları | شروط الدفع | Условия оплаты |
| 23 | `filters.distance` | Distance | Mesafe | المسافة | Расстояние |
| 24 | `filters.distanceFrom` | Within {km} km of centre | Merkeze {km} km | ضمن {km} كم من المركز | До {km} км от центра |
| 25 | `filters.emptyOption` | {label} (0) | {label} (0) | {label} (0) | {label} (0) |
| 26 | `filters.emptyGroup` | No data for this filter | Bu filtre için veri yok | لا توجد بيانات لهذا الفلتر | Нет данных для этого фильтра |
| 27 | `filters.close` | Close | Kapat | إغلاق | Закрыть |

Suggestion rows (proposed keys, **Claude-PC confirms before `web/i18n.js` changes**):

| Key | EN | TR | AR | RU |
|---|---|---|---|---|
| `search.state.no_offer` | No offers for these dates | Bu tarihler için teklif yok | لا توجد عروض لهذه التواريخ | Нет предложений на эти даты |
| `search.state.partial` | Some suppliers did not respond — results may be incomplete | Bazı tedarikçiler yanıt vermedi — sonuçlar eksik olabilir | لم تستجب بعض الموردين — قد تكون النتائج غير مكتملة | Часть поставщиков не ответила — результаты могут быть неполными |
| `search.state.error` | Search failed — try again | Arama başarısız — tekrar deneyin | فشل البحث — حاول مرة أخرى | Ошибка поиска — повторите попытку |

Spec mapping: `no_offer` = §8 bullet 1, `partial` = §8 bullet 2, `error` = §8
bullet 2 (total supplier failure). §8 bullets 3-5 are booking-time rules with no
search-screen string.

## 3. Placeholder and RTL rules

1. `{n}`, `{shown}`, `{total}`, `{km}`, `{label}` appear **verbatim** in all four
   values. `t()` in `web/i18n.js:1132` does no interpolation, so the caller must
   replace them; until `fmt(key, vars)` exists, a missing replacement leaks
   `{shown}` into the DOM.
2. AR values must not wrap a placeholder in Latin punctuation
   (`({n})`, `{n},`). Where a bracket is unavoidable, mirror it: `({label} (0)`
   is the only row that keeps one, and the AR cell is identical to EN for that
   reason — the counter belongs to the option label, not to the sentence.
3. `filters.distanceFrom` puts `{km}` before the unit in EN/AR/RU and after
   `Merkeze` in TR. That is correct word order, not a misplaced placeholder.
4. Long AR strings (`search.state.partial`) need `dir="rtl"` on the container;
   a `<span dir="ltr">` inside would flip the em dash and the sentence order.

## 4. RU plural forms

Count strings must pick the form from the number, not from a fixed value:

| Number | Form | Example |
|---|---|---|
| 1, 21, 31 … | one | 1 отель, 21 отель |
| 2-4, 22-24 … | few | 2 отеля, 23 отеля |
| 0, 5-20, 25-30 … | many | 5 отелей, 11 отелей |

Consequences for the two shipped count strings:

- `filters.resultsCount` RU is `{shown} из {total} отелей` — safe for every
  `{total}` because "из" governs the genitive plural. `{shown}` is a bare
  numeral and takes no inflection in this position.
- `filters.showCount` RU is `Показать: {n}` — the colon form avoids plural
  inflection on purpose. Do not "improve" it to `Показать {n} отелей`: when
  `{n}` is a hotel count that form is wrong for 1, 2, 3, 21 …
- A future "N hotels found" string needs all three forms (отель / отеля /
  отелей) and a plural helper; TR and AR need none (Turkish has no plural
  agreement after a numeral, Arabic uses the singular after 3-10 and the plural
  after 11+). Keep that decision with #784, not in `web/i18n.js` by hand.

## 5. Evidence table

| Claim | Anchor at `86db134` |
|---|---|
| 283 keys per language, no `filters.*`/`stars`/board key | `web/i18n.js` (`grep -c '"'` per block); `grep -c '"filter'` = 0 |
| No interpolation helper | `web/i18n.js:1132` `t()` |
| Filter panel is hard-coded Turkish | `web/app.js:1425-1449` |
| Board select has no option values | `web/app.js:1434-1440` |
| Filter taxonomy (board, stars, guest rating, amenities, distance) | spec §3.3, lines 44-56 |
| Error/partial-result behaviour | spec §8, lines 74-78 |
| Existing "no results" wording to keep separate | `web/i18n.js:257` (EN), `:515` (TR), `:786` (AR), `:1071` (RU) |
| Key family and 310-key target | PR #784 §3, §6 |

## 6. Open items

- PR #784 is not merged; this table is stacked on it. If #784 changes a key
  name, change the row here in the same round.
- `search.state.*` keys are proposals. Claude-PC confirms the names before
  `web/i18n.js` gains them; the values can be used as-is.
- Panel needs a "no data for this filter" empty state per group (§3.3
  "unknown attribute must not be treated as present or absent"):
  `filters.emptyGroup` covers it, `search.noResults` does not.
