# STAGING-QA-1 — pilot acceptance run on staging

Run: 2026-11-26T23:33 UTC on `https://bed4book-api-staging.up.railway.app` (the staging build as deployed at that time). Inputs: `docs/analysis/PILOT-ACCEPT.md` (PR #764) S01–S18; staging data is the owner's own (15 hotels, 4 agencies), not the PILOT_DATA_V1 dataset. Docs only; no secret, token, cookie or guest PII is recorded.

## 1. Summary

| PASS | PARTIAL | FAIL | BLOCKED |
|---|---|---|---|
| 29 | 10 | 1 | 6 |

Counts are checks (a scenario has one to six checks, tables in sections 4 and 7): first pass 22/5/1/11, DMC pass 7/5/0/0 (PASS/PARTIAL/FAIL/BLOCKED). Five first-pass BLOCKED rows (S11c, S01c, S03, S09, S10) were re-run with the DMC login and are marked RERUN in section 4, so BLOCKED fell from 11 to 6 (S05d, S05e, S06c, S15b, S16, S04: filter panel not on staging build, 31-minute wait, two-DMC comparison, second factor off, rate-plan change). Two more FAILs come from the UI pass (section 3). Logins: **operator (system_admin)**, **sub-agency** and, from the second pass, **DMC (master_agency)**. The DMC login first failed (401) because my script read the password with a stray suffix from the chat message; the owner re-sent it and the DMC checks were run afterwards (section 7). The staging data has **one active DMC** (the second master agency is switched off), so cross-DMC isolation stays BLOCKED.

## 2. FAILs, sorted by pilot impact

| # | Finding | Evidence and probable location | Spec |
|---|---|---|---|
| 1 (high) | S12 — payment schedule is not built | The three plausible routes answer 404 (`/api/finance/payment-schedule`, `/payment-schedules`, `/api/dmc/payment-schedule`). Matches PILOT-ACCEPT: `firstFridayTwoWeeksAfter` in `server/payment-schedule.ts` is called from no route or screen. | S1-102 |
| 2 (high, to confirm) | S11a — the ledger stays empty after a booking is approved and cancelled | `GET /api/finance/ledger` returned 0 lines before and after approving and cancelling an approved test booking (sale and reversal lines were expected). Either no sale lines are posted for this tenant setup, or the operator read needs book/party parameters. Serhat: re-check against `server/finance-routes.ts` and the posting trigger. | S1-094 |
| 3 (medium) | UI — mixed-language screens on the staging build | Sub-agency, Turkish: the title reads "Search" while the tabs and fields are Turkish ("Oteller", "Paketler"). The staging build predates the language check (#946 line); the same screen type is covered by the `screen-language` e2e on the UI branches. | S1-072 / J20 |
| 4 (low) | UI — `/api/ai/agents` answers 404 for a sub-agency on every page | Console error on each sub-agency screen (two per page). The web asks for the agent list although the role has none (#830 F4 fixed this for DMCs only). | S1-190 |

PARTIAL (works, with a named gap) — not FAILs but worth a task each:

- **S05c Stay beyond 21 nights** — HTTP 200, 0 offer(s); doc expects 400 unless the contract allows it (no offers is also a refusal in effect)
- **S02a Draft consumes no allotment; submit decrements once** — Checked below through the rate calendar before/after (see S02b).
- **S13a Proforma for the pending booking, repeat unchanged** — first call HTTP 201 (issued), repeat HTTP 200, same size: true, identical bytes: false, 409408 bytes
- **S08c Sub-agency cannot cancel an approved booking** — HTTP 409 CANCEL_NOT_ALLOWED (doc expects 404)
- **S11a Ledger readable; cancellation appends reversal lines** — ledger HTTP 200/200, lines 0 -> 0; balances HTTP 200/200

## 3. UI pass (operator and sub-agency, 1440 and 390 px, Turkish and English)

Screenshots with e-mail addresses replaced are in `docs/analysis/staging-qa-1/`. Login, the first screen (operator: bookings, sub-agency: search) and the dashboard rendered in all eight combinations; no sideways scroll at 390 px. Two operator phone runs failed once on `net::ERR_NETWORK_CHANGED` (the test PC's network changed, not the product) and passed on the repeat.

| Role | Width | Language | Result | Notes |
|---|---|---|---|---|
| OP | 1440 | TR | PASS | —; ATLAS answered (302 ms in the UI) |
| OP | 1440 | EN | PASS | —; ATLAS answered (194 ms in the UI) |
| OP | 390 | TR | PASS | — |
| OP | 390 | EN | PASS | — |
| SUB | 1440 | TR | PASS | console: Failed to load resource: the server responded with a status of 404 (); console: Failed to load resource: the se |
| SUB | 1440 | EN | PASS | http 404 /api/ai/agents |
| SUB | 390 | TR | PASS | console: Failed to load resource: the server responded with a status of 404 (); console: Failed to load resource: the se |
| SUB | 390 | EN | PASS | console: Failed to load resource: the server responded with a status of 404 (); console: Failed to load resource: the se |

**ATLAS "Bugünün özeti" / "Summary of today" (operator):** the API answered `status=done` with a text each time; first answer after **2.9 s, 4.8 s, 5.2 s and 4.8 s** in four runs (the UI timer in the screenshots run is not reliable because the chat shows its own working text at once). No error code seen.

## 4. Scenario table

| Check | Scenario | Role | Verdict | Evidence | Spec |
|---|---|---|---|---|---|
| S05a | Search 1 room 2 adults 3 nights | SUB | **PASS** | HTTP 200, 1 offer(s), 81 ms | S1-211 |
| S05b | 6 rooms rejected | SUB | **PASS** | HTTP 400 VALIDATION_FAILED | S1-211 |
| S05c | Stay beyond 21 nights | SUB | **PARTIAL** | HTTP 200, 0 offer(s); doc expects 400 unless the contract allows it (no offers is also a refusal in effect) | S1-213 |
| S05d | Child aged 5 priced by contract age bands | SUB | **BLOCKED** | HTTP 200, 0 offer(s); band correctness not provable from the response | S1-214 |
| S05e | Result filters (price, board, stars, free cancellation) | SUB | **BLOCKED** | Filter panel (#730/#812) is not on staging's build; no filter UI to run. API search has no filter params. | S1-215 |
| S06a | Booking 201 with number and status | SUB | **PASS** | HTTP 201 status=pending no=B4B-00000004 | S1-112 |
| S06b | Same Idempotency-Key returns the same booking | SUB | **PASS** | HTTP 201, same id: true | S1-112 |
| S06d | Draft saves with status draft | SUB | **PASS** | HTTP 201 status=draft | S1-112 |
| S06c | Stale quote (31 min) returns 409 QUOTE_EXPIRED | SUB | **BLOCKED** | Needs a 31-minute wait; not run in this pass. | S1-112 |
| S02a | Draft consumes no allotment; submit decrements once | SUB+OP | **PARTIAL** | Checked below through the rate calendar before/after (see S02b). | S1-021 |
| S07a | Voucher for a pending booking is refused | SUB | **PASS** | HTTP 409 | S1-004 |
| S13a | Proforma for the pending booking, repeat unchanged | SUB | **PARTIAL** | first call HTTP 201 (issued), repeat HTTP 200, same size: true, identical bytes: false, 409408 bytes | S1-071 |
| S08a | Cancellation quote returns fee and deadline | SUB | **PASS** | HTTP 200 keys=bookingId,bookingNo,status,cancellable,currency,sellPrice | S1-113 |
| S08b | Operator (back office capability) approves a pending booking | OP | **PASS** | HTTP 200 approved | S1-112 |
| S07b | Voucher PDF after approval | SUB | **PASS** | HTTP 200, pdf: true, 407612 bytes | S1-004 |
| S13b | Proforma for the approved booking | SUB | **PASS** | HTTP 200 | S1-071 |
| S13c | Operator reissues the proforma (version 2) | OP | **PASS** | HTTP 201 "%PDF-1.3\n%����\n9 0 obj\n<<\n/Predictor 15\n/Colors 3\n/BitsPerComponent 8\n/C | S1-072 |
| S08c | Sub-agency cannot cancel an approved booking | SUB | **PARTIAL** | HTTP 409 CANCEL_NOT_ALLOWED (doc expects 404) | S1-113 |
| S02b | Allotment: reserved +1 after submit, returned exactly once after cancel | SUB+OP | **PASS** | reserved before=1 after submit=2 after cancel=1 | S1-021 |
| S08d | Sub-agency cancels its own pending booking | SUB | **PASS** | HTTP 200 cancelled | S1-113 |
| S08e | Second cancel does not return the night again | SUB | **PASS** | HTTP 409 CANCEL_NOT_ALLOWED | S1-113 |
| S08f | Operator cancels the approved booking | OP | **PASS** | HTTP 200  | S1-113 |
| S11a | Ledger readable; cancellation appends reversal lines | OP | **PARTIAL** | ledger HTTP 200/200, lines 0 -> 0; balances HTTP 200/200 | S1-094 |
| S11b | No update or delete path for a ledger line | OP | **PASS** | PATCH 404, DELETE 404 | S1-103 |
| S11c | DMC sees only its own book | DMC | **RERUN** (see S11d in section 7) | DMC login failed in the first pass (read error); see S11d in section 7 | S1-094 |
| S12 | Payment schedule on a screen/route | OP | **FAIL** | routes probed: 404/404/404 (404 = not built; doc: S1-102 is not pilot-ready) | S1-102 |
| S14a | Sub-agency is refused operator screens | SUB | **PASS** | operator list:403 back office bookings:403 audit:403 ledger:403 | S1-010 |
| S15a | Unknown/foreign booking id answers 404 | SUB | **PASS** | HTTP 404 | S1-002 |
| S15b | Cross-tenant reads between two DMCs / two sub-agencies | SUB+DMC | **BLOCKED** | Staging has one active DMC and one sub-agency login: a two-tenant comparison is not possible (see S15c/S15d in section 7 for the single-tenant scope checks). | S1-003 |
| S16 | Second factor at login | OP,DMC | **BLOCKED** | Staging login returns no twoFactorRequired (enforcement off); enrolment and second step not exercisable without changing env. UI for the second step is in PR #1158 (not on staging). | S1-122 |
| S17 | Audit log shows the test booking actions | OP | **PASS** | HTTP 200, 20 row(s) read, booking/status entries visible: true | S1-124 |
| S18 | ATLAS 'Bugünün özeti' (first answer time, status) | OP | **PASS** | HTTP 200, 4791 ms, status=done, answer length=1119 | S1-191 |
| S01a | Malformed contract file is refused, nothing written | OP | **PASS** | HTTP 422 | S1-021 |
| S01b | Sample contract previews (preview only, NOT confirmed) | OP | **PASS** | HTTP 201  hotels=1 | S1-021 |
| S01c | Import confirm / DMC-only visibility | DMC | **RERUN** (see S01d/S01e in section 7) | Confirm would publish a hotel on staging (not allowed here); second DMC is switched off on staging; DMC part see section 7. | S1-021 |
| S03 | SPO ownership and 10% rule | DMC | **RERUN** (see S03b in section 7) | Needs the DMC login and creates offers (settings); read-only rule. | S1-021 |
| S04 | Stop-sale via rate plan active flag | DMC | **BLOCKED** | Changes a real rate plan; read-only rule and no DMC login. | S1-021 |
| S09 | DMC and sub-agency onboarding | OP,DMC | **RERUN** (see S09b/S09c in section 7) | Creates a tenant, contract versions and documents on staging; outside 'test bookings only'. | S1-040..047 |
| S10 | Credit chain (over-limit booking, DMC approval) | SUB,DMC | **RERUN** (see S10b in section 7) | No limit data known and no DMC login to approve; changing limits is forbidden. | S1-030..035 |

### Scenarios with no check run

- **S09, S10, S01c, S03, S04**: need the DMC login or change real settings/tenants; marked BLOCKED by the read-only rule. They have server integration tests (see PILOT-ACCEPT).
- **S16**: the staging login does not ask for a second factor (enforcement off) and enrolment needs an env change. The second-step screens are in PR #1158 (not on staging).
- **S06c** (stale quote after 31 minutes): not waited.

## 5. Test data and clean-up

Bookings created through the normal API as the sub-agency, guest surname TEST, e-mail on `example.test`: **six in total, B4B-00000001 to B4B-00000006** (three per full run of the script; the earlier partial runs created none). Each run approved one and cancelled it as the operator, cancelled one as the sub-agency, and saved one draft and cancelled it. The operator's booking list at the end (`staging-qa-1/OP-1440-tr-bookings.jpg`) shows all six as cancelled; no booking of this QA stays open. A contract file was **previewed only** (never confirmed). No setting, contract, credit limit, environment variable, database row of the platform or Railway item was changed.

## 6. How it was run

A local script on the owner's PC (not committed) called the API with the sub-agency and operator logins and a Playwright pass drove the UI; passwords came from the owner's chat through the process environment and were never printed or written. The scenario ids and spec ids follow PILOT-ACCEPT §3.


## 7. Second pass: DMC login (27 Nov)

Read-only calls as the DMC admin plus one contract **preview** (never confirmed). Nothing was created or changed.

| Check | Scenario | Role | Verdict | Evidence | Spec |
|---|---|---|---|---|---|
| S09b | DMC panel is open with its contracted modules | DMC | **PASS** | HTTP 200, modules on: - | S1-044 |
| S09c | DMC lists its own sub-agencies only | DMC | **PASS** | HTTP 200, 2 sub-agencies (operator sees 2 in total) | S1-046 |
| S01d | DMC sees only its own hotels | DMC | **PASS** | HTTP 200, 15 hotel(s) of the 15 on staging, foreign-owned in the list: 0 | S1-021 |
| S01e | DMC: malformed contract refused, sample previews (NOT confirmed) | DMC | **PASS** | malformed HTTP 422, sample preview HTTP 201  (owner = the DMC itself, no owner choice sent) | S1-021 |
| S03b | SPO: DMC can read its offers (no offer created) | DMC | **PARTIAL** | first own hotel: 4 rate plan(s), special offers read: 0. Creating or changing an offer was not done (read-only rule) | S1-021 |
| S15c | DMC reads bookings of its own tenant only | DMC | **PASS** | list HTTP 200: 6 booking(s) vs operator 6; unknown id -> HTTP 404 | S1-002 |
| S14b | DMC refused operator screens; agency list limited to its own tree | DMC | **PASS** | agencies:200 audit:403 dmcs:404 platform-settings:403; agencies visible to the DMC: 3 of 4 | S1-010 |
| S11d | DMC ledger and balances (its own book) | DMC | **PARTIAL** | ledger HTTP 200 (0 lines), balances HTTP 200; the book is empty here, so scope is not provable with data | S1-094 |
| S10b | DMC credit approval queue reachable | DMC | **PARTIAL** | HTTP 200, 0 request(s); no over-limit booking exists to approve and limits were not changed | S1-032 |
| S17b | DMC audit view | DMC | **PASS** | HTTP 200, 50 row(s) | S1-124 |
| S15d | Sub-agency of this DMC vs another tenant | DMC+SUB | **PARTIAL** | the sub-agency login belongs to this DMC's tree; with one DMC login the other-DMC comparison is still not possible | S1-003 |
| S18b | ATLAS as a DMC admin | DMC | **PARTIAL** | HTTP 404, 76 ms, status=NOT_FOUND | S1-191 |

Notes: the DMC owns all 15 hotels on staging, so "sees only its own hotels" is true but proves little; its booking list equals the operator's six because the test sub-agency sits in its tree. **ATLAS answers 404 for the DMC admin** (it answered for the operator): to confirm against the spec whether a DMC admin should have ATLAS (S1-191 is the operator wording). Still not run, by the read-only rule: S03/S04 write steps (offer, stop-sale), S09 creation of tenants, S10 over-limit booking (no limit data, limits must not be changed).

---

## Appendix A — pre-flight of 25 Nov (Serhat, PR #781 as first opened)

Kept for the record: it described the run as blocked on access (no login). This run supersedes its status line; its procedure notes (health endpoint is `/ready`, login route `POST /api/auth/login`) were correct.

## STAGING-QA-1 — pilot acceptance on staging (#776)

Status as of 2026-11-25T17:57Z: **0 PASS / 0 FAIL / 18 BLOCKED (AUTH)**.

Every scenario in `docs/analysis/PILOT-ACCEPT.md` (PR #764) needs an authenticated
session as one of the pilot roles. No staging account exists in the repository, in
the task thread, or in the worker channel, so the run cannot start. This document
records what could be verified without a login, the exact access the run needs, and
the procedure for the next round.

### 1. Blocker

| Fact | Evidence |
| --- | --- |
| Staging is up | `GET https://agent.bed4book.com/ready` -> `200` (0.31 s), `GET /app/` -> `200` (0.23 s), 2026-11-25T17:55Z |
| Staging serves the base build | `POST /api/auth/login` with a dummy body -> `401 {"error":"INVALID_CREDENTIALS"}`; `GET /api/me` -> `401`. Same `{ error }` envelope as the base branch |
| The login surface is the app build | `/app/` renders `#login`, `[data-testid=login-email]`, `[data-testid=login-password]`, `[data-testid=login-submit]`, and the four language switches (`lang-en/tr/ar/ru`) |
| No credentials are published | `docs/analysis/PILOT_DATA_V1.md` §5.7 lists the seven pilot logins but states "Demo password is set at load time and is not committed". Zero hits for a staging account in `docs/`, `infra/`, #753 and #60 |
| `/api/health` does not exist | `404` on staging, and the route is absent at base. `/ready` is the health endpoint to quote, not `/api/health` |

`/api/login` and `/api/session` return `404` because they are not the routes at this
base: the login route is `POST /api/auth/login` (`server/app.ts:112`).

### 2. Scenario matrix

Roles are the labels from PILOT-ACCEPT §2. `blocked` below means blocked on access,
not blocked on a missing feature — the "at base" column is the build status from
PILOT-ACCEPT §3 and is kept so a later run does not re-discover it.

| # | Area | Roles needed | Spec IDs | Status this round |
| --- | --- | --- | --- | --- |
| S01 | Contract and rate loading | DMCA | S1-021 | BLOCKED (AUTH) |
| S02 | Allotment | DMCA, A1 | S1-021, S1-112 | BLOCKED (AUTH) |
| S03 | SPO | DMCA, A1 | S1-021, S1-022 | BLOCKED (AUTH) |
| S04 | Stop-sale | DMCA, A1 | S1-021 | BLOCKED (AUTH) |
| S05 | Search with filters | A1 | S1-211, S1-213, S1-214 | BLOCKED (AUTH); filter panel not built at base |
| S06 | Booking | A1 | S1-112, S1-211, S1-213 | BLOCKED (AUTH) |
| S07 | Voucher | A1, L1 | S1-004, S1-072 | BLOCKED (AUTH) |
| S08 | Cancellation | A1, DMCA, BO | S1-112, S1-113 | BLOCKED (AUTH) |
| S09 | Onboarding (DMC + sub) | OP, DMCA | S1-040..047 | BLOCKED (AUTH) |
| S10 | Credit chain | A2, DMCA | S1-030..035 | BLOCKED (AUTH) |
| S11 | Ledger | OP, DMCA | S1-094, S1-103 | BLOCKED (AUTH) |
| S12 | Payment schedule | OP | S1-102 | BLOCKED (AUTH); no route or UI at base |
| S13 | Proforma | A1, BO | S1-071, S1-072 | BLOCKED (AUTH) |
| S14 | Permissions | OP, DMCA, A1 | S1-010, S1-011, S1-052, S1-053 | BLOCKED (AUTH) |
| S15 | Tenant isolation | A1, L1 | S1-002, S1-003, S1-023 | BLOCKED (AUTH) |
| S16 | 2FA | OP, DMCA | S1-122 | BLOCKED (AUTH) |
| S17 | Audit | OP, DMCA, A1 | S1-063, S1-124 | BLOCKED (AUTH) |
| S18 | ATLAS read + propose | OP | S1-191..194, S1-174 | BLOCKED (AUTH); ATLAS panel is operator-only |

Unblocked-by-access rows only: **0 of 18**. Rows that stay BLOCKED after access is
granted, because the feature is not built at base: S05 (filter panel), S12 (no
payment-schedule route or UI). Those two are product gaps, not QA gaps, and are
already listed in PILOT-ACCEPT.

### 3. What the run needs

Either of these, in order of preference:

1. **A staging login per pilot role.** The seven accounts in PILOT-ACCEPT §2 with
   their passwords, or staging equivalents:
   `system_admin` (OP), `back_office` (BO), two `master_agency` DMC admins (DMCA,
   DMCL), and four `sub_agency` users (A1..A3 under Aegean, L1 under Levant). Staging
   must also carry the same pilot data as PILOT_DATA §5: one hotel with rates per DMC,
   allotment, an SPO, a stop-sale rate plan, a credit line, and one pre-seeded booking.
2. **Or a read-only API token plus a database snapshot** for the same roles, if the
   owner prefers not to hand out UI logins. That weakens S05/S07/S13 evidence, which
   is screen-level by nature.

Without number 1 or 2 there is no honest PASS or FAIL to report: any row would be a
guess about a deployment nobody has logged into.

### 4. Procedure once access exists

1. Load `docs/analysis/PILOT-ACCEPT.md` §3 and run S01–S09 first, then S10–S18.
   Per scenario: UTC timestamp, role, screen or HTTP status, screenshot path under
   `docs/qa/776/screens/`, S1 clause, and one line naming the probable code location
   when the row is FAIL.
2. Create only the data the scenario needs, through the UI or API, as PILOT_DATA §5
   describes. Never run migrations, seed SQL, or integration tests against staging.
3. Replace the matrix in §2 with the real verdicts and put the pass/fail/blocked
   counts at the top of this file.

Screenshots go under `docs/qa/776/` and are committed. The untracked `ui-shots/`
directory from the local harness is not committed.

### 5. Spec and test mapping

- Spec: §S1.8 (spec line 104) fixes the four UI languages used in S07/S13 screenshots;
  §S1.24 (spec line 296) covers the S05 search rules; §S1.2 to §S1.7 carry the tenant
  and permission clauses exercised by S14 and S15.
- Existing tests that already prove behaviour off staging (so a staging FAIL is a
  deployment or data finding, not a design gap): `tests/server/booking.integration.test.ts`
  (S06, S08), `tests/server/dmc-credit.integration.test.ts` (S10),
  `tests/server/j24-proforma-issuer.integration.test.ts` (S13),
  `tests/server/tenant-404-admin-j16c` group (S15), `tests/server/f1-permissions` and
  `f2-package-matrix` (S14), `tests/server/language.test.ts:5` (J20, four languages).
- S05, S12, S18 have no ID-tagged test at base; S18 is operator-only in the UI
  (`web/app.js:458` `showAtlas`).

## 8. Re-check of the FAILs and PARTIALs against the code and the spec (Serhat, 27 Nov)

Docs-only pass: every finding below was read against base `74a76a39` and the open PR it names. No staging call was made and no product code is changed. The deployed bundle was compared with base to settle the "stale build" question. Served assets live under `/app/`, not `/web/` (`/web/app.js` answers 404): on 27 Nov, `https://bed4book-api-staging.up.railway.app/app/app.js` is 3753 lines, sha256 prefix `79cbb4a2712b`, the same as base; `/app/i18n.js` is 1465 lines, `cb263ebd8c4f`, also the same; `styles.css` is 699 lines, `380b73c6c822`, also the same. So the three UI files are **byte-identical** to base and nothing below is a deployment artifact.

Checks re-read: S12, S11a, S13a, S08c, S05c, S02a (server/AI findings), the mixed-language sub-agency screen, the `/api/ai/agents` 404, and S18b ATLAS 404 for a DMC admin.

### 8.1 Finding by finding

**1. S12 payment schedule.** The implementation is PR **#772** (`feature/s1-102-payment-schedule`, head `c66031af`, OPEN, MERGEABLE, non-draft). It adds `GET /api/finance/payment-schedule` in `server/finance-routes.ts`, `tests/server/payment-schedule.integration.test.ts` (S1-102, cases S1-102 and M221/M229) and mutation `M229`. **#913 is not this feature**: `feature/fin-pay-1-collections` adds `143_finance_payments.sql`, `150_payment_rejected_state.sql` and money-collection routes, not a due-date schedule. Spec: S1-102 under S1.9 finance (spec line 151). Action: merge #772, redeploy, re-run S12. Nothing to build.

**2. S11a empty ledger.** Postings are made by the DB, not by a route: trigger `bookings_ledger` (`server/migrations/050_finance_ledger.sql:115-125`) calls `ledger_post_booking` only when a booking becomes `approved` (`:117`), and reverses on `approved -> cancelled/rejected` (`:119`). `ledger_post_booking` (`:63-113`) writes:
- the **operator book** (`book_owner_id NULL`) only for a marketplace sale (`marketplace_buyer_cost`, `:81-91`) or a platform fee (`marketplace_platform_fee > 0`, `:86-91`);
- the **DMC book** (`book_owner_id = parent DMC`) for every sub-agency sale (`:94-99`);
- nothing at all when the nights total to zero (`IF sell = 0 THEN RETURN`, `:78`).

`GET /api/finance/ledger` without a `book` parameter reads the **operator** book (`server/finance-routes.ts:13-18` `scopeOf`, operator default `:16`, route `:33`). A sub-agency sale therefore posts nothing the operator book can show, which is exactly the 0 -> 0 result. Re-run: as operator read `?book=<dmc agency id>`; or log in as the DMC and read its own book. Expect a `booking` entry after approval and a `reversal` entry after the cancel. If both reads stay empty, then it is a posting bug; the first pass did not test that.

**3. S13a proforma bytes.** Not a renderer or clock artifact. When a proforma already exists, `issueProforma` returns the **stored** bytes and the stored hash (`server/app.ts:1467-1468`), and `sendProforma` echoes that hash in `X-Proforma-SHA256` (`:1526-1531`). A true repeat of the same document is therefore byte-identical by construction. A repeat that differs while the length matches means a **new version** was issued: the number advances by one digit (`PF-2026-000003` -> `PF-2026-000004`, `:1489`), which keeps the byte count equal. `CreationDate` is already taken from `issuedAt` (`server/proforma.ts:61`), so the clock plays no part; I also rendered the same payload twice locally with the embedded DejaVu font and a fixed `CreationDate` and got identical bytes. Recommendation: log `X-Proforma-Number` and `X-Proforma-SHA256` for each call, treat the same pair as a verified repeat, and list the versions through `/api/backoffice/bookings/:id/proformas` (`:1553-1563`) when a new one appears.

**4. S08c cancel status.** `server/app.ts:1109-1123`: the sub-agency cancel transitions from `draft`, `awaiting_credit_approval` and `pending`; when the booking belongs to the caller but sits in another status the route answers `409 CANCEL_NOT_ALLOWED` with the current status. `404 BOOKING_NOT_FOUND` is reserved for a booking that is not the caller's. 409 is the correct semantics (the record is visible, the action is not allowed); the PILOT-ACCEPT row that expects 404 should be corrected. Side note: the comment above the route says "draft or pending" while the code also allows `awaiting_credit_approval` - a stale comment, no behaviour change.

**5. S05c 21 nights.** Spec S1.24 line 335 sets a **default maximum of 21 nights** that a hotel contract may change; test ID S1-213 (spec line 339). `stayRestriction` (`server/app.ts:321-327`) returns `MAX_STAY` for that case (`DEFAULT_MAX_STAY_NIGHTS = 21`, `:319`) and the search filter then drops the offer, so the refusal is expressed as an empty list. No clause requires HTTP 400; the PILOT-ACCEPT wording should be softened. The contract exception remains unprovable from an empty list, so PARTIAL is the right verdict.

**6. S02a draft allotment.** `server/app.ts:847` chooses `draft` / `awaiting_credit_approval` / `pending`; `:855` calls `reserveNights` only when the booking is neither a draft nor awaiting credit approval; submit reserves at `:914`. A draft holds no allotment and submit decrements once, as expected. The calendar evidence already recorded can stand; the row can move to PASS. One product point found on the way: because of the same guard, an `awaiting_credit_approval` booking also holds no allotment and reserves only at approval (`:965`), so a parallel sale can take the rooms while credit approval is pending. That is a decision for the product, not a QA FAIL.

**7. Mixed-language sub-agency screen - the keys.** `web/app.js:108-114` holds `navAgency` with English literals (`Search`, `My Products`, `Reservations`, `Finance`, `Account`). For a sub-agency `navigation()` turns each flat entry into a group (`:631-641`); `nav()` then asks `navLabel("department." + id, label)` (`:696-697`) and the page title does the same (`:748-750`). `navLabel` (`:671-675`) queries `nav.department.<id>`, and **no `department.*` key exists in any of the four dictionaries**, so the sidebar item and the page title fall back to the English literal while the tabs and fields (which use `t()` directly) are Turkish. The keys for three of the five labels already exist in all four languages: `nav.search` (TR "Otel arama"), `nav.bookings` (TR "Rezervasyonlar"), `nav.account` (TR "Hesabim"); `nav.soon-my-products` and `nav.soon-balance` (the ids `navAgency` actually uses) do not exist and have to be added. The fix is web-side only: flat items must use `nav.<id>`, not `department.<id>`.

**8. `/api/ai/agents` 404.** The 404 is deliberate: `server/ai/center-routes.ts:9-11` answers `404 NOT_FOUND` for every role except `system_admin` and `back_office` (the same hiding convention as S1-192). The defect is on the caller side: `web/app.js:475-478` fetches the list for every role on every screen, and the `system_admin` guard runs only after the response (`:458`). Fix: skip the fetch unless `isOperator()`. No server change.

**9. S18b ATLAS 404 for a DMC admin.** Not intended by the spec. Code hides the surface three times: `POST /api/ai/assistant/ask` answers 404 for `master_agency` and `sub_agency` (`server/ai/owner-routes.ts:6-9`); the whole `/api/ai` router answers 404 for them (`server/ai/center-routes.ts:9-11`); and `web/app.js:458` shows the ATLAS trigger only to `system_admin`. Spec S1.20 (line 241) says the **DMC manager opens the assistant for its own users**, inside the scope and quota the operator granted, and test ID S1-173 (line 253) is exactly that rule. So a DMC admin without ATLAS is a gap (S1-173 unbuilt), not a defect of the DMC surface: classify it BLOCKED-NOT-BUILT. The 404 shape itself is correct for records outside the caller's scope (S1-176, S1-192).

### 8.2 Net effect on the summary

No new FAIL. One FAIL becomes "merge PR #772" (S12); one becomes a re-read (S11a); two become doc wording (S08c, S05c); one check changes method (S13a compares `X-Proforma-Number` + `X-Proforma-SHA256`, not bytes); one PARTIAL can close (S02a). The two UI items are web-only fixes with named lines (mixed-language labels, the AI-agents fetch), and the DMC ATLAS 404 is a not-built gap under S1.20/S1-173.

### 8.3 Row list of every FAIL, PARTIAL and UI FAIL

One row per first-run FAIL / PARTIAL / UI FAIL, with the class the task asks for. "New task needed" is the only column the DONE report repeats on #753. Spec IDs are the clause test IDs at base `74a76a39` (S1.24 line 339 for S1-211..215, S1.10 line 149 for S1-100..103, S1.11 line 155 for S1-110..114, S1.21 line 253 for S1-170..177, S1.22 line 317 for S1-190..197).

| # | Check | Spec ID | Class | Existing task or PR | New task needed + lane |
|---|---|---|---|---|---|
| 1 | S12 payment schedule 404 | S1-102 | not built yet (PR open) | PR #772 `feature/s1-102-payment-schedule` @ `c66031af` | none - merge #772, redeploy, re-run |
| 2 | S11a ledger 0 -> 0 after approve + cancel | S1-094, S1-103 | not a defect (read scope), re-run needed | none; read `?book=<dmc id>` or log in as the DMC | none now; if still 0 with data, server task (Claude-PC) |
| 3 | S13a proforma repeat, same size but different bytes | S1-071 | not a defect (method) | none | none - pass condition is identical `X-Proforma-Number` + `X-Proforma-SHA256` |
| 4 | S08c cancel of an approved booking answers 409, doc expects 404 | S1-113 | not a defect (doc wording) | PILOT-ACCEPT row (#764, folded in #979) | doc fix only, this lane |
| 5 | S05c 22-night stay answers 200 + 0 offers | S1-213 | not a defect (contract-raised default cap) | none | none - PARTIAL stays until a hotel with a higher limit is tested |
| 6 | S02a draft allotment | S1-021, S1-033 | not a defect, PARTIAL can close | none | none - follow-up is a product decision (see §8.1 item 6), owner |
| 7 | UI FAIL: mixed-language sub-agency menu and page title | S1-196, S1-190 | real defect (web only) | #853 WEB-I18N-PARITY, #858 WEB-I18N-STRINGS | web fix: `navLabel("department."+id)` looks up `nav.department.<id>`, a key that does not exist - pass the bare id, Claude-PC |
| 8 | UI FAIL: `/api/ai/agents` 404 on every sub-agency page | S1-191 (S1-192 hiding) | real defect (web caller) | none | web fix: skip the fetch unless `isOperator()`, Claude-PC |
| 9 | S18b ATLAS 404 for the DMC admin | S1-173, S1-191 | not built yet (no PR) | none; S1.20 clause is unbuilt | new server + web task, DMC AI autonomy, post-V1 (owner) |
| 10 | S03b SPO read, 0 offers, nothing created | S1-021 | not a defect (read-only rule, no data) | none | none; the separate "SPO never priced" gap is already reported |
| 11 | S11d DMC own ledger, 0 lines | S1-094 | not a defect (book has no rows yet) | same re-run rule as row 2 | none |
| 12 | S10b credit queue reachable, 0 requests | S1-032 | not a defect (precondition missing) | PILOT-SETUP #1072 seeds the over-limit booking | none - pilot data only |
| 13 | S15d sub-agency vs another DMC tenant | S1-003 | not a defect (one DMC on staging) | PILOT-SETUP #1072 seeds the second DMC | none - pilot data only |

Two spec IDs in the section 4 table were swapped and are corrected in place: S05b (6 rooms rejected) is **S1-211**, not S1-213, and S05c (21-night default) is **S1-213**, not S1-212; S1-212 is the 15:00 check-in rule and no check in this run covers it.

**New task needed: 3 rows** - #7 and #8 are web-only fixes with named lines (Claude-PC lane), #9 is the DMC assistant surface under S1.20 / S1-173 (post-V1, owner decision). Nothing else needs a new task; rows 1-6 and 10-13 are a merge, a re-read, doc wording, a product decision or pilot data.

## Update 30 Nov (Claude-PC, open non-DMC rows)

Lead order on #1416 (30 Nov): re-check the rows of this report that were still open, sub-agency and operator only; DMC rows stay BLOCKED
(#1196 section 6). Staging https://agent.bed4book.com, pilot logins from the owner's PC (never written anywhere). **No booking or other
record was created or changed in this pass.**

| Row | Was | Now | What was done / seen | Spec |
|---|---|---|---|---|
| S06c Stale quote (31 min) returns 409 QUOTE_EXPIRED | BLOCKED | **PASS** | sub-agency filled the booking form; the browser's booking POST was held back (never reached the server), then sent again after 31 minutes with the same body → **409 `{"error":"QUOTE_EXPIRED"}`**, no booking made (the quote is checked before anything is written, `server/app.ts:857-858`; lifetime 30 min, `server/quotes.ts:6`). Run through the UI preview's front end (same staging database) | S1-112 |
| S11a Ledger readable; cancellation appends reversal lines | PARTIAL | **PASS** | the 27 Nov run read the default (operator) book, which holds only AI-cost lines. The sale lives in the **DMC's book**: operator `GET /api/finance/ledger?book=<pilot DMC id>` → 4 entries: `Sale B4B-00000001` + `Reversal (cancelled): Sale B4B-00000001`, `Sale B4B-00000004` + its reversal, each reversal pointing at its sale (`reversesId`). Pending bookings post nothing (B4B-00000007 has no line), as designed | S1-094, S1-103 |
| S05e Result filters (price, board, stars, free cancellation) | BLOCKED (not built) | **PARTIAL** | the results page on staging now has the filter bar ("Filtreler", "0 tekliften 0 tanesi", hotel / location, sorting: recommended, price up / down, hotel name). The walk's dates had no offer, so the filters were not tried on results | S1-213 |
| S13a Proforma repeat unchanged | PARTIAL | PARTIAL | the only test booking left (B4B-00000007) is cancelled: proforma answers **409 `PROFORMA_REQUIRES_PENDING_OR_APPROVED_BOOKING`** — the right rule, but a repeat on a live booking needs a new test booking (not made) | S1-071 |

Not re-run: S05c / S05d (need a contract with long-stay and child-band prices; the pilot hotel prices only 1–6 Dec and 22–29 Apr), S08c
(needs a new approved booking), S12 (payment schedule, PR #772), S15b (needs a second tenant), S16 (no pilot account is asked for 2FA, see
STAGING-CHECK-V1-LOGIN "Update 30 Nov" U4).
