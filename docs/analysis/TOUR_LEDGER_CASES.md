# Tour sale ledger and cancel penalty — worked cases (S1.29)

Task #1318. Supports M3c (#1189 TOUR-1, PR #1221) and its ChatGPT VERIFY.
Non-code: this file is the deliverable.

## 1. Sources and stamps

| Item | Value |
| --- | --- |
| Base | `claude/clever-thompson-awnwcc` @ `184a0e56` (measured 2026-11-27T19:02Z) |
| Tour code | PR #1221 `feature/tour-1` @ `cef5cda3` (open, not on base) |
| Ledger posting | `server/migrations/165_tour_sale.sql` (branch only) |
| Cancel fee | `server/tour-sale.ts:248-273` (branch only) |
| Hotel penalty | `server/migrations/092_cancel_penalty.sql:36-79` + `154_platform_owner_ledger.sql:52-118` (on base) |
| Tests | `tests/server/tour-sale.integration.test.ts:284-303` (S1-305c), `:386-463` (S1-303g–j), `:305-340` (S1-303k/l) |

Spec section: **S1.29** exists only on `docs/spec-atlas-export` @ `f539f477` (PR #1120), starting at line
430. The ledger rule is **S1.29 §2** ("Kredi, defter, proforma ve voucher kuralları otelle aynıdır"), not
§3: §3 is departures and capacity (line 447 on that branch). `165_tour_sale.sql:101` cites "S1.29 §3" for
the minor-unit snapshot; the correct pointer is §2.

## 2. Ledger model, in one paragraph

`ledger_entries` lives in one book (`book_owner_id`: `NULL` = operator book, an agency id = that DMC's
book) and carries `kind` (`booking`, `reversal`, `ai_cost`, `booking_cancel_penalty`). Its
`ledger_lines` are the double-entry rows: `party_kind` (`sub`, `dmc`, `platform_revenue`) plus
`party_agency_id`, with `debit` and `credit` **in major units**. The tour chain snapshots money in
**minor units** (`tour_bookings.net_minor`, `platform_margin_minor`, `buyer_markup_minor`,
`platform_fee_minor`, `minor_units`), and `ledger_post_tour_booking()`
(`165_tour_sale.sql:83-133`) divides by `10^minor_units` (`:101-109`). A tour booking has no
`hotel_id` and no `booking_nights`, so `bookings_ledger()` (`:135-149`) branches on `kind = 'tour'`
and calls the tour functions instead of 154's.

Sale lines are posted when the booking becomes `approved` (S1-303g asserts a `pending` sale posts
nothing); a cancellation reverses the posted journal and adds one `booking_cancel_penalty` entry per
booking (`:160-161`, one-per-booking guard).

## 3. Worked cases — sale

Amounts come from the seed: net 90.00, DMC markup 20 %, marketplace margin 10 %, two adults.

| ID | Case | Book | Expected lines (party → debit / credit) |
| --- | --- | --- | --- |
| L01 | Own tour (DMC to its own sub) | DMC | `sub` → 108.00 / 0 ; `dmc` → 0 / 108.00 |
| L02 | Marketplace, buyer DMC books directly | operator (`NULL`) | `dmc` buyer → 99.00 / 0 (net+margin) ; `dmc` seller → 0 / 90.00 ; `platform_revenue` → 0 / 9.00 |
| L03 | Same sale, buyer's own book | buyer DMC | `sub` → 118.80 / 0 ; `dmc` → 0 / 118.80 |
| L04 | Zero-margin cross-DMC (margin 0) | operator | `dmc` buyer → 90.00 / 0 ; `dmc` seller → 0 / 90.00 ; **no** `platform_revenue` line |
| L05 | Zero-margin, buyer's own book | buyer DMC | `sub` → 108.00 / 0 ; `dmc` → 0 / 108.00 |
| L06 | 0-minor-unit currency (JPY) | operator | `dmc` buyer → 9000.00 / 0 ; `dmc` seller → 0 / 9000.00 |
| L07 | JPY, buyer's own book | buyer DMC | `sub` → 10800.00 / 0 ; `dmc` → 0 / 10800.00 |
| L08 | Pending sale (not yet approved) | — | no entry at all (`tour-sale.integration.test.ts:392`) |
| L09 | Pax outside min/max (S1-303k) | — | not a ledger case: search returns 0 offers, a stale quote answers `409 TOUR_NOT_AVAILABLE` |
| L10 | Non-existent calendar date (S1-303l) | — | not a ledger case: `400 VALIDATION_FAILED`, `fields.date = "YYYY-MM-DD"` |

Two properties the table pins down:

- Marketplace vs own sale is decided by **ownership, not margin** (`165_tour_sale.sql:112`:
  `market := seller IS DISTINCT FROM buyer_dmc`). L04 is why: a zero-margin cross-DMC sale still moves
  both DMCs, and an own sale posts nothing to the operator book.
- The operator book line debits the buyer the **net + margin** (99.00), not the sale price (118.80).
  Buyer markup stays in the buyer DMC's own book (L03), so it is never platform revenue.

## 4. Worked cases — cancel penalty

| ID | Case | Book | Expected lines |
| --- | --- | --- | --- |
| C01 | Own sale, approved, cancel (S1-305c) | seller DMC | `sub` → 54.00 / 0 ; `dmc` → 0 / 54.00, `kind = booking_cancel_penalty`, fee = 50 % of 108.00 |
| C02 | Marketplace sale, approved, cancel | operator | `dmc` buyer → fee / 0 ; `dmc` seller → 0 / fee (or `platform_revenue` when BED4BOOK owns the product, `165:190-196`) |
| C03 | Marketplace sale through the buyer's sub, cancel | operator **and** buyer DMC | operator book as C02; buyer book `sub` → fee / 0 ; `dmc` → 0 / fee (mirrors `154:110-117`) |
| C04 | Own sale, fee 0 / outside the penalty window | — | no penalty entry (`165:162-163` returns NULL) |
| C05 | Second cancellation of the same booking | — | no second entry (one-per-booking guard, `165:160-161`) |
| C06 | Status not cancellable (`cancelled`, `rejected`, `draft`) | — | `409 BOOKING_NOT_CANCELLABLE`, no ledger write |
| C07 | JPY sale, cancel at 50 % | — | expected 5400.00 per line (50 % of 10800). **Not what the code does — see D1** |

Only C01 has a test (`tour-sale.integration.test.ts:284-303`). C02–C07 have no ID-tagged test on
`feature/tour-1` (`git grep -n "S1-305" ` on that branch returns S1-305c only).

## 5. Do the hotel and tour penalty bases agree?

**Basis: yes. Precision: no.**

Hotel (`092_cancel_penalty.sql`):

- Fee base is the sell price recomputed per night: `sell = sum(booking_nights.sell_price * rooms)`
  (**line 42**), rounded to the currency's own precision.
- `mu` comes from `currencies.minor_units` (**line 44**).
- `fee = round(sell * pvalue / 100, mu)` (**line 74**); a `nights` penalty type exists too (**line 68**).

Tour (`server/tour-sale.ts`):

- Fee base is `bookings.total` — the gross sale price with markup, the same *basis* as the hotel
  `sell` (**line 261**).
- Currency precision is read on **line 260** but used only for formatting.
- The arithmetic hardcodes two decimals: `totalMinor = Math.round(Number(b.total) * 100)`
  (**line 261**), then `feeMinor = Math.round(totalMinor * pct / 100)` (**line 262**).

So the two agree on "percent of the gross sell price" and disagree on "minor units come from the
currency". For EUR/USD/GBP the numbers match; for JPY (0) and KWD (3) the tour chain is off.

## 6. Defects and gaps

**D1 (real, `server/tour-sale.ts:261-262`).** The tour fee multiplies by a fixed 100 instead of
`10^minor_units`. A 10800 JPY booking cancelled at 50 % posts `fee` = 540000.00 JPY formatted with
0 decimals (`"540000"`), not `"5400"`. Correct form:

```ts
const totalMinor = Math.round(Number(b.total) * 10 ** digits);
```

`currencies.minor_units` already reaches the tour chain as `tour_bookings.minor_units`
(`165_tour_sale.sql:94`, `:101-103`); the cancel path re-reads `CURRENCIES` instead of the snapshot.
Suggested test ID: **S1-305d** (JPY cancel, fee = 5400).

**D2 (gap, no test).** The marketplace cancel path (C02/C03) and the platform-owned case
(`165:190-196`: buyer pays `platform_revenue`, not the seller) have no test. S1-305b/c cover own sales
only.

**D3 (gap, no test).** Tour cancellation has no `nights`-type penalty. `cancellationFeePercent()`
(`server/tour-sale.ts:167-171`) picks the first term at or beyond `daysLeft` and returns a percent, so
an uploader's "first night" term degrades to a percentage silently. Hotel supports both types
(`092:65-77`). Whether S1.29 allows `nights` is an owner decision; if yes, the chain is inconsistent.

**D4 (documentation, `165_tour_sale.sql:101`).** The comment cites "S1.29 §3" for the minor-unit
snapshot; §3 is departures/capacity, the ledger rule is §2.

**D5 (verify item).** `bookings_ledger()` is replaced wholesale by 165 and delegates non-tour
bookings back to `ledger_post_booking` / `ledger_post_cancel_penalty` (`165:135-149`). If a later
migration replaces the same function without the `kind = 'tour'` branch, tour sales stop posting
silently. A migration-order test would catch it; none exists.

## 7. Verifying on staging (for the #1221 VERIFY)

1. Own sale: DMC tour → sub books → DMC approves → the DMC book holds L01 lines, the operator book
   holds nothing.
2. Marketplace sale: allow rule with 10 % margin → buyer DMC approves → L02 + L03.
3. Cancel L01's booking at a 50 % window → C01, exactly 54.00 on both lines, one penalty entry.
4. Re-cancel or cancel after `cancelled` → no second entry, `409`.
5. JPY: repeat 3 in yen and compare with C07; today it fails (D1).
