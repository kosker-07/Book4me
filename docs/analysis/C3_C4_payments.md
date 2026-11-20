# C3 + C4 — DMC payment schedule, collections, single invoice, prepayment / balance blocking

Analysis only. No product code, no migration. Backlog items C3 and C4 from
`docs/BED4BOOK_IS_PLANI.md` (Phase 4).
Spec source: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` § S1.9 "Finance" paragraph and
§ S1.10 (test IDs S1-102, S1-094, S1-103).
Branch: `analysis/c3-c4-payments`. Base: `claude/clever-thompson-awnwcc` (head `049f1e5`).

Scope of this item:

- **C3** — operator → DMC payment schedule. Default due date is the **first Friday two weeks after
  check-out**, editable per DMC contract (S1-102).
- **C4** — collections, single invoice, prepayment and balance blocking, payment approvals, and the
  ledger shape those need (S1-094, S1-103).

Motivation from the lead: issue #253 (S1-112d payment section) found `ledger_entries.kind` allows
only `'booking'` and `'reversal'`, so a partial payment or a collection has no place to post. This
document decides the data model.

## Step 1 — source inventory (what already exists)

Read scope: spec § S1.9 Finance and § S1.10, then by name `payment-schedule.ts`,
`migrations/050_finance_ledger.sql`, `server/finance-routes.ts`, `migrations/079_dmc_contract.sql`,
`migrations/006_contracts_nationality.sql` (proformas), `server/booking-reminders.ts`,
`server/app.ts` (`creditExceeded`, `credit-approvals`). No repo-wide scan.

### C3 — S1-102 payment schedule

| Location | Symbol | What it gives us |
| --- | --- | --- |
| `server/payment-schedule.ts:16` | `firstFridayTwoWeeksAfter(checkOut)` | Pure UTC function. Adds 14 days to check-out, then advances to the next Friday (`(5 - dow + 7) % 7`, so a result that already lands on Friday stays). Throws `INVALID_CHECK_OUT_DATE` on a malformed or impossible date. Exactly the spec default. |
| `tests/server/payment-schedule.test.ts:5` | `S1-102a default DMC payment date is the first Friday on/after check-out +14 days` | Covers Wednesday, Friday and Saturday check-outs. |
| `tests/server/payment-schedule.test.ts:11` | `S1-102b payment date crosses the year boundary in UTC` | 2027-12-20 → 2028-01-07. |
| `tests/server/payment-schedule.test.ts:15` | `S1-102b invalid check-out date throws` | 2027-02-30, `not-a-date`, `""`. |
| `tests/ci/ci3-baseline.json:1150` | `S1-102a` in the CI baseline | The test is a regression gate. |
| `server/migrations/079_dmc_contract.sql:25` | `dmc_contracts.payment_terms text` | Free text only, up to 1000 chars (`server/onboarding-routes.ts:141`). No structured day or date rule. |
| `server/onboarding-routes.ts:158` | `POST /api/operator/dmcs/:id/contracts` | Writes `payment_terms` text as part of a contract version. Nothing parses it. |
| `server/booking-reminders.ts:23` | `planReminders` due-date SQL | A different payment axis: the **buyer → operator** due date, `check_in - rate_plans.payment_terms->>'dueDaysBeforeCheckIn'`. Not the operator → DMC payout. Do not reuse. |
| PR #233 (open) | `083_dmc_credit_line.sql`, `agencies.payment_due_days integer` | Pending, not on base. An `integer` day count can express "14 days" but **cannot express "first Friday on/after +14 days"** nor a fixed calendar day. Interaction marked G3 below. |

### C4 — collections, single invoice, prepayment, blocking, approvals

| Location | Symbol | What it gives us |
| --- | --- | --- |
| `server/migrations/050_finance_ledger.sql:18` | `ledger_entries.kind CHECK (kind IN ('booking','reversal'))` | Only two kinds. A collection, a partial payment, a DMC payout and a bank fee have no legal value. `server/migrations/050_finance_ledger.sql:32` `party_kind CHECK (party_kind IN ('dmc','sub','platform_revenue'))` likewise has no `bank`/`cash` counter-party. |
| `server/migrations/050_finance_ledger.sql:63` | `ledger_post_booking(p_booking)` | Posts sale entries from `booking_nights` once per booking; idempotent through the "no un-reversed `kind='booking'` row" test at line 68. |
| `server/migrations/050_finance_ledger.sql:103` | `ledger_reverse_booking(p_booking, reason)` | Mirrors every un-reversed booking entry. Works only on `kind='booking'`. |
| `server/migrations/050_finance_ledger.sql:115,125` | `bookings_ledger()` trigger | Posts on transition to `approved`; reverses on `approved → cancelled/rejected`. No payment event drives a posting. |
| `server/migrations/050_finance_ledger.sql:42,52` | `ledger_immutable()`, `ledger_entry_balanced()` | Append-only; every entry needs ≥ 2 lines and `sum(debit) = sum(credit)` at commit. Any payment model must satisfy both. |
| `server/finance-routes.ts:33` | `GET /api/finance/ledger` | Read-only view, scoped by book; `managers` only; capped at 5000 rows. |
| `server/finance-routes.ts:53` | `GET /api/finance/balances` | `sum(debit) - sum(credit)` per party and currency. This is the only "balance" the product has. It is a **ledger balance**, not an available-to-book limit. |
| `server/migrations/006_contracts_nationality.sql:194` | `proformas` | Informational document, explicitly "not tax invoices" (comment at line 189). Versioned, superseded, PDF + sha256. `server/proforma.ts:1`. |
| `server/app.ts:610` | `creditExceeded(...)` | The only pre-booking financial gate: sums open exposure against `agencies.credit_limit_eur`. Read-only, no lock. |
| `server/app.ts:781,792,826` | `GET /api/dmc/credit-approvals`, `POST .../:id/approve`, `POST .../:id/reject` | The DMC → sub level of the two-tier credit chain. `roles("master_agency")` + own-sub scope. Approval ends at status `pending`, never `approved`. |
| `server/app.ts:698,706` | booking create | `awaiting_credit_approval` skips stock reservation; `approved` is the only status that triggers `ledger_post_booking`. |

### Existing tests

| Location | Test name |
| --- | --- |
| `tests/server/payment-schedule.test.ts:5,11,15` | S1-102a, S1-102b (×2) |
| `tests/server/finance-ledger.integration.test.ts:72` | `F1 marketplace sale: operator book B 220 / A 200 / revenue 20; B's book sub 264 / B 264; nothing before approval` |
| `tests/server/finance-ledger.integration.test.ts:86` | `F2 isolation: a DMC sees its own book and only its own operator lines; another DMC 404; sub-agency 403` |
| `tests/server/finance-ledger.integration.test.ts:105` | `F3 the ledger is append-only and every entry must balance` |
| `tests/server/finance-ledger.integration.test.ts:120` | `F4 cancelling an approved booking posts mirror reversals; every balance returns to zero; no double reversal` |
| `tests/server/finance-ledger.integration.test.ts:133` | `F5 direct sale: platform fee in the operator book, sale in A's book; credit-pending bookings post nothing` |
| `tests/server/finance-tenant.integration.test.ts:73,95,104` | `J8a` tenant scopes / date validation / all operator entries balance |
| `tests/server/dmc-credit.integration.test.ts:189` | `S1-033a a booking awaiting credit approval has no ledger rows` |

