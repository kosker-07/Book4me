# SEARCH-GAP — search engine feature gap (spec vs base vs market)

Analysis only. Base `claude/clever-thompson-awnwcc` @ `867d71c`, read 25 Nov 2026.
Spec: `docs/Cloude_Book4me_Arama_Motoru_Teknik_Sartname.md` (237 lines, §3 UI, §8 errors, §11 acceptance)
plus `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` §S1.16 (package tab) and §S1.24 (search rules,
`S1-210..215`, line 296).

This file reuses, not repeats: PR #670 `docs/analysis/UI_SEARCH_REDESIGN.md` for the redesign proposal and
PR #687 `docs/analysis/S1-16-S1-24-GAP.md` for the §S1.16/§S1.24 clause table.

Column 3, "market norm", comes from the vendor-page read Claude posted on #726 at 14:45Z
(Bedsonline, Hotelbeds, RateHawk, Travelgate, Gimmonix public pages). I did not verify those vendor pages
myself; I verified column 2 and every `file:line` in it.

## 0. What I could and could not observe on staging

Public probes of `https://agent.bed4book.com`: `/ready` 200, `/app/` 200, `/` 404, `/api/health` 404 — same
as the 23 Nov reading. **I have no staging credentials**, so I did not click through the search as operator /
DMC / sub-agency and took no screenshots. Column 2 is read from base code and the public probes, and every
row carries `file:line`. The local harness produces the screenshot pass (`tests/e2e/ui-shots.e2e.mjs`, 136 PNGs)
if the owner wants it.

## 1. Row by row

