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

## Step 2 — spec → test ID, gaps, ledger model, slice plan

### 2.1 Spec sentences and test IDs

Quoted from `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md`.

| # | Spec sentence (source) | Test ID |
| --- | --- | --- |
| S-a | "Operatörün DMC'ye ödeme varsayılanı **check-out tarihinden iki hafta sonraki ilk cuma**." (§ S1.10, line 124) | S1-102a (built), S1-102c (new: persisted) |
| S-b | "her DMC sözleşmesinde ayrıca düzenlenebilir." (line 124) | S1-102d (new: contract rule wins) |
| S-c | "Ön ödeme veya kredi modelinin seçimi iki kademeli kredi onay zincirini baypas edemez." (line 124) | S1-103d (new: no-bypass invariant) |
| S-d | "Tahsilatlar, tek fatura, ön ödeme ve bakiye blokajı, DMC ödemeleri, komisyon faturası ve mahsup, bankalar/ekstreler, ödeme onayları, alacak yaşlandırması ve e-posta hatırlatmaları" (§ S1.9 line 115) | S1-094a (collections), S1-094b (single invoice), S1-094c (prepayment), S1-094d (balance blocking), S1-094e (DMC payments), S1-094f (payment approvals) |
| S-e | "Ülkeye göre hesap planı ve vergi/sosyal güvenlik oranları parametreyle tanımlanır; Türkiye varsayılandır." (line 115) | S1-095 (HR/country params — out of C4 scope) |

Test-ID vocabulary for this item: `S1-102a..f` (C3), `S1-094a..f` (C4 flows), `S1-103a..d` (ledger + approvals). Existing `S1-102a/b` keep their meaning; `a` stays the arithmetic, `c` is the persistence of that result.

### 2.2 Gaps with Given/When/Then specs

Each gap: spec sentence, current evidence, the test that would fail today.

**G1 — The DMC payment due date is never stored.**
Spec S-a. Evidence: `firstFridayTwoWeeksAfter` has no caller; no column holds a payout date.
- S1-102c — *Given* a booking that becomes `approved` with check-out 2027-03-10, *when* the operator opens the DMC payment list, *then* the row shows due date `2027-03-26` in UTC.
- S1-102c' — *Given* the same booking, *when* it is cancelled before approval, *then* no due date row exists (nothing to pay).

**G2 — The contract rule is prose only.**
Spec S-b. Evidence: `dmc_contracts.payment_terms` is `text` (`079:25`), validated only for length (`onboarding-routes.ts:141`).
- S1-102d — *Given* DMC A's active contract sets payment rule "10 days after check-out", *when* a booking with check-out 2027-03-10 is approved, *then* the due date is `2027-03-20`, not the default Friday.
- S1-102d' — *Given* a contract without a payment rule, *then* the spec default applies (S1-102c).
- S1-102e — *Given* an approved booking, *when* the operator writes a new contract version with a different rule, *then* existing due dates do not change (no retroactive rewrite); new bookings use the new rule. **QUESTION Q4** confirms this reading.

**G3 — Precedence with PR #233 `agencies.payment_due_days`.**
Spec S-b versus #233's integer column (not on base).
- Resolution order proposed: **active contract rule → agency `payment_due_days` (as "N days after check-out") → spec default (first Friday on/after +14 days)**.
- Test S1-102f — *Given* agency due days 30 and no contract rule, *then* due date = check-out + 30 days; *given* a contract rule too, *then* the contract rule wins.
- Note for the lead: #233's integer cannot represent the Friday rule, so C3 must own the rule shape even if #233 lands first.

**G4 — No payment / collection / settlement table.**
Spec S-d ("Tahsilatlar", "DMC ödemeleri"). Evidence: no such table in `server/migrations/`.
- S1-094a — *Given* a collection of 500 EUR against DMC A's booking, *when* recorded, *then* it appears once in the DMC's book, reduces its balance by 500, and posts a balanced ledger entry.
- S1-094e — *Given* a DMC payment marked paid for a booking, *then* one payout line exists, reconcilable to the booking and its due date.

