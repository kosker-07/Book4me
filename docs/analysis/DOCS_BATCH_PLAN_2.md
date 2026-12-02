# DOCS_BATCH_PLAN_2 - remaining docs-only PRs in ordered F7a batches after #1309

Base: `claude/clever-thompson-awnwcc` at `1d24a985` (snapshot 2026-11-28T00:23Z).
Predecessor: `docs/analysis/DOCS_BATCH_PLAN.md` (#1309, PR #1313, snapshot `f7579822`,
batches 5-13). Most of that plan moved on 2026-11-27: batches merged at 17:32-17:39Z and
18:26-18:30Z (families #982 plus #1295 #1296 #1301 and earlier singles). This plan
re-measured every open docs-only PR, so it also lists the leftovers of batches 5-13 that
are still open, and adds everything opened or moved since #1309.

Method (REST metadata only; no merge, no close, no code change, no file bodies read):

- one `gh pr list --state open --limit 400 --json number,headRefName,headRefOid,isDraft,createdAt,files,mergeStateStatus` -> 321 open PRs, 99 with a `docs/` or `analysis/` branch name;
- docs-only filter: every changed path under `docs/`, none `docs/CODEMAP.md`, none `docs/BED4BOOK_*`;
- blob equality: `git ls-tree -r <base> -- <files>` against `git rev-parse origin/<branch>:<path>`, after one fetch of `refs/heads/docs/*` and `refs/heads/analysis/*`;
- verdicts: last comment on the PR whose first line matches ACCEPTED/REJECTED/HOLD, with `pulls/<n>/reviews` checked where no comment verdict exists (only Graphify reviews everywhere);
- "moved since #1309" = head commit committer time >= 2026-11-27T18:27:11Z, the creation time of PR #1313;
- `files` = changed-file count on the PR; `state` = `mergeStateStatus` at the snapshot.

## 1. Snapshot

| Item | Count |
|---|---|
| Open PRs at snapshot | 321 |
| `docs/` or `analysis/` branch (this lane) | 99 |
| - docs-only, non-draft (in scope) | 90 |
| - spec-file edits (`docs/BED4BOOK_*`, excluded) | 3 (#740, #797, #1120) |
| - drafts (excluded) | 5 (#553, #245, #222, #55, #54) |
| - `AGENTS.md` rule PR (excluded) | 1 (#758) |
| In scope, merge candidates (CLEAN, content missing on base) | 63 |
| In scope, close-only: every blob already on base | 20 |
| In scope, close-only: base holds the newer copy (DIRTY) | 7 |
| Opened or moved since #1309 | 30 (all CLEAN merge candidates) |
| Batches in this plan | 7 (B14-B20: 10+10+10+10+10+10+3) |

Merge candidates by verdict: `ACCEPTED @head` 40 (of which 3 accepted before the last commit, re-check the delta), `ACCEPTED @older sha` 0, `needs verdict` 23.
The untriaged delta rows are #1385, #1323, #1321, #1315, #1314; the other needs-verdict rows are batch-5-13 leftovers nobody has verdict-marked.

## 2. Delta since #1309 (30 rows, the task scope)

Every row here was opened or had its head commit moved after 2026-11-27T18:27Z. All 30
are CLEAN merge candidates; none is close-only and none is DIRTY. Three are ACCEPTED but
gained a commit 1-3 min after the verdict (#1368, #1367, #1366), so the merger should
confirm the post-verdict delta is a docs-only citation fix. `superseded-by` = `-`
for every row: no delta PR duplicates another open PR's file or is already on base.

| PR | Branch | head | files | state | ACCEPTED head | superseded-by |
|---|---|---|---|---|---|---|
| #1385 | `docs/m2-status-3` | `a3da49c7` | 1 | CLEAN | needs verdict | - |
| #1380 | `docs/trf-stack-conflicts` | `352a89d7` | 1 | CLEAN | ACCEPTED @head 352a89d7 | - |
| #1379 | `docs/quota-gates-cases` | `5eb99490` | 1 | CLEAN | ACCEPTED @head 5eb99490 | - |
| #1376 | `docs/search-perf-golden-check` | `15a6971a` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 23:30Z after head 11-27 23:25Z) | - |
| #1375 | `docs/ai-quota-share-cases` | `e3c7181b` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 23:30Z after head 11-27 23:15Z) | - |
| #1374 | `docs/atlas-cmd-cases` | `c87aa0d1` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 23:30Z after head 11-27 23:08Z) | - |
| #1368 | `docs/atlas-find-cases` | `cf20fffe` | 1 | CLEAN | ACCEPTED 11-27 23:00Z, head moved 11-27 23:03Z (re-check delta) | - |
| #1367 | `docs/prod-perm-read-cases` | `4b852369` | 1 | CLEAN | ACCEPTED 11-27 23:00Z, head moved 11-27 23:02Z (re-check delta) | - |
| #1366 | `docs/router-cases` | `a65b7ae3` | 1 | CLEAN | ACCEPTED 11-27 23:00Z, head moved 11-27 23:01Z (re-check delta) | - |
| #1360 | `docs/perf-p95-load-2` | `f77c7ca2` | 1 | CLEAN | ACCEPTED @head f77c7ca2 | - |
| #1358 | `docs/list-filter-cases-2` | `bb6c0be8` | 1 | CLEAN | ACCEPTED @head bb6c0be8 | - |
| #1357 | `docs/trf-ledger-cases` | `ccd3d640` | 1 | CLEAN | ACCEPTED @head ccd3d640 | - |
| #1352 | `docs/preview-qa-3` | `27a57e45` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 22:00Z after head 11-27 21:53Z) | - |
| #1351 | `docs/m1-triage-5` | `7a3b1283` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 22:00Z after head 11-27 21:48Z) | - |
| #1350 | `docs/assist-tenant-cases` | `23e37e45` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 22:00Z after head 11-27 21:42Z) | - |
| #1346 | `docs/pilot-guide-tour` | `67b10e33` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 21:30Z after head 11-27 21:17Z) | - |
| #1345 | `docs/site-deadlinks` | `2da2a12a` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 21:30Z after head 11-27 21:14Z) | - |
| #1344 | `docs/pilot-tour-data` | `d83271ad` | 2 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 21:30Z after head 11-27 21:14Z) | - |
| #1338 | `docs/qlimit-client-brief` | `9b9552b6` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 21:00Z after head 11-27 20:54Z) | - |
| #1337 | `docs/pilot-rerun-plan` | `c84dd3f0` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 21:00Z after head 11-27 20:52Z) | - |
| #1335 | `docs/preview-qa-2` | `f85678a3` | 10 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 21:00Z after head 11-27 20:47Z) | - |
| #1329 | `docs/tour-minor-units` | `65d21f28` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 21:00Z after head 11-27 20:04Z) | - |
| #1328 | `docs/m3-status` | `dd3d0608` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 19:59Z after head 11-27 19:34Z) | - |
| #1323 | `docs/tour-ops-ui-keys` | `d7e8d2f3` | 1 | CLEAN | needs verdict | - |
| #1322 | `docs/pilot-tour-ops` | `99086691` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 21:00Z after head 11-27 20:03Z) | - |
| #1321 | `docs/tour-ledger-cases` | `ef00e65d` | 1 | CLEAN | needs verdict | - |
| #1315 | `docs/tour-ops-2-ui-contract` | `e419e6aa` | 1 | CLEAN | needs verdict | - |
| #1314 | `docs/m1-triage-4` | `6327915f` | 1 | CLEAN | needs verdict | - |
| #1281 | `docs/gate-map-3` | `a46c8d44` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 19:59Z after head 11-27 19:50Z) | - |
| #1252 | `docs/2fa-cases` | `47f860ee` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 19:59Z after head 11-27 19:50Z) | - |

## 3. Batches B14-B20 (all 63 merge candidates)

Order: newest PR number first, the same rule as #1309, so docs that describe the current
code land before deeper history. The pool is the 30 delta rows plus 33 leftovers of
#1309 batches 5-13 that are still open. No row needs a base merge (all CLEAN at
`1d24a985`), and no two rows share a file path, so the order inside a batch does not matter.
A batch is at most 10 PRs; re-read `pulls/<n> --jq .mergeable` immediately before each
merge because GitHub answers `null` for about a minute after every merge.

| Batch | PRs | ACCEPTED (incl. re-check) | needs verdict | PR range |
|---|---|---|---|---|
| 14 | 10 | 9 | 1 | #1385 - #1360 |
| 15 | 10 | 10 | 0 | #1358 - #1337 |
| 16 | 10 | 5 | 5 | #1335 - #1308 |
| 17 | 10 | 8 | 2 | #1307 - #1263 |
| 18 | 10 | 2 | 8 | #1262 - #1171 |
| 19 | 10 | 3 | 7 | #1170 - #1149 |
| 20 | 3 | 3 | 0 | #1141 - #1138 |

### Batch 14 (10 PRs)

| PR | Branch | head | files | state | ACCEPTED head |
|---|---|---|---|---|---|
| #1385 | `docs/m2-status-3` | `a3da49c7` | 1 | CLEAN | needs verdict |
| #1380 | `docs/trf-stack-conflicts` | `352a89d7` | 1 | CLEAN | ACCEPTED @head 352a89d7 |
| #1379 | `docs/quota-gates-cases` | `5eb99490` | 1 | CLEAN | ACCEPTED @head 5eb99490 |
| #1376 | `docs/search-perf-golden-check` | `15a6971a` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 23:30Z after head 11-27 23:25Z) |
| #1375 | `docs/ai-quota-share-cases` | `e3c7181b` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 23:30Z after head 11-27 23:15Z) |
| #1374 | `docs/atlas-cmd-cases` | `c87aa0d1` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 23:30Z after head 11-27 23:08Z) |
| #1368 | `docs/atlas-find-cases` | `cf20fffe` | 1 | CLEAN | ACCEPTED 11-27 23:00Z, head moved 11-27 23:03Z (re-check delta) |
| #1367 | `docs/prod-perm-read-cases` | `4b852369` | 1 | CLEAN | ACCEPTED 11-27 23:00Z, head moved 11-27 23:02Z (re-check delta) |
| #1366 | `docs/router-cases` | `a65b7ae3` | 1 | CLEAN | ACCEPTED 11-27 23:00Z, head moved 11-27 23:01Z (re-check delta) |
| #1360 | `docs/perf-p95-load-2` | `f77c7ca2` | 1 | CLEAN | ACCEPTED @head f77c7ca2 |

### Batch 15 (10 PRs)

| PR | Branch | head | files | state | ACCEPTED head |
|---|---|---|---|---|---|
| #1358 | `docs/list-filter-cases-2` | `bb6c0be8` | 1 | CLEAN | ACCEPTED @head bb6c0be8 |
| #1357 | `docs/trf-ledger-cases` | `ccd3d640` | 1 | CLEAN | ACCEPTED @head ccd3d640 |
| #1352 | `docs/preview-qa-3` | `27a57e45` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 22:00Z after head 11-27 21:53Z) |
| #1351 | `docs/m1-triage-5` | `7a3b1283` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 22:00Z after head 11-27 21:48Z) |
| #1350 | `docs/assist-tenant-cases` | `23e37e45` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 22:00Z after head 11-27 21:42Z) |
| #1346 | `docs/pilot-guide-tour` | `67b10e33` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 21:30Z after head 11-27 21:17Z) |
| #1345 | `docs/site-deadlinks` | `2da2a12a` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 21:30Z after head 11-27 21:14Z) |
| #1344 | `docs/pilot-tour-data` | `d83271ad` | 2 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 21:30Z after head 11-27 21:14Z) |
| #1338 | `docs/qlimit-client-brief` | `9b9552b6` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 21:00Z after head 11-27 20:54Z) |
| #1337 | `docs/pilot-rerun-plan` | `c84dd3f0` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 21:00Z after head 11-27 20:52Z) |

### Batch 16 (10 PRs)

| PR | Branch | head | files | state | ACCEPTED head |
|---|---|---|---|---|---|
| #1335 | `docs/preview-qa-2` | `f85678a3` | 10 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 21:00Z after head 11-27 20:47Z) |
| #1329 | `docs/tour-minor-units` | `65d21f28` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 21:00Z after head 11-27 20:04Z) |
| #1328 | `docs/m3-status` | `dd3d0608` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 19:59Z after head 11-27 19:34Z) |
| #1323 | `docs/tour-ops-ui-keys` | `d7e8d2f3` | 1 | CLEAN | needs verdict |
| #1322 | `docs/pilot-tour-ops` | `99086691` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 21:00Z after head 11-27 20:03Z) |
| #1321 | `docs/tour-ledger-cases` | `ef00e65d` | 1 | CLEAN | needs verdict |
| #1315 | `docs/tour-ops-2-ui-contract` | `e419e6aa` | 1 | CLEAN | needs verdict |
| #1314 | `docs/m1-triage-4` | `6327915f` | 1 | CLEAN | needs verdict |
| #1313 | `docs/docs-batch-plan` | `1a0cb54e` | 1 | CLEAN | needs verdict |
| #1308 | `docs/docs-superseded-map` | `2e1cdbba` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 18:01Z after head 11-27 17:54Z) |

### Batch 17 (10 PRs)

| PR | Branch | head | files | state | ACCEPTED head |
|---|---|---|---|---|---|
| #1307 | `docs/guide-cash-race-cases` | `742db8fa` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 18:01Z after head 11-27 17:50Z) |
| #1306 | `docs/check-redef-audit` | `717cefba` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 18:01Z after head 11-27 17:47Z) |
| #1293 | `docs/preview-qa-1` | `ff59f076` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 18:01Z after head 11-27 16:40Z) |
| #1285 | `docs/ai-center-i18n` | `734c75af` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 18:01Z after head 11-27 16:10Z) |
| #1281 | `docs/gate-map-3` | `a46c8d44` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 19:59Z after head 11-27 19:50Z) |
| #1280 | `docs/tour-ops-2-cases` | `f4874841` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 18:01Z after head 11-27 15:51Z) |
| #1272 | `docs/ui-own-keys` | `e23184ec` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 18:01Z after head 11-27 14:45Z) |
| #1271 | `docs/pilot-prod` | `01342e25` | 1 | CLEAN | ACCEPTED @head 01342e25 |
| #1264 | `docs/qlimit-cases` | `9b20a7ae` | 1 | CLEAN | needs verdict |
| #1263 | `docs/prod-mkt-cases` | `e573d0f0` | 1 | CLEAN | needs verdict |

### Batch 18 (10 PRs)

| PR | Branch | head | files | state | ACCEPTED head |
|---|---|---|---|---|---|
| #1262 | `docs/prod-perm-cases` | `9298e76a` | 1 | CLEAN | ACCEPTED @head 9298e76a |
| #1256 | `docs/dept-cases` | `8e8d9ff1` | 1 | CLEAN | needs verdict |
| #1255 | `docs/ai-pkg-cases` | `43cd0a1b` | 1 | CLEAN | needs verdict |
| #1254 | `docs/pilot-tour-scenarios` | `bcffb71f` | 1 | CLEAN | needs verdict |
| #1253 | `docs/tour-cases-i18n` | `4e5e2bda` | 2 | CLEAN | needs verdict |
| #1252 | `docs/2fa-cases` | `47f860ee` | 1 | CLEAN | ACCEPTED @head (no sha; verdict 11-27 19:59Z after head 11-27 19:50Z) |
| #1226 | `docs/filter-inventory` | `df3a13ac` | 1 | CLEAN | needs verdict |
| #1224 | `docs/site-apply-cases` | `7dd6dbda` | 1 | CLEAN | needs verdict |
| #1179 | `docs/week-metrics-1127` | `dac3b1bc` | 1 | CLEAN | needs verdict |
| #1171 | `docs/seo-1` | `0d6f77c7` | 1 | CLEAN | needs verdict |

### Batch 19 (10 PRs)

| PR | Branch | head | files | state | ACCEPTED head |
|---|---|---|---|---|---|
| #1170 | `docs/perf-red-map` | `35800685` | 1 | CLEAN | needs verdict |
| #1169 | `docs/m1-triage-3` | `0a512243` | 1 | CLEAN | needs verdict |
| #1166 | `docs/m2-status-2` | `ad80a1d3` | 1 | CLEAN | needs verdict |
| #1165 | `docs/otp-ui-keys` | `a2473245` | 1 | CLEAN | needs verdict |
| #1161 | `docs/pilot-markup` | `43c2020e` | 1 | CLEAN | needs verdict |
| #1160 | `docs/atlas-file-i18n` | `9ee0d3f2` | 1 | CLEAN | needs verdict |
| #1159 | `docs/atlas-auto-i18n` | `1dc546b7` | 1 | CLEAN | needs verdict |
| #1151 | `docs/otp-trial-runbook` | `1d184b65` | 1 | CLEAN | ACCEPTED @head 1d184b65 |
| #1150 | `docs/markup-cases` | `b860958c` | 1 | CLEAN | ACCEPTED @head b860958c |
| #1149 | `docs/markup-i18n` | `9f012e39` | 1 | CLEAN | ACCEPTED @head 9f012e39 |

### Batch 20 (3 PRs)

| PR | Branch | head | files | state | ACCEPTED head |
|---|---|---|---|---|---|
| #1141 | `docs/dev-req-cases` | `0e3d0316` | 1 | CLEAN | ACCEPTED @head 0e3d0316 |
| #1139 | `docs/atlas-export-cases` | `35b7624d` | 1 | CLEAN | ACCEPTED @head 35b7624d |
| #1138 | `docs/atlas-auto-cases` | `7eec99a2` | 1 | CLEAN | ACCEPTED @head 7eec99a2 |

## 4. Close-only list (27 PRs: close instead of merge)

Every file in these PRs is already on base. For the 20 identical rows, merging is a no-op;
for the 7 DIRTY rows, base holds the newer copy and a merge would revert it, so close from
the base side. The base blob is the content that replaces the PR.

| PR | Branch | head | file | base blob | why close |
|---|---|---|---|---|---|
| #974 | `docs/pilot-book-scenarios` | `528ae723` | `docs/pilot/PILOT_BOOK_SCENARIOS.md` | `60d0cda392` | identical to base: merging is a no-op |
| #973 | `docs/pilot-crm2-scenarios` | `724daea7` | `docs/pilot/PILOT_CRM2_SCENARIOS.md` | `40cb0bbcf9` | identical to base: merging is a no-op |
| #972 | `docs/v1-trace` | `b951d74e` | `docs/analysis/V1_TRACE.md` | `3f9d66108e` | identical to base: merging is a no-op |
| #970 | `docs/hotel-inv-check` | `228b436b` | `docs/analysis/HOTEL_INV_CHECK.md` | `25bdb5de5c` | identical to base: merging is a no-op |
| #964 | `docs/pilot-contract-scenarios` | `553a8d48` | `docs/pilot/PILOT_CONTRACT_SCENARIOS.md` | `0e3d670a3f` | identical to base: merging is a no-op |
| #963 | `docs/pilot-perm-scenarios` | `370dc112` | `docs/pilot/PILOT_PERM_SCENARIOS.md` | `0ee7e43b8c` | identical to base: merging is a no-op |
| #958 | `docs/pilot-fin-scenarios` | `ba66ea32` | `docs/pilot/PILOT_FIN_SCENARIOS.md` | `d4d6ab6463` | identical to base: merging is a no-op |
| #955 | `docs/pilot-own-scenarios` | `fec1f235` | `docs/pilot/PILOT_OWN_SCENARIOS.md` | `128d87106d` | identical to base: merging is a no-op |
| #953 | `docs/crm2-strings` | `7c4b9a72` | `docs/i18n/CRM2_STRINGS.md` | `8e121cd037` | identical to base: merging is a no-op |
| #949 | `docs/pilot-2fa-scenarios` | `f7f466d4` | `docs/pilot/PILOT_2FA_SCENARIOS.md` | `241a600d69` | identical to base: merging is a no-op |
| #947 | `docs/dmc-domain-guide` | `bbdbae80` | `docs/guides/DMC-OWN-DOMAIN.md` | `15d98477b3` | identical to base: merging is a no-op |
| #939 | `docs/otp-i18n` | `b6f9bf1d` | `docs/analysis/OTP-I18N.md` | `d90124db2e` | identical to base: merging is a no-op |
| #923 | `docs/trf-i18n` | `24258a3e` | `docs/analysis/TRF-I18N.md` | `fe9e311a03` | identical to base: merging is a no-op |
| #914 | `docs/export-matrix` | `f34ce900` | `docs/analysis/EXPORT-MATRIX.md` | `0b3687f7ef` | identical to base: merging is a no-op |
| #895 | `docs/ops-i18n` | `9e016d31` | `docs/analysis/OPS-I18N.md` | `eaa07d7fdf` | identical to base: merging is a no-op |
| #879 | `docs/crm-timeline` | `bec044e3` | `docs/analysis/CRM-TIMELINE-PROPOSAL.md` | `ba49e7307f` | identical to base: merging is a no-op |
| #878 | `docs/crm-openapi` | `192687e4` | `docs/analysis/CRM-OPENAPI.md` | `c0fd0a5685` | identical to base: merging is a no-op |
| #878 | `docs/crm-openapi` | `192687e4` | `docs/analysis/CRM-OPENAPI.yaml` | `15b1390ce7` | identical to base: merging is a no-op |
| #870 | `docs/pilot-crm-scenarios` | `279106b1` | `docs/analysis/PILOT-CRM-SCENARIOS.md` | `23c4d61281` | identical to base: merging is a no-op |
| #861 | `docs/p0-audit` | `d5ce0019` | `docs/analysis/P0-AUDIT.md` | `6d922fd7e0` | identical to base: merging is a no-op |
| #824 | `docs/perf-icons` | `8e6ca042` | `docs/analysis/PERF-ICONS.md` | `170e6c2c1d` | identical to base: merging is a no-op |
| #824 | `docs/perf-icons` | `8e6ca042` | `docs/qa/perf-icons/login-slow3g.png` | `e531de4588` | identical to base: merging is a no-op |
| #962 | `docs/pilot-onb-scenarios` | `0bce83a3` | `docs/pilot/PILOT_ONB_SCENARIOS.md` | `8486a8388e` | base newer (branch would revert it; diff vs base +17/-18) |
| #945 | `docs/pilot-trf-scenarios` | `115cf46c` | `docs/pilot/PILOT_TRF_SCENARIOS.md` | `6d4da4528d` | base newer (branch would revert it; diff vs base +1/-1) |
| #924 | `docs/onb-own-i18n` | `9bae5660` | `docs/analysis/ONB-OWN-I18N.md` | `2e47b34e26` | base newer (branch would revert it; diff vs base +11/-12) |
| #862 | `docs/web-i18n-strings` | `8d5e09e5` | `docs/analysis/WEB-I18N-STRINGS.md` | `abca8e5370` | base newer (branch would revert it; diff vs base +309/-323) |
| #851 | `docs/pilot-staging-setup` | `7f06be55` | `docs/guides/PILOT-STAGING-SETUP-TR.md` | `82bf892876` | base newer (branch would revert it; diff vs base +2/-3) |
| #845 | `docs/pilot-guide-operator` | `ba826417` | `docs/guides/PILOT-GUIDE-OPERATOR.md` | `7008df0095` | base newer (branch would revert it; diff vs base +0/-298) |
| #832 | `docs/pilot-zero-offers` | `cbd53b0e` | `docs/analysis/PILOT-ZERO-OFFERS.md` | `e2a6e16e03` | base newer (branch would revert it; diff vs base +1/-2) |

## 5. Excluded on purpose

- Spec-file edits, never an F7a batch: #740 (`S2_AI_Hizmeti`), #797 (`DMC_Panel_Departmanlar`), #1120 (`S2_AI_Hizmeti`, `DMC_Panel_Departmanlar`, `S4_Entegrasyon`). Spec text goes through Claude first.
- Drafts, out of scope until non-draft: #553 (staging QA step 1), #245 (flight, V1-parked), #222 (commercial terms), #55 and #54 (13 Nov review/roadmap docs).
- #758 edits `AGENTS.md`, not under `docs/`. #822 is the Claude-PC staging-login task. Neither is this lane.
- #1313 is the predecessor `DOCS_BATCH_PLAN.md` itself and sits in batch 16. Merging it next to this doc is harmless (different files); closing it as superseded by this doc is Claude's call, not the worker's.

## 6. Merge rules for this lane

- No workflow selects `docs/**`, so a docs-only PR runs zero GitHub jobs and shows only the `Graphify` check. Do not wait for server/web CI on these rows: the real gate is CLEAN + non-draft + a Graphify verdict.
- Never merge a spec-file PR (#740, #797, #1120) from this list.
- A Graphify review is per commit. Where the body names an older reviewed sha plus a docs-only delta proof, the PASS still holds; do not re-push to trigger a second review.
- Close the section 4 rows; do not merge them. #861, #824, #914, #878, #879, #870 already carry a "Superseded by" comment from an earlier round.

## 7. How to re-prove this table

```bash
gh pr list --state open --limit 400 --json number,headRefName,headRefOid,isDraft,files,mergeStateStatus
git fetch -q origin "+refs/heads/docs/*:refs/remotes/origin/docs/*" "+refs/heads/analysis/*:refs/remotes/origin/analysis/*"
git rev-parse origin/<branch>:<path>   # compare with git rev-parse <base>:<path>
gh api "repos/kosker-07/Book4me/issues/<n>/comments?per_page=100" --jq '[.[] | select(.body | test("ACCEPTED|REJECTED|HOLD"))] | last'
```

Blob equality is the only proof for "already on base"; a path merely existing on base is not
enough, and `changed_files` is measured against the merge base so it overstates what is
missing.

