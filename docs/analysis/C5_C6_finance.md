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
