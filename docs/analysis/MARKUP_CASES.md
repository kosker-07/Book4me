# MARKUP-CASES — worked cases for the agency customer markup (S1.24b, S1-270..276)

Task: #1145 (SERHAT). Companion of #1146 -> `docs/analysis/MARKUP_I18N.md` (PR #1149).
Spec clause: **S1.24b** "Misafir satışında acente kârı", commit **`a485410`** (heading line 348, body
349-353, test ID line 354). Clause absent from base `a924b722` (base spec goes S1.24 line 330 -> S1.25
line 341), so every citation below names `a485410`.

Docs only. No spec file, no `server/`, no `web/` change.

## 1. Formula and money units (settled before the cases)

Customer price = **net x (1 + pct/100)**, pct in 0..100 with at most two decimals (S1-270/S1-271).
Rounding is to the currency's `minor_units` (`server/migrations/005_currencies_fx_precision.sql:268`,
seed at `:271`): EUR 2, KWD 3, JPY 0. All amounts below are display units, not minor units.

Three different "markup" things already exist at base. Do not conflate them:

| Concept | Where it lives at base | Direction | Owner |
| --- | --- | --- | --- |
| BED4BOOK markup over the supplier net | `booking_nights.markup_type` / `markup_value` / `sell_price`, written at `server/app.ts:711` | supplier -> BED4BOOK | platform |
| Marketplace buyer markup | `booking_nights.marketplace_buyer_markup_percent` / `marketplace_buyer_markup`, filled only when `sale.source = 'distribution_rule'` (`app.ts:706-711`, `priceMarketplaceChain`) | DMC -> agency on marketplace offers | DMC |
| **Agency customer markup (this clause)** | **nowhere at base** (`grep customer_markup_pct server/ web/` = 0) | agency -> end customer | agency |

So the new column/field must be named `customer_markup_pct` (+ `customer_price`), never `markup_value` or
`buyer_markup`, or the agency field silently overwrites a platform or marketplace number.

## 2. Cases

Columns: `# | role | net | pct | customer price | agency sees | DMC / operator sees | ledger & invoice | guest PDF / mail | S1 | verdict`.
"not built" means the code does not exist at base; the clause is the requirement, not the current state.

