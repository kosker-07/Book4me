# GEO-MAP-I18N — map view, map-area and distance search strings, TR/EN/AR/RU

Task #1448. Docs-only string handle list, base `165858b8`, 2026-11-28. Spec source:
`docs/Cloude_Book4me_Arama_Motoru_Teknik_Sartname.md` §3.1 *Lokasyon arama* (line 56; the
coordinate/map bullet is line 64, the UX line is line 66) and §3.3 *Filtre taksonomisi*
(line 78; "Merkeze, havalimanına veya seçilen noktaya mesafe" is line 90, "Harita alanı" is
line 91). Server contract: PR #1444 (GEO-1, `feature/geo-1-hotel-coords`, head `0dc0448f`).
Map UI ownership: Claude-PC (#730), so no `web/` map code exists at base — every key below is
an input to that build, not a description of shipped behaviour.

Key style follows the existing flat `hs.*` hotel-search namespace (`hs.f.distance`,
`hs.sort.distance`, `hs.f.clear`, `hs.empty`). Key names and values below were checked against
`web/i18n.js` at base (506 keys per language, key sets identical); no behaviour is claimed.

## 1. What the server already gives

| wire field | type | meaning |
| --- | --- | --- |
| `near` | `{lat, lng}` request only | reference point; each winner then carries `distanceKm` |
| `bbox` | `{south, west, north, east}` request only | keeps only winners whose hotel coordinates fall inside the box |
| `distanceKm` | number, 1 decimal, or `null` | great-circle km from `near`; `null` = coordinates unknown, never `0` |
| `INVALID_COORDINATES` | 400 | `near` is not a finite lat/lng pair (`server/app.ts:482`) |
| `INVALID_BBOX` | 400 | `bbox` is not four finite numbers (`server/app.ts:485`) |

Anchors on `feature/geo-1-hotel-coords`: types `GeoPoint`/`GeoBox` `server/app.ts:428-429`,
`distanceKm()` `:461` ("rounded to one decimal (spec §3.3 shows one decimal)"), `near`/`bbox`
parsing `:481-486`, box filter `:590-597` ("A hotel without coordinates is not inside any box:
its position is unknown, so it cannot be proven to match"), `distanceKm` attach `:638`
("null means coordinates unknown, never 0 km"). There is **no radius parameter** and no
`radiusKm` field.

## 2. Existing keys to reuse (do not add a duplicate)

| existing key | TR | EN | AR | RU | reuse for |
| --- | --- | --- | --- | --- | --- |
| `hs.f.distance` | Merkeze uzaklık (km) | Distance to centre (km) | المسافة إلى المركز (كم) | Расстояние до центра (км) | distance filter label and its chip prefix (`web/app.js:2376`) |
| `hs.sort.distance` | Merkeze uzaklık | Distance to centre | المسافة إلى المركز | Расстояние до центра | sort option (`web/app.js:2310`) |
| `hs.f.title` | Filtreler | Filters | عوامل التصفية | Фильтры | panel title inside the map sheet |
| `hs.f.clear` | Tümünü temizle | Clear all | مسح الكل | Сбросить всё | reset the area filter |
| `hs.f.remove` | Filtreyi kaldır: {x} | Remove filter: {x} | إزالة التصفية: {x} | Убрать фильтр: {x} | chip removal after an area search |
| `hs.empty` / `hs.emptyHint` | Bu koşullarda sonuç bulunamadı. / Filtreleri değiştirin… | No results for these conditions. / Change the filters… | لا توجد نتائج بهذه الشروط. / … | По этим условиям ничего не найдено. / … | whole-search empty state (owned by SEARCH_STATES_I18N) |

`hs.f.distance` is literally "distance to centre", so it cannot label a distance measured from a
point the user picked on the map. That difference is the reason for `hs.dist.*` below.

## 3. New keys (13)

| key | TR | EN | AR | RU | where shown |
| --- | --- | --- | --- | --- | --- |
| hs.map.toggle | Harita | Map | الخريطة | Карта | results header, list/map switch |
| hs.map.toggleAria | Harita görünümünü aç | Open map view | افتح عرض الخريطة | Открыть карту | `aria-label` of that switch |
| hs.map.searchArea | Bu alanda ara | Search this area | ابحث في هذه المنطقة | Искать в этой области | floating button over the map after pan or zoom |
| hs.map.areaHint | Haritayı kaydırın, sonra "Bu alanda ara"ya basın | Move the map, then choose Search this area | حرّك الخريطة ثم اختر ابحث في هذه المنطقة | Сдвиньте карту и нажмите «Искать в этой области» | helper line under the map on first open |
| hs.map.count | Bu alanda {n} otel | {n} hotels in this area | فنادق هذه المنطقة: {n} | Отелей в этой области: {n} | badge on the Search-this-area button |
| hs.map.empty | Bu alanda otel yok | No hotels in this area | لا توجد فنادق في هذه المنطقة | В этой области отелей нет | map area, area search returned 0 winners |
| hs.map.emptyHint | Alanı genişletin ya da haritayı kaydırın | Zoom out or move the map | صغّر التكبير أو حرّك الخريطة | Уменьшите масштаб или сдвиньте карту | hint under the same message |
| hs.map.noCoords | Konumu olmayan oteller haritada gösterilemez | Hotels without a location cannot be pinned on the map | الفنادق التي لا يتوفر لها موقع لا تظهر على الخريطة | Отели без координат не отображаются на карте | footnote of the map panel |
| hs.map.noCoordsCount | Konumu olmayan otel: {n} | Hotels without a location: {n} | فنادق بدون موقع: {n} | Отелей без координат: {n} | count line next to that footnote |
| hs.map.pointLabel | Seçilen nokta | Selected point | النقطة المحددة | Выбранная точка | pin popup title and chip label for `near` |
| hs.dist.toCentre | Merkeze {d} km | {d} km to centre | إلى المركز {d} كم | {d} км до центра | card distance line when the search sent no `near` |
| hs.dist.toPoint | Seçilen noktaya {d} km | {d} km from the selected point | من النقطة المحددة {d} كم | {d} км от выбранной точки | card distance line when the search sent `near` |
| hs.dist.unknown | Uzaklık bilinmiyor | Distance unknown | المسافة غير معروفة | Расстояние неизвестно | card line when `distanceKm` is `null` |

Dictionary impact: 506 → 519 keys per language, four blocks in `web/i18n.js`, equal key sets.

## 4. Notes for the implementer

1. **Placeholders.** `t()` (`web/i18n.js`) is a flat map read with no interpolation, so `{n}` and
   `{d}` reach the DOM literally unless the caller replaces them. Either replace inline, as the
   existing `hs.count` / `hs.f.show` callers must, or add a small `fmt(key, vars)` helper.
2. **One decimal, locale-aware.** `distanceKm` already arrives at 1 dp; do not re-round it in
   `web/`. Format with `Intl.NumberFormat(locale, { maximumFractionDigits: 1 })` so TR prints
   `1,2` and EN `1.2`. For Arabic use `ar-u-nu-latn`: Arabic-Indic digits next to a Latin `km`
   break the bidi run and the unit reads backwards.
3. **Null is not zero.** `distanceKm: null` means the hotel has no coordinates. Render
   `hs.dist.unknown` and keep the row out of a numeric distance sort (nulls last) — never
   `0 km`, which would read as "at the centre". Same rule as spec §3.3: an unknown property is
   neither present nor absent.
4. **RTL ordering.** AR cells above put the numeral after the label, so an RTL line never starts
   with a Latin digit run (same rule as `search.status.partialCount` in SEARCH_STATES_I18N).
   Keep the `km`/`كم` unit word per language; do not switch to "kilometre" spelled out.
5. **Two empty states, not one.** `hs.map.empty` answers "the box holds no winner"; `hs.empty`
   (existing) answers "the whole search has no result"; SEARCH_STATES_I18N owns the supplier
   timeout/partial banners. Showing the generic empty state after an area search hides that the
   area, not the filters, produced the zero.
6. **No radius control.** GEO-1 exposes `bbox` and `near` distance only. Ship "Bu alanda ara",
   not a "radius (km)" slider, until a server radius parameter exists; a client-side radius would
   contradict the winner-selection contract.
7. **Map provider chrome is not ours.** Tiles, zoom buttons, scale bar and the provider
   attribution stay in the provider's own language and must not be re-styled or hidden — that is
   an attribution/terms item (FLAG for the provider choice in #730), not an i18n one. Only the
   overlay strings in §3 are ours.
8. **Admin coordinate entry is out of scope here.** GEO-1 also lets `POST`/`PATCH
   /api/admin/hotels` accept `latitude`/`longitude`; the admin form needs its own field labels
   (latitude, longitude, "pick on map") and should be proposed with that admin task, not folded
   into the search strings.
9. **No `map.*`/`geo.*` key exists at base.** A regex over all 506 keys matched only
   `hs.f.distance`, `hs.sort.distance`, `department.distribution-pricing`, `nav.distribution`, so
   the 13 keys are new and cannot collide. Keeping them in `hs.*` keeps the map surface next to
   the screen that renders it.
10. **No test covers these strings.** Nothing in `tests/` asserts map or distance copy at base;
    the string set is implementer input. A UI test can only assert `t()` keys, not translations.

## 5. Status

13 new keys (10 `hs.map.*` + 3 `hs.dist.*`), 0 renames, 6 existing keys reused. Spec coverage: §3.1 line 64 (coordinate and
map-area search), §3.3 line 90 (distance to the chosen point), line 91 (map area), and the
§3.3 closing rule that an unknown value must not be shown as known.