**G5 — The ledger cannot carry a payment.**
Evidence: `050:18` `kind IN ('booking','reversal')`; `050:32` `party_kind IN ('dmc','sub','platform_revenue')`; posting functions driven only by status transitions (`050:115,125`).
- S1-103a — *Given* an approved payment document, *when* posted, *then* `ledger_entries.kind = 'payment'` (or `'collection'`/`'payout'` per model) with ≥ 2 lines and `sum(debit) = sum(credit)`; the `ledger_entry_balanced` trigger must accept it unchanged.
- S1-103b — *Given* a posted payment, *when* someone tries `UPDATE`/`DELETE`, *then* `ledger_immutable` raises — unchanged behaviour.
- S1-103c — *Given* a reversed payment, *then* mirror entries exist, the balance returns to the prior value, and a second reversal is refused (same shape as F4).

**G6 — No balance blocking.**
Spec S-d ("bakiye blokajı"). Evidence: `GET /api/finance/balances` (`finance-routes.ts:53`) is read-only; `creditExceeded` (`app.ts:610`) is the only gate and it uses the credit limit.
- S1-094d — *Given* DMC A with an overdue balance above its limit/grace, *when* a new booking is submitted, *then* it is refused with a typed error (not a generic 400) and no stock is reserved.
- S1-094d' — *Given* the same DMC below the threshold, *then* the booking proceeds as today.

**G7 — Payment model choice must not bypass the credit approval chain.**
Spec S-c.
- S1-103d — *Given* a DMC that switches to prepayment, *when* it submits a booking that exceeds its limit, *then* the booking still enters `awaiting_credit_approval` and never reaches `approved` without the two-tier approval (mirrors `S1-033a`, `app.ts:698`). A prepayment flag must not set status `pending` or `approved` directly.

**G8 — No invoice; a proforma is not a tax invoice.**
Spec S-d ("tek fatura"). Evidence: `proformas` (`006:194`) is explicitly informational (`006:189`).
- S1-094b — *Given* an approved booking, *when* an invoice is requested, *then* exactly one invoice exists per booking (or per period, Q7), numbered per operator per year, immutable after issue, superseded rather than edited.

Deferred, out of this slice but named in S-d: commission invoice and set-off (mahsup), bank accounts and statements, aging report, finance report and budget, country chart of accounts. Each needs its own item.

### 2.3 Ledger model for payments — options and trade-offs

Constraint from `050`: entries are append-only (`ledger_immutable`, `050:42`), every entry must balance at commit (`ledger_entry_balanced`, `050:52`), and `GET /api/finance/balances` derives everything from `sum(debit) - sum(credit)` (`finance-routes.ts:53`). Existing integration tests F1–F5 and J8a pin those semantics, so the payment model must not fork the read path.

**Option A — widen the ledger.**
Add `kind` values (`payment`, `collection`, `payout`, `fee`) and `party_kind` `bank`/`cash`; add `ledger_post_payment(p_payment)` plus a generic `ledger_reverse_entry(p_entry, reason)`.
- Pro: one source of truth; balances endpoint, tenant scoping and immutability work as-is; reversal reuses the mirror pattern; no second read model.
- Con: the `kind`/`party_kind` CHECKs widen (small migration); `ledger_post_booking`'s idempotency test (`050:68`) is keyed on `kind='booking'` and stays valid, but `ledger_reverse_booking` (`050:103`) must not be reused for non-booking entries; cash/bank parties need a home (an `accounts` or `bank_accounts` table, or `party_id NULL` + a label — Q1).
- Effort: one migration + two SQL functions + one posting route per document type.

**Option B — separate payment subledger.**
New `payments`, `collections`, `payment_lines` tables; balances computed from them separately, ledger untouched.
- Pro: zero risk to F1–F5; payment domain modelled freely.
- Con: **two balance sources of truth** — `GET /api/finance/balances` would report a booking balance that ignores payments, and the operator would see two numbers; the double-entry invariant does not cover payments; reconciliation code appears later. Rejects the reason 050 exists.

