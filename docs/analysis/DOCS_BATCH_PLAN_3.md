# DOCS-BATCH-PLAN-3 — close-only list and F7a batches 9-12

Measured 2026-11-28 16:23Z (task #1465). Base `claude/clever-thompson-awnwcc` tip `39a8cb61`
(docs content `b963cab4`); the tip is a codemap bot commit, the doc blobs equal `b963cab4`.

Scope: open PRs whose head branch starts with `docs/` or `analysis/`, non-draft. At measure time
that set was 104 PRs: 97 `clean`, 7 `dirty` (the known close-only supersets), 5 drafts excluded.

Re-checked 2026-11-28 16:32Z: 110 open lane PRs, 105 non-draft = 98 `clean` + the same 7 `dirty`,
5 drafts. The three added since the measure are this task's own trio (#1467 M3C-STATUS-1,
#1468 VERIFY-QUEUE-1, #1469 this file); they join a later batch once CLAUDE has a verdict.

Method, per PR: `pulls/<n>` for head sha and `mergeable_state`; `pulls/<n>/files` for the paths;
`git rev-parse origin/<base>:<path>` vs `git rev-parse origin/<branch>:<path>` for the blobs;
`issues/<n>/comments` last lines for the verdict. Verdict counts as "at head" only when the
comment names the current head sha.

## 1. Close-only list (27)

Every row is already on base: either the blobs are byte-identical (`identical`, nothing to merge)
or base carries a longer/newer copy (`base newer`, the branch would revert content). These need
**close**, not merge. Workers never close PRs; this table is the merger's list.

| PR | file | base blob | PR blob | status |
|---|---|---|---|---|
| #824 | `docs/analysis/PERF-ICONS.md` | `170e6c2c` | `170e6c2c` | identical |
| #824 | `docs/qa/perf-icons/login-slow3g.png` | `e531de45` | `e531de45` | identical |
| #861 | `docs/analysis/P0-AUDIT.md` | `6d922fd7` | `6d922fd7` | identical |
| #870 | `docs/analysis/PILOT-CRM-SCENARIOS.md` | `23c4d612` | `23c4d612` | identical |
| #878 | `docs/analysis/CRM-OPENAPI.md` | `c0fd0a56` | `c0fd0a56` | identical |
| #878 | `docs/analysis/CRM-OPENAPI.yaml` | `15b1390c` | `15b1390c` | identical |
| #879 | `docs/analysis/CRM-TIMELINE-PROPOSAL.md` | `ba49e730` | `ba49e730` | identical |
| #895 | `docs/analysis/OPS-I18N.md` | `eaa07d7f` | `eaa07d7f` | identical |
| #914 | `docs/analysis/EXPORT-MATRIX.md` | `0b3687f7` | `0b3687f7` | identical |
| #923 | `docs/analysis/TRF-I18N.md` | `fe9e311a` | `fe9e311a` | identical |
| #939 | `docs/analysis/OTP-I18N.md` | `d90124db` | `d90124db` | identical |
| #947 | `docs/guides/DMC-OWN-DOMAIN.md` | `15d98477` | `15d98477` | identical |
| #949 | `docs/pilot/PILOT_2FA_SCENARIOS.md` | `241a600d` | `241a600d` | identical |
| #953 | `docs/i18n/CRM2_STRINGS.md` | `8e121cd0` | `8e121cd0` | identical |
| #955 | `docs/pilot/PILOT_OWN_SCENARIOS.md` | `128d8710` | `128d8710` | identical |
| #958 | `docs/pilot/PILOT_FIN_SCENARIOS.md` | `d4d6ab64` | `d4d6ab64` | identical |
| #963 | `docs/pilot/PILOT_PERM_SCENARIOS.md` | `0ee7e43b` | `0ee7e43b` | identical |
| #964 | `docs/pilot/PILOT_CONTRACT_SCENARIOS.md` | `0e3d670a` | `0e3d670a` | identical |
| #970 | `docs/analysis/HOTEL_INV_CHECK.md` | `25bdb5de` | `25bdb5de` | identical |
| #972 | `docs/analysis/V1_TRACE.md` | `3f9d6610` | `3f9d6610` | identical |
| #973 | `docs/pilot/PILOT_CRM2_SCENARIOS.md` | `40cb0bbc` | `40cb0bbc` | identical |
| #974 | `docs/pilot/PILOT_BOOK_SCENARIOS.md` | `60d0cda3` | `60d0cda3` | identical |
| #832 | `docs/analysis/PILOT-ZERO-OFFERS.md` | `e2a6e16e` | `579775c0` | base newer |
| #845 | `docs/guides/PILOT-GUIDE-OPERATOR.md` | `7008df00` | `7eaba8ce` | base newer |
| #851 | `docs/guides/PILOT-STAGING-SETUP-TR.md` | `82bf8928` | `5c9672ae` | base newer |
| #862 | `docs/analysis/WEB-I18N-STRINGS.md` | `abca8e53` | `19f9dea8` | base newer |
| #924 | `docs/analysis/ONB-OWN-I18N.md` | `2e47b34e` | `f9e4f255` | base newer |
| #945 | `docs/pilot/PILOT_TRF_SCENARIOS.md` | `6d4da452` | `d4f6fdd3` | base newer |
| #962 | `docs/pilot/PILOT_ONB_SCENARIOS.md` | `8486a838` | `dbca7dee` | base newer |

Reading: 20 PRs are `identical` (one per file, 21 rows) and 7 are `base newer`
(#832 #845 #851 #862 #924 #945 #962 — the stacked-child docs whose parent landed first).
None of the 27 has anything left to add, so a merge would be a no-op or a revert.

## 2. F7a batches 9-12 (max 10 each)

From the remaining clean docs-only PRs: every path under `docs/`, no `docs/CODEMAP.md`,
no `docs/BED4BOOK_*` spec file, no deletions. 72 PRs qualify. Order: ACCEPTED-at-head first
(18), then PRs without a covering verdict (54), lowest number first. Later batches continue the
same order (32 PRs stay after batch 12).

### Batch 9 (10 PRs)

| PR | file | head | verdict |
|---|---|---|---|
| #1138 | `docs/analysis/ATLAS_AUTO_CASES.md` | `7eec99a2` | ACCEPTED at head |
| #1139 | `docs/analysis/ATLAS_EXPORT_CASES.md` | `35b7624d` | ACCEPTED at head |
| #1141 | `docs/analysis/DEV_REQ_CASES.md` | `0e3d0316` | ACCEPTED at head |
| #1149 | `docs/analysis/MARKUP_I18N.md` | `9f012e39` | ACCEPTED at head |
| #1150 | `docs/analysis/MARKUP_CASES.md` | `b860958c` | ACCEPTED at head |
| #1151 | `docs/analysis/OTP_TRIAL_RUNBOOK.md` | `1d184b65` | ACCEPTED at head |
| #1262 | `docs/analysis/PROD-PERM-CASES.md` | `9298e76a` | ACCEPTED at head |
| #1271 | `docs/pilot/PILOT_PROD.md` | `01342e25` | ACCEPTED at head |
| #1357 | `docs/analysis/TRF_LEDGER_CASES.md` | `ccd3d640` | ACCEPTED at head |
| #1358 | `docs/analysis/LIST_FILTER_CASES.md` | `bb6c0be8` | ACCEPTED at head |

### Batch 10 (10 PRs)

| PR | file | head | verdict |
|---|---|---|---|
| #1360 | `docs/analysis/PERF_P95_LOAD_2.md` | `f77c7ca2` | ACCEPTED at head |
| #1379 | `docs/analysis/QUOTA_GATES_CASES.md` | `5eb99490` | ACCEPTED at head |
| #1380 | `docs/analysis/TRF_STACK_CONFLICTS.md` | `352a89d7` | ACCEPTED at head |
| #1434 | `docs/analysis/M2_STATUS_1.md` | `45518f8b` | ACCEPTED at head |
| #1457 | `docs/qa/PREVIEW_QA_4_HERO.md` | `2ba497bb` | ACCEPTED at head |
| #1459 | `docs/analysis/M1_TRIAGE_7.md` | `daad6a7d` | ACCEPTED at head |
| #1460 | `docs/analysis/GEO1_CASES.md` | `ae0e4104` | ACCEPTED at head |
| #1461 | `docs/analysis/GEO1_CASES.md` | `58b8d032` | ACCEPTED at head |
| #1159 | `docs/analysis/ATLAS_AUTO_I18N.md` | `1dc546b7` | no verdict |
| #1160 | `docs/analysis/ATLAS_FILE_I18N.md` | `9ee0d3f2` | no verdict |

### Batch 11 (10 PRs)

| PR | file | head | verdict |
|---|---|---|---|
| #1161 | `docs/analysis/PILOT-MARKUP.md` | `43c2020e` | no verdict |
| #1165 | `docs/analysis/OTP_UI_KEYS.md` | `a2473245` | no verdict |
| #1166 | `docs/analysis/M2_STATUS_2.md` | `ad80a1d3` | no verdict |
| #1169 | `docs/analysis/M1_TRIAGE_3.md` | `0a512243` | no verdict |
| #1170 | `docs/analysis/PERF_RED_MAP.md` | `35800685` | no verdict |
| #1171 | `docs/analysis/SEO-1_corporate_site.md` | `0d6f77c7` | no verdict |
| #1179 | `docs/analysis/WEEK_METRICS_2026-11-27.md` | `dac3b1bc` | no verdict |
| #1224 | `docs/analysis/SITE-APPLY-CASES.md` | `7dd6dbda` | no verdict |
| #1226 | `docs/analysis/FILTER_INVENTORY.md` | `df3a13ac` | no verdict |
| #1252 | `docs/analysis/2FA-CASES.md` | `47f860ee` | ACCEPTED (older sha) |

### Batch 12 (10 PRs)

| PR | file | head | verdict |
|---|---|---|---|
| #1253 | `docs/analysis/TOUR_CASES.md` | `4e5e2bda` | no verdict |
| #1254 | `docs/pilot/PILOT_TOUR_SCENARIOS.md` | `bcffb71f` | no verdict |
| #1255 | `docs/analysis/AI_PKG_CASES.md` | `43cd0a1b` | no verdict |
| #1256 | `docs/analysis/DEPT-CASES.md` | `8e8d9ff1` | no verdict |
| #1263 | `docs/analysis/PROD-MKT-CASES.md` | `e573d0f0` | no verdict |
| #1264 | `docs/analysis/QLIMIT-CASES.md` | `9b20a7ae` | no verdict |
| #1313 | `docs/analysis/DOCS_BATCH_PLAN.md` | `1a0cb54e` | no verdict |
| #1314 | `docs/analysis/M1_PR_TRIAGE_4.md` | `6327915f` | no verdict |
| #1315 | `docs/analysis/TOUR_OPS_2_UI_CONTRACT.md` | `e419e6aa` | no verdict |
| #1321 | `docs/analysis/TOUR_LEDGER_CASES.md` | `ef00e65d` | no verdict |


## 3. Hazards

1. **#797 is no longer a delete hazard (re-checked 2026-11-28 16:30Z).** Its owner base-merged the
   branch: head is now `944e1589`, the spec file is 487 lines (same as base), `git diff --numstat`
   = `2 2`, and `## S1.30` is still present (5 matches). The 394-line copy that would have deleted
   S1.30 is gone, so the PR is a clean two-line retention edit. It still stays out of the F7a
   batches because it edits spec text (hazard 2), not because of a revert risk.
2. **Spec-text PRs stay out of F7a.** #740, #1120, #1413 edit `docs/BED4BOOK_*` files and
   #758 edits `AGENTS.md`; spec text changes go through Claude first. They are not batch material
   even though they are docs-only and clean.
3. **No delete hazard inside the 72 candidates.** Every one reports `deletions = 0` in the
   PR stats, so none of them can remove base lines. The only deletions in the lane set are the
   spec PRs above (#740 1, #1120 7, #758 5, and #797 2 after its base merge).
4. **No CODEMAP PR in the clean set.** All 72 add paths under `docs/` only and none touches
   `docs/CODEMAP.md`, so no batch needs the generated-file resolution.

## 4. Not in these batches

- 7 dirty PRs -> section 1 (close-only).
- 5 drafts (#54 #55 #222 #245 #553) -> untouched.
- 5 spec/AGENTS PRs -> section 3.
- 32 clean docs PRs after batch 12 -> same order, next plan.
