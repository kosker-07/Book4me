# M3C_STATUS_1 - tour line board

| field | value |
| --- | --- |
| Task | #1466 M3C-STATUS-1 |
| Milestone | M3c - tour product, sale, operations (due 2026-12-30) |
| Spec | S1.29 at PR #1120 head (`docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:430`), test IDs S1-300..S1-311 in prose at `:470` |
| Base | `claude/clever-thompson-awnwcc` @ `b963cab4` (last real merge, #1410); measured at tip `39a8cb61` (codemap bot refresh, no `server/`, `web/`, `tests/` change) |
| Measured | 2026-11-28T16:05Z, every cell read from the PR/issue API in this window |
| Format | same board shape as #1458 / PR #1461 (`docs/status/M3B_STATUS_2.md`) |

Headline: **the server line is complete and ACCEPTED.** All 12 tour clauses (S1-300..311) have
ID-tagged tests except S1-307, and the three code PRs (#1221, #1241, #1273) are ACCEPTED at their
heads with `server` + `web` green. The 30 Dec risk is not the tour backend: it is the **UI line**
(three stacked UI PRs, all red at head on the same browser-check step and none reviewed yet) plus
**one unbuilt clause (S1-307)** and **one open owner decision (C11, guide cash hand-over)**.

## 1. Item board

"Verdict on head" compares the sha named in the newest ACCEPTED/REJECTED comment with the PR head.
"drifted" means the verdict names an older commit. "carries" means a later verdict covers the newer
head by name, usually a base or stack sync merge.

| item | PR(s) | head sha | base / stack parent | mergeable | exact-head CI | Claude verdict @sha | ChatGPT VERIFY | blocker | owner |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| #1189 TOUR-1 - tour load (form + Excel), tour search, booking, departures with capacity (S1.29 §1-3, S1-300..307, S1-311) | #1221 | `7467fffd` | `claude/clever-thompson-awnwcc` | **dirty**, 17 files; only conflict `docs/CODEMAP.md` (generated) | success / success | ACCEPTED carries `7467fffd`, **at head** (12:29Z; prior ACCEPTED `8ded9a7e`) | none | needs one base merge taking base's `CODEMAP.md`; no code conflict | JARVIS-L2 base merge, then merger (merge 1) |
| #1190 TOUR-OPS-1 - daily board, guide / vehicle / driver assignment, statuses, guide sheet, pick-up lists (S1.29 §4-6, S1-308..310) | #1241 | `17f1b7ec` | `feature/tour-1` | clean, 54 files | success / success | ACCEPTED carries `17f1b7ec`, **at head** (12:29Z) | none | waits on #1221 | merger (merge 2) |
| #1240 TOUR-OPS-2 - guide voucher sale + guide cash (S1.29 §6, S1.9, S1-091/S1-092) | #1273 | `8181a91b` | `feature/tour-ops-1` | clean, 10 own files (+757/-15) | success / success | ACCEPTED `f4412b33`, **drifted**; the head is a stack-sync merge (`Merge origin/feature/tour-ops-1`), own diff unchanged | none | C11 owner decision open (hand-over above balance; 409 kept as instructed) | merger (merge 3) after a delta note |
| #1191 UI-TOUR-1 - tour load screens, Turlar tab, ops board (S1.29) | #1206 (tour-1 UI), #1317 (ops board), #1324 (Turlar search tab) | `81cc2053`, `83433a0b`, `f5d9104e` | `ui/claude-pc-staging-fix-2`, `ui/claude-pc-devreq`, `ui/claude-pc-tourops` | unstable / unstable / unstable; 16 / 18 / 13 files | n/a / **FAIL** on all three | none | none | web red at head on the same step: `Browser checks (login, admin pages, mobile menu)` | Claude-PC (fix the browser check, then review) |
| #1192 TOUR-CASES-I18N - tour worked cases, pilot scenarios, TR/EN/AR/RU strings | #1253 (`TOUR_CASES.md`, `TOUR_I18N.md`), #1254 (`PILOT_TOUR_SCENARIOS.md`) | `4e5e2bda`, `bcffb71f` | `claude/clever-thompson-awnwcc` | clean / clean | docs-only: no server or web run; Graphify `success` at both heads | none yet | none | waits only on a CLAUDE docs verdict (F7a merge) | Claude / merger |

Two readings matter. First, #1221 is `dirty` but its **only** conflict is the generated
`docs/CODEMAP.md`: `git merge-tree --write-tree --name-only` against base prints that single path, so
a base merge that takes base's copy unblocks it with no code work. Second, #1273's head moved from
the ACCEPTED `f4412b33` to `8181a91b` by merging `feature/tour-ops-1` into it; the PR's own diff is
still the same 10 files, and `server` + `web` are green at `8181a91b`, so the verdict holds and only
needs the delta named (this table does that).

The UI reds are step-level, not test-level. All three fail the same job step, and the run ids are
46068681084 (#1206), 46068871513 (#1317), 46068888045 (#1324). The same step is red on transfer UI
PR #1058 as well, which suggests a shared browser-check cause rather than a tour UI cause.

## 2. Also open on the line (docs, mine)

| PR | file | head | state | note |
| --- | --- | --- | --- | --- |
| #1346 | `docs/guides/PILOT_GUIDE_TOUR.md` | `67b10e33` | clean, 1 file | TR + EN operator guide, tour money limit stated |
| #1344 | `docs/pilot/PILOT_TOUR_DATA.md` + fixture | `d83271ad` | clean, 2 files | seed data for the tour pilot scenarios |
| #1329 | `docs/analysis/TOUR_MINOR_UNITS.md` | `65d21f28` | clean, 1 file | the two-decimal gate below, with the fix shape |
| #1321 | `docs/analysis/TOUR_LEDGER_CASES.md` | `ef00e65d` | clean, 1 file | worked ledger cases for tour sale |
| #1315 | `docs/analysis/TOUR_OPS_2_UI_CONTRACT.md` | `e419e6aa` | clean, 1 file | UI contract for the ops board |
| #1323 | `docs/analysis/TOUR_OPS_UI_KEYS.md` | `d7e8d2f3` | clean, 1 file | 54 `tro.*` keys audited against PR #1317 |

None of the six blocks the milestone; all are one-file docs and merge clean at `39a8cb61`.

## 3. S1-300..S1-311 mapped to a test

Read from `feature/tour-ops-2` @ `8181a91b` (it contains `feature/tour-ops-1` and `feature/tour-1`).
Counts are `test(` titles that carry the ID in the title.

| S1 | what the spec asks | test file @ branch | IDs (count) | status |
| --- | --- | --- | --- | --- |
| S1-300 | tour form entry; a missing required field is 400 and nothing is written | `tour-1.integration.test.ts` | 300a-f (6) | covered |
| S1-301 | Excel upload; a bad row never reaches publication | `tour-1.integration.test.ts` | 301a-e (5) | covered |
| S1-302 | tour scope gate; a foreign tour is 404 | `tour-1.integration.test.ts` | 302a-d (4) | covered |
| S1-303 | search and the price chain (adult / child band / infant, markup) | `tour-sale.integration.test.ts` | 303a-l (12) | covered |
| S1-304 | booking: credit, ledger, proforma, voucher fields | `tour-sale.integration.test.ts` | 304a-d (4) | covered |
| S1-305 | capacity full blocks the sale; concurrency cannot oversell | `tour-sale.integration.test.ts` | 305a-f (6) | covered |
| S1-306 | Operations closes a departure sale; new sales and vouchers blocked | `tour-sale.integration.test.ts` | 306a-b (2) | covered |
| S1-307 | minimum participant count not reached -> departure cancelled, e-mail, fee for the uploader | - | **0** | **MISSING** - no test, and `git grep min_pax server` shows only the search filter (`tour-sale.ts:117`, `:130`) and the `tours` insert; nothing cancels a departure or sends a fee notice |
| S1-308 | guide, vehicle and driver assignment; clash only warns | `tour-ops.integration.test.ts` | 308a-e (5) | covered |
| S1-309 | status transitions and no-show, audited | `tour-ops.integration.test.ts` | 309a-c (3) | covered |
| S1-310 | guide list, pick-up list, daily report downloadable; pick-up e-mail | `tour-ops.integration.test.ts` | 310a-c (3) | covered |
| S1-311 | a DMC's own tour reaches only its own sub-agency, with the "Special Offer" stamp | `tour-sale.integration.test.ts` | 311a (1) | covered (one title) |
| S1-091 / S1-092 | guide voucher sale, guide cash and hand-over; supplier departure mail | `tour-ops-2.integration.test.ts` (9), `s1-091-092-tour-guide-supplier-mail.integration.test.ts` (7) | 16 untagged titles | covered on #1273 |

Totals: 68 `test(` titles across five tour test files, 51 of them carrying an S1-30x/31x ID.
**No tour code is on base**: `git ls-tree -r origin/<base> server | grep -c tour` returns 0, so none
of these tests can run on base until the three PRs land.

S1-307 is the only clause with no implementation. The pilot scenarios must therefore treat
"minimum participant cancellation" as NOT BUILT, not as a bug.

## 4. Stack order, bottom-up

```
claude/clever-thompson-awnwcc  (base b963cab4 / tip 39a8cb61)
+- #1221  feature/tour-1        dirty on CODEMAP only, green, ACCEPTED at head   <- merge 1 (base merge first)
   +- #1241  feature/tour-ops-1  clean, green, ACCEPTED at head                 <- merge 2
      +- #1273  feature/tour-ops-2  clean, green, ACCEPTED f4412b33 + stack sync <- merge 3
UI, independent of the code train, stacked on the Claude-PC UI chain:
ui/claude-pc-staging-fix-2 +- #1206 ui/claude-pc-tour-1     web red, no verdict
ui/claude-pc-devreq        +- #1317 ui/claude-pc-tourops    web red, no verdict
   +- #1324 ui/claude-pc-toursearch                          web red, no verdict
```

Read from `base.ref` plus `mergeable_state` only; no product code was read. #1221, #1241 and #1273
are a straight chain, so their order is fixed. #1324's base is #1317's branch (`ui/claude-pc-tourops`),
so the Turlar tab cannot land before the ops board.

## 5. M3c read

1. **Server side is on schedule.** Twelve of twelve clauses have ID-tagged titles except S1-307, and
   the three PRs are ACCEPTED at their heads with both gates green. The critical path is three merges,
   and only the first one needs work (a one-file base merge on `CODEMAP.md`).
2. **S1-307 is a real hole, not a test gap.** Nothing in `server/` cancels a departure that misses
   `min_pax`, and nothing mails the booked guests or fees the uploader. Shipping the milestone
   without it leaves one of the twelve clauses unbuilt, so it needs an owner decision: build it in
   this milestone, or move S1-307 out of M3c explicitly.
3. **Verdict drift on #1273 is cosmetic.** The head is a stack-sync merge and the PR's own diff did
   not change; a re-review is not needed if the merger accepts the delta note in section 1.
4. **UI is the thin end, same as M3b.** Three PRs, three red browser checks, no verdict on any of
   them, and one of the three stacks on another (`#1324` on `#1317`). The tour screens are the 30 Dec
   risk.
5. **Two product limits stay open behind the line** (section 6): tour prices are two-decimal only,
   and guide cash hand-over above the balance keeps the 409 until the owner decides C11.

## 6. Open decisions and known limits

| item | today | who decides / what unblocks |
| --- | --- | --- |
| C11 - guide cash hand-over above the open balance | `409 HANDOVER_EXCEEDS_BALANCE` kept, per CLAUDE's 27 Nov instruction on #1240 | **owner**: allow the over-hand-over (then #1273 changes) or keep the 409 (then the branch is final) |
| Tour currency scale | `tour-sale.ts:146-147` skips any currency whose `minorUnits !== 2`, and `setSaleOpen` answers `400 UNSUPPORTED_CURRENCY_SCALE` at `:213`. So JPY and KWD tours cannot be sold while hotels on the same currencies can | product decision; #1329 carries the fix shape (one conversion point, exponent from the currency row) |
| Tour money exactness | minor units are strings end to end; S1-091g pins values above 2^53 | covered, no action |
| UI browser check | `Browser checks (login, admin pages, mobile menu)` red on #1206, #1317, #1324 (and #1058) | Claude-PC; fix once, likely shared with transfer UI |

## 7. Evidence

| claim | anchor |
| --- | --- |
| #1221 dirty only on CODEMAP | `git merge-tree --write-tree --name-only origin/claude/clever-thompson-awnwcc origin/feature/tour-1` -> `CONFLICT (content): Merge conflict in docs/CODEMAP.md`, no other path |
| #1221 green at head | `commits/7467fffd/check-runs` -> `server=success`, `web=success`, `Graphify=success` |
| #1221 ACCEPTED at head | comment 2026-11-28T12:29:19Z names `7467fffd`, equal to `pulls/1221.head.sha` |
| #1241 ACCEPTED at head | comment 2026-11-28T12:29:21Z names `17f1b7ec`; `pulls/1241` -> `mergeable_state=clean`, 54 files |
| #1273 accepted earlier sha, head is a sync merge | comment 2026-11-27T18:30:46Z names `f4412b33`; `8181a91b` subject `Merge origin/feature/tour-ops-1 into feature/tour-ops-2`; own diff `origin/feature/tour-ops-1...origin/feature/tour-ops-2` = 10 files, +757/-15 |
| UI reds | runs 46068681084 (#1206), 46068871513 (#1317), 46068888045 (#1324); each failing job `web`, failing step `Browser checks (login, admin pages, mobile menu)` |
| no ChatGPT VERIFY on the line | `issues/{1221,1241,1273,1206,1317,1324}/comments` filtered on `CHATGPT` returns only `[CLAUDE]`-headed comments |
| S1-307 not built | `git grep -n min_pax origin/feature/tour-ops-2 -- server` -> `164_tour_products.sql:22-23`, `tour-sale.ts:117/130/154`, `tours.ts:143`; no cancellation path; 0 test titles carry `S1-307` |
| tour code absent from base | `git ls-tree -r origin/claude/clever-thompson-awnwcc server` filtered on `tour` returns 0 paths |
| tour migrations | `164_tour_products.sql`, `165_tour_sale.sql` (#1221), `173_tour_ops.sql` (#1241), `174_tour_ops_2.sql`, `178_tour_guide_cash_balances.sql` (#1273); base max is `161_atlas_autonomy.sql` |
| two-decimal gate | `feature/tour-1` `server/tour-sale.ts:146-147` (`if (minorUnits !== 2) continue`), `:213` (`UNSUPPORTED_CURRENCY_SCALE`) |
| spec lines | PR #1120 head `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:430` (S1.29 heading), `:470` (S1-300..S1-311) |