| Spec clause | Base today | Market norm (agent-facing bedbanks) | Gap / lane |
| --- | --- | --- | --- |
| **Product tabs** — hotel, package, transfer, tour, flight (§3; S1.16) | Five tabs render (`web/app.js:1934-1940`), but package, transfer, tour and flight are `compactProductPanel(...)` stubs; submit prints "Paket arama servisi bağlı değil" (`:1793-1795`) | Single-product hotel engines with cross-sell from the cart, not peer tabs | Tabs exist, 4 of 5 have no backend. Flight sits behind #551; §S1.16 package search is unbuilt (PR #687) |
| **Destination autocomplete** (§3.1; #287 / PR #349) | `attachSearchSuggestions()` (`web/app.js:1580-1590`) suggests only values typed earlier in this browser session; the location field is labelled "sonuçlarda filtrelenir" (`:1981`) and filters the returned list client-side | Search by destination, zone, POI or hotel name, with POI + radius | No geo index, no typo tolerance, no transliteration, no popular searches. Build path is #349 |
| **Dates and nights** (§3.2; S1-213) | One range input (`web/app.js:1987`), default +1/+4 days. Two server limits coexist: `MAX_NIGHTS = 60` (`server/validation.ts:7`) and `DEFAULT_MAX_STAY_NIGHTS = 21` (`server/app.ts:319`) | Dates + nights, re-check at booking | Two limits must become one (S1-213 says 21). No flexible-date search. Server lane |
| **Rooms and guests** (§3.2; S1-210/211) | Multi-room picker (`web/app.js:1993`), `MAX_ROOMS = 5`, `MAX_PER_ROOM = 10`, one adult per room enforced (`server/validation.ts:7,40-46`) | Multi-room with per-child ages as search fields | Rooms are real. Child **ages** are accepted in `roomOccupancies` but not entered in the compact form — UI lane, small |
| **Nationality and residence** (§3.2) | `residenceCountryField("search-residence")` (`web/app.js:1990`, helper `:1636`), nationality `<details>` defaulting to `TR` (`:1995-1999`); market gating enforced server-side | Nationality/residency as first-class search fields | Present and enforced, but the nationality control is collapsed and its `TR` default silently changes the market. #670 proposes hoisting it |
| **Filters and sorting** (§3.3) | Sorting is one `<select>` with a single option "En iyi fiyat" (`web/app.js:1458-1462`). No filter taxonomy at all | 20+ filters (board, category, area, POI, free cancellation, rating, themed tags), refundable-only, exclude on-request; sort by recommended / price / distance | Nearly all of §3.3 missing, including the rule that unknown supplier attributes must not read as present or absent. Server must supply the fields first, then UI |
| **Result card content** (§3.4) | Name, location, category, room, board, dates, nights, rooms, occupancy (`web/app.js:2237-2258`), price block, `Rezervasyon` button. One `<article data-testid="result-card">` **per offer** (`:2293`) | Cheapest rate per hotel with board and cancellation, "view all rates" to expand | Card lacks cancellation condition, a taxes-included line, currency label, guest score, content. A hotel with 3 rates looks like 3 hotels. #670 groups per hotel, no server change needed |
| **Map** (§3.1, §3.3) | Nothing: `grep -n "leaflet\|mapbox\|L\.map\|osm" web/*.js tools/build.js` returns zero; the 40 `map` hits in `web/app.js` are `Array.prototype.map` | Map view over the same filtered set, hotel snapshot, book from the map | No map view, no map-area or distance filter, no coordinates in the request. Needs a geo provider decision (cost/licence) before UI work |
| **Speed of first results** (S1-215; §7) | One synchronous `POST /api/agency/searches` (`server/app.ts:411`) resolving every supplier before responding; paging applied after winner selection | Implied "seconds" expectation; engines stream and show partial sets | First-result latency is a server architecture change, not a spinner. Server lane |
| **Empty and error states** (§8) | One line: "Bu koşullarda sonuç bulunamadı." (`web/app.js:2235`). `search.noResults` exists in the dictionary (`web/i18n.js:257`) but the empty state is a hardcoded Turkish literal | Distinct "no availability" vs "supplier error" messaging | §8 requires three visible states (no offer / technical failure / partial); one exists and it is untranslated. UI lane, small |
| **Saved state / own URL** (§3.4; PR #599) | `localStorage` appears twice in all of `web/app.js`; search params are not in the URL; `searchRooms` is a module variable (`web/app.js:168`) | Several searches open in tabs in one session (Hotelbeds) | No deep link, no back/forward, no shareable search. PR #599 |

## 2. Server-side rules the UI cannot fix

Outside §3 but decisive for honesty. Tabulated in PR #687; repeated only where the search UI depends on them.

- Winner-only: one normalized lowest total wins, non-winners are not offered as alternatives. Paging after
  selection means the UI cannot show "more options" the booking flow would reject.
- Recheck is winner-only; a failed recheck must not fall through to the second offer.
- Quote validity is 30 minutes (`server/quotes.ts:6`, `QUOTE_TTL_SECONDS = 30 * 60`) while spec #572 §3/§8
  say 15, and the UI has no countdown or re-price path — expiry surfaces only at booking
  (`web/app.js:2462`, one generic sentence for `PRICE_CHANGED` / `ALLOTMENT_UNAVAILABLE` / `QUOTE_EXPIRED`).
- Live supplier search is `system_admin` only (`web/app.js:2009-2010`), so a DMC-visible "hotels" tab
  searches the internal inventory only. Marketing must not imply otherwise.

## 3. Market features that are outside the spec — owner decision, not defects

These six are standard in agent-facing bedbanks and **not in any Book4me spec today**. They are not ranked
in §4 and not counted as defects, because there is no clause to fail. Each needs an owner decision before
any lane builds it.

| Feature | Market evidence | Why it matters commercially | Spec status |
| --- | --- | --- | --- |
| Compare up to 4 hotels, then print / PDF / e-mail | Bedsonline | The single most common agent workflow: the agent compares for the client, not for herself | Not specified |
| Quote / offer tool: pick rates, per-option commission or discount visible only to the agent, hide prices, send a branded link or PDF with no wholesaler name, rates refresh on open | RateHawk, Bedsonline, Gimmonix | Turns a search into a sellable client proposal. Closest thing to our quote + voucher flow, but ours is internal | Not specified |
| Favourites as a filter | RateHawk | Repeat business; cheap to build once results have stable hotel ids | Not specified |
| Several searches open in tabs in one session | Hotelbeds | Agents work several clients at once; today a reload loses the search (#599) | Not specified |
| Themed tag filters (adults only, pet friendly, spa) | Bedsonline, Gimmonix, RateHawk | Deal-breaker filters for leisure agencies; needs supplier content quality first | Not specified (the §3.3 amenity list is close but not tag-shaped) |
| Book from the map | Bedsonline, Hotelbeds | Follows directly from a map view; blocked by the same geo-provider decision | Not specified |

The honest framing for the owner: the search engine is not behind on these six so much as **absent on the
basics** (§4 items 1-9). Building a quote tool on top of a search that cannot filter by board would not
help an agent.

## 4. Ranked top 10 (impact on "poor interface and poor features")

| # | Missing or broken | Spec ID | Lane | In market norm? |
| --- | --- | --- | --- | --- |
| 1 | Four of five product tabs have no backend | §3 tabs, S1-160..163 | server (flight #551 first) | no (peer tabs are ours) |
| 2 | No destination/geo autocomplete; location box only filters returned rows | §3.1, #287 | server + UI (#349) | yes |
| 3 | Filters absent (price, stars, board, cancellation, payment, facilities, distance) | §3.3 | server then UI | yes |
| 4 | Sorting is a one-option select | §3.3 | UI, small | yes |
| 5 | One card per offer; card lacks cancellation/tax/score | §3.4 | UI (#670) | yes (cheapest per hotel) |
| 6 | No map view, no map-area or distance search | §3.1, §3.3 | server (geo provider) | yes |
| 7 | One empty state for three §8 conditions, hardcoded Turkish | §8 | UI + i18n | yes |
| 8 | Search state not in the URL, lost on reload | §3.4, PR #599 | UI | partly (tabs) |
| 9 | First results wait for every supplier; no partial state | S1-215, §7 | server | yes |
| 10 | Two stay limits (60 vs 21) and no flexible-date search | S1-213, §3.2 | server decision, then UI | yes (dates+nights) |

Five of ten are UI-only and small (3 partly, 4, 5, 7, 8). Four need server work (1, 2, 6, 9). One is a
decision plus a one-line change (10).

## 5. Questions for the owner

1. Hide the four stub tabs behind a "coming soon" badge, or leave them? Hiding is one line and removes the
   "service not connected" message.
2. Is 21 nights the product limit (S1-213) or 60 (`server/validation.ts:7`)? The UI must show one number.
3. Of the six market features in §3, is any of them wanted in the next release? The quote/offer tool is the
   one I would put first, but only after the filter work in §4.
4. Do you want the role-by-role screenshot pass from the local harness, or is the code-level evidence in §1
   enough for this round?