| # | Role | Net | Pct | Customer price | Agency sees | DMC / operator sees | Ledger & invoice | Guest PDF / mail | S1 | Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | sub_agency | 100.00 EUR | 0 | 100.00 EUR | net 100.00, profit 0.00, field shows 0 | nothing markup-related | 100.00 | 100.00 | S1-271 | not built; markup line must be hidden when pct = 0, not printed as "+0" |
| 2 | sub_agency | 100.00 EUR | 100 | 200.00 EUR | net 100.00, profit 100.00 | nothing | 100.00 | 200.00 | S1-271/274 | not built; upper bound is inclusive (100 is valid) |
| 3 | sub_agency | 100.00 EUR | 100.01 | - | `400` + `mk.err.range` | nothing | - | - | S1-270 | not built; reject before search, do not clamp |
| 4 | sub_agency | 100.00 EUR | -1 | - | `400` + `mk.err.range` | nothing | - | - | S1-270 | not built; negative is a second bound, not a parse error |
| 5 | sub_agency | 100.00 EUR | 12.345 | - | `400` + `mk.err.decimals` | nothing | - | - | S1-270 | not built; three decimals rejected, distinct message from range |
| 6 | sub_agency | 33.33 EUR | 15 | 38.33 EUR | 33.33 / 5.00 | nothing | 33.33 | 38.33 | S1-271 | not built; 33.33 x 1.15 = 38.3295 rounds up at 2 dp |
| 7 | sub_agency | 10.10 EUR | 15 | 11.62 EUR | 10.10 / 1.52 | nothing | 10.10 | 11.62 | S1-271 | **open question**: 11.615 is an exact half; half-up gives 11.62, half-even gives 11.62, but a float multiply can give 11.614999... and print 11.61. Fix the rule in the spec: compute in minor units (`Math.round(netMinor * (100 + pct*100) / 10000)`), never on floats |
| 8 | sub_agency | 100.000 KWD | 12.5 | 112.500 KWD | 100.000 / 12.500 | nothing | 100.000 | 112.500 | S1-271 | not built; KWD keeps 3 dp, so the same pct yields a different digit count than EUR |
| 9 | sub_agency | 7.777 KWD | 33.3 | 10.367 KWD | 7.777 / 2.590 | nothing | 7.777 | 10.367 | S1-271 | not built; 10.36674... -> 10.367 at 3 dp |
| 10 | sub_agency | 10000 JPY | 8.5 | 10850 JPY | 10000 / 850 | nothing | 10000 | 10850 | S1-271 | not built; JPY has `minor_units = 0`, so no decimals at all - a formatter that always prints 2 dp is wrong for JPY |
| 11 | sub_agency | 12345 JPY | 7.5 | 13271 JPY | 12345 / 926 | nothing | 12345 | 13271 | S1-271 | not built; 13270.875 -> 13271; the profit line (926) must derive from the rounded customer price, not the raw product, or the two rows disagree by 1 |
| 12 | sub_agency, net-hide on | 100.00 EUR | 20 | 120.00 EUR | customer price + "Net fiyat ve kâr gizli" | nothing | 100.00 | 120.00 | S1-272 | not built; the net and profit rows must be absent from the DOM (not CSS-hidden) - a `display:none` node still leaks through devtools, screenshot diffs and the copied HTML |
| 13 | sub_agency, net-hide off | 100.00 EUR | 20 | 120.00 EUR | 100.00 / 20.00 / 120.00 | nothing | 100.00 | 120.00 | S1-272 | not built; default state is off (values visible), per the clause's "gizle" wording |
| 14 | sub_agency user, no personal value | 100.00 EUR | agency default 10 | 110.00 EUR | field prefilled 10, caption `mk.field.default` | nothing | 100.00 | 110.00 | S1-276 | not built; the default belongs to the agency, the last value to the user |
| 15 | same user, next search | 100.00 EUR | own last 18 | 118.00 EUR | field 18, caption `mk.field.remembered` | nothing | 100.00 | 118.00 | S1-276 | not built; personal value wins over the agency default |
| 16 | sub_agency, cancellation with penalty | 100.00 EUR | 20 | 120.00 EUR | fee on **net**: 30.00, guest side 30.00 | nothing | -30.00 on 100.00 basis | 120.00 offer | S1-273/274 | not built; `bed4book_cancel_quote` returns `sellPrice` (= agency net) and `fee` (`server/cancel-penalty-routes.ts:28-56`), so the penalty base is already the net - the markup must not inflate it, and the guest-facing fee follows the clause, not the customer price |
| 17 | sub_agency, currency change search -> booking | EUR search, TRY booking | 20 | recomputed on the TRY net | pct kept, amounts in TRY | nothing | TRY net | TRY customer price | S1-271 | not built; the pct travels in the signed quote, the money does not (`server/quotes.ts` signs the priced payload, 30 min TTL) - a currency switch invalidates the quote and must re-price, not rescale |
| 18 | sub_agency, own booking list export | mixed | per row | present | pct column + customer price column | n/a | net column | n/a | S1-275 | not built: base has no agency-side export at all. `GET /api/reports/sales.csv` (`server/report-routes.ts:81`) is `supportManagers` (operator/back-office), not the agency |
| 19 | operator export of the same bookings | n/a | must be absent | n/a | n/a | no pct, no customer price, no profit column or key | net only | n/a | S1-275 | not built; the rule to test is "the response body contains no `customer_markup` / `customer_price` / `profit` key", not just that the UI hides the column |
| 20 | master_agency (DMC) on search | n/a | field absent | n/a | n/a | no field, no error text | n/a | n/a | S1-275 | not built; a DMC must not see the control at all. Do not render a disabled field - a disabled control still tells the DMC the feature exists |
| 21 | master_agency reading an agency booking | 100.00 EUR | 20 | hidden | n/a | net 100.00 only | 100.00 | n/a | S1-275 | not built; DMC sees its sub-agency's booking at net, exactly as today |
| 22 | guest offer PDF | 100.00 EUR | 20 | 120.00 EUR | n/a | n/a | n/a | "Toplam fiyat 120.00 EUR", no net, no profit, no pct | S1-273 | not built; PDF/mail layers have no locale parameter today (`server/mail/templates.ts`), so the guest-document strings of PR #1149 need a locale plumbed through |
| 23 | guest e-mail | 100.00 EUR | 20 | 120.00 EUR | n/a | n/a | n/a | subject + body from `mk.guest.mail.*`, customer price only | S1-273 | not built; subject must not contain "%" or "kâr/markup" wording |
| 24 | sub_agency, quote expired then re-search | 100.00 EUR | 20 -> 25 | 125.00 EUR | existing `booking.price_corrected` next to the new customer price | nothing | 100.00 | 125.00 | S1-271/274 | not built; `web/i18n.js:96` reuses the corrected-price message, but with a markup the message must name the **customer** price twice (old and new), not the net |

