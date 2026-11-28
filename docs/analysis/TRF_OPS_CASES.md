# TRF-OPS-CASES - worked cases for the transfer operations panel (S1.27, S1-263..S1-267)

Task: #1124. Branch: `docs/trf-ops-cases`. Base: `claude/clever-thompson-awnwcc`.
Code under test: `feature/trf-ops-1` @ `2e2eb448` (this branch is contained in `feature/trf-sale-1` since
#943 merged ops into sale, so the same files resolve on both). Transfer has **0 files on base** - every
line number below is a branch line, not base.

Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` S1.27 at `:363`, rules `:365-392`,
acceptance `:393`, test-ID prose `:394` (S1-263..S1-267 are named there in one line).

Feeds: Jarvis-G #1105 (TRF-OPS-3) and Claude-PC PR #1116 (UI-TRF-2).

## 0. How to read this

Each case is one row: **input -> expected result -> where the rule lives**. A row marked
BLOCKED-NOT-BUILT means the route exists but the answer cannot come from it; a row marked
CODE-DIFFERS means the code and the spec disagree and a decision is needed.

Environment for every case: a DMC (`master_agency`) that owns the transfer operation, one hotel in its
own portfolio, one sold transfer (`feature/trf-sale-1`) and `transfer_pickup_times` rows for its airport.

## 1. Access and scope

| ID | Case | Expected | Where |
| --- | --- | --- | --- |
| O01 | Operator (`system_admin`, `back_office`) lists the board | Allowed, but the owner must be named | `transfer-ops-routes.ts:13` (`access` roles), `:16` (`scopeOf` -> `null` for platform-wide), `:19` (`ownerFrom` needs `ownerAgencyId` when the caller is platform-wide) |
| O02 | DMC without the transfer module calls the board | 403 `TRANSFER_MODULE_REQUIRED` | `:29-31` `requireTransferModule`, called first in every route |
| O03 | DMC asks for another DMC's job by id | 404 `NOT_FOUND` | `:61` `scopedJob` + `:66` `jobOr404` (owner predicate) |
| O04 | DMC assigns another DMC's vehicle | 404 `NOT_FOUND` | `:76` `crewOr404` (`owner_agency_id = $2`) |
| O05 | `sub_agency` calls any ops route | 403 `FORBIDDEN` | `:13` - sale roles include `sub_agency`, ops roles do not |

Two different scope helpers are in play: `ownerFrom` (`:19`) needs an explicit owner for a
platform-wide caller, `scopeOf` (`:16`) returns `null` and means "all tenants". The board, the job
create and the four outputs use `ownerFrom`; patch, assign, status and history use `scopeOf`. So an
operator can PATCH/assign any job by id but cannot list a day without naming the owner. That asymmetry
is real, not a typo.

## 2. Fleet: vehicles, drivers, greeters (S1-264)

| ID | Case | Expected | Where |
| --- | --- | --- | --- |
| O06 | Add a vehicle `07 abc 1`, capacity 6 | Stored as `07 ABC 1`, capacity 6 | `POST /api/transfer-ops/vehicles` `:147`; plate upper-cased `:151`; capacity 1..100 `:152` |
| O07 | Same plate again for the same owner | 409 on the unique `(owner_agency_id, plate)` | `153_transfer_ops.sql:15` |
| O08 | Add a driver and a greeter | Both rows in `transfer_crew` with `role` | `POST /api/transfer-ops/crew` `:181`; table `153:18` |
| O09 | List vehicles / crew | Own tenant only | `:139`, `:170` (both filter on the scoped owner) |
| O10 | Vehicle capacity 0 or 101 | 400 `VALIDATION_FAILED` | `:152` (`int(...,1,100)`), DB `CHECK` `153:12` |

There is no supplier entity: a supplier is two free-text fields on the job (`supplier_name`,
`supplier_contact`, `153:73-74`), set through `assign` (`:413-414`). Spec pt 4 allows that, but nothing
links a supplier to a login or to its own vehicles.

## 3. Pick-up time rule (S1-265)

| ID | Case | Expected | Where |
| --- | --- | --- | --- |
| O11 | `PUT /pickup-times` AYT + ANTALYA = 210 | Upsert, audited `transfer_ops.pickup_time.updated` | `:208-229`; unique key `153:38` |
| O12 | Minutes -1 or 721 | 400 `VALIDATION_FAILED` | `:213` (`int(...,0,720)`), DB `CHECK` `153:35` |
| O13 | Departure job, flight 10:00, region value 210 | `pickup_at` = 06:30, `pickup_source='suggested'` | `:90-95` `suggestedPickup`; insert `:264-272` |
| O14 | Arrival job | `pickup_at` = flight time (landing), no minutes needed | `:95` (non-departure branch) |
| O15 | Departure job with no airport-region row | `pickup_at` NULL, shows in `pickupMissing` filter | `:90` returns null; filter `:301` |
| O16 | Manual `pickupAt`, then the flight changes | Value kept, `pickup_review = true` | `:344-349`; trigger `153:130-152` for a change made on the sale side |
| O17 | Suggested `pickupAt`, then the flight changes | Recomputed, `pickup_source` stays `suggested` | `:346-348` |
| O18 | Pick-up time changes | Guest/agency mail outbox gets the new time | `:109-122` `notifyPickupChanged` |

`157_transfer_ops_pickup_region.sql` decides the region of a **sold** job: the hotel of the parent
hotel booking when the transfer is attached to one, else the selling DMC's hotel whose name matches
the route point. No hotel and no region -> pick-up stays empty and the row appears in `pickupMissing`.
The flight time is never used as a departure pick-up.

## 4. Manual job (S1-269) and board (S1-263)

| ID | Case | Expected | Where |
| --- | --- | --- | --- |
| O19 | Manual job with direction `arrival`, both points, 2 adults | 201, status `planned`, `source='manual'` | `POST /api/transfer-ops/jobs` `:231-283` |
| O20 | `direction` = `transfer` | 400 `VALIDATION_FAILED` | `:237` (enum `arrival`/`departure`/`inter_hotel`) |
| O21 | Only a flight number, no flight time | 400 with `fields.flight = PAIR_REQUIRED` | `:251` |
| O22 | `bookingId` of another agency | 404 `NOT_FOUND` | `:255-256` |
| O23 | Platform-wide caller without `ownerAgencyId` | 400 `OWNER_AGENCY_REQUIRED` | `:235` |
| O24 | Board for a date with 2 arrivals on PC5001, 1 departure on TK2408, 1 inter-hotel | `arrivals` 1 group of 2, `departures` 1 group, `interHotel` 1 | `GET /board` `:289-322`; grouping key = flight number + flight time `:313-321` |
| O25 | Board filters `region`, `hotel`, `type`, `status`, `unassigned`, `pickupMissing` | Each narrows; `hotel` is ILIKE | `:295-303` |
| O26 | Board with no `date` | Today (UTC day) | `:292` |
| O27 | Two inter-hotel jobs with different routes | One `interHotel` group (both have no flight) | key `:316` - a known grouping limit |

## 5. Assignment (S1-264) and status flow (S1-266)

| ID | Case | Expected | Where |
| --- | --- | --- | --- |
| O28 | 9 pax onto capacity-6 vehicle | 409 `CAPACITY_EXCEEDED` | `:393` |
| O29 | Same vehicle on a job 1 h apart | 200 with `warnings: ["VEHICLE_OVERLAP"]` | `:396-409` (window ±2 h), response `:432` |
| O30 | Same driver 3 h apart | No warning | `:404` window is fixed ±2 h |
| O31 | Assign a vehicle to a `planned` job | Status moves to `vehicle_assigned` | `:415` |
| O32 | Assign a greeter only | Status stays `planned` | `:415` (greeter is not in the predicate) |
| O33 | Two operators assign the same job at once | Second gets 409 `CONCURRENT_UPDATE` | `:421` |
| O34 | `planned -> en_route` | Allowed | `TRANSITIONS` `:124-132` |
| O35 | `planned -> completed` | 409 `INVALID_TRANSITION` | `:441` |
| O36 | `en_route -> picked_up -> completed` | Each step in `transfer_job_status_history` with actor and time | `:434-450`; table `153:92` |
| O37 | `no_show` from `picked_up` | Allowed by the map | `:127` |
| O38 | Unknown status string | 400 `INVALID_STATUS` | `:438` |
| O39 | History of a foreign job | 404 | `:452-461` (`jobOr404` first) |

`TRANSITIONS` is laxer than the spec chain: `planned` may go straight to `en_route` or `cancelled`,
and `vehicle_assigned` may go to `no_show` before the vehicle moves. No rule forces assignment before
`en_route`, so a job can be "on the way" with no vehicle (see G3).

## 6. Outputs (S1-267)

| ID | Case | Expected | Where |
| --- | --- | --- | --- |
| O40 | `GET /outputs/driver-sheet.csv?date=D` | One row per job, grouped by plate, 12 columns | `:496` |
| O41 | `GET /outputs/hotel-list.csv` | 8 columns, ordered by hotel | `:500` |
| O42 | `GET /outputs/signs.csv` | Guest name, flight, hotel, pax | `:506` |
| O43 | `GET /outputs/daily-report.csv` | Direction, flight, pick-up, hotel, status, note | `:511` |
| O44 | A cancelled job | Absent from all four files | `:488` (`status <> 'cancelled'`) |
| O45 | Guest name `=cmd()` | Written as `'=cmd()` | `:467` `csvCell` formula guard |
| O46 | Any file | UTF-8 BOM, CRLF, `content-disposition` attachment | `:470-479` |
| O47 | Excel workbook (.xlsx) | Not offered - CSV only | `:493-513` |

All four files share one query (`:481-491`), so a filter change on one file is a change on all four.

## 7. Gaps and fix proposals

| ID | Gap | Proposal |
| --- | --- | --- |
| G1 | Spec pt 4 prose says capacity overflow is *recorded with a warning* ("Kapasite aşımı kaydedilmez, uyarı verilir"), the test-ID line says it is *refused* (`kapasite aşımı reddedilir`), and the code refuses (`:393`). Two spec sentences disagree | Keep the ID line and the code (refuse); fix the prose in S1.27 pt 4 |
| G2 | Overlap is a fixed ±2 h window on `coalesce(flight_at, pickup_at)`; no per-vehicle shift, no travel time, greeter never checked | Document the window as the V1 rule; add greeter/vehicle shifts after V1 |
| G3 | `planned -> en_route` is allowed, so a job can be "on the way" unassigned | Refuse `en_route` while `vehicle_id IS NULL AND supplier_name = ''` |
| G4 | Inter-hotel jobs all collapse into one `interHotel` group (no flight key) | Group inter-hotel by `pickup_at` hour or by route |
| G5 | Operator must name `ownerAgencyId` on the board but not on patch/assign | One scope helper for all ops routes |
| G6 | No supplier entity, no supplier login | V1: keep free text; later: `transfer_suppliers` table |
| G7 | `.xlsx` is not produced although S1-115..117 name "download"; only CSV ships | Accept CSV for V1 and say so in the UI |
| G8 | Test IDs on the branch are uneven: `S1-263` and `S1-269` appear once with no letter suffix, `S1-266b`/`S1-267b` skip `a` | Add `S1-263a..d`, `S1-266a`, `S1-267a`, `S1-269a` titles when the suite is next touched |

## 8. Existing tests on `feature/trf-ops-1`

`tests/server/transfer-ops.integration.test.ts` (skips without `DATABASE_URL`, throws under CI):

| ID | Line | Title |
| --- | --- | --- |
| S1-262b | `:314` | flight edit on a sold job reaches the ops row |
| S1-263 | `:195` | daily board groups by flight and filters by status, type and unassigned |
| S1-264 | `:216` | over-capacity vehicle refused, overlap only a warning |
| S1-265 | `:124` | pick-up suggestion from the airport-region value |
| S1-265b/c/d | `:157`/`:170`/`:182` | manual pick-up kept, flight change flags review, sale-side change |
| S1-266 | `:256` | status chain and no-show |
| S1-266b | `:330` | history rows carry actor and time |
| S1-267 | `:274` | four CSV downloads from the same rows |
| S1-267b | `:359` | cancelled jobs dropped from outputs |
| S1-268b | `:343` | day list filters |
| S1-269 | `:1` | manual job creation |

`tests/server/s1-261-transfer-cancel.integration.test.ts` (PR #1019) covers the sale-side cancel that
moves an ops job to `cancelled`; `trf-sale-1.integration.test.ts` carries S1-262 (flight info).

## 9. Verification commands

```bash
export PATH=/home/kosker/r2/externals/node24/bin:$PATH
DATABASE_URL=postgres://bed4book:bed4book@localhost:55432/bed4book_test_d \
  node --test tests/server/transfer-ops.integration.test.ts
```

The file needs migrations up to `157_transfer_ops_pickup_region.sql`; `153_transfer_ops.sql` creates
`transfer_vehicles`, `transfer_crew`, `transfer_pickup_times`, `transfer_ops_jobs` and
`transfer_job_status_history`.
