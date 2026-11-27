# TRF-LEDGER-CASES — worked ledger cases for the V1 transfer sale

Task #1353. Docs only; no code, test, migration or spec file is touched by this branch.

| Item | Value |
| --- | --- |
| Measured head | PR #933 `feature/trf-sale-1` @ `185178e4` |
| Base of that head | `claude/clever-thompson-awnwcc` @ `ac7398aa` |
| Ledger migration | `server/migrations/181_ledger_transfer_branch.sql` |
| Spec | S1.27 (transfer sale §1/§8), IDs S1-260..S1-262 |
| Tests on that head | `tests/server/trf-sale-1.integration.test.ts` (S1-260a..d, S1-261a..m, S1-262a..c, S1-268a..c) |
| Transfer code on base | none — every line citation below is the PR head, never base |

Purpose: give ChatGPT VERIFY (and any later reviewer) one page per sale scenario with the
expected journal, so a book can be checked line by line instead of re-deriving the chain.

---

## 0. How to read this document

A transfer sale is a row in the shared `bookings` table with `kind='transfer'` plus a 1:1
`transfer_bookings` row (`146_transfer_sale.sql:13`, `:31`). Everything downstream —
credit, ledger, proforma, voucher — keys on `bookings.id`.

The ledger has two books:

| Book | `ledger_entries.book_owner_id` | Who reconciles it |
| --- | --- | --- |
| Operator book (BED4BOOK) | `NULL` | the platform, against the selling DMC and `platform_revenue` |
| Buyer DMC's own book | the buying DMC's agency id | that DMC, against its own sub-agency |

Party kinds: `dmc`, `sub`, `platform_revenue` (`ledger_lines.party_kind`, `050_finance_ledger.sql:32`).
`platform_revenue` is the only kind with a NULL `party_agency_id` (`:35`).

Nothing is posted at sale time. Entries appear when the booking leaves `approved`-less status
into `approved`, and are reversed when it leaves `approved` for `cancelled`/`rejected`
(`092_cancel_penalty.sql:143-151`, transfer branch re-uses the same trigger):

```
NEW.status = 'approved' AND OLD <> 'approved'  -> ledger_post_booking
OLD.status = 'approved' AND NEW in (cancelled, rejected) -> ledger_reverse_booking
   + if NEW = 'cancelled' -> ledger_post_cancel_penalty
```

Consequence that matters for every case below: a booking cancelled or rejected **before**
approval leaves no ledger trace at all, not even a zero-fee penalty (case L12).

---

## 1. Where the amounts come from

The sale snapshots its own chain into `booking_price_snapshots.markup` as JSON text
(`transfer-sale-routes.ts:195-207`):

```json
{ "net": "45.00", "platformMarginPercent": "2.00", "platformMargin": "0.90",
  "buyerMarkupPercent": "10.00", "buyerMarkup": "4.59" }
```

The chain, in minor units, rounded half-up to the currency's digits
(`server/transfer-sale.ts:72` `priceTransfer`):

```
margin     = round(net * platformMarginPercent / 100)
buyerCost  = net + margin
markup     = round(buyerCost * buyerMarkupPercent / 100)   // 0 when buyer = seller
sell       = buyerCost + markup
```

Two inputs decide the two percentages:

| Input | Source | Note |
| --- | --- | --- |
| `platformMarginPercent` | `marketplace_applicable_margin(c.owner_agency_id, $2, NULL)` (`transfer-sale.ts:138`) | highest-specificity active **allow** rule; `0` when no rule |
| `buyerMarkupPercent` | `buyerMarkupFor(scope)` (`:123`) | `"0"` when the buying agency **is** the seller, else `agencies.marketplace_markup_percent` |

`ledger_post_booking` then reads the snapshot, not the product
(`181:128-135`):

```
net       := markup->>'net'
margin    := markup->>'platformMargin'
buyer_cost := net + margin
sell      := coalesce(bookings.total, buyer_cost + buyerMarkup, 0)
```

