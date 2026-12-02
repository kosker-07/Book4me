# Pilot scenarios — Operations > Tours (S1.29 §4-§6)

Task #1320. Supports the M4 pilot QA rerun (#776) and the Operations > Tours board (UI PR #1317).
Numbering continues the pilot index (#1063): S211-S220 are the tour sale set (PR #1254), so this file
takes **S236-S250** (extended to **S256** on 2026-11-28 by task #1476 for S1-307) and does not repeat #1192 / #1277 scenarios. S221-S232 were renumbered here on 2026-11-27 because `PILOT_PROD.md` (PR #1271) already defines S221-S232 for the Product department; this file is the newer of the two (PR #1322).

Measured on `feature/tour-ops-1` (PR #1241) and `feature/tour-ops-2` (PR #1273); tour ops is not on
base `184a0e56`. Spec S1.29 lives on PR #1120 `docs/spec-atlas-export`, in
`docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md`: heading at line 430, §4 at 454, §5 at 464, §6 at
467, test ids (S1-300..S1-311) at 470 at head `708b8202` (one line higher at `f539f477`: 453/463/466/469).
The spec does not number inside §4, so `§4.1` / `§4.2` / `§4.3` in the tables mean the daily screen, the
assignment block and the status chain, in that order.

Verdict key: **PASS-READY** = route, behaviour and an ID-tagged test exist on the branch;
**PARTIAL** = route exists, one leg missing; **BLOCKED-NOT-BUILT** = no route.

## 1. Endpoints the scenarios exercise

`server/tour-ops-routes.ts` on `feature/tour-ops-1`:

| # | Route | Line |
| --- | --- | --- |
| 1 | `GET /api/tour-ops/board` | 40 |
| 2 | `POST /api/tour-ops/departures/:id/assign` | 55 |
| 3 | `POST /api/tour-ops/departures/:id/status` | 65 |
| 4 | `GET /api/tour-ops/departures/:id/history` | 78 |
| 5 | `POST /api/tour-ops/departures/:id/pickup-notice` | 86 |
| 6 | `GET /api/tour-ops/outputs/guide-sheet.csv` | 116 |
| 7 | `GET /api/tour-ops/outputs/hotel-list.csv` | 123 |
| 8 | `GET /api/tour-ops/outputs/daily-report.csv` | 140 |

Access is `roles("system_admin", "back_office", "master_agency")` (`:17`) plus `requireTourModule`
(`:42`). Status chain: `planned → guide_assigned → started → completed`, with `no_show` and `cancelled`
terminal (`server/tour-ops.ts:11-21`). Overlap checks return **warnings**, never a hard stop
(`:113-116`); a vehicle smaller than the pax count is a hard `409 CAPACITY_EXCEEDED` (`:139`).

## 2. Scenarios

| ID | Role | Steps | Expected | Spec | Verdict |
| --- | --- | --- | --- | --- | --- |
| S236 | Operator (`back_office`) | Open Operations > Tours, pick today | One board row per departure: tour, time, pax, status, assignments | §4.1, S1-310 | PASS-READY |
| S237 | Operator | Filter by region, tour, language, status, then "unassigned only" | Each filter narrows the list; `unassigned=1` keeps only departures with no guide | §4.1 | PASS-READY |
| S238 | DMC (`master_agency`) | Open the board on a date that holds only the operator's departures | Empty list, no foreign row | §6, S1-302 | PASS-READY |
| S239 | DMC | Request a foreign departure's history by id | `404`, not 403 | §6 | PASS-READY (read the body) |
| S240 | Sub-agency | Call `GET /api/tour-ops/board` | `403 FORBIDDEN` — ops is not the seller's area | §6 | PASS-READY |
| S241 | Operator | Assign an active guide to a `planned` departure | Status moves to `guide_assigned`; history row written | §4.2, S1-308 | PASS-READY |
| S242 | Operator | Assign vehicle + driver taken from transfer resources | Assignment stored, crew row reused, not duplicated | §4.2, S1-308 | PARTIAL (supplier contact not storable) |
| S243 | Operator | Assign a vehicle smaller than the pax count | `409 CAPACITY_EXCEEDED`; assignment unchanged | §4.2 | PASS-READY |
| S244 | Operator | Assign the same guide to two overlapping departures | Both saved; response carries `warnings: ["GUIDE_OVERLAP"]` (same for driver, vehicle) | §4.2, S1-308 | PARTIAL (no ID-tagged test) |
| S245 | Operator | Move `planned → started` directly | Rejected; the chain allows only `planned → guide_assigned / cancelled` | §4.3, S1-309 | PASS-READY |
| S246 | Operator | Walk `planned → guide_assigned → started → completed` | Every step writes history with actor and time; `completed` is terminal | §4.3, S1-309 | PASS-READY |
| S247 | Operator | Set `no_show` from `guide_assigned` and from `started`, then download the daily report | One history row per transition; report counts the departure as no-show | §4.3, S1-310 | PASS-READY |
| S248 | Operator | Send the pick-up notice, then open the guide-sheet CSV | Send attempt recorded; CSV lists guest, hotel, pick-up time, phone, note | §5, S1-310 | PASS-READY |
| S249 | Operator | Download hotel list and daily report for a date | Two files: one row per hotel, one per departure; cancelled departures excluded | §5, S1-310 | PASS-READY |
| S250 | Operator | Open a departure whose bookings are all cancelled | Board row shows 0 pax; assignment still allowed | §4.1 | PARTIAL (verify on staging) |

Rows run in order. Between them the set covers the board, both filters, four assignment paths, the
overlap and capacity refusals, the full status chain, pick-up notice, history and the three downloads.

## 3. MUTED — BLOCKED-NOT-BUILT

| Item | Spec | Why |
| --- | --- | --- |
| Open / close sales per tour or departure | S1-306, §3.2 | **Corrected 2026-11-28:** not muted. Both flags ship, `tours.sale_open` default false (`164_tour_products.sql:27`) and `tour_departures.sale_open` default true (`165_tour_sale.sql:37`), with one switch `PATCH /api/admin/tours/:id/sale` (`tour-sale-routes.ts:146`, writer `tour-sale.ts:211-221`); search needs both (`tour-sale.ts:129`). §2 has no row for it yet. |
| Below-minimum cancel or merge with agency + hotel e-mail | S1-307, §3.3 | No route and no mail template, so every scenario in §6 is BLOCKED-NOT-BUILT until #1470 lands |
| Guide mobile app / QR | §4.4 | Explicitly post-V1 |
| Guide voucher and guide cash | S1.9, `feature/tour-ops-2` (#1273) | Separate branch; run the #1280 case set, not these rows |

## 4. Which rows need new tests

Every row maps to an ID-tagged test on the branch except the overlap warning (S244) and the
supplier-contact half of S242. Confirm before claiming a green row:

```bash
git grep -n "S1-30[6-9]\|S1-31[01]" origin/feature/tour-ops-1 -- tests/server
# S1-307 (the §6 rows) lands on origin/feature/tour-minpax-1 as s1-307a..e, not on a tour-ops branch
git grep -n "S1-307" origin/feature/tour-minpax-1 -- tests/server
```

A row with no test is PARTIAL, not PASS-READY.

## 5. Pilot data preconditions

`PILOT-SETUP` (#1072) must also give: one tour with two departures on the same date, one guide with two
languages, one vehicle whose capacity is below the pax count, and one departure whose bookings are all
cancelled. Without the last one, S243 and S250 cannot run.

## 6. Below-minimum departure cancel (S1-307)

Added 2026-11-28 by task #1476 (supporting #1470 TOUR-MINPAX). Numbering continues this file: S251-S256.
Spec: S1.29 §3.3 on PR #1120 head `708b8202`, line 452 (one line higher at `f539f477`: 451); test id
S1-307 at line 470. Worked cases are in `docs/analysis/TOUR_MINPAX_CASES.md` (C01-C15, same PR).

The rule as specified: when a departure does not reach `min_pax`, the operator may cancel it, and the
**fee follows the uploader's own cancellation condition** — not a platform default and not the buyer's
own terms. The uploader's terms live in `tour_cancellation_terms` (`164_tour_products.sql:59`) and are copied
onto each sale as `tour_bookings.cancellation_terms` (`tour-sale.ts:328`, value `:332`), so the fee is computed from that
snapshot (`tour-sale.ts:168-172`) and every money figure stays an integer in minor units
(`currencies.minor_units`, `005_currencies_fx_precision.sql:268`).

| ID | Role | Steps | Expected | Spec | Verdict |
| --- | --- | --- | --- | --- | --- |
| S251 | DMC (`master_agency`) | Take a departure with `min_pax 6`, sell 4 + 4 seats, cancel one party, then cancel the departure below minimum | Both remaining tour bookings `cancelled`, `booked` back to 0, departure `cancelled`, history + audit rows present | §3.3, S1-307 | BLOCKED-NOT-BUILT (needs #1470) |
| S252 | DMC | Call the cancel on a departure whose `booked` equals or exceeds `min_pax` | `409 BELOW_MIN_NOT_MET`, board row unchanged | §3.3, S1-307 | BLOCKED-NOT-BUILT |
| S253 | DMC | Call it on a departure already `started`, then on one already `completed` | `409`, nothing written (a running departure is not cancelled in bulk) | §3.3, S1-309 | BLOCKED-NOT-BUILT |
| S254 | DMC / sub-agency | Call it with a foreign departure id; then with a sub-agency session | `404` for the foreign id, `403 FORBIDDEN` for the seller session | §6, S1-302 | BLOCKED-NOT-BUILT (the rules exist; the route does not) |
| S255 | DMC | Run S251 with `below_min_fee_percent 0`, then with `30` | 0 %: no penalty row. 30 %: one penalty row per booking, 144.00 EUR on a 480.00 EUR booking | §3.3, S1-307 | BLOCKED-NOT-BUILT |
| S256 | Operator | Open the mail outbox after S251, then cancel again | One agency mail and one hotel/supplier mail; a second attempt sends nothing new; with no supplier contact the cancel still succeeds and the hotel leg is recorded as skipped | §3.3, S1-310 | BLOCKED-NOT-BUILT |

Not in this set, because they belong to the ordinary sale flow: the seat hold and release
(`tour-sale.ts:190-201`) and the buyer's own cancel with the uploader fee (`tour-sale.ts:257-262`).

Graphify: not connected in this worker; the docs-only verdict is read over REST and recorded in the PR
body. Docs-only PR, so no server or web CI run is expected.
