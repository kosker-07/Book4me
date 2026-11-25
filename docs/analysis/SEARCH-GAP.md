# SEARCH-GAP — search engine feature gap (spec vs base)

Analysis only. Base `claude/clever-thompson-awnwcc` @ `867d71c`, read 25 Nov 2026.
Spec: `docs/Cloude_Book4me_Arama_Motoru_Teknik_Sartname.md` (237 lines, §3 UI, §8 errors, §11 acceptance)
plus `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` §S1.16 (package tab) and §S1.24 (search rules,
`S1-210..215`, line 296).

This file reuses, not repeats: PR #670 `docs/analysis/UI_SEARCH_REDESIGN.md` for the redesign proposal and
PR #687 `docs/analysis/S1-16-S1-24-GAP.md` for the §S1.16/§S1.24 clause table. Where a row needs a design
answer, it points at #670.

## 0. What I could and could not observe on staging

Public probes of `https://agent.bed4book.com` returned `/ready` 200, `/app/` 200, `/` 404,
`/api/health` 404 — the same as the 2026-11-23 reading. **I have no staging credentials**, so I could not
click through the search as operator / DMC / sub-agency and I took no screenshots. The "today" column
below is therefore read from base code and from the public probes, and each row carries `file:line`. If the
owner wants role-by-role screenshots, the local harness in `AGENTS.md` produces them
(`tools/ui-shots.e2e.mjs`, 136 PNGs); that is one run plus DB seeding, not a doc edit.

## 1. Row-by-row

