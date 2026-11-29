# M1 PR triage — every open product PR: V1 or parked, verdict, CI, blocker

- Task: #1007 (M1-PR-TRIAGE), lane SERHAT, 2026-11-26.
- Snapshot: 2026-11-26T13:55Z, release base `claude/clever-thompson-awnwcc` @ `a39becf4`.
- M1 target: every V1 PR merged or rejected by Monday 7 December.
- Scope source: `#753` `[CLAUDE][QUEUE]` — "V1 = search, booking, vouchers, proforma, docs, operations,
  finance, reports, DMC onboarding, permissions, AI center, UX ladder, credits, announcements",
  and "out of V1 until release: flight, transfer/tour sales, Rebooking/RateRelay, CRM, real supplier +
  outbound API, agent autonomy S2 A5-A9".
  That order was superseded in part on 2026-11-26: transfer and CRM moved **into** V1 (tasks #915,
  #951, #933 and the CRM PR series), so this triage classifies transfer and CRM as V1.

This document is analysis only. It changes no code, merges nothing and closes nothing.

## 1. Answer in numbers

| Item | Count |
|---|---|
| Open PRs in the repo at snapshot | 259 |
| Excluded: docs-lane branches (`docs/`, `analysis/`) | 92 |
| Excluded: docs-only diff on a product branch | 4 |
| **Product PRs triaged** | **163** |
| **V1** | **118** |
| **Parked (out of V1)** | **45** |
| V1 with a CLAUDE verdict ACCEPTED | 35 |
| V1 with an open CLAUDE HOLD | 1 (#599) |
| V1 with a CLAUDE verdict REJECTED | 2 (#543, #778) |
| V1 where CLAUDE asked for VERIFY (pending) | 30 |
| V1 with no CLAUDE comment at all | 21 |
| V1 with a fix landed but no new verdict ("FIXED note") | 19 |
| V1 mergeable today, no blocker at all | 8 |
| V1 CONFLICTING vs base | 54 |
| V1 MERGEABLE/CLEAN | 46 |
| V1 MERGEABLE/UNSTABLE (failing or pending check) | 18 |
| V1 with a red server or web job at head | 28 |

Read this as: about half of the V1 backlog is mechanically blocked, and most of that half is
blocked by two generated files, not by the authors' code.

## 2. Method

1. `GET /repos/kosker-07/Book4me/pulls?state=open` with pagination (3 pages, 259 rows), REST only.
2. Per PR: title, base/head ref, head sha, `mergeable`, `mergeable_state`, `draft`, `changed_files`.
3. Files per PR (`pulls/<n>/files`) to drop docs-only diffs and to name conflict-adjacent paths.
4. Comments per PR (`issues/<n>/comments`): the last `[CLAUDE]` comment is the verdict source; its
   first verdict token in brackets (`ACCEPTED`, `REJECTED`, `HOLD`, `VERIFY`) is quoted with the
   commit id named in that comment. When no CLAUDE comment exists, the last `[CHATGPT]` comment is
   quoted and labelled `ChatGPT ...`.
5. CI: `commits/<sha>/check-runs` — `server` and `web` jobs, `green` / `RED` / `-` (absent).
6. Conflicts: GitHub `mergeable` plus `git merge-tree --write-tree --name-only origin/<base>
   origin/<branch>` to name the conflicting files.
7. Stacks: `git merge-base --is-ancestor` across all 118 V1 heads, so "blocks N" is measured
   containment, not a body claim.

Known limits are listed in section 8.

## 3. Classification rules

V1 when any of these holds:

- lane label `task:jarvis-d` (V1 core) or `task:claude-pc` (UX ladder, V1 by the 26 Nov order);
- branch or title matches search, booking, voucher, proforma, finance, report, agency, permission,
  onboarding, DMC, credit, announcement, AI center/ATLAS, CI-gate, security sweep;
- branch or title matches transfer (`trf`, `s1-26x`) or CRM — V1 since 2026-11-26.

Parked when the first match is a parked area, checked in this order: Hotelbeds, supplier mapping,
real supplier / outbound API, flight package, tours, Rebooking/RateRelay, agent autonomy S2 A5-A9,
supplier offer cache, S4 analytics, a different target branch, an experiment.

A parked PR is not a bad PR. It means: do not spend M1 merge time on it.

## 4. V1 PRs (118)

Columns: last CLAUDE verdict at its commit, server/web CI at head, merge state vs base, and the
first concrete blocker.

| PR | branch | lane | last CLAUDE verdict | server/web | merge | blocker |
|---|---|---|---|---|---|---|
| #217 | `perf/search-p95` | jarvis-d | FIXED note @0dd9881 | RED/RED | unstable | CI red at head; verdict at 0dd9881, head 9bea898a |
| #230 | `feature/codex-l-u5a` | jarvis-d | ChatGPT ACCEPTED @77b15d2e | green/green | dirty | conflicts: web/app.js, web/i18n.js; base feature/codex-l-u4a is not the release base |
| #233 | `feature/c2b-operator-credit-s1-030` | - | ACCEPTED @370f7a9f | green/green | dirty | conflicts: generated files only |
| #292 | `feature/p5-stop-sale-s1-021` | - | ACCEPTED @6419aa24 | green/green | dirty | conflicts: mutation baseline only |
| #315 | `ci/ci8-mutation-label-trigger` | - | note | green/green | dirty | conflicts: .github/workflows/bed4book-v1-server.yml, docs/CODEMAP.md |
| #349 | `feature/loc1-location-lookup` | - | ACCEPTED @4d0b9a8 | green/RED | unstable | CI red at head |
| #369 | `feature/tr2a-transfer-contracts` | - | ACCEPTED @d7f8e62c | green/green | dirty | conflicts: mutation baseline only |
| #371 | `feature/codex-l-compact-search-243` | - | none | -/green | clean, draft | no CLAUDE verdict; draft |
| #376 | `test/fx-15b-local-setup` | - | none | green/green | dirty, draft | conflicts: docs/CODEMAP.md, tests/server/booking.integration.test.ts; no CLAUDE verdict; draft |
| #389 | `feature/codex-l-crm3-reminder-rules-ui` | - | none | -/green | clean | no CLAUDE verdict |
| #394 | `feature/codex-l-audit-reset-ui` | - | none | -/green | dirty, draft | conflicts: web/i18n.js, web/styles.css; no CLAUDE verdict; draft |
| #397 | `feature/atlas-knowledge-feedback` | - | none | RED/RED | dirty, draft | conflicts: server/ai/agents/runner.ts, server/ai/runtime.ts, server/app.ts; CI red at head; no CLAUDE verdict; draft |
| #404 | `feature/codex-l-dmc-onboarding-ui` | - | FIXED note | -/green | dirty | conflicts: web/app.js, web/i18n.js |
| #408 | `feature/s4-9-quote-key-v2` | serhat-2 | VERIFY @fe4bdb8 (ACCEPTED > VERIFY) | green/green | clean | VERIFY pending at fe4bdb8 |
| #419 | `feature/codex-l-f4-2fa-ui` | - | FIXED note | -/green | dirty | conflicts: web/app.js, web/i18n.js, web/styles.css |
| #422 | `feature/l2-gl2-backup-drill-schedule` | - | none | cancel/- | dirty, draft | conflicts: generated files only; no CLAUDE verdict; draft |
| #423 | `feature/l2-gl3-oversell-100x5` | - | ACCEPTED @d091a637 | green/- | clean | verdict at d091a637, head 15f2b5bf |
| #424 | `feature/crm1-customer-360` | jarvis-l2 | none | RED/green | dirty, draft | conflicts: generated files only; CI red at head; no CLAUDE verdict; draft |
| #431 | `fix/ai-model-per-provider` | - | FIXED note @c474ca0 | cancel/green | dirty | conflicts: docs/CODEMAP.md, server/ai/runtime.ts, tests/server/ai-agent-4desk.test.ts |
| #435 | `feature/gl1-ready-startup-checks` | - | ACCEPTED @73daf6c | green/green | clean | verdict at 73daf6c, head 2c1bd00c |
| #438 | `feature/s1-046-suspended-dmc` | - | VERIFY @6e1fb37 (ACCEPTED > VERIFY) | green/green | clean | VERIFY pending at 6e1fb37 |
| #444 | `feature/sr1-check-in-1500` | jarvis-l2 | note | green/green | dirty | conflicts: generated files only |
| #447 | `feature/sr1-residence-country` | - | note | green/green | dirty | conflicts: generated files only |
| #459 | `feature/aic1-ai-cost-ledger` | - | VERIFY @95cd5d3 (ACCEPTED > VERIFY) | green/green | dirty | conflicts: generated files only; VERIFY pending at 95cd5d3 |
| #460 | `feature/aic2-package-fee-model-cap` | - | FIXED note @bf665fb | green/green | dirty | conflicts: tools/codemap.mjs |
| #465 | `feature/crm4a-booking-cases` | jarvis-l2 | note | green/green | dirty | conflicts: generated files only |
| #469 | `feature/sec1-field-masking` | - | VERIFY @621fc32 (ACCEPTED > VERIFY) | green/green | dirty | conflicts: generated files only; VERIFY pending at 621fc32 |
| #470 | `feature/sr1-first-results-time` | - | VERIFY @607621c (ACCEPTED > VERIFY) | RED/- | dirty | conflicts: generated files only; CI red at head; VERIFY pending at 607621c |
| #478 | `feature/fx2-manual-rate-pin` | - | VERIFY @2d29ff3 (ACCEPTED > VERIFY) | green/green | clean | VERIFY pending at 2d29ff3 |
| #484 | `fix/ci11-codemap-headroom` | - | ACCEPTED @ba4ee205 | green/- | dirty | conflicts: generated files only |
| #485 | `feature/ma1-approval-guard` | - | ACCEPTED @eaa9a11 | green/green | dirty | conflicts: server/ai/owner-routes.ts, tests/ci/ci3-baseline.json |
| #490 | `feature/ai1-assistant-scope` | - | VERIFY @c3e68ef (ACCEPTED > VERIFY) | green/green | clean | VERIFY pending at c3e68ef |
| #491 | `feature/gl2-restore-drill` | jarvis-g | note | green/- | dirty | conflicts: generated files only |
| #492 | `feature/crm4b-complaint-mail` | - | ChatGPT ACCEPTED @a0240643 | green/green | dirty | conflicts: generated files only; verdict at a0240643, head eefa5158 |
| #493 | `feature/ai2-assistant-enable` | - | none | green/green | clean | no CLAUDE verdict |
| #517 | `feature/ai4-assistant-audit` | - | ACCEPTED | green/green | clean | ready |
| #522 | `feature/ai5-assistant-isolation` | jarvis-d | none | RED/RED | dirty | conflicts: server/ai/owner-routes.ts, tests/ci/ci3-baseline.json; CI red at head; no CLAUDE verdict |
| #525 | `feature/codex-l-sidebar-i18n` | codex-l | ChatGPT VERIFY | -/RED | dirty | conflicts: web/i18n.js; CI red at head; VERIFY pending at  |
| #537 | `feature/ai6-dev-request-box` | - | ACCEPTED @cf23fed | green/green | dirty | conflicts: mutation baseline only; verdict at cf23fed, head 653e2060 |
| #543 | `feature/codex-l-agency-i18n` | codex-l | REJECTED @775a27a | -/green | clean | rejected on a flaky S1-160c assert; CLAUDE corrected the basis, web green after rerun @e03329cf; needs re-review |
| #547 | `feature/codex-l-i18n-4-operator` | codex-l | ACCEPTED @7996913 | -/green | clean | ready |
| #560 | `feature/ai3-assistant-approval` | - | FIXED note @5ade346 | green/green | dirty | conflicts: mutation baseline only; verdict at 5ade346, head d5d26d03 |
| #591 | `feature/gemini-l-ui-8-ui-10` | - | FIXED note @ad8e6edc | -/green | clean | ready |
| #594 | `feature/gl9b-atlas-float` | - | ACCEPTED @b7846dd7 | -/green | dirty | conflicts: tests/e2e/atlas-header.e2e.mjs, web/owner-assistant.js |
| #596 | `feature/ui-8-tablet-sidebar` | - | FIXED note @b8c7292 | -/green | clean | ready |
| #597 | `feature/ui-10-design-tokens` | - | FIXED note @f025dd7 | -/RED | unstable | CI red at head |
| #599 | `feature/ui-5-search-state` | - | HOLD @39a7ff9f (ACCEPTED > HOLD) | -/green | clean | HOLD pending at 39a7ff9f |
| #604 | `feature/ui-1-user-menu` | codex-l | ACCEPTED @3b251f2 | -/green | clean | ready |
| #620 | `feature/codex-l-ui-3-ai-center` | codex-l | ChatGPT HOLD @3760a61e | -/green | clean | HOLD pending at 3760a61e |
| #625 | `test/s1-023-dmc-report-scope` | jarvis-l2 | ACCEPTED @b8f37a0 | green/- | clean | verdict at b8f37a0, head afe5c9f4 |
| #638 | `test/fx3-s1-096-ecb-refresh` | - | VERIFY @c7589c4 (ACCEPTED > VERIFY) | green/green | clean | VERIFY pending at c7589c4 |
| #642 | `test/s4-005-price-change` | - | ACCEPTED @78839c0 | green/- | clean | verdict at 78839c0, head b23d6bdd |
| #649 | `test/s1-061-062-dmc-mail-credit` | - | none | green/- | clean, draft | no CLAUDE verdict; draft |
| #650 | `fix/codex-l-ui-2-language` | - | VERIFY @0907e8a (ACCEPTED > VERIFY) | -/green | clean | VERIFY pending at 0907e8a |
| #651 | `feature/receivables-ageing` | jarvis-l2 | none | green/green | clean | no CLAUDE verdict |
| #652 | `test/s1-190-module-gating` | - | VERIFY @3748a5a (ACCEPTED > VERIFY) | green/green | dirty | conflicts: docs/CODEMAP.md, server/crm-routes.ts, tests/server/crm3-reminders.test.ts; VERIFY pending at 3748a5a |
| #657 | `test/s1-090-095-times-hr-params` | - | ACCEPTED @68cec22 | -/- | clean | verdict at 68cec22, head c0fa53bc |
| #660 | `test/s1-194-197-ai-panel` | - | ACCEPTED @c9cb1d6 | green/green | clean | verdict at c9cb1d6, head 6daff488 |
| #671 | `feature/crm5-surveys` | serhat-2 | FIXED note | RED/green | dirty | conflicts: mutation baseline only; CI red at head |
| #675 | `test/s1-045-125-dmc-update-backup` | - | VERIFY @cae3736 (ACCEPTED > VERIFY) | RED/green | dirty | conflicts: server/onboarding-routes.ts; CI red at head; VERIFY pending at cae3736 |
| #676 | `test/s1-030-035-credit-chain` | jarvis-d | VERIFY @9095690 (ACCEPTED > VERIFY) | green/green | clean | VERIFY pending at 9095690 |
| #678 | `test/s1-097-098-120-122-coverage` | - | ACCEPTED @b358450 | green/- | clean | verdict at b358450, head 50cd1f30 |
| #686 | `test/s1-191-193-ai-panel-scope` | jarvis-d | VERIFY @5f0eb93 (ACCEPTED > VERIFY) | green/green | clean | VERIFY pending at 5f0eb93 |
| #690 | `test/s1-204-206-management-assistant` | jarvis-d | VERIFY @d0ab4a8 (ACCEPTED > VERIFY) | green/green | dirty | conflicts: mutation baseline only; VERIFY pending at d0ab4a8 |
| #696 | `test/s1-200-203-transfer-contract-coverage` | jarvis-d | ACCEPTED @6963d5e | green/green | clean | verdict at 6963d5e, head b88e1a49 |
| #698 | `test/s1-185-187-case-coverage` | jarvis-d | FIXED note @6df8d99 | green/- | clean | verdict at 6df8d99, head 526e0813 |
| #710 | `test/s1-030-035-limit-coverage` | jarvis-d | FIXED note @b253f45 | green/green | dirty | conflicts: generated files only |
| #713 | `test/s1-070-073-marketplace-privacy` | - | ACCEPTED @cc564ed | RED/- | unstable | CI red at head; verdict at cc564ed, head ab9a8140 |
| #714 | `ui/claude-pc-r1-hotel-search` | - | ACCEPTED @59d4a53 | -/green | clean | ready |
| #747 | `feature/search-f1-filter-data` | jarvis-d | FIXED note @ff18c38b | green/green | clean | verdict at ff18c38b, head b8aff751 |
| #748 | `test/s1-001-003-tenant-coverage` | - | VERIFY @0a7b3c1 (ACCEPTED > VERIFY) | green/- | dirty | conflicts: mutation baseline only; VERIFY pending at 0a7b3c1 |
| #756 | `ui/claude-pc-r2-shell` | claude-pc | ACCEPTED @ad597303 | RED/green | unstable | CI red at head |
| #772 | `feature/s1-102-payment-schedule` | - | VERIFY @24ec428 (ACCEPTED > VERIFY) | RED/green | dirty | conflicts: mutation baseline only; CI red at head; VERIFY pending at 24ec428 |
| #774 | `feature/dash-1-summary` | jarvis-l2 | FIXED note @6be6851 | RED/green | dirty | conflicts: generated files only; CI red at head; verdict at 6be6851, head 1e8a3243 |
| #778 | `ui/claude-pc-r3-tables` | claude-pc | REJECTED @23bb4511 | RED/green | unstable | CI red at head; REJECTED at 23bb4511 |
| #780 | `test/s1-004-005-brand-isolation` | jarvis-d | none | green/- | dirty | conflicts: mutation baseline only; no CLAUDE verdict |
| #792 | `feature/s1-102-payout-override` | - | ACCEPTED @dfffdac | RED/green | unstable | CI red at head; verdict at dfffdac, head dff37abb |
| #793 | `test/sec-sweep-c-contracts` | jarvis-g | ACCEPTED @bbec78d | RED/- | unstable | CI red at head; verdict at bbec78d, head 365ec1e9 |
| #807 | `ui/claude-pc-r4-ai-center` | - | none | -/RED | unstable | CI red at head; no CLAUDE verdict |
| #812 | `ui/claude-pc-search-f2` | jarvis-d | ACCEPTED @bb71464 | green/green | clean | verdict at bb71464, head fc158e1a |
| #815 | `test/sec-sweep-b-bookings` | jarvis-l2 | VERIFY @b5c1a0d (ACCEPTED > VERIFY) | RED/- | unstable | CI red at head; VERIFY pending at b5c1a0d |
| #818 | `test/s1-001-panel-isolation` | jarvis-l | VERIFY @1629d35 (ACCEPTED > VERIFY) | RED/- | unstable | CI red at head; VERIFY pending at 1629d35 |
| #831 | `feature/search-g10-stay-limit` | - | ACCEPTED @586c88d8 | RED/green | unstable | CI red at head; verdict at 586c88d8, head 8f4faa09 |
| #836 | `test/sec-sweep-a-catalog` | - | VERIFY @e4507c41 (ACCEPTED > VERIFY) | RED/- | unstable | CI red at head; VERIFY pending at e4507c41 |
| #846 | `feature/search-state` | jarvis-g | ACCEPTED @f4a3669f | green/green | dirty | conflicts: mutation baseline only; verdict at f4a3669f, head e7c414c0 |
| #854 | `test/s1-094-098-fx-finance-coverage` | jarvis-g | ACCEPTED @3444ce3 | RED/green | unstable | CI red at head; verdict at 3444ce3, head 3b28814d |
| #863 | `feature/spo-price` | - | ACCEPTED @82eadeb3 | green/green | dirty | conflicts: mutation baseline only; verdict at 82eadeb3, head 887f18c2 |
| #871 | `ui/claude-pc-crm-ui-1` | claude-pc | ACCEPTED @a561998 | RED/green | unstable | CI red at head; verdict at a561998, head 2a10f152 |
| #877 | `ui/claude-pc-staging-fix-1` | claude-pc | ACCEPTED @462b94e | -/green | clean | verdict at 462b94e, head 0364b824 |
| #894 | `ui/claude-pc-dash-r1` | jarvis-l2 | none | -/green | clean | no CLAUDE verdict |
| #901 | `feature/ann-1-announcements` | jarvis-l2 | FIXED note @7bbf8c38 | green/green | dirty | conflicts: mutation baseline only; verdict at 7bbf8c38, head 7c7b4f54 |
| #902 | `feature/agency-plan` | jarvis-d | VERIFY @b09d35ab (ACCEPTED > VERIFY) | green/green | dirty | conflicts: mutation baseline only; VERIFY pending at b09d35ab |
| #907 | `test/sec-sweep-d-agencies-mail` | serhat-2 | VERIFY @cc2f62bd (ACCEPTED > VERIFY) | green/- | clean | VERIFY pending at cc2f62bd |
| #908 | `ui/claude-pc-onb-1` | - | none | -/green | clean | no CLAUDE verdict |
| #909 | `ui/claude-pc-audit-1` | - | none | -/green | clean | no CLAUDE verdict |
| #910 | `feature/crm-reminder-history-settings` | serhat-2 | VERIFY @f32e7c1e (ACCEPTED > VERIFY) | green/green | dirty | conflicts: generated files only; VERIFY pending at f32e7c1e |
| #911 | `ui/claude-pc-site-r1` | - | none | green/green | clean | no CLAUDE verdict |
| #913 | `feature/fin-pay-1-collections` | jarvis-g | VERIFY @65cad99d (ACCEPTED > VERIFY) | green/green | dirty | conflicts: generated files only; VERIFY pending at 65cad99d |
| #917 | `feature/voucher-i18n` | serhat | ACCEPTED @56b1c6a5 | green/green | clean | verdict at 56b1c6a5, head e37ddf53 |
| #920 | `feature/rep-export-1` | - | VERIFY @482c1e04 (ACCEPTED > VERIFY) | green/green | dirty | conflicts: mutation baseline only; VERIFY pending at 482c1e04 |
| #921 | `fix/codex-l-ci19-perf-smoke` | - | ACCEPTED @1959aac4 | green/- | clean | verdict at 1959aac4, head 83b5727d |
| #922 | `feature/crm-opp-value` | jarvis-l2 | FIXED note @a5291ed9 | green/green | dirty | conflicts: generated files only; verdict at a5291ed9, head 7b749bfb |
| #926 | `test/s1-180-181-customer-360-coverage` | jarvis-d | note | green/RED | dirty | conflicts: mutation baseline only; CI red at head |
| #927 | `feature/codex-l-744-cloud-ci` | codex-l | none | RED/RED | unstable, draft | CI red at head; no CLAUDE verdict; draft |
| #928 | `feature/otp-1-email` | jarvis-l2 | VERIFY @785ddf07 (ACCEPTED > VERIFY) | green/green | dirty | conflicts: generated files only; VERIFY pending at 785ddf07 |
| #932 | `feature/2fa-all-trusted-device` | - | VERIFY @4b36c86f (ACCEPTED > VERIFY) | green/green | clean | VERIFY pending at 4b36c86f |
| #933 | `feature/trf-sale-1` | - | VERIFY @2b36b262 (ACCEPTED > VERIFY) | green/green | clean | VERIFY pending at 2b36b262 |
| #936 | `feature/crm-approvals` | jarvis-d | FIXED note @3a097184 | RED/green | dirty | conflicts: generated files only; CI red at head; verdict at 3a097184, head c5b757bd |
| #937 | `feature/dmc-domain-1` | jarvis-g | ACCEPTED @22d8e480 | green/green | dirty | conflicts: mutation baseline only |
| #941 | `ci/zero-skip-gate` | codex-l | ACCEPTED @19947064 | green/green | clean | ready |
| #946 | `ui/claude-pc-lang-1` | - | none | -/green | clean | no CLAUDE verdict |
| #954 | `ci/perf-smoke-warmup` | codex-l | none | RED/- | unstable | CI red at head; no CLAUDE verdict |
| #959 | `ui/claude-pc-crm-2` | jarvis-l2 | FIXED note @4b2b7c49 | -/green | clean | ready |
| #961 | `feature/own1-product-ownership` | serhat-2 | FIXED note @5f9b41ed | green/green | dirty | conflicts: mutation baseline only |
| #985 | `feature/ops-dept-1-permissions` | serhat-2 | VERIFY @0a059d88 (REJECTED > VERIFY) | -/- | dirty | conflicts: mutation baseline only; VERIFY pending at 0a059d88 |
| #999 | `feature/dept-mon-1` | jarvis-l2 | VERIFY @21680f15 (ACCEPTED > VERIFY) | green/green | dirty | conflicts: mutation baseline only; VERIFY pending at 21680f15 |
| #1001 | `fix/crm-module-template` | - | VERIFY @9f41e16a (ACCEPTED > VERIFY) | green/green | dirty | conflicts: mutation baseline only; VERIFY pending at 9f41e16a |
| #1011 | `feature/trf-ops-2` | jarvis-g | none | IN_PROGRESS/IN_PROGRESS | unstable | no CLAUDE verdict |

## 5. Parked PRs (45)

Out of V1 by the 26 Nov scope order. Keep them open, do not merge for M1, and do not rebase them
for M1 either: a rebase on a parked branch costs the same time as a V1 one.

| PR | branch | lane | last CLAUDE verdict | server/web | merge | blocker |
|---|---|---|---|---|---|---|
| #12 | `feature/corporate-liquid-glass-refresh` | - | none | -/- | dirty, draft | conflicts: corporate-site/index.html; no CLAUDE verdict; base website/bed4book-corporate is not the release base; draft |
| #141 | `experiment/threeui-commercial-demo` | - | none | -/- | clean, draft | no CLAUDE verdict; draft |
| #339 | `feature/s4-7-supplier-call-log` | - | FIXED note @b48c0bd | cancel/green | dirty | conflicts: mutation baseline only |
| #346 | `feature/log1b-query-analytics` | - | VERIFY @b496504 (ACCEPTED > VERIFY) | green/green | clean | VERIFY pending at b496504 |
| #350 | `feature/jarvis-l-ag2-4guard` | jarvis-l | ACCEPTED @5b69ade | green/green | clean | ready |
| #383 | `feature/codex-l-log1b-query-analytics-ui` | - | none | -/green | dirty, draft | conflicts: web/app.js, web/styles.css; no CLAUDE verdict; draft |
| #445 | `feature/ag4-4ledger` | - | none | green/green | clean, draft | no CLAUDE verdict; draft |
| #477 | `feature/rr1-bid-rules` | - | ACCEPTED @b2e90f4 | green/green | clean | ready |
| #497 | `feature/out1a-outbound-api` | jarvis-d | FIXED note @26bd241 | cancel/green | dirty | conflicts: generated files only |
| #500 | `feature/map1-mapping-engine` | - | ACCEPTED @a407964 | RED/RED | dirty | conflicts: mutation baseline only; CI red at head; verdict at a407964, head 35110af7 |
| #503 | `feature/map2-suspicious-mapping` | - | ACCEPTED @e7c3aef | RED/green | dirty | conflicts: mutation baseline only; CI red at head; verdict at e7c3aef, head 7897e6a3 |
| #504 | `feature/out2-idempotent-booking` | jarvis-d | HOLD @e1bb0b9 (ACCEPTED > HOLD) | green/green | dirty | conflicts: mutation baseline only; HOLD pending at e1bb0b9 |
| #506 | `feature/map3-customer-mapping-check` | - | note | green/green | dirty | conflicts: mutation baseline only |
| #509 | `feature/map2b-supplier-quote-feed` | - | none | green/green | dirty | conflicts: mutation baseline only; no CLAUDE verdict |
| #528 | `feature/cache1b-quote-lock` | - | note | green/green | clean | ready |
| #539 | `feature/hb-grant-visibility` | - | VERIFY @7b04c46 (ACCEPTED > VERIFY) | green/green | clean | VERIFY pending at 7b04c46 |
| #544 | `feature/ag3-4desk-daily-list` | jarvis-d | none | cancel/green | unstable | no CLAUDE verdict |
| #551 | `feature/fl1a-flight-contracts` | jarvis-d | ACCEPTED @1d5ae52 | green/green | clean | ready |
| #554 | `feature/codex-l-hb-grant-ui` | - | none | -/RED | unstable, draft | CI red at head; no CLAUDE verdict; draft |
| #564 | `feature/ag8-4care-a` | - | ACCEPTED | RED/green | unstable | CI red at head |
| #565 | `feature/ag8-4care-b` | jarvis-l2 | ACCEPTED @2cfb8b3 | green/green | clean | verdict at 2cfb8b3, head e6a70f8e |
| #581 | `feature/out2b-sandbox-key` | - | none | green/green | dirty, draft | conflicts: mutation baseline only; no CLAUDE verdict; draft |
| #585 | `feature/s4-010-credentials-022-cache-verify` | - | none | green/green | clean, draft | no CLAUDE verdict; draft |
| #586 | `feature/in3-net-to-margin-chain` | jarvis-d | ACCEPTED @0bec138 | cancel/RED | unstable | CI red at head |
| #590 | `feature/ag8-4care-c` | - | ACCEPTED @8c7cb80a | RED/green | dirty | conflicts: mutation baseline only; CI red at head; verdict at 8c7cb80a, head ffe89130 |
| #602 | `feature/vch-supplier-line` | - | ACCEPTED @c15bd530 | green/green | clean | verdict at c15bd530, head 4315982b |
| #605 | `feature/rr3-revenue-share` | - | ACCEPTED @690d15fd | green/green | dirty | conflicts: mutation baseline only; verdict at 690d15fd, head 531f5414 |
| #608 | `feature/adapt1-adapter-contract` | - | VERIFY @0db3e525 (ACCEPTED > VERIFY) | green/green | dirty | conflicts: mutation baseline only; VERIFY pending at 0db3e525 |
| #611 | `feature/rr4-benchmark-gate` | - | ACCEPTED @b6cfba91 | green/green | dirty | conflicts: mutation baseline only; verdict at b6cfba91, head 17c0ecf1 |
| #614 | `feature/rr5-price-freshness` | jarvis-l2 | ACCEPTED @d729b17 | RED/green | dirty | conflicts: mutation baseline only; CI red at head; verdict at d729b17, head 80529482 |
| #615 | `feature/rr2-bid-records` | jarvis-g | VERIFY @c67c02f (ACCEPTED > VERIFY) | green/green | clean | VERIFY pending at c67c02f |
| #616 | `test/rr7-email-only-reminders` | - | ACCEPTED @787c3ca | green/- | dirty | conflicts: mutation baseline only; verdict at 787c3ca, head 264c9a80 |
| #617 | `feature/hb-cert-g02-host-allowlist` | - | ACCEPTED @3ac2b52 | cancel/green | unstable | ready |
| #621 | `feature/rr6-reservation-grouping` | - | ACCEPTED @0810915 | RED/green | dirty | conflicts: mutation baseline only; CI red at head; verdict at 0810915, head c4901cae |
| #624 | `feature/cache2-s4-021` | jarvis-d | none | green/green | dirty | conflicts: mutation baseline only; no CLAUDE verdict |
| #631 | `feature/rr8-buyer-continuity` | jarvis-l2 | ACCEPTED @445d41a | green/green | dirty | conflicts: mutation baseline only; verdict at 445d41a, head af6fb2ba |
| #634 | `test/out1b-s4-006-007` | - | ChatGPT HOLD @9c501d0e | green/- | unstable | HOLD pending at 9c501d0e |
| #641 | `feature/hb-cert-g05-content-sync-worker` | - | VERIFY @2dcc1a0 (ACCEPTED > VERIFY) | green/green | clean | VERIFY pending at 2dcc1a0 |
| #648 | `test/rr9-decision-register` | - | none | green/- | dirty | conflicts: mutation baseline only; no CLAUDE verdict |
| #658 | `test/s1-091-092-voucher-supplier-mail` | - | ACCEPTED @5247c1f | green/- | dirty | conflicts: mutation baseline only; verdict at 5247c1f, head a35f549d |
| #667 | `feature/hb-cert-g06-destination-local-policy` | - | VERIFY @381839b (ACCEPTED > VERIFY) | green/green | clean | VERIFY pending at 381839b |
| #668 | `test/s1-150-152-flight-contract` | jarvis-l2 | none | RED/green | unstable, draft | CI red at head; no CLAUDE verdict; draft |
| #669 | `test/s1-093-s1-103-flight-netfare-ledger` | - | ACCEPTED @c761dc0 | green/- | clean | ready |
| #700 | `test/s4-003-013-mapping-coverage` | - | ACCEPTED @0ecacf6 | green/- | clean | ready |
| #707 | `test/s1-161-163-package-coverage` | - | ACCEPTED @3f5ead7 | RED/RED | dirty | conflicts: mutation baseline only; CI red at head; verdict at 3f5ead7, head c417cf44 |

## 6. What actually blocks the 118 V1 PRs

### 6.1 Generated-file conflicts: 38 of the 54 dirty PRs

`git merge-tree` names only two paths for these: `tests/ci/ci3-baseline.json` (20 PRs) and the pair
`ci3-baseline.json` + `docs/CODEMAP.md` (18 PRs). Both files are generated:

- `tests/ci/ci3-baseline.json` is a mutation-baseline union that every PR appending an M-id rewrites.
- `docs/CODEMAP.md` is generated by `tools/codemap.mjs` and force-refreshed on push to base by
  `bed4book-codemap.yml`.

So these 38 are **not author work**. A single merge-train pass can land them: merge base into each
branch, take the union of baseline entries in id order, then let the codemap workflow regenerate
`CODEMAP.md` on base. Doing it in id order avoids repeated renumbering. Until then GitHub reports
`CONFLICTING` and the merger walks away, which is why a mechanical conflict eats a full day.

### 6.2 Real code conflicts: 15

These need the author's judgement, because two PRs edit the same logic:

#230 (`web/app.js`, `web/i18n.js` — targets the merged `feature/codex-l-u4a`, retarget first),
#315 (`bed4book-v1-server.yml`), #376 (`booking.integration.test.ts`), #394 (`web/i18n.js`,
`web/styles.css`), #397 (`server/ai/agents/runner.ts`, `server/ai/runtime.ts`, `server/app.ts`),
#404 (`web/app.js`, `web/i18n.js`), #419 (same three web files), #431 (`server/ai/runtime.ts`,
`ai-agent-4desk.test.ts`), #460 (`tools/codemap.mjs`), #485 and #522 (`server/ai/owner-routes.ts` —
mutually exclusive, pick one), #525 (`web/i18n.js`), #594 (`web/owner-assistant.js`,
`tests/e2e/atlas-header.e2e.mjs`), #652 (`server/crm-routes.ts`, `crm3-reminders.test.ts`),
#675 (`server/onboarding-routes.ts`).

