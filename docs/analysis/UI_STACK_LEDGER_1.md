# UI stack ledger (UI-STACK-LEDGER-1)

Measured 2026-11-28 20:10 UTC against base `claude/clever-thompson-awnwcc` @ `1e7b75b4`.
Scope: every open, non-draft PR whose head branch starts with `ui/` or `site/` - **39 rows**.
Branch names are shown without the `ui/claude-pc-` / `site/claude-pc-` prefix.

This document records state only. It issues no verdicts and recommends no merge; the
"verdict" column repeats the last `[CLAUDE]` comment that is already on the PR.

Data source is the REST API only (PR list, issue comments, `actions/runs?head_sha`,
`compare`). No file content was read, so nothing here claims that a diff is correct -
only that a branch, a head, a base and a CI result exist as stated.

## 1. Bases that are not the repo base and not an open mergeable PR (4 rows)

| PR | base branch | state of the base | consequence |
|---|---|---|---|
| #807 | `ui/claude-pc-r3-tables` | tip `c06ca1ae`, the head of PR #778 which was **closed unmerged** 2026-11-27T20:21:50Z; branch still exists but diverges from base (+30 / -166) | merging now pulls 30 non-base commits, including the withdrawn R3 tables work |
| #877 | `ui/claude-pc-r3-tables` | same base | same |
| #894 | `ui/claude-pc-r3-tables` | same base | same |
| #1133 | `ui/claude-pc-own-1` | tip `46b7ebdd`, the head of **draft** PR #1119 (open, `unstable`); #1119 itself now targets `ui/claude-pc-trf-2`; diverges from base (+159 / -166) | the 25-row own-1 chain (plus draft #1119) cannot land before #1119 does, or it needs a rebase |

