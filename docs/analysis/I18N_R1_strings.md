# I18N-R1 — string table for the UI redesign screens

Docs only, for #736. No edit in `web/` or `server/`.

Sources read:
- PR #714 (`ui/claude-pc-r1-hotel-search` @ 25 Nov head) — `web/i18n.js` adds 38 `hs.*` keys in
  four languages. Part A is that list, copied verbatim from the branch, so Claude-PC can diff it
  against the file.
- Issue #730 (filters, `web/app.js:1428-1463`, `:2151-2224`) — Part B proposes the filter and chip
  strings, including the groups that only appear once #729 returns facets.
- Issue #732 (dashboard) — Part C proposes the dashboard block labels.
- `docs/analysis/I18N_parity_22nov.md`, `web/i18n.js` on base — Part D records the consistency
  check, the keys that already exist (reuse these, do not add a second word for the same thing),
  and the RTL/plural traps.

The `review` column marks anything I am not sure about. An empty cell means the string reads as
normal travel-trade wording in that language. `GUESS` means a native check is needed.

## A. Keys shipped in PR #714 (`hs.*`), copied verbatim

`38` keys, identical key set in all four languages: `yes`. The `review` column is a
judgement, not a defect list; the four values are exactly what the branch holds today.

| key | EN | TR | AR | RU | review |
| --- | --- | --- | --- | --- | --- |
| `hs.adultsN` | {n} adults | {n} yetişkin | {n} بالغين | {n} взр. |  |
| `hs.all` | All | Tümü | الكل | Все |  |
| `hs.board` | Board | Pansiyon | الوجبات | Питание |  |
| `hs.book` | Book | Rezervasyon | احجز | Забронировать | TR noun on a button; AR/RU use the verb. See D5. |
| `hs.cancel` | Cancellation: {x} | İptal: {x} | الإلغاء: {x} | Отмена: {x} |  |
| `hs.category` | Category | Kategori | الفئة | Категория |  |
| `hs.childrenN` | {n} children | {n} çocuk | {n} أطفال | {n} дет. |  |
| `hs.count` | Offers: {n} | Teklif: {n} | العروض: {n} | Предложений: {n} |  |
| `hs.dates` | Check-in – check-out | Giriş – Çıkış | الوصول – المغادرة | Заезд – выезд | En dash needs dir=rtl, else the order flips. See D3. |
| `hs.detail` | Offer details | Teklif detayı | تفاصيل العرض | Детали предложения |  |
| `hs.empty` | No results for these conditions. | Bu koşullarda sonuç bulunamadı. | لا توجد نتائج بهذه الشروط. | По этим условиям ничего не найдено. |  |
| `hs.emptyHint` | Change the filters or adjust dates and location. | Filtreleri değiştirin ya da tarih ve lokasyonu güncelleyin. | غيّر عوامل التصفية أو عدّل التواريخ والموقع. | Измените фильтры или уточните даты и место. |  |
| `hs.err.nat` | Enter a single two-letter nationality code for the whole party. | Ailenin tamamı için iki harfli tek milliyet kodu girin. | أدخل رمز جنسية واحدًا من حرفين لكامل المجموعة. | Укажите один двухбуквенный код гражданства для всей группы. |  |
| `hs.err.rooms` | Each room needs at least one adult; check room capacity and child ages. | Her odada en az bir yetişkin olmalı; oda kapasitesi ve çocuk yaşlarını kontrol edin. | يجب أن تضم كل غرفة بالغًا واحدًا على الأقل؛ تحقق من سعة الغرفة وأعمار الأطفال. | В каждом номере должен быть хотя бы один взрослый; проверьте вместимость и возраст детей. |  |
| `hs.err.stay` | Stay must be 1–60 nights and cannot start in the past. | Konaklama 1–60 gece olmalı; tarih geçmişte olamaz. | يجب أن تكون الإقامة من 1 إلى 60 ليلة ولا يمكن أن تبدأ في الماضي. | Проживание — от 1 до 60 ночей, дата не может быть в прошлом. |  |
| `hs.failed` | Search failed. | Arama başarısız. | فشل البحث. | Поиск не удался. |  |
| `hs.filter.location` | Hotel / location | Otel / lokasyon | الفندق / الموقع | Отель / место |  |
| `hs.location` | Location / hotel | Lokasyon / otel adı | الموقع / اسم الفندق | Место / отель |  |
| `hs.locationHint` | Filters the results | Sonuçlarda filtrelenir | تصفية النتائج | Фильтр результатов | EN describes the mechanism; see D5. |
| `hs.maxPrice` | Max price | Azami fiyat | أقصى سعر | Макс. цена |  |
| `hs.more` | Show more | Daha fazla göster | عرض المزيد | Показать ещё |  |
| `hs.natLabel` | Party nationality (ISO country code) | Ailenin milliyeti (ISO ülke kodu) | جنسية المجموعة (رمز الدولة ISO) | Гражданство группы (код страны ISO) | Latin `ISO` inside AR text; wrap in <bdi>. See D3. |
| `hs.nationality` | Nationality | Milliyet | الجنسية | Гражданство |  |
| `hs.nightsN` | {n} nights | {n} gece | {n} ليالٍ | {n} ноч. | Plural-agnostic by design; see D4. |
| `hs.payAmount` | Pay in {x} | Ödeme: {x} | الدفع: {x} | К оплате: {x} | EN `Pay in {x}` ambiguous: currency or amount. See D5. |
| `hs.payment` | Payment terms: {x} | Ödeme koşulu: {x} | شروط الدفع: {x} | Условия оплаты: {x} |  |
| `hs.perNight` | ≈ {x} / night | ≈ {x} / gece | ≈ {x} / ليلة | ≈ {x} / ночь | Slash between price and AR word is a bidi break. See D3. |
| `hs.roomsN` | {n} room(s) | {n} oda | {n} غرفة | {n} ном. | EN `room(s)` is machine-ish. See D5/D4. |
| `hs.search` | Search hotels | Otelleri ara | ابحث عن الفنادق | Найти отели |  |
| `hs.searching` | Checking live availability… | Gerçek müsaitlik sorgulanıyor… | جارٍ فحص التوفر الفعلي… | Проверка актуальной доступности… |  |
| `hs.sort` | Sort | Sıralama | الترتيب | Сортировка |  |
| `hs.sort.high` | Price: high to low | Fiyat azalan | السعر: تنازلي | Цена по убыванию |  |
| `hs.sort.low` | Price: low to high | Fiyat artan | السعر: تصاعدي | Цена по возрастанию |  |
| `hs.sort.name` | Hotel name | Otel adı | اسم الفندق | Название отеля |  |
| `hs.stars` | {n} stars | {n} yıldız | {n} نجوم | {n} звёзд | EN plural breaks at 1 star. See D5/D4. |
| `hs.title` | Hotel search | Otel arama | البحث عن فنادق | Поиск отелей |  |
| `hs.unknownHotel` | Hotel | Otel | فندق | Отель |  |
| `hs.unspecified` | Not specified | Belirtilmemiş | غير محدد | Не указано |  |


