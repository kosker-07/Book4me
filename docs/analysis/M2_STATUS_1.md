# M2 item board - 28 Nov 2026

Task: #1432 (M2-STATUS-1). Owner plan: #1196 section 1, M2 = "hotel flow hardened + new server rules" (Mon 14 Dec).
Base measured `165858b8` (codemap bot commit); the green code base is `3a066bf0` (#920, server/web/codemap success).
Data = PR metadata only (state, head, mergeable, exact-head check runs, last ACCEPTED/READY/VERIFY comment). No product code, no spec bodies read.

## Board at a glance

| # | Item | Issue | PR | State |
|---|---|---|---|---|
| 1 | SEARCH-F1 | #729 | #747 | READY, clean, green |
| 2 | DASH-1 | #731 | #774 | dirty (code conflict), green |
| 3 | SEARCH-GAP top 10 | #726 | 5 rows with a PR, 5 rows with none | mixed |
| 4 | Resale + Special Offer seal | #1186 | #1220 | READY, clean, green |
| 5 | Module pricing | #1187 | #1217 | ACCEPTED, clean, green; merges after #913 |
| 6 | MARKUP-1 | #1143 | #1203 | READY, clean, green |
| 7 | E-mail OTP | #928 | #928 | ACCEPTED, clean, green; waits ChatGPT re-VERIFY |

**Flag - items with no PR and no active worker:** SEARCH-GAP rows 1, 4, 6, 7 and 9 (detail in the
row table below). Rows 1 and 9 are server work; rows 4 and 7 are small UI/i18n work; row 6 needs a
geo provider decision. None of them appears in #1196 section 4 for any worker.

## 1. M2 items

| Item | PR | Head | Mergeable | Exact-head CI | Last verdict | What is missing to merge |
|---|---|---|---|---|---|---|
| SEARCH-F1 #729 | #747 | `21bfa197` | clean | server, web, Graphify success | READY TO MERGE 27 Nov 17:31Z (ACCEPTED `46e039f5` carries) | nothing - merge train row |
| DASH-1 #731 | #774 | `617f02b3` | **dirty** | server, web, Graphify success | ACCEPTED `90ec20bc` carries to `a21c8f3c`; head moved after that | author base merge - real conflict on `server/app.ts` + `server/report-routes.ts` (post-#920 export layer) |
| Resale + seal #1186 | #1220 | `cf09639e` | clean | server, web, Graphify success | READY TO MERGE `7505907a`; head diff is identical (10 files) | nothing - merge train row |
| Module pricing #1187 | #1217 | `2c2657c9` | clean | server, web, Graphify success | ACCEPTED carries `2c2657c9` (pure base merge of `165858b8`) | merges after #913 (module billing depends on it) |
| MARKUP-1 #1143 | #1203 | `89e1a91a` | clean | server, web, Graphify success | READY `c454f547`; ACCEPTED carries `89e1a91a` (same 5 files) | nothing - merge train row |
| E-mail OTP #928 | #928 | `4648ff0d` | clean | server, web, Graphify success | ACCEPTED carries `4648ff0d` (base merge of `25a4fdab` + `9a92bed2`) | ChatGPT re-VERIFY (auth surface) |

Companion, not in the #1196 section 1 list but sequenced with #928: **#932** 2FA for every role,
head `158272ae`, clean, server + web + Graphify success, ACCEPTED `2938f05d` and the head diff is
identical (12 files). It merges after #928 and a final ChatGPT VERIFY.

## 2. SEARCH-GAP #726 top 10

| Row | Gap | PR(s) | Head | Mergeable | CI | Verdict / missing |
|---|---|---|---|---|---|---|
| 1 | Four of five product tabs have no backend | none | - | - | - | no PR; row says "flight #551 first" |
| 2 | Destination/geo autocomplete | #349 | `dc516ff4` | clean | server, web success | ACCEPTED `dc516ff4` 28 Nov 13:29Z; waits ChatGPT VERIFY |
| 3 | Filters absent (price, stars, board, ...) | #747 (server) | `21bfa197` | clean | server, web success | READY TO MERGE (same PR as SEARCH-F1); filter UI half has no PR |
| 4 | Sorting is a one-option select | none | - | - | - | no PR |
| 5 | One card per offer, no cancellation/score | #670 (closed) | `5e97db00` | n/a | n/a | PR closed unmerged (docs mockups); card work has no code PR |
| 6 | No map view, no distance search | none | - | - | - | no PR; needs a geo provider decision |
| 7 | One empty state for three Section 8 cases, hardcoded Turkish | none (see #846) | - | - | - | no PR for the copy; #846 ships the machine-readable state only |
| 8 | Search state not in the URL | #599, #846 | `39a7ff9f`, `44b9a48e` | #599 **dirty**, #846 clean | #599 web success, #846 server+web success | #599 ACCEPTED 23 Nov, conflict on `web/app.js` + `web/i18n.js` (UI stack); #846 ACCEPTED carries `f44bf089` |
| 9 | First results wait for every supplier | none | - | - | - | no PR (server streaming/partial state) |
| 10 | Two stay limits (60 vs 21), no flexible dates | #831 | `58fd3b10` | clean | server, web success | READY TO MERGE (ACCEPTED carries over base merges) |

## 3. Reading notes

- "ACCEPTED carries" is only recorded here when a compare of the PR's own diff against its base shows
  the same file set at the ACCEPTED commit and at the head. `#774` fails that test (its head diff lost
  `docs/CODEMAP.md` and the two `server/` files conflict with base), `#1217` gains `docs/CODEMAP.md`.
- Dirty is not a worker defect on this board: `#774` collides with the export layer that #920 merged
  today at 11:57Z, and `#599` collides with the newer UI stack. Both need their authors' base merges.
- Nothing on this board is REJECTED at its current head. The two auth PRs (#928/#932) depend on a
  ChatGPT VERIFY, not on code.
- Merge order that clears most of M2: #747, #1220, #1203, #831 -> #349 (VERIFY) -> #928 -> #932 ->
  #1217 (after #913) -> #846 -> #774 (after its base merge) -> #599 (after its base merge).
