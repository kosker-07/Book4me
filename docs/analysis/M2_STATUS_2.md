# M2 STATUS 2 — hotel flow hardened (milestone Mon 14 Dec 2026)

Analysis only. Base `claude/clever-thompson-awnwcc` @ `a924b722`, read 2026-11-26 23:20 UTC.
Same tables as `docs/analysis/M2_STATUS.md` (PR #1002, measured at `93b06085`), re-measured at the
current base head with a "since 93b06085" column. Inputs: #729 (SEARCH-F1), #731 (DASH-1, closed),
the ranked top 10 of #726 (`SEARCH-GAP.md`, PR #728), and the §S1.24 rows the brief names
(#1068 flex dates, #444 S1-212). PR facts come from REST only (`pulls/<n>`,
`commits/<sha>/check-runs`, `actions/runs?head_sha=<sha>`); no `web/` or `server/` file was edited.

Spec anchors: `docs/Cloude_Book4me_Arama_Motoru_Teknik_Sartname.md` §3 (line 54), §7 (160), §8 (170);
`docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` S1.16 (line 195), S1.24 (line 330, test IDs 339).
Note: M2_STATUS cites `...Sartnamesi.md`; that path does not exist at base, the real file name is
`...Teknik_Sartname.md` (verified with `git cat-file -e`).

## 0. What moved since 93b06085

| Change | Evidence |
| --- | --- |
| Base moved twice: `93b06085` -> `dd1a077e` (#714, 21:02Z) -> `a924b722` (codemap bot). | `git log --oneline` on the base branch. |
| #714 (Hotelbeds UI) rewrote the search screen: `web/app.js` +117/-83, `web/i18n.js` +152/-0 (38 `hs.*` keys x 4 languages). | `git diff --numstat 93b06085..a924b722 -- web/app.js web/i18n.js`: 117/83 and 152/0. |
| The results empty state is no longer a hardcoded Turkish literal: it renders `t("hs.empty")` + `t("hs.emptyHint")` (`web/app.js:2256-2261`). | quoted lines. |
| The hotel-results sort select is 3 options in 4 languages (`hs.sort.low/high/name`, `web/app.js:2155-2161`; applied `:2247-2254`); the one-option "En iyi fiyat" select M2_STATUS item 4 cited is the package-tab placeholder (`:1464-1470`). | quoted lines at base. |
| Each offer card now prints a cancellation chip (`t("hs.cancel")`, `web/app.js:2284`). | quoted lines. |
| `server/app.ts` and `server/validation.ts` did **not** change in the move: `DEFAULT_MAX_STAY_NIGHTS = 21` is still `:319`, the search route still `:411`, `MAX_NIGHTS = 60` still `server/validation.ts:7`. | `git diff --stat 93b06085..a924b722 -- server/app.ts server/validation.ts` is empty. |

## 1. The two work items

| Item | State at a924b722 | Honest verdict |
| --- | --- | --- |
| **#729 SEARCH-F1** — offers carry every field the filter panel needs (§3.3) | PR **#747** `feature/search-f1-filter-data` @ `46e039f5`, OPEN, non-draft, **mergeable=false / dirty**, 10 files +712/-40. Exact-head CI: `server` success, `web` success, Graphify success (runs 45869460156 / 45869460145, 17:38Z). Claude comment 17:59Z: "ACCEPTED restored @46e039f5 ... **READY TO MERGE**". | **Accepted but stale.** The head is green and accepted; it went dirty when base moved to `a924b722` after 21:02Z, so it needs a base merge before the merger can take it. The filter panel itself is still unbuilt. |
| **#731 DASH-1** — role-scoped `GET /api/dashboard/summary` (S1.11, S1-111, S1-114) | Issue CLOSED; PR **#774** `feature/dash-1-summary` @ `5cd05bac`, OPEN, non-draft, **dirty**, 5 files +618/-47. Exact-head CI: `web` success, **`server` FAIL** (run 45860783628, 16:39Z). The failing step is not a test: "Basic performance smoke test (search p95 must stay under 500 ms)", job 140050935221. Newest verdict comment is REJECTED @ `6be6851` (25 Nov), i.e. no verdict at this head. | **Red at head for the same perf reason as before**, on a newer head than the one M2_STATUS analysed. The PR cannot merge red and it is now also dirty; the issue is already closed, so DASH-1 cannot be counted done at 14 Dec until a head is green. |

## 2. SEARCH-GAP top 10 at a924b722

Status vocabulary: **covered** = the behaviour exists at base and a test proves it, **in PR** = code on an
open PR head only, **partial** = part of it is at base, **nothing** = no code and no test.

| # | Item (#726) | Spec | Status at a924b722 | What is left | Since 93b06085 |
| --- | --- | --- | --- | --- | --- |
| 1 | Four of five product tabs have no backend | §3, S1-160..163 | **Nothing at base.** Package tab UI is tested (`tests/e2e/packages-search.e2e.mjs` S1-160a..d); no package search route on base (`grep` for `/api/*packages` search = 0). PR #551 `feature/fl1a-flight-contracts` @ `1d5ae522` is clean and green but adds only `server/flight-routes.ts` + `128_flight_contracts.sql` (contract CRUD), not flight search or sell. | Package, transfer, tour search routes; flight contract layer merges first | #551 head moved to `1d5ae522`, still clean; no search backend |
| 2 | No destination / geo autocomplete; location box filters returned rows only | §3.1, #287 | **In PR.** PR #349 `feature/loc1-location-lookup` @ `b7d92e1d`, OPEN, non-draft, **dirty**, 4 files +294/-33. Exact-head `server` + `web` success. Newest verdict ACCEPTED @ `4d0b8a8` (older sha). No UI caller on base. | Base merge, then wire the input; radius/POI needs a geo decision | head `4d0b9a80` -> `b7d92e1d`, now dirty |
| 3 | Filters absent (board, stars, cancellation, payment, facilities, distance) | §3.3 | **In PR (server half).** PR #747 adds the per-offer fields + facets; the panel is unbuilt. Key family decided in `I18N-KEYS-1` (`filters.*`, 27 keys). | Base merge of #747, then build the panel, then i18n | accepted at head, now dirty |
| 4 | Sorting is a one-option select | §3.3 | **Covered for the hotel flow.** `web/app.js:2155-2161` builds a 3-option select (`hs.sort.low/high/name`, 4 languages) and `:2247-2254` applies it. The single-option select (`:1464-1470`, "En iyi fiyat") belongs to the package-tab placeholder. | Nothing for hotel results; package tab keeps its placeholder until the package backend exists | **was "nothing"**; #714 i18n'd the 3 options |
| 5 | One card per offer; card lacks cancellation / tax / score | §3.4 | **Partial.** Still one `<article data-testid="result-card">` per offer and rate (`web/app.js:2327`). The card now prints a cancellation chip (`:2284`, `hs.cancel`) and board/category chips; there is no tax line and no supplier score key. | Group per hotel, add the tax line and a score | cancellation chip is new (#714) |
| 6 | No map view, no map-area or distance search | §3.1, §3.3 | **Nothing.** No map library in `web/` (`grep` for leaflet/openlayers/mapbox/google.maps = 0). | Geo provider decision (cost / licence) before any UI work | unchanged |
| 7 | One empty state for three §8 conditions, hardcoded Turkish | §8 | **Partial.** The results empty state is now i18n: `t("hs.empty")` + `t("hs.emptyHint")` (`web/app.js:2256-2261`), keyed in TR/EN/AR/RU. It is still one state for "no offer / supplier error / partial", and `search.noResults` (`web/i18n.js:297` en) still has no caller. | Three distinct states + keys; remove or wire `search.noResults` | **was "nothing + hardcoded Turkish"**; the hardcoded half is fixed |
| 8 | Search state not in the URL, lost on reload | §3.4 | **In PR.** PR #599 `feature/ui-5-search-state` @ `39a7ff9f`, OPEN, non-draft, **dirty**, 4 files +495/-66, `web` success (web-only paths, no server run). Verdict ACCEPTED @ this sha but explicitly "Not READY TO MERGE yet: T1 HOLD (product code)". | Base merge, clear the T1 HOLD, decide tab-vs-URL behaviour | now dirty against base |
| 9 | First results wait for every supplier; no partial state | S1-215, §7 | **Nothing.** One synchronous `POST /api/agency/searches` (`server/app.ts:411`) collects every result and answers once (`res.json({ results: [...results, ...supplierResults] ... })`, `:570`). | Streaming or two-phase response; server architecture | unchanged (app.ts did not move) |
| 10 | Two stay limits (60 vs 21), no flexible-date search | S1-213, §3.2 | **Partial, flex dates in PR.** `MAX_NIGHTS = 60` (`server/validation.ts:7`) still coexists with `DEFAULT_MAX_STAY_NIGHTS = 21` (`server/app.ts:319`); `tests/server/occupancy-booking.integration.test.ts:84` asserts the 21 default. Flexible dates: PR #1068 `feature/search-flex-1` @ `293a8a07`, clean, `server` + `web` green, ACCEPTED @ this sha. | Pick one limit (server decision); merge #1068 | **flex dates went from "nothing" to accepted PR** |

## 3. §S1.24 rows beyond the top 10

| Clause | State at a924b722 | Since 93b06085 |
| --- | --- | --- |
| **S1-212** check-in 15:00 + previous-night exception | PR **#444** `feature/sr1-check-in-1500` @ `9e3fb785`, OPEN, non-draft, **clean**, `server` + `web` green. Claude 22:59Z: "**READY TO MERGE @ 9e3fb785**. Head = ACCEPTED 513c0f9 + base a924b722 merge". Adds `tests/server/check-in-time.integration.test.ts`. | now clean and ready; it already carried the base merge |
| **S1-214** child price by contract age bands | Covered at base (`tests/server/child-age-bands.integration.test.ts`, `occupancy-pricing.test.ts`), unchanged | unchanged |
| **S1-215** first results within target | Item 9 above; the only measurement is the CI perf smoke that fails #774 | unchanged |

## 4. Count and 14 Dec risk

**Covered at base 1 (item 4) / in PR 3 (items 2, 3, 8) / partial 3 (items 5, 7, 10) / nothing 3 (items 1, 6, 9).**
M2_STATUS at `93b06085` read 0 / 3 / 7; the movement is item 4 now covered and items 5 and 7 moved
from "nothing" to "partial", both because of #714's search-screen rewrite. No item reached fully done.

The three most at risk for 14 Dec:

1. **The merge queue, not the code.** Four of the six PRs this milestone depends on are `dirty`
   against `a924b722` (#747, #774, #349, #599). #747 is accepted and green at its head but cannot be
   merged until a base merge lands; #599 additionally carries a T1 product HOLD. The 14 Dec date now
   depends on base merges, which is worker-independent work.
2. **DASH-1 / PR #774.** Red at head on the search-p95 smoke for the second head in a row (#1002 saw
   the same step at `1e8a3243`, now at `5cd05bac`). Either the dashboard queries really slow the
   search smoke or the gate is not stable on the runner; the issue is already closed, so nobody is
   driving it unless the perf step is re-run or bisected.
3. **Item 6, the map.** Still no provider decision, five days before the milestone. It is the item
   most likely to drop out silently.

Not in the top 10 but blocking the pilot: nothing here changes the single-winner price rule, tenant
scope or supplier identity hiding (S1-070); the row-level checks stay on PR #728.

## 5. PR snapshot used above

| PR | Branch | Head | Mergeable | Exact-head CI | Verdict on that head |
| --- | --- | --- | --- | --- | --- |
| #747 | `feature/search-f1-filter-data` | `46e039f5` | dirty | server + web + Graphify success | ACCEPTED, READY TO MERGE (17:59Z) |
| #774 | `feature/dash-1-summary` | `5cd05bac` | dirty | server **failure** (perf smoke), web success | none at head (REJECTED @ `6be6851`) |
| #349 | `feature/loc1-location-lookup` | `b7d92e1d` | dirty | server + web success | ACCEPTED @ `4d0b8a8` (older) |
| #599 | `feature/ui-5-search-state` | `39a7ff9f` | dirty | web success (no server run) | ACCEPTED @ head, T1 HOLD |
| #1068 | `feature/search-flex-1` | `293a8a07` | clean | server + web success | ACCEPTED @ head |
| #444 | `feature/sr1-check-in-1500` | `9e3fb785` | clean | server + web success | READY TO MERGE @ head |
| #551 | `feature/fl1a-flight-contracts` | `1d5ae522` | clean | contract layer only, not this milestone | — |

`mergeable` was re-read twice 20 s apart; GitHub caches it, so the dirty rows above are the settled
value, not the first `unknown` answer.