## B. Proposed keys for #730 (filters, chips, sort, mobile sheet)

Filter groups follow the order in #730 step 1. A group must stay hidden when the response has no
data for it, so these labels are only painted when the group exists.

**Extended (2026-11-25).** `docs/analysis/I18N-KEYS-1.md` (PR #784, the #783 decision task) adopts
this `filters.*` family as the base and extends it by three keys — `filters.less`,
`filters.emptyGroup`, `filters.close` — to **27 keys**. Its §3 is the source of truth for the final
filter-panel names, so the table below is a subset of it. Two rows need attention when reading §3
there: `filters.freeCancel` is renamed **`filters.freeCancellation`** (do not add `freeCancel` to
`web/i18n.js`), and `filters.distance` keeps this table's short `Distance` label while R2's
"distance from centre" wording folds into `filters.distanceFrom` (`Within {km} km of centre`).

| key | EN | TR | AR | RU | review |
| --- | --- | --- | --- | --- | --- |
| `filters.title` | Filters | Filtreler | عوامل التصفية | Фильтры | |
| `filters.clearAll` | Clear all | Tümünü temizle | مسح الكل | Сбросить все | |
| `filters.apply` | Show results | Sonuçları göster | إظهار النتائج | Показать результаты | Keep the plural-safe "N results" form below for the sheet button. |
| `filters.showCount` | Show {n} results | {n} sonucu göster | إظهار {n} نتيجة | Показать: {n} | AR/RU need a plural rule for 2, 3-10, 11+; see D4. |
| `filters.resultsCount` | {shown} of {total} hotels | {total} otelden {shown} | {shown} من {total} فندق | {shown} из {total} отелей | None of the four is fully plural-safe; see D4. |
| `filters.price` | Price range | Fiyat aralığı | نطاق السعر | Диапазон цен | |
| `filters.price.min` | Min | En az | الأدنى | От | |
| `filters.price.max` | Max | En çok | الأقصى | До | |
| `filters.freeCancel` | Free cancellation | Ücretsiz iptal | إلغاء مجاني | Бесплатная отмена | |
| `filters.board` | Board | Pansiyon | نوع الوجبات | Питание | Reuses the concept of `hs.board`; do not add `board.title`. |
| `filters.board.ro` | Room only | Sadece oda | إقامة فقط | Без питания | |
| `filters.board.bb` | Bed & breakfast | Oda + kahvaltı | إقامة وفطور | Завтрак | |
| `filters.board.hb` | Half board | Yarım pansiyon | نصف إقامة | Полупансион | |
| `filters.board.fb` | Full board | Tam pansiyon | إقامة كاملة | Полный пансион | |
| `filters.board.ai` | All inclusive | Her şey dahil | شامل كليًا | Всё включено | |
| `filters.stars` | Stars | Yıldız | تصنيف النجوم | Звёзды | |
| `filters.propertyType` | Property type | Tesis türü | نوع العقار | Тип объекта | |
| `filters.amenities` | Amenities | Olanaklar | المرافق | Удобства | |
| `filters.amenitiesMore` | Show more | Daha fazla | المزيد | Ещё | The same word as `hs.more`; reuse it if `hs.more` lands. |
| `filters.guestRating` | Guest rating | Misafir puanı | تقييم النزلاء | Оценка гостей | |
| `filters.paymentTerms` | Payment terms | Ödeme koşulları | شروط الدفع | Условия оплаты | Same concept as `hs.payment`; reuse where the sentence fits. |
| `filters.distance` | Distance | Mesafe | المسافة | Расстояние | |
| `filters.distanceFrom` | Within {km} km of centre | Merkeze {km} km | ضمن {km} كم من المركز | До {km} км от центра | |
| `filters.emptyOption` | {label} (0) | {label} (0) | {label} (0) | {label} (0) | Count suffix only; the label comes from the option key. |
| `sort.recommended` | Recommended | Önerilen | موصى به | Рекомендуемые | #730 sort list; `hs.sort.low/high/name` cover the rest. |
| `sort.distance` | Distance | Mesafe | المسافة | Расстояние | Show only when #729 returns coordinates. |

## C. Proposed keys for #732 (dashboard)

Today the dashboard has only `dashboard.title`, `dashboard.checkInFrom/To`, `dashboard.csv`,
`dashboard.previousPeriod`, `dashboard.invalidPeriod`, `dashboard.listLimit`, `dashboard.listed`.
Everything below is new. Every label is clickable in the design, so the label text is a link name
and must make sense standing alone in a screen reader.

| key | EN | TR | AR | RU | review |
| --- | --- | --- | --- | --- | --- |
| `dash.needsAction` | Needs action | İşlem bekliyor | بحاجة إلى إجراء | Требует действия | |
| `dash.pendingApprovals` | Pending approvals | Onay bekleyen | موافقات معلّقة | Ожидают одобрения | Reuse `dmc.approvals.title` if that block is the DMC approval queue. |
| `dash.paymentDeadlines` | Payment deadlines | Ödeme tarihleri | مواعيد الدفع | Сроки оплаты | |
| `dash.problemBookings` | Problem bookings | Sorunlu rezervasyonlar | حجوزات بمشكلة | Проблемные брони | |
| `dash.nothingWaiting` | Nothing waiting | Bekleyen yok | لا شيء معلّق | Ничего не ожидает | Empty state; keep it short, it sits in a card. |
| `dash.oldest` | Oldest: {d} ago | En eski: {d} önce | الأقدم: قبل {d} | Самый старый: {d} назад | Plural in AR; see D4. |
| `dash.arrivals` | Arrivals | Girişler | الوصول | Заезды | |
| `dash.arrivalsToday` | Today | Bugün | اليوم | Сегодня | |
| `dash.arrivalsTomorrow` | Tomorrow | Yarın | غدًا | Завтра | |
| `dash.arrivals7` | Next 7 days | Önümüzdeki 7 gün | الأيام السبعة القادمة | Ближайшие 7 дней | |
| `dash.departures` | Departures | Çıkışlar | المغادرة | Выезды | Issue #732 asks for departures; add the same three buckets as arrivals if the block is built. |
| `dash.sales` | Sales | Satış | المبيعات | Продажи | |
| `dash.vsPrevious` | vs previous period | Önceki döneme göre | مقابل الفترة السابقة | к прошлому периоду | `dashboard.previousPeriod` already exists; reuse it before adding this. |
| `dash.topHotels` | Top hotels | En çok satan oteller | أفضل الفنادق | Топ отелей | |
| `dash.topAgencies` | Top agencies | En çok satan acenteler | أفضل الوكالات | Топ агентств | |
| `dash.credit` | Credit | Kredi | الحد الائتماني | Кредит | |
| `dash.creditLimit` | Limit | Limit | الحد | Лимит | `dmc.subagencies.creditLimit` exists for the field name; this one is the card label. |
| `dash.creditUsed` | Used | Kullanılan | المستخدم | Использовано | |
| `dash.creditAvailable` | Available | Kullanılabilir | المتاح | Доступно | |
| `dash.creditDue` | Due | Vadesi gelen | المستحق | К оплате | |
| `dash.dmcsNearLimit` | DMCs near the limit | Limite yaklaşan DMC'ler | وكالات تقترب من الحد | DMC у лимита | Operator only. |
| `dash.aiCostToday` | AI cost today | Bugünkü AI maliyeti | تكلفة الذكاء الاصطناعي اليوم | Расходы на ИИ сегодня | Operator only, S1-175 is not attributable per user yet. |
| `dash.lostDemand` | Lost demand | Kaçan talep | الطلب المفقود | Упущенный спрос | Operator only. |
| `dash.brief` | Daily brief | Günlük özet | الموجز اليومي | Дневная сводка | Opens the ATLAS window. |
| `dash.quickActions` | Quick actions | Hızlı işlemler | إجراءات سريعة | Быстрые действия | |
| `dash.period` | Period | Dönem | الفترة | Период | Period presets; replaces the two date inputs. |
| `dash.period.today` | Today | Bugün | اليوم | Сегодня | |
| `dash.period.7` | Last 7 days | Son 7 gün | آخر 7 أيام | Последние 7 дней | |
| `dash.period.30` | Last 30 days | Son 30 gün | آخر 30 يومًا | Последние 30 дней | |
| `dash.period.month` | This month | Bu ay | هذا الشهر | Этот месяц | |
| `dash.period.custom` | Custom | Özel | مخصص | Свой период | |
| `dash.subAgencyStrip` | My bookings, payments due, credit | Rezervasyonlarım, ödemeler, kredi | حجوزاتي والمستحقات والائتمان | Мои брони, платежи, кредит | Sub-agency start page strip; long for mobile, check truncation. |

## D. Consistency, RTL and plural notes

D1. Reuse before adding. Base `web/i18n.js` already has `search.location`, `search.checkin`,
`search.checkout`, `search.rooms`, `search.adults`, `search.children`, `search.nationality`,
`search.price`, `search.sort`, `search.submit`, `search.noResults`, plus `nav.search`,
`columns.*`, `dashboard.*`, `booking.status.*`, `dmc.approvals.*`. PR #714 chose the `hs.*` prefix
for the new screen, which is fine, but a later pass should alias rather than duplicate:
`hs.title` vs `nav.search`, `hs.noResults`-style strings vs `search.noResults`, `hs.sort` vs
`search.sort`. Two words for one concept is how this dataset drifted before (see
`I18N_parity_22nov.md`).

D2. Same word for the same concept. "Board" is `Pansiyon` (TR), `الوجبات` (AR), `Питание` (RU)
everywhere, including `hs.board` and `filters.board.*`. "Cancellation" is `İptal` / `الإلغاء` /
`Отмена`; do not mix in `Ləğv`-style synonyms. "Credit" is `Kredi` / `الحد الائتماني` / `Кредит`.
"Hotel" stays `Otel`, never `Otel adı`, in a position where "name" is not meant.

D3. RTL-safe values. These are the real risks in the shipped #714 table:
- `hs.dates` `"الوصول – المغادرة"`: an en dash between two Arabic words is fine, but only if the
  element carries `dir="rtl"`. A shared `dir=ltr` wrapper will flip it to `المغادرة – الوصول`.
- `hs.perNight` `"≈ {x} / ليلة"`: the slash after a Latin price inside an RTL run is the classic
  bidi break. Prefer `"≈ {x} لليلة"` (no slash) or wrap the price in `<bdi>`.
- `hs.payAmount` `"الدفع: {x}"` is safe; the colon stays on the left of the number.
- `hs.natLabel` carries the Latin token `ISO` inside Arabic. Fine visually, but the label must be
  in a `<bdi>` or the code jumps to the wrong end when the user types.
- Any `{x}` that is a formatted money string arrives as a Latin-digit decimal (`1,234.50`). Do not
  re-format it in the client; TR and RU expect `1.234,50`, so if the owner wants locale digits the
  server must send them, not the dictionary.

D4. Plurals. `web/i18n.js` is a flat key-to-string map with `{n}`/`{x}` substitution and no ICU
plural support. That makes `{n} room(s)`, `{n} stars` and every AR count string approximate:
Arabic needs one/two/few/many forms, Russian needs 1 / 2-4 / 5+, Turkish needs none. Options, in
order of cost:
1. Add `.one` / `.few` / `.many` variants and a tiny `n()` helper (a `web/` change, so a separate
   issue, not this one).
2. Keep counts out of sentence position: `hs.count` (`Offers: {n}`) is already the good pattern,
   because the number sits after a label and the noun stays uninflected.
3. Where a count must be inside the sentence, ship the plural-agnostic form: RU `{n} ноч.`,
   AR `{n} ليلة` (wrong for 2 but readable), TR `{n} gece` (always correct).
PR #714 uses option 3 for `hs.nightsN`, `hs.roomsN`, `hs.stars`. Fine for now; flag it in the
review, do not block the PR.

D5. Review flags inside Part A, in one place:
- `hs.roomsN` EN `"room(s)"` — the only parenthetical plural in the set; reads as machine output
  in a B2B product. Use `hs.roomsN` = `"{n} rooms"` plus `hs.roomsOne` = `"1 room"`.
- `hs.stars` EN `"{n} stars"` — same for 1; the map card already prints a star icon, so `"{n}"`
  alone may be enough.
- `hs.book` TR `"Rezervasyon"` is a noun on a button; `"Rezervasyon yap"` is the verb form. AR
  `"احجز"` and RU `"Забронировать"` already use the verb, so TR is the odd one out.
- `hs.payAmount` EN `"Pay in {x}"` — ambiguous: currency or amount. `"Amount due: {x}"` if it is
  the amount, `"Pay in {currency}"` if it is the currency. Needs a decision from Claude-PC.
- `hs.locationHint` EN `"Filters the results"` — describes the mechanism, not the action. `"Narrows
  the list as you type"`.
- `hs.more` / `filters.amenitiesMore` / `hs.detail` are fine.

## E. Spec and existing test mapping

Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` §S1.8 — rules and language (line 104): UI follows
the user profile language, then browser, then English; TR/EN/AR/RU only; no IP detection. §S1.24 (line 296)
fixes the search-field clauses (`S1-210`..`S1-215`) whose labels this table keys.

Tests that pin the language rule today (this review adds none; docs only):

| Test ID | File | Pins |
|---|---|---|
| J20 | `tests/server/language.test.ts:5` | supported profile languages are exactly tr/en/ar/ru |
| S1-072a..d | `tests/server/user-language.integration.test.ts:41,46,63,75` | language endpoints, persistence + audit, per-user scope |
| S1-072 (UI) | `tests/e2e/ui-shots.e2e.mjs:3` | all four languages, desktop + mobile, AR under `dir=rtl` |

No test covers dictionary key parity between tr/en/ar/ru (flat `{n}` map, no plural, no typed keys),
non-EN values of the `hs.*` block (PR #714 ships 38 keys × 4 languages; nothing asserts a non-EN cell),
or the bidi case of `hs.perNight` (`"≈ {x} / ليلة"`). Those stay follow-ups, not claims.