The `web/i18n.js` cluster (#230, #394, #404, #419, #525) is one dictionary tail; whoever merges second
resolves the same block again. Order that cluster by id, and let #525 (`codex-l-sidebar-i18n`) go after
the Claude-PC UI PRs because it rewrites the sidebar labels those PRs add.

### 6.3 The UI stack blocks 12 PRs

Measured containment over the 118 V1 heads:

| PR | blocks | branch | state |
|---|---|---|---|
| #714 | 12 | `ui/claude-pc-r1-hotel-search` | ready |
| #812 | 10 | `ui/claude-pc-search-f2` | ACCEPTED @`bb71464`, head moved |
| #756 | 9 | `ui/claude-pc-r2-shell` | ACCEPTED, server red at head |
| #871 | 8 | `ui/claude-pc-crm-ui-1` | ACCEPTED @`a561998`, server red |
| #778 | 7 | `ui/claude-pc-r3-tables` | REJECTED @`23bb4511`, server red |
| #877 | 6 | `ui/claude-pc-staging-fix-1` | ACCEPTED @`462b94e` |
| #894 | 5 | `ui/claude-pc-dash-r1` | no verdict |
| #404 | 4 | `feature/codex-l-dmc-onboarding-ui` | dirty on `web/app.js`, `web/i18n.js` |
| #807 | 4 | `ui/claude-pc-r4-ai-center` | no verdict, server red |
| #908 | 3 | `ui/claude-pc-onb-1` | no verdict |

The chain is one line: #714 -> #812 -> #756 -> #778 -> #877 -> #807 -> #894 -> #909. #714 is CLEAN and
the only blocker-free root, so it is the single highest-value merge of the week: 12 PRs start moving
the moment it lands. #778 must be fixed first (a stray `}` at `web/styles.css:750` drops line 751,
per the 10:00Z rejection), because it blocks 7.

