# M1 PR triage #6 - every open PR at base 165858b8

Task: #1399. Lane: SERHAT (analysis only, no code). Snapshot taken 2026-11-28T12:47Z by one
GraphQL sweep (three pages, `states: OPEN`, `comments(last: 8)`) - not a sample.

Base: the task names `d49a616c`; `origin/claude/clever-thompson-awnwcc` is now `165858b8`
(the base has moved since the task was written; this shallow clone cannot prove ancestry).
All numbers below are measured at `165858b8`. Nothing in this table is copied from a previous
triage doc: PR state changes every hour, and M1_TRIAGE_4 (PR #1314) read `1d24a985`.

Verdict rule (same as M1_TRIAGE_4): the newest of the last 8 comments whose first 300 characters
contain `ACCEPTED`, `REJECTED` or `HOLD`. A verdict is counted **at head** only when the comment
names an 8+ character sha that equals `headRefOid`. A verdict without a sha therefore shows as
`ACCEPTED @ no sha` and is treated as drift, which is the conservative side for a merge train.

## 1. Totals

| measure | count |
| --- | --- |
| open PRs | 329 |
| non-draft | 304 |
| draft (excluded from every merge list) | 25 |
| mergeable = MERGEABLE | 241 |
| mergeable = CONFLICTING | 88 |
| mergeable = UNKNOWN (settled by the time of the read) | 0 |
| have an ACCEPTED verdict (any sha) | 182 |
| ACCEPTED at the current head **and** mergeable -> ready to merge now | 35 |
| ACCEPTED but drifted (older sha, no sha, or conflicting) | 147 |
| REJECTED | 23 |
| HOLD | 10 |
| no verdict in the last 8 comments | 89 |

Reading of the totals: only **35** of 304 non-draft PRs are mergeable right now on a
verdict that points at their current head. 147 carry an ACCEPTED that points at an older commit or
gives no sha, so a merger who trusts the comment would merge untested code; those need either a
re-verify at head or a "verdict carries, docs-only" note in the PR body.

## 2. Ready to merge now (ACCEPTED at head + MERGEABLE + non-draft)

| PR | title | base | head | files | mergeable | verdict |
| --- | --- | --- | --- | --- | --- | --- |
| #423 | test(gl3): 100 concurrent bookings vs 5 allotments — oversell proof (§6) | claude/clever-thompson-awnwcc | 5f84d263 | 1 | MERGEABLE | ACCEPTED @ head |
| #772 | PAYSCHED-1 (#765): S1-102 DMC payment schedule read endpoint | claude/clever-thompson-awnwcc | f07c1202 | 4 | MERGEABLE | ACCEPTED @ head |
| #902 | feat(agency): operator sets a DMC package and contract services (S1.6) | claude/clever-thompson-awnwcc | b6792f59 | 6 | MERGEABLE | ACCEPTED @ head |
| #910 | CRM-HISTORY-SETTINGS: S1-184 reminder history + S1-183 DMC own stall days (#874) | claude/clever-thompson-awnwcc | fb1bf565 | 4 | MERGEABLE | ACCEPTED @ head |
| #928 | feat(S1.12): e-mail OTP as a second 2FA method (S1-127/S1-128) (#890) | claude/clever-thompson-awnwcc | 4648ff0d | 11 | MERGEABLE | ACCEPTED @ head |
| #933 | feat(trf-sale-1): V1 transfer sale on the shared booking ledger (S1-260..262, S1-268) | feature/tr2a-transfer-contracts | c4a99784 | 26 | MERGEABLE | ACCEPTED @ head |
| #985 | Operator department membership and per-user permission overrides (S1.2b) | claude/clever-thompson-awnwcc | 06eb4ba8 | 26 | MERGEABLE | ACCEPTED @ head |
| #1046 | OPS-DEPT-2: department gate on every remaining operator route (S1-018) | feature/ops-dept-1-permissions | d1921e78 | 16 | MERGEABLE | ACCEPTED @ head |
| #1138 | docs(analysis): ATLAS auto-actions case table for S2 A3a (#1134) | claude/clever-thompson-awnwcc | 7eec99a2 | 1 | MERGEABLE | ACCEPTED @ head |
| #1139 | docs(analysis): ATLAS report-file export cases (#1136) | claude/clever-thompson-awnwcc | 35b7624d | 1 | MERGEABLE | ACCEPTED @ head |
| #1141 | docs(analysis): development request box cases (#1135) | claude/clever-thompson-awnwcc | 0e3d0316 | 1 | MERGEABLE | ACCEPTED @ head |
| #1149 | docs(analysis): TR/EN/AR/RU string handles for customer markup and net-hide (S1.24b, S1-270..27 | claude/clever-thompson-awnwcc | 9f012e39 | 1 | MERGEABLE | ACCEPTED @ head |
| #1150 | docs(analysis): 24 worked cases for agency customer markup and net-hide (S1.24b, S1-270..276) | claude/clever-thompson-awnwcc | b860958c | 1 | MERGEABLE | ACCEPTED @ head |
| #1151 | docs(analysis): one-time mandatory 2FA trial runbook for staging (S1-127..129) | claude/clever-thompson-awnwcc | 1d184b65 | 1 | MERGEABLE | ACCEPTED @ head |
| #1203 | MARKUP-1: agency customer markup % on quote and booking (S1.24b) | claude/clever-thompson-awnwcc | c454f547 | 5 | MERGEABLE | ACCEPTED @ head |
| #1208 | CI: route nightly alerts to the current worker channel | claude/clever-thompson-awnwcc | 1bd7b2fc | 3 | MERGEABLE | ACCEPTED @ head |
| #1216 | SITE (#1214 A): fixes on the current base site, apply panel | claude/clever-thompson-awnwcc | 1507f68c | 26 | MERGEABLE | ACCEPTED @ head |
| #1217 | feat(s1.6): module pricing on the F2 matrix (S1-054/055/056) | claude/clever-thompson-awnwcc | 2c2657c9 | 8 | MERGEABLE | ACCEPTED @ head |
| #1220 | RESALE-SEAL-1: DMC sub-agency resale chain + Special Offer seal (S1-258, S1-259) | claude/clever-thompson-awnwcc | 7505907a | 10 | MERGEABLE | ACCEPTED @ head |
| #1221 | TOUR-1 (1/2): tour product loading — red spec + migration 164 (S1-300..302) | claude/clever-thompson-awnwcc | 7467fffd | 17 | MERGEABLE | ACCEPTED @ head |
| #1233 | feat(atlas): owner command = approval — close DMC for sale, query limits (S2 A3a T08/T10/T11) | claude/clever-thompson-awnwcc | 7388c85a | 25 | MERGEABLE | ACCEPTED @ head |
| #1241 | feat(tour-ops): TOUR-OPS-1 — tour board, guide/vehicle/driver assignment, statuses, guide sheet | feature/tour-1 | 17f1b7ec | 54 | MERGEABLE | ACCEPTED @ head |
| #1262 | docs(prod-perm): S1-347/S1-344 product write permission case matrix | claude/clever-thompson-awnwcc | 9298e76a | 1 | MERGEABLE | ACCEPTED @ head |
| #1271 | docs(pilot): PILOT_PROD product department scenarios S221-S232 (S1.30 sec 2b) | claude/clever-thompson-awnwcc | 01342e25 | 1 | MERGEABLE | ACCEPTED @ head |
| #1336 | feat(assist-tenant): DMC and sub-agency personal assistant in their own scope (S1.20, QA S18b) | claude/clever-thompson-awnwcc | 17851234 | 16 | MERGEABLE | ACCEPTED @ head |
| #1357 | docs(analysis): worked ledger cases for the V1 transfer sale (#1353) | claude/clever-thompson-awnwcc | ccd3d640 | 1 | MERGEABLE | ACCEPTED @ head |
| #1358 | docs(list-filter): re-measure S1-111 list-filter cases at PR #1343 head + panel label map (#135 | claude/clever-thompson-awnwcc | bb6c0be8 | 1 | MERGEABLE | ACCEPTED @ head |
| #1360 | docs(perf): p95 vs runner-pool load over last 30 server runs (#1355) | claude/clever-thompson-awnwcc | f77c7ca2 | 1 | MERGEABLE | ACCEPTED @ head |
| #1379 | docs: quota-gates cases — daily tenant quota (#1336) vs monthly AI package gate (#1230) | claude/clever-thompson-awnwcc | 5eb99490 | 1 | MERGEABLE | ACCEPTED @ head |
| #1380 | docs: merge-tree map of #1128 and #1011 onto feature/trf-sale-1 | claude/clever-thompson-awnwcc | 352a89d7 | 1 | MERGEABLE | ACCEPTED @ head |
| #1401 | fix(ai): owner-only approvals are owner-decided both ways (MA1-T21/T22, M384) | claude/clever-thompson-awnwcc | 722f006c | 5 | MERGEABLE | ACCEPTED @ head |
| #1407 | AI meter + router: one addUsage callNo/provider join (#1404) | claude/clever-thompson-awnwcc | dff8dc21 | 27 | MERGEABLE | ACCEPTED @ head |
| #1410 | ci: ci3-baseline merge resolver (CI3-T7..T7d) — #1406 | claude/clever-thompson-awnwcc | f066d66b | 3 | MERGEABLE | ACCEPTED @ head |
| #1414 | fix(search): price flex date options through the one offers path (SPO) (#1068) | claude/clever-thompson-awnwcc | ed7d437b | 8 | MERGEABLE | ACCEPTED @ head |
| #1415 | Site (#1411): SITE-HERO-1 hero, Partnerimiz Olun, removals | claude/clever-thompson-awnwcc | bd489532 | 11 | MERGEABLE | ACCEPTED @ head |

## 3. Accepted but drifted - do not merge on the comment alone

`ACCEPTED @ <sha>` is the sha the verdict names; when it differs from `head`, the head is untested
by that verdict. 78 of these 147 are also CONFLICTING (section 5).

| PR | title | base | head | files | mergeable | verdict |
| --- | --- | --- | --- | --- | --- | --- |
| #217 | perf(search): memoise eligibility and fold auth queries (SEARCH-PERF, M83) | claude/clever-thompson-awnwcc | 9bea898a | 10 | CONFLICTING | ACCEPTED @ no sha |
| #233 | C2b — operator sets DMC credit limit, currency, due days (S1-030) | claude/clever-thompson-awnwcc | 370f7a9f | 8 | CONFLICTING | ACCEPTED @ no sha |
| #346 | LOG1b: query analytics — demand, lost demand, look-to-book (S4-018) | claude/clever-thompson-awnwcc | f449c5ae | 6 | MERGEABLE | ACCEPTED @ ba5253ff |
| #349 | LOC1: location lookup API for search autocomplete | claude/clever-thompson-awnwcc | 79defc37 | 3 | MERGEABLE | ACCEPTED @ 2bf93f43 |
| #350 | AG2: 4GUARD allotment and credit guard agent | claude/clever-thompson-awnwcc | 5b69ade2 | 8 | CONFLICTING | ACCEPTED @ no sha |
| #369 | feat(tr2a): transfer contract schema 098 and pure validator/planner/scope gate (#359) | claude/clever-thompson-awnwcc | 1b95cfb0 | 16 | MERGEABLE | ACCEPTED @ e75b5f2b |
| #404 | Add DMC onboarding UI for platform operators | claude/clever-thompson-awnwcc | 4a022dfc | 4 | CONFLICTING | ACCEPTED @ no sha |
| #408 | S4.9: quote signing keys separated from SESSION_SECRET (kid rotation) [v2] | claude/clever-thompson-awnwcc | 50334610 | 8 | MERGEABLE | ACCEPTED @ e6f97f1b |
| #419 | F4 UI: TOTP sign-in, enrolment and admin controls | claude/clever-thompson-awnwcc | b1a223b8 | 9 | CONFLICTING | ACCEPTED @ no sha |
| #431 | fix(ai): model id must belong to the active provider (#409) | claude/clever-thompson-awnwcc | c474ca01 | 5 | CONFLICTING | ACCEPTED @ no sha |
| #435 | GL1: /ready + env validation + startup checks | claude/clever-thompson-awnwcc | 4e349722 | 5 | MERGEABLE | ACCEPTED @ no sha |
| #436 | PRIV1: guest data retention + irreversible anonymisation (S1-120) | claude/clever-thompson-awnwcc | 96e6d0b5 | 10 | CONFLICTING | ACCEPTED @ no sha |
| #438 | S1-046/S1-064: suspended DMC answers SUSPENDED, closes tenant hosts, stops mail | claude/clever-thompson-awnwcc | 2f01b773 | 9 | MERGEABLE | ACCEPTED @ no sha |
| #444 | feat(S1-212): check-in 15:00 and previous-night exception | claude/clever-thompson-awnwcc | d47e9f23 | 5 | MERGEABLE | ACCEPTED @ no sha |
| #447 | S1-210 residence country: stored apart from nationality, pricing stays nationality-only | claude/clever-thompson-awnwcc | 1e387cef | 7 | MERGEABLE | ACCEPTED @ no sha |
| #459 | AIC1: AI cost metered to operator ledger, operator-only visibility (S1-216/S1-217) | claude/clever-thompson-awnwcc | d4c23190 | 3 | CONFLICTING | ACCEPTED @ no sha |
| #469 | SEC1 S1-121: mask guest PII in lists and exports (spec) | claude/clever-thompson-awnwcc | aaa29e0c | 8 | CONFLICTING | ACCEPTED @ aaa29e0c |
| #470 | test(search): S1-215 first results cold and warm inside the S1.24 target (SR1) | claude/clever-thompson-awnwcc | 7c79848e | 2 | CONFLICTING | ACCEPTED @ no sha |
| #477 | RR1: pure RateRelay bid rules (USD 10 advantage, equal bids rejected) | claude/clever-thompson-awnwcc | b2e90f4e | 2 | MERGEABLE | ACCEPTED @ no sha |
| #478 | FX2 S1-097/S1-098: memory-read FX rates and manual pin with expiry + audit | claude/clever-thompson-awnwcc | d0c94d2c | 6 | CONFLICTING | ACCEPTED @ no sha |
| #485 | MA1: approval-only agent actions and one conversation record per channel (S1-206, S1-207) | claude/clever-thompson-awnwcc | a8e7f40c | 8 | CONFLICTING | ACCEPTED @ no sha |
| #490 | AI1: assistant acts only within the user's permission and scope (S1-170, S1-171) | claude/clever-thompson-awnwcc | c3e68ef4 | 4 | MERGEABLE | ACCEPTED @ no sha |
| #491 | GL2b: weekly restore drill inside Railway (script + runbook) | claude/clever-thompson-awnwcc | a6b5da11 | 10 | MERGEABLE | ACCEPTED @ no sha |
| #497 | feat(out1a): outbound API v1 — API keys, per-key rate limit, product isolation, markup (S4-006/ | claude/clever-thompson-awnwcc | 26bd241f | 9 | CONFLICTING | ACCEPTED @ no sha |
| #500 | feat(map1): supplier hotel mapping engine with sale gate and daily operator notice (S4-011..013 | claude/clever-thompson-awnwcc | c2207fb7 | 14 | CONFLICTING | ACCEPTED @ no sha |
| #503 | feat(map2): suspicious-match alerts and freeze crisis flow (S4-014, S4-015) | claude/clever-thompson-awnwcc | 7a866fae | 20 | CONFLICTING | ACCEPTED @ no sha |
| #504 | OUT2: idempotent outbound API booking with credit-approval chain (S4-008, S4-009) | claude/clever-thompson-awnwcc | e1bb0b9d | 11 | CONFLICTING | ACCEPTED @ no sha |
| #517 | AI4: assistant audit names the acting user, AI cost per user (S1-175) | claude/clever-thompson-awnwcc | 2312f1b2 | 9 | MERGEABLE | ACCEPTED @ no sha |
| #537 | feat(ai6): development request box server + M144 killing test (S1-177) | claude/clever-thompson-awnwcc | 0e00f477 | 7 | CONFLICTING | ACCEPTED @ no sha |
| #539 | HB-GRANT: operator opens Hotelbeds to chosen DMCs and sub-agencies via distribution rules (#527 | claude/clever-thompson-awnwcc | 9c54809f | 11 | CONFLICTING | ACCEPTED @ no sha |
| #547 | Localize operator and DMC navigation in EN, AR, and RU | claude/clever-thompson-awnwcc | 79969133 | 22 | CONFLICTING | ACCEPTED @ no sha |
| #551 | FL1a flight contracts: schema 128, admin form route, owner and permission gate (S1-150, S1-153  | claude/clever-thompson-awnwcc | 1d5ae522 | 7 | CONFLICTING | ACCEPTED @ no sha |
| #564 | feat(ag8): 4CARE read-only CRM brief with approval-gated proposals | claude/clever-thompson-awnwcc | 39b15dbc | 4 | MERGEABLE | ACCEPTED @ no sha |
| #586 | S4-004: supplier TEST sale goes through the exact margin chain (IN3) | claude/clever-thompson-awnwcc | 0bec1383 | 4 | MERGEABLE | ACCEPTED @ no sha |
| #590 | AG8 4CARE slice C: AI Center card, run route and daily brief (#568) | feature/ag8-4care-b | d49fbcc7 | 38 | CONFLICTING | ACCEPTED @ 8c7cb80a |
| #594 | GL9b Keep 4ATLAS chat compact | claude/clever-thompson-awnwcc | b7846dd7 | 6 | CONFLICTING | ACCEPTED @ b7846dd7 |
| #599 | UI-5: Preserve search state and open search and booking screens in new windows | claude/clever-thompson-awnwcc | 39a7ff9f | 4 | CONFLICTING | ACCEPTED @ 39a7ff9f |
| #602 | VCH-SL (S4.14): per-supplier voucher supplier line, operator-only | claude/clever-thompson-awnwcc | 4315982b | 6 | MERGEABLE | ACCEPTED @ no sha |
| #604 | Move language, theme, and logout into the header user menu | claude/clever-thompson-awnwcc | 3b251f2b | 25 | CONFLICTING | ACCEPTED @ no sha |
| #605 | feat(rr3): S1-133 rebooking revenue share pure core (operator 100%, DMC 50/50) | claude/clever-thompson-awnwcc | 4afd31e0 | 4 | MERGEABLE | ACCEPTED @ 690d15fd |
| #608 | feat(suppliers): S4-001 generic supplier adapter contract + TEST mock supplier | claude/clever-thompson-awnwcc | 13b75eb6 | 6 | CONFLICTING | ACCEPTED @ 0db3e525 |
| #614 | feat(rr5): S1-136 price freshness contract (3600 s, STALE_SNAPSHOT) | claude/clever-thompson-awnwcc | 554a3270 | 4 | MERGEABLE | ACCEPTED @ no sha |
| #615 | RR2: immutable bid records, bidder anonymity, buyer lock (#488) | claude/clever-thompson-awnwcc | a9f20a64 | 12 | MERGEABLE | ACCEPTED @ no sha |
| #616 | test(server): S1-138 e-mail-only reminder invariant (RR7) | claude/clever-thompson-awnwcc | cfc56140 | 4 | CONFLICTING | ACCEPTED @ no sha |
| #617 | fix(hotelbeds): allowlist the sandbox hosts, refuse every other host (HB-CERT #499 G-02) | claude/clever-thompson-awnwcc | 3ac2b527 | 4 | MERGEABLE | ACCEPTED @ no sha |
| #621 | feat(rr6): S1-137 same-hotel reservations grouped in the buyer list | claude/clever-thompson-awnwcc | 25323142 | 4 | MERGEABLE | ACCEPTED @ no sha |
| #625 | test(S1-023): DMC report, CSV and finance scope isolation | claude/clever-thompson-awnwcc | d4a4127a | 1 | MERGEABLE | ACCEPTED @ no sha |
| #638 | test(fx): S1-096 ECB background refresh — keep last rate on source failure, no partial write | claude/clever-thompson-awnwcc | fd917036 | 3 | MERGEABLE | ACCEPTED @ no sha |
| #641 | feat(hb-cert): schedule the Hotelbeds content sync weekly (G-05, #499) | claude/clever-thompson-awnwcc | 2dcc1a09 | 3 | MERGEABLE | ACCEPTED @ no sha |
| #642 | test(s4-005): price-change confirmation and failed-booking release coverage | claude/clever-thompson-awnwcc | b23d6bdd | 1 | MERGEABLE | ACCEPTED @ no sha |
| #650 | UI-2: Localize the sidebar and AI Center | claude/clever-thompson-awnwcc | 0907e8a2 | 23 | CONFLICTING | ACCEPTED @ no sha |
| #657 | test(s1-090/s1-095): transfer+flight times and per-country HR parameters | claude/clever-thompson-awnwcc | a4b2df0e | 10 | MERGEABLE | ACCEPTED @ no sha |
| #658 | test(S1-091,S1-092): pin tour/guide voucher and supplier e-mail gaps | claude/clever-thompson-awnwcc | 4e887098 | 5 | MERGEABLE | ACCEPTED @ no sha |
| #667 | fix(hb-cert): read cancellation windows in destination local time (G-06, #499) | claude/clever-thompson-awnwcc | 381839b3 | 6 | MERGEABLE | ACCEPTED @ no sha |
| #669 | test: pin S1-093 net-fare Flight and S1-103 commercial-rate ledger/approval coverage (#659) | claude/clever-thompson-awnwcc | c761dc08 | 1 | MERGEABLE | ACCEPTED @ no sha |
| #671 | feat(crm5): surveys, scores and low-score alerts (S1-188 #381) | claude/clever-thompson-awnwcc | 08591ca2 | 12 | CONFLICTING | ACCEPTED @ a51d7758 |
| #676 | S1-030..S1-035 credit chain: the DMC's operator line covers its sub-agencies, the operator deci | claude/clever-thompson-awnwcc | 87fa9e01 | 11 | CONFLICTING | ACCEPTED @ no sha |
| #678 | test(S1-097/S1-098/S1-120..S1-122): tie each proven clause to its spec ID | claude/clever-thompson-awnwcc | aa5fc91c | 8 | MERGEABLE | ACCEPTED @ no sha |
| #686 | S1-191..S1-193: AI panel record context, tenant scope, approval-only changes | claude/clever-thompson-awnwcc | 40874077 | 8 | MERGEABLE | ACCEPTED @ no sha |
| #690 | S1-204..S1-206: MA2 owner loss warning, critical threshold alerts, sweep wired | claude/clever-thompson-awnwcc | 152a6e73 | 8 | CONFLICTING | ACCEPTED @ no sha |
| #707 | test(S1-161..163): server pax-room placement rule for flight+hotel packages (S1-163) | claude/clever-thompson-awnwcc | b1997d9f | 9 | MERGEABLE | ACCEPTED @ no sha |
| #710 | test(s1-030): operator to DMC credit line takeover from #233 + tenant/auth mutants | claude/clever-thompson-awnwcc | 0b93da59 | 10 | CONFLICTING | ACCEPTED @ no sha |
| #713 | test(privacy): S1-070 marketplace privacy + S1-073 CSV masking guards | claude/clever-thompson-awnwcc | ab9a8140 | 2 | MERGEABLE | ACCEPTED @ no sha |
| #743 | docs(analysis): COV-SEC S1-120/121/125/126 coverage map (#704) | claude/clever-thompson-awnwcc | 73a795ea | 1 | MERGEABLE | ACCEPTED @ no sha |
| #747 | SEARCH-F1: search offers carry filter data + facets (S1-170 successor) (#729) | claude/clever-thompson-awnwcc | 21bfa197 | 9 | MERGEABLE | ACCEPTED @ no sha |
| #748 | test(S1-001..S1-003): tenant isolation coverage + mutations M207-M209 | claude/clever-thompson-awnwcc | 1a112bd5 | 6 | CONFLICTING | ACCEPTED @ no sha |
| #774 | feat(dashboard): role-scoped GET /api/dashboard/summary (DASH-1 S1.11/S1-111/S1-114) | claude/clever-thompson-awnwcc | 617f02b3 | 4 | CONFLICTING | ACCEPTED @ 90ec20bc |
| #780 | test(s1-004): pin BED4BOOK brand in voucher/proforma file metadata | claude/clever-thompson-awnwcc | 9e7b8ad4 | 6 | CONFLICTING | ACCEPTED @ 9e7b8ad4 |
| #792 | feat(s1-102): per-contract payout date override (#766) | claude/clever-thompson-awnwcc | 380f6d85 | 8 | CONFLICTING | ACCEPTED @ no sha |
| #793 | test(SEC-SWEEP-C): tenant 404 sweep for contract, import and currency routes (S1-002) | claude/clever-thompson-awnwcc | a3abba97 | 2 | MERGEABLE | ACCEPTED @ no sha |
| #815 | test(sec-sweep-b): tenant 404 sweep for booking, voucher and proforma routes (S1-002) | claude/clever-thompson-awnwcc | 15a1a85f | 1 | MERGEABLE | ACCEPTED @ no sha |
| #818 | test(s1-001): three-panel isolation named test (#789) | claude/clever-thompson-awnwcc | bcc27213 | 2 | MERGEABLE | ACCEPTED @ a39becf4 |
| #831 | feat(search): one stay limit — 21 nights default, contract exception, 60 ceiling (S1-213) | claude/clever-thompson-awnwcc | 58fd3b10 | 8 | MERGEABLE | ACCEPTED @ no sha |
| #836 | test(sec-sweep-a): tenant 404 sweep for admin hotel catalog routes | claude/clever-thompson-awnwcc | 4f742d48 | 1 | MERGEABLE | ACCEPTED @ e4507c41 |
| #846 | feat(search): machine-readable result state (ok/no_offer/partial) (#796) | claude/clever-thompson-awnwcc | 44b9a48e | 8 | MERGEABLE | ACCEPTED @ f44bf089 |
| #851 | docs(guides): pilot staging setup runbook — DMC modules, FX, contract, publish (#848) | claude/clever-thompson-awnwcc | 7f06be55 | 1 | CONFLICTING | ACCEPTED @ no sha |
| #854 | test(fx): S1-094/S1-096/S1-097 coverage + daily ECB refresh worker (COV-FX #705) | test/fx3-s1-096-ecb-refresh | 37a11cbb | 25 | MERGEABLE | ACCEPTED @ no sha |
| #861 | docs(analysis): P0 audit — six of seven P0 issues are DONE at base (#856) | claude/clever-thompson-awnwcc | d5ce0019 | 1 | MERGEABLE | ACCEPTED @ no sha |
| #862 | docs(analysis): four-language inventory of the hard-coded strings in web/ (#858) | claude/clever-thompson-awnwcc | 8d5e09e5 | 1 | CONFLICTING | ACCEPTED @ no sha |
| #870 | docs(pilot): CRM scenarios S19-S25 for the V1 pilot acceptance script (S1.21, S1-180..S1-189) | claude/clever-thompson-awnwcc | 279106b1 | 1 | MERGEABLE | ACCEPTED @ no sha |
| #871 | CRM-UI-1 (#859): Commercial -> CRM pipeline, reminder rules, customer 360 panel | claude/clever-thompson-awnwcc | 11685285 | 16 | MERGEABLE | ACCEPTED @ no sha |
| #877 | STAGING-FIX-1 (#830): Finance 390px, ATLAS safe markdown, operator-only agent list | ui/claude-pc-r3-tables | 0ce96861 | 15 | MERGEABLE | ACCEPTED @ no sha |
| #901 | ANN-1 (#886): B2B announcements server — S1-019 | claude/clever-thompson-awnwcc | a080aeb0 | 8 | MERGEABLE | ACCEPTED @ 74471203 |
| #907 | test(sec): tenant isolation for agency, user, mail and inbound-webhook routes (#788) | claude/clever-thompson-awnwcc | 87666089 | 1 | MERGEABLE | ACCEPTED @ 21274dd5 |
| #913 | feat(finance): collections and pay-outs post to the ledger (FIN-PAY-1, #880) | claude/clever-thompson-awnwcc | ef570bfb | 13 | MERGEABLE | ACCEPTED @ ade38959 |
| #914 | docs(export): screen x format x columns x filters x masking matrix (#892) | claude/clever-thompson-awnwcc | f34ce900 | 1 | MERGEABLE | ACCEPTED @ 30817738 |
| #917 | feat(voucher-i18n): document-language voucher + proforma fixed texts (S1-072) | claude/clever-thompson-awnwcc | c05a62ea | 6 | CONFLICTING | ACCEPTED @ 56b1c6a5 |
| #921 | CI-19 warm up search smoke and remeasure p95 once | claude/clever-thompson-awnwcc | fd2d2bbb | 4 | CONFLICTING | ACCEPTED @ 1959aac4 |
| #923 | docs(trf-i18n): TR/EN/AR/RU string spec for transfer contract, sale and operations screens (S1. | claude/clever-thompson-awnwcc | 24258a3e | 1 | MERGEABLE | ACCEPTED @ 7c85b2bb |
| #924 | ONB-OWN-I18N: TR/EN/AR/RU string table for DMC onboarding and ownership screens (#899) | claude/clever-thompson-awnwcc | 9bae5660 | 1 | CONFLICTING | ACCEPTED @ 4e92aaa0 |
| #926 | test+feat(crm): customer 360 turnover, look-to-book and drop alerts (S1-180/181, #689) | claude/clever-thompson-awnwcc | b15a356d | 7 | CONFLICTING | ACCEPTED @ a798d67b |
| #932 | feat(S1-128/S1-129): 2FA for every role + 72 h trusted device | feature/otp-1-email | 158272ae | 12 | MERGEABLE | ACCEPTED @ 2938f05d |
| #939 | docs(i18n): TR/EN/AR/RU strings for OTP login step, 2FA settings and e-mail OTP mail (#900) | claude/clever-thompson-awnwcc | b6f9bf1d | 1 | MERGEABLE | ACCEPTED @ 22ff8707 |
| #941 | CI-21: Enforce zero skipped tests in server and web CI | claude/clever-thompson-awnwcc | 84c90742 | 5 | CONFLICTING | ACCEPTED @ 19947064 |
| #945 | docs(pilot): transfer pilot scenarios S26-S32 for transfer sale and operations (#919) | claude/clever-thompson-awnwcc | 115cf46c | 1 | CONFLICTING | ACCEPTED @ 2e58dca6 |
| #947 | docs(guides): DMC own-domain guide for operator and DMC, S1-048 (#940) | claude/clever-thompson-awnwcc | bbdbae80 | 1 | MERGEABLE | ACCEPTED @ b9b42742 |
| #953 | docs(i18n): TR/EN/AR/RU strings for customer 360, booking cases and Support (#951) | claude/clever-thompson-awnwcc | 7c4b9a72 | 1 | MERGEABLE | ACCEPTED @ c68b39ab |
| #955 | docs(pilot): S40-S47 ownership and open-for-sale pilot scenarios (S1.26) | claude/clever-thompson-awnwcc | fec1f235 | 1 | MERGEABLE | ACCEPTED @ 089c9761 |
| #999 | Department monitors: reservations + finance counts that open their own list (S1-199) | claude/clever-thompson-awnwcc | 153724ac | 8 | CONFLICTING | ACCEPTED @ 21680f15 |
| #1001 | fix(s1-190): seed crm in the DMC role template so CRM is reachable for DMC users | claude/clever-thompson-awnwcc | 5c27530e | 5 | CONFLICTING | ACCEPTED @ 9f41e16a |
| #1011 | feat(trf-ops): job lookup by booking, region list, missing-flight list (S1-262, S1-263) | feature/trf-sale-1 | f7e5d554 | 4 | MERGEABLE | ACCEPTED @ 27f00c86 |
| #1019 | TRF-CANCEL-1: cancel a sold transfer, reverse the shared journal, uploader fee + ops job follow | feature/trf-sale-1 | a9ff5f87 | 7 | CONFLICTING | ACCEPTED @ 17945feb |
| #1020 | fix(trf-ops): #943 review fixes — crew role, inactive resources, §7 mail under savepoint (S1-26 | feature/trf-sale-1 | c471d221 | 97 | CONFLICTING | ACCEPTED @ c471d221 |
| #1058 | fix(trf-fx): report unavailable currencies instead of dropping transfer offers (S1-260) | feature/trf-sale-1 | 004de6c7 | 5 | CONFLICTING | ACCEPTED @ f82ed75e |
| #1093 | FIN-STMT-1: account statement with ledger movements, PDF and CSV (S1-108, S1-109) | claude/clever-thompson-awnwcc | abed8b1a | 4 | MERGEABLE | ACCEPTED @ 3cbd5210 |
| #1128 | fix(trf): transfer module scope fails closed (S1.3, S1.27 — #1110) | feature/trf-sale-1 | 58eaf815 | 5 | MERGEABLE | ACCEPTED @ fb8f261d |
| #1158 | UI-OTP-1 minimum (#891): 2FA login second step and enrolment for the staging trial | claude/clever-thompson-awnwcc | 5f1b6018 | 13 | CONFLICTING | ACCEPTED @ 283b098b |
| #1197 | UI (#1185): inventory tabs, allotment & price calendar, stop-sale, SPO / EB | ui/claude-pc-positions | 1df08140 | 17 | MERGEABLE | ACCEPTED @ no sha |
| #1225 | feat(S4.15): supplier query limits, operator limits API and 80 % owner alert (#1194) | claude/clever-thompson-awnwcc | 8cb045ec | 8 | MERGEABLE | ACCEPTED @ 147fbbac |
| #1229 | feat(ai): ATLAS-EXPORT-1 — the assistant sends reports as PDF/XLSX through the shared export la | claude/clever-thompson-awnwcc | afd244c7 | 16 | MERGEABLE | ACCEPTED @ d818ffcb |
| #1230 | AI-PKG-METER-1: per-DMC AI package, usage meter and 80/100 % quota alerts (S2 A1 + A2) | claude/clever-thompson-awnwcc | 8db721f6 | 19 | CONFLICTING | ACCEPTED @ 8db721f6 |
| #1234 | feat(ai): S2 A4 paid provider router + operator provider list | claude/clever-thompson-awnwcc | 05eeb772 | 13 | MERGEABLE | ACCEPTED @ 84e6d0a1 |
| #1252 | docs(2fa): S1-127..129 mandatory 2FA case table (47 cases) + #1147 runbook gap list | claude/clever-thompson-awnwcc | 47f860ee | 1 | MERGEABLE | ACCEPTED @ no sha |
| #1261 | feat(site-apply): public application endpoint + operator application queue (S1.25) | claude/clever-thompson-awnwcc | bdf0450f | 8 | CONFLICTING | ACCEPTED @ ad5d93cf |
| #1272 | docs(analysis): UI_OWN_KEYS - ownership + inventory i18n keys vs spec (4 languages) | claude/clever-thompson-awnwcc | e23184ec | 1 | MERGEABLE | ACCEPTED @ no sha |
| #1274 | PROD-PERM-1: product writes need can_load_products (sub-agency scoped to parent DMC) — S1-347/S | claude/clever-thompson-awnwcc | d493b9c2 | 8 | MERGEABLE | ACCEPTED @ e13f519f |
| #1280 | docs(analysis): TOUR_OPS_2_CASES - guide voucher + guide cash cases for #1240 | claude/clever-thompson-awnwcc | f4874841 | 1 | MERGEABLE | ACCEPTED @ no sha |
| #1281 | docs(analysis): GATE_MAP_3 - seven pre-live gates refreshed at ea40bd9c | claude/clever-thompson-awnwcc | a46c8d44 | 1 | MERGEABLE | ACCEPTED @ no sha |
| #1285 | docs(analysis): AI_CENTER_I18N - AI Center + package/provider strings vs S2 A1/A2/A4 (#1282) | claude/clever-thompson-awnwcc | 734c75af | 1 | MERGEABLE | ACCEPTED @ no sha |
| #1293 | docs(qa): PREVIEW-QA-1 — site and app preview audit without login | claude/clever-thompson-awnwcc | ff59f076 | 1 | MERGEABLE | ACCEPTED @ no sha |
| #1306 | docs(analysis): CHECK/enum redefinition audit across base + open PRs (#1299) | claude/clever-thompson-awnwcc | 717cefba | 1 | MERGEABLE | ACCEPTED @ no sha |
| #1307 | GUIDE-CASH-RACE-CASES: hand-over race + big-amount cases for #1273 (S1-091d/e) | claude/clever-thompson-awnwcc | 742db8fa | 1 | MERGEABLE | ACCEPTED @ no sha |
| #1308 | DOCS-SUPERSEDED-MAP: 39 superseded docs PRs vs #979-#982 + family conflict resolutions | claude/clever-thompson-awnwcc | 2e1cdbba | 1 | MERGEABLE | ACCEPTED @ no sha |
| #1322 | docs(pilot): Operations > Tours scenarios S236-S250 (#1320) | claude/clever-thompson-awnwcc | 99086691 | 1 | MERGEABLE | ACCEPTED @ no sha |
| #1328 | docs(analysis): M3 status board — 14 items, server/UI PR state, test IDs, gaps | claude/clever-thompson-awnwcc | dd3d0608 | 1 | MERGEABLE | ACCEPTED @ no sha |
| #1329 | docs(analysis): TOUR_MINOR_UNITS - tour sale and cancel fee per currency exponent (0/2/3) | claude/clever-thompson-awnwcc | 65d21f28 | 1 | MERGEABLE | ACCEPTED @ no sha |
| #1335 | docs(qa): PREVIEW-QA-2 - app + site preview without login after the 27 Nov UI pushes | claude/clever-thompson-awnwcc | f85678a3 | 10 | MERGEABLE | ACCEPTED @ no sha |
| #1337 | docs(pilot): M4 pilot rerun run sheet — order, roles, blockers, readiness (#1331) | claude/clever-thompson-awnwcc | c84dd3f0 | 1 | MERGEABLE | ACCEPTED @ no sha |
| #1338 | docs(analysis): S4-053/054 client query limits — V1 vs V2 owner brief (#1332) | claude/clever-thompson-awnwcc | 9b9552b6 | 1 | MERGEABLE | ACCEPTED @ no sha |
| #1343 | feat(list): server paging + filters for reservations, hotels/products, contracts/imports (#1286 | claude/clever-thompson-awnwcc | 24794697 | 16 | MERGEABLE | ACCEPTED @ 8be17c35 |
| #1344 | docs(pilot): tour pilot data set for S236-S250 and TOUR-1 (S1.29) | claude/clever-thompson-awnwcc | d83271ad | 2 | MERGEABLE | ACCEPTED @ no sha |
| #1345 | docs(qa): site dead-anchor, robots.txt and sitemap fix sheet (PREVIEW-QA-2) | claude/clever-thompson-awnwcc | 2da2a12a | 1 | MERGEABLE | ACCEPTED @ no sha |
| #1346 | docs(guides): tour pilot chapter TR/EN (S1.29) | claude/clever-thompson-awnwcc | 67b10e33 | 1 | MERGEABLE | ACCEPTED @ no sha |
| #1350 | docs(assist): DMC and sub-agency assistant case table, quota and 4-language strings (S1.20) | claude/clever-thompson-awnwcc | 23e37e45 | 1 | MERGEABLE | ACCEPTED @ no sha |
| #1351 | docs(analysis): M1 merge-list triage 5 — 51 open PRs, state/CI/verdict/blocker | claude/clever-thompson-awnwcc | 7a3b1283 | 1 | MERGEABLE | ACCEPTED @ no sha |
| #1352 | docs(qa): PREVIEW-QA-3 — SITE-R2 site preview re-run (10 PASS / 6 FAIL) | claude/clever-thompson-awnwcc | 27a57e45 | 1 | MERGEABLE | ACCEPTED @ no sha |
| #1359 | S1-347e: flagged sub-agency reads what it loaded (stacked on #1274) | feature/prod-perm-1 | 981683f2 | 6 | MERGEABLE | ACCEPTED @ 7780e9c2 |
| #1366 | docs(ai): S2 A4 model router worked cases at #1234 head 84e6d0a1 (#1363) | claude/clever-thompson-awnwcc | a65b7ae3 | 1 | MERGEABLE | ACCEPTED @ no sha |
| #1367 | docs(perm): read-side permission cases S1-347e..g (#1364) | claude/clever-thompson-awnwcc | 4b852369 | 1 | MERGEABLE | ACCEPTED @ no sha |
| #1368 | docs(atlas): findRecord kind/column map and secret-material audit (#1365) | claude/clever-thompson-awnwcc | cf20fffe | 1 | MERGEABLE | ACCEPTED @ no sha |
| #1374 | docs: ATLAS owner-command case table for the seven open #1233 review items (#1370) | claude/clever-thompson-awnwcc | c87aa0d1 | 1 | MERGEABLE | ACCEPTED @ no sha |
| #1375 | docs(analysis): AI quota share worked cases (#1371) | claude/clever-thompson-awnwcc | e3c7181b | 1 | MERGEABLE | ACCEPTED @ no sha |
| #1376 | docs: SEARCH-PERF golden price hand-check (#1372) | claude/clever-thompson-awnwcc | 15a6971a | 1 | MERGEABLE | ACCEPTED @ no sha |
| #1387 | fix(perm): flagged sub-agency publish targets + active-master parent (S1-347h/i) | feature/prod-perm-read | 2e5ec490 | 4 | MERGEABLE | ACCEPTED @ 047a5cf4 |
| #1392 | feat(ai): queue a run with no eligible provider and alert the operator (S2-A4-AC04/T06) | feature/ai-router-1 | 4cc9ad41 | 14 | MERGEABLE | ACCEPTED @ 6c9b4957 |
| #1393 | fix(assist): tenant runs honor the DMC monthly AI package quota and 80/100% alerts (#1391) | claude/clever-thompson-awnwcc | be502c16 | 28 | MERGEABLE | ACCEPTED @ e03f10e3 |
| #1395 | feat(ai-router): enforce provider data classes (S2 A4 AC03, #1382) | feature/ai-router-2a | 3754f296 | 13 | MERGEABLE | ACCEPTED @ bbc0ee08 |

## 4. REJECTED - needs a fix commit, not a merge

A newer ACCEPTED on the same PR supersedes these rows; the table shows the newest matching comment,
so a row here means the last verdict word is still REJECTED.

| PR | title | base | head | files | mergeable | verdict line |
| --- | --- | --- | --- | --- | --- | --- |
| #339 | feat(s4-7): supplier call log + performance report + late-call alert (#318) | claude/clever-thompson-awnwcc | b48c0bd9 | 8 | CONFLICTING | [CLAUDE][TECH LEAD] **REJECTED at `b48c0bd`** (diff reviewed, T3 vs S4.7 S4-010/S4-019/S4-020). I base-merged  |
| #460 | feat(aic2): per-DMC AI package fee invoice and model tier cap — S1-218/S1-219 | claude/clever-thompson-awnwcc | bf665fb7 | 10 | CONFLICTING | **[CLAUDE] REJECTED** (AIC2, head `bf665fb`, diff reviewed). Same out-of-scope change as #469: `tools/codemap. |
| #465 | feat(crm4a): booking cases — stage flow, SLA escalation, identity masking (S1-185/S1-187) | claude/clever-thompson-awnwcc | eea210ad | 8 | CONFLICTING | [CLAUDE] **REJECTED @ eea210ad** — one small item left (diff 92af3751..eea210ad reviewed, T3; exact-head serve |
| #543 | Localize the agency panel in EN, TR, AR, and RU | claude/clever-thompson-awnwcc | e03329cf | 8 | CONFLICTING | [CLAUDE] #543 REJECTED @e03329c (web red, not mergeable). |
| #560 | AI3: assistant record changes need user approval; loss-making is owner-only (S1-174, M148) | claude/clever-thompson-awnwcc | d5d26d03 | 24 | CONFLICTING | [CLAUDE] **REJECTED** @5ade346 (my earlier ACCEPTED withdrawn; ChatGPT VERIFY BLOCKED is correct, I re-checked |
| #591 | UI-8: Tablet sidebar rail/drawer + UI-10: Design tokens | claude/clever-thompson-awnwcc | ad8e6edc | 4 | MERGEABLE | [CLAUDE] REJECTED @ad8e6edc (diff reviewed, UI-8 + UI-10, issue #580 / spec #572 §3 §5) |
| #596 | UI-8: Tablet sidebar rail/drawer (1024px breakpoint) | claude/clever-thompson-awnwcc | b8c72923 | 2 | MERGEABLE | [CLAUDE] REJECTED @b8c7292 (diff reviewed; web green). Fixes: |
| #597 | UI-10: Design tokens (spacing, radius, type scale, colours as CSS variables) | claude/clever-thompson-awnwcc | f025dd7d | 2 | MERGEABLE | [CLAUDE] REJECTED @f025dd7 (diff reviewed). Exact-head `web` job FAILED (run 45273891843). Also: |
| #675 | S1-045 DMC contract amendment after approval + S1-125 PITR gate | claude/clever-thompson-awnwcc | 2b0e86e5 | 7 | MERGEABLE | [CLAUDE] **REJECTED @2b0e86e5** (diff reviewed, T3). The base merge did not follow my decision of 17:04 UTC: |
| #895 | docs(ops-i18n): TR/EN/AR/RU key table for permission, audit, finance and announcement screens | claude/clever-thompson-awnwcc | 9e016d31 | 1 | MERGEABLE | [CLAUDE] **REJECTED @ c04154d4** — one cell: `audit.title` TR is "Audit log" (English in the Turkish column =  |
| #911 | SITE-R1 (#725): corporate site home (TR + EN), one look with the app, technical SEO | claude/clever-thompson-awnwcc | de8d1065 | 99 | MERGEABLE | [CLAUDE] **REJECTED by the owner (27 Nov 05:45 TRT, after reviewing the site preview):** colours, liquid glass |
| #922 | feat(S1-182): deal value and currency on a CRM opportunity (#873) | claude/clever-thompson-awnwcc | 21cc2ee8 | 6 | CONFLICTING | [CLAUDE] **REJECTED @a5291ed9** (diff reviewed, T3: `crm/pipeline.ts` +36, migration 141, M234, 80 test lines; |
| #936 | S1-189: CRM approval queue for money-out resolutions | claude/clever-thompson-awnwcc | a466d28e | 9 | CONFLICTING | [CLAUDE] **REJECTED @3a097184** (diff reviewed, T3: `server/crm/approvals.ts` +123, mig 140, mount in `app.ts` |
| #937 | feat(dmc): own-domain right, operator switch and TXT verification (S1-048) | claude/clever-thompson-awnwcc | 0ecdf693 | 9 | CONFLICTING | [CLAUDE] **REJECTED** @`3757a6e6` (diff reviewed, T3). Graphify review is complete (gate pass, 0 blocking), an |
| #959 | UI-CRM-2 (#944): customer 360 on the account, booking cases, support | ui/claude-pc-lang-1 | b679d19d | 10 | MERGEABLE | [CLAUDE] **REJECTED @`4b2b7c49`** (diff reviewed; web green; Graphify gate pass, 0 blocking). Structure is rig |
| #1012 | Department monitors 2: operations + commercial counts that open their own list (S1-199) | feature/dept-mon-1 | e170c748 | 7 | MERGEABLE | [CLAUDE] **REJECTED @`0cf4b068`** (diff reviewed, T3; server + web green, 0 skips; Graphify gate pass, 0 block |
| #1235 | feat(atlas): K2 setAllotment on the owner-assistant path with range undo (#1227) | claude/clever-thompson-awnwcc | e126dd2d | 21 | MERGEABLE | [CLAUDE] **REJECTED @f9d57361** — my 11:29Z map was wrong: base does **not** have #1233 yet. This branch still |
| #1273 | TOUR-OPS-2 (#1240): guide voucher sale + guide cash, audited, no ledger posting | feature/tour-ops-1 | 8181a91b | 10 | MERGEABLE | JARVIS-G re-submit of PR #1273 @ f4412b33 — the only REJECTED item is closed. |
| #1284 | UI (#1207 E): shared list/report filter panel (reservations, sales report) | ui/claude-pc-aipkg | 3fb8f9b2 | 24 | MERGEABLE | [CLAUDE] **REJECTED @ `a82a78af`** (diff reviewed, T3). Good base: saved filters, URL state, formula-safe filt |
| #1294 | UI (#1127): ATLAS did feed + undo, policy, emergency stop | ui/claude-pc-listfilter | b206cdcf | 22 | MERGEABLE | [CLAUDE] **REJECTED @ `a12bd346`** (diff reviewed, T3). Routes match PR #1172's real shapes, 404 shows a muted |
| #1297 | UI (#898): owner param removed, S1-254 note, acceptance table | ui/claude-pc-atlasauto | 9d26eed9 | 14 | MERGEABLE | [CLAUDE] **REJECTED @ `4454a0ce`** (diff reviewed, T3; small fixes). No `ownerAgencyId` left in `web/contract- |
| #1302 | UI (#1131): development requests, requester list + owner decisions | ui/claude-pc-own-1b | a666dd86 | 19 | MERGEABLE | [CLAUDE] **REJECTED @ `7afd5c57`** (diff reviewed, T3). Routes match PR #537, 404 shows a muted note naming #5 |
| #1418 | UI (#1412): UI-COMPACT-1 compact hotel detail, row menus, small toast, density | ui/claude-pc-toursearch | 5b5fe206 | 19 | MERGEABLE | [CLAUDE] **REJECTED @5b5fe206.** |

## 5. HOLD - a reviewer asked for something

| PR | title | base | head | files | mergeable | verdict line |
| --- | --- | --- | --- | --- | --- | --- |
| #510 | docs(qa): #321 operator sidebar + Hotelbeds test visibility evidence | claude/clever-thompson-awnwcc | d03f8414 | 19 | MERGEABLE | [CHATGPT][R2 REVIEW] HOLD — Claude ACCEPTED docs-only, but R2 requires explicit spec section and test IDs. Als |
| #525 | Localize the operator sidebar and Arabic mobile drawer | claude/clever-thompson-awnwcc | 7119cb82 | 13 | CONFLICTING | [CHATGPT][VERIFY] 23 Nov 2026 03:41 TRT |
| #565 | AG8 4CARE slice B: approval-gated CRM follow-up drafts | feature/ag8-4care-a | e6a70f8e | 7 | MERGEABLE | [CHATGPT][VERIFY] exact HEAD 2cfb8b3e33a8f013195613464edd5c8eb2bd6cd8: server SUCCESS (45172281074), web SUCCE |
| #611 | feat(rr4): RR-S1-08 benchmark gate pure core + M154 | claude/clever-thompson-awnwcc | a0def960 | 5 | CONFLICTING | [CHATGPT][VERIFY] b6cfba91661d95dca7956fee2c9e58abed2b5ebf / server 45325548908 CANCELLED; web 45325548776 PAS |
| #620 | UI-3: Style AI Center tabs and compact agent cards | claude/clever-thompson-awnwcc | 3760a61e | 21 | MERGEABLE | [CHATGPT][VERIFY] exact HEAD 3760a61eb5a86d0b0cb3e3c2d1e9a5c07815e4b0 / server not observed / web PASS 4543957 |
| #631 | feat(rr8): buyer continuity guard for rebooking (S1-134 / RR-S1-07) | claude/clever-thompson-awnwcc | bf58a6ef | 5 | CONFLICTING | [CHATGPT][VERIFY] exact head 445d41a064dbb22356447f441f5e84b53eb40bd4 / server PASS 45392169570 / web PASS 453 |
| #634 | test(out1b): S4-006/S4-007 clauses missed by out1a — disabled customer 401, per-key 429, same-a | feature/out2b-sandbox-key | 9c501d0e | 3 | MERGEABLE | [CHATGPT][VERIFY] exact HEAD 9c501d0e9ca72296d0fb2e7bfadc43cb29580364 / server PASS 45401701961 / web not obse |
| #660 | S1-194/S1-195: AI panel answer sources + today's EUR cost | claude/clever-thompson-awnwcc | 6daff488 | 12 | MERGEABLE | VERIFY / head c9cb1d63b3208d55431c06fc6f38d5e48ca31eff / server PASS 45516950390 / web PASS 45516950411 / muta |
| #698 | test(crm): pin S1-185/S1-187 case gaps with mutants M116-M119 | feature/crm4b-complaint-mail | e4b7ccb4 | 9 | MERGEABLE | [CLAUDE] HOLD, not accepted @6df8d99. The PR base is feature/crm4b-complaint-mail (#492, draft), not claude/cl |
| #700 | test(map-cov): S4-003 / S4-013 coverage map and S4-003 id tags (#683) | claude/clever-thompson-awnwcc | 0ecacf6b | 2 | MERGEABLE | VERIFY / HEAD 0ecacf6b764f91019f117a83cd89f08b1b4063d8 / server PASS 45590626126 / web not triggered / mutatio |

## 6. CONFLICTING at this base

`CONFLICTING` is GitHub's own computation at snapshot time. For docs-only PRs the usual single
conflicted file is the generated `docs/CODEMAP.md`, which base owns and which the codemap workflow
force-refreshes; such a branch needs `git checkout origin/<base> -- docs/CODEMAP.md`, not a content
merge. Confirm with
`git merge-tree --write-tree --name-only origin/<base> origin/<branch>` before resolving anything by
hand, and never resolve `tests/ci/ci3-baseline.json` from another lane's branch.

| PR | title | head | files | verdict |
| --- | --- | --- | --- | --- |
| #217 | perf(search): memoise eligibility and fold auth queries (SEARCH-PERF, M83) | 9bea898a | 10 | ACCEPTED |
| #230 | U5a operator DMC onboarding | 77b15d2e | 9 | none |
| #233 | C2b — operator sets DMC credit limit, currency, due days (S1-030) | 370f7a9f | 8 | ACCEPTED |
| #315 | CI-8: 'mutation' label triggers an exact-head affected-mutation run | 44658edb | 5 | none |
| #339 | feat(s4-7): supplier call log + performance report + late-call alert (#318) | b48c0bd9 | 8 | REJECTED |
| #350 | AG2: 4GUARD allotment and credit guard agent | 5b69ade2 | 8 | ACCEPTED |
| #389 | CRM3 UI reminder rules | 59d85c3c | 10 | none |
| #404 | Add DMC onboarding UI for platform operators | 4a022dfc | 4 | ACCEPTED |
| #419 | F4 UI: TOTP sign-in, enrolment and admin controls | b1a223b8 | 9 | ACCEPTED |
| #431 | fix(ai): model id must belong to the active provider (#409) | c474ca01 | 5 | ACCEPTED |
| #436 | PRIV1: guest data retention + irreversible anonymisation (S1-120) | 96e6d0b5 | 10 | ACCEPTED |
| #459 | AIC1: AI cost metered to operator ledger, operator-only visibility (S1-216/S1-217) | d4c23190 | 3 | ACCEPTED |
| #460 | feat(aic2): per-DMC AI package fee invoice and model tier cap — S1-218/S1-219 | bf665fb7 | 10 | REJECTED |
| #465 | feat(crm4a): booking cases — stage flow, SLA escalation, identity masking (S1-185/S1-187) | eea210ad | 8 | REJECTED |
| #469 | SEC1 S1-121: mask guest PII in lists and exports (spec) | aaa29e0c | 8 | ACCEPTED |
| #470 | test(search): S1-215 first results cold and warm inside the S1.24 target (SR1) | 7c79848e | 2 | ACCEPTED |
| #478 | FX2 S1-097/S1-098: memory-read FX rates and manual pin with expiry + audit | d0c94d2c | 6 | ACCEPTED |
| #485 | MA1: approval-only agent actions and one conversation record per channel (S1-206, S1-207) | a8e7f40c | 8 | ACCEPTED |
| #492 | feat(crm4b): complaint mail -> booking case with triage and idempotency (S1-186) | bacd8aad | 11 | none |
| #497 | feat(out1a): outbound API v1 — API keys, per-key rate limit, product isolation, markup (S4-006/ | 26bd241f | 9 | ACCEPTED |
| #500 | feat(map1): supplier hotel mapping engine with sale gate and daily operator notice (S4-011..013 | c2207fb7 | 14 | ACCEPTED |
| #503 | feat(map2): suspicious-match alerts and freeze crisis flow (S4-014, S4-015) | 7a866fae | 20 | ACCEPTED |
| #504 | OUT2: idempotent outbound API booking with credit-approval chain (S4-008, S4-009) | e1bb0b9d | 11 | ACCEPTED |
| #506 | test(map3): red specs for customer-side mapping check (S4-016) | 224b566e | 14 | none |
| #509 | feat(map2b): feed the supplier quote into supplier_hotels (S4-014b) | a00e16ad | 20 | none |
| #522 | [TASK][JARVIS-D] AI5 assistant conversation + tenant isolation (S1-176) | 8ad9454f | 14 | none |
| #525 | Localize the operator sidebar and Arabic mobile drawer | 7119cb82 | 13 | HOLD |
| #537 | feat(ai6): development request box server + M144 killing test (S1-177) | 0e00f477 | 7 | ACCEPTED |
| #539 | HB-GRANT: operator opens Hotelbeds to chosen DMCs and sub-agencies via distribution rules (#527 | 9c54809f | 11 | ACCEPTED |
| #543 | Localize the agency panel in EN, TR, AR, and RU | e03329cf | 8 | REJECTED |
| #547 | Localize operator and DMC navigation in EN, AR, and RU | 79969133 | 22 | ACCEPTED |
| #551 | FL1a flight contracts: schema 128, admin form route, owner and permission gate (S1-150, S1-153  | 1d5ae522 | 7 | ACCEPTED |
| #560 | AI3: assistant record changes need user approval; loss-making is owner-only (S1-174, M148) | d5d26d03 | 24 | REJECTED |
| #590 | AG8 4CARE slice C: AI Center card, run route and daily brief (#568) | d49fbcc7 | 38 | ACCEPTED |
| #594 | GL9b Keep 4ATLAS chat compact | b7846dd7 | 6 | ACCEPTED |
| #599 | UI-5: Preserve search state and open search and booking screens in new windows | 39a7ff9f | 4 | ACCEPTED |
| #604 | Move language, theme, and logout into the header user menu | 3b251f2b | 25 | ACCEPTED |
| #608 | feat(suppliers): S4-001 generic supplier adapter contract + TEST mock supplier | 13b75eb6 | 6 | ACCEPTED |
| #611 | feat(rr4): RR-S1-08 benchmark gate pure core + M154 | a0def960 | 5 | HOLD |
| #616 | test(server): S1-138 e-mail-only reminder invariant (RR7) | cfc56140 | 4 | ACCEPTED |
| #624 | feat(cache2): analysis-selected supplier offer cache (S4-021) | 5537841f | 17 | none |
| #631 | feat(rr8): buyer continuity guard for rebooking (S1-134 / RR-S1-07) | bf58a6ef | 5 | HOLD |
| #648 | test(rr9): RR-S1-10 decision register consistency (docs parity, M163) | 4eb36b0d | 4 | none |
| #650 | UI-2: Localize the sidebar and AI Center | 0907e8a2 | 23 | ACCEPTED |
| #651 | test(finance): S1-094 receivables ageing red spec (step 1 of #387) | ecf09ace | 8 | none |
| #671 | feat(crm5): surveys, scores and low-score alerts (S1-188 #381) | 08591ca2 | 12 | ACCEPTED |
| #676 | S1-030..S1-035 credit chain: the DMC's operator line covers its sub-agencies, the operator deci | 87fa9e01 | 11 | ACCEPTED |
| #690 | S1-204..S1-206: MA2 owner loss warning, critical threshold alerts, sweep wired | 152a6e73 | 8 | ACCEPTED |
| #710 | test(s1-030): operator to DMC credit line takeover from #233 + tenant/auth mutants | 0b93da59 | 10 | ACCEPTED |
| #748 | test(S1-001..S1-003): tenant isolation coverage + mutations M207-M209 | 1a112bd5 | 6 | ACCEPTED |
| #774 | feat(dashboard): role-scoped GET /api/dashboard/summary (DASH-1 S1.11/S1-111/S1-114) | 617f02b3 | 4 | ACCEPTED |
| #780 | test(s1-004): pin BED4BOOK brand in voucher/proforma file metadata | 9e7b8ad4 | 6 | ACCEPTED |
| #792 | feat(s1-102): per-contract payout date override (#766) | 380f6d85 | 8 | ACCEPTED |
| #832 | PILOT-ZERO-OFFERS: why pilot searches return 0 offers and the DMC menu is empty (#826) | cbd53b0e | 1 | none |
| #845 | docs(guides): operator pilot guide TR/EN (#839) | ba826417 | 1 | none |
| #851 | docs(guides): pilot staging setup runbook — DMC modules, FX, contract, publish (#848) | 7f06be55 | 1 | ACCEPTED |
| #862 | docs(analysis): four-language inventory of the hard-coded strings in web/ (#858) | 8d5e09e5 | 1 | ACCEPTED |
| #917 | feat(voucher-i18n): document-language voucher + proforma fixed texts (S1-072) | c05a62ea | 6 | ACCEPTED |
| #921 | CI-19 warm up search smoke and remeasure p95 once | fd2d2bbb | 4 | ACCEPTED |
| #922 | feat(S1-182): deal value and currency on a CRM opportunity (#873) | 21cc2ee8 | 6 | REJECTED |
| #924 | ONB-OWN-I18N: TR/EN/AR/RU string table for DMC onboarding and ownership screens (#899) | 9bae5660 | 1 | ACCEPTED |
| #926 | test+feat(crm): customer 360 turnover, look-to-book and drop alerts (S1-180/181, #689) | b15a356d | 7 | ACCEPTED |
| #936 | S1-189: CRM approval queue for money-out resolutions | a466d28e | 9 | REJECTED |
| #937 | feat(dmc): own-domain right, operator switch and TXT verification (S1-048) | 0ecdf693 | 9 | REJECTED |
| #941 | CI-21: Enforce zero skipped tests in server and web CI | 84c90742 | 5 | ACCEPTED |
| #945 | docs(pilot): transfer pilot scenarios S26-S32 for transfer sale and operations (#919) | 115cf46c | 1 | ACCEPTED |
| #954 | CI-22: Warm up search before measuring perf smoke p95 | d0d11ea0 | 4 | none |
| #962 | PILOT-ONB: DMC / sub-agency onboarding pilot scenarios S61-S72 (S1.5, S1-040..048, S1-257) | 0bce83a3 | 1 | none |
| #999 | Department monitors: reservations + finance counts that open their own list (S1-199) | 153724ac | 8 | ACCEPTED |
| #1001 | fix(s1-190): seed crm in the DMC role template so CRM is reachable for DMC users | 5c27530e | 5 | ACCEPTED |
| #1019 | TRF-CANCEL-1: cancel a sold transfer, reverse the shared journal, uploader fee + ops job follow | a9ff5f87 | 7 | ACCEPTED |
| #1020 | fix(trf-ops): #943 review fixes — crew role, inactive resources, §7 mail under savepoint (S1-26 | c471d221 | 97 | ACCEPTED |
| #1058 | fix(trf-fx): report unavailable currencies instead of dropping transfer offers (S1-260) | 004de6c7 | 5 | ACCEPTED |
| #1148 | feat(trf): job read, fleet edit and greeter clash (S1-263, S1-264) | 8bdaa26d | 5 | none |
| #1158 | UI-OTP-1 minimum (#891): 2FA login second step and enrolment for the staging trial | 5f1b6018 | 13 | ACCEPTED |
| #1230 | AI-PKG-METER-1: per-DMC AI package, usage meter and 80/100 % quota alerts (S2 A1 + A2) | 8db721f6 | 19 | ACCEPTED |
| #1261 | feat(site-apply): public application endpoint + operator application queue (S1.25) | bdf0450f | 8 | ACCEPTED |
| #1316 | LIST-FILTER-API-2 (#1287): server filters for finance, CRM, agencies/users, reports + filtered  | fb52919e | 18 | none |

## 7. No verdict (89 non-draft PRs)

Not listed row by row: a no-verdict PR has no merge decision to record, and the list would be stale
by the next merge. Two sub-classes are worth naming:

- docs-only PRs in the SERHAT lane: base + non-draft + `mergeable = MERGEABLE` is the real gate,
  because no workflow selects `docs/**` - `actions/runs?head_sha=<sha>` returns `total_count: 0` and
  only the `Graphify` check exists. Never record "CI missing" on one of those as a red flag.
- code PRs: they need a `server` or `web` run at the exact head before any verdict.

## 8. How to refresh this table

```bash
# one sweep, three pages, ~60 s
gh api graphql -f query='{ repository(owner:"kosker-07", name:"Book4me") {
  pullRequests(states: OPEN, first: 60) { nodes { number isDraft mergeable headRefOid changedFiles
    comments(last:8){ nodes { createdAt body } } } } } }'
```

Re-run instead of editing rows: `mergeable` answers UNKNOWN for about a minute after any merge, and
a single merge invalidates several rows at once (squash merges rewrite the head of every stacked
child).
