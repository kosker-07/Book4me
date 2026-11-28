# SEARCH-FLEX-PILOT — flexible-date search: UI strings and pilot scenarios (S1.24 / §3.2)

Task #1049, SERHAT docs lane. Base `a39becf4` (`claude/clever-thompson-awnwcc`), 26 Nov 2026.
Deliverable: this note only. **No `server/`, no `web/`, no spec edit.**

Spec: `docs/Cloude_Book4me_Arama_Motoru_Teknik_Sartname.md` §3.2 "Tarih ve konaklama", line 71
("Esnek tarih araması (tedarikçi kabiliyetleri uygunsa)"). Server work is task #1041 (lane SERHAT-2,
branch `feature/search-flex-1`, test IDs SRCH-3.2-flex a..d, mutation M292). The contract below is
**proposed in #1041 and not on base**; at `a39becf4` `POST /api/agency/searches` returns
`{results, pagination}` only (`server/app.ts:570`).

## 1. Contract this doc works against

From #1041's Contract section, quoted so the UI strings match the server:

- `flexDays` is optional on `POST /api/agency/searches`: integer `0..3`, default `0`.
  Anything else answers `400 VALIDATION_FAILED` with `fields.flexDays`.
- With `flexDays > 0` the response for the requested dates is **unchanged** and gains
  `dateOptions: [{checkIn, checkOut, nights, minTotal, currency, offerCount}]`, one entry per shift
  from `-N` to `+N`, keeping the same number of nights.
- Each shift uses the same eligibility, stay restrictions (min stay, release, max stay S1-213) and
  pricing as the requested date. Shifts in the past are left out.
- `flexDays 0` or absent -> **no `dateOptions` key**, so old clients and old tests are unaffected.

Route today: `server/app.ts:411` (`sub_agency` + `system_admin`), limits `server/validation.ts:7`
(`MAX_ROOMS = 5`, `MAX_NIGHTS = 60`), `DEFAULT_MAX_STAY_NIGHTS = 21` at `server/app.ts:319`,
`stayRestriction()` at `:321`. Result rows already carry a formatted money pair
`total` + `currency` (`server/app.ts:393-394`), which is why `minTotal` should use the same
formatting as `total`, not a raw minor-unit integer.

## 2. Key table `search.flex.*`

Dictionary at base: 285 keys per language, identical key sets (`web/i18n.js`, imported with node).
There is **no** `search.flex.*` key today: `grep -c '"search\.flex\.' web/i18n.js` = 0, so the whole
family below is new. Keys sit next to the existing search block (`search.noResults` is
`web/i18n.js:259` EN / `:519` TR / `:792` AR / `:1079` RU).

Placeholders use the existing `{name}` convention. `t()` (`web/i18n.js:1140`) is a flat map read with
**no interpolation helper**, so the caller must replace `{n}` / `{currency}` / `{nights}` itself, or a
future `fmt()` must land first. A key rendered without the replace shows `{n}` literally.

| key | EN | TR | AR | RU |
|---|---|---|---|---|
| `search.flex.title` | Flexible dates | Esnek tarihler | تواريخ مرنة | Гибкие даты |
| `search.flex.option` | {n} days | {n} gün | {n} أيام | {n} дней |
| `search.flex.before` | {n} days before | {n} gün önce | {n} أيام قبل | {n} дней раньше |
| `search.flex.after` | {n} days after | {n} gün sonra | {n} أيام بعد | {n} дней позже |
| `search.flex.cheapest` | Cheapest on this date | Bu tarihte en ucuz | الأرخص في هذا التاريخ | Дешевле всего в эту дату |
| `search.flex.noOffer` | No offer on this date | Bu tarihte teklif yok | لا يوجد عرض في هذا التاريخ | На эту дату предложений нет |
| `search.flex.pastHidden` | Past dates are not shown | Geçmiş tarihler gösterilmez | التواريخ الماضية غير معروضة | Прошедшие даты не показываются |
| `search.flex.sameNights` | {nights} nights, same rooms | {nights} gece, aynı odalar | {nights} ليالٍ، نفس الغرف | {nights} ночей, те же номера |
| `search.flex.offers` | {n} offers | {n} teklif | {n} عروض | {n} предложений |
| `search.flex.currencyNote` | Prices in {currency} | Fiyatlar {currency} | الأسعار بعملة {currency} | Цены в {currency} |