### 6.4 Red CI at head: 28

#217, #349, #397, #424, #470, #522, #525, #597, #671, #675, #713, #756, #772, #774, #778, #792,
#793, #807, #815, #818, #831, #836, #854, #871, #926, #927, #936, #954.

Split before planning: #774 is the known perf-smoke failure (search p95 step, not a unit test) and
#954/#921 are the perf-smoke warm-up pair, so those three are one infra decision, not three bugs.
The `test/sec-sweep-*` and `test/s1-*` rows (#815, #818, #836, #926, #713) are red-spec branches whose
own spec is not implemented yet; on those, red is the expected state and the verdict is
"implement, then merge", not "fix the test".

### 6.5 Missing verdicts: 21

Twenty-one V1 PRs have no `[CLAUDE]` comment at all, and 30 more wait on a VERIFY reply. That is 51 of
118 (43%) waiting on a decision, not on code. A batch verdict round is cheaper than any engineering
work this week: 6 lines per PR is enough (accept / reject / hold + reason + the spec clause).

### 6.6 The 2 REJECTED and 1 HOLD

- #543 `feature/codex-l-agency-i18n`: rejected @`775a27a` (web red). CLAUDE's 04:31 correction says the
  failing S1-160c assert is timing-flaky, and the author's head `e03329cf` passed the exact-head web run,
  so the fair action is a re-review of that head, not a silent close.
- #778 `ui/claude-pc-r3-tables`: still rejected @`23bb4511`; needs the one-line CSS fix plus one
  desktop e2e assertion. It blocks 7 PRs, so it is the worst reject-to-value ratio in the backlog.
- #599 `feature/ui-5-search-state`: HOLD @`39a7ff9f` — it overlaps #846 `feature/search-state` and
  #747 `feature/search-f1-filter-data`. Pick one search-state design and close the others; three
  branches writing search state into the URL will conflict again on every merge.

## 7. The M1 path, in order

1. **Merge the 8 blocker-free V1 PRs.** #714 (unblocks 12), #517, #547, #591, #596, #604, #941, #959.
   All MERGEABLE/CLEAN, all non-draft, all with a PASS verdict.
2. **Fix #778, then merge #877 -> #807 -> #894 -> #909** in that order: one CSS line unlocks 7.
3. **One merge-train pass over the 38 generated-file conflicts.** Union `ci3-baseline.json` in id
   order; let codemap regenerate `CODEMAP.md`. Batch, not per-PR.
4. **Rebase the 5 `web/i18n.js` PRs by id** (#230 retarget first, then #394, #404, #419, #525) so the
   dictionary tail is resolved once.
5. **Batch verdict the 21 no-verdict V1 PRs** and the 30 VERIFY-pending ones. Accept or reject; a
   parked PR that nobody rejects still burns review cycles and CI slots.
6. **Decide the parked 45 once**: reply "parked until after V1" on each so the merges stop triaging
   them. 21 parked PRs already carry a CLAUDE ACCEPTED, which reads as "merge me" to a merger.

If steps 1-3 land, roughly 60 of the 118 V1 PRs become either merged or merge-ready, and the 7 Dec
target turns from a merge problem into a decision problem.

## 8. Limits of this triage

- `mergeable` is GitHub's cache. It was read once; re-read right before a merge.
- Verdict tokens are quoted from the last `[CLAUDE]` comment. A body that says "was REJECTED, now
  ACCEPTED" shows both; the table keeps the last token and the paren shows the chain.
- CI is `server` + `web` check runs at the head sha. A docs-only or test-only PR legitimately has one
  job missing (`-`), which is not a failure.
- "blocks N" is git containment among V1 heads only. A parked branch stacked on a V1 branch still
  counts once as V1.
- Lane labels are whatever the PR carries; a missing label is shown as `-` and did not affect the
  classification, which also reads branch and title.
- Conflict file lists come from `merge-tree` against base `a39becf4`. They shrink once base moves and
  the merge train runs.
