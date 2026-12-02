# DOCS-BATCH-PLAN - remaining docs-only PRs in ordered F7a batches + close list

Base: `claude/clever-thompson-awnwcc` at `f7579822` (2026-11-27 18:26Z).
Method: REST only, no merge, no close, no code change. One call
`gh pr list --state open --limit 400 --json number,headRefName,title,files,isDraft,mergeable`
(354 open PRs, 26 drafts); `docs/`-only filter on the file list; blob equality against the four
family branches and against base with `git ls-tree -r`; the 66 `UNKNOWN` mergeable rows re-polled
through GraphQL `pullRequest{mergeable}`; conflict files from
`git merge-tree --write-tree --name-only origin/<base> origin/<branch>`.

Follows #1304 (`DOCS_SUPERSEDED_MAP.md`, PR #1308, snapshot `7ce9c9d7`). This plan re-measured
everything at `f7579822`; where the two disagree, this table is newer.

## 1. Snapshot

| Item | Count |
|---|---|
| Open PRs at snapshot | 354 |
| Drafts (excluded) | 26 (5 of them docs-only: #553, #245, #222, #55, #54) |
| Docs-only, non-draft PRs | 131 |
| - superseded by a family (#979-#982) | 39 |
| - the four family PRs | 4 |
| - standalone docs PRs | 88 |
| Excluded: spec-file edits (`docs/BED4BOOK_*`) | 4 (#740, #797, #816, #1120) |
| Mergeable now | 129 MERGEABLE, 2 CONFLICTING (#810, #817) |
| Docs-only PRs whose diff touches `docs/CODEMAP.md` | 0 |
| Docs-only PRs that are a no-op (every blob already on base) | 0 |

The two CONFLICTING rows are exactly the two stacked RU/AR guide children, and both are
superseded by #979 (section 4). So no batch candidate is blocked.

Excluded on purpose, not counted as docs deliverables:

- `docs/BED4BOOK_*` spec edits: #740 (S2 AI, `SPEC-AI-AUTO.md` half is in #981), #797 (DMC panel
  spec), #816 (`BED4BOOK_IS_PLANI.md`), #1120 (S4.15 spec proposal). Spec text goes through Claude
  first; they never enter an F7a batch.
- Drafts #553, #245, #222, #55, #54 (out of scope until they go non-draft).
- #758 (`AGENTS.md`) and #822 (Claude-PC staging task): not under `docs/`, not this lane.

## 2. Batch 4 (already scheduled by #1308, still open at this snapshot)

| PR | Branch | Files | Mergeable | File(s) |
|---|---|---|---|---|
| #981 | `docs/lane-analysis` | 36 | MERGEABLE | see `pulls/981/files` (36 paths) |
| #982 | `docs/lane-qa` | 26 | MERGEABLE | see `pulls/982/files` (26 paths) |
| #1301 | `docs/paystate-cases` | 1 | MERGEABLE | `PAYSTATE_CASES.md` |
| #1296 | `docs/filter-i18n` | 1 | MERGEABLE | `FILTER_I18N.md` |
| #1295 | `docs/list-filter-cases` | 1 | MERGEABLE | `LIST_FILTER_CASES.md` |
| #1293 | `docs/preview-qa-1` | 1 | MERGEABLE | `PREVIEW_QA_1.md` |
| #1285 | `docs/ai-center-i18n` | 1 | MERGEABLE | `AI_CENTER_I18N.md` |
| #1281 | `docs/gate-map-3` | 1 | MERGEABLE | `GATE_MAP_3.md` |
| #1280 | `docs/tour-ops-2-cases` | 1 | MERGEABLE | `TOUR_OPS_2_CASES.md` |
| #1272 | `docs/ui-own-keys` | 1 | MERGEABLE | `UI_OWN_KEYS.md` |

Batch 4 has not merged yet: all ten are still `OPEN` and `MERGEABLE` at `f7579822`. Merge order inside
the batch: families first (#981, #982), then the eight singles. #981 and #982 add disjoint file
sets, so their order does not matter.

## 3. Batches 5-13 (this plan)

Order rules: families first (#979 then #980, the two that are still open), then newest PR number
first inside each batch, so docs that describe current code land before deeper history.
Every row below was `MERGEABLE` at snapshot. Re-read `pulls/<n> --jq .mergeable` immediately
before each merge: GitHub returns `null` for a minute after every merge, and a tight loop over a
stale `null` merges nothing.

### Batch 5 (10 PRs)

| PR | Branch | Files | Mergeable | File(s) |
|---|---|---|---|---|
| #979 | `docs/lane-pilot` | 19 | MERGEABLE | see `pulls/979/files` (19 paths) |
| #980 | `docs/lane-i18n` | 12 | MERGEABLE | see `pulls/980/files` (12 paths) |
| #1308 | `docs/docs-superseded-map` | 1 | MERGEABLE | `DOCS_SUPERSEDED_MAP.md` |
| #1307 | `docs/guide-cash-race-cases` | 1 | MERGEABLE | `GUIDE_CASH_RACE_CASES.md` |
| #1306 | `docs/check-redef-audit` | 1 | MERGEABLE | `CHECK_REDEF_AUDIT.md` |
| #1271 | `docs/pilot-prod` | 1 | MERGEABLE | `PILOT_PROD.md` |
| #1264 | `docs/qlimit-cases` | 1 | MERGEABLE | `QLIMIT-CASES.md` |
| #1263 | `docs/prod-mkt-cases` | 1 | MERGEABLE | `PROD-MKT-CASES.md` |
| #1262 | `docs/prod-perm-cases` | 1 | MERGEABLE | `PROD-PERM-CASES.md` |
| #1256 | `docs/dept-cases` | 1 | MERGEABLE | `DEPT-CASES.md` |

### Batch 6 (10 PRs)

| PR | Branch | Files | Mergeable | File(s) |
|---|---|---|---|---|
| #1255 | `docs/ai-pkg-cases` | 1 | MERGEABLE | `AI_PKG_CASES.md` |
| #1254 | `docs/pilot-tour-scenarios` | 1 | MERGEABLE | `PILOT_TOUR_SCENARIOS.md` |
| #1253 | `docs/tour-cases-i18n` | 2 | MERGEABLE | `TOUR_CASES.md`, `TOUR_I18N.md` |
| #1252 | `docs/2fa-cases` | 1 | MERGEABLE | `2FA-CASES.md` |
| #1226 | `docs/filter-inventory` | 1 | MERGEABLE | `FILTER_INVENTORY.md` |
| #1224 | `docs/site-apply-cases` | 1 | MERGEABLE | `SITE-APPLY-CASES.md` |
| #1179 | `docs/week-metrics-1127` | 1 | MERGEABLE | `WEEK_METRICS_2026-11-27.md` |
| #1171 | `docs/seo-1` | 1 | MERGEABLE | `SEO-1_corporate_site.md` |
| #1170 | `docs/perf-red-map` | 1 | MERGEABLE | `PERF_RED_MAP.md` |
| #1169 | `docs/m1-triage-3` | 1 | MERGEABLE | `M1_TRIAGE_3.md` |

### Batch 7 (10 PRs)

| PR | Branch | Files | Mergeable | File(s) |
|---|---|---|---|---|
| #1166 | `docs/m2-status-2` | 1 | MERGEABLE | `M2_STATUS_2.md` |
| #1165 | `docs/otp-ui-keys` | 1 | MERGEABLE | `OTP_UI_KEYS.md` |
| #1161 | `docs/pilot-markup` | 1 | MERGEABLE | `PILOT-MARKUP.md` |
| #1160 | `docs/atlas-file-i18n` | 1 | MERGEABLE | `ATLAS_FILE_I18N.md` |
| #1159 | `docs/atlas-auto-i18n` | 1 | MERGEABLE | `ATLAS_AUTO_I18N.md` |
| #1151 | `docs/otp-trial-runbook` | 1 | MERGEABLE | `OTP_TRIAL_RUNBOOK.md` |
| #1150 | `docs/markup-cases` | 1 | MERGEABLE | `MARKUP_CASES.md` |
| #1149 | `docs/markup-i18n` | 1 | MERGEABLE | `MARKUP_I18N.md` |
| #1141 | `docs/dev-req-cases` | 1 | MERGEABLE | `DEV_REQ_CASES.md` |
| #1139 | `docs/atlas-export-cases` | 1 | MERGEABLE | `ATLAS_EXPORT_CASES.md` |

### Batch 8 (10 PRs)

| PR | Branch | Files | Mergeable | File(s) |
|---|---|---|---|---|
| #1138 | `docs/atlas-auto-cases` | 1 | MERGEABLE | `ATLAS_AUTO_CASES.md` |
| #1132 | `docs/own-cases` | 1 | MERGEABLE | `OWN_CASES.md` |
| #1129 | `docs/trf-ops-cases` | 1 | MERGEABLE | `TRF_OPS_CASES.md` |
| #1117 | `docs/fin-stmt-cases` | 1 | MERGEABLE | `FIN_STMT_CASES.md` |
| #1114 | `docs/trf-scope-cases` | 1 | MERGEABLE | `TRF_SCOPE_CASES.md` |
| #1113 | `docs/onb-ui-keys` | 1 | MERGEABLE | `ONB_UI_KEYS.md` |
| #1107 | `docs/trf-cancel-cases` | 1 | MERGEABLE | `TRF_CANCEL_CASES.md` |
| #1106 | `docs/crm2-ui-keys` | 1 | MERGEABLE | `CRM2_UI_KEYS.md` |
| #1099 | `docs/crm5-gaps` | 1 | MERGEABLE | `CRM5_GAPS.md` |
| #1098 | `docs/trf-openapi` | 2 | MERGEABLE | `TRF_OPENAPI_GAPS.md`, `transfer.v1.yaml` |

### Batch 9 (10 PRs)

| PR | Branch | Files | Mergeable | File(s) |
|---|---|---|---|---|
| #1097 | `docs/case-sla-proposal` | 1 | MERGEABLE | `CASE_SLA_PROPOSAL.md` |
| #1092 | `docs/pilot-atlas-propose` | 1 | MERGEABLE | `PILOT_ATLAS_PROPOSE.md` |
| #1091 | `docs/pilot-crm5` | 1 | MERGEABLE | `PILOT_CRM5_SCENARIOS.md` |
| #1090 | `docs/crm5-i18n` | 1 | MERGEABLE | `CRM5_I18N.md` |
| #1083 | `docs/gate-map-2` | 1 | MERGEABLE | `GATE_MAP_2.md` |
| #1082 | `docs/p0-audit-2` | 1 | MERGEABLE | `P0_AUDIT_2.md` |
| #1081 | `docs/m1-triage-2` | 1 | MERGEABLE | `M1_PR_TRIAGE_2.md` |
| #1076 | `docs/pilot-blocked-map` | 1 | MERGEABLE | `PILOT_BLOCKED_MAP.md` |
| #1075 | `docs/pilot-setup` | 1 | MERGEABLE | `PILOT_SETUP.md` |
| #1067 | `docs/trf-ui-keys` | 1 | MERGEABLE | `TRF-UI-KEYS.md` |

### Batch 10 (10 PRs)

| PR | Branch | Files | Mergeable | File(s) |
|---|---|---|---|---|
| #1066 | `docs/pilot-index` | 1 | MERGEABLE | `PILOT_INDEX.md` |
| #1062 | `docs/pilot-crm2` | 1 | MERGEABLE | `PILOT_CRM2.md` |
| #1061 | `docs/pilot-sec` | 1 | MERGEABLE | `PILOT_SEC.md` |
| #1060 | `docs/pilot-credit` | 1 | MERGEABLE | `PILOT_CREDIT.md` |
| #1054 | `docs/pilot-ann` | 1 | MERGEABLE | `PILOT_ANN.md` |
| #1053 | `docs/site-copy-2` | 1 | MERGEABLE | `SITE_COPY_2.md` |
| #1052 | `docs/search-flex-pilot` | 1 | MERGEABLE | `SEARCH_FLEX_PILOT.md` |
| #1047 | `docs/trf-outputs-spec` | 1 | MERGEABLE | `TRF_OUTPUTS.md` |
| #1045 | `docs/trf-menu-rule` | 1 | MERGEABLE | `TRF_MENU_RULE.md` |
| #1039 | `docs/pkg2-owner-sheet` | 1 | MERGEABLE | `OWNER_PREVIEW_PKG2_TR.md` |

### Batch 11 (10 PRs)

| PR | Branch | Files | Mergeable | File(s) |
|---|---|---|---|---|
| #1038 | `docs/pkg1-owner-sheet` | 1 | MERGEABLE | `OWNER_PREVIEW_PKG1_TR.md` |
| #1034 | `docs/staging-qa-nologin-2` | 11 | MERGEABLE | `STAGING_QA_NOLOGIN_2.md`, `01-login-en-1440.png`, `02-login-tr-1440.png`, `03-login-ar-1440-rtl.png`, `04-login-ru-1440.png`, `05-login-ar-390-rtl.png`, `06-login-ru-390.png`, `07-badcreds-en-turkish-error.png`, `08-badcreds-ar-turkish-error.png`, `09-badcreds-ru-turkish-error.png`, `10-network-fail-en-turkish.png` |
| #1033 | `docs/pilot-guide-trf` | 1 | MERGEABLE | `PILOT_GUIDE_TRF_SALE.md` |
| #1032 | `docs/trf-guide-ru-ar` | 1 | MERGEABLE | `TRF_OPS_GUIDE_RU_AR.md` |
| #1027 | `docs/m3b-status` | 1 | MERGEABLE | `M3B_STATUS.md` |
| #1025 | `docs/pkg2-readiness` | 1 | MERGEABLE | `PKG2_READINESS.md` |
| #1021 | `docs/map-provider-brief` | 1 | MERGEABLE | `MAP_PROVIDER_BRIEF.md` |
| #1018 | `docs/pkg1-readiness` | 1 | MERGEABLE | `PKG1_READINESS.md` |
| #1017 | `docs/m1-pr-triage` | 1 | MERGEABLE | `M1_PR_TRIAGE.md` |
| #1010 | `docs/trf-gaps-905` | 1 | MERGEABLE | `TRF_GAPS_905.md` |

### Batch 12 (10 PRs)

| PR | Branch | Files | Mergeable | File(s) |
|---|---|---|---|---|
| #1004 | `docs/ui-trf-e2e-plan` | 1 | MERGEABLE | `UI_TRF_E2E_PLAN.md` |
| #1003 | `docs/dept-route-map` | 1 | MERGEABLE | `DEPT_ROUTE_MAP.md` |
| #1002 | `docs/m2-status` | 1 | MERGEABLE | `M2_STATUS.md` |
| #993 | `docs/trf-ops-guide` | 1 | MERGEABLE | `TRF_OPS_GUIDE.md` |
| #992 | `docs/pilot-dept-scenarios` | 1 | MERGEABLE | `PILOT_DEPT_SCENARIOS.md` |
| #991 | `docs/dept-landing-i18n` | 1 | MERGEABLE | `DEPT_LANDING.md` |
| #984 | `docs/trf-mail` | 1 | MERGEABLE | `TRF_MAIL.md` |
| #983 | `docs/trf-pickup-table` | 2 | MERGEABLE | `TRF_PICKUP_TABLE.md`, `trf_pickup_times.csv` |
| #743 | `test/s1-120-126-security-coverage` | 1 | MERGEABLE | `COV_SEC_120_126.md` |
| #733 | `test/s1-170-177-assistant-coverage` | 1 | MERGEABLE | `S1-20-ASSISTANT-COVERAGE.md` |

### Batch 13 (2 PRs)

| PR | Branch | Files | Mergeable | File(s) |
|---|---|---|---|---|
| #595 | `feature/hb-cert-checklist` | 2 | MERGEABLE | `HB_CERT_checklist.md`, `HB_CERT_gaps.md` |
| #510 | `qa/321-sidebar-evidence` | 19 | MERGEABLE | `README.md`, `report.json`, `ar-desktop-sidebar.png`, `ar-mobile-drawer.png`, `backoffice-integrations.png`, `backoffice-search.png`, `dmc-integrations.png`, `dmc-search.png`, `dmc-search2.png`, `en-desktop-integrations.png`, `en-desktop-search-hotelbeds.png`, `en-desktop-sidebar.png`, `en-mobile-drawer.png`, `ru-desktop-sidebar.png`, `ru-mobile-drawer.png`, `sub-integrations.png`, `sub-search.png`, `tr-desktop-sidebar.png`, `tr-mobile-drawer.png` |

Total in batches 5-13: 82 PRs (8 batches of 10 and a final batch of 2).

### 3.1 Batch-independent notes

- Batches are advisory: every batch member is currently `MERGEABLE`, so a merger may pull a
  PR forward when a batch is short. The only hard rule is families of the same family set
  before their superseded originals get closed.
- #1308 and #1307 are in batch 5 as the two newest docs PRs (the superseded map of #1304 and
  the guide cash-race cases of #1305).

## 4. Superseded originals - close list per family merge

Never close one of these before its family PR is merged: the family branch holds the content,
the original only holds the pre-fold copy. After the family merge, close each row with
`gh pr close <n>` and leave the branch in place.

### #979 `docs/lane-pilot` - closes 20 originals, adds 17 docs paths that base lacks

| Original PR | Files | Family content |
|---|---|---|
| #810 | `PILOT-GUIDE-AGENCY.md` | identical blob |
| #817 | `PILOT-GUIDE-DMC.md` | identical blob |
| #825 | `PILOT-SUPPORT.md` | identical blob |
| #832 | `PILOT-ZERO-OFFERS.md` | family holds the newer blob (+RU/AR or re-anchor) |
| #835 | `ONIZLEME-KONTROL-TR.md` | identical blob |
| #844 | `ATLAS-QA-SET.md` | identical blob |
| #845 | `PILOT-GUIDE-OPERATOR.md` | family holds the newer blob (+RU/AR or re-anchor) |
| #851 | `PILOT-STAGING-SETUP-TR.md` | family holds the newer blob (+RU/AR or re-anchor) |
| #852 | `PILOT-GUIDE-OPERATOR.md` | identical blob |
| #870 | `PILOT-CRM-SCENARIOS.md` | identical blob |
| #945 | `PILOT_TRF_SCENARIOS.md` | family holds the newer blob (+RU/AR or re-anchor) |
| #947 | `DMC-OWN-DOMAIN.md` | identical blob |
| #949 | `PILOT_2FA_SCENARIOS.md` | identical blob |
| #955 | `PILOT_OWN_SCENARIOS.md` | identical blob |
| #958 | `PILOT_FIN_SCENARIOS.md` | identical blob |
| #962 | `PILOT_ONB_SCENARIOS.md` | family holds the newer blob (+RU/AR or re-anchor) |
| #963 | `PILOT_PERM_SCENARIOS.md` | identical blob |
| #964 | `PILOT_CONTRACT_SCENARIOS.md` | identical blob |
| #973 | `PILOT_CRM2_SCENARIOS.md` | identical blob |
| #974 | `PILOT_BOOK_SCENARIOS.md` | identical blob |

### #980 `docs/lane-i18n` - closes 10 originals, adds 11 docs paths that base lacks

| Original PR | Files | Family content |
|---|---|---|
| #834 | `VOUCHER-I18N.md` | identical blob |
| #843 | `MAIL-I18N.md` | identical blob |
| #853 | `WEB-I18N-PARITY.md` | identical blob |
| #862 | `WEB-I18N-STRINGS.md` | family holds the newer blob (+RU/AR or re-anchor) |
| #869 | `CRM-I18N.md` | identical blob |
| #895 | `OPS-I18N.md` | identical blob |
| #923 | `TRF-I18N.md` | identical blob |
| #924 | `ONB-OWN-I18N.md` | family holds the newer blob (+RU/AR or re-anchor) |
| #939 | `OTP-I18N.md` | identical blob |
| #953 | `CRM2_STRINGS.md` | identical blob |

### #981 `docs/lane-analysis` - closes 7 originals, adds 9 docs paths that base lacks

| Original PR | Files | Family content |
|---|---|---|
| #860 | `PERM-MATRIX.md` | identical blob |
| #868 | `CRM-API-GAP.md` | identical blob |
| #878 | `CRM-OPENAPI.md`, `CRM-OPENAPI.yaml` | identical blob |
| #879 | `CRM-TIMELINE-PROPOSAL.md` | identical blob |
| #914 | `EXPORT-MATRIX.md` | identical blob |
| #970 | `HOTEL_INV_CHECK.md` | identical blob |
| #972 | `V1_TRACE.md` | identical blob |

### #982 `docs/lane-qa` - closes 2 originals, adds 3 docs paths that base lacks

| Original PR | Files | Family content |
|---|---|---|
| #824 | `PERF-ICONS.md`, `login-slow3g.png` | identical blob |
| #861 | `P0-AUDIT.md` | identical blob |

Close-list total: 39 originals. Two of them (#810, #817) are the stacked RU/AR children whose
content #979 carries verbatim, so they are safe to close after #979 lands.

## 5. Conflicting docs PRs

| PR | Branch | Mergeable | Conflicting file | Resolution |
|---|---|---|---|---|
| #810 | `docs/pilot-guide-agency-ru` | CONFLICTING | `docs/analysis/PILOT-GUIDE-AGENCY.md` | do not merge: superseded by #979, close after #979 |
| #817 | `docs/pilot-guide-dmc-ru` | CONFLICTING | `docs/analysis/PILOT-GUIDE-DMC.md` | do not merge: superseded by #979, close after #979 |

Both are add/add conflicts on the parent guide file: the parent (#795, #794) is already on base
and the children carry the parent plus the RU/AR sections, which #979 holds as the same blob.
No batch candidate and no family PR is conflicting at `f7579822`.

## 6. Merge-safety proofs

- File sets: the four families add disjoint path sets, and the 88 standalone PRs each own
  distinct files. No two batch members edit the same doc, so batch order inside a batch is free.
- `docs/CODEMAP.md`: absent from all 131 diffs. The generated file is refreshed by the codemap
  workflow on every base push; it never conflicts in this queue.
- #979 and #980 merge clean into `f7579822` at this snapshot
  (`git merge-tree --write-tree` returns a bare tree sha for both), so the three conflicts that
  #1308 measured at `7ce9c9d7` are gone: base already carries the parent guides.
- No docs-only PR in this queue is a no-op: each one still adds at least one blob that base does
  not have. The 57 already-identical family files that #1308 listed are no-ops inside the family
  merge only, not whole PRs.

## 7. After the families land

The four family PRs carry 40 docs paths that base lacks, and they close the 39 originals of
section 4. That takes the docs queue from 131 to 88 standalone PRs: batch 4 takes 8 of them,
batches 5-13 take the other 80, and #979/#980 ride at the head of batch 5.
Re-run section 1 on the new base before batch 9: a family merge can turn a later PR into a
no-op (every blob already on base), and a no-op should be closed, not merged.