Notes on the rows:

- `search.flex.option` is the strip label. Use it only when the direction is obvious from position;
  `before` / `after` exist for the two ends of the strip and for screen readers.
- `search.flex.noOffer` is a **row state**, not an error. A shift with `offerCount = 0` is a valid
  answer (the date is sellable but nothing is available), so the text must not read as a failure.
- `search.flex.pastHidden` is the only place the past-shift rule is explained. Put it as a hint under
  the strip, once, not per row. The server already drops those entries, so the UI never sees them.
- `search.flex.currencyNote`: at base the search result is EUR-only (`server/app.ts:394` hardcodes
  `currency: "EUR"`), so in the pilot this reads "Prices in EUR". Keep `{currency}` so a later
  multi-currency change does not need a new key.
- RU plurals: `{n} дней` is the genitive plural used for 5+ and for 11-14. Forms 1 (день), 2-4 (дня)
  need a plural helper that `t()` does not have today. Until it exists, ship the genitive plural and
  accept "1 дней" as a known defect; do not fake it with a second key.
- AR: `{n} أيام` is the plural used after 3-10; Arabic also has dual and 11+ forms. Same decision as
  RU - one form for the pilot, flag it in the UI task.

### 2.1 Right-to-left notes for the AR pass

- The date strip runs left-to-right in LTR and **right-to-left** in AR. Do not reverse the data: the
  dates stay in chronological order, `dir="rtl"` flips the visual order. A `-N` row must still sit
  earlier than the requested date, on the right in AR.
- `search.flex.before` / `after` exist because a flipped strip makes an arrow ambiguous. Text beats
  an arrow in RTL.
- `{currency}` is a Latin ISO code (EUR). Wrap it in a `dir="ltr"` span or the bidi algorithm moves
  it into the Arabic sentence flow.