`sell` is taken from `bookings.total` (`181:135`). That is the one place a currency with three decimals
loses a digit — see finding F3.

---

## 2. The four posting shapes

`181_ledger_transfer_branch.sql:140-160` has exactly two operator-book shapes and one
own-book shape:

**Operator book, seller is a DMC** (`:145-149`)

| Party | Debit | Credit |
| --- | --- | --- |
| `dmc` buyer DMC | `buyer_cost` | 0 |
| `dmc` seller | 0 | `net` |
| `platform_revenue` | 0 | `margin` (line present only when margin > 0) |

**Operator book, seller is the platform owner** (`:142-144`, `seller_is_platform` from
`agencies.is_platform_owner`, migration 153 creates the single `BED4BOOK` row)

| Party | Debit | Credit |
| --- | --- | --- |
| `dmc` buyer DMC | `buyer_cost` | 0 |
| `platform_revenue` | 0 | `buyer_cost` |

**Buyer DMC's own book, only when the buyer is a sub-agency** (`:152-157`)

| Party | Debit | Credit |
| --- | --- | --- |
| `sub` buying sub-agency | `sell` | 0 |
| `dmc` buyer DMC | 0 | `sell` |

**Cancellation penalty** (`:246-275`): the operator book charges the buyer DMC and credits the
seller (or `platform_revenue` when the seller is the platform); the buyer DMC's own book charges
the sub-agency and credits the DMC. The penalty is its own entry, never a reversal, and one per
booking (`:206-207`).

---

## 3. Fixtures used by every case

Taken from the integration fixture (`trf-sale-1.integration.test.ts:78-92`) so the numbers are
reproducible on a scratch database:

| Id | Agency | Type | Parent | `marketplace_markup_percent` |
| --- | --- | --- | --- | --- |
| dmcA | Alpha DMC | master | — | 10 |
| subA | Alpha Sub | sub | dmcA | 0 |
| dmcB | Bravo DMC | master | — | 0 |
| BED4BOOK | platform owner | master | — | — |

- Contract `TR-A`, owner dmcA, EUR, `cancellable`, `{ freeUntilHours: 24, percents: [100, 50, 0] }`.
- Product: AYT→KEMER, `per_vehicle`, `price_minor = 4500`, so **net = 45.00 EUR**.
- Distribution rule: `(seller dmcA, buyer NULL, allow, platform_margin_percent 2)`.
- Chain: margin 0.90 → buyer cost 45.90 → markup 4.59 (10 %) → **sale 50.49**.

---

## 4. Worked cases

Each case states the setup, then the expected journal. "Net" means `debit - credit` summed over
every entry of the booking, per party. A positive net is money that party owes.

### L01 — Sub-agency buys its parent DMC's product, distribution rule active

Covered by S1-261k (approval) and S1-261l (cancel).

Sale: net 45.00, margin 0.90, buyer cost 45.90, markup 4.59, sell 50.49.

| Book | Entry | Party | Debit | Credit |
| --- | --- | --- | --- | --- |
| operator | `booking` "Marketplace sale" | dmc dmcA | 45.90 | |
| operator | | dmc dmcA | | 45.00 |
| operator | | platform_revenue | | 0.90 |
| dmcA own | `booking` "Sale" | sub subA | 50.49 | |
| dmcA own | | dmc dmcA | | 50.49 |

| Party | Net |
| --- | --- |
| subA | +50.49 |
| dmcA | -49.59 (45.00 product revenue + 4.59 markup; the 0.90 margin goes to the platform) |
| platform_revenue | -0.90 |

Note the operator entry lists dmcA on both sides; it is not a mistake, the seller and the buyer
DMC are the same legal entity here. The entry balances (45.90 debit = 45.00 + 0.90 credits); for
dmcA alone it leaves a 0.90 debit that the platform claims on the next line.

### L02 — Same sale, no distribution rule (margin 0)

Not covered by any test. Same fixture with the rule deleted.

Sale: margin 0, buyer cost 45.00, markup 4.50, sell 49.50.

