# CRM interaction timeline: the spec line, the sources on base, and a proposal

- Task: #876 (CRM-TIMELINE-PROPOSAL), gap **B9** of `docs/analysis/CRM-API-GAP.md` (PR #868).
- Base: `claude/clever-thompson-awnwcc` @ `b1ff413d`.
- Scope: analysis only. This file proposes spec text and test IDs. It does **not** change
  `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md`; spec text is written by the tech lead.

The spec asks for one interaction timeline per company and never gives it a test ID. That is the
whole gap: the requirement exists, the identifier does not, so nothing can be marked DONE or MISSING
against it. Sections 1 and 2 below state what exists; sections 3 to 5 propose the missing contract.

---

## 1. The exact spec lines that ask for it

Two lines, both inside §S1.21 (spec line 226):

> **§1, line 235** (customer 360 screen): "... açık bakiye ve kredi kullanımı, açık vakalar, memnuniyet
> puanı ve **son etkileşimler**." [open balance, credit use, open cases, satisfaction, last interactions]

> **§6, line 245** (relations between companies): "Her şirket (DMC, alt acente, otel, tedarikçi) için
> **tek zaman çizelgesi**: görüşmeler, notlar, e-postalar, sözleşmeler, anlaşmazlıklar, vakalar,
> ödemeler." [one timeline per company: calls, notes, e-mails, contracts, disputes, cases, payments]

The §6 sentence also gives the deadline behaviour, which is a different slice and already covered by
S1-181: "Satış trendi, açık vakalar, gecikmiş ödemeler ve memnuniyetten hesaplanan ilişki sağlığı
göstergesi bozulduğunda erken uyarı verir." The timeline is the evidence behind that indicator, not
the indicator itself. Keep them apart, or a health score computed from a half-empty timeline will
look like a data bug.

Identity masking applies here and has its own ID. **§S1.21 line 231:** "bir vaka başka DMC'nin /
tedarikçinin ürünüyle ilgiliyse süreç BED4BOOK (operatör) üzerinden yürür; alıcı satıcıyı, satıcı
alıcıyı görmez. Tedarikçi/DMC puanları yalnız operatöre görünür." Test ID **S1-187** (line 253).

Existing test IDs for §S1.21 are **S1-180 .. S1-189** (line 253). The list has no timeline ID: the
seven words "görüşmeler, notlar, e-postalar, sözleşmeler, anlaşmazlıklar, vakalar, ödemeler" map to no
clause. That is the defect.

## 2. What already exists on base

Six of the seven classes already have a table, and five of those already carry a company id. Nothing
here needs a new event table.

| Class (spec §6) | Source on base | Tenant column | State |
| --- | --- | --- | --- |
| Görüşmeler (calls) | none | - | **MISSING** - no `crm_calls`, no notes table |
| Notlar (notes) | `crm_opportunities.lost_note` (`110_crm_pipeline.sql:24`) | `agency_id` | PARTIAL - one lost note per deal, not a company note |
| E-postalar (mails) | `email_outbox` (`031_mail.sql:19`), `email_inbox` (`:42`) | `tenant_id` (NULL = platform) | READY |
| Sözleşmeler (contracts) | `dmc_contracts` (`079:9`, versioned), `dmc_signatures` (`080:14`), `dmc_documents` (`081`) | `agency_id` | READY |
| Anlaşmazlıklar (disputes) | none; the closest is `email_inbox` with `function_name` | - | **MISSING** (case module, see §6) |
| Vakalar (cases) | none on base; `crm_cases` exists only in PR #465 / #492 | - | **BLOCKED** |
| Ödemeler (payments) | `ledger_entries` (`050:14`), `ledger_lines`, `bookings` (`001:82`) | `book_owner_id` / `agency_id` | READY |

Two more sources carry the same companies and are cheap to include:

| Extra source | Table | Why it belongs |
| --- | --- | --- |
| Booking stage changes | `booking_status_history` (`001:104`) - `from_status`, `to_status`, `actor_id`, `created_at` | It is already an append-only event log with an actor. The single most useful row type for a sub-agency timeline. |
| Platform events | `audit_logs` (`001:114` + `004_audit_extension.sql:5-11` columns `actor_id`, `agency_id`, `target_agency_id`, `action`, `entity_type`, `entity_id`, `before`, `after`) | Credit-limit, package, module, contract and hotel changes are only recorded here. `action` is a dotted code, e.g. `booking.credit_approved`. |
| Reminder mail attempts | `crm_reminders` (`102:19`, `state` in scheduled/sent/skipped, `sent_at`) | Explains a mail event that `email_outbox` shows only as bytes. |
| Stall escalations | `crm_stall_escalations` (`110:46`) | Who was nudged, when, at which level. |
| Search activity | `query_log` (`093:6`) | Look-to-book evidence for S1-181. Holds **no** personal data, so it can join a timeline safely. |

Constraint that shapes the design: `audit_logs` has an append-only trigger
(`004_audit_extension.sql:16-25`: any UPDATE or DELETE raises `42501`). A timeline that reads it must
never write it, and must not assume it can be backfilled.

## 3. Proposed behaviour (the part the tech lead would write into the spec)

1. One read endpoint, `GET /api/crm/timeline?companyId=<uuid>&kinds=<csv>&cursor=<opaque>&limit<=200`,
   default 50 items, newest first.
2. It is composed on read from the existing tables above. No new event table, no triggers on
   `bookings` or `ledger_entries`, so the timeline can never disagree with its source.
