# M2 STATUS — hotel flow hardened (milestone Mon 14 Dec 2026)

Analysis only. Base `claude/clever-thompson-awnwcc` @ `93b06085`, read 2026-11-26 13:12 UTC.
Inputs: #729 (SEARCH-F1), #731 (DASH-1, closed), and the ranked top 10 of #726 (`SEARCH-GAP.md`,
row-level audit on PR #728). Spec: `docs/Cloude_Book4me_Arama_Motoru_Teknik_Sartname.md` §3, §7, §8,
and `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` S1.16 / S1.24 (`S1-210..215`).

Every `web/` and `server/` line in this file was re-checked at `93b06085`:
`git diff --stat 867d71c..93b06085 -- web/app.js server/app.ts server/validation.ts
tests/e2e/packages-search.e2e.mjs` is empty, so the `SEARCH-GAP` anchors did not move.

## 1. The two work items

| Item | State at 93b06085 | Honest verdict |
| --- | --- | --- |
| **#729 SEARCH-F1** — offers carry every field the filter panel needs (§3.3) | PR **#747** `feature/search-f1-filter-data` @ `b8aff751`, OPEN, non-draft, MERGEABLE. `server` pass + `web` pass + Graphify pass at that head. Adds `server/search-filters.ts`, `tests/server/search-filters.integration.test.ts`, mutations M198/M199, and a coverage doc `docs/analysis/SEARCH-F1-COVERAGE.md`. | **In PR, green.** Server half of ranked item 3 is done; the filter panel itself is still unbuilt (item 3, UI half). |
| **#731 DASH-1** — role-scoped `GET /api/dashboard/summary` (S1.11, S1-111, S1-114) | Issue CLOSED, PR **#774** `feature/dash-1-summary` @ `1e8a3243`, OPEN, MERGEABLE, `web` pass, **`server` FAIL**. The failing step is not a test: "Basic performance smoke test (search p95 must stay under 500 ms)", job 139828705266, completed 2026-11-26T10:32Z. | **Red at head for a perf reason.** Unit tests passed before that step (the earlier head `07a54d0` had 719/719 locally and a web job that only failed on the J23 artifact upload). Either the perf gate is noisy on the runner or the dashboard queries slow the search smoke; the PR cannot merge red, and the issue is already closed. |

## 2. SEARCH-GAP top 10 at 93b06085

Status vocabulary: **covered** = a test on base proves it, **in PR** = code on an open PR head,
**nothing** = no code and no test.

| # | Item (#726) | Spec | Status at 93b06085 | What is left | Lane |
| --- | --- | --- | --- | --- | --- |
| 1 | Four of five product tabs have no backend | §3, S1-160..163 | **Partial.** Package tab UI is tested (`tests/e2e/packages-search.e2e.mjs:55` S1-160a, plus S1-160b..d in the same file); no package search route on base. Flight backend is PR #551. | Package, transfer, tour search routes; flight merges first | server |
| 2 | No destination / geo autocomplete; location box filters returned rows only | §3.1, #287 | **In PR.** PR #349 `feature/loc1-location-lookup` @ `4d0b9a80`, OPEN, MERGEABLE. No UI caller on base. | Merge #349, then wire the input; radius/POI needs a geo decision | server + UI |
| 3 | Filters absent (board, stars, cancellation, payment, facilities, distance) | §3.3 | **In PR (server only).** PR #747 @ `b8aff751` adds the per-offer fields + facets; the panel is unbuilt. Key family decided in `I18N-KEYS-1` (`filters.*`, 27 keys). | Build the panel on top of #747, then i18n | server (done in PR) then UI |
| 4 | Sorting is a one-option select | §3.3 | **Nothing.** `web/app.js:1458-1462` renders one option, "En iyi fiyat". | Add sort keys and a real select | UI, small |
| 5 | One card per offer; card lacks cancellation / tax / score | §3.4 | **Nothing.** One `<article data-testid="result-card">` per offer and rate (`web/app.js:2293`). #670 (PR #981 family) is the design proposal, no code. | Group per hotel, add the cancellation and tax lines | UI |
| 6 | No map view, no map-area or distance search | §3.1, §3.3 | **Nothing.** No map library in `web/`. | Geo provider decision (cost / licence) before any UI work | server (decision) |
| 7 | One empty state for three §8 conditions, hardcoded Turkish | §8 | **Nothing.** Single literal at `web/app.js:2235`; `search.noResults` exists at `web/i18n.js:259` but is unused there. | Three states (no offer / supplier error / partial) + keys | UI + i18n, small |
| 8 | Search state not in the URL, lost on reload | §3.4 | **In PR.** PR #599 `feature/ui-5-search-state` @ `39a7ff9f`, OPEN, MERGEABLE. Base has two `localStorage` writes and `searchRooms` as a module variable (`web/app.js:168`). | Merge #599, decide tab-vs-URL behaviour | UI |
| 9 | First results wait for every supplier; no partial state | S1-215, §7 | **Nothing.** One synchronous `POST /api/agency/searches` (`server/app.ts:411`) resolves every supplier before responding; paging after winner selection. | Streaming or two-phase response; server architecture | server |
| 10 | Two stay limits (60 vs 21), no flexible-date search | S1-213, §3.2 | **Partial.** `tests/server/occupancy-booking.integration.test.ts:84` asserts the 21-night default (X13); `MAX_NIGHTS = 60` (`server/validation.ts:7`) still coexists with `DEFAULT_MAX_STAY_NIGHTS = 21` (`server/app.ts:319`). Flexible dates: nothing. | Pick one limit, one-line change plus test; flexible dates is new scope | server decision, then UI |

## 3. Count and 14 Dec risk

**Done 0 / in PR 3 (items 2, 3, 8) / nothing or partial 7 (items 1, 4, 5, 6, 7, 9, 10).**

The three most at risk for 14 Dec:

1. **Item 3, the filter panel UI.** The server half is green in #747, but the panel is a new build:
   ~27 keys, empty-facet hiding, and the §3.3 rule that an unknown supplier value is never yes or no.
   If #747 is not merged first, the panel has no data to show.
2. **#731 / PR #774.** The issue is closed while its PR is red on the search-p95 smoke. A perf gate
   that fails on a runner is either noise to re-run or a real regression in the new dashboard queries;
   the milestone cannot count DASH-1 done until that head is green.
3. **Item 6, the map.** There is no provider decision. Map view and map-area search cannot start
   without one, so it is the first item that will silently drop out of 14 Dec.

Not in the top 10 but blocking the pilot: nothing in this list changes the single-winner price rule,
tenant scope or supplier identity hiding (S1-070); the 12-row table on PR #728 carries those checks.