24 rows; the brief asked for about 20. The extra rows are the currency and rounding edges (7, 10, 11) that
break a real implementation, and rows 2/13 are deliberately different: one is the 100 % bound, the other the
toggle default.

## 3. What the cases decide

1. **Name the field `customer_markup_pct`** (and `customer_price` on the booking). `markup_value`,
   `sell_price` and `marketplace_buyer_markup*` are taken (section 1).
2. **Compute in minor units.** Rows 7, 10 and 11 are the ones that break a float implementation; JPY with
   `minor_units = 0` breaks any formatter that hardcodes two decimals.
3. **Net-hide removes nodes** (row 12). A CSS-hidden value fails S1-272 by inspection and by any export.
4. **The penalty base stays net** (row 16), which matches `bed4book_cancel_quote` today - so no server change
   is needed for that rule, only a test.
5. **Absence, not disabling, for DMC/operator** (rows 19-21). The measurable assertion is a key/column scan of
   the API response, which is also the cheapest test to write.
6. **Two open owner questions**, both one line to answer:
   - rounding tie-break at an exact half (row 7): half-up or banker's?
   - a marketplace offer already carries `marketplace_buyer_markup_percent`; does the search-tab
     `customer_markup_pct` stack on top of it, or replace it? (This decides whether a DMC's marketplace
     margin and the agency's customer markup can both appear on one offer.)

## 4. Test map

No test file exists for S1-270..276 at base. Ownership:

| ID | Test owner | File |
| --- | --- | --- |
| S1-270, S1-271, S1-273, S1-274, S1-275, S1-276 | MARKUP-1 (#1143, Jarvis-D) | `tests/server/customer-markup.integration.test.ts` (new) |
| S1-272, plus the five-tab field and the toggle | MARKUP-2 (#1144, Claude-PC) | `tests/e2e/markup-ui.e2e.mjs` (new) |
| String handles (no behaviour) | #1146 | `docs/analysis/MARKUP_I18N.md` (PR #1149) |

Rows 19-21 are the ones to write first: they are pure response-shape assertions and do not need a UI.

## 5. Evidence

| Claim | Proof |
| --- | --- |
| Clause text, ID line | spec at `a485410` lines 348-354; absent at base `a924b722` (S1.24 at 330, S1.25 at 341) |
| Currency precision | `005_currencies_fx_precision.sql:268` (`minor_units` 0..3), seed `:271` (EUR 2, JPY 0, KWD 3) |
| Platform markup columns already exist | `server/app.ts:711` insert into `booking_nights(net_price, markup_type, markup_value, sell_price, ...)` |
| Marketplace buyer markup exists on one path only | `server/app.ts:706-711`, `priceMarketplaceChain` used when `sale.source = 'distribution_rule'` |
| No customer markup at base | `grep -rn "customer_markup\|markup_pct" server/ web/` = 0 hits |
| Cancellation returns net-based fee | `server/cancel-penalty-routes.ts:28-56` (`bed4book_cancel_quote`, `sellPrice`, `fee`) |
| Operator CSV export only | `server/report-routes.ts:81` (`/api/reports/sales.csv`, `supportManagers`) |
| No agency-side export | no `/api/agency/...export` route; the agency list is `GET /api/agency/bookings` (`server/app.ts:992`) |
| Mail templates have no locale | `server/mail/templates.ts` (4 templates, English-only) |
| Reused corrected-price message | `web/i18n.js:96` (`booking.price_corrected`), strings map in PR #1149 section 7 |
