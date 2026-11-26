# M1 PR triage 2 — every open PR at base `a39becf4`

Snapshot: 2026-11-26T18:34Z (data collected 18:32-18:34Z). Base `a39becf4` (`claude/clever-thompson-awnwcc`). Refresh of
`docs/analysis/M1_PR_TRIAGE.md` (#1007 / PR #1017). Docs only; no code, no spec file touched.

## 0. Refreshed 2026-11-26T23:45Z — superseded counts

`docs/analysis/M1_TRIAGE_3.md` (PR #1169, issue #1167) is the current snapshot. It measures the same rows at base
`a924b72` and keeps this doc's scope keywords, so the two are comparable one row at a time. Headline delta:

| metric | this doc (18:34Z, `a39becf4`) | triage 3 (23:36Z, `a924b72`) |
|---|---|---|
| open PRs (all) | 290 | 329 |
| non-draft | 267 | 305 |
| drafts | 23 | 24 |
| V1 (non-draft) | 218 | 263 |
| parked (non-draft) | 49 | 42 |

The V1 +45 against open +39 is a park-side move plus the docs-PR wave: 7 parked PRs left
the open set and ~45 V1 docs PRs were created between the two snapshots (45 - 7 + 1 draft = +39).

One class in triage 3 is new and does not exist here: **superseded by a fold** (a PR whose files are already
carried by #979/#980/#981/#982). It is ranked above any verdict, because such a PR closes without review.
This doc's `ACCEPTED`/`READY` counts therefore read higher than triage 3's `ready` count.

## 1. Scope, source and method

- **Source:** `gh api graphql` on `repository.pullRequests(states: OPEN)` — 290 open PRs, **267 non-draft** and **23 draft**. Each row carries `mergeable`, `headRefOid`, head/base ref, labels and the last 8 comments. No per-PR REST call, so the table is one consistent snapshot.
- **Scope classes** follow the V1 FOCUS list (issue #60 comment 7166408578).
  - `V1` = hotel flow, onboarding, credit/ledger, permissions/2FA/audit, UI, ATLAS read+propose,
    CRM, corporate site, transfer, pre-live gates, docs.
  - `parked` = flights, packages/tours, Rebooking/RateRelay, mapping, outbound API, cache,
    real suppliers incl. Hotelbeds, agent autonomy (4DESK/4SCOUT/4GUARD/4LEDGER/4LINK/4CARE).
  - Classification is **keyword-based on title + head branch + labels**, so a PR whose title does
    not name its area can be mis-bucketed. The matched keyword is not shown in the table; the
    rule list above is the audit trail.
- **Verdict** = the newest comment whose first line carries `ACCEPTED`, `REJECTED` or `HOLD`, or
  starts with `[CHATGPT][R2 REVIEW]` or `[CHATGPT][VERIFY]`. `-` means no verdict in the last 8
  comments of that PR.
- **Verdict sha = head?** compares the head sha with the sha named in the verdict body: `yes`,
  `no (@xxxxxxxx)` (first sha token found), or `no sha`.
- **Covering task** = a `task:*` label and/or an issue ref parsed from the PR body
  (`BRING-UP #N`, `Closes/Fixes/Refs #N`, `[TASK] ... #N`). Where the body names nothing but a
  known bring-up exists, it is added manually: #292/#652/#658 -> **#1069** (BRING-UP-X),
  #233/#710 -> **#1070** (S1-030-UP, supersedes #233).

## 2. Counts

| metric | count |
|---|---|
| open PRs (all) | 290 |
| non-draft | 267 |
| drafts (excluded from table) | 23 |
| V1 (non-draft) | 218 |
| parked (non-draft) | 49 |
| V1 ACCEPTED (any state) | 114 |
| V1 ACCEPTED + clean + verdict-sha=head (**READY to merge**) | 35 |
| V1 CONFLICTING (dirty) | 28 |
| V1 dirty with NO bring-up task | 20 |
| V1 REJECTED | 18 |
| V1 with no verdict | 70 |

## 3. Table (non-draft PRs)

| PR | title | scope | last verdict | verdict sha = head? | mergeable | covering task |
|---|---|---|---|---|---|---|
| #217 | perf(search): memoise eligibility and fold auth queries (SEARCH-PERF, M83) | V1 | ACCEPTED 11-22 09:36 | no (@0dd9881d) | MERGEABLE | none |
| #230 | U5a operator DMC onboarding | V1 | - | - | CONFLICTING | none |
| #233 | C2b — operator sets DMC credit limit, currency, due days (S1-030) | V1 | ACCEPTED 11-20 18:36 | yes | CONFLICTING | #1070 (S1-030-UP, supersedes) |
| #292 | feat(stop-sale): date × room stop-sale for hotels (S1-021, migration 084, M85) | V1 | ACCEPTED 11-20 16:28 | yes | CONFLICTING | #1069 (BRING-UP-X) |
| #315 | CI-8: 'mutation' label triggers an exact-head affected-mutation run | V1 | - | - | CONFLICTING | #314 |
| #339 | feat(s4-7): supplier call log + performance report + late-call alert (#318) | V1 | REJECTED 11-21 22:30 | yes | CONFLICTING | none |
| #346 | LOG1b: query analytics — demand, lost demand, look-to-book (S4-018) | V1 | ACCEPTED 11-23 02:28 | no (@b496504) | MERGEABLE | none |
| #349 | LOC1: location lookup API for search autocomplete | V1 | ACCEPTED 11-25 19:02 | no (@4d0b9a8) | MERGEABLE | none |
| #369 | feat(tr2a): transfer contract schema 098 and pure validator/planner/scope gate | V1 | ACCEPTED 11-26 17:03 | yes | MERGEABLE | none |
| #389 | CRM3 UI reminder rules | V1 | - | - | MERGEABLE | #384 |
| #404 | Add DMC onboarding UI for platform operators | V1 | ACCEPTED 11-22 01:59 | no sha | CONFLICTING | none |
| #408 | S4.9: quote signing keys separated from SESSION_SECRET (kid rotation) [v2] | V1 | ACCEPTED 11-25 18:30 | no (@fe4bdb8) | MERGEABLE | #240 |
| #419 | F4 UI: TOTP sign-in, enrolment and admin controls | V1 | ACCEPTED 11-22 01:59 | no sha | CONFLICTING | none |
| #423 | test(gl3): 100 concurrent bookings vs 5 allotments — oversell proof (§6) | V1 | ACCEPTED 11-26 07:58 | no (@d091a637) | MERGEABLE | none |
| #431 | fix(ai): model id must belong to the active provider (#409) | V1 | ACCEPTED 11-22 05:57 | yes | CONFLICTING | #409 |
| #435 | GL1: /ready + env validation + startup checks | V1 | ACCEPTED 11-25 16:42 | no (@73daf6c) | MERGEABLE | none |
| #438 | S1-046/S1-064: suspended DMC answers SUSPENDED, closes tenant hosts, stops mai | V1 | ACCEPTED 11-25 23:28 | no (@6e1fb37) | MERGEABLE | none |
| #444 | feat(S1-212): check-in 15:00 and previous-night exception | V1 | ACCEPTED 11-26 00:29 | no (@77638c5) | MERGEABLE | none |
| #447 | S1-210 residence country: stored apart from nationality, pricing stays nationa | V1 | ACCEPTED 11-26 00:29 | no (@84f2c09) | MERGEABLE | none |
| #459 | AIC1: AI cost metered to operator ledger, operator-only visibility (S1-216/S1- | V1 | ACCEPTED 11-25 04:30 | yes | CONFLICTING | none |
| #465 | feat(crm4a): booking cases — stage flow, SLA escalation, identity masking (S1- | V1 | - | - | CONFLICTING | none |
| #469 | SEC1 S1-121: mask guest PII in lists and exports (spec) | V1 | ACCEPTED 11-26 18:31 | yes | MERGEABLE | none |
| #470 | test(search): S1-215 first results cold and warm inside the S1.24 target (SR1) | V1 | ACCEPTED 11-22 15:26 | no (@607621c) | CONFLICTING | none |
| #478 | FX2 S1-097/S1-098: memory-read FX rates and manual pin with expiry + audit | V1 | ACCEPTED 11-22 15:26 | no (@2d29ff3) | MERGEABLE | none |
| #484 | CI-11: codemap structural shrink with real headroom (#479) | V1 | ACCEPTED 11-26 17:29 | yes | MERGEABLE | none |
| #485 | MA1: approval-only agent actions and one conversation record per channel (S1-2 | V1 | ACCEPTED 11-22 14:28 | yes | CONFLICTING | none |
| #490 | AI1: assistant acts only within the user's permission and scope (S1-170, S1-17 | V1 | ACCEPTED 11-22 15:26 | yes | MERGEABLE | none |
| #491 | GL2b: weekly restore drill inside Railway (script + runbook) | V1 | ACCEPTED 11-26 00:29 | no (@0b0c19e) | CONFLICTING | none |
| #492 | feat(crm4b): complaint mail -> booking case with triage and idempotency (S1-18 | V1 | - | - | MERGEABLE | none |
| #493 | AI2: operator-controlled assistant enablement with DMC quota and scope limits  | V1 | - | - | MERGEABLE | none |
| #503 | feat(map2): suspicious-match alerts and freeze crisis flow (S4-014, S4-015) | V1 | REJECTED 11-22 21:26 | no (@5dd312b) | CONFLICTING | none |
| #509 | feat(map2b): feed the supplier quote into supplier_hotels (S4-014b) | V1 | - | - | CONFLICTING | none |
| #517 | AI4: assistant audit names the acting user, AI cost per user (S1-175) | V1 | ACCEPTED 11-23 09:28 | no (@86b8de1) | MERGEABLE | none |
| #522 | [TASK][JARVIS-D] AI5 assistant conversation + tenant isolation (S1-176) | V1 | - | - | CONFLICTING | none |
| #524 | docs(analysis): DOC-I18N review of contract, proforma and voucher texts (EN/AR | V1 | HOLD 11-25 15:29 | yes | MERGEABLE | none |
| #525 | Localize the operator sidebar and Arabic mobile drawer | V1 | VERIFY 11-23 00:42 | yes | CONFLICTING | #514 |
| #531 | docs(analysis): GL11 go-live owner pack — production env, DNS cutover, owner a | V1 | HOLD 11-25 15:29 | yes | MERGEABLE | none |
| #537 | feat(ai6): development request box server + M144 killing test (S1-177) | V1 | ACCEPTED 11-23 08:27 | no (@cf23fed) | CONFLICTING | none |
| #540 | docs(demo1): staging demo/test data walkthrough pack (#534) | V1 | HOLD 11-25 03:12 | yes | MERGEABLE | none |
| #543 | Localize the agency panel in EN, TR, AR, and RU | V1 | REJECTED 11-23 03:27 | yes | MERGEABLE | #536 |
| #547 | Localize operator and DMC navigation in EN, AR, and RU | V1 | ACCEPTED 11-23 04:29 | yes | MERGEABLE | none |
| #548 | docs(analysis): MKT1 competitor feature-gap note for B2B DMC booking (#535) | V1 | HOLD 11-25 02:58 | yes | MERGEABLE | none |
| #560 | AI3: assistant record changes need user approval; loss-making is owner-only (S | V1 | REJECTED 11-23 11:27 | no (@5ade346) | CONFLICTING | none |
| #586 | S4-004: supplier TEST sale goes through the exact margin chain (IN3) | V1 | VERIFY 11-24 09:41 | yes | MERGEABLE | #582 |
| #591 | UI-8: Tablet sidebar rail/drawer + UI-10: Design tokens | V1 | REJECTED 11-23 18:27 | yes | MERGEABLE | none |
| #594 | GL9b Keep 4ATLAS chat compact | V1 | ACCEPTED 11-23 20:29 | yes | CONFLICTING | #566 |
| #596 | UI-8: Tablet sidebar rail/drawer (1024px breakpoint) | V1 | REJECTED 11-23 22:26 | yes | MERGEABLE | none |
| #597 | UI-10: Design tokens (spacing, radius, type scale, colours as CSS variables) | V1 | REJECTED 11-23 22:26 | yes | MERGEABLE | none |
| #599 | UI-5: Preserve search state and open search and booking screens in new windows | V1 | ACCEPTED 11-23 23:28 | yes | MERGEABLE | #579 |
| #602 | VCH-SL (S4.14): per-supplier voucher supplier line, operator-only | V1 | VERIFY 11-24 00:41 | no (@c15bd530) | MERGEABLE | none |
| #604 | Move language, theme, and logout into the header user menu | V1 | ACCEPTED 11-24 07:29 | yes | MERGEABLE | none |
| #608 | feat(suppliers): S4-001 generic supplier adapter contract + TEST mock supplier | V1 | VERIFY 11-25 05:41 | no (@0db3e525) | CONFLICTING | none |
| #611 | feat(rr4): RR-S1-08 benchmark gate pure core + M154 | V1 | VERIFY 11-24 05:41 | no (@b6cfba91) | CONFLICTING | none |
| #614 | feat(rr5): S1-136 price freshness contract (3600 s, STALE_SNAPSHOT) | V1 | VERIFY 11-25 05:41 | no (@56e2bd86) | MERGEABLE | none |
| #615 | RR2: immutable bid records, bidder anonymity, buyer lock (#488) | V1 | VERIFY 11-25 04:37 | no (@c67c02f) | MERGEABLE | none |
| #616 | test(server): S1-138 e-mail-only reminder invariant (RR7) | V1 | ACCEPTED 11-24 20:28 | no (@787c3ca) | MERGEABLE | none |
| #620 | UI-3: Style AI Center tabs and compact agent cards | V1 | VERIFY 11-24 17:41 | yes | MERGEABLE | none |
| #621 | feat(rr6): S1-137 same-hotel reservations grouped in the buyer list | V1 | VERIFY 11-24 09:41 | no (@0810915) | MERGEABLE | none |
| #625 | test(S1-023): DMC report, CSV and finance scope isolation | V1 | ACCEPTED 11-24 12:26 | no (@b8f37a0) | MERGEABLE | #622 |
| #634 | test(out1b): S4-006/S4-007 clauses missed by out1a — disabled customer 401, pe | V1 | VERIFY 11-24 17:41 | yes | MERGEABLE | #632 |
| #638 | test(fx): S1-096 ECB background refresh — keep last rate on source failure, no | V1 | ACCEPTED 11-24 20:28 | no (@c7589c4) | MERGEABLE | none |
| #642 | test(s4-005): price-change confirmation and failed-booking release coverage | V1 | ACCEPTED 11-24 20:28 | no (@78839c0) | MERGEABLE | none |
| #648 | test(rr9): RR-S1-10 decision register consistency (docs parity, M163) | V1 | - | - | MERGEABLE | none |
| #650 | UI-2: Localize the sidebar and AI Center | V1 | ACCEPTED 11-25 13:57 | yes | MERGEABLE | none |
| #651 | test(finance): S1-094 receivables ageing red spec (step 1 of #387) | V1 | - | - | MERGEABLE | none |
| #652 | S1-190: gate the CRM reminder API on the module matrix | V1 | ACCEPTED 11-24 22:27 | yes | CONFLICTING | #1069 (BRING-UP-X) |
| #660 | S1-194/S1-195: AI panel answer sources + today's EUR cost | V1 | ACCEPTED 11-25 00:27 | no (@c9cb1d6) | MERGEABLE | none |
| #665 | docs(s4-gap): S4 integration gap table + 6-slice plan (#583) | V1 | ACCEPTED 11-25 02:30 | no (@869cd07) | MERGEABLE | none |
| #670 | docs(ui0): search engine and key screens proposal + 9 HTML/CSS mockups (#576) | V1 | ACCEPTED 11-25 08:27 | no (@955923a) | MERGEABLE | none |
| #671 | feat(crm5): surveys, scores and low-score alerts (S1-188 #381) | V1 | - | - | CONFLICTING | none |
| #675 | S1-045 DMC contract amendment after approval + S1-125 PITR gate | V1 | REJECTED 11-26 18:31 | yes | MERGEABLE | none |
| #676 | S1-030..S1-035 credit chain: the DMC's operator line covers its sub-agencies,  | V1 | ACCEPTED 11-25 19:58 | no (@9095690) | MERGEABLE | #662 |
| #678 | test(S1-097/S1-098/S1-120..S1-122): tie each proven clause to its spec ID | V1 | VERIFY 11-25 04:37 | no (@b358450) | MERGEABLE | #672 |
| #686 | S1-191..S1-193: AI panel record context, tenant scope, approval-only changes | V1 | ACCEPTED 11-25 06:27 | no (@5f0eb93) | MERGEABLE | #663 |
| #690 | S1-204..S1-206: MA2 owner loss warning, critical threshold alerts, sweep wired | V1 | ACCEPTED 11-25 08:27 | no (@d0ab4a8) | CONFLICTING | #680 |
| #698 | test(crm): pin S1-185/S1-187 case gaps with mutants M116-M119 | V1 | HOLD 11-25 14:28 | no (@6df8d99) | MERGEABLE | #694 |
| #699 | docs(analysis): S1 process coverage S1-080..082 / S1-140..142 | V1 | ACCEPTED 11-25 10:27 | no (@8578e76) | MERGEABLE | none |
| #710 | test(s1-030): operator to DMC credit line takeover from #233 + tenant/auth mut | V1 | REJECTED 11-25 19:58 | no (@b253f45) | MERGEABLE | #1070 (S1-030-UP) |
| #713 | test(privacy): S1-070 marketplace privacy + S1-073 CSV masking guards | V1 | ACCEPTED 11-25 23:01 | no (@cc564ed) | MERGEABLE | none |
| #714 | UI-R1: hotel search screen redesign (#709) | V1 | ACCEPTED 11-25 16:03 | yes | MERGEABLE | none |
| #724 | docs(spec-del): S1.2a delete-permission proposal + SPEC-DEL analysis (#722) | V1 | - | - | MERGEABLE | none |
| #727 | docs(analysis): S1-DEPT-GAP gap table for S1-010..S1-013 and S1-204..S1-207 | V1 | - | - | MERGEABLE | none |
| #728 | docs: site copy brief and search engine feature gap (#726) | V1 | - | - | MERGEABLE | none |
| #742 | docs(analysis): I18N-R1 string table for search, filters and dashboard (#736) | V1 | - | - | MERGEABLE | none |
| #747 | SEARCH-F1: search offers carry filter data + facets (S1-170 successor) (#729) | V1 | ACCEPTED 11-26 17:59 | yes | MERGEABLE | none |
| #748 | test(S1-001..S1-003): tenant isolation coverage + mutations M207-M209 | V1 | ACCEPTED 11-25 16:04 | no (@0a7b3c1) | MERGEABLE | none |
| #755 | docs(analysis): V1 pilot demo dataset plan (PILOT-DATA #751) | V1 | - | - | MERGEABLE | none |
| #756 | UI-R2 (#716): app shell redesign + panel/language fixes | V1 | ACCEPTED 11-26 10:34 | yes | MERGEABLE | none |
| #757 | docs(analysis): I18N-R2 filter panel and shell string table (#752) | V1 | ACCEPTED 11-25 17:28 | no (@1473972) | MERGEABLE | none |
| #764 | docs(analysis): V1 pilot acceptance script (PILOT-ACCEPT, #760) | V1 | ACCEPTED 11-25 16:57 | no (@f18c9d3) | MERGEABLE | none |
| #771 | docs(analysis): Turkish owner guide for production setup and cutover (#768) | V1 | ACCEPTED 11-25 17:28 | no (@994aa95) | MERGEABLE | none |
| #772 | PAYSCHED-1 (#765): S1-102 DMC payment schedule read endpoint | V1 | ACCEPTED 11-26 17:59 | yes | MERGEABLE | none |
| #773 | docs(analysis): AR/RU string table for the corporate site (#769) | V1 | ACCEPTED 11-25 17:28 | yes | MERGEABLE | none |
| #774 | feat(dashboard): role-scoped GET /api/dashboard/summary (DASH-1 S1.11/S1-111/S | V1 | REJECTED 11-25 19:02 | no (@6be6851) | MERGEABLE | none |
| #778 | UI-R3 (#721): list tables as a real grid, translated labels, compact row actio | V1 | REJECTED 11-26 10:00 | no (@23bb4511) | MERGEABLE | none |
| #779 | docs(i18n): I18N-AUDIT-1 - EN/TR/AR/RU parity, hard-coded text and RTL audit | V1 | ACCEPTED 11-25 17:57 | no (@3990b8b) | MERGEABLE | none |
| #780 | test(s1-004): pin BED4BOOK brand in voucher/proforma file metadata | V1 | ACCEPTED 11-26 17:59 | yes | MERGEABLE | none |
| #784 | docs(analysis): I18N-KEYS-1 — one filters.* key family for the search filter p | V1 | ACCEPTED 11-25 18:30 | yes | MERGEABLE | none |
| #792 | feat(s1-102): per-contract payout date override (#766) | V1 | ACCEPTED 11-26 00:29 | no sha | MERGEABLE | none |
| #793 | test(SEC-SWEEP-C): tenant 404 sweep for contract, import and currency routes ( | V1 | ACCEPTED 11-25 19:02 | no (@bbec78d) | MERGEABLE | #787 |
| #794 | docs(pilot): step-by-step V1 hotel flow guide for pilot DMC staff | V1 | ACCEPTED 11-25 19:27 | yes | MERGEABLE | none |
| #795 | docs(pilot): sub-agency V1 hotel flow guide (TR + EN) | V1 | ACCEPTED 11-25 19:27 | yes | MERGEABLE | none |
| #797 | docs(spec): S1.12 guest data retention default 48 months (owner decision) | V1 | - | - | MERGEABLE | none |
| #806 | docs(staging): STAGING-CHECK-V1 — 18 pilot scenarios walked on staging, 6 find | V1 | - | - | MERGEABLE | none |
| #807 | UI-R4 (#723): AI Center tabs, compact agent cards, labelled settings | V1 | - | - | MERGEABLE | none |
| #808 | docs(sec-gap): S1-120 guest identity retention default is 48 months | V1 | - | - | MERGEABLE | none |
| #809 | docs(i18n): filter and result-state values EN/TR/AR/RU (#804) | V1 | - | - | MERGEABLE | #804 |
| #810 | docs(pilot): RU and AR sections for the sub-agency guide (#805) | V1 | - | - | MERGEABLE | #805 |
| #812 | SEARCH-F2 (#730): search filter panel from real response data | V1 | ACCEPTED 11-26 00:00 | no (@bb71464) | MERGEABLE | none |
| #815 | test(sec-sweep-b): tenant 404 sweep for booking, voucher and proforma routes ( | V1 | ACCEPTED 11-25 21:31 | no (@b5c1a0d) | MERGEABLE | none |
| #816 | docs(names): visible agent names without the 4 (#813) | V1 | - | - | MERGEABLE | none |
| #817 | docs(pilot-guide-dmc): Russian and Arabic sections (§13, §14) (#814) | V1 | - | - | MERGEABLE | none |
| #818 | test(s1-001): three-panel isolation named test (#789) | V1 | ACCEPTED 11-25 21:32 | no (@1629d35) | MERGEABLE | #789 |
| #822 | docs: staging login check V1 (#811) | V1 | ACCEPTED 11-25 22:00 | no (@343d0dc) | MERGEABLE | none |
| #823 | I18N-ERRTEXT: EN/TR/AR/RU table for every UI error message (#819) | V1 | - | - | MERGEABLE | none |
| #825 | PILOT-SUPPORT: pilot problem reporting, triage, daily check and FAQ (#821) | V1 | - | - | MERGEABLE | none |
| #831 | feat(search): one stay limit — 21 nights default, contract exception, 60 ceili | V1 | ACCEPTED 11-26 01:58 | no (@586c88d8) | MERGEABLE | none |
| #832 | PILOT-ZERO-OFFERS: why pilot searches return 0 offers and the DMC menu is empt | V1 | - | - | MERGEABLE | none |
| #834 | docs(voucher-i18n): voucher PDF, voucher mail and confirmation mail texts in E | V1 | - | - | MERGEABLE | none |
| #835 | docs(guides): one-page M3 preview checklist in Turkish (#828) | V1 | - | - | MERGEABLE | none |
| #836 | test(sec-sweep-a): tenant 404 sweep for admin hotel catalog routes | V1 | ACCEPTED 11-25 22:28 | no (@e4507c41) | MERGEABLE | none |
| #843 | docs(analysis): transactional mail i18n for TR/EN/AR/RU (#837) | V1 | - | - | MERGEABLE | none |
| #844 | docs(analysis): 40-question ATLAS pilot QA set + scoring rule (#838) | V1 | - | - | MERGEABLE | none |
| #845 | docs(guides): operator pilot guide TR/EN (#839) | V1 | - | - | MERGEABLE | none |
| #846 | feat(search): machine-readable result state (ok/no_offer/partial) (#796) | V1 | ACCEPTED 11-25 22:28 | no (@f4a3669f) | MERGEABLE | #796 |
| #851 | docs(guides): pilot staging setup runbook — DMC modules, FX, contract, publish | V1 | ACCEPTED 11-25 23:02 | no (@dc38327) | MERGEABLE | none |
| #852 | docs(guides): Russian and Arabic sections of the operator pilot guide (#850) | V1 | ACCEPTED 11-25 23:02 | no (@42d0835) | MERGEABLE | none |
| #853 | docs(analysis): web i18n parity — missing, copied and hardcoded strings per la | V1 | ACCEPTED 11-25 23:02 | no (@37dce1a) | MERGEABLE | none |
| #854 | test(fx): S1-094/S1-096/S1-097 coverage + daily ECB refresh worker (COV-FX #70 | V1 | ACCEPTED 11-26 00:29 | no (@3444ce3) | MERGEABLE | none |
| #861 | docs(analysis): P0 audit — six of seven P0 issues are DONE at base (#856) | V1 | ACCEPTED 11-25 23:02 | no (@294bb7e) | MERGEABLE | none |
| #862 | docs(analysis): four-language inventory of the hard-coded strings in web/ (#85 | V1 | ACCEPTED 11-25 23:02 | no (@725407b) | MERGEABLE | none |
| #863 | SPO/EB special-offer pricing in search, quote and booking (migration 139, M227 | V1 | ACCEPTED 11-26 01:58 | no (@82eadeb3) | MERGEABLE | none |
| #868 | docs(crm): API gap table for #859 CRM-UI-1 - what the CRM screens can call tod | V1 | ACCEPTED 11-25 23:28 | no sha | MERGEABLE | none |
| #869 | docs(crm): TR/EN/AR/RU string table for the CRM screens (S1.21, S1-180..S1-189 | V1 | ACCEPTED 11-25 23:28 | no sha | MERGEABLE | #865 |
| #870 | docs(pilot): CRM scenarios S19-S25 for the V1 pilot acceptance script (S1.21,  | V1 | ACCEPTED 11-25 23:28 | no sha | MERGEABLE | #867 |
| #871 | CRM-UI-1 (#859): Commercial -> CRM pipeline, reminder rules, customer 360 pane | V1 | ACCEPTED 11-26 10:00 | no (@a561998) | MERGEABLE | none |
| #877 | STAGING-FIX-1 (#830): Finance 390px, ATLAS safe markdown, operator-only agent  | V1 | ACCEPTED 11-26 10:00 | no (@462b94e) | MERGEABLE | none |
| #878 | docs(crm): OpenAPI 3.1 draft for /api/crm, base surface plus proposed paths (S | V1 | - | - | MERGEABLE | none |
| #879 | docs(crm): S1.21 interaction timeline proposal (sources, behaviour, S1-189a..d | V1 | - | - | MERGEABLE | none |
| #894 | DASH-R1 (#732): dashboard - needs action, arrivals, sales vs previous, drill-d | V1 | - | - | MERGEABLE | none |
| #895 | docs(ops-i18n): TR/EN/AR/RU key table for permission, audit, finance and annou | V1 | REJECTED 11-26 00:29 | no (@c04154d4) | MERGEABLE | none |
| #901 | ANN-1 (#886): B2B announcements server — S1-019 | V1 | ACCEPTED 11-26 17:59 | yes | MERGEABLE | none |
| #907 | test(sec): tenant isolation for agency, user, mail and inbound-webhook routes  | V1 | ACCEPTED 11-26 03:58 | no (@cc2f62bd) | MERGEABLE | none |
| #908 | UI-ONB-1 (#896): DMC management list, approval queue, closed-panel completion  | V1 | - | - | MERGEABLE | none |
| #909 | UI-AUDIT-1 (#884): Management - Audit log with filters, paging, before/after | V1 | - | - | MERGEABLE | none |
| #910 | CRM-HISTORY-SETTINGS: S1-184 reminder history + S1-183 DMC own stall days (#87 | V1 | ACCEPTED 11-26 03:58 | no (@f32e7c1e) | MERGEABLE | none |
| #911 | SITE-R1 (#725): corporate site home (TR + EN), one look with the app, technica | V1 | - | - | MERGEABLE | none |
| #913 | feat(finance): collections and pay-outs post to the ledger (FIN-PAY-1, #880) | V1 | ACCEPTED 11-26 06:57 | no (@65cad99d) | MERGEABLE | none |
| #914 | docs(export): screen x format x columns x filters x masking matrix (#892) | V1 | ACCEPTED 11-26 02:56 | no (@30817738) | MERGEABLE | none |
| #917 | feat(voucher-i18n): document-language voucher + proforma fixed texts (S1-072) | V1 | ACCEPTED 11-26 03:58 | no (@56b1c6a5) | MERGEABLE | #847 |
| #920 | REP-EXPORT-1: unified export layer (csv/xlsx/pdf) for reports and lists (#888) | V1 | ACCEPTED 11-26 05:57 | no (@482c1e04) | MERGEABLE | none |
| #921 | CI-19 warm up search smoke and remeasure p95 once | V1 | ACCEPTED 11-26 05:02 | no (@1959aac4) | MERGEABLE | #719 |
| #922 | feat(S1-182): deal value and currency on a CRM opportunity (#873) | V1 | REJECTED 11-26 05:01 | no (@a5291ed9) | MERGEABLE | #873 |
| #923 | docs(trf-i18n): TR/EN/AR/RU string spec for transfer contract, sale and operat | V1 | ACCEPTED 11-26 18:31 | yes | MERGEABLE | none |
| #924 | ONB-OWN-I18N: TR/EN/AR/RU string table for DMC onboarding and ownership screen | V1 | ACCEPTED 11-26 05:02 | no (@4e92aaa0) | MERGEABLE | none |
| #926 | test+feat(crm): customer 360 turnover, look-to-book and drop alerts (S1-180/18 | V1 | ACCEPTED 11-26 15:29 | yes | MERGEABLE | #689 |
| #928 | feat(S1.12): e-mail OTP as a second 2FA method (S1-127/S1-128) (#890) | V1 | ACCEPTED 11-26 09:57 | no (@785ddf07) | MERGEABLE | #890 |
| #932 | feat(S1-128/S1-129): 2FA for every role + 72 h trusted device | V1 | ACCEPTED 11-26 11:59 | no (@4b36c86f) | CONFLICTING | none |
| #933 | feat(trf-sale-1): V1 transfer sale on the shared booking ledger (S1-260..262,  | V1 | REJECTED 11-26 14:00 | yes | CONFLICTING | none |
| #936 | S1-189: CRM approval queue for money-out resolutions | V1 | REJECTED 11-26 07:58 | no (@3a097184) | MERGEABLE | #872 |
| #937 | feat(dmc): own-domain right, operator switch and TXT verification (S1-048) | V1 | REJECTED 11-26 09:28 | no (@3757a6e6) | MERGEABLE | #934 |
| #939 | docs(i18n): TR/EN/AR/RU strings for OTP login step, 2FA settings and e-mail OT | V1 | ACCEPTED 11-26 08:58 | no (@22ff8707) | MERGEABLE | none |
| #941 | CI-21: Enforce zero skipped tests in server and web CI | V1 | ACCEPTED 11-26 09:57 | yes | MERGEABLE | #916 |
| #945 | docs(pilot): transfer pilot scenarios S26-S32 for transfer sale and operations | V1 | ACCEPTED 11-26 10:00 | no (@2e58dca6) | MERGEABLE | none |
| #946 | Language check: no mixed-language text on 24 screens in 4 languages | V1 | - | - | MERGEABLE | none |
| #947 | docs(guides): DMC own-domain guide for operator and DMC, S1-048 (#940) | V1 | ACCEPTED 11-26 10:28 | yes | MERGEABLE | none |
| #949 | docs(pilot): 2FA / e-mail OTP / 72 h trusted-device pilot scenarios S33-S39 (# | V1 | - | - | MERGEABLE | none |
| #953 | docs(i18n): TR/EN/AR/RU strings for customer 360, booking cases and Support (# | V1 | ACCEPTED 11-26 10:28 | yes | MERGEABLE | none |
| #954 | CI-22: Warm up search before measuring perf smoke p95 | V1 | - | - | MERGEABLE | #942 |
| #955 | docs(pilot): S40-S47 ownership and open-for-sale pilot scenarios (S1.26) | V1 | ACCEPTED 11-26 10:28 | yes | MERGEABLE | none |
| #958 | PILOT-FIN: finance pilot scenarios S48-S60 (S1.9, S1.11, S1-019, S1-102, S1-10 | V1 | - | - | MERGEABLE | none |
| #959 | UI-CRM-2 (#944): customer 360 on the account, booking cases, support | V1 | REJECTED 11-26 13:29 | no (@4b2b7c49) | MERGEABLE | none |
| #961 | OWN-1: product ownership without owner selection (S1.26, S1-250..S1-257) | V1 | ACCEPTED 11-26 15:29 | yes | MERGEABLE | #897 |
| #962 | PILOT-ONB: DMC / sub-agency onboarding pilot scenarios S61-S72 (S1.5, S1-040.. | V1 | - | - | MERGEABLE | none |
| #963 | PILOT-PERM: permission template pilot scenarios S73-S82 (S1.2b, S1-014/016/017 | V1 | - | - | MERGEABLE | none |
| #964 | PILOT-CONTRACT: own-contract loading pilot scenarios S83-S94 (hotel, rates, al | V1 | - | - | MERGEABLE | none |
| #970 | HOTEL-INV-CHECK: where stayRestriction() is applied, stop-sale and SPO vs code | V1 | - | - | MERGEABLE | none |
| #972 | docs(v1-trace): V1 spec ID traceability table (#966) | V1 | - | - | MERGEABLE | none |
| #973 | docs(pilot): CRM2 customer-360 and booking-case pilot scenarios S95-S104 (#967 | V1 | - | - | MERGEABLE | none |
| #974 | docs(pilot): PILOT-BOOK search/booking/voucher/cancel scenarios S109-S122 (#97 | V1 | - | - | MERGEABLE | none |
| #979 | docs(lane): pilot scenarios, guides and runbooks (consolidates 26 open docs PR | V1 | - | - | MERGEABLE | none |
| #980 | docs(lane): i18n string tables (consolidates 19 open docs PRs) (#976) | V1 | - | - | MERGEABLE | none |
| #981 | docs(lane): analysis, gap tables, matrices and OpenAPI drafts (consolidates 23 | V1 | - | - | MERGEABLE | none |
| #982 | docs(lane): staging, preview, perf and gate evidence (consolidates 8 open docs | V1 | - | - | MERGEABLE | none |
| #983 | docs(pilot): airport-region pickup minutes for S1-265 (#978) | V1 | - | - | MERGEABLE | none |
| #984 | docs(i18n): transfer pickup/change/cancel mail texts TR/EN/AR/RU (#977) | V1 | - | - | MERGEABLE | none |
| #985 | Operator department membership and per-user permission overrides (S1.2b) | V1 | ACCEPTED 11-26 16:30 | yes | MERGEABLE | none |
| #991 | docs(i18n): four-language strings for department landing pages and monitors (# | V1 | - | - | MERGEABLE | none |
| #992 | docs(pilot): department landing page and monitor pilot scenarios (#989) | V1 | - | - | MERGEABLE | none |
| #993 | docs(pilot): transfer desk guide TR/EN for S1-263..267 (#990) | V1 | - | - | MERGEABLE | none |
| #999 | Department monitors: reservations + finance counts that open their own list (S | V1 | ACCEPTED 11-26 13:29 | no (@21680f15) | MERGEABLE | #986 |
| #1001 | fix(s1-190): seed crm in the DMC role template so CRM is reachable for DMC use | V1 | ACCEPTED 11-26 13:29 | no (@9f41e16a) | MERGEABLE | none |
| #1002 | M2 status: #729/#731 and the SEARCH-GAP top 10 at 93b06085 | V1 | - | - | MERGEABLE | none |
| #1003 | dept route map: 83 operator routes to S1.2 department, module and action | V1 | - | - | MERGEABLE | none |
| #1004 | ui trf e2e plan: 8 transfer screens for #905/#906 (S1-260..269) | V1 | - | - | MERGEABLE | none |
| #1012 | Department monitors 2: operations + commercial counts that open their own list | V1 | REJECTED 11-26 14:27 | no (@0cf4b068) | CONFLICTING | none |
| #1017 | M1 PR triage: 163 product PRs, V1 vs parked, verdict, CI and blocker | V1 | - | - | MERGEABLE | none |
| #1019 | TRF-CANCEL-1: cancel a sold transfer, reverse the shared journal, uploader fee | V1 | ACCEPTED 11-26 17:59 | yes | MERGEABLE | none |
| #1020 | fix(trf-ops): #943 review fixes — crew role, inactive resources, §7 mail under | V1 | ACCEPTED 11-26 17:03 | yes | MERGEABLE | none |
| #1027 | docs(analysis): M3b transfer status — S1-260..269, PR, test, UI and stack orde | V1 | - | - | MERGEABLE | none |
| #1032 | docs(pilot): RU and AR sections of the transfer desk guide (#1029) | V1 | - | - | MERGEABLE | none |
| #1033 | docs(pilot): transfer sale chapter for the DMC and sub-agency pilot guides (#1 | V1 | - | - | MERGEABLE | none |
| #1034 | docs(qa): no-login staging check 2 - login and public pages in TR/EN/AR/RU (#1 | V1 | - | - | MERGEABLE | #1031 |
| #1040 | CI-23 PERF-ISOLATE — one perf measurement at a time on an idle host | V1 | ACCEPTED 11-26 16:30 | yes | MERGEABLE | none |
| #1045 | docs(trf): who sees which transfer area - role x area table + one §8 sentence  | V1 | - | - | MERGEABLE | none |
| #1046 | OPS-DEPT-2: department gate on every remaining operator route (S1-018) | V1 | - | - | MERGEABLE | #995 |
| #1047 | docs(trf): transfer outputs spec - columns, 4-language headers, formats, PDF l | V1 | - | - | MERGEABLE | none |
| #1048 | CI-23/WAVE-9: port #969 mutation wave to base (max-parallel 9, 51 shards in 6  | V1 | ACCEPTED 11-26 16:30 | yes | MERGEABLE | none |
| #1052 | docs(analysis): flex-date search UI keys and pilot scenarios (S1.24 3.2) | V1 | ACCEPTED 11-26 17:04 | no sha | MERGEABLE | none |
| #1053 | docs(analysis): transfer and CRM corporate-site copy, TR/EN/AR/RU, claims-safe | V1 | ACCEPTED 11-26 17:04 | no sha | MERGEABLE | none |
| #1054 | docs(analysis): B2B announcements pilot scenarios S140-S147 + receiver strings | V1 | ACCEPTED 11-26 17:04 | no sha | MERGEABLE | none |
| #1058 | fix(trf-fx): report unavailable currencies instead of dropping transfer offers | V1 | ACCEPTED 11-26 17:59 | yes | MERGEABLE | #2 |
| #1060 | docs(pilot): credit-chain pilot scenarios S161-S170 | V1 | ACCEPTED 11-26 17:29 | yes | MERGEABLE | none |
| #1061 | docs(pilot): security and privacy pilot scenarios S148-S160 | V1 | ACCEPTED 11-26 17:29 | yes | MERGEABLE | #1056 |
| #1062 | docs(pilot): CRM2 pilot scenarios S171-S180 (account 360, booking cases, Suppo | V1 | ACCEPTED 11-26 17:29 | yes | MERGEABLE | #1057 |
| #1067 | docs(trf): audit UI-TRF-1 i18n keys across four languages | V1 | ACCEPTED 11-26 17:59 | no (@ee21ae8c) | MERGEABLE | none |
| #1075 | docs(pilot): PILOT_SETUP kurulum listesi (12 adım, base durumu) | V1 | - | - | MERGEABLE | none |
| #1076 | docs(pilot): 74 BLOCKED senaryo -> acacak PR/issue haritasi | V1 | ACCEPTED 11-26 18:31 | yes | MERGEABLE | none |
| #350 | AG2: 4GUARD allotment and credit guard agent | parked | ACCEPTED 11-22 23:29 | yes | MERGEABLE | none |
| #460 | feat(aic2): per-DMC AI package fee invoice and model tier cap — S1-218/S1-219 | parked | REJECTED 11-22 14:28 | yes | CONFLICTING | none |
| #477 | RR1: pure RateRelay bid rules (USD 10 advantage, equal bids rejected) | parked | ACCEPTED 11-22 15:26 | yes | MERGEABLE | none |
| #497 | feat(out1a): outbound API v1 — API keys, per-key rate limit, product isolation | parked | ACCEPTED 11-23 02:28 | yes | CONFLICTING | #482 |
| #500 | feat(map1): supplier hotel mapping engine with sale gate and daily operator no | parked | ACCEPTED 11-22 19:27 | no (@a407964) | CONFLICTING | none |
| #504 | OUT2: idempotent outbound API booking with credit-approval chain (S4-008, S4-0 | parked | ACCEPTED 11-23 10:28 | yes | CONFLICTING | none |
| #506 | test(map3): red specs for customer-side mapping check (S4-016) | parked | - | - | CONFLICTING | none |
| #510 | docs(qa): #321 operator sidebar + Hotelbeds test visibility evidence | parked | HOLD 11-23 04:38 | no sha | MERGEABLE | none |
| #528 | feat(cache1b): book at the frozen quote FX rates (S4-023) | parked | - | - | MERGEABLE | none |
| #539 | HB-GRANT: operator opens Hotelbeds to chosen DMCs and sub-agencies via distrib | parked | ACCEPTED 11-23 03:27 | no (@7b04c46) | MERGEABLE | none |
| #544 | AG3 4DESK: daily problem-booking list + panel alert (#533) | parked | - | - | MERGEABLE | none |
| #551 | FL1a flight contracts: schema 128, admin form route, owner and permission gate | parked | ACCEPTED 11-25 00:28 | yes | MERGEABLE | none |
| #557 | docs(rr-gap): Rebooking/RateRelay gap table + slice plan (RR-S1-01..10, S1-130 | parked | ACCEPTED 11-23 07:26 | yes | MERGEABLE | none |
| #564 | feat(ag8): 4CARE read-only CRM brief with approval-gated proposals | parked | ACCEPTED 11-23 09:28 | no (@ebc94e8) | MERGEABLE | none |
| #565 | AG8 4CARE slice B: approval-gated CRM follow-up drafts | parked | VERIFY 11-24 01:40 | no (@2cfb8b3e) | MERGEABLE | none |
| #590 | AG8 4CARE slice C: AI Center card, run route and daily brief (#568) | parked | ACCEPTED 11-23 20:29 | no (@8c7cb80a) | CONFLICTING | #568 |
| #595 | docs(hb-cert): Hotelbeds certification checklist (#499 step 1) | parked | - | - | MERGEABLE | none |
| #605 | feat(rr3): S1-133 rebooking revenue share pure core (operator 100%, DMC 50/50) | parked | VERIFY 11-25 05:41 | no (@825a6f1e) | CONFLICTING | none |
| #617 | fix(hotelbeds): allowlist the sandbox hosts, refuse every other host (HB-CERT  | parked | VERIFY 11-24 09:41 | yes | MERGEABLE | none |
| #624 | feat(cache2): analysis-selected supplier offer cache (S4-021) | parked | - | - | CONFLICTING | none |
| #631 | feat(rr8): buyer continuity guard for rebooking (S1-134 / RR-S1-07) | parked | VERIFY 11-25 05:41 | no (@445d41a0) | MERGEABLE | none |
| #641 | feat(hb-cert): schedule the Hotelbeds content sync weekly (G-05, #499) | parked | ACCEPTED 11-24 20:28 | yes | MERGEABLE | none |
| #657 | test(s1-090/s1-095): transfer+flight times and per-country HR parameters | parked | ACCEPTED 11-25 00:27 | no (@68cec22) | MERGEABLE | none |
| #658 | test(S1-091,S1-092): pin tour/guide voucher and supplier e-mail gaps | parked | ACCEPTED 11-26 00:29 | no (@5247c1f) | CONFLICTING | #1069 (BRING-UP-X) |
| #667 | fix(hb-cert): read cancellation windows in destination local time (G-06, #499) | parked | ACCEPTED 11-25 02:30 | yes | MERGEABLE | none |
| #669 | test: pin S1-093 net-fare Flight and S1-103 commercial-rate ledger/approval co | parked | VERIFY 11-25 04:37 | yes | MERGEABLE | none |
| #677 | docs(s1-17-s1-23): gap table for flight contract/net fare/sale and transfer co | parked | ACCEPTED 11-25 04:30 | yes | MERGEABLE | none |
| #687 | docs(s1-16/s1-24): gap table for package search tabs and search rules | parked | ACCEPTED 11-25 06:27 | yes | MERGEABLE | none |
| #700 | test(map-cov): S4-003 / S4-013 coverage map and S4-003 id tags (#683) | parked | ACCEPTED 11-25 10:27 | yes | MERGEABLE | #683 |
| #707 | test(S1-161..163): server pax-room placement rule for flight+hotel packages (S | parked | ACCEPTED 11-25 14:28 | no (@3f5ead7) | MERGEABLE | none |
| #733 | docs(coverage): S1-170..175/S1-177 assistant map — all 7 clauses already pinne | parked | - | - | MERGEABLE | none |
| #740 | docs(spec-ai-auto): A5-A9 department agent autonomy addendum + SPEC-AI-AUTO (# | parked | - | - | MERGEABLE | none |
| #741 | docs(openapi): outbound API v1 draft and route inventory (#737) | parked | - | - | MERGEABLE | none |
| #743 | docs(analysis): COV-SEC S1-120/121/125/126 coverage map (#704) | parked | ACCEPTED 11-25 16:04 | no (@6e27f12) | MERGEABLE | #704 |
| #758 | docs(agents): Claude puts a Graphify code map in every task; workers read only | parked | - | - | MERGEABLE | none |
| #770 | docs(analysis): GATE-MAP — evidence table for the seven pre-live gates (#761) | parked | ACCEPTED 11-25 18:30 | yes | MERGEABLE | none |
| #781 | docs(staging-qa): STAGING-QA-1 pre-flight — 18 pilot scenarios blocked on stag | parked | - | - | MERGEABLE | none |
| #824 | PERF-ICONS: staging icon payload audit, budget and cache rule (#820) | parked | - | - | MERGEABLE | none |
| #860 | docs(analysis): PERM-MATRIX role x module x package x contract-service (#857) | parked | ACCEPTED 11-25 23:02 | no (@876cb6e) | MERGEABLE | none |
| #902 | feat(agency): operator sets a DMC package and contract services (S1.6) | parked | ACCEPTED 11-26 05:57 | no (@b09d35ab) | MERGEABLE | #855 |
| #1010 | docs(trf): 7 transfer gaps mapped to spec, V1 scope and owner tasks | parked | - | - | MERGEABLE | none |
| #1011 | feat(trf-ops): job lookup by booking, region list, missing-flight list (S1-262 | parked | ACCEPTED 11-26 15:29 | yes | MERGEABLE | #1006 |
| #1018 | docs(analysis): package 1 readiness for the 7 Dec owner preview | parked | - | - | MERGEABLE | none |
| #1021 | docs(analysis): map provider decision brief for SEARCH-GAP item 6 | parked | - | - | MERGEABLE | none |
| #1025 | docs(analysis): package 2 readiness map — item, PR, verdict and merge order (# | parked | - | - | MERGEABLE | none |
| #1038 | docs(pilot): package 1 owner preview review sheet (TR) | parked | ACCEPTED 11-26 17:04 | no sha | MERGEABLE | none |
| #1039 | docs(pilot): package 2 owner preview review sheet (TR) | parked | ACCEPTED 11-26 17:04 | no sha | MERGEABLE | none |
| #1059 | UI-TRF-1 (#905): transfer loading, search, booking, flight info | parked | - | - | MERGEABLE | none |
| #1066 | docs(pilot): PILOT_INDEX across S26-S180 with verdict counts and blocked map | parked | ACCEPTED 11-26 17:59 | no (@ab02b0c3) | MERGEABLE | none |

## 4. The three action lists

### 4.1 V1 dirty with NO bring-up task (20)

These are the merge-train blockers nobody has claimed. Each needs a bring-up issue or an
explicit park decision.

| PR | title | mergeable | last verdict |
|---|---|---|---|
| #230 | U5a operator DMC onboarding | CONFLICTING | - |
| #339 | feat(s4-7): supplier call log + performance report + late-call alert (#318) | CONFLICTING | REJECTED 11-21 22:30 |
| #404 | Add DMC onboarding UI for platform operators | CONFLICTING | ACCEPTED 11-22 01:59 |
| #419 | F4 UI: TOTP sign-in, enrolment and admin controls | CONFLICTING | ACCEPTED 11-22 01:59 |
| #459 | AIC1: AI cost metered to operator ledger, operator-only visibility (S1-216/S1-21 | CONFLICTING | ACCEPTED 11-25 04:30 |
| #465 | feat(crm4a): booking cases — stage flow, SLA escalation, identity masking (S1-18 | CONFLICTING | - |
| #470 | test(search): S1-215 first results cold and warm inside the S1.24 target (SR1) | CONFLICTING | ACCEPTED 11-22 15:26 |
| #485 | MA1: approval-only agent actions and one conversation record per channel (S1-206 | CONFLICTING | ACCEPTED 11-22 14:28 |
| #491 | GL2b: weekly restore drill inside Railway (script + runbook) | CONFLICTING | ACCEPTED 11-26 00:29 |
| #503 | feat(map2): suspicious-match alerts and freeze crisis flow (S4-014, S4-015) | CONFLICTING | REJECTED 11-22 21:26 |
| #509 | feat(map2b): feed the supplier quote into supplier_hotels (S4-014b) | CONFLICTING | - |
| #522 | [TASK][JARVIS-D] AI5 assistant conversation + tenant isolation (S1-176) | CONFLICTING | - |
| #537 | feat(ai6): development request box server + M144 killing test (S1-177) | CONFLICTING | ACCEPTED 11-23 08:27 |
| #560 | AI3: assistant record changes need user approval; loss-making is owner-only (S1- | CONFLICTING | REJECTED 11-23 11:27 |
| #608 | feat(suppliers): S4-001 generic supplier adapter contract + TEST mock supplier | CONFLICTING | VERIFY 11-25 05:41 |
| #611 | feat(rr4): RR-S1-08 benchmark gate pure core + M154 | CONFLICTING | VERIFY 11-24 05:41 |
| #671 | feat(crm5): surveys, scores and low-score alerts (S1-188 #381) | CONFLICTING | - |
| #932 | feat(S1-128/S1-129): 2FA for every role + 72 h trusted device | CONFLICTING | ACCEPTED 11-26 11:59 |
| #933 | feat(trf-sale-1): V1 transfer sale on the shared booking ledger (S1-260..262, S1 | CONFLICTING | REJECTED 11-26 14:00 |
| #1012 | Department monitors 2: operations + commercial counts that open their own list ( | CONFLICTING | REJECTED 11-26 14:27 |

### 4.2 V1 with no verdict (70)

Clean or dirty, but the reviewer has never posted ACCEPTED/REJECTED in the last 8 comments.
A merge now would bypass the review gate.

| PR | title | mergeable | covering task |
|---|---|---|---|
| #230 | U5a operator DMC onboarding | CONFLICTING | none |
| #315 | CI-8: 'mutation' label triggers an exact-head affected-mutation run | CONFLICTING | #314 |
| #389 | CRM3 UI reminder rules | MERGEABLE | #384 |
| #465 | feat(crm4a): booking cases — stage flow, SLA escalation, identity masking (S1-18 | CONFLICTING | none |
| #492 | feat(crm4b): complaint mail -> booking case with triage and idempotency (S1-186) | MERGEABLE | none |
| #493 | AI2: operator-controlled assistant enablement with DMC quota and scope limits (S | MERGEABLE | none |
| #509 | feat(map2b): feed the supplier quote into supplier_hotels (S4-014b) | CONFLICTING | none |
| #522 | [TASK][JARVIS-D] AI5 assistant conversation + tenant isolation (S1-176) | CONFLICTING | none |
| #648 | test(rr9): RR-S1-10 decision register consistency (docs parity, M163) | MERGEABLE | none |
| #651 | test(finance): S1-094 receivables ageing red spec (step 1 of #387) | MERGEABLE | none |
| #671 | feat(crm5): surveys, scores and low-score alerts (S1-188 #381) | CONFLICTING | none |
| #724 | docs(spec-del): S1.2a delete-permission proposal + SPEC-DEL analysis (#722) | MERGEABLE | none |
| #727 | docs(analysis): S1-DEPT-GAP gap table for S1-010..S1-013 and S1-204..S1-207 | MERGEABLE | none |
| #728 | docs: site copy brief and search engine feature gap (#726) | MERGEABLE | none |
| #742 | docs(analysis): I18N-R1 string table for search, filters and dashboard (#736) | MERGEABLE | none |
| #755 | docs(analysis): V1 pilot demo dataset plan (PILOT-DATA #751) | MERGEABLE | none |
| #797 | docs(spec): S1.12 guest data retention default 48 months (owner decision) | MERGEABLE | none |
| #806 | docs(staging): STAGING-CHECK-V1 — 18 pilot scenarios walked on staging, 6 findin | MERGEABLE | none |
| #807 | UI-R4 (#723): AI Center tabs, compact agent cards, labelled settings | MERGEABLE | none |
| #808 | docs(sec-gap): S1-120 guest identity retention default is 48 months | MERGEABLE | none |
| #809 | docs(i18n): filter and result-state values EN/TR/AR/RU (#804) | MERGEABLE | #804 |
| #810 | docs(pilot): RU and AR sections for the sub-agency guide (#805) | MERGEABLE | #805 |
| #816 | docs(names): visible agent names without the 4 (#813) | MERGEABLE | none |
| #817 | docs(pilot-guide-dmc): Russian and Arabic sections (§13, §14) (#814) | MERGEABLE | none |
| #823 | I18N-ERRTEXT: EN/TR/AR/RU table for every UI error message (#819) | MERGEABLE | none |
| #825 | PILOT-SUPPORT: pilot problem reporting, triage, daily check and FAQ (#821) | MERGEABLE | none |
| #832 | PILOT-ZERO-OFFERS: why pilot searches return 0 offers and the DMC menu is empty  | MERGEABLE | none |
| #834 | docs(voucher-i18n): voucher PDF, voucher mail and confirmation mail texts in EN/ | MERGEABLE | none |
| #835 | docs(guides): one-page M3 preview checklist in Turkish (#828) | MERGEABLE | none |
| #843 | docs(analysis): transactional mail i18n for TR/EN/AR/RU (#837) | MERGEABLE | none |
| #844 | docs(analysis): 40-question ATLAS pilot QA set + scoring rule (#838) | MERGEABLE | none |
| #845 | docs(guides): operator pilot guide TR/EN (#839) | MERGEABLE | none |
| #878 | docs(crm): OpenAPI 3.1 draft for /api/crm, base surface plus proposed paths (S1. | MERGEABLE | none |
| #879 | docs(crm): S1.21 interaction timeline proposal (sources, behaviour, S1-189a..d) | MERGEABLE | none |
| #894 | DASH-R1 (#732): dashboard - needs action, arrivals, sales vs previous, drill-dow | MERGEABLE | none |
| #908 | UI-ONB-1 (#896): DMC management list, approval queue, closed-panel completion sc | MERGEABLE | none |
| #909 | UI-AUDIT-1 (#884): Management - Audit log with filters, paging, before/after | MERGEABLE | none |
| #911 | SITE-R1 (#725): corporate site home (TR + EN), one look with the app, technical  | MERGEABLE | none |
| #946 | Language check: no mixed-language text on 24 screens in 4 languages | MERGEABLE | none |
| #949 | docs(pilot): 2FA / e-mail OTP / 72 h trusted-device pilot scenarios S33-S39 (#92 | MERGEABLE | none |
| #954 | CI-22: Warm up search before measuring perf smoke p95 | MERGEABLE | #942 |
| #958 | PILOT-FIN: finance pilot scenarios S48-S60 (S1.9, S1.11, S1-019, S1-102, S1-104. | MERGEABLE | none |
| #962 | PILOT-ONB: DMC / sub-agency onboarding pilot scenarios S61-S72 (S1.5, S1-040..04 | MERGEABLE | none |
| #963 | PILOT-PERM: permission template pilot scenarios S73-S82 (S1.2b, S1-014/016/017/0 | MERGEABLE | none |
| #964 | PILOT-CONTRACT: own-contract loading pilot scenarios S83-S94 (hotel, rates, allo | MERGEABLE | none |
| #970 | HOTEL-INV-CHECK: where stayRestriction() is applied, stop-sale and SPO vs code ( | MERGEABLE | none |
| #972 | docs(v1-trace): V1 spec ID traceability table (#966) | MERGEABLE | none |
| #973 | docs(pilot): CRM2 customer-360 and booking-case pilot scenarios S95-S104 (#967) | MERGEABLE | none |
| #974 | docs(pilot): PILOT-BOOK search/booking/voucher/cancel scenarios S109-S122 (#971) | MERGEABLE | none |
| #979 | docs(lane): pilot scenarios, guides and runbooks (consolidates 26 open docs PRs) | MERGEABLE | none |
| #980 | docs(lane): i18n string tables (consolidates 19 open docs PRs) (#976) | MERGEABLE | none |
| #981 | docs(lane): analysis, gap tables, matrices and OpenAPI drafts (consolidates 23 o | MERGEABLE | none |
| #982 | docs(lane): staging, preview, perf and gate evidence (consolidates 8 open docs P | MERGEABLE | none |
| #983 | docs(pilot): airport-region pickup minutes for S1-265 (#978) | MERGEABLE | none |
| #984 | docs(i18n): transfer pickup/change/cancel mail texts TR/EN/AR/RU (#977) | MERGEABLE | none |
| #991 | docs(i18n): four-language strings for department landing pages and monitors (#98 | MERGEABLE | none |
| #992 | docs(pilot): department landing page and monitor pilot scenarios (#989) | MERGEABLE | none |
| #993 | docs(pilot): transfer desk guide TR/EN for S1-263..267 (#990) | MERGEABLE | none |
| #1002 | M2 status: #729/#731 and the SEARCH-GAP top 10 at 93b06085 | MERGEABLE | none |
| #1003 | dept route map: 83 operator routes to S1.2 department, module and action | MERGEABLE | none |
| #1004 | ui trf e2e plan: 8 transfer screens for #905/#906 (S1-260..269) | MERGEABLE | none |
| #1017 | M1 PR triage: 163 product PRs, V1 vs parked, verdict, CI and blocker | MERGEABLE | none |
| #1027 | docs(analysis): M3b transfer status — S1-260..269, PR, test, UI and stack order  | MERGEABLE | none |
| #1032 | docs(pilot): RU and AR sections of the transfer desk guide (#1029) | MERGEABLE | none |
| #1033 | docs(pilot): transfer sale chapter for the DMC and sub-agency pilot guides (#103 | MERGEABLE | none |
| #1034 | docs(qa): no-login staging check 2 - login and public pages in TR/EN/AR/RU (#103 | MERGEABLE | #1031 |
| #1045 | docs(trf): who sees which transfer area - role x area table + one §8 sentence (# | MERGEABLE | none |
| #1046 | OPS-DEPT-2: department gate on every remaining operator route (S1-018) | MERGEABLE | #995 |
| #1047 | docs(trf): transfer outputs spec - columns, 4-language headers, formats, PDF lay | MERGEABLE | none |
| #1075 | docs(pilot): PILOT_SETUP kurulum listesi (12 adım, base durumu) | MERGEABLE | none |

### 4.3 V1 READY — ACCEPTED at head + clean (35)

Safe for the merger to take as-is. Merge parents first where a stack is called out in the PR body.

| PR | title | verdict | covering task |
|---|---|---|---|
| #369 | feat(tr2a): transfer contract schema 098 and pure validator/planner/scope gate ( | ACCEPTED 11-26 17:03 | none |
| #469 | SEC1 S1-121: mask guest PII in lists and exports (spec) | ACCEPTED 11-26 18:31 | none |
| #484 | CI-11: codemap structural shrink with real headroom (#479) | ACCEPTED 11-26 17:29 | none |
| #490 | AI1: assistant acts only within the user's permission and scope (S1-170, S1-171) | ACCEPTED 11-22 15:26 | none |
| #547 | Localize operator and DMC navigation in EN, AR, and RU | ACCEPTED 11-23 04:29 | none |
| #599 | UI-5: Preserve search state and open search and booking screens in new windows | ACCEPTED 11-23 23:28 | #579 |
| #604 | Move language, theme, and logout into the header user menu | ACCEPTED 11-24 07:29 | none |
| #650 | UI-2: Localize the sidebar and AI Center | ACCEPTED 11-25 13:57 | none |
| #714 | UI-R1: hotel search screen redesign (#709) | ACCEPTED 11-25 16:03 | none |
| #747 | SEARCH-F1: search offers carry filter data + facets (S1-170 successor) (#729) | ACCEPTED 11-26 17:59 | none |
| #756 | UI-R2 (#716): app shell redesign + panel/language fixes | ACCEPTED 11-26 10:34 | none |
| #772 | PAYSCHED-1 (#765): S1-102 DMC payment schedule read endpoint | ACCEPTED 11-26 17:59 | none |
| #773 | docs(analysis): AR/RU string table for the corporate site (#769) | ACCEPTED 11-25 17:28 | none |
| #780 | test(s1-004): pin BED4BOOK brand in voucher/proforma file metadata | ACCEPTED 11-26 17:59 | none |
| #784 | docs(analysis): I18N-KEYS-1 — one filters.* key family for the search filter pan | ACCEPTED 11-25 18:30 | none |
| #794 | docs(pilot): step-by-step V1 hotel flow guide for pilot DMC staff | ACCEPTED 11-25 19:27 | none |
| #795 | docs(pilot): sub-agency V1 hotel flow guide (TR + EN) | ACCEPTED 11-25 19:27 | none |
| #901 | ANN-1 (#886): B2B announcements server — S1-019 | ACCEPTED 11-26 17:59 | none |
| #923 | docs(trf-i18n): TR/EN/AR/RU string spec for transfer contract, sale and operatio | ACCEPTED 11-26 18:31 | none |
| #926 | test+feat(crm): customer 360 turnover, look-to-book and drop alerts (S1-180/181, | ACCEPTED 11-26 15:29 | #689 |
| #941 | CI-21: Enforce zero skipped tests in server and web CI | ACCEPTED 11-26 09:57 | #916 |
| #947 | docs(guides): DMC own-domain guide for operator and DMC, S1-048 (#940) | ACCEPTED 11-26 10:28 | none |
| #953 | docs(i18n): TR/EN/AR/RU strings for customer 360, booking cases and Support (#95 | ACCEPTED 11-26 10:28 | none |
| #955 | docs(pilot): S40-S47 ownership and open-for-sale pilot scenarios (S1.26) | ACCEPTED 11-26 10:28 | none |
| #961 | OWN-1: product ownership without owner selection (S1.26, S1-250..S1-257) | ACCEPTED 11-26 15:29 | #897 |
| #985 | Operator department membership and per-user permission overrides (S1.2b) | ACCEPTED 11-26 16:30 | none |
| #1019 | TRF-CANCEL-1: cancel a sold transfer, reverse the shared journal, uploader fee + | ACCEPTED 11-26 17:59 | none |
| #1020 | fix(trf-ops): #943 review fixes — crew role, inactive resources, §7 mail under s | ACCEPTED 11-26 17:03 | none |
| #1040 | CI-23 PERF-ISOLATE — one perf measurement at a time on an idle host | ACCEPTED 11-26 16:30 | none |
| #1048 | CI-23/WAVE-9: port #969 mutation wave to base (max-parallel 9, 51 shards in 6 wa | ACCEPTED 11-26 16:30 | none |
| #1058 | fix(trf-fx): report unavailable currencies instead of dropping transfer offers ( | ACCEPTED 11-26 17:59 | #2 |
| #1060 | docs(pilot): credit-chain pilot scenarios S161-S170 | ACCEPTED 11-26 17:29 | none |
| #1061 | docs(pilot): security and privacy pilot scenarios S148-S160 | ACCEPTED 11-26 17:29 | #1056 |
| #1062 | docs(pilot): CRM2 pilot scenarios S171-S180 (account 360, booking cases, Support | ACCEPTED 11-26 17:29 | #1057 |
| #1076 | docs(pilot): 74 BLOCKED senaryo -> acacak PR/issue haritasi | ACCEPTED 11-26 18:31 | none |

## 5. Drafts (23, excluded from the table)

| PR | title | mergeable | updated |
|---|---|---|---|
| #12 | Corporate website Liquid Glass visual refinement | CONFLICTING | - |
| #54 | docs: Claude review — AI-native operations with minimal staffing | MERGEABLE | - |
| #55 | docs: Claude review — incremental AI-native travel distribution and charter/pack | MERGEABLE | - |
| #141 | EXPERIMENT: BED4BOOK × free ThreeUI Community demo | MERGEABLE | - |
| #222 | Analysis: S1.4/S1.10 commercial terms and finance gaps (#207) | MERGEABLE | - |
| #245 | docs(analysis): FL1 flight — Step 2 data model and slice plan | MERGEABLE | - |
| #371 | Compact five-tab search toolbar (#243) | MERGEABLE | - |
| #376 | test(fx): local server suite disables the FX cache like CI (#360) | CONFLICTING | - |
| #383 | LOG1b query analytics UI | CONFLICTING | - |
| #394 | S1-123/S1-124 audit log screens + admin password reset UI | CONFLICTING | - |
| #397 | 4ATLAS follow-up: knowledge base, feedback log, AI inbox, dispatch (#382) | CONFLICTING | - |
| #422 | feat(gl2): weekly backup restore drill with metadata, artifact and alert | CONFLICTING | - |
| #424 | feat(crm1): customer 360 + churn-risk alert (S1-180, S1-181) (#378) | CONFLICTING | - |
| #445 | feat(ag4): 4LEDGER finance agent — read-only ledger tools + approval proposals ( | MERGEABLE | - |
| #553 | docs(qa): HB-GRANT staging QA checklist + local 8/8 evidence (#542) | MERGEABLE | - |
| #554 | Add operator controls for Hotelbeds agency access | MERGEABLE | - |
| #581 | OUT2b: sandbox API key takes no real stock (S4-008d, S4-009e) | CONFLICTING | - |
| #585 | S4-010 credentials encrypted at rest + every supplier call logged (#571) | MERGEABLE | - |
| #649 | test(s1-061/062): DMC mail isolation and credit-chain contract coverage | MERGEABLE | - |
| #668 | FL1c/FL1g flight contract Excel import + charter block booking (S1-151, S1-152) | MERGEABLE | - |
| #927 | CI-19 add a GitHub-hosted fallback for PR checks | MERGEABLE | - |
| #1026 | feat(trf): transfer bookings in the agency and back-office booking lists (S1-261 | MERGEABLE | - |
| #1068 | S1.2b: flexDays date options on search (SRCH-3.2-flex, M292) | MERGEABLE | - |

## 6. Caveats

- `mergeable` is GitHub's cached field; it can read `UNKNOWN` right after a push and flip later.
- Scope is a keyword heuristic. Known noise: a `docs/` PR whose title mentions `supplier` or
  `mapping` lands in `parked` even when the doc is V1 reading. Use the title, not only the class,
  before acting.
- Verdict parsing reads only the **last 8 comments** per PR. An older ACCEPTED that a later
  REJECTED superseded is not visible; the newest wins by construction.
- `no verdict` is not the same as `rejected`: many PRs are simply not reviewed yet.

---

Snapshot commands:

```bash
gh api graphql -f query='{repository(owner:"kosker-07",name:"Book4me"){pullRequests(first:100,
  states:OPEN){nodes{number title isDraft mergeable headRefOid baseRefName labels(first:8){nodes{name}}
  comments(last:8){nodes{createdAt body}}}}}}'   # 3 pages, endCursor
```
