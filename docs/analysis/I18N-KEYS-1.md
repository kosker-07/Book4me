# I18N-KEYS-1 — one key family for the search filter panel

**Issue:** #783 (I18N-KEYS-1) · **Lane:** non-code (translations/analysis) · **V1:** yes — the redesigned
search UI needs a single key set before #730 (SEARCH-F2, Claude-PC) wires labels.
**Base:** `claude/clever-thompson-awnwcc` @ `d43e63a` (2026-11-25).
**Inputs:** `docs/analysis/I18N-AUDIT-1.md` §2.2 (PR #779), `docs/analysis/I18N_R1_strings.md` (PR #742),
`docs/analysis/I18N_R2_strings.md` (PR #757), `web/i18n.js` (`t()` L1132, `equalKeys()` L1133).
**Scope:** this doc only. `web/`, `tests/`, the spec files and the #742/#757 docs are untouched.

## 1. The problem

Two drafts named the same panel twice:

| | R1 (#742, UI redesign screens) | R2 (#757, filter panel) |
|---|---|---|
| Family | `filters.*` — 24 keys | `filter.*` — 20 keys |
| Option keys | nested: `filters.board.ro`, `.bb`, `.hb`, `.fb`, `.ai` | flat label only |
| Collapse state | absent | `filter.less` |
| Close button | absent | `filter.close` |
| Empty group | only `emptyOption` (count suffix) | `emptyGroup` (no data) |
| Range parts | nested: `filters.price.min` / `.max` | flat: `filter.min` / `filter.max` |

Measured overlap: **11 identical leaf names** (`title`, `clearAll`, `apply`, `price`, `board`, `stars`,
`propertyType`, `amenities`, `guestRating`, `paymentTerms`, `distance`) plus **6 renamed pairs**
(`showCount`/`showResults`, `resultsCount`/`resultCount`, `freeCancel`/`freeCancellation`,
`amenitiesMore`/`more`, `price.min`/`min`, `price.max`/`max`). That is **17 of R2's 20 keys** describing
something R1 already names, so shipping both would give the panel two spellings of one concept.

## 2. Decision

**One family: `filters.` (plural), 27 keys.**

Why this family, in one line: `web/i18n.js` has **no** `filter.*` or `filters.*` keys today (checked at
base: 283 keys per locale, zero matches for `filter`), so neither name is a legacy constraint; the plural
family already carries the nested option keys (`board.ro` … `board.ai`) that the panel needs to render
chips per board type, and nesting keeps the range pair (`price.min`/`price.max`) from drifting apart the
way R2's flat `min`/`max` can.

Merged set = R1's 24 keys + R2-only `less`, `emptyGroup`, `close`, with R2's two flat range keys folded
into the nested pair. No key is dropped except as a duplicate: R2's `showResults`, `resultCount`, `more`
and `min`/`max` are the same concepts as R1's `showCount`, `resultsCount`, `amenitiesMore`,
`price.min`/`price.max`.

### 2.1 Relationship to I18N-AUDIT-1 §2.2

`docs/analysis/I18N-AUDIT-1.md` (§2.2, PR #779) flags the same collision and asks for the decision to be
taken before an implementer starts, with one explicit instruction: amend one doc and close the other as
superseded, do not merge both and reconcile later. That audit leans to **`filter.*`** (singular). This
doc is the decision, and it goes the other way: **`filters.*`**, for the reason in §2 — the plural family
is the one that already carries the five board sub-keys, and the range pair stays nested.

Where the two docs differ, **§3 of this doc is the source of truth for key names**:

| I18N-AUDIT-1 §2.2 leans to | this doc ships | why |
| --- | --- | --- |
| `filter.*` (singular prefix) | `filters.*` (plural), 27 keys | plural family already has `board.ro`..`board.ai`; `less`, `emptyGroup`, `close` cover R2's extra states |
| `filter.price.min` / `.max` | `filters.price.min` / `.max` | same shape, prefix only |

Nothing else in that audit changes: its hard-coded-text inventory, RTL findings and parity counts stand.
If #779 merges before this doc, the merger should add one line to its §2.2 pointing here, or take this
doc as the amendment §2.2 asked for.

## 3. Merged table

Values are copied verbatim from the source row named in the `From` column (no retyping, no new
translation). `R1=R2` means both drafts carried the same four values; `R1+R2` means the key name or the
wording was taken from one side and the other held the same concept.

| # | Key | EN | TR | AR | RU | From | Note |
|---|---|---|---|---|---|---|---|
| 1 | `filters.title` | Filters | Filtreler | عوامل التصفية | Фильтры | R1+R2 | Panel and sheet header. Same word in both drafts. |
| 2 | `filters.clearAll` | Clear all | Tümünü temizle | مسح الكل | Сбросить все | R1+R2 |  |
| 3 | `filters.apply` | Show results | Sonuçları göster | إظهار النتائج | Показать результаты | R1+R2 | Button label. EN taken from R1 ("Show results") because the count is shown next to it; R2 "Apply" is the shorter fallback. |
| 4 | `filters.showCount` | Show {n} results | {n} sonucu göster | إظهار {n} نتيجة | Показать: {n} | R1+R2 | {n} results. R2 spelled the same concept as `showResults`. |
| 5 | `filters.resultsCount` | {shown} of {total} hotels | {total} otelden {shown} | {shown} من {total} فندق | {shown} из {total} отелей | R1+R2 | {shown} of {total} hotels. R1 word order kept; R2 used a slash form. |
| 6 | `filters.price` | Price range | Fiyat aralığı | نطاق السعر | Диапазон цен | R1+R2 |  |
| 7 | `filters.price.min` | Min | En az | الأدنى | От | R1+R2 | R2 had it flat (`filter.min`); nested under the range so the pair cannot drift. |
| 8 | `filters.price.max` | Max | En çok | الأقصى | До | R1+R2 |  |
| 9 | `filters.freeCancellation` | Free cancellation | Ücretsiz iptal | إلغاء مجاني | Бесплатная отмена | R1+R2 | Key name from R2 (more explicit); EN/TR/AR/RU identical in both. |
| 10 | `filters.board` | Board | Pansiyon | نوع الوجبات | Питание | R1+R2 | Label only. The five option keys stay nested. |
| 11 | `filters.board.ro` | Room only | Sadece oda | إقامة فقط | Без питания | R1 | Room only. |
| 12 | `filters.board.bb` | Bed & breakfast | Oda + kahvaltı | إقامة وفطور | Завтрак | R1 | Bed & breakfast. |
| 13 | `filters.board.hb` | Half board | Yarım pansiyon | نصف إقامة | Полупансион | R1 | Half board. |
| 14 | `filters.board.fb` | Full board | Tam pansiyon | إقامة كاملة | Полный пансион | R1 | Full board. |
| 15 | `filters.board.ai` | All inclusive | Her şey dahil | شامل كليًا | Всё включено | R1 | All inclusive. |
| 16 | `filters.stars` | Stars | Yıldız | تصنيف النجوم | Звёзды | R1+R2 | R2 EN "Star rating"; R1 "Stars". R1 kept, it matches the chip label length. |
| 17 | `filters.propertyType` | Property type | Tesis türü | نوع العقار | Тип объекта | R1+R2 |  |
| 18 | `filters.amenities` | Amenities | Olanaklar | المرافق | Удобства | R1+R2 |  |
| 19 | `filters.amenitiesMore` | Show more | Daha fazla | المزيد | Ещё | R1+R2 | Show more. Renamed to pair with `amenitiesLess`. |
| 20 | `filters.amenitiesLess` | Show less | Daha az | عرض أقل | Свернуть | R2 | Show less. R2 only; R1 missed the collapse state. |
| 21 | `filters.guestRating` | Guest rating | Misafir puanı | تقييم النزلاء | Оценка гостей | R1+R2 |  |
| 22 | `filters.paymentTerms` | Payment terms | Ödeme koşulları | شروط الدفع | Условия оплаты | R1+R2 |  |
| 23 | `filters.distance` | Distance | Mesafe | المسافة | Расстояние | R1+R2 | R2 label "Distance from centre" merged into `distanceFrom`; R1's short label kept here. |
| 24 | `filters.distanceFrom` | Within {km} km of centre | Merkeze {km} km | ضمن {km} كم من المركز | До {km} км от центра | R1 | Within {km} km of centre. |
| 25 | `filters.emptyOption` | {label} (0) | {label} (0) | {label} (0) | {label} (0) | R1 | {label} (0) count suffix. Different concept from `emptyGroup`. |
| 26 | `filters.emptyGroup` | No data for this filter | Bu filtre için veri yok | لا توجد بيانات لهذا الفلتر | Нет данных для этого фильтра | R2 | No data for this filter. |
| 27 | `filters.close` | Close | Kapat | إغلاق | Закрыть | R2 | Sheet close button. R1 had none. |

## 4. Placeholders — this is not free

`t()` at `web/i18n.js:1132` is a flat dictionary read:

```js
dictionaries[locale]?.[key] ?? dictionaries.en[key] ?? key
```

There is no interpolation helper and no plural support. Five keys in the table carry a placeholder —
`filters.showCount` (`{n}`), `filters.resultsCount` (`{shown}`, `{total}`), `filters.distanceFrom`
(`{km}`), `filters.emptyOption` (`{label}`), and implicitly `filters.apply` (sits next to the count).

Consequences for whoever wires #730:

- A caller must `String.replace` each token, or `i18n.js` gains a `fmt(key, vars)`. Until then the
  literal `{n}` reaches the DOM (already recorded in `I18N_R2_strings.md` §4).
- Arabic and Russian need plural forms for 2, 3-10 and 11+ (R1 D4). The chosen EN/TR strings avoid the
  plural by using the `{shown} of {total}` form, which is grammatical for every count; keep that
  property when anyone rewords these rows.
- Numbers and money stay formatted on the server side (R2 §5). Do not localise digits here.

## 5. RTL

Arabic rows above are already RTL-safe in isolation: no string starts or ends with Latin punctuation, and
`filters.resultsCount` puts the counted noun after the numbers in the AR form. The panel container still
needs `dir="rtl"` on the drawer, and the `filters.amenitiesMore` / `amenitiesLess` pair must not use
`text-transform: uppercase` or letter-spacing in the AR block (same rule as `I18N_R2_strings.md` §6).

## 6. What happens to #742 and #757

Neither doc is edited here, by design. When both land, the panel work consumes **this** table:

- #742 (`filters.*`) keeps 24 rows; 21 stay byte-identical, `filters.distance` gets the short label back,
  and `filters.freeCancel` is renamed `filters.freeCancellation`.
- #757 (`filter.*`) is superseded for this screen. Its three unique keys survive as `filters.less`,
  `filters.emptyGroup`, `filters.close`; its `sort.*` and `shell.*` families are out of scope here and
  unaffected.
- `web/i18n.js` dictionary size goes 283 -> **310** per locale if this set lands as-is (27 new keys).

## 7. Spec and test mapping

| Spec | Line | What it fixes here |
|---|---|---|
| §S1.8 language support | `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:104` | Four supported languages; a key set missing AR/RU is out of spec. |
| §S1.24 search rules | same file `:296` | The filter panel belongs to the search screen; clause IDs at `:305`. |

| Existing test | Assertion | Link to this doc |
|---|---|---|
| `tests/server/language.test.ts:5` | J20 language selection | Locale set the keys must cover. |
| `tests/e2e/ai-center-grid.e2e.mjs:53` | `equalKeys()` — all four dictionaries carry the same key set | The parity rule this table must satisfy; **not run by any workflow** at base. |
| `tests/e2e/ui-shots.e2e.mjs:3` | S1-072 UI translation screenshots | Visual check that a panel label renders per locale. |

No test at base asserts a key name under `filter.*`/`filters.*` — there is nothing to break, and nothing to
point at as proof. The check that matters is `equalKeys()` staying `true` once the 27 keys are added to the
four dictionaries.

---
*Generated by SERHAT (OpenHands) for issue #783. Docs-only; no server or web change.*
