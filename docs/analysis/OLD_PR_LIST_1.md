# OLD PR LIST 1 - open PRs created on or before 26 Nov 2026

Task: #1502. Lane: SERHAT (docs/analysis only). Measured 2026-11-28 19:24 UTC at repo base `1e7b75b4`.
Sources: `pulls?state=open` (paginated, 345 rows) -> 201 non-draft PRs created on or before 2026-11-26; `pulls/<n>` per PR; `pulls/<n>/files`; `#1196` sections 1, 2, 3, 5 and 5b. REST only.

**Nothing here is closed or decided.** No verdict was given and no PR was touched. The tech lead turns this table into one close list for the owner.

## Summary

| class | rows |
|---|---|
| V1-live (in #1196 section 3, or its task is in section 1 / 5) | 40 |
| superseded by another open PR (its files are a subset of that PR) | 11 |
| duplicate (identical file set to another open PR) | 0 |
| outside V1 (parked area, absent from #1196 section 2) | 18 |
| unclear (no proof either way; reason per row) | 132 |
| **total** | **201** |

Shape facts the close list needs:

- **143 of 201 PRs name no task issue** in the body (`Task:` / `Closes:` / `Fixes:` / `Refs:`), so section-1 membership cannot be proven from the PR alone. Those rows are `unclear` unless section 3 names the PR; the fix is one line in the PR body, not a guess here.
- 45 of the 201 are this lane's docs PRs (branch `docs/*` or `analysis/*`); section 3 lists the ones that are in a docs batch.
- 2 PRs (#807, #959) report 100 changed files, the REST cap, so the superset test is skipped for them and they are `unclear` by rule.

Operating note on the 11 superseded rows, measured 2026-11-28 19:27 UTC: **4 of their 10 carrying PRs are `dirty`** - #624 (carries #339), #560 (carries #490), #503 (carries #500), #506 (carries #504). Closing the older PR is still correct content-wise, but the surviving branch needs a base merge first, or the pair just moves the same work into a dirty PR. The other six carrying PRs (#710, #908, #615, #591, #1120, #894) are `clean`.

## Classes used (as defined by the task)

- **V1-live** - the PR number appears in `#1196` section 3, or its linked task issue appears in section 1 (calendar), section 5 (must-not-skip) or section 5b.
- **superseded by #n** - every file of this PR also appears in open PR #n, and #n has strictly more files. Proof = the file counts and whether #n is in section 3.
- **duplicate of #n** - two open PRs carry the identical file set.
- **outside V1** - the title or branch names an area that `#1196` section 2 does not list in V1 scope; the quoted section-2 reason is in the row.
- **unclear** - none of the above proofs hold. The row says what was checked. A row is never guessed into a class.

## The table

`pushed` is the last push on the branch (the list endpoint `pushed_at`), not the PR creation date. `state` is `mergeable_state` at read time.

| # | title | task | created | pushed | state | files | in section 3 | class | proof |
|---|---|---|---|---|---|---|---|---|---|
| #1171 | docs: SEO-1 corporate site search visibility (#767) | - | 2026-11-26 | 2026-11-26 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #1170 | docs(analysis): map PRs whose only red is the search p95 perf st | #1168 | 2026-11-26 | 2026-11-26 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #1169 | docs(m1): PR triage 3 — every open non-draft PR by single blocke | #1167 | 2026-11-26 | 2026-11-26 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #1166 | docs(m2): M2 status re-measured at a924b722 (#1164) | - | 2026-11-26 | 2026-11-26 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #1165 | docs(otp): audit the otp.* strings of PR #1158 against OTP-I18N  | - | 2026-11-26 | 2026-11-26 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #1161 | docs(analysis): PILOT-MARKUP — pilot scenarios S199-S210 for age | - | 2026-11-26 | 2026-11-26 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #1160 | docs(analysis): ATLAS-FILE-I18N — TR/EN/AR/RU strings for the AT | - | 2026-11-26 | 2026-11-26 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #1159 | docs(analysis): ATLAS-AUTO-I18N — TR/EN/AR/RU strings for the AT | - | 2026-11-26 | 2026-11-27 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #1158 | UI-OTP-1 minimum (#891): 2FA login second step and enrolment for | - | 2026-11-26 | 2026-11-27 | dirty | 13 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #1157 | UI-OTP-1 (#891): login second step and security method | - | 2026-11-26 | 2026-11-27 | unstable | 16 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #1151 | docs(analysis): one-time mandatory 2FA trial runbook for staging | - | 2026-11-26 | 2026-11-26 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #1150 | docs(analysis): 24 worked cases for agency customer markup and n | - | 2026-11-26 | 2026-11-26 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #1149 | docs(analysis): TR/EN/AR/RU string handles for customer markup a | - | 2026-11-26 | 2026-11-26 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #1148 | feat(trf): job read, fleet edit and greeter clash (S1-263, S1-26 | - | 2026-11-26 | 2026-11-27 | dirty | 5 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #1142 | UI-ATLAS-EXPORT (#1122): ATLAS file download card | - | 2026-11-26 | 2026-11-27 | unstable | 10 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #1141 | docs(analysis): development request box cases (#1135) | #1135 | 2026-11-26 | 2026-11-26 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #1140 | UI-FIN-ANN (#887): account statement and announcements | - | 2026-11-26 | 2026-11-27 | unstable | 20 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #1139 | docs(analysis): ATLAS report-file export cases (#1136) | #1136 | 2026-11-26 | 2026-11-26 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #1138 | docs(analysis): ATLAS auto-actions case table for S2 A3a (#1134) | #1134 | 2026-11-26 | 2026-11-26 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #1133 | UI-PERM-1 (#883): users and permissions, menu by department | - | 2026-11-26 | 2026-11-27 | unstable | 17 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #1128 | fix(trf): transfer module scope fails closed (S1.3, S1.27 — #111 | - | 2026-11-26 | 2026-11-28 | clean | 5 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #1120 | docs(spec): ATLAS — reports as PDF / Excel (S1-118/119), find-an | - | 2026-11-26 | 2026-11-27 | clean | 3 | yes | V1-live | #1120 is in #1196 section 3 |
| #1116 | UI-TRF-2 (#906): transfer operations panel | - | 2026-11-26 | 2026-11-27 | clean | 17 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #1093 | FIN-STMT-1: account statement with ledger movements, PDF and CSV | - | 2026-11-26 | 2026-11-27 | clean | 4 | yes | V1-live | #1093 is in #1196 section 3 |
| #1059 | UI-TRF-1 (#905): transfer loading, search, booking, flight info | - | 2026-11-26 | 2026-11-27 | clean | 19 | yes | V1-live | #1059 is in #1196 section 3 |
| #1058 | fix(trf-fx): report unavailable currencies instead of dropping t | - | 2026-11-26 | 2026-11-28 | clean | 14 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #1046 | OPS-DEPT-2: department gate on every remaining operator route (S | #995 | 2026-11-26 | 2026-11-28 | clean | 16 | yes | V1-live | #1046 is in #1196 section 3 |
| #1020 | fix(trf-ops): #943 review fixes — crew role, inactive resources, | - | 2026-11-26 | 2026-11-27 | dirty | 97 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #1019 | TRF-CANCEL-1: cancel a sold transfer, reverse the shared journal | - | 2026-11-26 | 2026-11-28 | clean | 16 | yes | V1-live | #1019 is in #1196 section 3 |
| #1012 | Department monitors 2: operations + commercial counts that open  | - | 2026-11-26 | 2026-11-26 | dirty | 7 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #1011 | feat(trf-ops): job lookup by booking, region list, missing-fligh | #1006 | 2026-11-26 | 2026-11-28 | clean | 4 | no | outside V1 | section 2 lists transfer (S1.27) and tours (S1.29); flight sales are not in V1 |
| #1001 | fix(s1-190): seed crm in the DMC role template so CRM is reachab | - | 2026-11-26 | 2026-11-28 | clean | 4 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #999 | Department monitors: reservations + finance counts that open the | #986 | 2026-11-26 | 2026-11-28 | clean | 7 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #985 | Operator department membership and per-user permission overrides | - | 2026-11-26 | 2026-11-28 | dirty | 26 | yes | V1-live | #985 is in #1196 section 3 |
| #974 | docs(pilot): PILOT-BOOK search/booking/voucher/cancel scenarios  | - | 2026-11-26 | 2026-11-27 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #973 | docs(pilot): CRM2 customer-360 and booking-case pilot scenarios  | - | 2026-11-26 | 2026-11-27 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #972 | docs(v1-trace): V1 spec ID traceability table (#966) | #966 | 2026-11-26 | 2026-11-27 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #970 | HOTEL-INV-CHECK: where stayRestriction() is applied, stop-sale a | - | 2026-11-26 | 2026-11-27 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #964 | PILOT-CONTRACT: own-contract loading pilot scenarios S83-S94 (ho | - | 2026-11-26 | 2026-11-27 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #963 | PILOT-PERM: permission template pilot scenarios S73-S82 (S1.2b,  | - | 2026-11-26 | 2026-11-27 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #962 | PILOT-ONB: DMC / sub-agency onboarding pilot scenarios S61-S72 ( | - | 2026-11-26 | 2026-11-28 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #959 | UI-CRM-2 (#944): customer 360 on the account, booking cases, sup | - | 2026-11-26 | 2026-11-28 | clean | 169 | yes | V1-live | #959 is in #1196 section 3 |
| #958 | PILOT-FIN: finance pilot scenarios S48-S60 (S1.9, S1.11, S1-019, | - | 2026-11-26 | 2026-11-27 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #955 | docs(pilot): S40-S47 ownership and open-for-sale pilot scenarios | - | 2026-11-26 | 2026-11-27 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #954 | CI-22: Warm up search before measuring perf smoke p95 | #942 | 2026-11-26 | 2026-11-26 | dirty | 4 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #953 | docs(i18n): TR/EN/AR/RU strings for customer 360, booking cases  | - | 2026-11-26 | 2026-11-27 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #949 | docs(pilot): 2FA / e-mail OTP / 72 h trusted-device pilot scenar | - | 2026-11-26 | 2026-11-27 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #947 | docs(guides): DMC own-domain guide for operator and DMC, S1-048  | - | 2026-11-26 | 2026-11-27 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #946 | Language check: no mixed-language text on 24 screens in 4 langua | - | 2026-11-26 | 2026-11-27 | clean | 15 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #945 | docs(pilot): transfer pilot scenarios S26-S32 for transfer sale  | - | 2026-11-26 | 2026-11-28 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #941 | CI-21: Enforce zero skipped tests in server and web CI | #916 | 2026-11-26 | 2026-11-26 | dirty | 5 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #939 | docs(i18n): TR/EN/AR/RU strings for OTP login step, 2FA settings | - | 2026-11-26 | 2026-11-27 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #937 | feat(dmc): own-domain right, operator switch and TXT verificatio | #934 | 2026-11-26 | 2026-11-27 | dirty | 9 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #936 | S1-189: CRM approval queue for money-out resolutions | #872 | 2026-11-26 | 2026-11-26 | dirty | 9 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #933 | feat(trf-sale-1): V1 transfer sale on the shared booking ledger  | - | 2026-11-26 | 2026-11-28 | clean | 26 | yes | V1-live | #933 is in #1196 section 3 |
| #932 | feat(S1-128/S1-129): 2FA for every role + 72 h trusted device | - | 2026-11-26 | 2026-11-28 | clean | 12 | yes | V1-live | #932 is in #1196 section 3 |
| #928 | feat(S1.12): e-mail OTP as a second 2FA method (S1-127/S1-128) ( | #890 | 2026-11-26 | 2026-11-28 | clean | 11 | yes | V1-live | #928 is in #1196 section 3 |
| #926 | test+feat(crm): customer 360 turnover, look-to-book and drop ale | #689 | 2026-11-26 | 2026-11-28 | dirty | 6 | yes | V1-live | #926 is in #1196 section 3 |
| #924 | ONB-OWN-I18N: TR/EN/AR/RU string table for DMC onboarding and ow | - | 2026-11-26 | 2026-11-28 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #923 | docs(trf-i18n): TR/EN/AR/RU string spec for transfer contract, s | - | 2026-11-26 | 2026-11-27 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #922 | feat(S1-182): deal value and currency on a CRM opportunity (#873 | #873 | 2026-11-26 | 2026-11-26 | dirty | 6 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #921 | CI-19 warm up search smoke and remeasure p95 once | #719 | 2026-11-26 | 2026-11-26 | dirty | 4 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #917 | feat(voucher-i18n): document-language voucher + proforma fixed t | #847 | 2026-11-26 | 2026-11-28 | clean | 5 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #914 | docs(export): screen x format x columns x filters x masking matr | - | 2026-11-26 | 2026-11-26 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #913 | feat(finance): collections and pay-outs post to the ledger (FIN- | #880 | 2026-11-26 | 2026-11-28 | clean | 13 | yes | V1-live | #913 is in #1196 section 3 |
| #911 | SITE-R1 (#725): corporate site home (TR + EN), one look with the | - | 2026-11-26 | 2026-11-27 | unstable | 99 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #910 | CRM-HISTORY-SETTINGS: S1-184 reminder history + S1-183 DMC own s | - | 2026-11-26 | 2026-11-28 | clean | 4 | yes | V1-live | #910 is in #1196 section 3 |
| #909 | UI-AUDIT-1 (#884): Management - Audit log with filters, paging,  | - | 2026-11-26 | 2026-11-27 | clean | 14 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #908 | UI-ONB-1 (#896): DMC management list, approval queue, closed-pan | - | 2026-11-26 | 2026-11-27 | clean | 19 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #907 | test(sec): tenant isolation for agency, user, mail and inbound-w | - | 2026-11-26 | 2026-11-27 | clean | 1 | yes | V1-live | #907 is in #1196 section 3 |
| #902 | feat(agency): operator sets a DMC package and contract services  | #855 | 2026-11-26 | 2026-11-28 | clean | 5 | yes | V1-live | #902 is in #1196 section 3 |
| #901 | ANN-1 (#886): B2B announcements server — S1-019 | #886 | 2026-11-26 | 2026-11-27 | clean | 8 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #895 | docs(ops-i18n): TR/EN/AR/RU key table for permission, audit, fin | - | 2026-11-26 | 2026-11-26 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #894 | DASH-R1 (#732): dashboard - needs action, arrivals, sales vs pre | - | 2026-11-26 | 2026-11-26 | clean | 33 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #879 | docs(crm): S1.21 interaction timeline proposal (sources, behavio | - | 2026-11-25 | 2026-11-26 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #878 | docs(crm): OpenAPI 3.1 draft for /api/crm, base surface plus pro | #875 | 2026-11-25 | 2026-11-26 | clean | 2 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #877 | STAGING-FIX-1 (#830): Finance 390px, ATLAS safe markdown, operat | - | 2026-11-25 | 2026-11-26 | clean | 15 | no | superseded by #894 | all 15 files also in #894 (not in section 3) |
| #871 | CRM-UI-1 (#859): Commercial -> CRM pipeline, reminder rules, cus | - | 2026-11-25 | 2026-11-27 | clean | 16 | yes | V1-live | #871 is in #1196 section 3 |
| #870 | docs(pilot): CRM scenarios S19-S25 for the V1 pilot acceptance s | #867 | 2026-11-25 | 2026-11-26 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #862 | docs(analysis): four-language inventory of the hard-coded string | - | 2026-11-25 | 2026-11-28 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #861 | docs(analysis): P0 audit — six of seven P0 issues are DONE at ba | - | 2026-11-25 | 2026-11-26 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #854 | test(fx): S1-094/S1-096/S1-097 coverage + daily ECB refresh work | - | 2026-11-25 | 2026-11-26 | clean | 25 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #851 | docs(guides): pilot staging setup runbook — DMC modules, FX, con | - | 2026-11-25 | 2026-11-28 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #846 | feat(search): machine-readable result state (ok/no_offer/partial | #796 | 2026-11-25 | 2026-11-28 | dirty | 8 | yes | V1-live | #846 is in #1196 section 3 |
| #845 | docs(guides): operator pilot guide TR/EN (#839) | - | 2026-11-25 | 2026-11-26 | dirty | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #836 | test(sec-sweep-a): tenant 404 sweep for admin hotel catalog rout | - | 2026-11-25 | 2026-11-28 | clean | 1 | yes | V1-live | #836 is in #1196 section 3 |
| #832 | PILOT-ZERO-OFFERS: why pilot searches return 0 offers and the DM | - | 2026-11-25 | 2026-11-26 | dirty | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #831 | feat(search): one stay limit — 21 nights default, contract excep | #801 | 2026-11-25 | 2026-11-28 | clean | 8 | yes | V1-live | #831 is in #1196 section 3 |
| #824 | PERF-ICONS: staging icon payload audit, budget and cache rule (# | - | 2026-11-25 | 2026-11-26 | clean | 2 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #818 | test(s1-001): three-panel isolation named test (#789) | #789 | 2026-11-25 | 2026-11-28 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #815 | test(sec-sweep-b): tenant 404 sweep for booking, voucher and pro | - | 2026-11-25 | 2026-11-28 | clean | 1 | yes | V1-live | #815 is in #1196 section 3 |
| #807 | UI-R4 (#723): AI Center tabs, compact agent cards, labelled sett | - | 2026-11-25 | 2026-11-27 | clean | 105 | yes | V1-live | #807 is in #1196 section 3 |
| #797 | docs(spec): S1.12 guest data retention default 48 months (owner  | - | 2026-11-25 | 2026-11-28 | clean | 1 | no | superseded by #1120 | all 1 files also in #1120 (in section 3) |
| #793 | test(SEC-SWEEP-C): tenant 404 sweep for contract, import and cur | #787 | 2026-11-25 | 2026-11-28 | clean | 2 | yes | V1-live | #793 is in #1196 section 3 |
| #792 | feat(s1-102): per-contract payout date override (#766) | #766 | 2026-11-25 | 2026-11-26 | dirty | 8 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #780 | test(s1-004): pin BED4BOOK brand in voucher/proforma file metada | - | 2026-11-25 | 2026-11-28 | dirty | 5 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #774 | feat(dashboard): role-scoped GET /api/dashboard/summary (DASH-1  | - | 2026-11-25 | 2026-11-28 | clean | 4 | yes | V1-live | #774 is in #1196 section 3 |
| #772 | PAYSCHED-1 (#765): S1-102 DMC payment schedule read endpoint | - | 2026-11-25 | 2026-11-28 | dirty | 4 | yes | V1-live | #772 is in #1196 section 3 |
| #758 | docs(agents): Claude puts a Graphify code map in every task; wor | - | 2026-11-25 | 2026-11-26 | clean | 1 | yes | V1-live | #758 is in #1196 section 3 |
| #748 | test(S1-001..S1-003): tenant isolation coverage + mutations M207 | #692 | 2026-11-25 | 2026-11-28 | clean | 5 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #743 | docs(analysis): COV-SEC S1-120/121/125/126 coverage map (#704) | #704 | 2026-11-25 | 2026-11-26 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #740 | docs(spec-ai-auto): A5-A9 department agent autonomy addendum + S | - | 2026-11-25 | 2026-11-25 | clean | 2 | no | outside V1 | section 2: "S2 A3 goes with A5-A9 after V1" |
| #733 | docs(coverage): S1-170..175/S1-177 assistant map — all 7 clauses | - | 2026-11-25 | 2026-11-25 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #713 | test(privacy): S1-070 marketplace privacy + S1-073 CSV masking g | - | 2026-11-25 | 2026-11-28 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #710 | test(s1-030): operator to DMC credit line takeover from #233 + t | - | 2026-11-25 | 2026-11-28 | clean | 9 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #707 | test(S1-161..163): server pax-room placement rule for flight+hot | - | 2026-11-25 | 2026-11-27 | clean | 9 | no | outside V1 | section 2 lists transfer (S1.27) and tours (S1.29); flight sales are not in V1 |
| #700 | test(map-cov): S4-003 / S4-013 coverage map and S4-003 id tags ( | #683 | 2026-11-25 | 2026-11-25 | clean | 2 | no | outside V1 | section 2 has no supplier mapping item (only "contract + rate loading") |
| #698 | test(crm): pin S1-185/S1-187 case gaps with mutants M116-M119 | #694 | 2026-11-25 | 2026-11-28 | clean | 6 | yes | V1-live | #698 is in #1196 section 3 |
| #690 | S1-204..S1-206: MA2 owner loss warning, critical threshold alert | #680 | 2026-11-25 | 2026-11-28 | clean | 8 | yes | V1-live | #690 is in #1196 section 3 |
| #686 | S1-191..S1-193: AI panel record context, tenant scope, approval- | #663 | 2026-11-25 | 2026-11-28 | clean | 8 | yes | V1-live | #686 is in #1196 section 3 |
| #678 | test(S1-097/S1-098/S1-120..S1-122): tie each proven clause to it | #672 | 2026-11-25 | 2026-11-26 | clean | 8 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #676 | S1-030..S1-035 credit chain: the DMC's operator line covers its  | #662 | 2026-11-25 | 2026-11-28 | clean | 11 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #675 | S1-045 DMC contract amendment after approval + S1-125 PITR gate | - | 2026-11-25 | 2026-11-26 | clean | 7 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #671 | feat(crm5): surveys, scores and low-score alerts (S1-188 #381) | - | 2026-11-25 | 2026-11-28 | dirty | 11 | yes | V1-live | #671 is in #1196 section 3 |
| #669 | test: pin S1-093 net-fare Flight and S1-103 commercial-rate ledg | - | 2026-11-25 | 2026-11-25 | clean | 1 | no | outside V1 | section 2 lists transfer (S1.27) and tours (S1.29); flight sales are not in V1 |
| #667 | fix(hb-cert): read cancellation windows in destination local tim | - | 2026-11-25 | 2026-11-25 | clean | 6 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #660 | S1-194/S1-195: AI panel answer sources + today's EUR cost | - | 2026-11-24 | 2026-11-28 | clean | 12 | yes | V1-live | #660 is in #1196 section 3 |
| #658 | test(S1-091,S1-092): pin tour/guide voucher and supplier e-mail  | - | 2026-11-24 | 2026-11-27 | dirty | 5 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #657 | test(s1-090/s1-095): transfer+flight times and per-country HR pa | - | 2026-11-24 | 2026-11-26 | clean | 10 | no | outside V1 | section 2 lists transfer (S1.27) and tours (S1.29); flight sales are not in V1 |
| #651 | test(finance): S1-094 receivables ageing red spec (step 1 of #38 | - | 2026-11-24 | 2026-11-26 | dirty | 8 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #650 | UI-2: Localize the sidebar and AI Center | - | 2026-11-24 | 2026-11-25 | dirty | 23 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #648 | test(rr9): RR-S1-10 decision register consistency (docs parity,  | - | 2026-11-24 | 2026-11-26 | dirty | 4 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #642 | test(s4-005): price-change confirmation and failed-booking relea | - | 2026-11-24 | 2026-11-25 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #641 | feat(hb-cert): schedule the Hotelbeds content sync weekly (G-05, | - | 2026-11-24 | 2026-11-24 | clean | 3 | no | outside V1 | section 2 has no real supplier integration item |
| #638 | test(fx): S1-096 ECB background refresh — keep last rate on sour | - | 2026-11-24 | 2026-11-25 | clean | 3 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #634 | test(out1b): S4-006/S4-007 clauses missed by out1a — disabled cu | #632 | 2026-11-24 | 2026-11-24 | unstable | 3 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #631 | feat(rr8): buyer continuity guard for rebooking (S1-134 / RR-S1- | #626 | 2026-11-24 | 2026-11-27 | dirty | 5 | no | outside V1 | section 2 has no rebooking / RateRelay item |
| #625 | test(S1-023): DMC report, CSV and finance scope isolation | #622 | 2026-11-24 | 2026-11-26 | clean | 1 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #624 | feat(cache2): analysis-selected supplier offer cache (S4-021) | - | 2026-11-24 | 2026-11-24 | dirty | 17 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #621 | feat(rr6): S1-137 same-hotel reservations grouped in the buyer l | - | 2026-11-24 | 2026-11-26 | dirty | 4 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #620 | UI-3: Style AI Center tabs and compact agent cards | - | 2026-11-24 | 2026-11-24 | clean | 21 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #617 | fix(hotelbeds): allowlist the sandbox hosts, refuse every other  | - | 2026-11-24 | 2026-11-24 | unstable | 4 | no | outside V1 | section 2 has no real supplier integration item |
| #616 | test(server): S1-138 e-mail-only reminder invariant (RR7) | - | 2026-11-24 | 2026-11-26 | dirty | 4 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #615 | RR2: immutable bid records, bidder anonymity, buyer lock (#488) | - | 2026-11-24 | 2026-11-25 | clean | 12 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #614 | feat(rr5): S1-136 price freshness contract (3600 s, STALE_SNAPSH | #612 | 2026-11-24 | 2026-11-27 | dirty | 4 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #611 | feat(rr4): RR-S1-08 benchmark gate pure core + M154 | #606 | 2026-11-24 | 2026-11-26 | dirty | 5 | no | outside V1 | section 2 has no HR / benchmark item (the HR menu row is a shell) |
| #608 | feat(suppliers): S4-001 generic supplier adapter contract + TEST | - | 2026-11-24 | 2026-11-26 | dirty | 6 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #605 | feat(rr3): S1-133 rebooking revenue share pure core (operator 10 | - | 2026-11-24 | 2026-11-27 | clean | 4 | no | outside V1 | section 2 has no rebooking / RateRelay item |
| #604 | Move language, theme, and logout into the header user menu | - | 2026-11-23 | 2026-11-24 | dirty | 25 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #602 | VCH-SL (S4.14): per-supplier voucher supplier line, operator-onl | - | 2026-11-23 | 2026-11-26 | clean | 6 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #599 | UI-5: Preserve search state and open search and booking screens  | #579 | 2026-11-23 | 2026-11-23 | dirty | 4 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #597 | UI-10: Design tokens (spacing, radius, type scale, colours as CS | - | 2026-11-23 | 2026-11-23 | unstable | 2 | no | superseded by #591 | all 2 files also in #591 (not in section 3) |
| #596 | UI-8: Tablet sidebar rail/drawer (1024px breakpoint) | - | 2026-11-23 | 2026-11-23 | clean | 2 | no | superseded by #591 | all 2 files also in #591 (not in section 3) |
| #595 | docs(hb-cert): Hotelbeds certification checklist (#499 step 1) | - | 2026-11-23 | 2026-11-24 | clean | 2 | no | outside V1 | section 2 has no real supplier integration item |
| #594 | GL9b Keep 4ATLAS chat compact | #566 | 2026-11-23 | 2026-11-23 | dirty | 6 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #591 | UI-8: Tablet sidebar rail/drawer + UI-10: Design tokens | - | 2026-11-23 | 2026-11-23 | clean | 4 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #590 | AG8 4CARE slice C: AI Center card, run route and daily brief (#5 | #568 | 2026-11-23 | 2026-11-26 | dirty | 38 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #586 | S4-004: supplier TEST sale goes through the exact margin chain ( | #582 | 2026-11-23 | 2026-11-24 | unstable | 4 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #565 | AG8 4CARE slice B: approval-gated CRM follow-up drafts | - | 2026-11-23 | 2026-11-26 | clean | 7 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #564 | feat(ag8): 4CARE read-only CRM brief with approval-gated proposa | - | 2026-11-23 | 2026-11-26 | unstable | 4 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #560 | AI3: assistant record changes need user approval; loss-making is | - | 2026-11-23 | 2026-11-24 | dirty | 24 | yes | V1-live | #560 is in #1196 section 3 |
| #551 | FL1a flight contracts: schema 128, admin form route, owner and p | #545 | 2026-11-23 | 2026-11-23 | dirty | 7 | no | outside V1 | section 2 lists transfer (S1.27) and tours (S1.29); flight sales are not in V1 |
| #547 | Localize operator and DMC navigation in EN, AR, and RU | - | 2026-11-23 | 2026-11-23 | dirty | 22 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #544 | AG3 4DESK: daily problem-booking list + panel alert (#533) | - | 2026-11-23 | 2026-11-23 | unstable | 4 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #543 | Localize the agency panel in EN, TR, AR, and RU | #536 | 2026-11-23 | 2026-11-23 | dirty | 8 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #539 | HB-GRANT: operator opens Hotelbeds to chosen DMCs and sub-agenci | - | 2026-11-23 | 2026-11-24 | dirty | 11 | no | outside V1 | section 2 has no real supplier integration item |
| #537 | feat(ai6): development request box server + M144 killing test (S | - | 2026-11-23 | 2026-11-26 | dirty | 7 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #528 | feat(cache1b): book at the frozen quote FX rates (S4-023) | - | 2026-11-23 | 2026-11-26 | clean | 8 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #525 | Localize the operator sidebar and Arabic mobile drawer | #514 | 2026-11-22 | 2026-11-22 | dirty | 13 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #522 | [TASK][JARVIS-D] AI5 assistant conversation + tenant isolation ( | - | 2026-11-22 | 2026-11-27 | dirty | 14 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #517 | AI4: assistant audit names the acting user, AI cost per user (S1 | - | 2026-11-22 | 2026-11-24 | clean | 9 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #510 | docs(qa): #321 operator sidebar + Hotelbeds test visibility evid | - | 2026-11-22 | 2026-11-22 | clean | 19 | no | outside V1 | section 2 has no real supplier integration item |
| #509 | feat(map2b): feed the supplier quote into supplier_hotels (S4-01 | - | 2026-11-22 | 2026-11-22 | dirty | 20 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #506 | test(map3): red specs for customer-side mapping check (S4-016) | - | 2026-11-22 | 2026-11-23 | dirty | 14 | no | outside V1 | section 2 has no supplier mapping item (only "contract + rate loading") |
| #504 | OUT2: idempotent outbound API booking with credit-approval chain | - | 2026-11-22 | 2026-11-23 | dirty | 11 | no | superseded by #506 | all 11 files also in #506 (not in section 3) |
| #503 | feat(map2): suspicious-match alerts and freeze crisis flow (S4-0 | - | 2026-11-22 | 2026-11-26 | dirty | 20 | no | outside V1 | section 2 has no supplier mapping item (only "contract + rate loading") |
| #500 | feat(map1): supplier hotel mapping engine with sale gate and dai | - | 2026-11-22 | 2026-11-26 | dirty | 14 | no | superseded by #503 | all 14 files also in #503 (not in section 3) |
| #497 | feat(out1a): outbound API v1 — API keys, per-key rate limit, pro | #482 | 2026-11-22 | 2026-11-22 | dirty | 9 | no | outside V1 | section 2 has no public/outbound API item |
| #493 | AI2: operator-controlled assistant enablement with DMC quota and | - | 2026-11-22 | 2026-11-22 | clean | 14 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #492 | feat(crm4b): complaint mail -> booking case with triage and idem | - | 2026-11-22 | 2026-11-28 | dirty | 11 | yes | V1-live | #492 is in #1196 section 3 |
| #491 | GL2b: weekly restore drill inside Railway (script + runbook) | - | 2026-11-22 | 2026-11-27 | clean | 10 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #490 | AI1: assistant acts only within the user's permission and scope  | - | 2026-11-22 | 2026-11-22 | clean | 4 | no | superseded by #560 | all 4 files also in #560 (in section 3) |
| #485 | MA1: approval-only agent actions and one conversation record per | - | 2026-11-22 | 2026-11-28 | clean | 8 | yes | V1-live | #485 is in #1196 section 3 |
| #478 | FX2 S1-097/S1-098: memory-read FX rates and manual pin with expi | - | 2026-11-22 | 2026-11-26 | dirty | 6 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #477 | RR1: pure RateRelay bid rules (USD 10 advantage, equal bids reje | - | 2026-11-22 | 2026-11-22 | clean | 2 | no | superseded by #615 | all 2 files also in #615 (not in section 3) |
| #470 | test(search): S1-215 first results cold and warm inside the S1.2 | - | 2026-11-22 | 2026-11-28 | dirty | 2 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #469 | SEC1 S1-121: mask guest PII in lists and exports (spec) | #466 | 2026-11-22 | 2026-11-28 | dirty | 7 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #465 | feat(crm4a): booking cases — stage flow, SLA escalation, identit | - | 2026-11-22 | 2026-11-28 | clean | 7 | yes | V1-live | #465 is in #1196 section 3 |
| #460 | feat(aic2): per-DMC AI package fee invoice and model tier cap —  | - | 2026-11-22 | 2026-11-22 | dirty | 10 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #459 | AIC1: AI cost metered to operator ledger, operator-only visibili | - | 2026-11-22 | 2026-11-26 | dirty | 3 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #447 | S1-210 residence country: stored apart from nationality, pricing | - | 2026-11-22 | 2026-11-27 | clean | 7 | yes | V1-live | #447 is in #1196 section 3 |
| #444 | feat(S1-212): check-in 15:00 and previous-night exception | - | 2026-11-22 | 2026-11-27 | clean | 5 | yes | V1-live | #444 is in #1196 section 3 |
| #438 | S1-046/S1-064: suspended DMC answers SUSPENDED, closes tenant ho | - | 2026-11-22 | 2026-11-26 | clean | 9 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #436 | PRIV1: guest data retention + irreversible anonymisation (S1-120 | #433 | 2026-11-22 | 2026-11-28 | clean | 10 | yes | V1-live | #436 is in #1196 section 3 |
| #435 | GL1: /ready + env validation + startup checks | #411 | 2026-11-22 | 2026-11-26 | clean | 5 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #431 | fix(ai): model id must belong to the active provider (#409) | #409 | 2026-11-22 | 2026-11-22 | dirty | 5 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #423 | test(gl3): 100 concurrent bookings vs 5 allotments — oversell pr | - | 2026-11-22 | 2026-11-28 | clean | 1 | yes | V1-live | #423 is in #1196 section 3 |
| #422 | feat(gl2): weekly backup restore drill with metadata, artifact a | #412 | 2026-11-22 | 2026-11-28 | clean | 6 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #419 | F4 UI: TOTP sign-in, enrolment and admin controls | - | 2026-11-21 | 2026-11-21 | dirty | 9 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #408 | S4.9: quote signing keys separated from SESSION_SECRET (kid rota | #240 | 2026-11-21 | 2026-11-27 | dirty | 8 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #404 | Add DMC onboarding UI for platform operators | - | 2026-11-21 | 2026-11-21 | dirty | 4 | no | superseded by #908 | all 4 files also in #908 (not in section 3) |
| #389 | CRM3 UI reminder rules | #384 | 2026-11-21 | 2026-11-22 | dirty | 10 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #369 | feat(tr2a): transfer contract schema 098 and pure validator/plan | - | 2026-11-21 | 2026-11-28 | clean | 16 | yes | V1-live | #369 is in #1196 section 3 |
| #350 | AG2: 4GUARD allotment and credit guard agent | - | 2026-11-21 | 2026-11-22 | dirty | 8 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #349 | LOC1: location lookup API for search autocomplete | - | 2026-11-21 | 2026-11-28 | clean | 3 | yes | V1-live | #349 is in #1196 section 3 |
| #346 | LOG1b: query analytics — demand, lost demand, look-to-book (S4-0 | - | 2026-11-20 | 2026-11-26 | dirty | 6 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #339 | feat(s4-7): supplier call log + performance report + late-call a | - | 2026-11-20 | 2026-11-21 | dirty | 8 | no | superseded by #624 | all 8 files also in #624 (not in section 3) |
| #315 | CI-8: 'mutation' label triggers an exact-head affected-mutation  | #314 | 2026-11-20 | 2026-11-20 | dirty | 5 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #233 | C2b — operator sets DMC credit limit, currency, due days (S1-030 | - | 2026-11-20 | 2026-11-28 | clean | 7 | no | superseded by #710 | all 7 files also in #710 (not in section 3) |
| #230 | U5a operator DMC onboarding | - | 2026-11-20 | 2026-11-20 | dirty | 9 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |
| #217 | perf(search): memoise eligibility and fold auth queries (SEARCH- | #169 | 2026-11-20 | 2026-11-28 | dirty | 16 | no | unclear | no section-3 hit, no task in section 1/5, no superset, no parked keyword |

## What this table does not say

- It does not say a PR is worthless. `unclear` means "no proof in the sources the task allows", not "close it".
- It does not read code, tests or CI. `state` moves between reads; `dirty` can clear or appear with no commit.
- **A superseded row is a pair, not a single close.** Where the carrying PR is *not* in section 3, the two PRs need one owner decision together; closing the older one alone can drop a branch nothing else carries. The row says which case it is.
- It does not open, close, relabel or merge anything. Branch: `docs/old-pr-list-1`.