The whole `onb-1 -> audit-1 -> lang-1 -> crm-2 -> trf-1 -> trf-2` chain (#908, #909, #946,
#959, #1059, #1116) sits on top of #807, so it inherits the closed #778 base. Its content is
inside `ui/preview`, so preview testing works; a base-rooted merge does not.

## 2. Ledger, bottom-up (each PR after its base; 39 rows)

| PR | head | base | head sha | last [CLAUDE] verdict | after verdict | web@head | mergeable | skills/shots | in ui/preview |
|---|---|---|---|---|---|---|---|---|---|
| #871 | crm-ui-1 | base | 11685285 | Accepted @11685285 11/28 | none | ok* | clean | y/y | no (1) |
| #911 | site-r1 | base | de8d1065 | Rejected (no sha) 11/27 | - | none | unstable | n/y | no (9) |
| #1158 | otp-trial | base | 5f1b6018 | Accepted @283b098b 11/27 | new 1 | none | dirty | y/y | no (3) |
| #1216 | site-fix | base | 1507f68c | Accepted @1507f68c 11/27 | none | none | clean | n/y | no (1) |
| #1415 | site-hero-1 | base | 568cd9be | Accepted @2a4ec582 11/28 | new 1 | none | clean | y/y | no (86) |
| #807 | r4-ai-center | #778 closed | 1f90b1c1 | none | - | ok | clean | y/y | yes |
| #908 | onb-1 | #807 | b631935f | Rejected @b631935f 11/28 | none | ok | clean | y/y | yes |
| #909 | audit-1 | #908 | 18cfbf84 | none | - | ok | clean | y/y | yes |
| #946 | lang-1 | #909 | 3c92daef | none | - | ok | clean | y/n | yes |
| #959 | crm-2 | #946 | 5d7e778f | Rejected @5d7e778f 11/28 | none | ok +srv ok | clean | y/n | no (167) |
| #1059 | trf-1 | #959 | 9b91e3bd | none | - | ok | clean | y/y | yes |
| #1116 | trf-2 | #1059 | efe75984 | none | - | ok | clean | y/y | yes |
| #877 | staging-fix-1 | #778 closed | 0ce96861 | Accepted @462b94e 11/26 | new 29 | ok | clean | y/y | yes |
| #894 | dash-r1 | #778 closed | 50dd9a8f | none | - | ok | clean | y/y | yes |
| #1133 | perm-1 | #1119 draft | d64edf36 | none | - | FAIL 11/27 | unstable | y/n | yes |
| #1140 | fin-ann | #1133 | 9f9c3608 | none | - | FAIL 11/27 | unstable | y/n | yes |
| #1142 | atlas-export | #1140 | a5ab3ddd | none | - | FAIL 11/27 | unstable | y/n | yes |
| #1157 | otp-1 | #1142 | 6f98bd98 | none | - | FAIL 11/27 | unstable | y/n | yes |
| #1178 | login-card | #1157 | 2051b194 | none | - | FAIL 11/27 | unstable | y/y | yes |
| #1180 | positions | #1178 | 6b9c7ec9 | none | - | FAIL 11/27 | unstable | y/y | yes |
| #1197 | inv-1 | #1180 | 1df08140 | none | - | FAIL 11/27 | unstable | y/y | yes |
| #1201 | seal | #1197 | ad74e9ed | none | - | FAIL 11/27 | unstable | y/y | yes |
| #1202 | modprice | #1201 | 805904e1 | none | - | FAIL 11/27 | unstable | n/y | yes |
| #1204 | staging-fix-2 | #1202 | 18f47d10 | none | - | FAIL 11/27 | unstable | n/y | yes |
| #1206 | tour-1 | #1204 | 81cc2053 | none | - | FAIL 11/27 | unstable | n/y | yes |
| #1210 | dept-2 | #1206 | 14f33bf5 | none | - | FAIL 11/27 | unstable | n/y | yes |
| #1218 | app-bar | #1210 | 520d44e0 | none | - | FAIL 11/27 | unstable | n/y | yes |
| #1219 | markup-2 | #1218 | 3e610bd6 | none | - | FAIL 11/27 | unstable | n/y | yes |
| #1222 | qlimit | #1219 | 065f35b9 | none | - | FAIL 11/27 | unstable | n/y | yes |
| #1223 | aipkg | #1222 | 01659fa9 | none | - | FAIL 11/27 | unstable | n/y | yes |
| #1284 | listfilter | #1223 | 0f0d2350 | Rejected @0f0d2350 11/28 | none | ok +srv ok | clean | y/y | no (169) |
| #1294 | atlasauto | #1284 | d11800de | Accepted @d11800de 11/28 | none | ok | clean | y/y | no (170) |
| #1297 | own-1b | #1294 | 4229751c | Accepted @4229751c 11/28 | none | ok | clean | y/y | no (171) |
| #1302 | devreq | #1297 | 887da31a | Rejected @887da31a 11/28 | none | ok | clean | y/y | no (172) |
| #1317 | tourops | #1302 | 83433a0b | none | - | FAIL 11/27 | unstable | n/y | yes |
| #1514 | export-1 | #1302 | 00e5b15b | none | - | FAIL 11/28 | unstable | y/y | no (178) |
| #1324 | toursearch | #1317 | f5d9104e | none | - | FAIL 11/27 | unstable | n/y | yes |
| #1418 | compact-1 | #1324 | 3964cf3f | Rejected @3964cf3f 11/28 | none | ok +srv ok | clean | y/y | no (134) |
| #1456 | login-lang | #1418 | 5af68574 | Accepted @5af68574 11/28 | none | ok | clean | y/y | no (145) |

`ok*` means the newest attempt at that head was cancelled and an earlier attempt succeeded.

## 3. What the ledger shows

- **Mergeability:** 20 rows `unstable`, 18 `clean`, 1 `dirty` (#1158). For a stacked row,
  `clean` only says there is no text conflict with its base branch, not with the repo base.
- **Verdicts:** 14 rows carry a `[CLAUDE]` verdict (8 ACCEPTED, 6 REJECTED). Five of the six
  rejections name a sha; #911's rejection is prose only. 25 rows have no verdict in the last
  page of comments.
- **Verdict vs head:** 10 of the 13 sha-bearing verdicts are at the current head. Three are
  not: #877 was accepted at `462b94e` (26 Nov) and has **29 non-merge commits** since, so the
  acceptance does not cover the head; #1158 and #1415 each have one commit after their
  accepted sha.
- **CI at head:** 16 heads green; #871's newest attempt was cancelled and an earlier one
  passed; **17 heads** fail on a single wave - their only web run is from
  2026-11-27T21:10:29Z to 21:13:33Z, and the four runs inspected (#1133, #1157, #1223, #1324)
  all failed the same step `Browser checks (login, admin pages, mobile menu)`. No green attempt
  exists at those heads. #1514 fails separately, on its own 2026-11-28T20:01Z run, at
  `Users and permissions E2E (#883)`.
- **No run at all (4):** #911, #1216, #1415 touch `corporate-site/`, which the web workflow
  does not select; #1158 changes 7 files under `web/` and still has no web run at its head,
  which is a gap rather than a design choice.
- **Preview:** 26 of the 39 heads are ancestors of `ui/preview` @ `5b5fe206`. The 13 outside
  are the five base-rooted PRs plus #959 (167 behind) and the own-1 chain from #1284 on
  (#1284, #1294, #1297, #1302, #1418, #1456, #1514).
- **Body completeness:** 12 rows have no "Skills used" block (911, 1216, 1202, 1204, 1206,
  1210, 1218, 1219, 1222, 1223, 1317, 1324) and 6 have no before/after screenshots (946, 959,
  1133, 1140, 1142, 1157). This is text detection on the PR body only.

## 4. What the stacking implies (facts, not a recommendation)

- Deepest rungs: #1116 is 6 bases deep under #807; #1456 is 23 bases deep under #1133; #1514 branches
  off #1302, so it shares that chain's ancestry but not its tip.
- Rows that are `clean` **and** accepted at their current head: #871, #1216, #1294, #1297,
  #1456. Of these, #1216 is a corporate-site PR with no CI run; the other four are UI PRs with
  a green web run.
- The nine rows behind the closed #778 base (807, 877, 894, 908, 909, 946, 959, 1059, 1116)
  cannot be merged in their current shape; each would carry the withdrawn R3 tables commits.
- The 25 rows from #1133 to #1514 are blocked on draft PR #1119 as a first rung.

## 5. Open questions for the owner

1. `ui/claude-pc-r3-tables`: resurrect #778, or rebase #807/#877/#894 onto the repo base?
   Until one happens, nine PRs have no merge path.
2. #1119 is a draft whose head is the base of 25 PRs. Merge it, close the own-1 chain, or
   rebase #1133 onto base?
3. The 27 Nov 21:10 CI wave: re-run at head, or treat it as environmental? Seventeen PRs have
   no green attempt at their current head.
4. #1158 is accepted at `283b098b`, one commit behind, `dirty`, and ships `web/` changes with
   no web run at all. Re-review or re-run?
5. #877: 29 commits after the accepted sha. Does the 26 Nov acceptance still carry?

## 6. Method and limits

- Rows: open, non-draft PRs with a `ui/` or `site/` head branch, read 2026-11-28 20:00-20:12
  UTC. Drafts are excluded from the table, but a draft can appear as a base (#1119).
- Verdict: the last comment on the PR whose first 600 characters carry `[CLAUDE]` and
  `ACCEPTED`/`REJECTED`; the sha is the first hex token after the keyword. Comments that name
  no sha are marked prose-only.
- `after verdict`: `compare/<verdict sha>...<head>` - `merge-only N` when the only commits are
  merges, `new N` for real commits.
- `web@head`: the newest `BED4BOOK web UI checks` run matching the exact head sha; `+srv` is
  added when a `BED4BOOK v1 server` run exists at the same sha and it did not pass.
- `in ui/preview`: `compare` answers `ahead`/`identical` for the head against `ui/preview`
  @ `5b5fe206`; the number in brackets is `behind_by`.
- `skills/shots`: presence of a "Skills used" section and of an image reference in the PR
  body. An issue-level screenshot does not count.