| Spec clause | What base does today | Gap / state | Open PR or lane |
| --- | --- | --- | --- |
| **Product tabs**: hotel, package, transfer, tour, flight (§3 UI tabs; S1.16) | Five tabs render — `web/app.js:1934-1940` (`Oteller`, `Paketler`, `Transfer`, `Turlar`, `Uçuşlar`) — but only the hotel tab has a real panel. Package, transfer, tour and flight are `compactProductPanel(...)` stubs whose submit writes "servis bağlı değil" (`:1789-1796`) | Tabs exist, 4 of 5 have no backend. Honest tab state is the single biggest credibility gap in the UI | #551 (flight contracts) for flight; §S1.16 package search is unbuilt (see PR #687) |
| **Destination autocomplete** (§3.1; #287 / PR #349) | `attachSearchSuggestions()` (`web/app.js:1580-1590`) suggests only values typed in this browser session: the comment says "use only values entered in this browser session", and the box is fed from local input history, not from a location index. The location field itself is labelled "sonuçlarda filtrelenir" (`:1981`) — it filters the *returned* list client-side | No geo index, no country/city/region/landmark/airport typing, no typo tolerance, no transliteration, no popular searches. #349 is the build path | PR #349 (`#287`) |
| **Dates and nights** (§3.2; S1-213) | One range input (`search-dates`, `web/app.js:1987`) with `bed4bookDateRange()` and a default of +1/+4 days. Server bounds: `server/validation.ts:7` `MAX_NIGHTS = 60`, while `server/app.ts:319` `DEFAULT_MAX_STAY_NIGHTS = 21` | Two different stay limits coexist (60 vs 21). Flexible-date search does not exist. Exit-before-entry validation exists in the range widget only | Server lane: agree one limit and enforce it (`S1-213` says 21) |
| **Rooms and guests** (§3.2; S1-210/211) | `stayRoomPicker(searchRooms, "search")` (`web/app.js:1993`) supports multiple rooms; `server/validation.ts:7,40` caps at `MAX_ROOMS = 5`, `MAX_PER_ROOM = 10`, and requires one adult per room (`:42`). Child ages: the picker passes `roomOccupancies` (`:44-46`) | Rooms/guests are real and validated. Child-age entry exists in the occupancy shape but the hotel form shows only counts; there is no per-child age row in the compact form | UI lane: per-child age inputs; server already accepts the array |
| **Nationality and residence** (§3.2; market rules) | `residenceCountryField("search-residence")` (`web/app.js:1990`, helper `:1636`) plus a nationality `<details>` block defaulting to `TR` (`:1995-1999`). Market/nationality gating is enforced server-side in the search path | Present and enforced. Weak UX: nationality is inside a collapsed `<details>` with a one-line summary, so a wrong default `TR` is easy to miss and it silently changes the market | #670 proposes hoisting it into the toolbar as a visible field |
| **Filters and sorting** (§3.3) | Sorting is decorative: one `<select>` with a single option "En iyi fiyat" (`web/app.js:1458-1462`). No filter taxonomy for price range, stars, guest score, board, free cancellation, payment timing, distance or facilities. Filtering that does happen is the client-side location text match | Almost everything in §3.3 is missing, including the spec's rule that unknown supplier attributes must not be treated as present or absent. Sorting by price/score/distance does not exist | UI + server lane; #670 covers the layout, but the filter data must come from the normalized offer |
| **Result card content** (§3.4) | Card shows hotel name, location, category, room name, board, dates, nights, rooms and occupancy (`web/app.js:2237-2258`), then a price block and a `Rezervasyon` button. One `<article data-testid="result-card">` **per offer** (`:2293`) | Missing from the card: cancellation condition, taxes-included total as a separate line, currency label, guest score, image/content, and an explicit "price valid until" (the quote TTL is 30 min, `server/quotes.ts:6`). A hotel with 3 rates appears 3 times, which reads as 3 hotels | #670 groups offers per hotel; that grouping needs no server change |
| **Map** (§3.1 coordinate/map-area search, §3.3 map filter) | Nothing. `grep -n "leaflet\|mapbox\|L\.map\|osm" web/*.js tools/build.js` returns zero hits; the 40 `map` hits in `web/app.js` are `Array.prototype.map` | No map view, no map-area filter, no distance filter. Coordinates are not part of the search request | New build; needs a geo provider decision first (cost/licence) |
| **Speed of first results** (S1-215; §7) | Search is one synchronous `POST /api/agency/searches` (`server/app.ts:411`) that resolves every supplier before responding; paging is applied **after** winner selection. No streaming, no skeleton, no partial-results state | "First result in a few seconds" is a server architecture change, not a UI spinner. #670 says the same; this row confirms it at base | Server lane |
| **Empty and error states** (§8) | Empty: a single line "Bu koşullarda sonuç bulunamadı." (`web/app.js:2235`). No distinction between "no valid offer", "all suppliers timed out" and "partial results". `search.noResults` exists in the dictionary (`web/i18n.js:257`) and is not used here (the empty state is a hardcoded Turkish literal) | §8 requires three distinct visible states (no offer / technical failure / partial). Only one exists, and it is not translated | UI lane, small; #670 item |
| **Saved state / own URL** (§3.4 UX; PR #599) | `localStorage` appears twice in the whole of `web/app.js`; search parameters are not encoded in the URL and a reload loses the search. `searchRooms` is a module variable (`web/app.js:168`) | No deep link to a result set, no back/forward, no "share this search". PR #599 is the path | PR #599 |

## 2. Server-side rules that the UI cannot fix

These are outside §3 but decide whether the UI can be honest. They come from the same spec (§2.2, §11) and
are already tabulated in PR #687; repeated here only because the search UI depends on them.

- Winner-only: one normalized lowest total wins, and non-winners are not offered as alternatives. Paging
  after selection means the UI cannot show "more options" that the booking flow would reject.
- Recheck is winner-only; a failed recheck must not silently fall through to the second offer.
- A quote is valid 30 minutes (`server/quotes.ts:6`, `QUOTE_TTL_SECONDS = 30 * 60`) while spec #572 §3/§8
  says 15. The UI has no countdown and no re-price path, so the user learns about expiry only at booking
  (`web/app.js:2462` has one generic sentence for `PRICE_CHANGED` / `ALLOTMENT_UNAVAILABLE` /
  `QUOTE_EXPIRED`).
- Live Hotelbeds search is `system_admin` only (`web/app.js:2009-2010` `canSearchHotelbeds`), so a
  DMC-visible "hotels" tab currently searches the internal inventory only. Any marketing claim about live
  supplier coverage is false today.

## 3. Ranked top 10 (impact on "poor interface and poor features")

| # | Missing or broken | Spec ID | Lane |
| --- | --- | --- | --- |
| 1 | Four of five product tabs have no backend; submit writes "service not connected" | §3 UI tabs, S1-160..163 | server (flight #551 first) |
| 2 | No destination/geo autocomplete or location index; the "location" box only filters returned rows | §3.1, #287 | server + UI (#349) |
| 3 | Filters are absent (price, stars, board, cancellation, payment, facilities, distance) | §3.3 | server (offer fields) then UI |
| 4 | Sorting is a one-option select — it does nothing | §3.3 | UI, small |
| 5 | One card per offer, so a hotel repeats; card lacks cancellation/tax/score | §3.4 | UI (#670 grouping) |
| 6 | No map view, no map-area or distance search | §3.1, §3.3 | server (geo provider) |
| 7 | One empty state for three different §8 conditions; hardcoded Turkish, untranslated | §8 | UI + i18n |
| 8 | Search state is not in the URL and is lost on reload | §3.4, PR #599 | UI |
| 9 | First results require every supplier to answer; no partial-results state | S1-215, §7 | server |
| 10 | Two stay limits (60 vs 21 nights) and no flexible-date search | S1-213, §3.2 | server (pick one), then UI |

Items 3, 4, 5, 7, 8 are UI-only and small. Items 1, 2, 6, 9 need server work. Item 10 is a decision plus a
one-line change.

## 4. Questions for the owner

1. Should the four stub tabs stay visible with a "coming soon" badge, or be hidden until their backend
   exists? Hiding them is a one-line change and removes the "service not connected" message.
2. Is 21 nights the product limit (S1-213) or 60 (`server/validation.ts:7`)? The UI must show one number.
3. Do you want the role-by-role screenshot pass on the local harness (about 15 minutes of setup), or is the
   code-level evidence in §1 enough for this round?
