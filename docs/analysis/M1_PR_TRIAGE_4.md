# M1 PR triage 4 - every open product / UI PR at base `f7579822`

Measured 2026-11-27 18:29-18:47 UTC against `origin/claude/clever-thompson-awnwcc` = `f7579822`.
Task: #1310. Read-only snapshot: no PR was merged, closed, relabelled or pushed.

## 1. Scope and method

Every open non-draft PR that is **not** docs-only is in scope: `server/`, `web/`, `tests/`,
`infra/`, `tools/`, `src/` changes. Docs-only PRs are excluded here and are planned separately
in `DOCS_BATCH_PLAN.md` (#1309 / PR #1313).

- Snapshot: one GraphQL pass over all open PRs (`number`, `headRefOid`, `mergeable`,
  `mergeStateStatus`, `changedFiles`, labels, last 6 comments, `statusCheckRollup.state`).
- Verdict: newest comment whose first line carries `ACCEPTED` / `REJECTED` / `HOLD` / `VERIFY` /
  `FIXED`. The reviewer and the workers share one GitHub account, so a login filter is useless;
  the token is the only reliable signal.
- Red job: `commits/<sha>/check-runs` for each head, then `actions/jobs/<id>` steps of every
  failed check, so a perf-only red is separated from a real test red.
- Parked classes (out of V1 until release): mapping, package/tour sale, flight, agent autonomy,
  real supplier, rebooking/raterelay, outbound API, cache. They are counted in section 4 and
  left out of the V1 tables.

## 2. Counts

| Bucket | Count |
| --- | --- |
| Open PRs in total | 354 |
| Draft PRs (any kind) | 25 (354 - 198 - 131) |
| Docs-only non-draft (separate plan) | 131 |
| **Product / UI non-draft (this table)** | **198** |
| of which parked (out of V1) | 20 |
| of which V1 | 178 |

Mergeable state of the V1 set: mergeable 99, conflicting 41, true 20, false 18.
CI rollup of the V1 set: failure 49, success 124, pending 4, none 1.

| Single blocker | PRs |
| --- | --- |
| REJECTED at head - the author must act before M1 | 17 |
| HOLD - review side stopped the PR | 1 |
| ACCEPTED, but at an older head - CI must run again on the current head | 51 |
| CI red on something other than the perf step | 25 |
| CI red only on the search p95 perf step (perf-only) | 5 |
| Green enough, but the branch conflicts with base - a merge refresh is needed | 27 |
| No verdict in the last 6 comments | 15 |
| VERIFY / FIXED without an ACCEPTED at head - the review side must answer | 17 |
| Ready - ACCEPTED at head, clean merge, CI green | 20 |
| parked (out of V1) | 20 |

## 3. Tables (V1 product / UI PRs, one blocker each)

### 3.1 REJECTED at head - the author must act before M1 (17)

| PR | branch | head | files | verdict | CI | merge | labels |
| --- | --- | --- | --- | --- | --- | --- | --- |
| #1233 | `feature/atlas-cmd-1` | `a1a500ca` | 15 | REJECTED 8bfd1d52 (older) | failure (CI policy contracts (tests/ci, no database)) | conflicting | - |
| #1229 | `feature/atlas-export-1` | `afd244c7` | 16 | REJECTED d818ffcb (older) | success | mergeable | - |
| #1172 | `feature/atlas-auto-1` | `f99c43da` | 13 | REJECTED 6de5e814 (older) | pending | mergeable | - |
| #1012 | `feature/dept-mon-2` | `e170c748` | 7 | REJECTED 0cf4b068 (older) | success | mergeable | - |
| #959 | `ui/claude-pc-crm-2` | `111f1018` | 16 | REJECTED 4b2b7c49 (older) | failure (CI policy contracts (tests/ci, no database)) | mergeable | - |
| #936 | `feature/crm-approvals` | `a466d28e` | 9 | REJECTED 3a097184 (older) | success | conflicting | - |
| #933 | `feature/trf-sale-1` | `f6938fa0` | 61 | REJECTED 9dd423f7 (older) | success | mergeable | - |
| #922 | `feature/crm-opp-value` | `21cc2ee8` | 6 | REJECTED a5291ed9 (older) | failure (Basic performance smoke test (search p95 must stay under 500 ms)) | conflicting | - |
| #911 | `ui/claude-pc-site-r1` | `de8d1065` | 99 | REJECTED  | failure (Run bilingual browser tests) | mergeable | - |
| #778 | `ui/claude-pc-r3-tables` | `939793f5` | 40 | REJECTED 23bb4511 (older) | failure (CI policy contracts (tests/ci, no database)) | conflicting | - |
| #675 | `test/s1-045-125-dmc-update-backup` | `2b0e86e5` | 7 | REJECTED 2b0e86e5 | success | mergeable | - |
| #597 | `feature/ui-10-design-tokens` | `f025dd7d` | 2 | REJECTED f025dd7 | failure (Five-tab compact search browser checks (#243 desktop/mobile)) | mergeable | - |
| #596 | `feature/ui-8-tablet-sidebar` | `b8c72923` | 2 | REJECTED b8c7292 | success | mergeable | - |
| #591 | `feature/gemini-l-ui-8-ui-10` | `ad8e6edc` | 4 | REJECTED ad8e6edc | success | mergeable | ui, claude-pc |
| #560 | `feature/ai3-assistant-approval` | `d5d26d03` | 24 | REJECTED 5ade346 (older) | success | conflicting | - |
| #465 | `feature/crm4a-booking-cases` | `eea210ad` | 8 | REJECTED eea210ad | success | conflicting | - |
| #339 | `feature/s4-7-supplier-call-log` | `b48c0bd9` | 8 | REJECTED b48c0bd | failure (Run npm run test:server) | conflicting | - |

### 3.2 HOLD - review side stopped the PR (1)

| PR | branch | head | files | verdict | CI | merge | labels |
| --- | --- | --- | --- | --- | --- | --- | --- |
| #985 | `feature/ops-dept-1-permissions` | `f161c605` | 26 | HOLD f161c605 | success | mergeable | - |

### 3.3 ACCEPTED, but at an older head - CI must run again on the current head (51)

| PR | branch | head | files | verdict | CI | merge | labels |
| --- | --- | --- | --- | --- | --- | --- | --- |
| #1265 | `feature/own2-contract-import-owner` | `49b1ed48` | 3 | ACCEPTED efb49756 (older) | success | conflicting | - |
| #1230 | `feature/ai-pkg-meter-1` | `2bbb70b6` | 14 | ACCEPTED a768c51b (older) | failure (Basic performance smoke test (search p95 must stay under 500 ms)) | mergeable | - |
| #1220 | `feature/resale-seal-1` | `ce16b3e8` | 10 | ACCEPTED 74f5a1a5 (older) | pending | mergeable | - |
| #1203 | `feature/markup-1-customer-markup` | `f5bdb878` | 5 | ACCEPTED 76e670a1 (older) | failure (Basic performance smoke test (search p95 must stay under 500 ms)) | mergeable | - |
| #1197 | `ui/claude-pc-inv-1` | `eae79e18` | 17 | ACCEPTED 14025378 (older) | failure (Browser checks (login, admin pages, mobile menu)) | mergeable | - |
| #1158 | `ui/claude-pc-otp-trial` | `5f1b6018` | 13 | ACCEPTED 283b098b (older) | success | conflicting | - |
| #1093 | `feature/fin-stmt-1-statement` | `abed8b1a` | 4 | ACCEPTED 3cbd5210 (older) | success | mergeable | - |
| #1058 | `fix/trf-fx-1` | `004de6c7` | 5 | ACCEPTED f82ed75e (older) | success | mergeable | - |
| #1019 | `feature/trf-cancel-1` | `a9ff5f87` | 7 | ACCEPTED 17945feb (older) | failure (Basic performance smoke test (search p95 must stay under 500 ms)) | conflicting | - |
| #1001 | `fix/crm-module-template` | `5c27530e` | 5 | ACCEPTED 9f41e16a (older) | failure (Basic performance smoke test (search p95 must stay under 500 ms)) | conflicting | - |
| #999 | `feature/dept-mon-1` | `153724ac` | 8 | ACCEPTED 21680f15 (older) | failure (Basic performance smoke test (search p95 must stay under 500 ms)) | conflicting | - |
| #941 | `ci/zero-skip-gate` | `84c90742` | 5 | ACCEPTED 19947064 (older) | failure (Basic performance smoke test (search p95 must stay under 500 ms)) | conflicting | - |
| #932 | `feature/2fa-all-trusted-device` | `475f0fd5` | 12 | ACCEPTED 87a28e21 (older) | pending | mergeable | - |
| #926 | `test/s1-180-181-customer-360-coverage` | `b15a356d` | 7 | ACCEPTED a798d67b (older) | failure (Basic performance smoke test (search p95 must stay under 500 ms)) | conflicting | - |
| #921 | `fix/codex-l-ci19-perf-smoke` | `fd2d2bbb` | 4 | ACCEPTED 1959aac4 (older) | success | conflicting | - |
| #917 | `feature/voucher-i18n` | `c05a62ea` | 6 | ACCEPTED 56b1c6a5 (older) | failure (Basic performance smoke test (search p95 must stay under 500 ms)) | conflicting | - |
| #910 | `feature/crm-reminder-history-settings` | `8dc8d5a8` | 5 | ACCEPTED f32e7c1e (older) | success | conflicting | - |
| #907 | `test/sec-sweep-d-agencies-mail` | `87666089` | 1 | ACCEPTED 21274dd5 (older) | failure (Basic performance smoke test (search p95 must stay under 500 ms)) | mergeable | - |
| #902 | `feature/agency-plan` | `dbb7de84` | 6 | ACCEPTED b09d35ab (older) | success | conflicting | - |
| #901 | `feature/ann-1-announcements` | `a080aeb0` | 8 | ACCEPTED 74471203 (older) | success | mergeable | - |
| #877 | `ui/claude-pc-staging-fix-1` | `0ce96861` | 15 | ACCEPTED 462b94e (older) | success | mergeable | - |
| #871 | `ui/claude-pc-crm-ui-1` | `2a10f152` | 28 | ACCEPTED a561998 (older) | success | conflicting | - |
| #854 | `test/s1-094-098-fx-finance-coverage` | `37a11cbb` | 25 | ACCEPTED 3444ce3 (older) | success | mergeable | - |
| #836 | `test/sec-sweep-a-catalog` | `4f742d48` | 1 | ACCEPTED e4507c41 (older) | success | mergeable | - |
| #818 | `test/s1-001-panel-isolation` | `bcc27213` | 2 | ACCEPTED 1629d35 (older) | success | mergeable | - |
| #815 | `test/sec-sweep-b-bookings` | `15a1a85f` | 1 | ACCEPTED b5c1a0d (older) | success | mergeable | - |
| #793 | `test/sec-sweep-c-contracts` | `a3abba97` | 2 | ACCEPTED bbec78d (older) | success | mergeable | - |
| #792 | `feature/s1-102-payout-override` | `380f6d85` | 8 | ACCEPTED dfffdac (older) | success | mergeable | - |
| #774 | `feature/dash-1-summary` | `a21c8f3c` | 5 | ACCEPTED 90ec20bc (older) | success | conflicting | - |
| #698 | `test/s1-185-187-case-coverage` | `e4b7ccb4` | 9 | ACCEPTED 6df8d99 (older) | success | mergeable | - |
| #690 | `test/s1-204-206-management-assistant` | `152a6e73` | 8 | ACCEPTED d0ab4a8 (older) | success | conflicting | - |
| #686 | `test/s1-191-193-ai-panel-scope` | `40874077` | 8 | ACCEPTED 5f0eb93 (older) | success | mergeable | - |
| #676 | `test/s1-030-035-credit-chain` | `87fa9e01` | 11 | ACCEPTED 9095690 (older) | success | conflicting | - |
| #658 | `test/s1-091-092-voucher-supplier-mail` | `4e887098` | 5 | ACCEPTED 5247c1f (older) | success | mergeable | - |
| #657 | `test/s1-090-095-times-hr-params` | `a4b2df0e` | 10 | ACCEPTED 68cec22 (older) | success | mergeable | - |
| #642 | `test/s4-005-price-change` | `b23d6bdd` | 1 | ACCEPTED 78839c0 (older) | success | mergeable | - |
| #638 | `test/fx3-s1-096-ecb-refresh` | `fd917036` | 3 | ACCEPTED c7589c4 (older) | success | mergeable | - |
| #625 | `test/s1-023-dmc-report-scope` | `d4a4127a` | 1 | ACCEPTED b8f37a0 (older) | success | mergeable | - |
| #616 | `test/rr7-email-only-reminders` | `cfc56140` | 4 | ACCEPTED 787c3ca (older) | failure (Basic performance smoke test (search p95 must stay under 500 ms)) | conflicting | - |
| #539 | `feature/hb-grant-visibility` | `9c54809f` | 11 | ACCEPTED 7b04c46 (older) | success | conflicting | - |
| #537 | `feature/ai6-dev-request-box` | `0e00f477` | 7 | ACCEPTED cf23fed (older) | success | conflicting | - |
| #517 | `feature/ai4-assistant-audit` | `2312f1b2` | 9 | ACCEPTED 86b8de1 (older) | success | mergeable | - |
| #491 | `feature/gl2-restore-drill` | `cbc53f90` | 11 | ACCEPTED 0b0c19e (older) | success | conflicting | - |
| #485 | `feature/ma1-approval-guard` | `a8e7f40c` | 8 | ACCEPTED eaa9a11 (older) | success | mergeable | mutation |
| #484 | `fix/ci11-codemap-headroom` | `9e834cbf` | 2 | ACCEPTED 9219098d (older) | success | mergeable | - |
| #470 | `feature/sr1-first-results-time` | `7c79848e` | 2 | ACCEPTED 607621c (older) | success | conflicting | - |
| #459 | `feature/aic1-ai-cost-ledger` | `d4c23190` | 3 | ACCEPTED 95cd5d3 (older) | success | conflicting | - |
| #447 | `feature/sr1-residence-country` | `1e387cef` | 7 | ACCEPTED 84f2c09 (older) | success | mergeable | - |
| #436 | `feature/priv1-guest-retention` | `96e6d0b5` | 10 | ACCEPTED 916b1bb (older) | success | mergeable | - |
| #423 | `feature/l2-gl3-oversell-100x5` | `15f2b5bf` | 1 | ACCEPTED d091a637 (older) | success | mergeable | - |
| #217 | `perf/search-p95` | `9bea898a` | 10 | ACCEPTED 0dd9881d (older) | failure (Compiled server smoke test (dist build, fonts bundled, /ready), Reuse ) | mergeable | mutation |

### 3.4 CI red on something other than the perf step (25)

| PR | branch | head | files | verdict | CI | merge | labels |
| --- | --- | --- | --- | --- | --- | --- | --- |
| #1302 | `ui/claude-pc-devreq` | `7afd5c57` | 18 | none | failure (Browser checks (login, admin pages, mobile menu)) | mergeable | - |
| #1297 | `ui/claude-pc-own-1b` | `4454a0ce` | 13 | none | failure (Browser checks (login, admin pages, mobile menu)) | mergeable | - |
| #1294 | `ui/claude-pc-atlasauto` | `a12bd346` | 21 | none | failure (Browser checks (login, admin pages, mobile menu)) | mergeable | - |
| #1284 | `ui/claude-pc-listfilter` | `a82a78af` | 21 | none | failure (Browser checks (login, admin pages, mobile menu)) | mergeable | - |
| #1223 | `ui/claude-pc-aipkg` | `7583d156` | 24 | none | failure (Browser checks (login, admin pages, mobile menu)) | mergeable | - |
| #1222 | `ui/claude-pc-qlimit` | `9deb2c60` | 16 | none | failure (Browser checks (login, admin pages, mobile menu)) | mergeable | - |
| #1219 | `ui/claude-pc-markup-2` | `13813c53` | 15 | none | failure (Browser checks (login, admin pages, mobile menu)) | mergeable | - |
| #1218 | `ui/claude-pc-app-bar` | `8355cfa5` | 18 | none | failure (Browser checks (login, admin pages, mobile menu)) | mergeable | - |
| #1210 | `ui/claude-pc-dept-2` | `a58f2bda` | 26 | none | failure (Browser checks (login, admin pages, mobile menu)) | mergeable | - |
| #1204 | `ui/claude-pc-staging-fix-2` | `a36c738b` | 11 | none | failure (Browser checks (login, admin pages, mobile menu)) | mergeable | - |
| #1202 | `ui/claude-pc-modprice` | `8aefea70` | 15 | none | failure (Browser checks (login, admin pages, mobile menu)) | mergeable | - |
| #1201 | `ui/claude-pc-seal` | `f995c498` | 15 | none | failure (Browser checks (login, admin pages, mobile menu)) | mergeable | - |
| #1180 | `ui/claude-pc-positions` | `48ee89b2` | 9 | none | failure (Browser checks (login, admin pages, mobile menu)) | mergeable | - |
| #1178 | `ui/claude-pc-login-card` | `b0438335` | 15 | none | failure (Browser checks (login, admin pages, mobile menu)) | mergeable | - |
| #1157 | `ui/claude-pc-otp-1` | `444f1963` | 16 | none | failure (Browser checks (login, admin pages, mobile menu)) | mergeable | - |
| #1142 | `ui/claude-pc-atlas-export` | `aa6e50ef` | 10 | none | failure (Browser checks (login, admin pages, mobile menu)) | mergeable | - |
| #1140 | `ui/claude-pc-fin-ann` | `6ac5e64d` | 20 | none | failure (Browser checks (login, admin pages, mobile menu)) | mergeable | - |
| #1133 | `ui/claude-pc-perm-1` | `286cdd88` | 17 | none | failure (Browser checks (login, admin pages, mobile menu)) | mergeable | - |
| #1116 | `ui/claude-pc-trf-2` | `1fba052f` | 17 | none | failure (DMC onboarding screens E2E (#896 - list, gates, documents, closed-pane) | mergeable | - |
| #634 | `test/out1b-s4-006-007` | `9c501d0e` | 3 | VERIFY 9c501d0e | failure (Run npm run test:server) | mergeable | - |
| #631 | `feature/rr8-buyer-continuity` | `bf58a6ef` | 5 | VERIFY 445d41a0 (older) | failure (Department landing pages E2E (#756 rebuild)) | conflicting | mutation |
| #617 | `feature/hb-cert-g02-host-allowlist` | `3ac2b527` | 4 | VERIFY 3ac2b52 | failure (Run npm run test:server) | mergeable | - |
| #586 | `feature/in3-net-to-margin-chain` | `0bec1383` | 4 | VERIFY 0bec138 | failure (Browser checks (login, admin pages, mobile menu), Run npm run test:ser) | mergeable | - |
| #525 | `feature/codex-l-sidebar-i18n` | `7119cb82` | 13 | VERIFY 13740372 (older) | failure (Browser checks (login, admin pages, mobile menu)) | conflicting | - |
| #431 | `fix/ai-model-per-provider` | `c474ca01` | 5 | ACCEPTED c474ca0 | failure (Run npm run test:server) | conflicting | - |

### 3.5 CI red only on the search p95 perf step (perf-only) (5)

| PR | branch | head | files | verdict | CI | merge | labels |
| --- | --- | --- | --- | --- | --- | --- | --- |
| #1234 | `feature/ai-router-1` | `35fdfa0b` | 13 | ACCEPTED  | failure (Basic performance smoke test (search p95 must stay under 500 ms)) | mergeable | - |
| #1208 | `ci/nightly-channel-753` | `1bd7b2fc` | 3 | none | failure (Basic performance smoke test (search p95 must stay under 500 ms)) | mergeable | - |
| #1046 | `feature/ops-dept-2-gates` | `4aea8390` | 16 | none | failure (Basic performance smoke test (search p95 must stay under 500 ms)) | conflicting | - |
| #713 | `test/s1-070-073-marketplace-privacy` | `ab9a8140` | 2 | FIXED d5557a6d (older) | failure (Basic performance smoke test (search p95 must stay under 500 ms)) | mergeable | - |
| #349 | `feature/loc1-location-lookup` | `2bf93f43` | 3 | ACCEPTED 2bf93f43 | failure (Basic performance smoke test (search p95 must stay under 500 ms)) | mergeable | - |

### 3.6 Green enough, but the branch conflicts with base - a merge refresh is needed (27)

| PR | branch | head | files | verdict | CI | merge | labels |
| --- | --- | --- | --- | --- | --- | --- | --- |
| #1235 | `feature/atlas-k2-tools` | `31867536` | 28 | ACCEPTED 31867536 | success | conflicting | - |
| #954 | `ci/perf-smoke-warmup` | `d0d11ea0` | 4 | none | success | conflicting | - |
| #937 | `feature/dmc-domain-1` | `0ecdf693` | 9 | FIXED 22d8e480 (older) | success | conflicting | - |
| #780 | `test/s1-004-005-brand-isolation` | `9e7b8ad4` | 6 | ACCEPTED 9e7b8ad4 | success | conflicting | - |
| #772 | `feature/s1-102-payment-schedule` | `4313d8f3` | 5 | ACCEPTED 4313d8f3 | success | conflicting | - |
| #748 | `test/s1-001-003-tenant-coverage` | `1a112bd5` | 6 | VERIFY 0a7b3c10 (older) | success | conflicting | - |
| #710 | `test/s1-030-035-limit-coverage` | `0b93da59` | 10 | ACCEPTED 0b93da5 | success | conflicting | - |
| #650 | `fix/codex-l-ui-2-language` | `0907e8a2` | 23 | ACCEPTED 0907e8a | success | conflicting | - |
| #648 | `test/rr9-decision-register` | `4eb36b0d` | 4 | none | success | conflicting | - |
| #611 | `feature/rr4-benchmark-gate` | `a0def960` | 5 | VERIFY b6cfba91 (older) | success | conflicting | - |
| #608 | `feature/adapt1-adapter-contract` | `13b75eb6` | 6 | VERIFY 0db3e525 (older) | success | conflicting | - |
| #604 | `feature/ui-1-user-menu` | `3b251f2b` | 25 | ACCEPTED 3b251f2 | success | conflicting | - |
| #599 | `feature/ui-5-search-state` | `39a7ff9f` | 4 | ACCEPTED 39a7ff9f | success | conflicting | - |
| #594 | `feature/gl9b-atlas-float` | `b7846dd7` | 6 | ACCEPTED b7846dd7 | success | conflicting | - |
| #547 | `feature/codex-l-i18n-4-operator` | `79969133` | 22 | ACCEPTED 7996913 | success | conflicting | - |
| #543 | `feature/codex-l-agency-i18n` | `e03329cf` | 8 | FIXED e03329cf | success | conflicting | - |
| #509 | `feature/map2b-supplier-quote-feed` | `a00e16ad` | 20 | none | success | conflicting | - |
| #504 | `feature/out2-idempotent-booking` | `e1bb0b9d` | 11 | ACCEPTED e1bb0b9 | success | conflicting | - |
| #492 | `feature/crm4b-complaint-mail` | `bacd8aad` | 11 | none | success | conflicting | - |
| #469 | `feature/sec1-field-masking` | `aaa29e0c` | 8 | ACCEPTED aaa29e0c | success | conflicting | - |
| #419 | `feature/codex-l-f4-2fa-ui` | `b1a223b8` | 9 | ACCEPTED  | success | conflicting | - |
| #404 | `feature/codex-l-dmc-onboarding-ui` | `4a022dfc` | 4 | ACCEPTED  | success | conflicting | - |
| #389 | `feature/codex-l-crm3-reminder-rules-ui` | `59d85c3c` | 10 | none | success | conflicting | - |
| #369 | `feature/tr2a-transfer-contracts` | `e75b5f2b` | 19 | ACCEPTED e75b5f2b | success | conflicting | - |
| #315 | `ci/ci8-mutation-label-trigger` | `44658edb` | 5 | none | success | conflicting | - |
| #233 | `feature/c2b-operator-credit-s1-030` | `370f7a9f` | 8 | ACCEPTED 370f7a9f | success | conflicting | - |
| #230 | `feature/codex-l-u5a` | `77b15d2e` | 9 | VERIFY 77b15d2e | success | conflicting | - |

### 3.7 No verdict in the last 6 comments (15)

| PR | branch | head | files | verdict | CI | merge | labels |
| --- | --- | --- | --- | --- | --- | --- | --- |
| #1148 | `feature/trf-ops-3` | `8bdaa26d` | 5 | none | success | mergeable | - |
| #1120 | `docs/spec-atlas-export` | `708b8202` | 3 | none | success | mergeable | - |
| #1059 | `ui/claude-pc-trf-1` | `afc734b8` | 20 | none | success | mergeable | - |
| #946 | `ui/claude-pc-lang-1` | `08be3a49` | 15 | none | success | mergeable | - |
| #909 | `ui/claude-pc-audit-1` | `de7e989d` | 14 | none | success | mergeable | - |
| #908 | `ui/claude-pc-onb-1` | `78ff6b41` | 19 | none | success | mergeable | - |
| #894 | `ui/claude-pc-dash-r1` | `50dd9a8f` | 33 | none | success | mergeable | - |
| #816 | `docs/names-no4` | `2508bd59` | 3 | none | success | mergeable | - |
| #807 | `ui/claude-pc-r4-ai-center` | `ff571fed` | 105 | none | success | mergeable | - |
| #797 | `docs/spec-retention-48m` | `1c2d985b` | 1 | none | success | mergeable | - |
| #758 | `docs/agents-graphify` | `59c865d5` | 1 | none | success | mergeable | - |
| #740 | `docs/spec-ai-auto` | `90d322e4` | 2 | none | success | mergeable | - |
| #651 | `feature/receivables-ageing` | `ecf09ace` | 8 | none | success | mergeable | - |
| #522 | `feature/ai5-assistant-isolation` | `8ad9454f` | 14 | none | success | mergeable | - |
| #493 | `feature/ai2-assistant-enable` | `a001b0c5` | 14 | none | success | mergeable | mutation |

### 3.8 VERIFY / FIXED without an ACCEPTED at head - the review side must answer (17)

| PR | branch | head | files | verdict | CI | merge | labels |
| --- | --- | --- | --- | --- | --- | --- | --- |
| #1313 | `docs/docs-batch-plan` | `1a0cb54e` | 1 | none | none | mergeable | - |
| #1011 | `feature/trf-ops-2` | `0987cc1e` | 5 | FIXED 27f00c86 (older) | success | mergeable | - |
| #678 | `test/s1-097-098-120-122-coverage` | `aa5fc91c` | 8 | VERIFY b358450 (older) | success | mergeable | - |
| #671 | `feature/crm5-surveys` | `8c22650d` | 11 | FIXED d691750f (older) | pending | mergeable | - |
| #660 | `test/s1-194-197-ai-panel` | `6daff488` | 12 | VERIFY c9cb1d63 (older) | success | mergeable | - |
| #621 | `feature/rr6-reservation-grouping` | `25323142` | 4 | VERIFY 0810915 (older) | success | mergeable | - |
| #620 | `feature/codex-l-ui-3-ai-center` | `3760a61e` | 21 | VERIFY 3760a61e | success | mergeable | - |
| #615 | `feature/rr2-bid-records` | `a9f20a64` | 12 | VERIFY c67c02f (older) | success | mergeable | - |
| #614 | `feature/rr5-price-freshness` | `554a3270` | 4 | VERIFY 56e2bd86 (older) | success | mergeable | - |
| #605 | `feature/rr3-revenue-share` | `4afd31e0` | 4 | VERIFY 825a6f1e (older) | success | mergeable | - |
| #602 | `feature/vch-supplier-line` | `4315982b` | 6 | VERIFY c15bd530 (older) | success | mergeable | - |
| #490 | `feature/ai1-assistant-scope` | `c3e68ef4` | 4 | VERIFY c3e68ef4 | success | mergeable | - |
| #478 | `feature/fx2-manual-rate-pin` | `d0c94d2c` | 6 | VERIFY 2d29ff39 (older) | success | mergeable | - |
| #438 | `feature/s1-046-suspended-dmc` | `2f01b773` | 9 | FIXED 6e1fb374 (older) | success | mergeable | - |
| #435 | `feature/gl1-ready-startup-checks` | `4e349722` | 5 | FIXED 73daf6c (older) | success | mergeable | - |
| #408 | `feature/s4-9-quote-key-v2` | `6d9ba69f` | 8 | FIXED e6f97f1b (older) | success | mergeable | - |
| #346 | `feature/log1b-query-analytics` | `f449c5ae` | 6 | FIXED 1557b887 (older) | success | mergeable | - |

### 3.9 Ready - ACCEPTED at head, clean merge, CI green (20)

No action needed beyond a merge decision: verdict at head, clean merge, CI green.

| PR | branch | head | files | verdict | CI | merge | labels |
| --- | --- | --- | --- | --- | --- | --- | --- |
| #1274 | `feature/prod-perm-1` | `d668066d` | 7 | ACCEPTED d668066d | success | mergeable | awaiting-merge |
| #1261 | `feature/site-apply-1` | `ae3d518a` | 7 | ACCEPTED ae3d518a | success | mergeable | - |
| #1225 | `feature/query-limit-1` | `9f2fa363` | 8 | ACCEPTED  | success | mergeable | - |
| #1217 | `feature/module-price-1` | `af398d09` | 7 | ACCEPTED af398d09 | success | mergeable | - |
| #1216 | `ui/claude-pc-site-fix` | `1507f68c` | 26 | ACCEPTED 1507f68c | success | mergeable | - |
| #1128 | `feature/trf-scope-1` | `fb8f261d` | 5 | ACCEPTED fb8f261d | success | mergeable | - |
| #1068 | `feature/search-flex-1` | `293a8a07` | 8 | ACCEPTED 293a8a07 | success | mergeable | - |
| #1040 | `ci/perf-host-isolation` | `92ec875e` | 2 | ACCEPTED 92ec875e | success | mergeable | - |
| #1020 | `fix/trf-ops-1-review-fixes` | `c471d221` | 97 | ACCEPTED c471d221 | success | mergeable | - |
| #928 | `feature/otp-1-email` | `25a4fdab` | 11 | ACCEPTED 25a4fdab | success | mergeable | - |
| #920 | `feature/rep-export-1` | `a8b5fd7b` | 12 | ACCEPTED a8b5fd7b | success | mergeable | go-live |
| #913 | `feature/fin-pay-1-collections` | `1678cf5b` | 13 | ACCEPTED 1678cf5b | success | mergeable | - |
| #863 | `feature/spo-price` | `5ae0db4e` | 10 | ACCEPTED 5ae0db4e | success | mergeable | mutation |
| #846 | `feature/search-state` | `28e175ac` | 8 | ACCEPTED  | success | mergeable | - |
| #831 | `feature/search-g10-stay-limit` | `e3f5dcc6` | 7 | ACCEPTED  | success | mergeable | - |
| #747 | `feature/search-f1-filter-data` | `21bfa197` | 9 | ACCEPTED  | success | mergeable | - |
| #667 | `feature/hb-cert-g06-destination-local-policy` | `381839b3` | 6 | ACCEPTED 381839b | success | mergeable | - |
| #641 | `feature/hb-cert-g05-content-sync-worker` | `2dcc1a09` | 3 | ACCEPTED 2dcc1a0 | success | mergeable | - |
| #477 | `feature/rr1-bid-rules` | `b2e90f4e` | 2 | ACCEPTED b2e90f4 | success | mergeable | - |
| #444 | `feature/sr1-check-in-1500` | `d47e9f23` | 5 | ACCEPTED  | success | mergeable | - |

### 3.10 Parked - out of V1 until release (20)

| PR | branch | head | verdict | CI | merge | parked class |
| --- | --- | --- | --- | --- | --- | --- |
| #1273 | `feature/tour-ops-2` | `f4412b33` | REJECTED 5124b76d (older) | pending | mergeable | package/tour sale |
| #1241 | `feature/tour-ops-1` | `f8d656c4` | REJECTED b730d028 (older) | success | conflicting | package/tour sale |
| #1221 | `feature/tour-1` | `711fc9d5` | ACCEPTED 3f1c1666 (older) | success | mergeable | package/tour sale |
| #1206 | `ui/claude-pc-tour-1` | `5be7d398` | none | failure | mergeable | package/tour sale |
| #707 | `test/s1-161-163-package-coverage` | `b1997d9f` | VERIFY 3f5ead74 (older) | success | mergeable | package/tour sale |
| #700 | `test/s4-003-013-mapping-coverage` | `0ecacf6b` | VERIFY 0ecacf6 | success | mergeable | mapping |
| #669 | `test/s1-093-s1-103-flight-netfare-ledger` | `c761dc08` | VERIFY c761dc0 | success | mergeable | flight |
| #624 | `feature/cache2-s4-021` | `5537841f` | VERIFY 5537841f | success | conflicting | cache |
| #590 | `feature/ag8-4care-c` | `d49fbcc7` | ACCEPTED 8c7cb80a (older) | none | conflicting | agent autonomy |
| #565 | `feature/ag8-4care-b` | `e6a70f8e` | VERIFY 2cfb8b3e (older) | success | mergeable | agent autonomy |
| #564 | `feature/ag8-4care-a` | `39b15dbc` | ACCEPTED ebc94e8 (older) | failure | mergeable | agent autonomy |
| #551 | `feature/fl1a-flight-contracts` | `1d5ae522` | ACCEPTED 1d5ae52 | success | conflicting | flight |
| #544 | `feature/ag3-4desk-daily-list` | `eadf9736` | none | failure | mergeable | agent autonomy |
| #528 | `feature/cache1b-quote-lock` | `97963266` | none | success | mergeable | cache |
| #506 | `feature/map3-customer-mapping-check` | `224b566e` | none | success | conflicting | mapping |
| #503 | `feature/map2-suspicious-mapping` | `7a866fae` | FIXED e7c3aef (older) | success | conflicting | mapping |
| #500 | `feature/map1-mapping-engine` | `c2207fb7` | ACCEPTED a407964 (older) | success | conflicting | mapping |
| #497 | `feature/out1a-outbound-api` | `26bd241f` | ACCEPTED 26bd241 | failure | conflicting | outbound api |
| #460 | `feature/aic2-package-fee-model-cap` | `bf665fb7` | REJECTED bf665fb | success | conflicting | package/tour sale |
| #350 | `feature/jarvis-l-ag2-4guard` | `5b69ade2` | ACCEPTED 5b69ade | success | mergeable | agent autonomy |

## 4. What M1 (Mon 7 Dec) needs

1. **Merge the 20 ready PRs** (section 3.last). They are accepted at head, green and clean.
2. **Author fixes on the 17 REJECTED PRs.** The reviewer named the reason; nothing else moves
   until the author pushes a new head.
3. **27 PRs conflict with base.** A merge refresh (`git merge origin/claude/clever-thompson-awnwcc`)
   is branch work, not a merger action. Ask the owner of the branch, do not resolve it centrally.
4. **25 PRs are red on a real test, job or artifact step** (not the perf step). Read the step
   names in the table, not just the job name: `server` is green except on one step in most cases.
5. The perf-only red set is environmental (pool contention). `PERF_RED_MAP` (#1170) measured a
   base median of 165 ms against a 500 ms gate; PR runs are 3.6x slower on a shared runner.
   Do not send those branches back to their authors for a code fix.

## 5. Reproduce

```bash
# 1. snapshot: number, head, mergeable, changedFiles, last 6 comments, rollup
#    gh api graphql -f query=... states:OPEN first:50  (page with after:)
# 2. failing check names per red head
#    gh api repos/kosker-07/Book4me/commits/<sha>/check-runs?per_page=100
# 3. failing step names: the check-run id is the job id
#    gh api repos/kosker-07/Book4me/actions/jobs/<check_run_id>
```