| Book | Entry | Party | Debit | Credit |
| --- | --- | --- | --- | --- |
| operator | `booking` | dmc dmcA | 45.00 | |
| operator | | dmc dmcA | | 45.00 |
| dmcA own | `booking` | sub subA | 49.50 | |
| dmcA own | | dmc dmcA | | 49.50 |

| Party | Net |
| --- | --- |
| subA | +49.50 |
| dmcA | -49.50 (45.00 product revenue + 4.50 markup) |
| platform_revenue | 0, no line |

The operator entry is a pure self-cancelling pair. It carries the audit trail and nothing else;
all money movement is in the DMC's own book.

### L03 — DMC buys its own product directly (master agency, no sub-agency)

Not covered by any test. Buyer is dmcA itself: `buyerMarkupFor` returns `"0"` because
`agencyId === sellerAgencyId` (`transfer-sale.ts:123`), and `b.type = 'master'` skips the own
book (`181:151-158`).

Sale: net 45.00, margin 0.90, buyer cost 45.90, markup 0, sell 45.90.

| Book | Entry | Party | Debit | Credit |
| --- | --- | --- | --- | --- |
| operator | `booking` | dmc dmcA | 45.90 | |
| operator | | dmc dmcA | | 45.00 |
| operator | | platform_revenue | | 0.90 |

| Party | Net |
| --- | --- |
| dmcA | +0.90 |
| platform_revenue | -0.90 |

A DMC selling to itself pays exactly the platform margin and nets zero on the product. With no
distribution rule the entry is 45.00 / 45.00 and the platform books nothing.

### L04 — Marketplace buy from another DMC (dmcB's sub-agency buys dmcA's product)

**Not reachable at `185178e4`.** `TRANSFER_OFFERS_SQL` filters `c.owner_agency_id = $1` and `$1`
is `scope.sellerAgencyId`, i.e. the buyer's own DMC (`transfer-sale.ts:145-149`, `:151-156`).
There is no path where a search returns another DMC's product, so the ledger branch that pays a
seller different from the buyer DMC is code-only. Case is recorded because the task asks for it
and because the branch behaves correctly once a cross-DMC search exists.

Predicted journal, rule `(seller dmcA, buyer dmcB, allow, 4 %)`, dmcB markup 10 %:
net 45.00, margin 1.80, buyer cost 46.80, markup 4.68, sell 51.48.

| Book | Entry | Party | Debit | Credit |
| --- | --- | --- | --- | --- |
| operator | `booking` | dmc dmcB | 46.80 | |
| operator | | dmc dmcA | | 45.00 |
| operator | | platform_revenue | | 1.80 |
| dmcB own | `booking` | sub subB | 51.48 | |
| dmcB own | | dmc dmcB | | 51.48 |

| Party | Net |
| --- | --- |
| subB | +51.48 |
| dmcB | -4.68 |
| dmcA | -45.00 |
| platform_revenue | -1.80 |

### L05 — Platform-owned product

Not covered by any test, and not reachable through the contract form today: migration 153 inserts
the `BED4BOOK` agency with no `contract_services`, and `requireTransferScope`
(`transfer-contract-routes.ts:23-27`) refuses a contract for an owner whose contract services and
DMC contract do not both list transfer. An operator must first grant that row transfer scope.

Shape when it does happen (`seller_is_platform`, `181:142-144`): the seller line disappears and
the platform credits the whole buyer cost.

Numbers as L01 (net 45.00, margin 0.90, buyer cost 45.90, markup 4.59, sell 50.49):

| Book | Entry | Party | Debit | Credit |
| --- | --- | --- | --- | --- |
| operator | `booking` | dmc dmcA | 45.90 | |
| operator | | platform_revenue | | 45.90 |
| dmcA own | `booking` | sub subA | 50.49 | |
| dmcA own | | dmc dmcA | | 50.49 |

| Party | Net |
| --- | --- |
| subA | +50.49 |
| dmcA | -4.59 |
| platform_revenue | -45.90 (= net + margin) |

