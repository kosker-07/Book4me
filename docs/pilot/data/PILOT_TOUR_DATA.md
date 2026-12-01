# Pilot tour data — 6 tours, January 2027 departures (S1.29)

Task #1339 (SERHAT lane, docs only). Milestone M3c tours / M4 pilot rerun (#776).
Files: this page plus `docs/pilot/data/pilot-tours.csv` (21 departure rows, 32 columns).
Scenario set: `docs/pilot/PILOT_TOUR_OPS.md` (PR #1322) S236-S250; sale set S211-S220 (PR #1254).

No logins, passwords, real persons or real agencies appear here. Both DMCs, all guests and all
guides are invented placeholders (`DMC-A`, `DMC-B`, guide names below).

## 1. What exists today, and what this data waits on

Tour code is **not on base** (`1d24a985`). Every table below comes from an open PR:

| Table | Migration | PR |
| --- | --- | --- |
| `tours`, `tour_periods`, `tour_pickups`, `tour_cancellation_terms`, `tour_imports` | `164_tour_products.sql` | #1221 |
| `tour_departures`, `tour_bookings` | `165_tour_sale.sql` | #1221 |
| `tour_departures.ops_status`, `tour_ops_assignments`, `tour_ops_status_history` | `173_tour_ops.sql` | #1241 |
| `tour_guide_vouchers`, `tour_guide_cash`, `tour_supplier_contacts` | `174_tour_ops_2.sql` | #1273 |

Measured on `feature/tour-1` and `feature/tour-ops-2`. Insert order for a loader:
`agencies` (2 DMCs) -> `tours` -> `tour_periods` + `tour_cancellation_terms` + `tour_pickups`
-> `tour_departures` -> `transfer_crew` (guides/drivers) + `transfer_vehicles`
-> `tour_ops_assignments`.

Spec S1.29 is also not on base: heading at line 430 of
`docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` on PR #1120 (`708b8202`), test ids
S1-300..311 at line 470. Money rules follow `docs/analysis/TOUR_MINOR_UNITS.md` (PR #1329).

## 2. The six tours

| ID | Tour | Owner | Region | Kind / duration | Pax | Flag |
| --- | --- | --- | --- | --- | --- | --- |
| T1 | Ayvalik-Kemer Boat Day | DMC-A | AYT/Kemer | full_day / 480 min, 08:30 | 2-40 | control row with `sale_open=false` (TR21) |
| T2 | Peruna Ancient City | DMC-A | AYT/Belek | half_day / 240 min, 09:00 | 1-25 | `special_offer=true` (seal for DMC-A sub-agencies) |
| T3 | Dim Cave and Boat | DMC-B | GZP/Alanya | full_day / 420 min, 09:30 | 2-30 | JPY variant (TR11) |
| T4 | Alanya Sunset Jeep Safari | DMC-B | GZP/Alanya | half_day / 180 min, 15:30 | 1-8 | `private_tour=true`, KWD variant (TR14) |
| T5 | Dalyan Mud Bath and Turtle Beach | DMC-A | DLM/Dalyan | full_day / 360 min, 08:00 | 2-45 | sub-agency view (TR15) |
| T6 | Bosphorus Dinner Cruise | DMC-B | IST/Bosphorus | full_day / 240 min, 19:00 | 2-120 | four languages incl. `ar`, 118 pax row (TR18) |

Languages: T2 is `tr|en|de`; T6 is `tr|en|ru|ar`; the rest are `tr|en|ru`.
Child age bands come from `tour_periods.child_bands` (`164:44`): 4-12 on T1/T2/T5, 4-11 on T3,
6-12 on T4, 3-11 on T6. Infants are free on every tour.

## 3. Departures — what each row is for

21 rows, 20 distinct dates, all January 2027 except the TR21 control row (2027-02-02).

| Purpose | Rows | Note |
| --- | --- | --- |
| board + filters | TR01 TR05 TR08 TR09 | one sold-out row (TR01: `booked = capacity`) and one empty row (TR08) |
| DMC isolation | TR09 TR11 TR14 TR20 | 2027-01-09, -23, -25, -29 hold only DMC-B tours, so a DMC-A login gets an empty board (S238) and a foreign id answers 404 (S239) |
| sub-agency view | TR15 | DMC-A tour read by a sub-agency of DMC-A (S240 returns 403 on this API, so this row is the *board* half) |
| assignments | TR02 TR06 TR12 TR13 TR18 | guide (TR02), same-guide overlap pair (TR02 + TR06, both 2027-01-12), vehicle + driver (TR12), small vehicle (TR13), 118 pax (TR18) |
| status chain | TR03 TR07 TR16 TR19 | invalid `planned -> started` on TR03, `no_show` on TR07, full chain on TR16, `guide_assigned` start on TR19 |
| cancelled departures | TR04 TR17 | both must be dropped from the hotel list and the daily report (S249) |
| zero pax | TR10 | all bookings cancelled, board shows 0 pax, assignment still allowed (S250) |
| sale-open control | TR21 | `sale_open=false`: must not appear in the tour search |

`sale_open` is per departure (`165:37`) and `tours.sale_open` gates the tour
(`164:27`). The search also needs one `inventory`-style row per date, i.e. the departure row
itself, and a fresh FX rate (`server/tour-sale.ts:144`, `if (!rate) continue`).

## 4. Money: decimals in the table, minor units in the CSV

`tour_periods.adult_price` is `numeric(12,2)` (`164:41`), so every currency is stored with two
decimals. The sale path converts to minor units with the currency exponent and formats with it.
The CSV therefore carries both: the uploaded decimal and the integer the chain uses.

| Currency | `minor_units` | Uploaded decimal | Minor integer | Rows |
| --- | --- | --- | --- | --- |
| EUR | 2 | 45.00 | 4500 | TR01-TR10, TR12, TR13, TR15-TR19, TR21 |
| JPY | 0 | 8500 | 8500 | TR11, TR20 |
| KWD | 3 | 15.500 | 15500 | TR14 |

Seed for the exponents: `005_currencies_fx_precision.sql:271-283` (EUR 2, JPY 0, KWD 3).

**JPY and KWD rows are data-only while the sale refuses other scales.** The conversion itself is
scale-aware now (`server/tour-sale.ts:48-56`, `tourNetMinor` uses `parseMinor(..., digits)`), but
two guards still drop non-2-digit currencies: the search skips the period (`:148`,
`if (minorUnits !== 2) continue`) and a booking throws `400 UNSUPPORTED_CURRENCY_SCALE` (`:213`).
So TR11/TR14/TR20 never reach the search. `docs/analysis/TOUR_MINOR_UNITS.md` (PR #1329) records the
rule: the web formatter and the fee path must take the exponent from the server, not hardcode 2.
Keep these three rows as the regression set for that decision.

## 5. Cancellation terms

`tour_cancellation_terms` is `(tour_id, days_before, fee_percent)` with a unique key per threshold
(`164:59-66`). The CSV packs the tiers as `days:percent|days:percent`.

| Tour | Tiers (days before -> fee) | Rows |
| --- | --- | --- |
| T1, T5 | 30 -> 10 %, 7 -> 50 %, 2 -> 100 % | TR01-TR04, TR15-TR17, TR21 |
| T2 | 21 -> 15 %, 7 -> 50 %, 1 -> 100 % | TR05-TR08 |
| T3, T6 | 30 -> 20 %, 14 -> 50 %, 3 -> 100 % | TR09-TR11, TR18-TR20 |
| T4 | 14 -> 50 %, 3 -> 100 % | TR12-TR14 |

The sale snapshots the terms of the upload into `tour_bookings` (`165:67-70`), so a fee test must
read the snapshot, not the live terms. T4 has no 100 % tier before 3 days, which is the case that
catches a hardcoded three-tier assumption.

## 6. Guides, drivers, vehicles (invented)

| Name | Kind | Used by |
| --- | --- | --- |
| Mehmet Yildiz | guide, `tr|en` | TR02 + TR06 (overlap pair), TR19 |
| Elif Kaya | guide, `tr|en|de` | TR12 |
| Burak Demir | guide, `tr|en|ru` | TR15 |
| Selin Arslan | guide, `tr|en|ru|ar` | TR18 |
| Hakan Coskun | driver | TR12 |
| Zeynep Aydin | driver | TR13, TR18 |

Vehicles: `VAN-16` (16 seats), `MINIBUS-27` (27 seats), `JEEP-2` (2 seats, trips
`409 CAPACITY_EXCEEDED` on TR13), `BUS-46` (46 seats). A guide is a `transfer_crew` row with
role guide and a vehicle is a `transfer_vehicles` row (`173:1-5`), so the tour board reuses the
transfer resources; do not create a second crew store.

## 7. Scenario coverage S236-S250

| Scenario | Rows | What the row proves |
| --- | --- | --- |
| S236 | TR01 TR05 TR08 TR09 | one board row per departure with tour, time, pax, status |
| S237 | TR01 TR05 TR21 | region / tour / language / status filters; `sale_open=false` row must not appear |
| S238 | TR09 TR11 TR14 TR20 | DMC-B-only dates give a DMC-A login an empty board |
| S239 | TR11 TR14 TR20 | foreign departure id answers 404, not 403 |
| S240 | TR15 | sub-agency login is refused on the ops board |
| S241 | TR02 | guide assignment moves `planned -> guide_assigned` |
| S242 | TR12 | vehicle + driver assignment reuses transfer rows |
| S243 | TR13 TR18 | vehicle smaller than pax -> `409 CAPACITY_EXCEEDED` |
| S244 | TR02 + TR06 | same guide, two overlapping departures: saved with a warning |
| S245 | TR03 | `planned -> started` is refused |
| S246 | TR16 | full chain to `completed`, history row per step |
| S247 | TR07 | `no_show` and the daily report count |
| S248 | TR19 | pick-up notice then the guide-sheet CSV |
| S249 | TR04 TR15 TR17 | hotel list + daily report; both cancelled rows dropped |
| S250 | TR10 | all bookings cancelled, 0 pax, assignment still allowed |

Sale-side set S211-S220 (PR #1254) can reuse TR02, TR05, TR09 and TR12 as the priced offers; the
CSV marks only the ops scenarios because that set is the newer of the two files.

## 8. Limits of this data set

- It is a fixture, not a seed script. No `INSERT` is committed: `infra/scripts/seed-pilot-v1.ts`
  does not exist, and the perf script truncates.
- Tours cannot be created through the API today; `tour_imports.status` starts at `preview`
  (`164:75`) and no route confirms an import on base.
- S236-S250 only run on the tour branches (#1221, #1241, #1273). On base every route answers 404.
- Amounts are examples for behaviour checks, not commercial values; change them in the CSV and
  the doc table together if a test needs different totals.
