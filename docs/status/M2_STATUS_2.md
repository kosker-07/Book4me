# M2 board after #747 (task #1509)

Task #1509. Measured 2026-11-28 19:43 UTC at repo base `1e7b75b4` (codemap tip after `8981695`). REST only; every value is quoted from GitHub, no judgement and no verdict. Predecessor: `docs/analysis/M2_STATUS_1.md` (#1432 / PR #1434, base `165858b8`); the item list and the "position" column follow Claude's #1196 section 1 and section 3.

Milestone M2 ("hotel flow hardened + new server rules") is **Mon 14 Dec**. Section 1 names: #729, #731, SEARCH-GAP #726 top 10, #1186 resale + Special Offer seal, #1187 module pricing, #1143 MARKUP-1, #928 e-mail OTP.

## 1. What changed since M2_STATUS_1

| change | evidence |
|---|---|
| #729 SEARCH-F1 merged | PR #747 merged 2026-11-28T17:07:47Z, merge head `0bc7f476`; post-hoc ACCEPTED at that sha; §3 marks it "merged 8981695 17:07Z outside the train" |
| server-side search filters + sort now on base | #747 (SEARCH-F1) shipped `server/search-filters.ts`; SEARCH-GAP row 3 still has no filter **UI** |
| base moved `165858b8` -> `1e7b75b4` | codemap bot commit only; no `server/` or `web/` content change in between |
| two M2 PRs are now merge-only | #1220 and #1203 carry both ACCEPTED and VERIFY carries at the current head (§3 READY order) |

## 2. M2 item board

`server` / `web` are the exact-head conclusions from `commits/<head>/check-runs`. `-` means the workflow did not run for that head (path filter), not a failure. "§3 position" quotes the READY order Claude posted at 22:40 TRT on 28 Nov; "not in chain" means the item is absent from that order.

| # | item | PR | head | last `[CLAUDE]` verdict (sha) | ChatGPT VERIFY | server / web | mergeable | §3 position | active worker (`task:*`) | what is left |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | #729 SEARCH-F1 (M2) | #747 | `0bc7f476` | ACCEPTED @`0bc7f476` (post-hoc) | — | merged | — | merged 17:07Z outside the train | — | nothing; item closed |
| 2 | #731 DASH-1 | #774 | `8548788b` | ACCEPTED carries @`a21c8f3c` | — | success / success | clean | not in chain | Jarvis-L (#1196 §4) | head moved past the verdict (`a21c8f3c` -> `8548788b`): one carry re-check |
| 3 | #1186 resale + SPO seal | #1220 | `cf09639e` | ACCEPTED carries + VERIFY carries @`cf09639e` | carries (same comment) | success / success | clean | 12th (after #1336) | task:jarvis-d | merge only |
| 4 | #1187 module pricing | #1217 | `2c2657c9` | ACCEPTED carries @`2c2657c9` (pure base merge) | not stated in that comment | success / success | **dirty** | not in chain | Jarvis-G (#1196 §4) | base merge (#1481) then merge |
| 5 | #1143 MARKUP-1 | #1203 | `103b2432` | ACCEPTED carries + VERIFY carries @`103b2432` | carries (same comment) | success / success | clean | 3rd (after #1120, #1413) | task:jarvis-l2 + task:jarvis-d | merge only |
| 6 | #928 e-mail OTP | #928 | `4648ff0d` | ACCEPTED carries @`4648ff0d` (pure base merge of `25a4fdab` + `9a92bed2`) | re-VERIFY asked (§3) | success / success | clean | after #1444 | task:jarvis-l2 | ChatGPT re-VERIFY |
| 7 | #932 2FA all roles + 72 h trusted device | #932 | `158272ae` | ACCEPTED @`2938f05d`, carries to `158272ae` | final VERIFY after #928 (§3) | success / success | clean | after #928 | Jarvis-L2 (#1196 §4) | waits #928, then final VERIFY |

