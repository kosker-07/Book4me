# PAYSTATE-CASES — worked cases for the booking `paymentState` filter

Task #1298 (SERHAT, docs only). Supports #1292 PAYSTATE-1 (Jarvis-L2) and #913 FIN-PAY-1.

- Base measured: `claude/clever-thompson-awnwcc` @ `580da820`.
- Collections measured on PR #913 `feature/fin-pay-1-collections` @ `1678cf5b` (NOT merged).
- Due date helper measured on base: `server/payment-schedule.ts:16`.
- `paymentState` does not exist on base: `git grep -n paymentState -- server web tests` = 0 hits.

Nothing in this document is a code change. Every ref was read at the sha named above.

## 1. What the state is computed from

| Fact | Where |
| --- | --- |
| Booking total, 2 dp numeric | `bookings.total numeric(14,2) CHECK (total >= 0)` — `server/migrations/001_initial.sql:91` |
| Booking currency | `bookings.currency` — selected by both lists, `server/app.ts:1019`, `server/app.ts:1183` |
| Collection row | `payments` — `server/migrations/143_finance_payments.sql:19-34` (PR #913) |
| Collection direction | `payments.direction IN ('in','out')` — `143_finance_payments.sql:24` |
| Row states | `posted`, `pending_approval`, `reversed`, `rejected` — `150_payment_rejected_state.sql:18-19` |
| Reversal | same row flips to `reversed`, mirror ledger entry — `server/finance-routes.ts:250-272` (PR #913) |
| Collection currency | `payments.currency` per row, same `currencies` table |
| Money precision | `currencies.minor_units CHECK (BETWEEN 0 AND 3)` — `005_currencies_fx_precision.sql:268`, seed `:271` on (EUR/USD/GBP/TRY/CHF/CNY/RUB/AED/SAR/QAR = 2, JPY = 0, KWD/BHD/OMR = 3) |
| Default due date | `firstFridayTwoWeeksAfter(checkOut)` — `server/payment-schedule.ts:16-21` (checkOut + 14 days, then the first Friday on/after it) |
| Due-date tests on base | `tests/server/payment-schedule.test.ts:6-17` (2027-03-10 -> 2027-03-26, 2027-03-12 -> 2027-03-26, 2027-03-13 -> 2027-04-02, 2027-12-20 -> 2028-01-07) |
| Per-installment due dates | PR #772 `feature/s1-102-payment-schedule` @ `4313d8f3`, still OPEN. Use its date when merged, else the helper |

### 1.1 The four values

Claude's definition (#1292):

- `paid`: collected >= booking total;
- `partial`: 0 < collected < total;
- `unpaid`: nothing collected;
- `overdue`: unpaid or partial, after the due date.

Consequences the cases below pin down:

1. `overdue` is not a fifth bucket of money; it is `unpaid`/`partial` plus a date test. `paid` is never overdue.
2. Only `direction = 'in'` AND `state = 'posted'` rows count as collected. A reversed collection returns to the pool; a `pending_approval` or `rejected` pay-out never subtracted anything in the first place.
3. The date comparison is **strict**: `today > due_date` is overdue, `today = due_date` is not.

### 1.2 Reference expression (proposal, not code)

```sql
collected = COALESCE((
  SELECT sum(p.amount) FROM payments p
   WHERE p.direction = 'in' AND p.state = 'posted'
     AND p.party_agency_id = <booking agency>
     AND p.currency = b.currency           -- same-currency rule, see D2
     AND <booking link>                    -- see D1, this is the open decision
), 0)

state = CASE
  WHEN collected >= b.total THEN 'paid'
  WHEN collected >  0       THEN CASE WHEN today > due THEN 'overdue' ELSE 'partial' END
  ELSE                           CASE WHEN today > due THEN 'overdue' ELSE 'unpaid'  END
END
```

The `total = 0` edge falls into `paid` (`0 >= 0`). See D4.

## 2. The open decision that blocks a per-booking answer: D1

`payments` has **no booking column**. `143_finance_payments.sql:19-34` links a payment to a
`party_agency_id` (the agency), a book (`book_owner_id`, NULL = operator book), a direction, an amount
and a currency. Nothing in PR #913 says which booking a collection settles.

`ledger_entries` does carry `booking_id` (`050_finance_ledger.sql:17`, index `:25`), and a payment
points at its entry (`payments.entry_id`), so the link is one column away — but the payment entry is
inserted without it:

```ts
// server/finance-routes.ts:123 (PR #913)
INSERT INTO ledger_entries(book_owner_id, kind, currency, description, payment_id)
VALUES ($1,'payment',$2,$3,$4)
```

Three ways to answer, in cost order:

- **D1-a (recommended):** accept an optional `bookingId` on `POST /api/finance/payments` and write it to
  `ledger_entries.booking_id`. `collected` then reads `p.entry_id -> e.booking_id`. Collections without
  a booking id stay agency-level and do not move any booking's state.
- **D1-b:** FIFO allocation — oldest open booking of that party first. Needs no schema change, but the
  state of a booking changes when an unrelated collection arrives, and a refund cannot be attributed.
- **D1-c:** no per-booking state. Report `paymentState` only at agency level (balance route,
  `server/finance-routes.ts:53` on #913) and drop the booking field. Cheapest, answers the owner's
  question only partially.

Cases C23 and C24 below show what each choice does to the answer.

## 3. Worked cases, money

Currency column is the booking currency and the collection currency unless stated.
`due` is `firstFridayTwoWeeksAfter(checkOut)`; `T` = today. Amounts are stored 2 dp (`bookings.total`).

| # | Total | Collections (direction, state) | T vs due | Expected | Why |
| --- | --- | --- | --- | --- | --- |
| C01 | 1000.00 EUR | none | T < due | `unpaid` | nothing collected, not late |
| C02 | 1000.00 EUR | 400.00 in, posted | T < due | `partial` | 0 < 400 < 1000 |
| C03 | 1000.00 EUR | 1000.00 in, posted | T < due | `paid` | collected = total |
| C04 | 1000.00 EUR | 1200.00 in, posted, prepayment=true | T any | `paid` | over-collection is still paid; the 200 surplus is the party's credit |
| C05 | 1000.00 EUR | none | T = due | `unpaid` | strict comparison, due day is not late |
| C06 | 1000.00 EUR | none | T = due + 1 | `overdue` | unpaid after the due date |
| C07 | 1000.00 EUR | 400.00 in, posted | T = due | `partial` | due day, still not late |
| C08 | 1000.00 EUR | 400.00 in, posted | T = due + 1 | `overdue` | partial after the due date |
| C09 | 1000.00 EUR | 1000.00 in, posted | T = due + 1 | `paid` | paid is never overdue |
| C10 | 1000.00 EUR | 1000.00 in, reversed | T = due + 1 | `overdue` | reversal removes the collection -> unpaid + late |
| C11 | 1000.00 EUR | 1000.00 in, reversed | T < due | `unpaid` | collection reversed before the due date |
| C12 | 1000.00 EUR | 400.00 posted, 600.00 posted then reversed | T < due | `partial` | only the surviving 400 counts |
| C13 | 1000.00 EUR | 1000.00 in; 500.00 out, pending_approval | T < due | `paid` | a pay-out above the threshold waits (`143:27`, `finance-routes.ts:173`) and moves no collection |
| C14 | 1000.00 EUR | 1000.00 in; 500.00 out, rejected | T < due | `paid` | rejected pay-out is terminal, no ledger entry (`150:1-5`) |
| C15 | 999.99 EUR | 999.99 in, posted | T < due | `paid` | 2 dp equality must not drift on float sum |
| C16 | 999.99 EUR | 999.98 in, posted | T < due | `partial` | one cent short is partial |
| C17 | 120000 JPY | 120000 in, posted | T any | `paid` | 0-minor-unit currency: print `120000`, never `120000.00` |
| C18 | 120000 JPY | 60000 in, posted | T < due | `partial` | half of a JPY total |
| C19 | 1.250 KWD | 1.000 in, posted | T < due | `partial` | 3-minor-unit currency: the 0.250 remainder prints as `0.250`, not `0.25` |
| C20 | 1.250 KWD | 1.250 in, posted | T > due | `paid` | exact 3 dp match |
| C21 | 4500.50 TRY | 4500.50 in, posted | T > due | `paid` | TRY is 2 dp, not a special case |
| C22 | 1000.00 EUR | 400.00 EUR posted + 4000.00 TRY posted | T < due | `partial` | D2: another currency does not add up; only 400 EUR counts |
| C23 | 1000.00 EUR (two bookings, same agency) | 1000.00 in, posted, bookingId = A | T < due | A `paid`, B `unpaid` | D1-a; under D1-b A `paid`, B `unpaid` by age order; under D1-c both rows carry no state |
| C24 | 1000.00 EUR | 400.00 posted, then 600.00 posted after due | T > both | `paid` | a late collection clears `overdue` |
| C25 | 1000.00 EUR, cancelled | none | T > due | `unpaid`, not `overdue` | D3 (proposed): cancelled rows keep the money state but leave the overdue worklist |
| C26 | 1000.00 EUR, draft | none | T > due | `unpaid`, not `overdue` | D3 (proposed): a draft has no receivable yet |
| C27 | 0.00 EUR | none | T any | `paid` | `total >= 0` is allowed by `001_initial.sql:91`; D4 asks whether a 0 total should be `paid` or hidden |
| C28 | 1000.00 EUR | 500.00 in posted twice (two rows) | T < due | `paid` | collection rows sum, they do not overwrite |

Cancellation status set for C25: `draft`, `awaiting_credit_approval`, `pending` may be cancelled by the
agency (`server/app.ts:1137`); an approved booking answers `409 CANCEL_NOT_ALLOWED` (`:1142`).

## 4. Filter cases

Both lists get the parameter (#1286 step 2): `GET /api/agency/bookings` (`server/app.ts:1016`) and
`GET /api/backoffice/bookings` (`server/app.ts:1179`), through the #1286 helper.

| # | Request | Expected |
| --- | --- | --- |
| F01 | `?paymentState=paid` | only rows whose computed state is `paid`, on both lists |
| F02 | `?paymentState=overdue` | excludes paid rows even when the due date passed (C09) |
| F03 | `?paymentState=foo` | `400 {"error":"INVALID_FILTER"}`, same shape as a bad `status` (`server/app.ts:1163`) |
| F04 | `?paymentState=partial&status=approved` | AND of the two filters, not OR |
| F05 | `?paymentState=overdue&dateType=checkout&from=..&to=..` | date window applies to `check_out`, state computed from the same rows |
| F06 | a foreign DMC's booking id in another filter | empty set, never another tenant's row (unchanged scope: `b.agency_id = $1` at `server/app.ts:1019`, `backofficeScope` at `:1152`) |
| F07 | `?paymentState=paid` on the agency list | the filter must run in SQL **before** `LIMIT 500` (`server/app.ts:1020`); a client-side filter would search a truncated list (this is the #1286 reason for the task) |
| F08 | `?paymentState=paid&limit=10` | `total` counts all matching rows, `items` holds 10 (helper contract from #1286 step 1, `feat/list-filter-api-1` @ `08bb2bb6`) |
| F09 | any `paymentState` on a party with 1000 bookings | one aggregate join, not one query per row; the computed column cannot use an index, so the plan is filtered by agency/book first and aggregated after |
| F10 | no `paymentState` parameter | response unchanged; adding `paymentState` to the row is additive for current clients |
| F11 | booking with mixed-currency collections (C22) | `partial`, and the TRY row still appears in the payment list with its own currency |
| F12 | `?paymentState=unpaid` on a DMC book whose collections live on the operator book | the state reads the booking's own book only (D5) |

D5 is worth naming: a sub-agency settles with its DMC, and the DMC settles with the operator
(`050_finance_ledger.sql:2-3`). A collection on the operator book must not mark a sub-agency booking
`paid` when the DMC book is the one that owes it.

## 5. Labels, four languages

Dictionary at base: 506 keys per language, sets identical, `t()` is a flat lookup with no
interpolation (`web/i18n.js:2020`) and `equalKeys()` guards parity (`:2021`).
`grep -c '"payment' web/i18n.js` = 0, so all six keys are new. 506 -> 512 keys per language.

| Key | EN | TR | AR | RU |
| --- | --- | --- | --- | --- |
| `payment.state.unpaid` | Unpaid | Ödenmedi | غير مدفوع | Не оплачено |
| `payment.state.partial` | Partially paid | Kısmi ödendi | مدفوع جزئيا | Частично оплачено |
| `payment.state.paid` | Paid | Ödendi | مدفوع | Оплачено |
| `payment.state.overdue` | Overdue | Gecikmiş | متاخر | Просрочено |
| `payment.filter.label` | Payment | Ödeme | الدفع | Оплата |
| `payment.dueDate` | Due date | Vade tarihi | تاريخ الاستحقاق | Срок оплаты |

Notes for the UI PR (Claude-PC lane, not this one):

- A Turkish label is a standalone badge, so no plural suffix is needed; keep the diacritics shown above.
- AR cells need `dir="rtl"` context, and the four state words must not be upper-cased
  (`text-transform` breaks Arabic).
- RU needs one form here because each label is a standalone badge, not a counted noun. If a label ever
  becomes "3 просроченных", the plural rule applies and `t()` has no plural helper (`web/i18n.js:2020`).

## 6. Open decisions to confirm before the code step

| # | Decision | Recommendation |
| --- | --- | --- |
| D1 | Booking link for a collection | D1-a, optional `bookingId` on payment POST, written to `ledger_entries.booking_id` |
| D2 | Mixed currency | same-currency only; an EUR booking is not settled by a TRY row. FX conversion is a posting decision, not a report one (`amountEur` exists only for the approval threshold, `server/finance-routes.ts:109` on #913) |
| D3 | Cancelled and draft rows | keep the money state, exclude from `overdue`; a cancelled booking is a credit note, not a late payment |
| D4 | `total = 0` | treat as `paid`, and hide the badge in the UI |
| D5 | Which book counts | the booking's own book only; a DMC-level collection does not settle a sub-agency receivable |
| D6 | Rounding | compare in minor units of the booking currency (`currencies.minor_units`), never on floats; JPY 0 dp and KWD 3 dp must both hold (C17-C20) |

## 7. Test coverage proposed for #1292

Not written here (this lane is docs only). Per case a `tests/server/*.integration.test.ts` row:

- money states C01-C22, C27, C28 — the case table is the fixture list;
- reversal boundaries C10-C12 — needs `POST /api/finance/payments/:id/reverse` (`server/finance-routes.ts:246` on #913);
- approval states C13/C14 — `POST /api/finance/payments/:id/approve` (`:204`) and the expired branch (`:236`);
- filter F01-F12 — two lists, tenant row, `400` row, paging row;
- boundary dates C05-C09 — the due date itself and the next day, using the four `payment-schedule.test.ts` dates.

No test on base covers `paymentState` (`git grep -c paymentState -- tests` = 0).

## 8. Spec anchors

Read in `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` at base `580da820`:

- `S1.9` (line 126) — operations, flight and finance detail; the ledger and collections live here.
- `S1.30` (line 396) — menu, department, permission and UI rules; item 7 (`:440`) says prices may be
  defined per currency and the module-price screen needs a currency selector and filter, so a
  `paymentState` badge must print its own currency and must not mix currencies (D2).
- Test IDs (line 487): `S1-324` currency stays in Finance with one table and one panel, `S1-337`
  payment-due reminders go to the payer from 7 days before the due date, every day, and stop when the
  payment arrives. `S1-337` is the consumer of this state: `overdue` and `partial` are the rows that
  should receive the reminder, and a reversal that reopens a paid booking must restart it.
