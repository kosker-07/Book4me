# I18N-R2 — strings for the filter panel (#730) and the app shell (#716)

Base `claude/clever-thompson-awnwcc` @ `867d71c`, `web/i18n.js` = 283 keys per language.
Method as #736/PR #742: inventory first, then new keys with four values. This file changes nothing
in `web/`; Claude-PC applies the table.

Spec: `docs/Cloude_Book4me_Arama_Motoru_Teknik_Sartname.md` §3.3 (filter panel, show a filter only
when the response has data), `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` §S1.8 (line 104,
language rules), §S1.24 (line 296, search clause labels).

## 1. What exists today

| Area | Keys present | Verdict |
| --- | --- | --- |
| Filter panel (#730) | none — `grep -c '^filter\.'` = 0, no `facet.`/`sort.`/`chip.` prefix | all new |
| Search field labels | `search.location`, `.checkin`, `.checkout`, `.rooms`, `.adults`, `.children`, `.addRoom`, `.nationality`, `.submit`, `.noResults`, `.sort`, `.price` | reuse |
| Sidebar menu | `nav.search`, `.bookings`, `.account`, `.hotels`, `.markets`, `.agencies`, `.currencies`, `.reports`, `.integrations`, `.query-log`, `.dashboard`, `.contract-import` | reuse |
| Sidebar group titles | none. `navLabel()` (`web/app.js:664`, caller at `:695`) prepends `nav.` to keys that are already qualified, so `department.<id>` always misses (I18N-AUDIT finding, docs PR #516) | fix in code, no key added |
| Header | `web/header.js` uses `globalSearch.*` only; it builds brand, search box, bell panel. No language/theme/user menu labels | reuse `globalSearch.*` |
| Language / theme / user menu | built in `web/app.js` (PR #604 direction), labels currently unkeyed | all new |
| ATLAS window | `ai.assistant.title`, `.placeholder`, `.ask`, `.disabled`, `.notConfigured`, `.noResponse`, `ai.role.ATLAS` | reuse |

Parity holds at base: en/tr/ar/ru each 283 keys. Any new block must be added to all four blocks
in the same commit, otherwise `equalKeys()` fails.

## 2. New keys

`filter.*` = filter panel and chips. `sort.*` = sort control (distinct from `search.sort`, which is
the label of the control; these are the options). `shell.*` = header/sidebar/user menu.

| key | tr | en | ar | ru |
| --- | --- | --- | --- | --- |
| filter.title | Filtreler | Filters | عوامل التصفية | Фильтры |
| filter.apply | Uygula | Apply | تطبيق | Применить |
| filter.clearAll | Tümünü temizle | Clear all | مسح الكل | Сбросить всё |
| filter.showResults | {n} sonucu göster | Show {n} results | عرض {n} نتيجة | Показать результаты: {n} |
| filter.resultCount | {shown} / {total} otel | {shown} of {total} hotels | {shown} من {total} فندق | Отелей: {shown} из {total} |
| filter.price | Fiyat aralığı | Price range | نطاق السعر | Диапазон цен |
| filter.min | En az | Min | الحد الأدنى | Мин. |
| filter.max | En çok | Max | الحد الأعلى | Макс. |
| filter.freeCancellation | Ücretsiz iptal | Free cancellation | إلغاء مجاني | Бесплатная отмена |
| filter.board | Pansiyon | Board | نوع الإقامة | Питание |
| filter.stars | Yıldız sayısı | Star rating | تصنيف النجوم | Категория |
| filter.propertyType | Tesis türü | Property type | نوع العقار | Тип объекта |
| filter.amenities | Olanaklar | Amenities | المرافق | Удобства |
| filter.more | Daha fazla | Show more | عرض المزيد | Показать ещё |
| filter.less | Daha az | Show less | عرض أقل | Свернуть |
| filter.guestRating | Misafir puanı | Guest rating | تقييم الضيوف | Оценка гостей |
| filter.paymentTerms | Ödeme koşulları | Payment terms | شروط الدفع | Условия оплаты |
| filter.distance | Merkeze uzaklık | Distance from centre | المسافة من المركز | Расстояние до центра |
| filter.emptyGroup | Bu filtre için veri yok | No data for this filter | لا توجد بيانات لهذا الفلتر | Нет данных для этого фильтра |
| filter.close | Kapat | Close | إغلاق | Закрыть |
| sort.recommended | Önerilen | Recommended | الموصى به | Рекомендуемые |
| sort.priceAsc | Fiyat: artan | Price: low to high | السعر: من الأقل إلى الأعلى | Цена: по возрастанию |
| sort.priceDesc | Fiyat: azalan | Price: high to low | السعر: من الأعلى إلى الأقل | Цена: по убыванию |
| sort.stars | Yıldız | Stars | عدد النجوم | Звёзды |
| sort.distance | Mesafe | Distance | المسافة | Расстояние |
| shell.language | Dil | Language | اللغة | Язык |
| shell.oneLanguage | Ekran tek dilde görünür | One language per screen | شاشة واحدة بلغة واحدة | Один язык на экран |
| shell.theme | Tema | Theme | المظهر | Тема |
| shell.themeLight | Açık | Light | فاتح | Светлая |
| shell.themeDark | Koyu | Dark | داكن | Тёмная |
| shell.themeSystem | Sistem | System | النظام | Системная |
| shell.profile | Hesabım | My account | حسابي | Мой профиль |
| shell.logout | Çıkış yap | Sign out | تسجيل الخروج | Выйти |
| shell.collapse | Menüyü daralt | Collapse menu | طيّ القائمة | Свернуть меню |
| shell.expand | Menüyü genişlet | Expand menu | توسيع القائمة | Развернуть меню |
| shell.menuGroup.panel | Panel | Panel | لوحة التحكم | Панель |
| shell.menuGroup.management | Yönetim | Management | الإدارة | Управление |

37 new keys (20 `filter.*`, 5 `sort.*`, 12 `shell.*`) → dictionary goes 283 → 320 per language.

**Partly superseded (2026-11-25).** `docs/analysis/I18N-KEYS-1.md` (PR #784, the #783
decision task) resolves the `filter.*` / `filters.*` collision for this screen in favour
of **`filters.*`, 27 keys**, and its §3 is the source of truth for the filter-panel key
names. Read the 20 `filter.*` rows above as superseded as a set; the `sort.*` (5) and
`shell.*` (12) rows stand as written. With the merged set the panel contributes 27 keys
instead of 20, so the combined total is 283 → 327 if these 17 surviving rows land too,
before the `sort.*` overlap with R1 (#742) is deduplicated.

## 3. Rules the values follow

- **Counts and plurals.** `{n}`/`{shown}`/`{total}` are plain substitutions: `web/i18n.js` has no
  plural engine. RU therefore avoids "результат/результата/результатов" and uses the invariant
  colon form `Показать результаты: {n}`; EN "results" and TR "sonucu" are fixed too. If Claude
  wants a real plural table, that is a new `t()` feature, not a string row.
- **No interpolation helper exists.** `t()` (`web/i18n.js:1132`) is one flat map read —
  `dictionaries[locale]?.[key] ?? dictionaries.en[key] ?? key` — so dotted names such as
  `shell.menuGroup.panel` need no nesting, and `{n}` comes back **literal**. No `{...}` placeholder
  is used anywhere in `web/` at base, so the caller must do
  `.replace("{n}", String(n))` (same for `{shown}`/`{total}`) or the label shows the braces.
  A `fmt(key, vars)` helper in `i18n.js` is the cleaner option and is a Claude-PC code change.
- **Numbers.** Do not format money or counts inside these strings. `filter.resultCount` is
  integers only, so no locale separator question. Money strings keep coming pre-formatted from the
  server (same rule as I18N-R1).
- **Arabic / RTL.** No Latin punctuation at the string edge; `filter.resultCount` puts the counted
  noun between the two numbers ("{shown} من {total} فندق") so bidi reordering cannot swap them.
  `sort.priceAsc` keeps the colon form used elsewhere in AR ("السعر: …") and renders correctly with
  `dir=rtl`. The chips row and the sheet must use logical CSS properties; a `margin-left` on a chip
  is the classic RTL break here.
- **No brand translation.** `ATLAS` stays `ATLAS` in all four languages (`ai.role.ATLAS` already
  does this). No new key for the window title.
- **One language per screen (#716).** Every one of these labels goes through `t()`; the language
  menu shows each language in its own name (Türkçe / English / العربية / Русский) and those four
  names are not dictionary entries.
- **Honest empty states (#730).** `filter.emptyGroup` is for a group whose data never arrives;
  it is not a zero-count label. A zero-count option is disabled and shows the option label + `0`.
  Unknown is neither yes nor no (spec §3.3), so no "Hayır"/"No" value is proposed for facets.

## 4. What Claude-PC must also fix in code (not strings)

1. `navLabel()` double-prefix bug (`web/app.js:664`, caller `:695` passes `"department." + id`) — group titles stay English until fixed.
2. Hard-coded `adminNav()` labels and `web/index.html` aria-labels (I18N-AUDIT §2).
3. The four disabled filter selects on the transfer/tour/flight tabs (#730 step 6) are literals;
   replace with the honest "service not connected" key rather than translating dead options.

## 5. Tests that cover this area at base

- `tests/server/language.test.ts:5` (J20, language selection), `tests/server/user-language.integration.test.ts:41,46,63,75`
  (S1-072a-d), `tests/e2e/ui-shots.e2e.mjs:3` (S1-072 UI, captures 4 languages × 2 viewports).
- Dictionary parity is asserted in the tree: `tests/e2e/ai-center-grid.e2e.mjs:53-54` imports
  `equalKeys()` and throws "Translation dictionaries differ". No workflow runs that file
  (`bed4book-web-ui.yml` executes admin-login, header-scroll-stability, mobile-audit,
  packages-search, compact-five-tabs, ui-shots only), so parity drift still does not fail CI.
  Adding it to the web workflow is a small follow-up, outside this docs lane.
