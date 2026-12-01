# PILOT-MARKUP — pilot scenarios for agency customer markup and net-hide (S1-270..276)

Task: #1156 (SERHAT). Docs only. Sources: `docs/analysis/MARKUP_CASES.md` (#1145, PR #1150),
`docs/analysis/MARKUP_I18N.md` (#1146, PR #1149), `docs/analysis/PILOT-ACCEPT.md` (#760, PR #764) for the
row format. Spec: **S1.24b** (`docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` at commit `a485410`,
lines 348-354; not on base `a924b722`). Code: **#1143 MARKUP-1**, **#1144 MARKUP-2** - neither is on base,
so every row below is expected to be BLOCKED-NOT-BUILT until those land.

Scenario numbers continue after the last used id (S198, `PILOT_ATLAS_PROPOSE.md` #1089). Taken blocks:
S26-32, S40-47, S48-60, S61-72, S73-82, S83-94, S95-104, S109-122, S123-133, S171-180, S181-188, S189-198.

## 0. What the spec actually says (S1.24b, owner decision 26 Nov 2026)

The agency may add **its own profit as a percentage** when selling to its end customer (guest):

- a "Müşteri kârı %" field on all five search tabs (Hotels, Flights, Packages, Transfer, Tours), 0-100,
  at most two decimals; last value remembered per user, an agency default set by the agency admin;
- when filled, results show the **customer price** = agency net x (1 + %);
- a **"net fiyatı gizle"** switch removes the agency net and the profit amount from the screen, for showing
  the screen to the guest;
- a guest-facing quote or price breakdown (PDF, e-mail, share link) shows **only** the customer price;
- the percentage and customer price used are written **on the booking record as the agency's own data**;
  credit, ledger, invoice and the amount paid to BED4BOOK stay on the **net** price; the agency profit does
  not enter the BED4BOOK price chain (S1.10) and upper levels (DMC, operator) cannot see it (S1.8);
- agency reports (sales, profit) use that record; the S1-118/119 export is available within the agency's
  own scope.

## 1. Prerequisites on the pilot dataset

1. One agency tenant with an active package and at least one hotel contract with two rates.
2. FX and currency precision seed `005_currencies_fx_precision.sql:268` (`minor_units` 0..3): EUR 2,
   JPY 0, KWD 3 - rows S201-S203 need a contract in each.
3. A guest e-mail address on the draft booking (`bookings.guest_email`) so the quote mail can be checked.
4. A DMC login above the agency (`master_agency`) and one operator (`system_admin`) for S208.

## 2. Scenarios

Columns: ID | aim | precondition | steps | expected | spec | blocker.

| ID | Aim | Precondition | Steps | Expected | Spec | Blocker |
| --- | --- | --- | --- | --- | --- | --- |
| S199 | The markup field exists on every search tab | Agency user on search | Open Hotels, Flights, Packages, Transfer, Tours in turn | "Müşteri kârı %" field visible on all five; empty means net price as today | S1-270 | #1143 |
| S200 | Range and decimal validation | Same | Type `101`, `-1`, then `12,345` | `101` and `-1` rejected; `12,345` rejected (more than 2 decimals); `12,34` accepted and kept as 12.34 | S1-270 | #1143 |
| S201 | Customer price in EUR | EUR contract, rate net 100.00 | Set % = 12.5, search | Results show 112.50; net 100.00 and profit 12.50 visible only while net-hide is off | S1-271 | #1143 |
| S202 | Rounding with 0 minor units | JPY contract, net 10 000 | Set % = 12.5, search | Customer price is an integer (11 250); no `.00` and no fractional yen anywhere in screen, quote, PDF | S1-271 | #1143 |
| S203 | Rounding with 3 minor units | KWD contract, net 1.005 | Set % = 10 | Customer price 1.106 (1.1055 rounded half-up on 3 decimals); the same value on screen, quote and booking record; no float tail | S1-271 | #1143 |
| S204 | Net-hide on screen | Search done with % = 15 | Turn "net fiyatı gizle" on, then hand the screen to "guest" perspective | Net and profit disappear everywhere on screen (card, detail, quote sheet); customer price stays; toggling back restores both | S1-272 | #1144 |
| S205 | Guest quote has no net | Draft booking with markup | Download the guest quote PDF and send the guest e-mail | Neither net nor profit appears in PDF, e-mail body or share link; only customer price, tax/terms as today | S1-273 | #1144 |
| S206 | Booking record and money chain | Same booking | Confirm the booking; read booking detail, credit row, ledger, invoice | Booking carries the percentage and the customer price; credit, ledger, invoice and the amount due to BED4BOOK equal the **net** price | S1-274 | #1143 |
| S207 | Cancel keeps the markup audit | Approved booking with markup | Cancel with penalty; open cancellation record and agency sales report | Penalty is computed on net; the markup/customer-price row stays on the record; the report still shows the agency profit | S1-274 | #1143 |
| S208 | Upper levels cannot see the profit | DMC login and operator login | Open the same booking as DMC ("Alt acentelerim" scope) and as operator; call the booking detail API | No percentage, no profit amount in screen or JSON; only the net sell price the DMC/operator already sees today | S1-275 | #1143 |
| S209 | Last value and agency default | Agency user A, user B, agency default 10 | A sets 18, logs out; B logs in fresh; admin sets agency default to 10 and a new user C logs in | A sees 18 again; B sees the agency default 10, not A's 18; C sees 10 | S1-276 | #1144 |
| S210 | Export stays inside the agency scope | Markup booking + one booking without markup | Agency runs the S1-118/119 report export for the period | Export contains customer price and the percentage column for the agency only; no net/profit column leak to DMC scope; a DMC-scope export for the same period shows its own net numbers, never the agency profit | S1-118/119 + S1.24b | #1143, #1144 |

## 3. Status at base `a924b722`

`grep -rn "customer_markup" server/ web/` = 0 hits, so nothing in this table can pass today. What exists and
must not be confused with the new field:

- platform markup on the night row: `booking_nights.markup_type` / `markup_value` / `sell_price`, written by
  `server/app.ts:711` - this is the BED4BOOK chain, not the agency profit;
- marketplace buyer markup: `marketplace_buyer_markup_percent` (`server/app.ts:706-711`), only when
  `sale.source = 'distribution_rule'`;
- cancellation penalty already works from the net price
  (`server/cancel-penalty-routes.ts:28-56`, `bed4book_cancel_quote` -> `sellPrice`, `fee`), which is what S207
  expects, so S207 needs only the markup columns to be present.

Every row is therefore **BLOCKED-NOT-BUILT** on the pilot day unless #1143 and #1144 have merged. Record the
blocker in the pilot log rather than turning the row into a FAIL.

## 4. What to report after the run

Per row: PASS / FAIL / BLOCKED-NOT-BUILT plus the observed number (customer price, minor units, penalty).
For S201-S203 also record the currency precision actually used, because a formatter hardcoding two decimals
is the most likely defect and it looks correct in EUR. For S208 record both the screen and the JSON body;
a DMC screen that hides the field while the API returns it is a FAIL, not a PASS.

## 5. Notification duty

When a row fails on staging, the finding goes to the task issue with the currency, the input percentage and
the three numbers (net, expected customer price, shown price). No screenshots with a real guest address.