All integration tests skip without `DATABASE_URL`.

### First read-through conclusions

1. **C3 is half built.** The date arithmetic exists, is correct and is regression-tested, but it is
   dead code: no route, no column and no booking row calls it. Nothing stores a payment due date, so
   the operator cannot see or sort what it owes a DMC.
2. **The contract override is prose.** `dmc_contracts.payment_terms` is free text. The spec says the
   payment day is *editable per contract*; free text cannot be computed, validated or reminded on.
3. **`payment_due_days` (PR #233) is not enough for S1-102.** An integer day offset can express
   "14 days after check-out" but not "the first Friday on/after +14 days". The default rule and a
   per-contract rule need a rule kind, not only a number.
4. **C4 has no schema at all.** There is no `payments`, `collections`, `invoices`, `payouts` or
   `payment_approvals` table (`CREATE TABLE` search over `server/migrations/*.sql` returns only
   `proformas` and `proforma_counters`). Collections, prepayment and balance blocking are **NOT BUILT**.
5. **The ledger cannot express a payment.** `kind` allows only `booking`/`reversal`; `party_kind`
   has no bank/cash party; `ledger_post_booking` is driven only by a status transition. This is the
   gap #253 hit.
6. **"Balance blocking" cannot be derived from the current balance endpoint.** `GET /api/finance/balances`
   returns a signed ledger balance per party, but nothing compares it to a limit and nothing blocks a
   booking on it. Only `creditExceeded` (credit limit) blocks today.
7. **Proformas are not invoices.** The single-invoice requirement (tek fatura) has only a
   non-tax document. If the operator needs one tax invoice per booking or per period, that is new.

Details, spec → test-ID table, gap list and slice plan follow in step 2.