**Option C — documents + ledger posting on approval (recommended).**
`payments` / `collections` are operational documents with a status machine
(`draft → awaiting_approval → approved → posted → reversed`); on `approved` a SQL function posts into the **existing** ledger with the new kinds from Option A. Balances stay derived from the ledger only.
- Pro: one balance source; payments get approval and audit like bookings; immutability and balancing stay centralised; reversal is a normal mirror; the finance read endpoints need no new join.
- Con: needs both parts of A (kinds + a generic reversal) plus the document tables; more moving parts than A alone.
- Why this wins: it satisfies S-d's "ödeme onayları" (payment approvals) and S-c's no-bypass rule in one place, and it keeps F1–F5 valid because booking entries are untouched.

**QUESTION Q1 (owner/lead):** are new `ledger_entries.kind` values acceptable, and where do cash/bank counter-parties live — a new `bank_accounts` table (needed later for "bankalar/ekstreler"), or `party_kind` extended with a free label? Option C assumes a real counter-party table.
**QUESTION Q2 (lead):** migration number. Base head has `081`; PR #233 takes `083`. Propose `084` (payments/collections + kinds) and `085` (invoice) so the two PRs do not collide.
**QUESTION Q3 (owner):** which contract rule forms are allowed — only "N days after check-out", or also "first Friday on/after N"? Propose `payment_rule_kind ∈ ('days_after_checkout','first_friday_after')` + `payment_rule_days int`.
**QUESTION Q4 (owner):** is a new contract version retroactive for already-approved bookings? Proposed: no.
**QUESTION Q5 (owner):** does balance blocking stop the booking at create (like `creditExceeded`) or only at approve? Proposed: create, so stock is never held for a blocked DMC.
**QUESTION Q6 (owner):** are collections recorded per booking or per invoice/period? Affects the document key.
**QUESTION Q7 (owner):** "tek fatura" — one invoice per booking, or one per period? And is a Turkish e-invoice integration in scope now, or only the internal document?
**QUESTION Q8 (owner):** payment approval thresholds — same two-tier shape as credit approvals (DMC → operator), or operator-internal two-step (finance → owner)? S-c only constrains credit, not payments.

None of the above blocks the C3 slice. Questions Q3/Q4 only need answers before C3-2; Q1/Q2/Q5/Q7 before C4-1/C4-3/C4-4.

### 2.4 Slice plan (C3 first)

Ordered so each slice is test-first, small, and independently mergeable.

| Slice | Content | Tests | Depends on |
| --- | --- | --- | --- |
| **C3-1** | `bookings.dmc_payment_due_date date` + backfill; compute on `approved` using `firstFridayTwoWeeksAfter` | S1-102c, S1-102c' | none |
| **C3-2** | Contract rule columns (`payment_rule_kind`, `payment_rule_days`) + `paymentRule` in the contract create route; resolution order | S1-102d, S1-102d', S1-102e, S1-102f | Q3, Q4 |
| **C3-3** | `GET /api/operator/dmc-payments?from&to` — due list with amount, currency, due date, aging bucket; tenant-scoped | S1-102g (scoping), S1-102h (range) | C3-1 |
| **C3-4** | Due-date reminder e-mail (separate axis from `booking-reminders`) | S1-102i | C3-3, lead approval (new mailer) |
| **C4-1** | Ledger kinds `payment`/`collection`/`payout`/`fee`, counter-party (`bank`), generic `ledger_reverse_entry` | S1-103a, S1-103b, S1-103c | Q1, Q2 |
| **C4-2** | `payments` + `collections` documents with status machine and approvals; post on approve | S1-094a, S1-094e, S1-094f | C4-1, Q6, Q8 |
| **C4-3** | Balance blocking at booking create + the no-bypass invariant | S1-094d, S1-094d', S1-103d | C4-1, Q5 |
| **C4-4** | Single invoice (internal document first), numbering, supersede | S1-094b | Q7 |

C3-1 is the smallest slice that turns the existing tested function into product behaviour; it needs no owner decision and no new ledger kind. Recommended first implementation PR after this analysis.

Risk notes:

- C3-1 backfill is a one-shot `UPDATE` over approved bookings; safe because it is derived, but it must run after the column exists and before the read endpoint ships.
- C4-1 widens CHECK constraints — a plain `ALTER TABLE ... DROP CONSTRAINT / ADD CONSTRAINT` on `ledger_entries`, verified by re-running F3 (every entry balances) and the immutability trigger.
- Nothing here touches `server/` or `web/`; this document is the only artefact.
