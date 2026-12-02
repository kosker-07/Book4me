# M1 PR triage 3 — every open non-draft PR at base `a924b72`

Snapshot: 2026-11-26T23:36Z (data collected 2026-11-26T23:36Z). Base `a924b72` (`claude/clever-thompson-awnwcc`).
Refresh of `docs/analysis/M1_PR_TRIAGE_2.md` (#1077 / PR #1081). Docs only: no code, no test, no spec file touched.

Base moved after the snapshot: `a924b72` -> `2e00972d`, which is the merge of **#812**
(`ui/claude-pc-search-f2`) at 2026-11-26T23:29:58Z. Every row below is measured at `a924b72`; #812 therefore still
appears as an open PR in the tables. `git diff --stat a924b72 2e00972d -- server web` is not empty, so
re-run §6 before quoting any anchor from a `web/` line at the new base.

## 1. Scope, source and method

- **Source:** `gh api graphql` on `repository.pullRequests(states: OPEN)` — 329 open PRs, **305 non-draft** and
  24 draft. One snapshot, so every row is consistent with every other row. Draft PRs are excluded from the
  tables below.
- **Scope classes** follow the V1 FOCUS list (issue #60 comment 7166408578) and reuse the #1077 keyword rule:
  - `V1` = hotel flow, onboarding, credit/ledger, permissions/2FA/audit, UI, ATLAS read+propose, CRM,
    corporate site, transfer, pre-live gates, docs.
  - `parked` = flights, packages/tours, Rebooking/RateRelay, mapping, outbound API, cache, real suppliers
    (incl. Hotelbeds), agent autonomy (4DESK/4SCOUT/4GUARD/4LEDGER/4LINK/4CARE).
  - The rule is keyword-based on title + head branch + labels, so a PR whose title does not name its area
    can be mis-bucketed. The keyword list above is the audit trail.
- **Lane** is derived from the head branch prefix, because every PR in this repo is authored by the same
  account: `docs/`, `analysis/` -> `Serhat docs`; `ui/claude-pc*` -> `Claude-PC (UI)`; `ui/` -> `UI`;
  `test/` -> `test`; `feature/` -> `feature`; `ci/` -> `ci`; `fix/` -> `fix`.
- **Last [CLAUDE] verdict** = the newest comment in the last 12 whose first line starts with
  `[CLAUDE]`, `[CLAUDE][TECH LEAD]`, `[CHATGPT]`, `VERDICT` or `CHATGPT VERIFY` and carries
  `ACCEPTED`, `REJECTED` or `HOLD`. `-` means none in that window.
- **Verdict sha = head** compares the head sha with the first sha token in the verdict body: `yes`, or
  `no (@xxxxxxxx)`. A `no` means the verdict was written for an older commit and must be re-run at the head.
- **Exact-head server / web** is read from the `server` and `web` GitHub check runs on the PR's current head sha.
  `ok` = success, `fail:perf` = the only failing step is `Basic performance smoke test (search p95 must stay
  under 500 ms)`, `fail:<step>` = another step failed, `cancel` = run cancelled, `-` = no such check run at
  that head (docs-only PRs do not trigger the server or web workflow by path filter).
- **Single blocker** assigns one label per PR, in this precedence: superseded fold -> rejected -> red CI
  -> conflict -> review state -> ready. The precedence matters: a rejected PR that also conflicts is
  listed once, under "author must act".

## 2. Counts

| metric | count |
|---|---|
| open PRs (all) | 329 |
| non-draft (table rows) | 305 |
| drafts (excluded) | 24 |
| V1 (non-draft) | 263 |
| parked (non-draft) | 42 |
| V1 `ready` — accepted at head, clean, no red CI | 31 |
| V1 `merge train (conflict)` — green and accepted but DIRTY | 34 |
| V1 `author (rejected)` | 19 |
| V1 `CI red` (not the perf step) | 7 |
| V1 `CI perf-only` | 14 |
| V1 `review (verdict at older head)` | 44 |
| V1 `review (no verdict)` | 47 |
| V1 superseded by a docs family (#979/#980/#981/#982) | 61 |
| V1 with no server and no web check run at head (docs-only) | 135 |

## 3. Table (non-draft PRs, grouped by single blocker)

### 3.1 Author must act — REJECTED at head

| PR | title | lane | scope | last verdict | verdict sha = head | server / web | single blocker |
|---|---|---|---|---|---|---|---|
| #339 | feat(s4-7): supplier call log + performance report + la... | feature | V1 | REJECTED 11-21 | yes | cancel / ok | author (rejected) |
| #465 | feat(crm4a): booking cases — stage flow, SLA escalation... | feature | V1 | REJECTED 11-26 | yes | ok / ok | author (rejected) |
| #543 | Localize the agency panel in EN, TR, AR, and RU | feature | V1 | REJECTED 11-23 | yes | - / ok | author (rejected) |
| #560 | AI3: assistant record changes need user approval; loss-... | feature | V1 | REJECTED 11-23 | no (@5ade346) | ok / ok | author (rejected) |
| #591 | UI-8: Tablet sidebar rail/drawer + UI-10: Design tokens | feature | V1 | REJECTED 11-23 | yes | - / ok | author (rejected) |
| #596 | UI-8: Tablet sidebar rail/drawer (1024px breakpoint) | feature | V1 | REJECTED 11-23 | yes | - / ok | author (rejected) |
| #597 | UI-10: Design tokens (spacing, radius, type scale, colo... | feature | V1 | REJECTED 11-23 | yes | - / fail:Five-tab compact search browse | author (rejected) |
| #671 | feat(crm5): surveys, scores and low-score alerts (S1-18... | feature | V1 | REJECTED 11-26 | no (@26508617) | ok / ok | author (rejected) |
| #675 | S1-045 DMC contract amendment after approval + S1-125 P... | test | V1 | REJECTED 11-26 | yes | ok / ok | author (rejected) |
| #774 | feat(dashboard): role-scoped GET /api/dashboard/summary... | feature | V1 | REJECTED 11-25 | no (@6be6851) | fail:perf / ok | author (rejected) |
| #778 | UI-R3 (#721): list tables as a real grid, translated la... | Claude-PC (UI) | V1 | REJECTED 11-26 | no (@23bb4511) | fail:CI policy contracts / ok | author (rejected) |
| #922 | feat(S1-182): deal value and currency on a CRM opportun... | feature | V1 | REJECTED 11-26 | no (@a5291ed9) | fail:perf / ok | author (rejected) |
| #933 | feat(trf-sale-1): V1 transfer sale on the shared bookin... | feature | V1 | REJECTED 11-26 | no (@9dd423f7) | - / - | author (rejected) |
| #936 | S1-189: CRM approval queue for money-out resolutions | feature | V1 | REJECTED 11-26 | no (@3a097184) | ok / ok | author (rejected) |
| #937 | feat(dmc): own-domain right, operator switch and TXT ve... | feature | V1 | REJECTED 11-26 | no (@3757a6e6) | ok / ok | author (rejected) |
| #959 | UI-CRM-2 (#944): customer 360 on the account, booking c... | Claude-PC (UI) | V1 | REJECTED 11-26 | no (@4b2b7c49) | fail:CI policy contracts / fail:ATLAS and department agent hea | author (rejected) |
| #1012 | Department monitors 2: operations + commercial counts t... | feature | V1 | REJECTED 11-26 | no (@0cf4b068) | ok / ok | author (rejected) |
| #1093 | FIN-STMT-1: account statement with ledger movements, PD... | feature | V1 | REJECTED 11-26 | no (@2d646485) | - / ok | author (rejected) |
| #1137 | crm5: S1-188 operator alert list, ack and threshold set... | feature | V1 | REJECTED 11-26 | yes | fail:perf / ok | author (rejected) |

### 3.2 CI red on the exact head (not the perf step)

| PR | title | lane | scope | last verdict | verdict sha = head | server / web | single blocker |
|---|---|---|---|---|---|---|---|
| #217 | perf(search): memoise eligibility and fold auth queries... | perf | V1 | HOLD 11-22 | no (@44999232) | ok / fail:Upload J23 screenshots and per | CI red |
| #503 | feat(map2): suspicious-match alerts and freeze crisis f... | feature | parked | ACCEPTED 11-23 | no (@e7c3aef) | fail:CI policy contracts / - | CI red |
| #522 | [TASK][JARVIS-D] AI5 assistant conversation + tenant is... | feature | V1 | - | - | fail:Run npm run test:server / ok | CI red |
| #525 | Localize the operator sidebar and Arabic mobile drawer | feature | V1 | HOLD 11-23 | yes | - / fail | CI red |
| #586 | S4-004: supplier TEST sale goes through the exact margi... | feature | V1 | ACCEPTED 11-24 | yes | cancel / fail | CI red |
| #614 | feat(rr5): S1-136 price freshness contract (3600 s, STA... | feature | V1 | HOLD 11-25 | no (@56e2bd86) | ok / fail:Browser checks | CI red |
| #1133 | UI-PERM-1 (#883): users and permissions, menu by depart... | Claude-PC (UI) | V1 | - | - | - / fail:Browser checks | CI red |
| #1142 | UI-ATLAS-EXPORT (#1122): ATLAS file download card | Claude-PC (UI) | V1 | - | - | - / fail:Browser checks | CI red |

### 3.3 CI red only on the search p95 perf step (perf-only)

| PR | title | lane | scope | last verdict | verdict sha = head | server / web | single blocker |
|---|---|---|---|---|---|---|---|
| #564 | feat(ag8): 4CARE read-only CRM brief with approval-gate... | feature | parked | ACCEPTED 11-23 | no (@ebc94e8) | fail:perf / ok | CI perf-only |
| #616 | test(server): S1-138 e-mail-only reminder invariant (RR7) | test | V1 | ACCEPTED 11-24 | no (@787c3ca) | fail:perf / - | CI perf-only |
| #713 | test(privacy): S1-070 marketplace privacy + S1-073 CSV ... | test | V1 | ACCEPTED 11-25 | no (@cc564ed) | fail:perf / - | CI perf-only |
| #917 | feat(voucher-i18n): document-language voucher + proform... | feature | V1 | ACCEPTED 11-26 | no (@56b1c6a5) | fail:perf / ok | CI perf-only |
| #926 | test+feat(crm): customer 360 turnover, look-to-book and... | test | V1 | ACCEPTED 11-26 | no (@a798d67b) | fail:perf / ok | CI perf-only |
| #928 | feat(S1.12): e-mail OTP as a second 2FA method (S1-127/... | feature | V1 | ACCEPTED 11-26 | no (@785ddf07) | fail:perf / ok | CI perf-only |
| #932 | feat(S1-128/S1-129): 2FA for every role + 72 h trusted ... | feature | V1 | ACCEPTED 11-26 | no (@4b36c86f) | fail:perf / ok | CI perf-only |
| #941 | CI-21: Enforce zero skipped tests in server and web CI | ci | V1 | ACCEPTED 11-26 | no (@19947064) | fail:perf / ok | CI perf-only |
| #999 | Department monitors: reservations + finance counts that... | feature | V1 | ACCEPTED 11-26 | no (@21680f15) | fail:perf / ok | CI perf-only |
| #1001 | fix(s1-190): seed crm in the DMC role template so CRM i... | fix | V1 | ACCEPTED 11-26 | no (@9f41e16a) | fail:perf / ok | CI perf-only |
| #1019 | TRF-CANCEL-1: cancel a sold transfer, reverse the share... | feature | V1 | ACCEPTED 11-26 | no (@17945feb) | fail:perf / ok | CI perf-only |
| #1040 | CI-23 PERF-ISOLATE — one perf measurement at a time on ... | ci | V1 | ACCEPTED 11-26 | no (@b6a3e117) | fail:perf / - | CI perf-only |
| #1046 | OPS-DEPT-2: department gate on every remaining operator... | feature | V1 | - | - | fail:perf / ok | CI perf-only |
| #1058 | fix(trf-fx): report unavailable currencies instead of d... | fix | V1 | ACCEPTED 11-26 | no (@f82ed75e) | fail:perf / ok | CI perf-only |
| #1128 | fix(trf): transfer module scope fails closed (S1.3, S1.... | feature | V1 | ACCEPTED 11-26 | yes | fail:perf / ok | CI perf-only |

### 3.4 Review side — HOLD or verdict at an older head

| PR | title | lane | scope | last verdict | verdict sha = head | server / web | single blocker |
|---|---|---|---|---|---|---|---|
| #292 | feat(stop-sale): date × room stop-sale for hotels (S1-0... | feature | V1 | ACCEPTED 11-20 | no (@6419aa24) | - / ok | review (verdict at older head) |
| #346 | LOG1b: query analytics — demand, lost demand, look-to-b... | feature | V1 | ACCEPTED 11-23 | no (@b496504) | ok / ok | review (verdict at older head) |
| #408 | S4.9: quote signing keys separated from SESSION_SECRET ... | feature | V1 | ACCEPTED 11-25 | no (@fe4bdb8) | ok / ok | review (verdict at older head) |
| #423 | test(gl3): 100 concurrent bookings vs 5 allotments — ov... | feature | V1 | ACCEPTED 11-26 | no (@d091a637) | ok / - | review (verdict at older head) |
| #435 | GL1: /ready + env validation + startup checks | feature | V1 | ACCEPTED 11-25 | no (@73daf6c) | ok / ok | review (verdict at older head) |
| #436 | PRIV1: guest data retention + irreversible anonymisatio... | feature | V1 | ACCEPTED 11-26 | no (@916b1bb) | - / ok | review (verdict at older head) |
| #438 | S1-046/S1-064: suspended DMC answers SUSPENDED, closes ... | feature | V1 | ACCEPTED 11-25 | no (@6e1fb37) | ok / ok | review (verdict at older head) |
| #447 | S1-210 residence country: stored apart from nationality... | feature | V1 | ACCEPTED 11-26 | no (@84f2c09) | - / ok | review (verdict at older head) |
| #500 | feat(map1): supplier hotel mapping engine with sale gat... | feature | parked | ACCEPTED 11-22 | no (@a407964) | - / - | review (verdict at older head) |
| #510 | docs(qa): #321 operator sidebar + Hotelbeds test visibi... | qa | parked | HOLD 11-23 | no sha | - / - | review (hold) |
| #517 | AI4: assistant audit names the acting user, AI cost per... | feature | V1 | ACCEPTED 11-23 | no (@86b8de1) | ok / ok | review (verdict at older head) |
| #539 | HB-GRANT: operator opens Hotelbeds to chosen DMCs and s... | feature | parked | ACCEPTED 11-23 | no (@7b04c46) | ok / ok | review (verdict at older head) |
| #565 | AG8 4CARE slice B: approval-gated CRM follow-up drafts | feature | parked | HOLD 11-24 | no (@2cfb8b3e) | ok / ok | review (hold) |
| #602 | VCH-SL (S4.14): per-supplier voucher supplier line, ope... | feature | V1 | ACCEPTED 11-24 | no (@c15bd530) | ok / ok | review (verdict at older head) |
| #605 | feat(rr3): S1-133 rebooking revenue share pure core (op... | feature | parked | HOLD 11-25 | no (@825a6f1e) | - / - | review (hold) |
| #615 | RR2: immutable bid records, bidder anonymity, buyer loc... | feature | V1 | HOLD 11-25 | no (@c67c02f) | ok / ok | review (hold) |
| #620 | UI-3: Style AI Center tabs and compact agent cards | feature | V1 | HOLD 11-24 | yes | - / ok | review (hold) |
| #621 | feat(rr6): S1-137 same-hotel reservations grouped in th... | feature | V1 | ACCEPTED 11-24 | no (@0810915) | ok / ok | review (verdict at older head) |
| #625 | test(S1-023): DMC report, CSV and finance scope isolation | test | V1 | ACCEPTED 11-24 | no (@b8f37a0) | ok / - | review (verdict at older head) |
| #634 | test(out1b): S4-006/S4-007 clauses missed by out1a — di... | test | V1 | HOLD 11-24 | yes | cancel / - | review (hold) |
| #638 | test(fx): S1-096 ECB background refresh — keep last rat... | test | V1 | ACCEPTED 11-24 | no (@c7589c4) | ok / ok | review (verdict at older head) |
| #642 | test(s4-005): price-change confirmation and failed-book... | test | V1 | ACCEPTED 11-24 | no (@78839c0) | ok / - | review (verdict at older head) |
| #652 | S1-190: gate the CRM reminder API on the module matrix | test | V1 | ACCEPTED 11-24 | no (@3748a5a) | - / - | review (verdict at older head) |
| #657 | test(s1-090/s1-095): transfer+flight times and per-coun... | test | parked | ACCEPTED 11-25 | no (@68cec22) | - / - | review (verdict at older head) |
| #658 | test(S1-091,S1-092): pin tour/guide voucher and supplie... | test | parked | ACCEPTED 11-26 | no (@5247c1f) | - / - | review (verdict at older head) |
| #660 | S1-194/S1-195: AI panel answer sources + today's EUR cost | test | V1 | ACCEPTED 11-25 | no (@c9cb1d6) | ok / ok | review (verdict at older head) |
| #669 | test: pin S1-093 net-fare Flight and S1-103 commercial-... | test | parked | HOLD 11-25 | yes | ok / - | review (hold) |
| #676 | S1-030..S1-035 credit chain: the DMC's operator line co... | test | V1 | ACCEPTED 11-25 | no (@9095690) | ok / ok | review (verdict at older head) |
| #678 | test(S1-097/S1-098/S1-120..S1-122): tie each proven cla... | test | V1 | HOLD 11-25 | no (@b358450) | ok / - | review (hold) |
| #686 | S1-191..S1-193: AI panel record context, tenant scope, ... | test | V1 | ACCEPTED 11-25 | no (@5f0eb93) | ok / ok | review (verdict at older head) |
| #698 | test(crm): pin S1-185/S1-187 case gaps with mutants M11... | test | V1 | HOLD 11-25 | no (@6df8d99) | ok / - | review (hold) |
| #707 | test(S1-161..163): server pax-room placement rule for f... | test | parked | ACCEPTED 11-25 | no (@3f5ead7) | ok / ok | review (verdict at older head) |
| #743 | docs(analysis): COV-SEC S1-120/121/125/126 coverage map... | test | V1 | ACCEPTED 11-25 | no (@6e27f12) | - / - | review (verdict at older head) |
| #792 | feat(s1-102): per-contract payout date override (#766) | feature | V1 | ACCEPTED 11-26 | no (@dfffdac) | ok / ok | review (verdict at older head) |
| #793 | test(SEC-SWEEP-C): tenant 404 sweep for contract, impor... | test | V1 | ACCEPTED 11-25 | no (@bbec78d) | ok / - | review (verdict at older head) |
| #815 | test(sec-sweep-b): tenant 404 sweep for booking, vouche... | test | V1 | ACCEPTED 11-25 | no (@b5c1a0d) | ok / - | review (verdict at older head) |
| #818 | test(s1-001): three-panel isolation named test (#789) | test | V1 | ACCEPTED 11-25 | no (@1629d35) | ok / - | review (verdict at older head) |
| #831 | feat(search): one stay limit — 21 nights default, contr... | feature | V1 | ACCEPTED 11-26 | no (@586c88d8) | ok / ok | review (verdict at older head) |
| #836 | test(sec-sweep-a): tenant 404 sweep for admin hotel cat... | test | V1 | ACCEPTED 11-25 | no (@e4507c41) | ok / - | review (verdict at older head) |
| #854 | test(fx): S1-094/S1-096/S1-097 coverage + daily ECB ref... | test | V1 | ACCEPTED 11-26 | no (@3444ce3) | ok / ok | review (verdict at older head) |
| #862 | docs(analysis): four-language inventory of the hard-cod... | Serhat docs | V1 | ACCEPTED 11-25 | no (@725407b) | - / - | review (verdict at older head) |
| #871 | CRM-UI-1 (#859): Commercial -> CRM pipeline, reminder r... | Claude-PC (UI) | V1 | ACCEPTED 11-26 | no (@a561998) | ok / ok | review (verdict at older head) |
| #877 | STAGING-FIX-1 (#830): Finance 390px, ATLAS safe markdow... | Claude-PC (UI) | V1 | ACCEPTED 11-26 | no (@462b94e) | - / ok | review (verdict at older head) |
| #907 | test(sec): tenant isolation for agency, user, mail and ... | test | V1 | ACCEPTED 11-26 | no (@cc2f62bd) | ok / - | review (verdict at older head) |
| #913 | feat(finance): collections and pay-outs post to the led... | feature | V1 | ACCEPTED 11-26 | no (@65cad99d) | - / ok | review (verdict at older head) |
| #920 | REP-EXPORT-1: unified export layer (csv/xlsx/pdf) for r... | feature | V1 | ACCEPTED 11-26 | no (@482c1e04) | ok / ok | review (verdict at older head) |
| #921 | CI-19 warm up search smoke and remeasure p95 once | fix | V1 | ACCEPTED 11-26 | no (@1959aac4) | ok / - | review (verdict at older head) |
| #923 | docs(trf-i18n): TR/EN/AR/RU string spec for transfer co... | Serhat docs | V1 | ACCEPTED 11-26 | no (@7c85b2bb) | - / - | review (verdict at older head) |
| #985 | Operator department membership and per-user permission ... | feature | V1 | ACCEPTED 11-26 | no (@3871c52a) | ok / ok | review (verdict at older head) |
| #1038 | docs(pilot): package 1 owner preview review sheet (TR) | Serhat docs | parked | ACCEPTED 11-26 | no sha | - / - | review (verdict at older head) |
| #1039 | docs(pilot): package 2 owner preview review sheet (TR) | Serhat docs | parked | ACCEPTED 11-26 | no sha | - / - | review (verdict at older head) |
| #1052 | docs(analysis): flex-date search UI keys and pilot scen... | Serhat docs | V1 | ACCEPTED 11-26 | no sha | - / - | review (verdict at older head) |
| #1053 | docs(analysis): transfer and CRM corporate-site copy, T... | Serhat docs | V1 | ACCEPTED 11-26 | no sha | - / - | review (verdict at older head) |
| #1054 | docs(analysis): B2B announcements pilot scenarios S140-... | Serhat docs | V1 | ACCEPTED 11-26 | no sha | - / - | review (verdict at older head) |
| #1066 | docs(pilot): PILOT_INDEX across S26-S180 with verdict c... | Serhat docs | V1 | ACCEPTED 11-26 | no (@ab02b0c3) | - / - | review (verdict at older head) |
| #1067 | docs(trf): audit UI-TRF-1 i18n keys across four languages | Serhat docs | V1 | ACCEPTED 11-26 | no (@ee21ae8c) | - / - | review (verdict at older head) |
| #1090 | docs(analysis): CRM5-I18N — survey, score and low-score... | Serhat docs | V1 | ACCEPTED 11-26 | no sha | - / - | review (verdict at older head) |
| #1091 | docs(pilot): CRM5 pilot scenarios S181-S188 — survey, s... | Serhat docs | V1 | ACCEPTED 11-26 | no sha | - / - | review (verdict at older head) |
| #1092 | docs(pilot): ATLAS propose-mode pilot scenarios S189-S1... | Serhat docs | V1 | ACCEPTED 11-26 | no sha | - / - | review (verdict at older head) |
| #1099 | docs(analysis): CRM5 gaps - survey language and DMC own... | Serhat docs | V1 | ACCEPTED 11-26 | no (@ce15be7c) | - / - | review (verdict at older head) |

### 3.5 No verdict in the last 12 comments

| PR | title | lane | scope | last verdict | verdict sha = head | server / web | single blocker |
|---|---|---|---|---|---|---|---|
| #389 | CRM3 UI reminder rules | feature | V1 | - | - | - / ok | review (no verdict) |
| #477 | RR1: pure RateRelay bid rules (USD 10 advantage, equal ... | feature | parked | - | - | ok / ok | review (no verdict) |
| #478 | FX2 S1-097/S1-098: memory-read FX rates and manual pin ... | feature | V1 | - | - | ok / ok | review (no verdict) |
| #490 | AI1: assistant acts only within the user's permission a... | feature | V1 | - | - | ok / ok | review (no verdict) |
| #493 | AI2: operator-controlled assistant enablement with DMC ... | feature | V1 | - | - | ok / ok | review (no verdict) |
| #528 | feat(cache1b): book at the frozen quote FX rates (S4-023) | feature | parked | - | - | ok / ok | review (no verdict) |
| #544 | AG3 4DESK: daily problem-booking list + panel alert (#533) | feature | parked | - | - | cancel / ok | review (no verdict) |
| #595 | docs(hb-cert): Hotelbeds certification checklist (#499 ... | feature | parked | - | - | - / - | review (no verdict) |
| #651 | test(finance): S1-094 receivables ageing red spec (step... | feature | V1 | - | - | ok / ok | review (no verdict) |
| #733 | docs(coverage): S1-170..175/S1-177 assistant map — all ... | test | V1 | - | - | - / - | review (no verdict) |
| #740 | docs(spec-ai-auto): A5-A9 department agent autonomy add... | Serhat docs | parked | - | - | - / - | review (no verdict) |
| #758 | docs(agents): Claude puts a Graphify code map in every ... | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #797 | docs(spec): S1.12 guest data retention default 48 month... | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #807 | UI-R4 (#723): AI Center tabs, compact agent cards, labe... | Claude-PC (UI) | V1 | - | - | - / - | review (no verdict) |
| #816 | docs(names): visible agent names without the 4 (#813) | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #894 | DASH-R1 (#732): dashboard - needs action, arrivals, sal... | Claude-PC (UI) | V1 | - | - | - / ok | review (no verdict) |
| #908 | UI-ONB-1 (#896): DMC management list, approval queue, c... | Claude-PC (UI) | V1 | - | - | - / - | review (no verdict) |
| #909 | UI-AUDIT-1 (#884): Management - Audit log with filters,... | Claude-PC (UI) | V1 | - | - | - / ok | review (no verdict) |
| #911 | SITE-R1 (#725): corporate site home (TR + EN), one look... | Claude-PC (UI) | V1 | - | - | ok / ok | review (no verdict) |
| #946 | Language check: no mixed-language text on 24 screens in... | Claude-PC (UI) | V1 | - | - | - / ok | review (no verdict) |
| #954 | CI-22: Warm up search before measuring perf smoke p95 | ci | V1 | - | - | ok / - | review (no verdict) |
| #979 | docs(lane): pilot scenarios, guides and runbooks (conso... | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #980 | docs(lane): i18n string tables (consolidates 19 open do... | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #981 | docs(lane): analysis, gap tables, matrices and OpenAPI ... | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #982 | docs(lane): staging, preview, perf and gate evidence (c... | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #983 | docs(pilot): airport-region pickup minutes for S1-265 (... | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #984 | docs(i18n): transfer pickup/change/cancel mail texts TR... | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #991 | docs(i18n): four-language strings for department landin... | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #992 | docs(pilot): department landing page and monitor pilot ... | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #993 | docs(pilot): transfer desk guide TR/EN for S1-263..267 ... | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #1002 | M2 status: #729/#731 and the SEARCH-GAP top 10 at 93b06085 | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #1003 | dept route map: 83 operator routes to S1.2 department, ... | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #1004 | ui trf e2e plan: 8 transfer screens for #905/#906 (S1-2... | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #1010 | docs(trf): 7 transfer gaps mapped to spec, V1 scope and... | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #1017 | M1 PR triage: 163 product PRs, V1 vs parked, verdict, C... | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #1018 | docs(analysis): package 1 readiness for the 7 Dec owner... | Serhat docs | parked | - | - | - / - | review (no verdict) |
| #1021 | docs(analysis): map provider decision brief for SEARCH-... | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #1025 | docs(analysis): package 2 readiness map — item, PR, ver... | Serhat docs | parked | - | - | - / - | review (no verdict) |
| #1027 | docs(analysis): M3b transfer status — S1-260..269, PR, ... | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #1032 | docs(pilot): RU and AR sections of the transfer desk gu... | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #1033 | docs(pilot): transfer sale chapter for the DMC and sub-... | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #1034 | docs(qa): no-login staging check 2 - login and public p... | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #1045 | docs(trf): who sees which transfer area - role x area t... | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #1047 | docs(trf): transfer outputs spec - columns, 4-language ... | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #1059 | UI-TRF-1 (#905): transfer loading, search, booking, fli... | Claude-PC (UI) | parked | - | - | - / ok | review (no verdict) |
| #1075 | docs(pilot): PILOT_SETUP kurulum listesi (12 adım, base... | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #1116 | UI-TRF-2 (#906): transfer operations panel | Claude-PC (UI) | V1 | - | - | - / - | review (no verdict) |
| #1120 | docs(spec): ATLAS — reports as PDF / Excel (S1-118/119)... | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #1140 | UI-FIN-ANN (#887): account statement and announcements | Claude-PC (UI) | V1 | - | - | - / - | review (no verdict) |
| #1157 | UI-OTP-1 (#891): login second step and security method | Claude-PC (UI) | V1 | - | - | - / - | review (no verdict) |
| #1159 | docs(analysis): ATLAS-AUTO-I18N — TR/EN/AR/RU strings f... | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #1160 | docs(analysis): ATLAS-FILE-I18N — TR/EN/AR/RU strings f... | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #1161 | docs(analysis): PILOT-MARKUP — pilot scenarios S199-S21... | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #1165 | docs(otp): audit the otp.* strings of PR #1158 against ... | Serhat docs | V1 | - | - | - / - | review (no verdict) |
| #1166 | docs(m2): M2 status re-measured at a924b722 (#1164) | Serhat docs | V1 | - | - | - / - | review (no verdict) |

### 3.6 Merge train — green and accepted but the branch conflicts

| PR | title | lane | scope | last verdict | verdict sha = head | server / web | single blocker |
|---|---|---|---|---|---|---|---|
| #230 | U5a operator DMC onboarding | feature | V1 | ACCEPTED 11-20 | yes | ok / ok | merge train (conflict) |
| #315 | CI-8: 'mutation' label triggers an exact-head affected-... | ci | V1 | - | - | ok / ok | merge train (conflict) |
| #349 | LOC1: location lookup API for search autocomplete | feature | V1 | ACCEPTED 11-25 | no (@4d0b9a8) | ok / ok | merge train (conflict) |
| #369 | feat(tr2a): transfer contract schema 098 and pure valid... | feature | V1 | ACCEPTED 11-26 | yes | ok / ok | merge train (conflict) |
| #404 | Add DMC onboarding UI for platform operators | feature | V1 | ACCEPTED 11-22 | no sha | - / ok | merge train (conflict) |
| #419 | F4 UI: TOTP sign-in, enrolment and admin controls | feature | V1 | ACCEPTED 11-22 | no sha | - / ok | merge train (conflict) |
| #431 | fix(ai): model id must belong to the active provider (#... | fix | V1 | ACCEPTED 11-22 | yes | cancel / ok | merge train (conflict) |
| #459 | AIC1: AI cost metered to operator ledger, operator-only... | feature | V1 | ACCEPTED 11-25 | no (@95cd5d3) | ok / ok | merge train (conflict) |
| #460 | feat(aic2): per-DMC AI package fee invoice and model ti... | feature | parked | - | - | ok / ok | merge train (conflict) |
| #469 | SEC1 S1-121: mask guest PII in lists and exports (spec) | feature | V1 | ACCEPTED 11-26 | yes | ok / ok | merge train (conflict) |
| #470 | test(search): S1-215 first results cold and warm inside... | feature | V1 | ACCEPTED 11-22 | no (@cdb5ec90) | ok / - | merge train (conflict) |
| #484 | CI-11: codemap structural shrink with real headroom (#479) | fix | V1 | ACCEPTED 11-26 | yes | ok / - | merge train (conflict) |
| #485 | MA1: approval-only agent actions and one conversation r... | feature | V1 | - | - | ok / ok | merge train (conflict) |
| #491 | GL2b: weekly restore drill inside Railway (script + run... | feature | V1 | ACCEPTED 11-26 | no (@0b0c19e) | ok / - | merge train (conflict) |
| #492 | feat(crm4b): complaint mail -> booking case with triage... | feature | V1 | - | - | ok / ok | merge train (conflict) |
| #497 | feat(out1a): outbound API v1 — API keys, per-key rate l... | feature | parked | ACCEPTED 11-23 | yes | cancel / ok | merge train (conflict) |
| #504 | OUT2: idempotent outbound API booking with credit-appro... | feature | parked | ACCEPTED 11-23 | yes | ok / ok | merge train (conflict) |
| #506 | test(map3): red specs for customer-side mapping check (... | feature | parked | - | - | ok / ok | merge train (conflict) |
| #509 | feat(map2b): feed the supplier quote into supplier_hote... | feature | V1 | - | - | ok / ok | merge train (conflict) |
| #537 | feat(ai6): development request box server + M144 killin... | feature | V1 | ACCEPTED 11-23 | no (@cf23fed) | ok / ok | merge train (conflict) |
| #590 | AG8 4CARE slice C: AI Center card, run route and daily ... | feature | parked | ACCEPTED 11-23 | no (@8c7cb80a) | - / - | merge train (conflict) |
| #594 | GL9b Keep 4ATLAS chat compact | feature | V1 | ACCEPTED 11-23 | yes | - / ok | merge train (conflict) |
| #599 | UI-5: Preserve search state and open search and booking... | feature | V1 | ACCEPTED 11-23 | yes | - / ok | merge train (conflict) |
| #604 | Move language, theme, and logout into the header user menu | feature | V1 | ACCEPTED 11-24 | yes | ok / ok | merge train (conflict) |
| #608 | feat(suppliers): S4-001 generic supplier adapter contra... | feature | V1 | HOLD 11-25 | no (@0db3e525) | ok / ok | merge train (conflict) |
| #611 | feat(rr4): RR-S1-08 benchmark gate pure core + M154 | feature | V1 | HOLD 11-24 | no (@b6cfba91) | ok / ok | merge train (conflict) |
| #624 | feat(cache2): analysis-selected supplier offer cache (S... | feature | parked | - | - | ok / ok | merge train (conflict) |
| #631 | feat(rr8): buyer continuity guard for rebooking (S1-134... | feature | parked | HOLD 11-25 | no (@445d41a0) | ok / ok | merge train (conflict) |
| #648 | test(rr9): RR-S1-10 decision register consistency (docs... | test | V1 | - | - | ok / - | merge train (conflict) |
| #690 | S1-204..S1-206: MA2 owner loss warning, critical thresh... | test | V1 | ACCEPTED 11-25 | no (@d0ab4a8) | ok / ok | merge train (conflict) |
| #710 | test(s1-030): operator to DMC credit line takeover from... | test | V1 | ACCEPTED 11-26 | yes | ok / ok | merge train (conflict) |
| #747 | SEARCH-F1: search offers carry filter data + facets (S1... | feature | V1 | ACCEPTED 11-26 | yes | ok / ok | merge train (conflict) |
| #748 | test(S1-001..S1-003): tenant isolation coverage + mutat... | test | V1 | ACCEPTED 11-25 | no (@0a7b3c1) | ok / - | merge train (conflict) |
| #780 | test(s1-004): pin BED4BOOK brand in voucher/proforma fi... | test | V1 | ACCEPTED 11-26 | yes | ok / - | merge train (conflict) |
| #846 | feat(search): machine-readable result state (ok/no_offe... | feature | V1 | ACCEPTED 11-25 | no (@f4a3669f) | ok / ok | merge train (conflict) |
| #863 | SPO/EB special-offer pricing in search, quote and booki... | feature | V1 | ACCEPTED 11-26 | no (@82eadeb3) | ok / ok | merge train (conflict) |
| #901 | ANN-1 (#886): B2B announcements server — S1-019 | feature | V1 | ACCEPTED 11-26 | yes | ok / ok | merge train (conflict) |
| #902 | feat(agency): operator sets a DMC package and contract ... | feature | parked | ACCEPTED 11-26 | no (@b09d35ab) | ok / ok | merge train (conflict) |
| #910 | CRM-HISTORY-SETTINGS: S1-184 reminder history + S1-183 ... | feature | V1 | ACCEPTED 11-26 | no (@f32e7c1e) | ok / ok | merge train (conflict) |
| #1011 | feat(trf-ops): job lookup by booking, region list, miss... | feature | parked | ACCEPTED 11-26 | no (@27f00c86) | ok / ok | merge train (conflict) |
| #1020 | fix(trf-ops): #943 review fixes — crew role, inactive r... | fix | V1 | ACCEPTED 11-26 | no (@dc7d4f7f) | ok / ok | merge train (conflict) |
| #1148 | feat(trf): job read, fleet edit and greeter clash (S1-2... | feature | V1 | - | - | - / - | merge train (conflict) |
| #1158 | UI-OTP-1 minimum (#891): 2FA login second step and enro... | Claude-PC (UI) | V1 | ACCEPTED 11-26 | no (@21671f1d) | - / ok | merge train (conflict) |

### 3.7 Ready — accepted at head, clean, no red CI

| PR | title | lane | scope | last verdict | verdict sha = head | server / web | single blocker |
|---|---|---|---|---|---|---|---|
| #350 | AG2: 4GUARD allotment and credit guard agent | feature | parked | ACCEPTED 11-22 | yes | ok / ok | ready (merge train) |
| #444 | feat(S1-212): check-in 15:00 and previous-night exception | feature | V1 | ACCEPTED 11-26 | yes | ok / ok | ready (merge train) |
| #547 | Localize operator and DMC navigation in EN, AR, and RU | feature | V1 | ACCEPTED 11-23 | yes | - / ok | ready (merge train) |
| #551 | FL1a flight contracts: schema 128, admin form route, ow... | feature | parked | ACCEPTED 11-25 | yes | ok / ok | ready (merge train) |
| #617 | fix(hotelbeds): allowlist the sandbox hosts, refuse eve... | feature | parked | ACCEPTED 11-24 | yes | cancel / ok | ready (merge train) |
| #641 | feat(hb-cert): schedule the Hotelbeds content sync week... | feature | parked | ACCEPTED 11-24 | yes | ok / ok | ready (merge train) |
| #650 | UI-2: Localize the sidebar and AI Center | fix | V1 | ACCEPTED 11-25 | yes | ok / ok | ready (merge train) |
| #667 | fix(hb-cert): read cancellation windows in destination ... | feature | V1 | ACCEPTED 11-25 | yes | ok / ok | ready (merge train) |
| #700 | test(map-cov): S4-003 / S4-013 coverage map and S4-003 ... | test | parked | ACCEPTED 11-25 | yes | ok / - | ready (merge train) |
| #756 | UI-R2 (#716): app shell redesign + panel/language fixes | Claude-PC (UI) | V1 | ACCEPTED 11-26 | yes | ok / ok | ready (merge train) |
| #772 | PAYSCHED-1 (#765): S1-102 DMC payment schedule read end... | feature | V1 | ACCEPTED 11-26 | yes | ok / ok | ready (merge train) |
| #961 | OWN-1: product ownership without owner selection (S1.26... | feature | V1 | ACCEPTED 11-26 | yes | ok / ok | ready (merge train) |
| #1048 | CI-23/WAVE-9: port #969 mutation wave to base (max-para... | ci | V1 | ACCEPTED 11-26 | yes | ok / - | ready (merge train) |
| #1060 | docs(pilot): credit-chain pilot scenarios S161-S170 | Serhat docs | V1 | ACCEPTED 11-26 | yes | - / - | ready (merge train) |
| #1061 | docs(pilot): security and privacy pilot scenarios S148-... | Serhat docs | V1 | ACCEPTED 11-26 | yes | - / - | ready (merge train) |
| #1062 | docs(pilot): CRM2 pilot scenarios S171-S180 (account 36... | Serhat docs | V1 | ACCEPTED 11-26 | yes | - / - | ready (merge train) |
| #1068 | Search spec §3.2: flexDays date options on search (SRCH... | feature | V1 | ACCEPTED 11-26 | yes | ok / ok | ready (merge train) |
| #1076 | docs(pilot): 74 BLOCKED senaryo -> acacak PR/issue hari... | Serhat docs | V1 | ACCEPTED 11-26 | yes | - / - | ready (merge train) |
| #1081 | docs(analysis): M1 PR triage 2 — every open PR at a39be... | Serhat docs | V1 | ACCEPTED 11-26 | yes | - / - | ready (merge train) |
| #1082 | docs(analysis): P0 audit 2 — 8 open P0 items, 6 evidenc... | Serhat docs | V1 | ACCEPTED 11-26 | yes | - / - | ready (merge train) |
| #1083 | docs(analysis): gate map 2 — seven pre-live gates refre... | Serhat docs | V1 | ACCEPTED 11-26 | yes | - / - | ready (merge train) |
| #1097 | docs(crm): case SLA default hours and the operator sett... | Serhat docs | V1 | ACCEPTED 11-26 | yes | - / - | ready (merge train) |
| #1098 | docs(analysis): transfer OpenAPI v1 draft and gap table | Serhat docs | V1 | ACCEPTED 11-26 | yes | - / - | ready (merge train) |
| #1106 | docs(analysis): CRM2-UI-KEYS — #959 strings vs the CRM2... | Serhat docs | V1 | ACCEPTED 11-26 | yes | - / - | ready (merge train) |
| #1107 | docs(trf): transfer cancellation worked cases (S1-261/S... | Serhat docs | V1 | ACCEPTED 11-26 | yes | - / - | ready (merge train) |
| #1113 | docs(analysis): ONB-UI-KEYS - PR #908 strings against t... | Serhat docs | V1 | ACCEPTED 11-26 | yes | - / - | ready (merge train) |
| #1114 | docs(analysis): TRF-SCOPE-CASES - transfer scope case t... | Serhat docs | V1 | ACCEPTED 11-26 | yes | - / - | ready (merge train) |
| #1117 | docs(fin): worked statement cases for S1-108/S1-109 (EU... | Serhat docs | V1 | ACCEPTED 11-26 | yes | - / - | ready (merge train) |
| #1129 | docs(trf): worked cases for the transfer ops panel (S1-... | Serhat docs | V1 | ACCEPTED 11-26 | yes | - / - | ready (merge train) |
| #1132 | docs(own): worked ownership and open-for-sale cases (S1... | Serhat docs | V1 | ACCEPTED 11-26 | yes | - / - | ready (merge train) |
| #1138 | docs(analysis): ATLAS auto-actions case table for S2 A3... | Serhat docs | V1 | ACCEPTED 11-26 | yes | - / - | ready (merge train) |
| #1139 | docs(analysis): ATLAS report-file export cases (#1136) | Serhat docs | V1 | ACCEPTED 11-26 | yes | - / - | ready (merge train) |
| #1141 | docs(analysis): development request box cases (#1135) | Serhat docs | V1 | ACCEPTED 11-26 | yes | - / - | ready (merge train) |
| #1149 | docs(analysis): TR/EN/AR/RU string handles for customer... | Serhat docs | V1 | ACCEPTED 11-26 | yes | - / - | ready (merge train) |
| #1150 | docs(analysis): 24 worked cases for agency customer mar... | Serhat docs | V1 | ACCEPTED 11-26 | yes | - / - | ready (merge train) |
| #1151 | docs(analysis): one-time mandatory 2FA trial runbook fo... | Serhat docs | V1 | ACCEPTED 11-26 | yes | - / - | ready (merge train) |

### 3.8 Folded docs PRs — superseded, close after the family merges

| PR | title | lane | scope | last verdict | verdict sha = head | server / web | single blocker |
|---|---|---|---|---|---|---|---|
| #233 | C2b — operator sets DMC credit limit, currency, due day... | feature | V1 | ACCEPTED 11-20 | yes | ok / ok | superseded #710 |
| #524 | docs(analysis): DOC-I18N review of contract, proforma a... | Serhat docs | V1 | HOLD 11-23 | no sha | - / - | superseded #980 |
| #531 | docs(analysis): GL11 go-live owner pack — production en... | Serhat docs | V1 | HOLD 11-23 | no sha | - / - | superseded #982 |
| #540 | docs(demo1): staging demo/test data walkthrough pack (#... | Serhat docs | V1 | HOLD 11-23 | no sha | - / - | superseded #981 |
| #548 | docs(analysis): MKT1 competitor feature-gap note for B2... | Serhat docs | V1 | HOLD 11-23 | no sha | - / - | superseded #981 |
| #557 | docs(rr-gap): Rebooking/RateRelay gap table + slice pla... | Serhat docs | parked | ACCEPTED 11-23 | yes | - / - | superseded #981 |
| #665 | docs(s4-gap): S4 integration gap table + 6-slice plan (... | Serhat docs | V1 | ACCEPTED 11-25 | no (@869cd07) | - / - | superseded #981 |
| #670 | docs(ui0): search engine and key screens proposal + 9 H... | Serhat docs | V1 | ACCEPTED 11-25 | no (@955923a) | - / - | superseded #981 |
| #677 | docs(s1-17-s1-23): gap table for flight contract/net fa... | Serhat docs | parked | ACCEPTED 11-25 | yes | - / - | superseded #981 |
| #687 | docs(s1-16/s1-24): gap table for package search tabs an... | Serhat docs | parked | ACCEPTED 11-25 | yes | - / - | superseded #981 |
| #699 | docs(analysis): S1 process coverage S1-080..082 / S1-14... | Serhat docs | V1 | ACCEPTED 11-25 | no (@8578e76) | - / - | superseded #981 |
| #724 | docs(spec-del): S1.2a delete-permission proposal + SPEC... | Serhat docs | V1 | - | - | - / - | superseded #981 |
| #727 | docs(analysis): S1-DEPT-GAP gap table for S1-010..S1-01... | Serhat docs | V1 | - | - | - / - | superseded #981 |
| #728 | docs: site copy brief and search engine feature gap (#726) | Serhat docs | V1 | - | - | - / - | superseded #981 |
| #741 | docs(openapi): outbound API v1 draft and route inventor... | Serhat docs | parked | - | - | - / - | superseded #981 |
| #742 | docs(analysis): I18N-R1 string table for search, filter... | Serhat docs | V1 | - | - | - / - | superseded #980 |
| #755 | docs(analysis): V1 pilot demo dataset plan (PILOT-DATA ... | Serhat docs | V1 | - | - | - / - | superseded #979 |
| #757 | docs(analysis): I18N-R2 filter panel and shell string t... | Serhat docs | V1 | ACCEPTED 11-25 | no (@1473972) | - / - | superseded #980 |
| #764 | docs(analysis): V1 pilot acceptance script (PILOT-ACCEP... | Serhat docs | V1 | ACCEPTED 11-25 | no (@f18c9d3) | - / - | superseded #979 |
| #770 | docs(analysis): GATE-MAP — evidence table for the seven... | Serhat docs | V1 | ACCEPTED 11-25 | yes | - / - | superseded #982 |
| #771 | docs(analysis): Turkish owner guide for production setu... | Serhat docs | V1 | ACCEPTED 11-25 | no (@994aa95) | - / - | superseded #979 |
| #773 | docs(analysis): AR/RU string table for the corporate si... | Serhat docs | V1 | ACCEPTED 11-25 | yes | - / - | superseded #980 |
| #779 | docs(i18n): I18N-AUDIT-1 - EN/TR/AR/RU parity, hard-cod... | Serhat docs | V1 | ACCEPTED 11-25 | no (@3990b8b) | - / - | superseded #980 |
| #781 | docs(staging-qa): STAGING-QA-1 pre-flight — 18 pilot sc... | Serhat docs | parked | - | - | - / - | superseded #982 |
| #784 | docs(analysis): I18N-KEYS-1 — one filters.* key family ... | Serhat docs | V1 | ACCEPTED 11-25 | yes | - / - | superseded #980 |
| #794 | docs(pilot): step-by-step V1 hotel flow guide for pilot... | Serhat docs | V1 | ACCEPTED 11-25 | yes | - / - | superseded #979 |
| #795 | docs(pilot): sub-agency V1 hotel flow guide (TR + EN) | Serhat docs | V1 | ACCEPTED 11-25 | yes | - / - | superseded #979 |
| #806 | docs(staging): STAGING-CHECK-V1 — 18 pilot scenarios wa... | Serhat docs | V1 | - | - | - / - | superseded #982 |
| #808 | docs(sec-gap): S1-120 guest identity retention default ... | Serhat docs | V1 | - | - | - / - | superseded #981 |
| #809 | docs(i18n): filter and result-state values EN/TR/AR/RU ... | Serhat docs | V1 | - | - | - / - | superseded #980 |
| #810 | docs(pilot): RU and AR sections for the sub-agency guid... | Serhat docs | V1 | - | - | - / - | superseded #979 |
| #817 | docs(pilot-guide-dmc): Russian and Arabic sections (§13... | Serhat docs | V1 | - | - | - / - | superseded #979 |
| #822 | docs: staging login check V1 (#811) | Serhat docs | V1 | ACCEPTED 11-25 | no (@343d0dc) | - / - | superseded #982 |
| #823 | I18N-ERRTEXT: EN/TR/AR/RU table for every UI error mess... | Serhat docs | V1 | - | - | - / - | superseded #980 |
| #824 | PERF-ICONS: staging icon payload audit, budget and cach... | Serhat docs | parked | - | - | - / - | superseded #982 |
| #825 | PILOT-SUPPORT: pilot problem reporting, triage, daily c... | Serhat docs | V1 | - | - | - / - | superseded #979 |
| #832 | PILOT-ZERO-OFFERS: why pilot searches return 0 offers a... | Serhat docs | V1 | - | - | - / - | superseded #979 |
| #834 | docs(voucher-i18n): voucher PDF, voucher mail and confi... | Serhat docs | V1 | - | - | - / - | superseded #980 |
| #835 | docs(guides): one-page M3 preview checklist in Turkish ... | Serhat docs | V1 | - | - | - / - | superseded #979 |
| #843 | docs(analysis): transactional mail i18n for TR/EN/AR/RU... | Serhat docs | V1 | - | - | - / - | superseded #980 |
| #844 | docs(analysis): 40-question ATLAS pilot QA set + scorin... | Serhat docs | V1 | - | - | - / - | superseded #979 |
| #845 | docs(guides): operator pilot guide TR/EN (#839) | Serhat docs | V1 | - | - | - / - | superseded #979 |
| #851 | docs(guides): pilot staging setup runbook — DMC modules... | Serhat docs | V1 | ACCEPTED 11-25 | no (@dc38327) | - / - | superseded #979 |
| #852 | docs(guides): Russian and Arabic sections of the operat... | Serhat docs | V1 | ACCEPTED 11-25 | no (@42d0835) | - / - | superseded #979 |
| #853 | docs(analysis): web i18n parity — missing, copied and h... | Serhat docs | V1 | ACCEPTED 11-25 | no (@37dce1a) | - / - | superseded #980 |
| #860 | docs(analysis): PERM-MATRIX role x module x package x c... | Serhat docs | parked | ACCEPTED 11-25 | no (@876cb6e) | - / - | superseded #981 |
| #861 | docs(analysis): P0 audit — six of seven P0 issues are D... | Serhat docs | V1 | ACCEPTED 11-25 | no (@294bb7e) | - / - | superseded #982 |
| #868 | docs(crm): API gap table for #859 CRM-UI-1 - what the C... | Serhat docs | V1 | ACCEPTED 11-25 | no sha | - / - | superseded #981 |
| #869 | docs(crm): TR/EN/AR/RU string table for the CRM screens... | Serhat docs | V1 | ACCEPTED 11-25 | no sha | - / - | superseded #980 |
| #870 | docs(pilot): CRM scenarios S19-S25 for the V1 pilot acc... | Serhat docs | V1 | ACCEPTED 11-25 | no sha | - / - | superseded #979 |
| #878 | docs(crm): OpenAPI 3.1 draft for /api/crm, base surface... | Serhat docs | V1 | - | - | - / - | superseded #981 |
| #879 | docs(crm): S1.21 interaction timeline proposal (sources... | Serhat docs | V1 | - | - | - / - | superseded #981 |
| #895 | docs(ops-i18n): TR/EN/AR/RU key table for permission, a... | Serhat docs | V1 | REJECTED 11-26 | no (@c04154d4) | - / - | superseded #980 |
| #914 | docs(export): screen x format x columns x filters x mas... | Serhat docs | V1 | ACCEPTED 11-26 | no (@30817738) | - / - | superseded #981 |
| #924 | ONB-OWN-I18N: TR/EN/AR/RU string table for DMC onboardi... | Serhat docs | V1 | ACCEPTED 11-26 | no (@4e92aaa0) | - / - | superseded #980 |
| #939 | docs(i18n): TR/EN/AR/RU strings for OTP login step, 2FA... | Serhat docs | V1 | ACCEPTED 11-26 | no (@22ff8707) | - / - | superseded #980 |
| #945 | docs(pilot): transfer pilot scenarios S26-S32 for trans... | Serhat docs | V1 | ACCEPTED 11-26 | no (@2e58dca6) | - / - | superseded #979 |
| #947 | docs(guides): DMC own-domain guide for operator and DMC... | Serhat docs | V1 | ACCEPTED 11-26 | no (@b9b42742) | - / - | superseded #979 |
| #949 | docs(pilot): 2FA / e-mail OTP / 72 h trusted-device pil... | Serhat docs | V1 | - | - | - / - | superseded #979 |
| #953 | docs(i18n): TR/EN/AR/RU strings for customer 360, booki... | Serhat docs | V1 | ACCEPTED 11-26 | no (@c68b39ab) | - / - | superseded #980 |
| #955 | docs(pilot): S40-S47 ownership and open-for-sale pilot ... | Serhat docs | V1 | ACCEPTED 11-26 | no (@089c9761) | - / - | superseded #979 |
| #958 | PILOT-FIN: finance pilot scenarios S48-S60 (S1.9, S1.11... | Serhat docs | V1 | - | - | - / - | superseded #979 |
| #962 | PILOT-ONB: DMC / sub-agency onboarding pilot scenarios ... | Serhat docs | V1 | - | - | - / - | superseded #979 |
| #963 | PILOT-PERM: permission template pilot scenarios S73-S82... | Serhat docs | V1 | - | - | - / - | superseded #979 |
| #964 | PILOT-CONTRACT: own-contract loading pilot scenarios S8... | Serhat docs | V1 | - | - | - / - | superseded #979 |
| #970 | HOTEL-INV-CHECK: where stayRestriction() is applied, st... | Serhat docs | V1 | - | - | - / - | superseded #981 |
| #972 | docs(v1-trace): V1 spec ID traceability table (#966) | Serhat docs | V1 | - | - | - / - | superseded #981 |
| #973 | docs(pilot): CRM2 customer-360 and booking-case pilot s... | Serhat docs | V1 | - | - | - / - | superseded #979 |
| #974 | docs(pilot): PILOT-BOOK search/booking/voucher/cancel s... | Serhat docs | V1 | - | - | - / - | superseded #979 |

## 4. What M1 needs before Mon 7 Dec

M1 requires every V1 PR merged or rejected by 7 Dec. Current V1 arithmetic at `a924b72`:

| bucket | V1 count | who moves it | action |
|---|---|---|---|
| `ready` — accepted at head, CLEAN, no red CI | 31 | merger (Claude / Codex-L) | merge, then close the issue |
| `merge train (conflict)` — green + accepted, DIRTY | 34 | branch owner | merge base, resolve, push; only `tests/ci/ci3-baseline.json` on most |
| `author (rejected)` | 19 | branch owner | fix the named defect, push, `FIXED -- re-review please @ <sha>` |
| `CI perf-only` | 14 | merger + perf owner | the only red is the search p95 step (#1168 maps the p95 values) |
| `CI red` (not perf) | 7 | branch owner | re-run or fix the named step |
| `review (verdict at older head)` | 44 | reviewer | verdict exists but names an older sha; re-check at head |
| `review (no verdict)` | 47 | reviewer | no verdict in the last 12 comments |
| superseded by a docs family | 61 | merger | merge #979/#980/#981/#982, then close the folded PRs |

Two facts follow from the table and are worth stating plainly:

1. **The merge side is not the bottleneck: 31 V1 PRs are ready to merge right now** and another 35 need
   only a base merge. That is 65 of 263 V1 PRs, i.e. the M1 date depends on the merge train moving, not on
   new code. The 51 superseded docs PRs are pure close-after-merge cleanup.
2. **The review side is the largest single bucket**: 91 V1 PRs (44 stale-head + 47 no verdict) wait on a
   verdict, not on code. The 44 stale-head rows are the cheaper half: the verdict exists, so a head
   re-check answers them without a new review pass.

Perf is a fleet-wide red, not per-PR: 14 V1 PRs fail only the `Basic performance smoke test (search p95
must stay under 500 ms)` step while `npm run test:server` passes. Treating each as a separate code defect
would burn 14 review cycles on one shared-time budget problem. #1168 (`PERF_RED_MAP.md`) is the follow-up
that lists the run id, attempt, failed step and p95 values per PR.

## 5. Ten oldest V1 PRs (the M1 tail)

| PR | opened | title | lane | last verdict | server / web | single blocker |
|---|---|---|---|---|---|---|
| #217 | 2026-11-20 | perf(search): memoise eligibility and fold auth q... | perf | HOLD 11-22 | ok / fail:Upload J23 screenshots and per | CI red |
| #230 | 2026-11-20 | U5a operator DMC onboarding | feature | ACCEPTED 11-20 | ok / ok | merge train (conflict) |
| #233 | 2026-11-20 | C2b — operator sets DMC credit limit, currency, d... | feature | ACCEPTED 11-20 | ok / ok | superseded #710 |
| #292 | 2026-11-20 | feat(stop-sale): date × room stop-sale for hotels... | feature | ACCEPTED 11-20 | - / ok | review (verdict at older head) |
| #315 | 2026-11-20 | CI-8: 'mutation' label triggers an exact-head aff... | ci | - | ok / ok | merge train (conflict) |
| #339 | 2026-11-20 | feat(s4-7): supplier call log + performance repor... | feature | REJECTED 11-21 | cancel / ok | author (rejected) |
| #346 | 2026-11-20 | LOG1b: query analytics — demand, lost demand, loo... | feature | ACCEPTED 11-23 | ok / ok | review (verdict at older head) |
| #349 | 2026-11-21 | LOC1: location lookup API for search autocomplete | feature | ACCEPTED 11-25 | ok / ok | merge train (conflict) |
| #369 | 2026-11-21 | feat(tr2a): transfer contract schema 098 and pure... | feature | ACCEPTED 11-26 | ok / ok | merge train (conflict) |
| #389 | 2026-11-21 | CRM3 UI reminder rules | feature | - | - / ok | review (no verdict) |

## 6. Reproduce

```bash
# 1. one GraphQL snapshot: number, head sha, mergeable, mergeStateStatus, last 12 comments
# 2. one REST page set for bodies (covering-task refs) and one for mergeable_state if needed
# 3. check runs per head sha:  gh api repos/kosker-07/Book4me/commits/<sha>/check-runs
# 4. failing step per red job:  gh api repos/kosker-07/Book4me/actions/jobs/<job_id>
#    ^ job_id is the check-run id and also the last segment of the check-run details_url
```

Limits of this snapshot: the verdict window is the last 12 comments per PR, so an ACCEPTED older than
that shows as `-`. Comments are not paginated per PR (a 12-comment window keeps the snapshot one pass).
The scope keyword rule is unchanged from #1077 so the two documents are comparable row by row.