S1-255 is explicit that the operator book must not show the platform as its own counterparty, so
folding the net into `platform_revenue` is intended. Verify it stays a single credit line: two
platform lines totalling the buyer cost would double-count.

### L06 — Zero-decimal currency (JPY)

Not covered by any test. Constructible today: the form accepts any **active** currency
(`transfer-contract-routes.ts:68-71`, `validateTransferContract(..., currencies)`), the Excel
importer resolves `minor_units` per plan currency (`contract-import/transfer-plan.ts:59`
`money(row.price, meta.minorUnits)`), and pricing rounds to the currency's digits.

Product `price_minor = 4500` in JPY means **¥4,500**, not ¥45.00. With the same percentages:

| Step | Minor units | Display |
| --- | --- | --- |
| net | 4500 | ¥4,500 |
| margin 2 % | 90 | ¥90 |
| buyer cost | 4590 | ¥4,590 |
| markup 10 % | 459 | ¥459 |
| sell | 5049 | ¥5,049 |

Journal is identical in structure to L01 with the JPY figures. `bookings.total numeric(14,2)`
(`001_initial.sql:91`) stores 5049 exactly, so nothing is lost; only the display width differs.

### L07 — Three-decimal currency (KWD): the one rounding gap

Not covered by any test. Same construction as L06 with a KWD contract.

| Step | Minor units | Display |
| --- | --- | --- |
| net | 4500 | 4.500 KWD |
| margin 2 % | 90 | 0.090 |
| buyer cost | 4590 | 4.590 |
| markup 10 % | 459 | 0.459 |
| sell (snapshot `markup.sell` and the quote) | 5049 | **5.049** |

`bookings.total` is `numeric(14,2)` (`001_initial.sql:91`, unchanged by 146), so the insert of
`5.049` stores **5.05**. `ledger_post_booking` takes `sell := bookings.total` (`181:135`), so the
own-book credit is 5.05 while the sale response and the snapshot say 5.049. The cancel quote
rounds `bookings.total` to 3 digits (`181:46`), giving 5.050, and a 100 % penalty is 5.05.

Delta: 0.001 KWD (one fils) between the quoted sale and the ledger, and 0.001 between the quoted
sale and the penalty basis. Hotels carry the same column, so this is not transfer-specific, but a
transfer is the first product where a per-product 3-decimal price is the normal case.

### L08 — Approving twice

`ledger_post_booking` returns early when a live `booking` entry already exists (`181:113-114`),
so a repeated `PATCH .../status {approved}` cannot double-post. The trigger only fires on an
actual status change. Nothing to verify in the journal beyond "still two entries".

### L09 — Rejected after approval

Reversal only, no penalty (`092:145-150`; penalty requires `cancelled`). Two reversal entries
with the lines of the originals swapped (`050:103-115`), `kind='reversal'`, `reverses_id` set.

| Party | Net after reversal |
| --- | --- |
| subA | 0 |
| dmcA | 0 |
| platform_revenue | 0 |

This is the "approved then rejected by the operator" path: refund everything, charge nothing.

### L10 — Cancelled inside the penalty window

Covered by S1-261l. Fixture: contract with `freeUntilHours: 24000`, `percents: [100]`, pickup
2027-03-10. Quote and charge agree at 50.49 EUR (`trf-sale-1.integration.test.ts`, S1-261l).

| Book | Entry | Party | Debit | Credit |
| --- | --- | --- | --- | --- |
| operator | `reversal` of the sale | dmc dmcA | | 45.90 |
| operator | | dmc dmcA | 45.00 | |
| operator | | platform_revenue | 0.90 | |
| dmcA own | `reversal` of the sale | sub subA | | 50.49 |
| dmcA own | | dmc dmcA | 50.49 | |
| operator | `booking_cancel_penalty` | dmc dmcA | 50.49 | |
| operator | | dmc dmcA | | 50.49 |
| dmcA own | `booking_cancel_penalty` | sub subA | 50.49 | |
| dmcA own | | dmc dmcA | | 50.49 |

