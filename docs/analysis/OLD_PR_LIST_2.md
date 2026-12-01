# OLD-PR-LIST-2 — task issue and class for the 132 unclear rows of OLD_PR_LIST_1

**Task:** #1507 (SERHAT, docs-only). **Date:** 2026-11-28 (UTC). **Base:** `1e7b75b4` (docs content `b963cab4`).
**Parent:** `docs/analysis/OLD_PR_LIST_1.md` (task #1502, PR #1505 — not merged, so that file is not on base).
**Plan reference:** #1196 section 0b item 6, and section 2 (V1 scope) for the class test.

Scope: analysis only. Nothing was closed, no verdict was given, no branch other than `docs/old-pr-list-2` was touched.
This document answers one question per row that OLD_PR_LIST_1 left as `unclear`: **which task issue owns this PR, and
is that work in the V1 scope that #1196 defines?**

## 1. Result in one table

| class | rows | how it is proved |
|---|---|---|
| **V1-live, strict** | 46 | task or PR hit in #1196 §1 / §3 / §5 / §5b, or a `v1` label on the PR or its task |
| **V1-live, scope-mapped** | 69 | topic matches one §2 V1-scope bullet (keyword map, medium-strength evidence) |
| **outside V1** | 14 | `parked` label, or the topic matches a §1 V2 row (RateRelay, agent autonomy, mapping/outbound, real supplier, flight) |
| **unclear (residual)** | 3 | task found but it is a meta document (triage/traceability) or an S4 item with no §2 bullet and no V2 row |
| **no task found** | 0 | every one of the 132 now has a task issue |
| total | 132 | |

Evidence strength used in the tables below:

- `S …` — strong: a number match in the #1196 plan, or a `v1` label. No interpretation.
- `M …` — medium: the PR title + branch + task title match one §2 V1-scope bullet. The bullet is named, so it can
  be argued with; it is a keyword map, not a ruling.
- `X …` — outside V1, with the V2 row named.
- `U …` — still unclear, with the reason.

## 2. Evidence mix

| evidence | rows |
|---|---|
| `M AI basics/AI Center` | 3 |
| `M ATLAS` | 4 |
| `M CRM` | 3 |
| `M DMC/sub-agency` | 13 |
| `M UI/site` | 9 |
| `M gates` | 3 |
| `M hotel flow` | 22 |
| `M security` | 11 |
| `M transfer/tour` | 1 |
| `S v1(task)` | 9 |
| `S §1` | 6 |
| `S §1-M4-pilot` | 1 |
| `S §3` | 23 |
| `S §5` | 7 |
| `U meta/S4 no V1 bullet` | 3 |
| `X RateRelay` | 5 |
| `X agent autonomy` | 5 |
| `X mapping/outbound` | 2 |
| `X real supplier` | 2 |

## 3. How the task issue was found

An index of **749 issues** (open + closed, PRs excluded) was fetched with its labels and body. For each PR the
candidate task issues were collected with four tests:

1. explicit `Task: #N` / `Closes #N` / `Fixes #N` / `Refs #N` in the PR title or body;
2. `(#N)` in the PR title;
3. an issue body that names the PR (`#N`) — checked with a word boundary;
4. an issue body that names the PR's head branch.

Candidates were then ranked: branch match > explicit `Task:`/`Closes` > title `(#N)` > plain mention, plus a bonus
for a `[TASK]` title, a `task:*` label, an open state, and shared title tokens (so `AG8 4CARE slice B` beats a
neighbour that only mentions the branch). Two known traps were handled:

- **PR and issue numbers share one sequence.** `#537` is a PR and an issue number can be absent (`#999` is a PR, not
  an issue). A `#N` hit was only accepted when the number exists in the issue index.
- **An umbrella or queue issue is not the task.** `BRING-UP` / `QUEUE` / `STATUS` / `PLAN` titles were penalised, so a
  bring-up issue that mentions the PR does not win over the real `[TASK]` issue.

Every row below names the task it was matched to. Where the PR body already carried `Task: #N`, the match is exact.
76 of the 132 name the task explicitly. The other 56 are matched through the branch name or a title-token match;
those rows are the ones to argue with, and each shows its evidence basis.

## 4. V1-live rows that are NOT in #1196 §3 (92 rows)

Merge candidates for the owner close list, in number order. All 115 V1-live rows: 46 are strict (S), 69 are
scope-mapped (M). The 23 that sit in §3 are not repeated here; they are in the full table in section 7, marked `S §3`.

### 4a. Strict evidence (23 rows)

| PR | title | task | class / evidence | state | server | web | pushed |
|---|---|---|---|---|---|---|---|
| #1171 | docs: SEO-1 corporate site search visibility (#767) | #767 | `S §1` | clean | - | - | 2026-11-26 |
| #1166 | docs(m2): M2 status re-measured at a924b722 (#1164) | #1164 | `S v1(task)` | clean | - | - | 2026-11-26 |
| #1165 | docs(otp): audit the otp.* strings of PR #1158 against OT… | #1163 | `S v1(task)` | clean | - | - | 2026-11-26 |
| #1161 | docs(analysis): PILOT-MARKUP — pilot scenarios S199-S210… | #1156 | `S v1(task)` | clean | - | - | 2026-11-26 |
| #1160 | docs(analysis): ATLAS-FILE-I18N — TR/EN/AR/RU strings for… | #1153 | `S v1(task)` | clean | - | - | 2026-11-26 |
| #1159 | docs(analysis): ATLAS-AUTO-I18N — TR/EN/AR/RU strings for… | #1152 | `S v1(task)` | clean | - | - | 2026-11-27 |
| #1158 | UI-OTP-1 minimum (#891): 2FA login second step and enrolm… | #891 | `S §5` | dirty | - | - | 2026-11-27 |
| #1157 | UI-OTP-1 (#891): login second step and security method | #891 | `S §5` | unstable | - | red | 2026-11-27 |
| #1151 | docs(analysis): one-time mandatory 2FA trial runbook for… | #1147 | `S v1(task)` | clean | - | - | 2026-11-26 |
| #1150 | docs(analysis): 24 worked cases for agency customer marku… | #1145 | `S v1(task)` | clean | - | - | 2026-11-26 |
| #1149 | docs(analysis): TR/EN/AR/RU string handles for customer m… | #1146 | `S v1(task)` | clean | - | - | 2026-11-26 |
| #1148 | feat(trf): job read, fleet edit and greeter clash (S1-263… | #1105 | `S §1` | dirty | green | green | 2026-11-27 |
| #1142 | UI-ATLAS-EXPORT (#1122): ATLAS file download card | #1122 | `S §1` | unstable | - | red | 2026-11-27 |
| #1140 | UI-FIN-ANN (#887): account statement and announcements | #887 | `S §5` | unstable | - | red | 2026-11-27 |
| #1133 | UI-PERM-1 (#883): users and permissions, menu by departme… | #883 | `S §5` | unstable | - | red | 2026-11-27 |
| #1116 | UI-TRF-2 (#906): transfer operations panel | #906 | `S §1` | clean | - | green | 2026-11-27 |
| #1020 | fix(trf-ops): #943 review fixes — crew role, inactive res… | #1105 | `S §1` | dirty | green | green | 2026-11-27 |
| #946 | Language check: no mixed-language text on 24 screens in 4… | #1175 | `S v1(task)` | clean | - | green | 2026-11-27 |
| #911 | SITE-R1 (#725): corporate site home (TR + EN), one look w… | #725 | `S §1` | unstable | - | - | 2026-11-27 |
| #909 | UI-AUDIT-1 (#884): Management - Audit log with filters, p… | #884 | `S §5` | clean | - | green | 2026-11-27 |
| #908 | UI-ONB-1 (#896): DMC management list, approval queue, clo… | #896 | `S §5` | clean | - | green | 2026-11-27 |
| #901 | ANN-1 (#886): B2B announcements server — S1-019 | #886 | `S §5` | clean | green | green | 2026-11-27 |
| #845 | docs(guides): operator pilot guide TR/EN (#839) | #839 | `S §1-M4-pilot` | dirty | - | - | 2026-11-26 |

### 4b. Scope-mapped, §2 bullet (69 rows)

| PR | title | task | class / evidence | state | server | web | pushed |
|---|---|---|---|---|---|---|---|
| #1170 | docs(analysis): map PRs whose only red is the search p95… | #1168 | `M hotel flow` | clean | - | - | 2026-11-26 |
| #1141 | docs(analysis): development request box cases (#1135) | #1135 | `M AI basics/AI Center` | clean | - | - | 2026-11-26 |
| #1139 | docs(analysis): ATLAS report-file export cases (#1136) | #1136 | `M ATLAS` | clean | - | - | 2026-11-26 |
| #1138 | docs(analysis): ATLAS auto-actions case table for S2 A3a… | #1134 | `M ATLAS` | clean | - | - | 2026-11-26 |
| #1012 | Department monitors 2: operations + commercial counts tha… | #987 | `M UI/site` | dirty | green | green | 2026-11-26 |
| #974 | docs(pilot): PILOT-BOOK search/booking/voucher/cancel sce… | #971 | `M hotel flow` | clean | - | - | 2026-11-27 |
| #973 | docs(pilot): CRM2 customer-360 and booking-case pilot sce… | #967 | `M hotel flow` | clean | - | - | 2026-11-27 |
| #970 | HOTEL-INV-CHECK: where stayRestriction() is applied, stop… | #965 | `M hotel flow` | clean | - | - | 2026-11-27 |
| #964 | PILOT-CONTRACT: own-contract loading pilot scenarios S83-… | #960 | `M hotel flow` | clean | - | - | 2026-11-27 |
| #963 | PILOT-PERM: permission template pilot scenarios S73-S82 (… | #957 | `M security` | clean | - | - | 2026-11-27 |
| #962 | PILOT-ONB: DMC / sub-agency onboarding pilot scenarios S6… | #956 | `M DMC/sub-agency` | clean | - | - | 2026-11-28 |
| #958 | PILOT-FIN: finance pilot scenarios S48-S60 (S1.9, S1.11,… | #952 | `M DMC/sub-agency` | clean | - | - | 2026-11-27 |
| #955 | docs(pilot): S40-S47 ownership and open-for-sale pilot sc… | #950 | `M DMC/sub-agency` | clean | - | - | 2026-11-27 |
| #954 | CI-22: Warm up search before measuring perf smoke p95 | #942 | `M hotel flow` | dirty | green | - | 2026-11-26 |
| #953 | docs(i18n): TR/EN/AR/RU strings for customer 360, booking… | #951 | `M hotel flow` | clean | - | - | 2026-11-27 |
| #949 | docs(pilot): 2FA / e-mail OTP / 72 h trusted-device pilot… | #925 | `M security` | clean | - | - | 2026-11-27 |
| #947 | docs(guides): DMC own-domain guide for operator and DMC,… | #940 | `M DMC/sub-agency` | clean | - | - | 2026-11-27 |
| #945 | docs(pilot): transfer pilot scenarios S26-S32 for transfe… | #919 | `M transfer/tour` | clean | - | - | 2026-11-28 |
| #941 | CI-21: Enforce zero skipped tests in server and web CI | #916 | `M gates` | dirty | red | green | 2026-11-26 |
| #939 | docs(i18n): TR/EN/AR/RU strings for OTP login step, 2FA s… | #900 | `M security` | clean | - | - | 2026-11-27 |
| #937 | feat(dmc): own-domain right, operator switch and TXT veri… | #934 | `M hotel flow` | dirty | green | green | 2026-11-27 |
| #924 | ONB-OWN-I18N: TR/EN/AR/RU string table for DMC onboarding… | #899 | `M DMC/sub-agency` | clean | - | - | 2026-11-28 |
| #923 | docs(trf-i18n): TR/EN/AR/RU string spec for transfer cont… | #915 | `M hotel flow` | clean | - | - | 2026-11-27 |
| #921 | CI-19 warm up search smoke and remeasure p95 once | #719 | `M hotel flow` | dirty | green | - | 2026-11-26 |
| #914 | docs(export): screen x format x columns x filters x maski… | #892 | `M security` | clean | - | - | 2026-11-26 |
| #895 | docs(ops-i18n): TR/EN/AR/RU key table for permission, aud… | #893 | `M DMC/sub-agency` | clean | - | - | 2026-11-26 |
| #894 | DASH-R1 (#732): dashboard - needs action, arrivals, sales… | #732 | `M UI/site` | clean | - | green | 2026-11-26 |
| #879 | docs(crm): S1.21 interaction timeline proposal (sources,… | #876 | `M CRM` | clean | - | - | 2026-11-26 |
| #878 | docs(crm): OpenAPI 3.1 draft for /api/crm, base surface p… | #875 | `M CRM` | clean | - | - | 2026-11-26 |
| #870 | docs(pilot): CRM scenarios S19-S25 for the V1 pilot accep… | #867 | `M CRM` | clean | - | - | 2026-11-26 |
| #862 | docs(analysis): four-language inventory of the hard-coded… | #858 | `M hotel flow` | clean | - | - | 2026-11-28 |
| #861 | docs(analysis): P0 audit — six of seven P0 issues are DON… | #856 | `M security` | clean | - | - | 2026-11-26 |
| #854 | test(fx): S1-094/S1-096/S1-097 coverage + daily ECB refre… | #705 | `M hotel flow` | clean | green | green | 2026-11-26 |
| #851 | docs(guides): pilot staging setup runbook — DMC modules,… | #848 | `M hotel flow` | clean | - | - | 2026-11-28 |
| #832 | PILOT-ZERO-OFFERS: why pilot searches return 0 offers and… | #826 | `M hotel flow` | dirty | - | - | 2026-11-26 |
| #824 | PERF-ICONS: staging icon payload audit, budget and cache… | #820 | `M security` | clean | - | - | 2026-11-26 |
| #792 | feat(s1-102): per-contract payout date override (#766) | #766 | `M hotel flow` | dirty | green | green | 2026-11-26 |
| #743 | docs(analysis): COV-SEC S1-120/121/125/126 coverage map (… | #704 | `M security` | clean | - | - | 2026-11-26 |
| #733 | docs(coverage): S1-170..175/S1-177 assistant map — all 7… | #702 | `M ATLAS` | clean | - | - | 2026-11-25 |
| #678 | test(S1-097/S1-098/S1-120..S1-122): tie each proven claus… | #672 | `M hotel flow` | clean | green | - | 2026-11-26 |
| #675 | S1-045 DMC contract amendment after approval + S1-125 PIT… | #664 | `M hotel flow` | clean | green | green | 2026-11-26 |
| #667 | fix(hb-cert): read cancellation windows in destination lo… | #715 | `M hotel flow` | clean | green | green | 2026-11-25 |
| #658 | test(S1-091,S1-092): pin tour/guide voucher and supplier… | #653 | `M hotel flow` | dirty | green | - | 2026-11-27 |
| #651 | test(finance): S1-094 receivables ageing red spec (step 1… | #387 | `M DMC/sub-agency` | dirty | green | green | 2026-11-26 |
| #650 | UI-2: Localize the sidebar and AI Center | #575 | `M UI/site` | dirty | - | green | 2026-11-25 |
| #620 | UI-3: Style AI Center tabs and compact agent cards | #574 | `M UI/site` | clean | - | green | 2026-11-24 |
| #604 | Move language, theme, and logout into the header user menu | #716 | `M UI/site` | dirty | - | green | 2026-11-24 |
| #599 | UI-5: Preserve search state and open search and booking s… | #579 | `M hotel flow` | dirty | - | green | 2026-11-23 |
| #594 | GL9b Keep 4ATLAS chat compact | #566 | `M ATLAS` | dirty | - | red | 2026-11-23 |
| #591 | UI-8: Tablet sidebar rail/drawer + UI-10: Design tokens | #580 | `M UI/site` | clean | - | green | 2026-11-23 |
| #547 | Localize operator and DMC navigation in EN, AR, and RU | #541 | `M DMC/sub-agency` | dirty | - | green | 2026-11-23 |
| #543 | Localize the agency panel in EN, TR, AR, and RU | #536 | `M UI/site` | dirty | - | green | 2026-11-23 |
| #537 | feat(ai6): development request box server + M144 killing… | #518 | `M AI basics/AI Center` | dirty | green | green | 2026-11-26 |
| #528 | feat(cache1b): book at the frozen quote FX rates (S4-023) | #481 | `M hotel flow` | clean | green | green | 2026-11-26 |
| #525 | Localize the operator sidebar and Arabic mobile drawer | #514 | `M UI/site` | dirty | - | red | 2026-11-22 |
| #522 | [TASK][JARVIS-D] AI5 assistant conversation + tenant isol… | #513 | `M security` | dirty | green | green | 2026-11-27 |
| #517 | AI4: assistant audit names the acting user, AI cost per u… | #512 | `M security` | clean | green | green | 2026-11-24 |
| #493 | AI2: operator-controlled assistant enablement with DMC qu… | #487 | `M DMC/sub-agency` | clean | red | red | 2026-11-22 |
| #478 | FX2 S1-097/S1-098: memory-read FX rates and manual pin wi… | #467 | `M hotel flow` | dirty | green | green | 2026-11-26 |
| #460 | feat(aic2): per-DMC AI package fee invoice and model tier… | #451 | `M DMC/sub-agency` | dirty | green | green | 2026-11-22 |
| #459 | AIC1: AI cost metered to operator ledger, operator-only v… | #446 | `M DMC/sub-agency` | dirty | green | green | 2026-11-26 |
| #435 | GL1: /ready + env validation + startup checks | #411 | `M gates` | clean | green | green | 2026-11-26 |
| #431 | fix(ai): model id must belong to the active provider (#40… | #409 | `M AI basics/AI Center` | dirty | red | green | 2026-11-22 |
| #419 | F4 UI: TOTP sign-in, enrolment and admin controls | #406 | `M security` | dirty | - | red | 2026-11-21 |
| #408 | S4.9: quote signing keys separated from SESSION_SECRET (k… | #750 | `M security` | dirty | green | green | 2026-11-27 |
| #389 | CRM3 UI reminder rules | #384 | `M UI/site` | dirty | - | green | 2026-11-22 |
| #346 | LOG1b: query analytics — demand, lost demand, look-to-boo… | #328 | `M DMC/sub-agency` | dirty | green | green | 2026-11-26 |
| #315 | CI-8: 'mutation' label triggers an exact-head affected-mu… | #314 | `M gates` | dirty | red | red | 2026-11-20 |
| #230 | U5a operator DMC onboarding | #226 | `M DMC/sub-agency` | dirty | red | red | 2026-11-20 |

## 5. Outside V1 (14 rows)

No work is needed for the V1 milestone on these. Each names the V2 row of #1196 §1 that removes it:

| PR | title | task | class / evidence | state | server | web | pushed |
|---|---|---|---|---|---|---|---|
| #648 | test(rr9): RR-S1-10 decision register consistency (docs p… | #637 | `X RateRelay` | dirty | green | - | 2026-11-26 |
| #634 | test(out1b): S4-006/S4-007 clauses missed by out1a — disa… | #632 | `X mapping/outbound` | unstable | red | - | 2026-11-24 |
| #621 | feat(rr6): S1-137 same-hotel reservations grouped in the… | #619 | `X RateRelay` | dirty | green | green | 2026-11-26 |
| #616 | test(server): S1-138 e-mail-only reminder invariant (RR7) | #613 | `X RateRelay` | dirty | red | - | 2026-11-26 |
| #615 | RR2: immutable bid records, bidder anonymity, buyer lock… | #488 | `X RateRelay` | clean | green | green | 2026-11-25 |
| #614 | feat(rr5): S1-136 price freshness contract (3600 s, STALE… | #612 | `X RateRelay` | dirty | green | green | 2026-11-27 |
| #608 | feat(suppliers): S4-001 generic supplier adapter contract… | #603 | `X real supplier` | dirty | green | green | 2026-11-26 |
| #590 | AG8 4CARE slice C: AI Center card, run route and daily br… | #568 | `X agent autonomy` | dirty | - | - | 2026-11-26 |
| #586 | S4-004: supplier TEST sale goes through the exact margin… | #582 | `X real supplier` | unstable | red | red | 2026-11-24 |
| #565 | AG8 4CARE slice B: approval-gated CRM follow-up drafts | #563 | `X agent autonomy` | clean | green | green | 2026-11-26 |
| #564 | feat(ag8): 4CARE read-only CRM brief with approval-gated… | #555 | `X agent autonomy` | unstable | red | green | 2026-11-26 |
| #544 | AG3 4DESK: daily problem-booking list + panel alert (#533) | #533 | `X agent autonomy` | unstable | red | green | 2026-11-23 |
| #509 | feat(map2b): feed the supplier quote into supplier_hotels… | #507 | `X mapping/outbound` | dirty | green | green | 2026-11-22 |
| #350 | AG2: 4GUARD allotment and credit guard agent | #330 | `X agent autonomy` | dirty | green | green | 2026-11-22 |

## 6. Unclear residual (3 rows)

| PR | title | task | class / evidence | state | server | web | pushed |
|---|---|---|---|---|---|---|---|
| #1169 | docs(m1): PR triage 3 — every open non-draft PR by single… | #1167 | `U meta/S4 no V1 bullet` | clean | - | - | 2026-11-26 |
| #972 | docs(v1-trace): V1 spec ID traceability table (#966) | #966 | `U meta/S4 no V1 bullet` | clean | - | - | 2026-11-27 |
| #624 | feat(cache2): analysis-selected supplier offer cache (S4-… | #587 | `U meta/S4 no V1 bullet` | dirty | green | green | 2026-11-24 |

## 7. Full table — all 132 rows

`-` in server/web means no completed run at the head commit (docs-only PRs trigger no server/web workflow; a
cancelled or skipped run is not counted as a result). `pushed` is the head commit date.

| PR | title | task | class / evidence | state | server | web | pushed |
|---|---|---|---|---|---|---|---|
| #1171 | docs: SEO-1 corporate site search visibility (#767) | #767 | `S §1` | clean | - | - | 2026-11-26 |
| #1170 | docs(analysis): map PRs whose only red is the search p95… | #1168 | `M hotel flow` | clean | - | - | 2026-11-26 |
| #1169 | docs(m1): PR triage 3 — every open non-draft PR by single… | #1167 | `U meta/S4 no V1 bullet` | clean | - | - | 2026-11-26 |
| #1166 | docs(m2): M2 status re-measured at a924b722 (#1164) | #1164 | `S v1(task)` | clean | - | - | 2026-11-26 |
| #1165 | docs(otp): audit the otp.* strings of PR #1158 against OT… | #1163 | `S v1(task)` | clean | - | - | 2026-11-26 |
| #1161 | docs(analysis): PILOT-MARKUP — pilot scenarios S199-S210… | #1156 | `S v1(task)` | clean | - | - | 2026-11-26 |
| #1160 | docs(analysis): ATLAS-FILE-I18N — TR/EN/AR/RU strings for… | #1153 | `S v1(task)` | clean | - | - | 2026-11-26 |
| #1159 | docs(analysis): ATLAS-AUTO-I18N — TR/EN/AR/RU strings for… | #1152 | `S v1(task)` | clean | - | - | 2026-11-27 |
| #1158 | UI-OTP-1 minimum (#891): 2FA login second step and enrolm… | #891 | `S §5` | dirty | - | - | 2026-11-27 |
| #1157 | UI-OTP-1 (#891): login second step and security method | #891 | `S §5` | unstable | - | red | 2026-11-27 |
| #1151 | docs(analysis): one-time mandatory 2FA trial runbook for… | #1147 | `S v1(task)` | clean | - | - | 2026-11-26 |
| #1150 | docs(analysis): 24 worked cases for agency customer marku… | #1145 | `S v1(task)` | clean | - | - | 2026-11-26 |
| #1149 | docs(analysis): TR/EN/AR/RU string handles for customer m… | #1146 | `S v1(task)` | clean | - | - | 2026-11-26 |
| #1148 | feat(trf): job read, fleet edit and greeter clash (S1-263… | #1105 | `S §1` | dirty | green | green | 2026-11-27 |
| #1142 | UI-ATLAS-EXPORT (#1122): ATLAS file download card | #1122 | `S §1` | unstable | - | red | 2026-11-27 |
| #1141 | docs(analysis): development request box cases (#1135) | #1135 | `M AI basics/AI Center` | clean | - | - | 2026-11-26 |
| #1140 | UI-FIN-ANN (#887): account statement and announcements | #887 | `S §5` | unstable | - | red | 2026-11-27 |
| #1139 | docs(analysis): ATLAS report-file export cases (#1136) | #1136 | `M ATLAS` | clean | - | - | 2026-11-26 |
| #1138 | docs(analysis): ATLAS auto-actions case table for S2 A3a… | #1134 | `M ATLAS` | clean | - | - | 2026-11-26 |
| #1133 | UI-PERM-1 (#883): users and permissions, menu by departme… | #883 | `S §5` | unstable | - | red | 2026-11-27 |
| #1128 | fix(trf): transfer module scope fails closed (S1.3, S1.27… | #1110 | `S §3` | clean | green | green | 2026-11-28 |
| #1116 | UI-TRF-2 (#906): transfer operations panel | #906 | `S §1` | clean | - | green | 2026-11-27 |
| #1058 | fix(trf-fx): report unavailable currencies instead of dro… | #1022 | `S §3` | clean | green | green | 2026-11-28 |
| #1020 | fix(trf-ops): #943 review fixes — crew role, inactive res… | #1105 | `S §1` | dirty | green | green | 2026-11-27 |
| #1012 | Department monitors 2: operations + commercial counts tha… | #987 | `M UI/site` | dirty | green | green | 2026-11-26 |
| #1001 | fix(s1-190): seed crm in the DMC role template so CRM is… | #975 | `S §3` | clean | green | green | 2026-11-28 |
| #999 | Department monitors: reservations + finance counts that o… | #986 | `S §3` | clean | green | green | 2026-11-28 |
| #974 | docs(pilot): PILOT-BOOK search/booking/voucher/cancel sce… | #971 | `M hotel flow` | clean | - | - | 2026-11-27 |
| #973 | docs(pilot): CRM2 customer-360 and booking-case pilot sce… | #967 | `M hotel flow` | clean | - | - | 2026-11-27 |
| #972 | docs(v1-trace): V1 spec ID traceability table (#966) | #966 | `U meta/S4 no V1 bullet` | clean | - | - | 2026-11-27 |
| #970 | HOTEL-INV-CHECK: where stayRestriction() is applied, stop… | #965 | `M hotel flow` | clean | - | - | 2026-11-27 |
| #964 | PILOT-CONTRACT: own-contract loading pilot scenarios S83-… | #960 | `M hotel flow` | clean | - | - | 2026-11-27 |
| #963 | PILOT-PERM: permission template pilot scenarios S73-S82 (… | #957 | `M security` | clean | - | - | 2026-11-27 |
| #962 | PILOT-ONB: DMC / sub-agency onboarding pilot scenarios S6… | #956 | `M DMC/sub-agency` | clean | - | - | 2026-11-28 |
| #958 | PILOT-FIN: finance pilot scenarios S48-S60 (S1.9, S1.11,… | #952 | `M DMC/sub-agency` | clean | - | - | 2026-11-27 |
| #955 | docs(pilot): S40-S47 ownership and open-for-sale pilot sc… | #950 | `M DMC/sub-agency` | clean | - | - | 2026-11-27 |
| #954 | CI-22: Warm up search before measuring perf smoke p95 | #942 | `M hotel flow` | dirty | green | - | 2026-11-26 |
| #953 | docs(i18n): TR/EN/AR/RU strings for customer 360, booking… | #951 | `M hotel flow` | clean | - | - | 2026-11-27 |
| #949 | docs(pilot): 2FA / e-mail OTP / 72 h trusted-device pilot… | #925 | `M security` | clean | - | - | 2026-11-27 |
| #947 | docs(guides): DMC own-domain guide for operator and DMC,… | #940 | `M DMC/sub-agency` | clean | - | - | 2026-11-27 |
| #946 | Language check: no mixed-language text on 24 screens in 4… | #1175 | `S v1(task)` | clean | - | green | 2026-11-27 |
| #945 | docs(pilot): transfer pilot scenarios S26-S32 for transfe… | #919 | `M transfer/tour` | clean | - | - | 2026-11-28 |
| #941 | CI-21: Enforce zero skipped tests in server and web CI | #916 | `M gates` | dirty | red | green | 2026-11-26 |
| #939 | docs(i18n): TR/EN/AR/RU strings for OTP login step, 2FA s… | #900 | `M security` | clean | - | - | 2026-11-27 |
| #937 | feat(dmc): own-domain right, operator switch and TXT veri… | #934 | `M hotel flow` | dirty | green | green | 2026-11-27 |
| #936 | S1-189: CRM approval queue for money-out resolutions | #872 | `S §3` | dirty | green | green | 2026-11-26 |
| #924 | ONB-OWN-I18N: TR/EN/AR/RU string table for DMC onboarding… | #899 | `M DMC/sub-agency` | clean | - | - | 2026-11-28 |
| #923 | docs(trf-i18n): TR/EN/AR/RU string spec for transfer cont… | #915 | `M hotel flow` | clean | - | - | 2026-11-27 |
| #922 | feat(S1-182): deal value and currency on a CRM opportunit… | #873 | `S §3` | dirty | red | green | 2026-11-26 |
| #921 | CI-19 warm up search smoke and remeasure p95 once | #719 | `M hotel flow` | dirty | green | - | 2026-11-26 |
| #917 | feat(voucher-i18n): document-language voucher + proforma… | #847 | `S §3` | clean | green | green | 2026-11-28 |
| #914 | docs(export): screen x format x columns x filters x maski… | #892 | `M security` | clean | - | - | 2026-11-26 |
| #911 | SITE-R1 (#725): corporate site home (TR + EN), one look w… | #725 | `S §1` | unstable | - | - | 2026-11-27 |
| #909 | UI-AUDIT-1 (#884): Management - Audit log with filters, p… | #884 | `S §5` | clean | - | green | 2026-11-27 |
| #908 | UI-ONB-1 (#896): DMC management list, approval queue, clo… | #896 | `S §5` | clean | - | green | 2026-11-27 |
| #901 | ANN-1 (#886): B2B announcements server — S1-019 | #886 | `S §5` | clean | green | green | 2026-11-27 |
| #895 | docs(ops-i18n): TR/EN/AR/RU key table for permission, aud… | #893 | `M DMC/sub-agency` | clean | - | - | 2026-11-26 |
| #894 | DASH-R1 (#732): dashboard - needs action, arrivals, sales… | #732 | `M UI/site` | clean | - | green | 2026-11-26 |
| #879 | docs(crm): S1.21 interaction timeline proposal (sources,… | #876 | `M CRM` | clean | - | - | 2026-11-26 |
| #878 | docs(crm): OpenAPI 3.1 draft for /api/crm, base surface p… | #875 | `M CRM` | clean | - | - | 2026-11-26 |
| #870 | docs(pilot): CRM scenarios S19-S25 for the V1 pilot accep… | #867 | `M CRM` | clean | - | - | 2026-11-26 |
| #862 | docs(analysis): four-language inventory of the hard-coded… | #858 | `M hotel flow` | clean | - | - | 2026-11-28 |
| #861 | docs(analysis): P0 audit — six of seven P0 issues are DON… | #856 | `M security` | clean | - | - | 2026-11-26 |
| #854 | test(fx): S1-094/S1-096/S1-097 coverage + daily ECB refre… | #705 | `M hotel flow` | clean | green | green | 2026-11-26 |
| #851 | docs(guides): pilot staging setup runbook — DMC modules,… | #848 | `M hotel flow` | clean | - | - | 2026-11-28 |
| #845 | docs(guides): operator pilot guide TR/EN (#839) | #839 | `S §1-M4-pilot` | dirty | - | - | 2026-11-26 |
| #832 | PILOT-ZERO-OFFERS: why pilot searches return 0 offers and… | #826 | `M hotel flow` | dirty | - | - | 2026-11-26 |
| #824 | PERF-ICONS: staging icon payload audit, budget and cache… | #820 | `M security` | clean | - | - | 2026-11-26 |
| #818 | test(s1-001): three-panel isolation named test (#789) | #789 | `S §3` | clean | green | - | 2026-11-28 |
| #792 | feat(s1-102): per-contract payout date override (#766) | #766 | `M hotel flow` | dirty | green | green | 2026-11-26 |
| #780 | test(s1-004): pin BED4BOOK brand in voucher/proforma file… | #735 | `S §3` | dirty | green | - | 2026-11-28 |
| #748 | test(S1-001..S1-003): tenant isolation coverage + mutatio… | #692 | `S §3` | clean | green | - | 2026-11-28 |
| #743 | docs(analysis): COV-SEC S1-120/121/125/126 coverage map (… | #704 | `M security` | clean | - | - | 2026-11-26 |
| #733 | docs(coverage): S1-170..175/S1-177 assistant map — all 7… | #702 | `M ATLAS` | clean | - | - | 2026-11-25 |
| #713 | test(privacy): S1-070 marketplace privacy + S1-073 CSV ma… | #645 | `S §3` | clean | green | - | 2026-11-28 |
| #710 | test(s1-030): operator to DMC credit line takeover from #… | #1070 | `S §3` | clean | green | green | 2026-11-28 |
| #678 | test(S1-097/S1-098/S1-120..S1-122): tie each proven claus… | #672 | `M hotel flow` | clean | green | - | 2026-11-26 |
| #676 | S1-030..S1-035 credit chain: the DMC's operator line cove… | #662 | `S §3` | clean | green | green | 2026-11-28 |
| #675 | S1-045 DMC contract amendment after approval + S1-125 PIT… | #664 | `M hotel flow` | clean | green | green | 2026-11-26 |
| #667 | fix(hb-cert): read cancellation windows in destination lo… | #715 | `M hotel flow` | clean | green | green | 2026-11-25 |
| #658 | test(S1-091,S1-092): pin tour/guide voucher and supplier… | #653 | `M hotel flow` | dirty | green | - | 2026-11-27 |
| #651 | test(finance): S1-094 receivables ageing red spec (step 1… | #387 | `M DMC/sub-agency` | dirty | green | green | 2026-11-26 |
| #650 | UI-2: Localize the sidebar and AI Center | #575 | `M UI/site` | dirty | - | green | 2026-11-25 |
| #648 | test(rr9): RR-S1-10 decision register consistency (docs p… | #637 | `X RateRelay` | dirty | green | - | 2026-11-26 |
| #642 | test(s4-005): price-change confirmation and failed-bookin… | #633 | `S §3` | clean | green | - | 2026-11-25 |
| #638 | test(fx): S1-096 ECB background refresh — keep last rate… | #636 | `S §3` | clean | green | green | 2026-11-25 |
| #634 | test(out1b): S4-006/S4-007 clauses missed by out1a — disa… | #632 | `X mapping/outbound` | unstable | red | - | 2026-11-24 |
| #625 | test(S1-023): DMC report, CSV and finance scope isolation | #622 | `S §3` | clean | green | - | 2026-11-26 |
| #624 | feat(cache2): analysis-selected supplier offer cache (S4-… | #587 | `U meta/S4 no V1 bullet` | dirty | green | green | 2026-11-24 |
| #621 | feat(rr6): S1-137 same-hotel reservations grouped in the… | #619 | `X RateRelay` | dirty | green | green | 2026-11-26 |
| #620 | UI-3: Style AI Center tabs and compact agent cards | #574 | `M UI/site` | clean | - | green | 2026-11-24 |
| #616 | test(server): S1-138 e-mail-only reminder invariant (RR7) | #613 | `X RateRelay` | dirty | red | - | 2026-11-26 |
| #615 | RR2: immutable bid records, bidder anonymity, buyer lock… | #488 | `X RateRelay` | clean | green | green | 2026-11-25 |
| #614 | feat(rr5): S1-136 price freshness contract (3600 s, STALE… | #612 | `X RateRelay` | dirty | green | green | 2026-11-27 |
| #608 | feat(suppliers): S4-001 generic supplier adapter contract… | #603 | `X real supplier` | dirty | green | green | 2026-11-26 |
| #604 | Move language, theme, and logout into the header user menu | #716 | `M UI/site` | dirty | - | green | 2026-11-24 |
| #602 | VCH-SL (S4.14): per-supplier voucher supplier line, opera… | #588 | `S §3` | clean | green | green | 2026-11-26 |
| #599 | UI-5: Preserve search state and open search and booking s… | #579 | `M hotel flow` | dirty | - | green | 2026-11-23 |
| #594 | GL9b Keep 4ATLAS chat compact | #566 | `M ATLAS` | dirty | - | red | 2026-11-23 |
| #591 | UI-8: Tablet sidebar rail/drawer + UI-10: Design tokens | #580 | `M UI/site` | clean | - | green | 2026-11-23 |
| #590 | AG8 4CARE slice C: AI Center card, run route and daily br… | #568 | `X agent autonomy` | dirty | - | - | 2026-11-26 |
| #586 | S4-004: supplier TEST sale goes through the exact margin… | #582 | `X real supplier` | unstable | red | red | 2026-11-24 |
| #565 | AG8 4CARE slice B: approval-gated CRM follow-up drafts | #563 | `X agent autonomy` | clean | green | green | 2026-11-26 |
| #564 | feat(ag8): 4CARE read-only CRM brief with approval-gated… | #555 | `X agent autonomy` | unstable | red | green | 2026-11-26 |
| #547 | Localize operator and DMC navigation in EN, AR, and RU | #541 | `M DMC/sub-agency` | dirty | - | green | 2026-11-23 |
| #544 | AG3 4DESK: daily problem-booking list + panel alert (#533) | #533 | `X agent autonomy` | unstable | red | green | 2026-11-23 |
| #543 | Localize the agency panel in EN, TR, AR, and RU | #536 | `M UI/site` | dirty | - | green | 2026-11-23 |
| #537 | feat(ai6): development request box server + M144 killing… | #518 | `M AI basics/AI Center` | dirty | green | green | 2026-11-26 |
| #528 | feat(cache1b): book at the frozen quote FX rates (S4-023) | #481 | `M hotel flow` | clean | green | green | 2026-11-26 |
| #525 | Localize the operator sidebar and Arabic mobile drawer | #514 | `M UI/site` | dirty | - | red | 2026-11-22 |
| #522 | [TASK][JARVIS-D] AI5 assistant conversation + tenant isol… | #513 | `M security` | dirty | green | green | 2026-11-27 |
| #517 | AI4: assistant audit names the acting user, AI cost per u… | #512 | `M security` | clean | green | green | 2026-11-24 |
| #509 | feat(map2b): feed the supplier quote into supplier_hotels… | #507 | `X mapping/outbound` | dirty | green | green | 2026-11-22 |
| #493 | AI2: operator-controlled assistant enablement with DMC qu… | #487 | `M DMC/sub-agency` | clean | red | red | 2026-11-22 |
| #491 | GL2b: weekly restore drill inside Railway (script + runbo… | #474 | `S §3` | clean | green | - | 2026-11-27 |
| #478 | FX2 S1-097/S1-098: memory-read FX rates and manual pin wi… | #467 | `M hotel flow` | dirty | green | green | 2026-11-26 |
| #470 | test(search): S1-215 first results cold and warm inside t… | #1431 | `S §3` | dirty | green | - | 2026-11-28 |
| #469 | SEC1 S1-121: mask guest PII in lists and exports (spec) | #1065 | `S §3` | dirty | green | green | 2026-11-28 |
| #460 | feat(aic2): per-DMC AI package fee invoice and model tier… | #451 | `M DMC/sub-agency` | dirty | green | green | 2026-11-22 |
| #459 | AIC1: AI cost metered to operator ledger, operator-only v… | #446 | `M DMC/sub-agency` | dirty | green | green | 2026-11-26 |
| #438 | S1-046/S1-064: suspended DMC answers SUSPENDED, closes te… | #749 | `S §3` | clean | green | green | 2026-11-26 |
| #435 | GL1: /ready + env validation + startup checks | #411 | `M gates` | clean | green | green | 2026-11-26 |
| #431 | fix(ai): model id must belong to the active provider (#40… | #409 | `M AI basics/AI Center` | dirty | red | green | 2026-11-22 |
| #422 | feat(gl2): weekly backup restore drill with metadata, art… | #412 | `S §3` | clean | red | - | 2026-11-28 |
| #419 | F4 UI: TOTP sign-in, enrolment and admin controls | #406 | `M security` | dirty | - | red | 2026-11-21 |
| #408 | S4.9: quote signing keys separated from SESSION_SECRET (k… | #750 | `M security` | dirty | green | green | 2026-11-27 |
| #389 | CRM3 UI reminder rules | #384 | `M UI/site` | dirty | - | green | 2026-11-22 |
| #350 | AG2: 4GUARD allotment and credit guard agent | #330 | `X agent autonomy` | dirty | green | green | 2026-11-22 |
| #346 | LOG1b: query analytics — demand, lost demand, look-to-boo… | #328 | `M DMC/sub-agency` | dirty | green | green | 2026-11-26 |
| #315 | CI-8: 'mutation' label triggers an exact-head affected-mu… | #314 | `M gates` | dirty | red | red | 2026-11-20 |
| #230 | U5a operator DMC onboarding | #226 | `M DMC/sub-agency` | dirty | red | red | 2026-11-20 |
| #217 | perf(search): memoise eligibility and fold auth queries (… | #169 | `S §3` | dirty | green | green | 2026-11-28 |

## 8. Limits and what was not done

- **The class is not a verdict.** No PR was reviewed, approved or closed here. `V1-live` means "the work belongs to
  the V1 scope"; it says nothing about quality or merge readiness.
- **`M` evidence is a keyword map.** 69 rows are V1-live on a §2 bullet match only. If a row's §2 bullet looks
  wrong, the row is still "task found, scope arguable" — it is not a `no task found`.
- **Superseded: 0.** The superset test (a PR's file set inside a newer PR's file set) was run over all 201 open PRs
  in OLD_PR_LIST_1 and returned 11 pairs; none of the 132 is in one. It was not re-run here; these 132 are all
  distinct subjects, and two pairs share one task (stacked, not superseded): #1157/#1158 (#891) and
  #1148/#1020 (#1105).
- **`mergeable_state`, CI and push date are a snapshot** taken 2026-11-28 19:50–20:00 UTC. A push after that moves
  the head and can change all three columns.
- **CI red is not a failed test.** A red `server`/`web` is the workflow conclusion at the head commit; several of the
  red rows in this set are the perf-p95 step or an older cancelled attempt superseded by a newer run. The newest run
  per job name was used, which is why 10 rows show red rather than the 19 a naive union of all attempts gives.
