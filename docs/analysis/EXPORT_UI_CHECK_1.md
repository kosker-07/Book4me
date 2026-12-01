# EXPORT-UI-CHECK-1 - the Download control of PR #1514 against EXPORT-MATRIX and S1-115..S1-117

Task: #1525 EXPORT-UI-CHECK-1. Docs only; supports must-not-skip #889 (review of PR #1514).

Measured: PR **#1514** `UI-EXPORT-1` @ head `2187256148bb` (base ref `ui/claude-pc-devreq`,
open, non-draft, 21 files, +200/-18). Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md`
line 160 (S1-115..S1-117, owner decision 26 Nov). Screen inventory: `docs/analysis/EXPORT-MATRIX.md`
(#892, Table A, 22 screens).

Server side is **already merged**, not proposed: `server/export.ts` (REP-EXPORT-1, #888) landed
in #920 at base `1e7b75b4`. So the question this doc answers is narrower than "will export work":
does the UI in #1514 reach the route that exists, with the screen's filters, and where is the
screen still missing?

Method: read only the PR's file list and changed hunks, plus the export call sites on base
(`git grep exportRows`). No whole files, no CODEMAP.

## 1. What #1514 actually wires

One shared component `web/export-control.js` (new, 44 lines) is imported by seven screens and
called from eight places. It builds `/path?<screen filters>&format=csv|xlsx|pdf`, reuses the
app's `download(url, name)` primitive (`web/service.js:157-182`), turns 413 into
`exp.tooLarge` and 403 into `exp.forbidden`, and prints any other error through the caller's
`errText`. It sends **no** column list and **no** paging state, by design.

| Call site | Screen | Route it calls |
|---|---|---|
| `web/app.js` `bookings()` | back-office reservations (sub-agency is excluded: `isAgency() ? null : ...`) | `bookingBase()` = `/api/backoffice/bookings` |
| `web/audit-log.js` `renderAuditLog()` | audit log (operator or DMC) | `/api/admin/audit` or `/api/dmc/audit` |
| `web/crm.js` `crmPipeline()` | CRM pipeline | `/api/crm/opportunities` |
| `web/dmc-panel.js` `dmcSubagencies()` | DMC sub-agencies | `/api/dmc/subagencies` |
| `web/finance.js` `finance()` | balances | `/api/finance/balances` |
| `web/finance.js` `finance()` | ledger | `/api/finance/ledger` |
| `web/query-log.js` `renderQueryLog()` | query log | `/api/admin/query-log` |
| `web/reports.js` `reports()` | sales report (replaces the old one-off CSV button) | `/api/reports/sales` |

Every control is created with `formats: ["xlsx","csv","pdf"]`. S1-115 gives Excel+CSV to every
list and PDF to reports and documents, so PDF on a list is extra surface, not a missing feature;
it is called out per row below only where it matters (a PDF of 5,000 ledger lines).

Server export routes that exist at this base (`git grep exportRows`): back-office bookings
(`server/app.ts:1280`), audit x3 (`server/audit-read-routes.ts:33`, one handler, three roles),
CRM opportunities (`server/crm/pipeline.ts:110`), DMC sub-agencies (`server/dmc-routes.ts:23`),
ledger (`server/finance-routes.ts:49`), balances (`:75`), query log
(`server/query-log.ts:111`), sales (`server/report-routes.ts:76`). Ten route paths, eight
handlers. Every one caps at `EXPORT_MAX_ROWS = 5000` (`server/export.ts:35`), answers
`413 EXPORT_TOO_LARGE`, and writes `export.downloaded` through `exportRows`
(`server/export.ts:198`).

## 2. Screen x control table (22 screens of EXPORT-MATRIX Table A)

`Diff` = is there a control for this screen in PR #1514 (file). `Formats` = what the control
offers (or the server route supports when there is no control). `Server` = the file is produced
by the server `?format=` route or built in the browser. `Filters` = does the request carry the
screen's own filter state. `Mask` = are the S1-121 / S1-073 masked columns kept in the file.

| # | Screen | Diff | Formats | Server | Filters | Mask | Gap |
|---|---|---|---|---|---|---|---|
| A1 | Reservations (sub-agency) | no (excluded in `web/app.js`, `isAgency()`) | none | no route: `GET /api/agency/bookings` (`app.ts:1113`) has no `format` branch | - | guest PII never selected, so nothing to mask | **S1-115 unmet**: the one list a sub-agency sees has no download; needs a server route before a button |
| A2 | Reservations (back office) | yes `web/app.js` | xlsx, csv, pdf | server `/api/backoffice/bookings?format=` (`app.ts:1280`) | yes: `status`, `from`, `to` from the screen's filter bar (`bookingFilters()`, URLSearchParams) | guest e-mail/phone absent from `BOOKING_EXPORT_COLUMNS`; `agency_name` already hidden for a foreign agency in SQL | screen shows last 500 with no paging, file returns up to 5,000 -> file has rows the screen never showed (S1-115 literal reading); PDF on a list |
| A3 | My hotels | no | none | no export branch on `GET /api/backoffice/hotels` | - | owner identity not exported at all | S1-115 unmet; no server route |
| A4 | Agencies | no | none | no export branch on `GET /api/admin/agencies` (`admin-routes.ts:648`) | - | markup/fee of a foreign agency (server NULLs them in JSON; an export must reuse that row shape) | S1-115 unmet; no server route |
| A5 | Users | no | none | no export branch on `GET /api/admin/users` | - | staff e-mail is staff PII, not S1-121 | S1-115 unmet; no server route |
| A6 | Query log | yes `web/query-log.js` | xlsx, csv, pdf | server `/api/admin/query-log?format=` (`query-log.ts:111`) | yes: `from`, `to`, `actorKind`, `zeroResult`; `limit`/`offset` deliberately not sent | `agency_id`/`hotel_id` kept; no masked field defined for this screen | screen pages 100 at a time, file returns all filtered rows up to 5,000; no `errText` passed, so a failure prints the raw code |
| A7 | Sales report | yes `web/reports.js` | xlsx, csv, pdf | server `/api/reports/sales?format=` (`report-routes.ts:76`) | yes: `from`, `to`, `status` = all three screen filters | no guest contact column; seller/buyer scope comes from the same `salesRows` as the screen | the old working `/api/reports/sales.csv` button is replaced; both routes stay (no regression, one behaviour change: `xlsx`/`pdf` now reachable) |
| A8 | Ledger | yes `web/finance.js` | xlsx, csv, pdf | server `/api/finance/ledger?format=` (`finance-routes.ts:49`) | yes: `book`, `from`, `to` | `party_name`/`party_agency_id` scoped in SQL; no mask needed | screen cap equals file cap (both 5,000); PDF of a ledger is allowed |
| A9 | Balances | yes `web/finance.js` | xlsx, csv, pdf | server `/api/finance/balances?format=` (`:75`) | yes: `book` | party identity scoped in SQL | none open; screen has no cap, file caps at 5,000 |
| A10 | Audit log | yes `web/audit-log.js` | xlsx, csv, pdf | server `/api/admin/audit` or `/api/dmc/audit` `?format=` (`audit-read-routes.ts:33`) | yes: `from`, `to`, `actor`, `action`, `entity`; paging not sent | **no**: `before`/`after` jsonb shipped raw and `actor_id` not stripped for a DMC | support rows are excluded by scope (good); sub-agency audit route exists but has no screen; no `errText`, raw code on failure |
| A11 | CRM pipeline | yes `web/crm.js` | xlsx, csv, pdf | server `/api/crm/opportunities?format=` (`crm/pipeline.ts:110`) | n/a: the screen has no filter bar, none sent (correct) | **no mask module anywhere**: file carries `owner_id`, both agency ids, `lost_note`; no contact e-mail/phone column exists at base, so nothing leaks today | CRM masking stays the pre-existing gap (#469 does not cover CRM); PDF on a board |
| A12 | CRM reminder rules | no | none | no export branch on `GET /api/crm/reminder-rules` | - | - | S1-115 unmet; no route. A reminder *rule* list is arguably not a report, but the owner decision says "every list" |
| A13 | AI agents / runs / approvals | no | none | no export branch in `server/ai/center-routes.ts` | - | - | S1-115 unmet; no route |
| A14 | AI cost | no | none | no route (`listAiCosts` only, `server/ai/cost.ts`) | - | operator-only by rule | no route and no screen; nothing for the UI |
| A15 | My sub-agencies | yes `web/dmc-panel.js` | xlsx, csv, pdf | server `/api/dmc/subagencies?format=` (`dmc-routes.ts:23`) | none on screen (API has `search`, the screen has no box) | no masked field | the screen should gain the `search` box it already supports, otherwise the file and screen always match trivially |
| A16 | Credit approvals | no | none | no export branch on `GET /api/dmc/credit-approvals` (`app.ts`) | - | - | S1-115 unmet; no route. It is a queue, still a list screen |
| A17 | Credit limits | no | none | no list route | - | - | blocked on the route, not on export |
| A18 | Distribution rules | no | none | no export branch on `GET /api/admin/distribution-rules` (`distribution-routes.ts:38`) | - | supplier identity | S1-115 unmet; no route |
| A19 | Market groups | no | none | no export branch on `GET /api/admin/market-groups` (`contract-routes.ts:208`) | - | - | embedded in contract detail; button would sit in the editor |
| A20 | Statement of account | no | none | no route (statement is PR #1093) | - | party identity | blocked on the statement route |
| A21 | Profitability / demand / supplier / service reports | no | none | no route | - | margin and net price must never appear | blocked on #888 follow-up + screens |
| A22 | Contract import preview | no | none | upload, not a list (`contract-import-routes.ts:40`) | file-implied | - | the parsed rows are already in memory; a client-side CSV needs no route (see EXPORT-MATRIX section 2 note) |

Counts: **8 of 22** screens have a control (#1514): A2, A6, A7, A8, A9, A10, A11, A15.
**14 have none**: A1, A3, A4, A5, A12, A13, A14, A16, A17, A18, A19, A20, A21, A22.
A1 is the one with a real scope failure: S1-115 says every list, and the sub-agency booking list
is a list the product ships today.

## 3. Screens with no Download

Fourteen. Ten of them have a readable list route but no `?format=` branch (A1, A3, A4, A5, A12,
A13, A16, A18, A19 and the sub-agency audit half of A10); four have no list route at all
(A14, A17, A20, A21) and one is an upload (A22). So the missing work splits cleanly:

- **server-only** (a `?format=` branch on an existing route, then a one-line control):
  A1, A3, A4, A5, A12, A13, A16, A18, A19.
- **route + screen first** (no point adding a button): A14, A17, A20, A21, A22.
- **sub-agency audit**: the route is there (`/api/agency/audit`, `audit-read-routes.ts:41`) and
  `renderAuditLog` never calls it (it picks `/api/dmc/audit` or `/api/admin/audit` only), so the
  screen must exist before the button means anything.

A1 is worth its own ticket: `GET /api/agency/bookings` (`app.ts:1113`) is the only list a
sub-agency sees, and #1514 skips it deliberately (`isAgency() ? null : ...`). Until the route
gains the export branch, S1-115 fails for the smallest customer role.

## 4. Screens that build the file in the browser

**None.** All eight controls call a server route with `?format=`; `web/export-control.js` has no
serialiser, no Blob assembly and no column list of its own. That is the right shape for S1-116
(the file cannot drift from the screen's scope because the server row function is shared).

The one screen where a browser-built file would be legitimate is A22 (contract import preview):
the parsed rows are already in memory and the endpoint is an upload. It has no control, so today
the answer is "no screen builds a file in the browser".

## 5. The 4-language strings for the control

`web/i18n.js` gains six keys in each of the four dictionaries (`en`, `tr`, `ar`, `ru`):
`exp.download`, `exp.xlsx`, `exp.csv`, `exp.pdf`, `exp.tooLarge`, `exp.forbidden`. Key parity is
complete (6 x 4 = 24 lines in the diff) and `tests/e2e/export-control.e2e.mjs` re-reads every
label through `t()` in en/tr/ar (RTL) and ru, at 1440 and 390 px, so a missing translation fails
the test instead of shipping an English word.

What is still missing around the control:

- **Two call sites pass no `errText`.** `web/audit-log.js` and `web/query-log.js` rely on
  `exportControl`'s default `errText = (e) => String(e?.message ?? e)`, so a refused or failed
  request prints a raw server code (for example `INVALID_EXPORT_FORMAT`) on an EN/AR/RU screen.
  The other six call sites pass the app's `errText`, which is at least a sentence.
- **`errText` itself is Turkish-only** (`web/service.js:3-43`, 35 codes, no `t()`), and it has
  **no** `INVALID_EXPORT_FORMAT` and no `EXPORT_NOT_ALLOWED` entry. So even the six "good" call
  sites show a Turkish sentence (or `İşlem başarısız: INVALID_EXPORT_FORMAT`) to an English
  user on an export-specific failure. This is the same catalogue defect reported for the login
  screen, now reachable from a new button.
- **`exp.forbidden` is unreachable today.** `server/export.ts` never answers
  `403 EXPORT_NOT_ALLOWED`; there is no `export` verb in `MODULES`
  (`server/permissions.ts:7`) and no action column in `department_permissions`
  (`073_permission_engine.sql:42-46`). Any role that can read the list can download it. The
  string is correct and ready for S1.2b, but S1-117's "no export permission means no download"
  is **not implemented** - only the audit row (`export.downloaded`) exists.
- **`exp.tooLarge` hardcodes "5,000 rows"** in all four languages. That matches the single
  `EXPORT_MAX_ROWS = 5000` at base, so it is true today; if the tiered caps of EXPORT-MATRIX
  section 3.1 land (50,000 for ledger/query-log, job-based for audit/statement), the sentence
  must take the cap from the `413` body instead of the dictionary.
- **Turkish neighbours on the same screens.** `web/reports.js` still renders its filter labels
  and status names in Turkish (`'Giriş tarihi (başlangıç)'` and the `statusTR` status names at the top of the file), so on the AR
  screen the new 4-language Download control sits inside a Turkish filter bar. That is a
  pre-existing i18n gap, not a #1514 regression, but it is the visible one next to the new work.

## 6. Cross-cutting gaps the review should weigh

1. **File vs screen row count.** S1-115 says the file returns the same rows as the screen with
   the same filter. A2 (500 on screen), A6 and A10 (100 per page) send the filters but not the
   window, so the file is a *superset* of what the user saw. For A7, A8 and A9 the caps already
   match. Either the screens gain paging, or S1-115 is read as "same filter, whole set" - one
   decision, not three.
2. **No export permission (S1-117).** Download is authorised only by the list route's own read
   role. The audit row exists (`export.downloaded`, `server/export.ts:198`, action/entity/detail
   filled), so the "every download is audited" half of S1-117 passes; the "no permission means no
   file" half cannot pass until the `export` action exists.
3. **Masking (S1-116).** No mask module at base (`grep -c mask server/` = 0). The two screens
   that carry guest contact columns (back-office list, sales report) do not select them into the
   export column sets, so nothing leaks today; the audit `before`/`after` jsonb is the one file
   that ships unrestricted structure, and CRM has no mask rule at all. The control is not the
   place to fix this - the row function is - but the review should not read "8 screens wired" as
   "S1-116 met".
4. **PDF on lists.** Every control offers PDF, including the ledger and the query log. S1-115
   gives PDF to reports and documents. If #888 keeps PDF on list routes, a 5,000-row ledger PDF
   is reachable from the UI; if it should not, the control's `formats` array per screen is the
   place to trim (reports keeps three, lists keep two).
5. **Test coverage.** `tests/e2e/export-control.e2e.mjs` exercises **only** the sales report
   control (filters forwarded, empty filters dropped, 413 and 403 notes, en/tr/ar/ru, 1440/390).
   The other seven call sites have no e2e. A cheap addition per screen would be one assertion
   that the control exists and that its request carries the filter names the screen owns.
6. **The old sales CSV route stays.** `/api/reports/sales.csv` (`report-routes.ts:81`) is still
   live and still documented as the machine contract, while the UI now uses
   `/api/reports/sales?format=csv`. Two CSV spellings of the same report will drift; either
   deprecate the old one or make it an alias, and say which in the PR body.

## 7. Evidence

| Claim | Where |
|---|---|
| one shared control, eight call sites | `web/export-control.js` (new); imports in `web/app.js`, `audit-log.js`, `crm.js`, `dmc-panel.js`, `finance.js`, `query-log.js`, `reports.js` (PR #1514 diff) |
| sub-agency bookings excluded on purpose | `web/app.js` `bookings()` hunk: `isAgency() ? null : exportControl(...)` |
| six `exp.*` keys in four languages | `web/i18n.js` diff, +24 lines (6 per dictionary) |
| control re-reads labels through `t()` and checks RTL/390 px | `tests/e2e/export-control.e2e.mjs` (new, 59 lines) |
| export layer merged before this PR | `server/export.ts` at base `1e7b75b4`; #920 REP-EXPORT-1 merged |
| ten export route paths, one cap 5,000 | `git grep -n "exportRows(" server/`; `server/export.ts:35` `EXPORT_MAX_ROWS` |
| every export is audited | `server/export.ts:198` `audit(..., "export.downloaded", ...)` |
| no export verb in permissions | `server/permissions.ts:7` `MODULES`; `server/migrations/073_permission_engine.sql:42-46` |
| no masking module at base | `git grep -c mask server/` = 0 |
| audit file ships `before`/`after` raw | `AUDIT_EXPORT_COLUMNS` (`server/audit-read-routes.ts:10`) |
| back-office booking export columns carry no guest contact | `BOOKING_EXPORT_COLUMNS` (`server/app.ts:1264`) |
| agency bookings route has no `format` branch | `server/app.ts:1113` (GET `/api/agency/bookings`) |
| old sales CSV route still live | `server/report-routes.ts:81` |