- Do not apply `text-transform: uppercase` or `letter-spacing` to AR strings: both break Arabic
  joining. This is the same rule the corporate-site AR pass recorded (`docs/analysis/SITE_I18N_AR_RU.md`, PR #773).
- The cheapest badge sits at the row end. Use logical properties (`inset-inline-end`), not `right`.

## 3. Pilot scenarios

IDs S134-S139 are free in the pilot series (S123-S133 belong to `docs/pilot/PILOT_DEPT_SCENARIOS.md`, PR #992). Preconditions
for all six: a DMC login with an active contract for at least two hotels, a rate plan with allotment
on the requested date plus the two shifts used, and the flex UI present (it is not at base).

| ID | Input | Expected | Anchor |
|---|---|---|---|
| S134 | `flexDays` absent, then `flexDays: 0` | No strip; response has no `dateOptions` key at all. Old client behaviour byte-identical apart from `quoteId`-style tokens | #1041 contract; `server/app.ts:570` today |
| S135 | `flexDays: 2`, one offer on the requested date and on both neighbours | Strip shows 5 entries `-2..+2`, `minTotal` for the requested date equals the `total` of a normal search for the same date and rooms | #1041 SRCH-3.2-flex a |
| S136 | `flexDays: 3`, requested date `today+1` | Only 4 entries: the two past shifts (`-3`, `-2`) are dropped; strip starts at the requested date or the first future shift | #1041 SRCH-3.2-flex b; `pastHidden` hint |
| S137 | `flexDays: 2`, one shifted date has `allotment = 0` (stop-sale on that night) | That entry returns `offerCount: 0`; the UI shows `search.flex.noOffer` and the strip keeps the other four usable | #1041 SRCH-3.2-flex c |
| S138 | `flexDays: 2`, hotel contract `min_stay = 3`, requested stay 2 nights | Every entry that would break the min-stay rule is left out of `dateOptions` or returns `offerCount: 0`; the requested date itself must still behave exactly as today | #1041 SRCH-3.2-flex c; `server/app.ts:321` |
| S139 | `flexDays: 4` and `flexDays: "x"` | `400 {"error":"VALIDATION_FAILED","fields":{"flexDays":"..."}}`; the UI shows the field error, never an empty strip | #1041 SRCH-3.2-flex d |

Notes for the tester:

- "Same nights" is the invariant. A shift moves both dates; it never shortens the stay. A strip entry
  whose `nights` differs from the requested stay is a bug, not a variant.
- Compare `minTotal` against a **normal search for that date**, not against the current page's
  cheapest card: filters and paging run after winner selection, so the two numbers come from
  different sets (see `docs/analysis/SEARCH-GAP.md`, PR #728).
- Allotment is per night: one missing `inventory_daily` row also drops an offer, so a "no offer" row
  can be a data hole rather than a stop-sale. Check both before writing a defect.

## 4. Open questions for the UI task

1. **What does "cheapest" measure?** `minTotal` is per date across all eligible offers. The badge
   reads "Cheapest on this date", so the strip should mark the single cheapest date, not per-hotel
   cheapest. Confirm before the badge ships.
2. **Zero-offer rows: show or hide?** The contract returns them (`offerCount: 0`). Hiding them keeps
   the strip short but makes a 5-entry answer look like 2 dates; showing them costs one translation
   row (`noOffer`). Recommendation: show, greyed, because the tester needs to see the stop-sale case.
3. **Cost.** `loadCandidates` (`server/app.ts:289`) runs once per shift, so `flexDays: 3` is up to 7
   queries. The search p95 gate (`infra/scripts/perf-booking-p95.ts`, 500 ms) was already red on a
   recent head (#774), so the UI must not call the search twice (strip + results). Ask #1041 for the
   measured p95 at `flexDays: 3` before the strip becomes default-on.
4. **Filters and paging interaction.** #747 adds `server/search-filters.ts` on the same route. Does
   `dateOptions` respect the active filters, or only the base eligibility? The contract says
   "same eligibility and pricing", not "same filters". Decide for the pilot: strip ignores filters,
   cards apply them.
5. **AR ordering and the `{n}` digits.** Latin digits in an RTL strip are acceptable and match the
   rest of the app; confirm with the AR reviewer that `-2` keeps its minus sign on the left.
6. **Placeholder rendering.** `t()` has no interpolation (`web/i18n.js:1140`), so four of these keys
   render `{n}` literally until the caller replaces it. If the UI task lands before a `fmt()` helper,
   the strip must do `t("search.flex.option").replace("{n}", String(n))` at every call site.

## 5. Evidence table

| Item | Anchor | Status |
|---|---|---|
| Flexible-date clause | spec `docs/Cloude_Book4me_Arama_Motoru_Teknik_Sartname.md:71` (§3.2) | spec text only, no behaviour |
| Search route | `server/app.ts:411` (`sub_agency`, `system_admin`) | on base |
| Response today | `server/app.ts:570` `{results, pagination}` | on base, no `dateOptions` |
| Money formatting to copy | `server/app.ts:393-394` `total` + `currency` | on base, EUR hardcoded |
| Stay limits | `server/validation.ts:7`, `server/app.ts:319`, `:321` | on base (S1-213) |
| `flexDays` contract, tests, M292 | #1041 (branch `feature/search-flex-1`) | proposed, not on base |
| Existing search keys | `web/i18n.js:259/519/792/1079` | 285 keys per language, no `search.flex.*` |
| Interpolation | `web/i18n.js:1140` `t(key, locale)` | flat map, no `{n}` helper |
| Search filters on the same route | PR #747 `server/search-filters.ts` | open, merge order matters |
| Search p95 gate | `infra/scripts/perf-booking-p95.ts`, gate `docs/PRODUCTION_READINESS.md` §6 | 500 ms, red on #774 at 25 Nov |

## 6. What this doc does not do

- It does not add the keys to `web/i18n.js`: the CSV/key transfer belongs to the UI task, and this
  lane does not edit `web/`.
- It does not define the strip layout, only the text and the two ordering rules (chronological data,
  `dir="rtl"` visual flip).
- It does not decide whether flex search is default-on. That is a product call after the p95 number
  from #1041 is known.
