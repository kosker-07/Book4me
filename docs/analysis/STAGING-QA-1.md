# STAGING-QA-1 — pilot acceptance on staging (#776)

Status as of 2026-11-25T17:57Z: **0 PASS / 0 FAIL / 18 BLOCKED (AUTH)**.

Every scenario in `docs/analysis/PILOT-ACCEPT.md` (PR #764) needs an authenticated
session as one of the pilot roles. No staging account exists in the repository, in
the task thread, or in the worker channel, so the run cannot start. This document
records what could be verified without a login, the exact access the run needs, and
the procedure for the next round.

## 1. Blocker

| Fact | Evidence |
| --- | --- |
| Staging is up | `GET https://agent.bed4book.com/ready` -> `200` (0.31 s), `GET /app/` -> `200` (0.23 s), 2026-11-25T17:55Z |
| Staging serves the base build | `POST /api/auth/login` with a dummy body -> `401 {"error":"INVALID_CREDENTIALS"}`; `GET /api/me` -> `401`. Same `{ error }` envelope as the base branch |
| The login surface is the app build | `/app/` renders `#login`, `[data-testid=login-email]`, `[data-testid=login-password]`, `[data-testid=login-submit]`, and the four `lang-en|tr|ar|ru` switches |
| No credentials are published | `docs/analysis/PILOT_DATA_V1.md` §5.7 lists the seven pilot logins but states "Demo password is set at load time and is not committed". Zero hits for a staging account in `docs/`, `infra/`, #753 and #60 |
| `/api/health` does not exist | `404` on staging, and the route is absent at base. `/ready` is the health endpoint to quote, not `/api/health` |

`/api/login` and `/api/session` return `404` because they are not the routes at this
base: the login route is `POST /api/auth/login` (`server/app.ts:112`).

## 2. Scenario matrix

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
| S08 | Cancellation | A1, DMCA, BO | S1-112, S4-034 | BLOCKED (AUTH) |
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

## 3. What the run needs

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

## 4. Procedure once access exists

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

## 5. Spec and test mapping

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
  (`web/app.js:452` `showAtlas`).
