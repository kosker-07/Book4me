# SEARCH-GAP-2 — the ten §4 rows re-mapped to current PRs and tasks (M2)

Source: `docs/analysis/SEARCH-GAP.md` §4 (issue #726, merged). Re-mapped 2026-11-28T14:05Z at base
`165858b8`. Method: PR and issue metadata only — state, draft, mergeable_state, head sha and file
count read over the GitHub API. No code reading, so every cell is a claim about a PR, not about
behaviour on screen. `gap left` answers one question: does the §4 row still describe what a user sees.

| # | Missing or broken (§4) | Spec ID | PR / task | head + state | gap left |
| --- | --- | --- | --- | --- | --- |
| 1 | Four of five product tabs have no backend | §3 tabs, S1-160..163 | transfer M3b: #933, #369, #1128, bring-up #1110; tour M3c: #1221, UI #1324, ops #1240; flight V2: #551 | #933 @c4a99784 clean · #369 @1b95cfb0 clean · #1128 @58eaf815 clean · #1221 @7467fffd clean · #1324 @f5d9104e unstable · #551 @1d5ae522 dirty | **yes** — no tab has a merged backend, and package search (§S1.16) has no product PR at all, only the gap table (#687, merged 27 Nov) |
| 2 | No destination/geo autocomplete; location box only filters returned rows | §3.1, #287 | server PR #349; UI wiring task #287 | #349 @dc516ff4 clean, 3 files, ACCEPTED 28 Nov 13:29Z · #287 `blocked` + `queue:claude-pc` | **yes** — the API is one merge away, the search-field wiring has not started |
| 3 | Filters absent (price, stars, board, cancellation, payment, facilities, distance) | §3.3 | server data PR #747; UI panel PR #812 (merged); task #730 | #747 @21bfa197 clean, 9 files, READY TO MERGE (ACCEPTED carries) · #812 merged 2026-11-26T23:29Z · #730 `awaiting-merge` | **partly** — the panel ships, but the fields it filters on arrive only when #747 merges |
| 4 | Sorting is a one-option select | §3.3 | task #730; sort select shipped with #714 (merged 26 Nov 21:02Z, recorded in #1434) | #730 `awaiting-merge`, UI small | **no** — a multi-option sort is on base; #730 holds the rest of the taxonomy |
| 5 | One card per offer; card lacks cancellation/tax/score | §3.4 | #670 closed (docs mockups only); no product PR | — | **yes** — grouping and the missing card lines have no owner; #670 states no server change is needed |
| 6 | No map view, no map-area or distance search | §3.1, §3.3 | GEO-1 #1436 | `queue:jarvis-g`, no branch yet | **yes** — blocked on the geo-provider (cost/licence) decision before any PR |
| 7 | One empty state for three §8 conditions, hardcoded Turkish | §8 | server PR #846; strings PR #1443 (task #1441, done 28 Nov); UI #730, #579 | #846 @44b9a48e clean, 8 files (ok/no_offer/partial) · #1443 @3881a714 clean, 1 file (14 keys x TR/EN/AR/RU) | **partly** — the server state is one merge away and the TR/EN/AR/RU strings now exist as a handle list; the UI wiring is still unwritten |
| 8 | Search state not in the URL, lost on reload | §3.4, PR #599 | PR #599; task #579 | #599 @39a7ff9f **dirty**, 4 files | **yes** — needs a base merge in its own branch before it can land |
| 9 | First results wait for every supplier; no partial state | S1-215, §7 | PR #470; bring-up #1431 (with #217 p95) | #470 @bba10748 **unstable**, 2 files · #1431 `in-progress` (jarvis-g) | **yes** — #470 is a timing test, not a warm path; the p95 step still gates it |
| 10 | Two stay limits (60 vs 21) and no flexible-date search | S1-213, §3.2 | PR #831 (one limit); PR #1414 (flex-date pricing) | #831 @58fd3b10 clean, 8 files · #1414 @ed7d437b clean, 8 files | **partly** — both implementations are ready to merge, neither is on base |

## What moved since #726

Row 7 gained its strings after this table was first written: #1441 shipped `docs/i18n/SEARCH_STATES_I18N.md`
(PR #1443, 14 keys x four languages for no-result-dates / no-result-filters / supplier error and the
pre-login language labels), so only #846 plus the UI wiring remain.

Rows 3, 4 and 10 changed shape: the filter panel merged (#812), the sort select reached base in
#714, and the stay-limit and flex-date work now exists as two clean PRs (#831, #1414). Rows 1, 2, 7
changed owner: they sit behind named PRs (#933/#1221/#349/#846) instead of "server lane".

## What did not move

Rows 5, 6 and 8 have no progress since #726. Row 5 has no owner at all; row 6 waits on the
geo-provider decision; row 8 waits on a base merge for #599, which has been `dirty` since 27 Nov.

## Merge order that unlocks the most rows

1. #747 (row 3 fields) → the shipped panel starts filtering.
2. #846 (row 7 state) → #1441 can write the three states and their TR/EN/AR/RU strings.
3. #831 + #1414 (row 10) → the stay rule and flex dates land together.
4. #349 (row 2) → #287 UI wiring can start.
5. #599 (row 8) needs its own base merge first; nothing else depends on it.

Rows 1 and 9 wait on bring-ups (#1110, #1431) and are not merge-order questions. Row 6 waits on an
owner decision, not on code.