| Party | Net |
| --- | --- |
| subA | +50.49 (owes only the penalty) |
| dmcA | -50.49 (holds the receivable against its sub) |
| platform_revenue | 0 |
| seller side | 0 (sale refunded, penalty pair cancels) |

The operator penalty entry has dmcA on both sides. The test asserts exactly that
(`opPenalty.lines`), so it is intended, but it records no operator-side money: the operator book
never shows this penalty as a receivable. See F4.

### L11 — Cancelled outside the free window

Fee 0 → `ledger_post_cancel_penalty` returns before writing anything (`181:237`). Two reversal entries, no penalty, every party back to zero, same as L09.

### L12 — Cancelled or rejected before approval

No entries at all: the trigger only acts on leaving `approved`. A `pending` booking cancelled by
the operator, or a `draft` abandoned, leaves zero ledger rows even when the cancellation policy
would charge a fee. Same behaviour as hotels, but worth stating in the pilot script because a
tester who cancels a pending transfer and then looks for a penalty entry finds nothing.

---

## 5. Party-net summary

| Case | sub | buyer DMC | seller DMC | platform_revenue | Status |
| --- | --- | --- | --- | --- | --- |
| L01 | +50.49 | -49.59 | same as buyer | -0.90 | tested (S1-261k) |
| L02 | +49.50 | -49.50 | same as buyer | 0 | no test |
| L03 | — | +0.90 | same as buyer | -0.90 | no test |
| L04 | +51.48 | -4.68 | -45.00 | -1.80 | unreachable |
| L05 | +50.49 | -4.59 | platform | -45.90 | unreachable, no test |
| L06 | +5049 JPY | -4959 | same as buyer | -90 | no test |
| L07 | +5.05 | -4.96 | same as buyer | -0.09 | no test, 1-fils gap |
| L09 | 0 | 0 | 0 | 0 | no test |
| L10 | +50.49 | -50.49 | 0 | 0 | tested (S1-261l) |
| L11 | 0 | 0 | 0 | 0 | no test |
| L12 | 0 rows | 0 rows | 0 rows | 0 rows | no test |

Every row balances: the sum of all nets in a case, across both books, is zero.

---

## 6. Coverage matrix

| Behaviour | Test | ID |
| --- | --- | --- |
| chain frozen in the snapshot (2 % then 10 %) | `trf-sale-1.integration.test.ts` | S1-260b |
| sale on approval posts two balanced books | same | S1-261k |
| cancel inside window: 2 reversals + 2 penalties | same | S1-261l |
| non-EUR sale valued in EUR for credit | same | S1-261f |
| over-limit sale goes to the DMC approval queue | same | S1-261g |
| failed approval clears the queue item, posts nothing | same | S1-261h |
| selling DMC's ops board carries the job | same | S1-261m |
| **L02 margin 0, L03 self-sale, L05 platform seller, L06 JPY, L07 KWD, L09 reject, L11 late cancel, L12 pre-approval cancel** | — | **none** |

The eight uncovered rows are the reason this document exists: they are cheap to add to
`trf-sale-1.integration.test.ts` and each is a three-line journal assertion.

---

## 7. Findings

**F1 — Cross-DMC transfer sale is not reachable (product gap, not a bug).**
`TRANSFER_OFFERS_SQL` pins the seller to the buyer's own DMC (`transfer-sale.ts:145-156`), so L04
cannot happen through the API. The ledger and margin code already support it. If V1 wants a
marketplace transfer, the missing piece is a search path that resolves the seller per product,
not a ledger change.

**F2 — An inside-DMC sale can carry a platform margin.**
`marketplace_applicable_margin` has no "never inside one DMC" guard
(`011_marketplace_price_chain.sql:28-42`): a rule with `buyer_agency_id NULL` matches every buyer,
including the seller's own sub-agency. The S1-261k fixture depends on exactly that (rule
`seller=dmcA, buyer=NULL`, 2 %) to produce its 0.90 margin. Two readings are defensible; the
point for VERIFY is that the margin in L01 comes from a market-wide rule, not from an
inside-DMC concept, so deleting that rule changes the journal to L02.

