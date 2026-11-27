# S1-SEC-GAP — tenant isolation and security clauses (S1-001..005, S1-120..126)

Analysis only. Base `claude/clever-thompson-awnwcc` @ `642b4dd`, read 25 Nov 2026, re-read at
`86db134` on 25 Nov 19:41Z when the S1-120 owner decision landed (§2.1).

Source: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` §S1.1 (line 14) and §S1.12 (line 139).
Both line references in task #706 are correct; the ID ranges match the spec. This is the first gap table
in this lane where the brief and the spec agree.

State scale:

- **DONE** — code and a test exist at base.
- **PARTIAL** — code exists but a named part of the clause, a test, or a panel is missing.
- **MISSING** — no implementation at base.

Note on tests: almost no test at base carries its spec ID. Where a test proves the behaviour but is not
named `S1-12x`, the row says so. PR #678 (`test/s1-097-098-120-122-coverage`, MERGEABLE) starts tying
clauses to IDs; it is the natural place to finish that mapping.

## 1. S1-001..005 — tenant, role and panel isolation

| ID | Clause (short) | State | Evidence at base | Open PR / issue | Proposed next task |
| --- | --- | --- | --- | --- | --- |
| S1-001 | Three panels have separate permission matrices; no upper-level or foreign-tenant data leaks | PARTIAL | `server/permissions.ts` `MODULES` + `TOGGLE_GATED` + `fromRow()`; `server/http.ts` `authenticate`/`roles` gate every router; `tests/server/f1-permissions.test.ts` and `security.test.ts` cover the resolver and the role gate | — | Named test that a DMC session cannot read operator-only routes and vice versa, per panel. Today the matrix is unit-tested, the three-panel invariant is not |
| S1-002 | Foreign and missing IDs give the same 404 (no side channel) | PARTIAL | `tests/server/tenant-404-sweep.integration.test.ts` (runtime, 3 DMC sub-agency endpoints), `tenant-404-admin-j16c.integration.test.ts` (names S1-002/S1-003), `tenant-404-booking.integration.test.ts`; `tests/server/tenant-404-route-inventory.md` lists 45 routes | — | Extend the sweep to the inventory. The inventory itself marks 40 of its 45 rows "Pending PG execution"; 2 more rows are covered by the booking sweep. This is the single biggest security test gap in the spec |
| S1-003 | List, search and report isolation per tenant | PARTIAL | `server/report-routes.ts:30-35` filters buyers/sellers by `agency_id`/`parent_agency_id`; `tenant-404-sweep` covers lists; `tests/server/finance-tenant.integration.test.ts` | — | Report-specific isolation test (`reports.integration.test.ts` exists but does not name S1-003) and a search isolation case in `server/app.ts` `/api/agency/searches` |
| S1-004 | On sub-agency voucher/proforma BED4BOOK is the seller | PARTIAL | `server/documents-i18n.ts:4` ("Seller always stays BED4BOOK… DMC name never appears in the PDF"), `:12` `pdfTitleVoucher: "BED4BOOK Voucher {{no}}"`, `:42` footer; `server/voucher.ts:55,71` PDF metadata and logo fallback; `server/proforma.ts` uses the same dictionary | — | Assertion in `tests/server/dmc-documents.integration.test.ts`: the rendered PDF/DMC contract text must not contain the sub-agency name, and must contain `BED4BOOK` |
| S1-005 | API, file and notification isolation | PARTIAL | Voucher download is scoped and audited: `server/app.ts:1415-1436` (sub-agency: own bookings only; audit row `voucher.generated`). No notification subsystem exists at base: no `notifications` table, no route, no sender | — | Notification isolation is a build task, not a test task. Files/API are covered by S1-002's sweep once it expands |

## 2. S1-120..126 — privacy and production security

| ID | Clause (short) | State | Evidence at base | Open PR / issue | Proposed next task |
| --- | --- | --- | --- | --- | --- |
| S1-120 | Guest data retention per category/country, delete or irreversible anonymisation at expiry | MISSING at base | No retention, TTL or anonymisation code at base: `grep -rn -e retention -e anonymi server/` returns nothing; no migration adds retention columns | PR #436 `feature/priv1-guest-retention` @ `6467260b` (**CLOSED unmerged** 25 Nov 21:42:43Z; accepted at `4cc2349`) | Reopen #436 or open a fresh PR from the branch, then merge. The owner fixed the default on 25 Nov 2026 (**48 months**, §2.1), the branch encodes it with S1-120a..e tests, and at `6467260b` it merges into base `d7d9b233` cleanly. Nothing is left to decide or rebase |
| S1-121 | Field-level masking in lists and exports | MISSING | `grep -rn "mask" server/` returns nothing; exports emit raw rows | PR #469 `feature/sec1-field-masking` (open, CONFLICTING) | Rebase #469 onto `642b4dd` first; the branch conflicts before it can merge. Pair with #436 because both touch guest PII |
| S1-122 | TOTP 2FA mandatory for operator and DMC admins | PARTIAL | `server/totp-routes.ts:8` requires `system_admin`, `back_office`, `master_agency`; AES-256-GCM secret at `:9`; hashed recovery codes; `server/app.ts:141` returns `twoFactorRequired` + `enrolRequired`; `tests/server/f4-totp.integration.test.ts` | PR #419 `feature/codex-l-f4-2fa-ui` (open, not draft) | Server enforcement is done. Residue is the UI: no enrolment or challenge screen on base. Merge #419, then verify a `master_agency` user cannot reach `/api/*` without a TOTP challenge |
| S1-123 | Password reset only through the hierarchical admin | DONE | `server/password-reset-routes.ts:43` operator → any user; `:44` DMC admin (`master_agency`) → own users only; no e-mail reset route exists; covered by `tests/server/f5b-dmc-user-list.integration.test.ts` and `tenant-404-sweep` | — | Rename or annotate a test with `S1-123` (cheap, #678 pattern) |
| S1-124 | Each panel sees its own audit scope; support sessions only in operator audit | DONE | `server/audit-read-routes.ts:1-27`: three endpoints (`/api/admin/audit`, `/api/dmc/audit`, `/api/agency/audit`), scope fixed in SQL before pagination, DMC query excludes platform/support actors; `authenticateSupport` used only on the DMC route; `tests/server/f6-audit.integration.test.ts`, `audit-coverage.integration.test.ts` | — | Add `S1-124` to the f6 test name |
| S1-125 | PITR plus daily/weekly backup with a verified restore | PARTIAL | `infra/runbooks/backup-restore.md` documents provider PITR, `pg_dump --format=custom` and a restore drill; nothing in the repo proves the provider setting is on | PR #422 `feature/l2-gl2-backup-drill-schedule` (draft) | Keep the claim as "runbook only, not verified" until #422 lands and one drill has a dated artifact. Do not mark DONE from a doc |
| S1-126 | Session ends after 1 hour idle; refresh does not log out an active user | DONE | `server/security.ts:5` `IDLE_TTL_SECONDS = 60 * 60`; `server/http.ts:39` cookie `Max-Age`; `:44` `exp = min(now+IDLE, claims.max)`; `:91` renewal; `tests/server/session-idle.test.ts` SI1 (renew after 5 min) and SI2 (reload keeps session); `session-cookie.integration.test.ts` | — | Rename SI1/SI2 with `S1-126` (#678 pattern) |

### 2.1 S1-120 retention — owner decision 25 Nov 2026: guest identity is kept 48 months

The default is **48 months after check-out = 1461 days** (4 × 365 + 1 leap day); at expiry the guest
identity is **anonymised, not deleted**. The PR #436 branch already encodes exactly this (branch only;
the PR is closed unmerged, see Consequences below), so the default is no longer an open question:

- `server/migrations/114_guest_data_retention.sql:3-4` carries the decision in the header and `:21-22`
  seeds `data_retention_rules('guest_identity', NULL, 1461, 'anonymise', 0)`. A `NULL` country is the
  default; a country rule wins over it, and the newest row per category+country wins
  (`DISTINCT ON (category, country_code)`, `server/privacy/retention.ts:37-40`). `action` also accepts
  `delete`, for categories where deletion is allowed; the identity default is `anonymise`.
- `server/privacy/retention.ts:11` `ANONYMISATION_TOKEN = "[redacted]"` — a fixed token, not a hash,
  because a hash of a name is still personal data.
- Financial rows are never touched (ledger entries/lines, proformas): the job rewrites `booking_guests`
  names only, and `bookings.guest_data_anonymised_at` (`114:28`, `retention.ts:97-98`) makes a second
  run a no-op.
- The `006` immutability trigger keeps one narrow bypass: only inside a transaction that sets
  `app.privacy_retention_anonymise = 'on'`, and only when both names become `[redacted]` while every
  other column stays byte-identical; anything else still raises `42501` (`114:46-68`).
- `audit_logs.actor_id` becomes nullable, guarded by
  `CHECK (actor_id IS NOT NULL OR action LIKE 'privacy.%')` (`114:33-44`), so the scheduled job can
  write an anonymous audit row while a user-written row can never lose its actor.
- Tests are in the branch: `tests/server/privacy-retention.integration.test.ts` S1-120a (anonymisation
  leaves the ledger and proforma intact), b (country rule beats the default), c (not-yet-expired and
  already-anonymised rows are skipped, second run is a no-op), d (a normal `booking_guests` UPDATE is
  still refused), e (only the operator manages rules; every change is audited). They are DB-gated
  (`skip` without `DATABASE_URL`), so a green run needs a database, not just a rebase.

Consequences, in order:

1. **#436 is CLOSED unmerged** — head `6467260b`, closed 25 Nov 21:42:43Z one minute after a
   "DONE — next task please" comment from the jarvis-l2 lane. Claude had ACCEPTED `4cc2349`, and the
   head has moved past it (`6467260b` "show system audit rows, re-read retention rule per booking, one
   rule per scope"). The clause content is settled and the branch merges into base cleanly
   (`git merge-tree --write-tree` returns a bare tree), so the missing step is a merge, not a rebase.
2. **Country overrides are data, not code.** A pilot country needs its own row only if 48 months is
   wrong there. That is a legal review item, and it can land after the default.
3. This table measures **base**, where the clause is still MISSING. After #436 merges, S1-120 moves to
   DONE once a CI run actually executes S1-120a..e against a database.

## 3. Summary

| Group | DONE | PARTIAL | MISSING |
| --- | --- | --- | --- |
| S1-001..005 (isolation) | 0 | 5 | 0 |
| S1-120..126 (privacy/production) | 3 | 2 | 2 |
| **Total (12)** | **3** | **7** | **2** |

The isolation half is all PARTIAL, and the reason is uniform: the server code scopes correctly, but the
proof is a 3-of-45 runtime sweep (2 more routes are covered by the booking sweep). The privacy half splits cleanly — session, reset and audit are done;
retention and masking are entirely in open PRs.

## 4. Open PRs that carry these clauses

| PR | Branch | Clauses | Mergeability |
| --- | --- | --- | --- |
| #436 | `feature/priv1-guest-retention` | S1-120 (owner default 48 months, §2.1) | **CLOSED unmerged** @ `6467260b` (accepted at `4cc2349`); merges cleanly into base |
| #469 | `feature/sec1-field-masking` | S1-121 | CONFLICTING |
| #419 | `feature/codex-l-f4-2fa-ui` | S1-122 (UI) | UNKNOWN at query time (open, not draft) |
| #422 | `feature/l2-gl2-backup-drill-schedule` | S1-125 | UNKNOWN at query time (draft) |
| #678 | `test/s1-097-098-120-122-coverage` | S1-120, S1-121, S1-122 test IDs | MERGEABLE |

#678 is the model for the rest of this table: it adds no product code, it only binds spec IDs to tests
that already exist. Doing the same for S1-002/S1-003 and S1-126 costs one small PR and makes the gap
visible to any gate that greps for spec IDs.

## 5. Proposed next tasks, in value order

1. **SEC-SWEEP** — finish the tenant-404 sweep. 40 routes are inventoried and unverified; each one is a
   possible side channel. This is the highest-value security task in the spec and it is testable
   without new product code.
2. **SEC-PRIV** — reopen #436 and land it with #469. #436 already carries the 48-month default and
   S1-120a..e, and it now merges cleanly, so landing it is the whole job for S1-120; the named tests
   exist. Both branches touch guest PII, so land them separately only after #469 is rebased
   (`docs/CODEMAP.md` and `tests/ci/ci3-baseline.json` conflict).
3. **SEC-2FA-UI** — merge #419 and prove the challenge cannot be skipped for `master_agency`.
4. **SEC-IDS** — bind `S1-123`, `S1-124`, `S1-126` to their existing tests (one-liners).
5. **SEC-NOTIFY** — notification isolation is a build task: there is no notification subsystem at base,
   so S1-005's third clause cannot be tested yet.

## 6. Open questions for the owner

1. S1-125: may the runbook plus a provider console screenshot count as DONE, or does the clause need a
   dated restore artifact in the repo?
2. S1-002: does "same observable behaviour" extend to response timing? Today the sweep only asserts
   status and body. Timing equality is much harder and probably not intended.
3. ~~S1-120: the spec says retention per data category and country, but names no durations.~~ **Answered
   25 Nov 2026:** default 48 months (1461 days) after check-out, then irreversible anonymisation; a
   country rule may override; ledger and proforma rows are untouched (owner decision, §2.1 here and
   spec §S1.12 via PR #797). Still open: the *per-category* matrix beyond the guest identity default.

## 7. Evidence method

- Every `file:line` above was read at `642b4dd` with `sed -n`/`grep -n`.
- Absence claims use repo-wide greps: `grep -rn -e retention -e anonymi server/`, `grep -rn "mask" server/`,
  `grep -rn "notifications" server/*.ts`.
- Test presence: `ls tests/server | grep -iE "totp|session|audit|tenant|permission|document"` and
  per-ID `git grep -l "S1-12x" -- tests/ server/`.
- PR state: `gh pr view <n> --json headRefName,mergeable,isDraft` on 25 Nov 2026 14:15 UTC.