Notes on rows 4, 6, 7:
- #1217's last verdict says the branch is a pure base merge of `165858b8`; `mergeable_state` is `dirty` at `1e7b75b4`, and §3 assigns the base merge to Jarvis-G (#1481).
- #928's base ref is `feature/otp-1-email`; §3 says "after ChatGPT re-VERIFY, auth".
- #932 sits on `feature/otp-1-email` too, so its base ref is #928's branch, not the repo base.

## 3. SEARCH-GAP #726 rows 1-10

Gap text is quoted from `docs/analysis/SEARCH-GAP.md` (base `1e7b75b4`).

| row | gap | PR | head / state | what is on base today |
|---|---|---|---|---|
| 1 | four of five product tabs have no backend | none | flight code only on #551 / #668 (M3b) | nothing: no package, transfer, tour or flight search route |
| 2 | no destination/geo autocomplete | #349 | `dc516ff4`, ACCEPTED @`dc516ff4`, clean, success/success | nothing: no location lookup route |
| 3 | filters absent | #747 (server) merged; **UI none** | — | server filters exist (`server/search-filters.ts`); no filter UI PR is open (#670 was closed docs mockups) |
| 4 | sorting is a one-option select | none | — | server sort shipped with #747; the select in `web/app.js` is unchanged |
| 5 | one card per offer; card lacks cancellation/tax/score | none open | #670 closed (docs mockups only) | unchanged: one card per offer |
| 6 | no map view / map-area / distance search | #1444 | `0f60744b`, ACCEPTED @`0f60744b` READY TO MERGE, clean, success/success | nothing (needs merge) |
| 7 | one empty state for three §8 conditions, hardcoded Turkish | #846 (state only) | `44b9a48e`, ACCEPTED carries @`f44bf089`, **dirty**, success/success | nothing: one literal empty state |
| 8 | search state not in the URL | #599 | `39a7ff9f`, ACCEPTED @`39a7ff9f`, **dirty**, -/success | nothing |
| 9 | first results wait for every supplier | #470 (test only) | `bba10748`, ACCEPTED carries @`bba10748`, **dirty**, success/- | nothing: the test proves S1-215 inside 8 s, no progressive results |
| 10 | two stay limits (60 vs 21), no flexible dates | #831, #1414 | #831 `58fd3b10` READY TO MERGE, clean, success/success; #1414 `ed7d437b` READY TO MERGE, **dirty**, success/success | unchanged: `validation.ts` 60 vs `app.ts` 21 |

Rows 3, 4, 7 and 9 are the "partly shipped" cases: the server half landed (#747), the UI or i18n half has no open PR.

## 4. Items with no open PR and no active task

| item | why it is a gap |
|---|---|
| SEARCH-GAP row 1 (package / transfer / tour / flight search tabs) | only flight has code, and it is on #551 / #668 for M3b; no M2 PR and no `task:*` issue |
| SEARCH-GAP row 3 UI (filter panel) | server filters merged; no open UI PR after #670 closed |
| SEARCH-GAP row 4 UI (sort control) | no open PR |
| SEARCH-GAP row 5 (offer card fields, one card per hotel) | #670 closed; nothing open |
| SEARCH-GAP row 7 (three §8 empty states + i18n) | #846 ships the state machine, not the three texts; no i18n PR |
| SEARCH-GAP row 9 (progressive results) | #470 is a test; no server PR for partial responses |

## 5. Sources and limits

- `pulls/<n>`, `commits/<head>/check-runs`, `issues/<n>/comments` read at 2026-11-28 19:43 UTC (base `1e7b75b4`).
- Verdict text is quoted from the newest comment whose first line carries ACCEPTED / REJECTED / HOLD; a verdict that names an older sha is marked "carries" and the named sha is printed.
- §3 positions are Claude's order at 22:40 TRT, 28 Nov; the §3 text also says "an item not READY never holds the next READY one".
- ChatGPT VERIFY is recorded only where a `[CHATGPT][VERIFY]` comment exists in the last 100 comments of that PR; "asked (§3)" is the §3 wording, not a comment check.
- `mergeable_state` is GitHub's cached value at read time; it can lag a merge by about a minute.