**F3 — Three-decimal currencies lose a digit at `bookings.total`.**
`numeric(14,2)` (`001_initial.sql:91`) rounds 5.049 KWD to 5.05, and the ledger takes `sell` from
that column, so the ledger and the penalty basis disagree with the quote by one fils. Zero-decimal
currencies are clean (L06). Fix belongs to the code lane (widen the column, or take `sell` from
`booking_price_snapshots.markup`), not to this document.

**F4 — The operator-book penalty for an inside-DMC sale is a self-cancelling pair.**
`ledger_post_cancel_penalty` sets `market := true` for every transfer (`181:223`), so an
inside-DMC cancellation posts `dmc dmcA debit fee` against `dmc dmcA credit fee` in the operator
book. It balances and the test asserts it, but the operator book shows no receivable, and the real
charge lives only in the DMC's own book. The hotel path avoids this because `market` is false for
a non-marketplace sale. Worth a one-line comment in the migration so the next reader does not
"fix" the pair into a real operator position.

**F5 — Platform revenue books the whole buyer cost.**
When the seller is the platform owner the operator entry credits `platform_revenue` with
`buyer_cost`, i.e. net plus margin, and writes no seller line (`181:142-144`). That follows S1-255
(the platform must not be its own counterparty) but means a report that sums `platform_revenue`
mixes true commission with product revenue. Reporting, not ledger, decides how to split it.

**F6 — Penalty party resolution.**
A sub-agency with `parent_agency_id NULL` makes the penalty function return without posting
(`181:244`), deliberately, so the cancellation still succeeds. The sale entry still charged that
sub-agency `sell`; after the cancel it is refunded and nothing is charged. An orphan sub-agency
therefore escapes its penalty silently — acceptable for V1, but it is the one case where sale and
penalty disagree.

---

## 8. VERIFY recipe

Read the whole journal of one booking, with the balance check per entry:

```sql
SELECT e.id, e.book_owner_id, e.kind, e.reverses_id, e.currency, e.description,
       json_agg(json_build_object('party', l.party_kind, 'agency', l.party_agency_id,
                                  'debit', l.debit::text, 'credit', l.credit::text)
                ORDER BY l.party_kind, l.debit DESC, l.credit DESC) AS lines,
       sum(l.debit) = sum(l.credit) AS balanced
  FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id
 WHERE e.booking_id = $1
 GROUP BY e.id
 ORDER BY e.posted_at, e.kind;
```

Per-party net, which must sum to zero across the booking:

```sql
SELECT l.party_kind, l.party_agency_id, sum(l.debit - l.credit)::text AS net
  FROM ledger_lines l JOIN ledger_entries e ON e.id = l.entry_id
 WHERE e.booking_id = $1
 GROUP BY 1, 2 ORDER BY 1, 2;
```

Invariants to assert for every case:

1. every entry has `sum(debit) = sum(credit)`;
2. at most one live `booking` entry per book and `kind='booking'`;
3. no entry has two `platform_revenue` lines;
4. `kind='booking_cancel_penalty'` never has `reverses_id`, and there is at most one per booking;
5. `ledger_lines` never carries a negative amount (CHECK `debit >= 0`, `credit >= 0`);
6. the sum of per-party nets is zero (both books together).

Scenario steps that produce each case are in §4; the two automated ones are S1-261k and S1-261l.

---

## 9. Out of scope

- Proforma and voucher rendering for a transfer (they already print transfer rows,
  `server/voucher.ts:41-42`, `server/proforma.ts:50-51`); this document stops at the ledger.
- Cancellation policy maths itself (`bed4book_cancel_quote`, `181:17-106`); only the fee it
  produces is used here.
- Credit exposure (`creditExceeded`) and the EUR valuation path; S1-261f covers it.
- Hotel ledger cases; `docs/analysis/TOUR_LEDGER_CASES.md` and the finance docs cover the
  non-transfer books.