3. Every item has the same five fields: `kind`, `at` (timestamptz), `actor` (`id`, `role`, `label`),
   `summary` (a translation key plus parameters, never a finished sentence), and `refs` (any of
   `bookingId`, `opportunityId`, `contractId`, `mailId`, `ledgerEntryId`).
4. Cursor is `(at, id)` and is stable while new rows arrive; a page never repeats or skips an item.
5. Classes that have no source on base are simply absent from `kinds`. A missing note is not an
   error, and the UI must not render an empty-day gap as "no contact".
6. Tenant rule is the same as the rest of CRM: a DMC sees only rows whose company id is itself or one
   of its sub-agencies; a foreign id answers **404**, not 403 (same rule as `crm/pipeline.ts:60` and `:126-127`).
7. Masking is a projection, not a column: when an item is about another DMC's or a supplier's product,
   the counterparty is replaced by the operator label (S1-187). Supplier and DMC scores stay
   operator-only.
8. Nothing is written. The endpoint is idempotent and safe to poll; `audit_logs` stays append-only.

## 4. Proposed test IDs (proposal, not spec)

The existing §S1.21 list ends at S1-189. Appending letter suffixes follows the convention already in
the spec (`S1-150a`, `S1-072a`, `S1-008a`), so no ID has to be renumbered:

- **S1-189a** - the timeline of a sub-agency returns its booking row, that booking's
  `booking_status_history` rows and the matching `ledger_entries` rows, newest first, and a cursor
  page taken before a new booking is created does not repeat or skip an item.
- **S1-189b** - a DMC requesting another DMC's company id gets 404, and no page of any timeline
  contains a row of another book (mail, contract, opportunity, ledger alike).
- **S1-189c** - an item about another DMC's or a supplier's product shows the operator label in
  `actor` and in `summary` parameters; the counterparty name never appears (S1-187).
- **S1-189d** - an event that exists only in `audit_logs` (credit limit change, package change)
  appears exactly once, and reading the timeline leaves `audit_logs` unchanged.

## 5. Tenant and role rules

| Caller | Timeline scope | Source |
| --- | --- | --- |
| `system_admin`, `back_office` | any company | `readAccess`, `crm/pipeline.ts:22`; operator is platform-wide (`isPlatformWide`) |
| `master_agency` (DMC) | own `agency_id` plus its sub-agencies as accounts | `crm_opportunities.agency_id` / `account_agency_id`, `110:13-15` |
| `sub_agency` | **no access** | not in `readAccess` (`pipeline.ts:22`), so CRM is closed to a sub-agency today |

The CRM module gate also applies: `requireCrmModule` answers `403 CRM_NOT_ENABLED`
(`crm-routes.ts:20-24`), and on a fresh database that is the answer for every DMC, because no
migration seeds a `packages` row or a `department_permissions('master_agency','crm')` row. See
`PERM-MATRIX.md` (PR #860) for the full matrix. A timeline endpoint inherits that gate, which means
it will answer 403 in the pilot until the seed is fixed. Say so in the pilot script rather than
filing it as a timeline bug.

## 6. What blocks a complete timeline

| Missing piece | Blocked on | Effect on the timeline |
| --- | --- | --- |
| Cases / disputes (vakalar, anlaşmazlıklar) | PR #465 / #492 (`crm_cases`) | largest single gap: 2 of the 7 classes |
| Notes and calls | nothing; no order yet | no manual entry, so a DMC cannot record a phone call |
| Satisfaction responses (S1-188) | no table at base | the health indicator cannot use survey data |
| Refunds and compensation (S1-189) | #872 approval flow | a money-out event cannot be shown before it exists |

Until cases land, the honest reading of §6 is "5 of 7 classes". A doc or a demo that claims a full
interaction history would be wrong.

## 7. Evidence table

| Claim | Code line | Test on base |
| --- | --- | --- |
| CRM reads are open to operator and DMC, not sub-agency | `server/crm/pipeline.ts:22` | `tests/server/crm2-pipeline.test.ts` |
| CRM writes are DMC-only | `server/crm/pipeline.ts:23` | `tests/server/crm2-pipeline.test.ts` |
| Foreign company id answers 404 | `server/crm/pipeline.ts:60`, `:126-127` | `tests/server/crm2-pipeline.test.ts:196-206` (S1-182) |
| Booking events are already an actor-stamped log | `server/migrations/001_initial.sql:104-111` | `tests/server/booking.integration.test.ts` |
| Ledger rows are book-scoped | `server/migrations/050_finance_ledger.sql:14-17` | `tests/server/finance-ledger.integration.test.ts` |
| Mails are tenant-scoped | `server/migrations/031_mail.sql:19-33`, `:42-55` | `tests/server/mail.test.ts` |
| Contracts are versioned and signed | `server/migrations/079_dmc_contract.sql:9-30`, `080_dmc_signatures.sql:14` | `tests/server/dmc-signatures.integration.test.ts` |
| Audit rows cannot be updated or deleted | `server/migrations/004_audit_extension.sql:16-25` | `tests/server/f6-audit.integration.test.ts` |
| Reminder rows carry scheduled/sent/skipped | `server/migrations/102_crm_reminder_rules.sql:19-32` | `tests/server/crm3-reminders.test.ts` |
| Query log holds no personal data | `server/migrations/093_query_log.sql:1-5` | `tests/server/query-log.test.ts` |

No test on base reads a timeline, because no timeline exists. That is why S1-189a..d are proposed
rather than marked PARTIAL.
