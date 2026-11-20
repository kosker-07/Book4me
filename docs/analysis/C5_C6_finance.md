# C5 + C6 — bank accounts and statements, payment approvals, ageing with e-mail reminders, commission invoice and set-off

Analysis only. No product code, no migration.
Backlog items C5 and C6 from `docs/BED4BOOK_IS_PLANI.md` (Phase 4, line 42):
**C5** = bank/statements, payment approvals, ageing + e-mail reminders ·
**C6** = commission invoice and offset (mahsup).
Spec source: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` § S1.9 "Finance" (line 115) and
§ S1.10 test IDs **S1-094** ("finans akışları") and **S1-103** ("ledger/onay") at lines 121 and 127.

Branch: `analysis/c5-c6-finance`. Base: `claude/clever-thompson-awnwcc` (head `049f1e5`).
Predecessor: **#261** — `docs/analysis/C3_C4_payments.md` on branch `analysis/c3-c4-payments`.
That document owns the payment schedule (C3), collections, single invoice, prepayment and the ledger
kinds. This document **depends on it and does not repeat it**: every model below reuses a C3/C4
decision and points at it by slice name (C3-1 … C4-4).

Scope of this item, in the words of the spec sentence (line 115):
"komisyon faturası ve mahsup, bankalar/ekstreler, ödeme onayları, alacak yaşlandırması ve e-posta
hatırlatmaları". Four sub-items:

- **C5a** — bank accounts and bank statements (ekstre).
- **C5b** — payment approvals (ödeme onayları).
- **C5c** — receivable ageing (alacak yaşlandırması) and e-mail reminders.
- **C6** — commission invoice and offset (komisyon faturası ve mahsup).

## Step 1 — source inventory (what already exists)

Read scope: spec line 115/121/127, then by name `server/finance-routes.ts`, `server/permissions.ts`,
`server/booking-reminders.ts`, `server/finance-routes.ts`, `server/mail/{addresses,templates,outbox}.ts`,
`server/proforma.ts`, `server/contract-import-routes.ts`, `server/migrations/050_finance_ledger.sql`,
`server/migrations/081_dmc_documents.sql`, and the offline demo `src/domain/accounting.js`,
`src/updates/u002d-finance.js`. No repo-wide scan.

### C5a — bank accounts and statements

| Location | Symbol | What it gives us |
| --- | --- | --- |
| `server/migrations/081_dmc_documents.sql:15` | `dmc_documents.type CHECK (… 'bank_info')` | The only place "bank" appears in the schema: an **uploaded document slot**, not structured account data. `file_ref` is a pointer (`server/onboarding-routes.ts:398`), the bytes are never stored. |
| `server/finance-routes.ts:53` | `GET /api/finance/balances` | Balances are `sum(debit) - sum(credit)` per party and currency. There is no bank or cash counter-party to receive a statement line. |
| `server/migrations/050_finance_ledger.sql:32` | `ledger_lines.party_kind CHECK (… 'dmc','sub','platform_revenue')` | No `bank`. C4-1 / Q1 of #261 asks exactly where a bank counter-party lives; C5a cannot post a statement line before that answer. |
| `server/contract-import-routes.ts:18` | `express.raw({ type: () => true, limit: MAX_BYTES + 1 })` | The repository's only binary-upload pattern: parse in memory, store nothing, keep the parsed rows. A statement import should copy this, not invent multipart. |
| `server/contract-import/grid-reader.ts:228` | `readGridPreview(file: Buffer)` | Hand-rolled XLSX reader (`zipMember` at `excel-reader.ts:4`), no npm dependency. Reusable *pattern* for a bank file; the format itself is bank-specific and must not be re-used. |
| `src/domain/accounting.js:12,45` | `AC.banks()`, `AC.addBank(cur, bank, holder, iban)` | Demo prototype: bank register with currency, holder and IBAN regex `^[A-Z]{2}[0-9 ]{10,}`. This is the intended product shape of the account list. |
| `src/domain/accounting.js:13,14` | `AC.payBank` → `o.pay.state = "Onay bekliyor"`; `AC.bankOk(o)` → `BK.ledger(...)` | Demo models a transfer payment as **pending until an operator confirms it**, and confirmation is what posts to the ledger. Line 13 also refuses a transfer when no bank account exists for the order currency — the account list gates the payment method. |

Absent in `server/`: no `bank_accounts` table, no statement table, no statement parser, no matching
rule, no dedupe key for a statement line.

### C5b — payment approvals

| Location | Symbol | What it gives us |
| --- | --- | --- |
| `server/app.ts:781,792,826` | `GET /api/dmc/credit-approvals`, `POST …/:id/approve`, `POST …/:id/reject` | The **only** approval queue in the product. It is a credit gate (booking → `awaiting_credit_approval`), not a payment gate; `roles("master_agency")` + own-sub scope. |
| `server/finance-routes.ts:33,53` | `…managers` role guard | Finance read endpoints accept `system_admin`, `back_office`, `master_agency`. No approval action exists on them. |
| `server/http.ts:134` | `audit(client, actorId, agencyId, action, entityType, entityId, opts)` | Every management change is audited with before/after and request id. An approval must use it; `audit_logs` is append-only. |
| `src/domain/accounting.js:33,34` | `AC.topUp` → `"Onay bekliyor"` / `AC.topOk` → `BK.ledger(...)` | Demo: a transfer top-up waits for an operator decision; card top-up is immediate. Same pattern as the transfer confirmation at lines 13–14. |
| `src/domain/accounting.js:16` | `AC.payMany` | Demo batch payment skips orders already `"Onay bekliyor"`, so a pending transfer cannot be paid twice. Worth keeping as an invariant. |

Absent in `server/`: no payment document, no payment status machine, no approval queue for money
movement. C4-2 of #261 builds `payments`/`collections` with `draft → awaiting_approval → approved →
posted → reversed`; C5b adds the **queue and the operator decision** on top of that machine, not a
second one.

### C5c — receivable ageing and e-mail reminders

| Location | Symbol | What it gives us |
| --- | --- | --- |
| `server/booking-reminders.ts:23` | `planReminders` due-date SQL | The buyer due date already exists as a derivation: `check_in - (rate_plans.payment_terms->>'dueDaysBeforeCheckIn')::int`. No column is stored. |
| `server/booking-reminders.ts:26` | `AND … >= $1::date` | **Only future due dates are planned.** An overdue booking never produces a reminder row, so today the product cannot chase a late payer. |
| `server/booking-reminders.ts:42` | `sendDueReminders` → `enqueueMail(… kind: "payment_reminder" …)` | Reminder mail goes through the tenant outbox with idempotency key `reminder:<id>:<user>`. Reusable for an ageing reminder; the kind string is free text (`server/mail/outbox.ts:23`). |
| `server/mail/templates.ts:34` | `paymentReminder({reference, amountDue, currency, dueDate, readUrl})` | Existing template, including a signed read-token link (`markRead` at `booking-reminders.ts:69`) and an `https://`-only URL check. |
| `server/report-routes.ts:61` | `GET /api/reports/sales.csv` | Only CSV export in `server/`. An ageing export (the spec's finance report) would follow the same `csvCell` + BOM pattern. |
| `src/updates/u002d-finance.js:99` | `FN.AGE = [["nd","Vadesi gelmemiş"],["a7","0–7 gün gecikmiş"],["a30","8–30 gün gecikmiş"],["a99","30+ gün gecikmiş"]]` | Demo bucket definition. Note the gaps: "not due", 0–7, 8–30, 30+. |
| `src/updates/u002d-finance.js:101` | `FN.aging(tid)` | Buckets open orders by `o.due` vs today, in EUR, with counts per bucket. |
| `src/updates/u002d-finance.js:105` | `FN.remind(ag)` | Manual reminder per company: mails the late company with the order list and the total, behind a permission check. |
| `src/updates/u002d-finance.js:92,93` | `FN.report(...)` returns `cash: FN.cash(tid)` and `aging: FN.aging(tid)` | The finance report already assumes both exist as data, not as a screen-only calculation. |

Absent in `server/`: no ageing endpoint, no bucket constant, no overdue reminder, no per-company late
list. Existing reminders are per booking and future-only.

### C6 — commission invoice and offset

| Location | Symbol | What it gives us |
| --- | --- | --- |
| `server/migrations/050_finance_ledger.sql:18` | `ledger_entries.kind CHECK (kind IN ('booking','reversal'))` | No commission or fee kind. C4-1 proposes `payment`/`collection`/`payout`/`fee`; a commission invoice line needs `fee` (or `commission`). |
| `server/migrations/050_finance_ledger.sql:42,52` | `ledger_immutable()`, `ledger_entry_balanced()` | Append-only, every entry balances. A commission invoice is a document; its posting is an entry. Cancelling an invoice is a mirror, never an update. |
| `server/migrations/050_finance_ledger.sql:84-86` | booking entry: `platform_revenue` line carries `margin` | The platform already books its margin as revenue on **every** booking. A commission invoice that posts revenue again would double-count it. C6 must decide: does the invoice *settle* the existing `platform_revenue` balance, or is commission a second, separate revenue stream? See G6. |
| `server/app.ts:1180` | `INSERT INTO proforma_counters(year, last_seq) … ON CONFLICT (year) DO UPDATE` | The existing numbering pattern: a single row per year, incremented by UPSERT inside the transaction, no gaps. It is **global per year**, not per issuer — see G7. |
| `server/proforma.ts:53` | `renderProforma` (pdfkit) | PDF generation precedent for a commission invoice; `proformas` store the PDF bytes plus `sha256` (`app.ts:1200`). |
| `server/fx.ts:40` | `loadFreshRates`, `EUR_RATE` | Commission is charged in EUR while a booking may be TRY/USD. The server already exposes `eurPerUnit` rates; the invoice must freeze the rate at issue. |
| `server/mail/templates.ts:5` | `FORBIDDEN_KEY = /(…commission…)/i` | A commission-invoice mail may not carry a data key named `commission*`, `fee`, `net`, `cost`… `assertSafeTemplateData` throws `FORBIDDEN_MAIL_FIELD`. |
| `server/mail/addresses.ts:1,3` | comment "never for any DMC communication"; `PLATFORM_FUNCTIONS` incl. `accounting` | The invoice recipient is a DMC, so `accounting@bed4book.com` is **not** allowed. Mail must leave through that DMC's own verified settings (`server/mail/outbox.ts:25`, `MAIL_NOT_CONFIGURED` otherwise). |
| `src/domain/accounting.js:69,70` | `AC.commQualifies`, `AC.commCalc` | Demo rule: buy % on the cost and sell % on the resale price, rates from `PR.comm()`, each side converted to EUR separately. Only trade that arrives through the DMC's own API connection and only the DMC's own sales qualify. |
| `src/domain/accounting.js:82` | `AC.commInvoice(dmc, month)` | Demo: one invoice per DMC per month, lines per booking, total in EUR, status `Açık`. Number shape `KMS-<year>-<6 digits>`, but the underlying counter `kmsn` is **global**, not per DMC. |
| `src/domain/accounting.js:78,79` | `AC.commOnCancel`, `AC.commOnModify` | Demo: no commission on a refunded amount; on a penalty cancellation only the penalty carries commission; an already-invoiced booking gets a negative **reversal row** (`rev: 1`), not an edited line. Until invoiced, a modification recomputes the row in place. |
| `src/domain/accounting.js:88,92` | `AC.cinvDue`, `AC.commOffset(id, src)` | Demo: three set-off sources — `recv` (platform receivable from the DMC, `AC.recvOpenE`), `pre` (the DMC's prepayment balance), `pay` (cash). Partial offsets allowed; status becomes `Kapandı` / `Kısmi kapandı`. |
| `src/domain/accounting.js:90,91` | `AC.recvOpenE`, `AC.nettedE(dmc)` | Amount already netted against receivables, subtracted from the open receivable. Needed to stop double set-off. |

Absent in `server/`: no commission table, no invoice, no numbering, no set-off, no EUR conversion at
issue, no commission mail.

### Cross-cutting: authorisation of finance screens

| Location | Symbol | What it gives us |
| --- | --- | --- |
| `server/permissions.ts:7` | `MODULES` includes `"finance"` | The module matrix is defined and fail-closed (`fromRow`, `permissions.ts:57`). |
| `server/dmc-routes.ts:113` | `GET /api/dmc/permissions` | The **only** caller of `PERMISSION_SQL`: it returns the matrix to the panel. No route *enforces* a module. |
| `server/finance-routes.ts:33,53` | `…managers` | Finance read access is role-only, so a `master_agency` user whose package or contract has no `finance` module still reads the ledger. |

Absent in `server/`: no `requireModule("finance")` guard. C5/C6 are the most money-sensitive screens in
the product, so this gap is recorded as G4 rather than assumed away.

### Existing tests that these slices must keep green

| Location | Test name |
| --- | --- |
| `tests/server/finance-ledger.integration.test.ts:105` | `F3 the ledger is append-only and every entry must balance` |
| `tests/server/finance-ledger.integration.test.ts:120` | `F4 cancelling an approved booking posts mirror reversals; every balance returns to zero; no double reversal` |
| `tests/server/finance-tenant.integration.test.ts:73` | `J8a` tenant scopes / date validation |
| `tests/server/booking-reminders.integration.test.ts` | reminder planning and sending (future-only today) |
| `tests/server/mail.test.ts`, `mail.integration.test.ts` | forbidden template keys, platform addresses, tenant sender |

Integration tests skip without `DATABASE_URL`. `tests/ci/ci3-baseline.json` holds no `S1-094*` or
`S1-103*` entry yet, so the test IDs proposed in step 2 are new.

## Step 2 — spec → test ID, gaps, Given/When/Then, slice plan

### 2.1 Spec sentences and test IDs

| # | Spec sentence (source) | Test ID | Status |
| --- | --- | --- | --- |
| S-1 | "Tahsilatlar, tek fatura, ön ödeme ve bakiye blokajı, DMC ödemeleri, **komisyon faturası ve mahsup, bankalar/ekstreler, ödeme onayları, alacak yaşlandırması ve e-posta hatırlatmaları**" (§ S1.9 line 115) | S1-094 (umbrella, "finans akışları") | partly built: collections/invoice/prepayment (C4) |
| S-2 | same sentence, ledger and approval half | S1-103 ("ledger/onay"), line 127 | partly built: booking ledger only |
| S-3 | "Operatör DMC kredi limiti, kullanılabilir bakiye, para birimi ve ödeme vadesini belirler." (line 67) | S1-094 (balance source) | built as `GET /api/finance/balances` |

Test IDs already taken by **#261** and therefore not reused here:
`S1-094a` collections, `S1-094b` single invoice, `S1-094c` prepayment, `S1-094d` balance blocking,
`S1-094e` DMC payments, `S1-094f` payment approvals; `S1-103a` payment ledger kind,
`S1-103b` immutability, `S1-103c` payment reversal, `S1-103d` no approval bypass.

New IDs for this item:

| Test ID | Meaning |
| --- | --- |
| S1-094g | Bank account register (operator-owned, per currency, IBAN, active flag) |
| S1-094h | Bank statement import: parse, dedupe, unmatched queue |
| S1-094i | Receivable ageing buckets and CSV export |
| S1-094j | Overdue reminder e-mail (past due, per company) |
| S1-094k | Commission accrual and monthly commission invoice |
| S1-094l | Commission set-off (mahsup) against receivable / prepayment / cash |
| S1-094m | Commission invoice e-mail to the DMC |
| S1-103e | `fee` ledger kind: commission posting balances and is immutable |
| S1-103f | Set-off posting: offsets sum to the invoice total, no double set-off |
| S1-103g | A statement line never writes the ledger; only a matched document posts |
| S1-103h | The `finance` module permission gates every finance/C5/C6 route |

### 2.2 Gaps with Given/When/Then specs

Gap numbering restarts in this document; #261 uses G1–G8 for C3/C4.

**G1 — There is no bank account model.** (S-1 "bankalar")
Evidence: "bank" exists only as `dmc_documents.type = 'bank_info'` (`081:15`), an uploaded document
with a `file_ref`. `ledger_lines.party_kind` has no bank (`050:32`). The demo's `AC.payBank`
(`accounting.js:13`) refuses a transfer when no account exists for the order currency, so the
account list is a precondition of the transfer flow that C4-2 builds.

- **S1-094g** — *Given* an operator user with the `finance` module, *when* they add a bank account
  (name, holder, IBAN, currency EUR), *then* the account is listed with `active = true` and the IBAN
  is stored normalised (spaces removed, upper case).
- **S1-094g'** — *Given* an IBAN with an invalid shape or a currency code not in the platform set,
  *then* the call fails with `INVALID_INPUT` naming the field, and nothing is stored.
- **S1-094g''** — *Given* a `master_agency` user, *when* they call the bank list, *then* it is refused
  with `403 FORBIDDEN`: bank accounts belong to the operator, not to a DMC.

**G2 — There is no statement import, dedupe or matching.** (S-1 "ekstreler")
Evidence: the only binary import is `express.raw` + `readGridPreview`
(`contract-import-routes.ts:18`, `contract-import/grid-reader.ts:228`). No statement table, no key.

- **S1-094h** — *Given* a CSV statement with 12 lines for account A, *when* it is imported, *then*
  12 lines are stored as `unmatched`, each with `(account_id, value_date, amount, reference, sha256)`
  and a dedupe key, and the response reports `imported`, `skipped_duplicate`.
- **S1-094h'** — *Given* the same file imported twice, *then* the second import stores 0 new lines and
  reports `skipped_duplicate = 12`.
- **S1-094h''** — *Given* a line that matches an existing approved-but-unposted payment document
  (same amount, same currency, reference contains the booking number, date within ±2 days), *when* the
  operator confirms the match, *then* the line becomes `matched` and the payment document posts through
  C4-2's posting function.
- **S1-103g** — *Given* an imported statement line, *when* nobody confirms a match, *then* no
  `ledger_entries` row exists for it (count entries before and after the import).

**G3 — No payment approval queue; risk of a second status machine.** (S-1 "ödeme onayları")
Evidence: the only approval queue is credit (`app.ts:781,792,826`). #261 C4-2 builds the `payments`
document with `draft → awaiting_approval → approved → posted → reversed`.
Gap: nothing lists the documents that wait for a decision, and nothing records who decided.

- **S1-094f** (shared with C4-2) — *Given* a booking payment in `awaiting_approval`, *when* an
  operator with approval rights opens the queue, *then* the row shows payer, amount, currency,
  booking reference, bank account and age in hours.
- **S1-094f'** — *Given* a queue row, *when* the operator approves it, *then* the document moves to
  `approved`, posts one balanced entry, and `audit_logs` holds `payment.approved` with the request id;
  *when* the operator rejects it with a reason, *then* the reason is required, nothing posts, and the
  row leaves the queue.
- **S1-094f''** — *Given* two operators approving the same row at once, *then* exactly one approval
  succeeds and the second returns a typed `CONFLICT` (single conditional
  `UPDATE … WHERE status = 'awaiting_approval'`), mirroring `AC.payMany`'s skip rule
  (`accounting.js:16`).

**G4 — The `finance` module permission is never enforced.** (S-2 "onay")
Evidence: `MODULES` includes `finance` (`permissions.ts:7`), `fromRow` is fail-closed
(`permissions.ts:57`), but the only consumer is `GET /api/dmc/permissions` (`dmc-routes.ts:113`).
`GET /api/finance/ledger` and `/balances` gate on role only (`finance-routes.ts:33,53`).

- **S1-103h** — *Given* a `master_agency` user whose active package/contract has `finance = false`,
  *when* they call `GET /api/finance/ledger`, `GET /api/finance/balances` or any C5/C6 route, *then*
  the response is `403 MODULE_DISABLED` (typed, not `FORBIDDEN`), and no rows leak.
- **S1-103h'** — *Given* the same user with `finance = true`, *then* the existing responses are
  unchanged (J8a and F1–F5 stay green). The operator (`system_admin`, `back_office`) is not affected.

**G5 — Receivable ageing does not exist, and late payers are never chased.** (S-1 "alacak yaşlandırması")
Evidence: no ageing endpoint. The due date is derived, not stored (`booking-reminders.ts:23`), and
`planReminders` filters `due_date >= today` (`booking-reminders.ts:26`), so an overdue booking
produces no reminder row at all. Demo buckets: `FN.AGE` (`u002d-finance.js:99`).

- **S1-094i** — *Given* three open DMC receivables due 3 days ago, 20 days ago and in 5 days, *when*
  the operator opens ageing, *then* the buckets are `not_due / 0-7 / 8-30 / 30+`, each carries a count
  and a per-currency total, and an EUR total uses the current rate with the rate date shown.
- **S1-094i'** — *Given* a booking with no payment term, *then* it appears in `undated` rather than
  being hidden, and the bucket totals exclude it.
- **S1-094j** — *Given* a DMC with 2 receivables more than 7 days overdue, *when* the operator sends
  the reminder, *then* one mail leaves through the **DMC's own** mail settings, lists the open items
  and the total, and a second send in the same day is deduplicated by idempotency key
  `ageing:<agency>:<date>`.
- **S1-094j'** — *Given* a DMC without verified mail settings, *then* the send is refused with
  `MAIL_NOT_CONFIGURED` and the operator sees it in the UI; nothing falls back to platform mail
  (`mail/outbox.ts:25`, `mail/addresses.ts:1`).

**G6 — The platform already recognises its margin per booking, so commission can double-count.**
Evidence: `050:84-86` posts a `platform_revenue` line with `margin` on every booking entry.
A commission invoice that recognises revenue again books the same money twice.

- **S1-103e** — *Given* a commission invoice for 240 EUR, *when* it is posted, *then* exactly one
  balanced entry exists with `kind = 'fee'`, its revenue line is classified so that
  `sum(platform_revenue credit)` for the period does not increase beyond the margin already booked,
  and `GET /api/finance/balances` for `platform_revenue` changes by the invoiced amount once.
- **S1-103e'** — *Given* an issued invoice, *when* someone tries to `UPDATE` or `DELETE` its ledger
  entry, *then* `ledger_immutable` raises (same shape as F3).
- **S1-103e''** — *Given* a booking cancelled after its commission was invoiced, *then* a negative
  reversal row is created and the invoice total is unchanged (no edit of an issued document).
  **QUESTION Q14** decides the classification before this slice starts.

**G7 — Commission invoice numbering is per issuer in the demo, global in the server.**
Evidence: `proforma_counters(year, last_seq)` (`app.ts:1180`) is one counter for the whole platform;
the demo's `kmsn` counter is also global (`accounting.js:83`).

- **S1-094k** — *Given* two commission invoices issued by the same issuer in 2027, *then* the numbers
  are `KMS-2027-000001` and `KMS-2027-000002`; *given* a second issuer, *then* its first invoice in
  2027 is `KMS-2027-000001` (per-issuer-per-year sequence, no gaps, no reuse after cancellation).
- **S1-094k'** — *Given* two concurrent issue requests for the same issuer, *then* both succeed with
  distinct numbers and neither blocks the other (single-row UPSERT, as `app.ts:1180`).

**G8 — The commission base rules are demo-only.** (S-1 "komisyon faturası")
Evidence: `AC.commQualifies` (`accounting.js:69`) — only API-sourced trade, only the DMC's own sales;
`AC.commOnCancel` (`:78`) — no commission on a refunded amount, commission on the penalty only;
`AC.commOnModify` (`:79`) — recompute until invoiced, freeze after.

- **S1-094k''** — *Given* a booking created manually by the operator (not through the DMC's API),
  *then* no commission row is created.
- **S1-094k'''** — *Given* a booking cancelled with a penalty of 80 EUR after its commission was
  invoiced, *then* the reversal row covers only the penalty share and the invoice stays as issued.
- **S1-094k''''** — *Given* an un-invoiced commission row, *when* the booking price changes, *then*
  the row is recomputed; *given* an invoiced row, *then* it is never recomputed.

**G9 — Commission is charged in EUR but computed from TRY/USD amounts, and the rate is not frozen.**
Evidence: `AC.commCalc` converts each side to EUR (`accounting.js:72`); `fx.ts:40` exposes live rates.

- **S1-094k'''''** — *Given* a commission row computed at rate R on day 1 and invoiced on day 20 at
  rate R2, *then* the invoice lines use the rate stored on the row at accrual and the invoice records
  both the original amount and the EUR amount, so a later rate change cannot alter an issued invoice.

**G10 — A commission invoice cannot mail the DMC the obvious way.** (S-1 "e-posta hatırlatmaları")
Evidence: `FORBIDDEN_KEY` blocks data keys named `commission`, `fee`, `net`, `cost`, `margin`
(`templates.ts:5`); platform addresses must not be used for DMC communication (`addresses.ts:1`), so
`accounting@bed4book.com` is out.

- **S1-094m** — *Given* an issued commission invoice, *when* the operator mails it, *then* the mail
  leaves through the DMC's own sender, the payload uses `invoiceNo`, `period`, `amountDue`,
  `dueDate`, `currency` (no forbidden key names), and `assertSafeTemplateData` passes.
- **S1-094m'** — *Given* a template payload that contains `commissionAmount`, *then* the call throws
  `FORBIDDEN_MAIL_FIELD` (the guard exists today; extend the fixture).
**G11 — No set-off (mahsup) model.** (S-1 "mahsup")
Evidence: an issued proforma is a plain document (`006:194`), nothing links it to a balance, and no
table records offsets. Demo rule: `AC.commOffset(id, src)` (`accounting.js:91`) allows a partial
offset from `recv` (open platform receivable), `pre` (prepayment balance) or `pay` (cash), each capped
at the amount due, and it moves the invoice to `Kısmi kapandı` or `Kapandı`.

- **S1-094l** — *Given* an invoice of 240 EUR and an open receivable of 100 EUR, *when* the operator
  offsets from the receivable, *then* the invoice shows `paid = 100`, status `Kısmi kapandı`, and the
  receivable's remaining open amount drops by the 100 EUR (the same amount is never offset twice).
- **S1-094l'** — *Given* a prepayment balance of 300 EUR, *when* the invoice is offset from
  prepayment, *then* the balance drops by the offset amount and one prepayment ledger line exists.
- **S1-103f** — *Given* an invoice with offsets, *then* `sum(offsets) = paid`, `paid <= total`, and a
  second offset that would exceed the remainder is refused with a typed `INVALID_INPUT`.

### 2.3 Questions for the owner / lead

Numbering continues from #261 (which ends at Q8). None of these blocks C5-1.

- **Q9** — Do bank accounts belong to the **operator only** (money in from DMCs, statements for
  reconciliation), while a DMC's own bank details stay as the `bank_info` onboarding document?
  Proposed: yes, operator-owned, `agency_id` NULL.
- **Q10** — Statement sources for v1: manual CSV/XLSX upload only, MT940/bank API later? Proposed:
  upload only; no bank credentials are stored anywhere.
- **Q11** — Auto-match tolerance: amount and currency equal, reference contains the booking number,
  value date within ±2 days, and the operator confirms each match? Proposed: yes, propose matches but
  never auto-post.
- **Q12** — Ageing buckets: the demo's `not_due / 0-7 / 8-30 / 30+` plus an `undated` group? And is
  the headline total EUR-converted (demo) or per currency? Proposed: per-currency lines plus an EUR
  total with the rate date shown.
- **Q13** — Who receives an ageing reminder: only the DMC's billing address, or also an operator
  digest? Is it operator-triggered or automatic? Proposed: operator triggers, DMC billing address, no
  automatic schedule in v1.
- **Q14** — Does the commission invoice **bill the margin already booked** as `platform_revenue`
  (one revenue stream, the invoice is its legal document), or is commission a **second** revenue
  stream on top of the margin? This changes the ledger classification and the invoice's meaning.
- **Q15** — Commission invoicing scope: operator → DMC only, with sub-agency trade rolled up to its
  root DMC (as `AC.commOnBook` does), or also DMC → sub-agency? Proposed: operator → DMC only in v1.
- **Q16** — Set-off order and partial payments: receivable → prepayment → cash, partial allowed, each
  offset audited? Proposed: yes, cash last because it moves real money.

### 2.4 Slice plan

Each slice is one PR, test-first. "Migration" states whether a schema change is needed; the lead
reserves the numbers, this document does not pick them.

| Slice | Content | Tests | Migration | Depends on |
| --- | --- | --- | --- | --- |
| **C5-1** | `bank_accounts` (operator-owned, currency, IBAN, active) + list/create routes + `requireModule("finance")` guard used by all finance routes | S1-094g, S1-094g', S1-094g'', S1-103h, S1-103h' | yes | Q9, #261 Q1 (bank counter-party) |
| **C5-2** | Payment approval queue on top of C4-2's `payments`: list, approve, reject with reason, audit, single conditional `UPDATE` | S1-094f, S1-094f', S1-094f'' | no | C4-2, #261 Q8 |
| **C5-3** | Statement import: in-memory CSV/XLSX parse (contract-import pattern), `bank_statement_lines`, dedupe key, unmatched queue, confirm-match → C4-2 posting | S1-094h, S1-094h', S1-094h'', S1-103g | yes | C5-1, C4-2, Q10, Q11 |
| **C5-4** | `GET /api/finance/ageing` with buckets, per-currency totals, CSV, `undated` group | S1-094i, S1-094i' | maybe (index only) | C3-1 due date, Q12 |
| **C5-5** | Overdue reminder: per-company late list, `enqueueMail` through the tenant sender, new template, idempotency per agency per day | S1-094j, S1-094j' | no | C5-4, Q13, existing mail service |
| **C6-1** | Commission accrual from booking events (API-only rule), EUR frozen at accrual, cancel/penalty/modify rules | S1-094k'', S1-094k''', S1-094k'''', S1-094k''''' | yes | Q14, C1 fee rates |
| **C6-2** | Monthly commission invoice: per-issuer-per-year numbering, PDF via pdfkit (proforma precedent), immutable after issue, reversal rows | S1-094k, S1-094k', S1-103e, S1-103e' | yes | C6-1, Q15 |
| **C6-3** | Set-off: offsets against receivable/prepayment/cash, partial, audited, `fee` posting through #261 C4-1's generic posting | S1-094l, S1-103f, S1-103e'' | yes | C6-2, C4-3, Q16 |
| **C6-4** | Commission invoice mail to the DMC (tenant sender, safe keys, PDF by reference) | S1-094m, S1-094m' | no | C6-2, existing mail service |

Order rationale: C5-1 first because it is the smallest slice that also closes the module-gate hole
(S1-103h) and because #261's C4-1 needs a home for the bank counter-party. C6 waits for Q14: booking
revenue classification is a decision, not an implementation detail.

### 2.5 Risks

- **Widening `ledger_entries.kind`** is shared with #261 C4-1. If C5-3 or C6-3 lands first, it must not
  invent its own `kind` values; both items must agree on one list.
- **`platform_revenue` double-count (G6)** is the highest-risk item in C6. A wrong classification is
  silent — the books still balance.
- **Statement data is bank data.** Parsed rows carry counterparty names and IBANs. Access must follow
  the operator's finance role only, and statement rows must never enter a mail payload.
- **Ageing performance:** the due date is an expression over `bookings` and `rate_plans`. A full ageing
  query without an index scans every approved booking; C5-4 should prefer C3-1's persisted
  `dmc_payment_due_date` column over the expression.
- **Module gate (S1-103h) is a security change** on existing endpoints. It must ship with the J8a and
  F1–F5 suites green, because it changes who can read the ledger.

### 2.6 Out of scope here

- HR and country chart of accounts / rates (C7, S1-095).
- Finance report and budget (separate Phase 4 item).
- Customer invoice and proforma (C4-4 in #261).
- Any Turkish e-invoice (GİB) integration — needs its own decision. This document proposes an internal
  PDF only.

