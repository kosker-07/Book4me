# Tour money per currency exponent (0 / 2 / 3) — worked cases

Task #1327. Supports the #1221 re-VERIFY (ChatGPT HOLD 2026-11-27T19:21Z, finding D1 = cancel fee `* 100`).
Docs-only: this file is the deliverable. Companion doc: `docs/analysis/TOUR_LEDGER_CASES.md` (PR #1321) for
the journal topology; this file is the exponent arithmetic behind it.

## 1. Stamps

| Item | Value |
| --- | --- |
| Base | `claude/clever-thompson-awnwcc` @ `83bcbe5e` (measured 2026-11-27T19:40Z) |
| Tour code | PR #1221 `feature/tour-1` @ `c2446194` (open, not on base) |
| Sale offer math | `server/tour-sale.ts:48-56` (literal `* 100` at `:49`, `:53`, `:55`) |
| Cancel fee | `server/tour-sale.ts:246-273` (`* 100` at `:261`) |
| Exponent source (tour) | `CURRENCIES[currency]?.minorUnits ?? 2` (`:146`, `:260`) — in-code map, not the DB row |
| Exponent source (hotel) | `server/app.ts:356` `SELECT code, minor_units FROM currencies WHERE code = $1 AND active` |
| Helpers | `server/pricing.ts:8` `parseMinor`, `:16` `formatMinor` |
| Seed | `server/migrations/005_currencies_fx_precision.sql:272` EUR 2, `:277` JPY 0, `:283` KWD 3 |
| Spec | S1.29 is not on base. It lives on PR #1120 `docs/spec-atlas-export` in `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md`: heading at line 430 at `f539f477` and still at line 430 at the current head `708b8202`; the money rule is §2: price chain at 444, credit / ledger / proforma / voucher at 445, agency customer markup at 447 (at head `708b8202`; one line lower at `f539f477`) |

## 2. The arithmetic contract

Money is an integer in units of `10^-digits`. `parseMinor(text, digits)` converts an exact decimal string
(half-up on the next digit). `formatMinor(minor, digits)` is the inverse and is truncating, unsymbolised:
digits 0 prints a bare integer, digits 2 prints `500.00`, digits 3 prints `500.000`.

Rule: exactly one conversion point, `10 ** digits` with `digits` read from `currencies.minor_units`.
A literal `100` is correct only for 2-digit currencies, so every `* 100` in the tour path is a latent defect
the moment the 2-digit gate is lifted.

## 3. Sale grid — fixture: adult price 250, 2 adults, no child

| Currency | digits | Correct gross minor | Correct formatted | Code today (`* 100` at `:49`) | Error |
| --- | --- | --- | --- | --- | --- |
| EUR | 2 | 50000 | `500.00` | 50000 -> `500.00` | none (digits 2) |
| JPY | 0 | 500 | `500` | 50000 -> `50000` | 100x too large |
| KWD | 3 | 500000 | `500.000` | 50000 -> `50.000` | 10x too small |

`offerMinor()` multiplies the stored decimal string by 100 (`:49`, child `:53`, infant `:55`) and then the
offer is formatted with `offer.minorUnits` (`:160`). The two steps disagree for every exponent except 2.

## 4. Cancel fee grid — 25 / 50 / 100 % of the gross

Correct fee = `round(grossMinor * pct / 100)`; the code does `Math.round(Number(b.total) * 100)` (`:261`)
and then formats with `digits` (`:260`, `:271`). `b.total` is the string the sale stored, so the sale error
compounds.

| Currency | 25 % correct | 50 % correct | 100 % correct | 25 % today | 50 % today | 100 % today |
| --- | --- | --- | --- | --- | --- | --- |
| EUR | 12500 `125.00` | 25000 `250.00` | 50000 `500.00` | `125.00` | `250.00` | `500.00` |
| JPY | 125 `125` | 250 `250` | 500 `500` | `1250000` | `2500000` | `5000000` |
| KWD | 125000 `125.000` | 250000 `250.000` | 500000 `500.000` | `1.250` | `2.500` | `5.000` |

JPY is 10 000x off (100x from the sale total, another 100x from the fee) and KWD is 100x short. If the sale
is fixed but `:261` is not, the fee becomes 100x too large in both currencies instead — the fix must touch
both sites, not only `:49`.

## 5. Ledger amounts per party

Fixture split of the 500 gross: net 400, platform margin 50, buyer markup 50. Booking journal is written
when the booking becomes `approved`; `ledger_post_tour_booking()` divides the minor snapshot by
`10^minor_units` (`165_tour_sale.sql:101-109` on #1221), so a wrong minor scales every line.

| Currency | gross minor | net | platform margin | buyer markup | own sale: `sub` debit / `dmc` credit | marketplace: buyer debit / seller credit / `platform_revenue` credit |
| --- | --- | --- | --- | --- | --- | --- |
| EUR | 50000 | 40000 `400.00` | 5000 `50.00` | 5000 `50.00` | 50000 / 50000 | 45000 `450.00` / 40000 / 5000 |
| JPY | 500 | 400 `400` | 50 `50` | 50 `50` | 500 / 500 | 450 `450` / 400 / 50 |
| KWD | 500000 | 400000 `400.000` | 50000 `50.000` | 50000 `50.000` | 500000 / 500000 | 450000 `450.000` / 400000 / 50000 |

Cancel penalty (25 %) per party, one `booking_cancel_penalty` entry per booking: own sale `sub` debit /
`dmc` credit 12500 / 125 / 125000 in minor; marketplace buyer debit / seller credit the same, or
`platform_revenue` when BED4BOOK owns the product (`165_tour_sale.sql:190-196` on #1221). Case IDs L01-L10
and C01-C07 in PR #1321 stay the reference for which party gets which line; this table only adds the
exponent.

## 6. Where a non-2-digit currency is refused today

| Surface | Behaviour at `c2446194` |
| --- | --- |
| Tour search | `if (minorUnits !== 2) continue;` (`tour-sale.ts:147`, comment: tour prices are stored with two decimals, other scales are a product decision) — the offer disappears with no error, so the agency sees an empty result, not a message |
| Tour set-sale-open | `400 UNSUPPORTED_CURRENCY_SCALE` when `digits !== 2` (`tour-sale.ts:213`) |
| Tour exponent lookup | falls back to 2 when the code is absent from the in-code `CURRENCIES` map (`:146`, `:260`), so a DB currency missing from the map is silently treated as 2 |
| Hotel search (same base) | scale-agnostic: `cur.minor_units` is joined (`server/app.ts:259`, `:292`), carried on the offer (`:349`), read per code (`:356`) and used for parse/format (`:502-505`). Hotels sell JPY and KWD today |
| Web display | `web/app.js:1339-1342` (CLDR read at `:1341`) divides by the CLDR `maximumFractionDigits`, not the DB exponent; HUF (DB 2, CLDR 0) prints 100x. Reported as a separate defect in `TOUR_OPS_2_UI_CONTRACT.md` (PR #1315) |

So the refusal is tour-only and it is silent on search. That is why no test ever caught D1: no JPY tour can
be sold, so only the unit-level path was wrong and untested.

## 7. What the #1221 re-VERIFY needs

1. `offerMinor()` (`:47-56`): multiply by `10 ** digits` where `digits` comes from the currency row, not the literal 100.
2. Cancel fee (`:261`): `parseMinor(b.total, digits)` instead of `Math.round(Number(b.total) * 100)`; drop the `CURRENCIES` fallback (`:260`) for `server/app.ts:356`-style lookup.
3. Lift the `minorUnits !== 2` gate (`:147`, `:213`) only together with 1 and 2, in one commit.
4. Regression: S1-305c covers EUR only. Add a JPY case and a KWD case asserting response `fee`, the stored
   `minor_units` snapshot and the ledger line amounts (minor and formatted) — one test per exponent.
5. Keep `formatMinor` out of the web: the panel must receive the exponent (or the formatted string) from the server.

## 8. Case index

| ID | Case | Expectation | Test today |
| --- | --- | --- | --- |
| T01 | EUR sale, 2 pax | gross 50000, `500.00` | S1-303g-h (EUR only) |
| T02 | JPY sale, 2 pax | gross 500, `500` | none (gate blocks) |
| T03 | KWD sale, 2 pax | gross 500000, `500.000` | none (gate blocks) |
| T04 | EUR cancel 25/50/100 | 12500 / 25000 / 50000 | S1-305c (50 % only) |
| T05 | JPY cancel 25/50/100 | 125 / 250 / 500 | none |
| T06 | KWD cancel 25/50/100 | 125000 / 250000 / 500000 | none |
| T07 | Marketplace JPY sale | buyer 450 / seller 400 / platform 50 | none |
| T08 | Zero-digit currency in search | offer returns, no silent skip | none |
| T09 | Currency absent from the in-code map | digits from `currencies`, not 2 | none |
