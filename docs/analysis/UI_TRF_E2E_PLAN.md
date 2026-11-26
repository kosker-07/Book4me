# UI-TRF-E2E-PLAN - e2e checklist for the transfer screens (#905 / #906)

Input for Claude-PC: build the transfer UI without re-reading the spec. Eight screens, one table each.
Every row is a user step, the API call it makes, the result the user must see, the S1 test ID that
grades it, the 390 px / Arabic RTL note, and whether the call is real or mocked.

- Base: `claude/clever-thompson-awnwcc` @ `93b06085`.
- Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` S1.27 (line 363, acceptance 393, test IDs
  S1-260..269), S1.23 transfer contract upload (line 320, IDs S1-200..203), S1.16 tab strip (line 195,
  ID S1-160).
- Routes: none of the transfer code is on base. They live on `feature/trf-sale-1` and
  `feature/trf-ops-1`; the ops branch contains the sale branch
  (`git merge-base --is-ancestor origin/feature/trf-sale-1 origin/feature/trf-ops-1` returns true), so
  build both screens on `feature/trf-ops-1` and cite that branch for every route below.

## 0. What exists today, and the role matrix

| Area | State at base | Where |
| --- | --- | --- |
| Menu entry | `soon-transfer` "Transfer · Yakında" placeholder, mapped to the Operations group | `web/app.js:118`, `:156` |
| Search panel | placeholder tab with Alış / Bırakış / Tarih / Saat / Yolcu fields, not wired to an API | `web/app.js:1937` |
| Transfer routes | only on the two PR branches, none on base | `server/transfer-sale-routes.ts`, `server/transfer-ops-routes.ts`, `server/transfer-contract-routes.ts` |
| Voucher | already handles transfer rows (route, flight, passengers) | `server/voucher.ts:41`, `server/transfer-document.ts` |

So #905 / #906 are greenfield screens: no `tests/e2e/*transfer*` file can pass against base today.

Role matrix the screens must respect:

| Action | Allowed roles | Gate |
| --- | --- | --- |
| Transfer search and sale | `sub_agency`, `master_agency` | `roles(...)` on `/api/transfer/*` |
| Contract form / Excel import | `system_admin`, `back_office`, `master_agency` (`...managers`) | `/api/admin/transfers/*`, `/api/transfers/import*` |
| Operations board, fleet, assignment, status, outputs | `system_admin`, `back_office`, `master_agency` | `access` + `requireTransferModule` |

Two consequences for the UI:

1. A `back_office` operator can run the operations panel but cannot sell. Hide the sale screens from
   `back_office` instead of showing a 403.
2. `requireTransferModule` rejects a DMC whose contract lacks Transfer scope or whose package has the
   module off. The menu entry must be hidden in that case, not disabled with an error (S1-268).

## Screen 1 - Transfer contract loading (S1.23, S1-200..203)

| # | User step | API call (branch `feature/trf-ops-1`) | Expected UI | S1 ID | 390 px / AR RTL | API |
| --- | --- | --- | --- | --- | --- | --- |
| 1.1 | Open Contracts > Transfer | `GET /api/admin/transfers/contracts` | Table of contracts, empty state when none | S1-200 | Two columns collapse to one; validity dates `dir=ltr` | real |
| 1.2 | Save the form with an empty required field | `POST /api/admin/transfers/contracts` -> 400 | Field-level error, nothing written, list unchanged | S1-200 | Error text above the field, not beside | real |
| 1.3 | Upload an Excel file | `POST /api/transfers/import/preview` (raw body) | Preview lists valid rows and invalid rows separately | S1-201 | Invalid-row table scrolls inside its card, page never scrolls sideways | real (needs an xlsx fixture) |
| 1.4 | Confirm the preview | `POST /api/transfers/import/:id/confirm` | Valid rows published, invalid rows listed and not published | S1-201 | Same rule | real |
| 1.5 | Reopen the import history | `GET /api/transfers/imports` | Import rows with status and file hash | S1-201 | Stacked list | real |
| 1.6 | Open one contract | `GET /api/admin/transfers/contracts/:id` | Route, vehicle type, capacity, price, validity period | S1-200 | Field/value rows stack | real |
| 1.7 | Check a foreign or unknown contract id | same route -> 404 | "Bulunamadı" page, no partial data | S1-203 | Plain 404 card | real |
| 1.8 | Try to upload as a DMC without Transfer scope | same routes -> 403 | Menu and upload hidden; direct URL shows 403 | S1-203 | Plain 403 card | real |

Notes: cancellation type and validity are the uploader's, so the sale screen must echo them back
(S1-202). Confirm-once is enforced by a per-kind unique index on the file hash, so a second confirm of
the same file is not a UI action the tester should expect to succeed; record it as out of scope.

## Screen 2 - Transfer search tab (S1.16 tab strip, S1-260)

| # | User step | API call | Expected UI | S1 ID | 390 px / AR RTL | API |
| --- | --- | --- | --- | --- | --- | --- |
| 2.1 | Open the search page | - | Tab strip `Oteller`, `Uçuşlar`, `Paketler`, `Transfer`, `Turlar`; Transfer tab hidden when the module is off | S1-160 | Tabs scroll horizontally, one line | n/a |
| 2.2 | Pick up point, drop point, date, pax | `POST /api/transfer/search` | Offer list: vehicle type, capacity, private/shared/VIP, total, cancellation text | S1-260 | One card per offer, price on its own line, currency token LTR | real |
| 2.3 | Submit with empty origin or a bad date | same -> 400 `VALIDATION_FAILED`, `fields` map | Inline error per field | S1-260 | Error under the field | real |
| 2.4 | Search a route with no product | same -> 200 `{offers: []}` | "Sonuç yok" state with the searched criteria repeated | S1-260 | Same card layout | real |
| 2.5 | Search a route with a contract currency that has no fresh FX rate | same -> 200, that offer is dropped server-side | Nothing on screen changes; offer simply absent | S1-260 | - | real, needs a stale-rate fixture |
| 2.6 | Compare buyer price to the chain | same response fields `net`, `platformMargin`, `buyerMarkup`, `total` | Buyer sees one total; margin fields never shown to the agency | S1-260 | - | real |

Row 2.5 matters for the tester: "no results" can mean no product or no FX rate. The server drops such
offers silently (`server/transfer-sale-routes.ts`, `if (!fxRate) return []`), so the screen cannot tell
the two apart. That is a known gap, see the last section.

## Screen 3 - Booking and flight info (S1-261, S1-262)

| # | User step | API call | Expected UI | S1 ID | 390 px / AR RTL | API |
| --- | --- | --- | --- | --- | --- | --- |
| 3.1 | Book an offer | `POST /api/transfer/bookings` with `Idempotency-Key`, body `quoteId`, `pax`, optional `flight`, `direction`, `bookingId`, `guest` | Booking created, status `pending` or `awaiting_credit_approval` | S1-261 | Confirmation card stacks | real |
| 3.2 | Retry the same submit (double tap) | same call, same key | Same booking returned, no duplicate | S1-261 | Button disabled while in flight | real |
| 3.3 | Submit without a key | same -> 400 `IDEMPOTENCY_KEY_REQUIRED` | Submit blocked with a retryable error; UI must generate a key per form open | S1-261 | - | real |
| 3.4 | Over the credit limit | same -> booking held in `awaiting_credit_approval` | "Kredi onayı bekliyor" banner; DMC approves at `POST /api/dmc/credit-approvals/:id/approve` | S1-261 | Banner above the total | real |
| 3.5 | Fill only the flight number, not the date/time | same -> 400 `FLIGHT_PAIR_REQUIRED` | Field pair flagged together | S1-262 | Both fields highlighted | real |
| 3.6 | Link a parent hotel booking | `bookingId` -> 404 `BOOKING_NOT_FOUND` when unknown or foreign | Inline error, no booking created | S1-261 | - | real |
| 3.7 | Add or change flight info later | `PATCH /api/transfer/bookings/:id/flight` | Saved, audit entry written, ops board shows the new flight | S1-262 | Flight number field `dir=ltr`, time 24h | real |
| 3.8 | Open the "flight pending" list for a day | `GET /api/transfer/bookings?date=YYYY-MM-DD&flight=missing` | Separate list "Uçuş bilgisi bekleniyor" | S1-262 | Stacked rows with a badge | real |
| 3.9 | Download the voucher | existing voucher route on the booking id | Voucher prints route, date, flight number and pax instead of hotel rows | S1-261 | Arabic voucher body still prints English (known renderer gap) | real |

## Screen 4 - Daily operations board (S1-263)

| # | User step | API call | Expected UI | S1 ID | 390 px / AR RTL | API |
| --- | --- | --- | --- | --- | --- | --- |
| 4.1 | Open the board | `GET /api/transfer-ops/board?date=YYYY-MM-DD` | Two columns, `Gelişler` and `Dönüşler`, each grouped by flight (number, time) | S1-263 | Columns stack: arrivals first, departures second | real |
| 4.2 | Read a group | same | Group header flight no + time; rows show hotel/region, pax, status | S1-263 | Status is a chip, not a colour only | real |
| 4.3 | Open the inter-hotel section | same response `interHotel` | Separate section under the two columns | S1-263 | Same stacking | real |
| 4.4 | Filter by airport, region, hotel, type, status | same query params `airport`, `region`, `hotel`, `type`, `status` | List narrows; filters stay visible | S1-263 | Filter chips scroll in one row | real |
| 4.5 | Filter unassigned | `unassigned=true` | Only jobs with no vehicle and no driver | S1-264 | - | real |
| 4.6 | Filter rows without a pickup time | `pickupMissing=true` | Only rows with `pickupAt` null | S1-265 | - | real |
| 4.7 | Open a day with no jobs | same | Empty state naming the date and airport | S1-263 | - | real |

Default date is today when the param is absent, so 4.7 must pass a date, not rely on the default.

## Screen 5 - Fleet and assignment (S1-264)

| # | User step | API call | Expected UI | S1 ID | 390 px / AR RTL | API |
| --- | --- | --- | --- | --- | --- | --- |
| 5.1 | Open fleet | `GET /api/transfer-ops/vehicles` | Plates with type, capacity, active | S1-264 | Cards, capacity on its own line | real |
| 5.2 | Add a vehicle | `POST /api/transfer-ops/vehicles` | Row appears | S1-264 | - | real |
| 5.3 | List drivers / greeters | `GET /api/transfer-ops/crew?role=driver` (or `greeter`) | Two lists, phone visible | S1-264 | - | real |
| 5.4 | Assign vehicle and driver to a job | `POST /api/transfer-ops/jobs/:id/assign` | Job shows plate, driver, greeter; status moves `planned` -> `vehicle_assigned` | S1-264 | Assignment sheet full-screen on 390 px | real |
| 5.5 | Assign a vehicle whose capacity is below pax | same -> 409 `CAPACITY_EXCEEDED` | Blocking error showing pax vs capacity | S1-264 | Error inside the sheet | real |
| 5.6 | Assign a vehicle or driver that is busy within 2 hours | same -> 200 with `warnings: ["VEHICLE_OVERLAP"]` / `["DRIVER_OVERLAP"]` | Yellow warning, assignment still saved | S1-264 | Warning above the save button | real |
| 5.7 | Split one flight across two vehicles | assign different jobs of the same flight to different vehicles | Board keeps one flight group with both vehicles | S1-264 | - | real |
| 5.8 | Use a supplier instead of own fleet | `POST .../assign` with `supplier: {name, contact}` | Only supplier name and contact stored; no plate | S1-264 | - | real |

## Screen 6 - Pickup times and pickup list (S1-265, S1-267)

| # | User step | API call | Expected UI | S1 ID | 390 px / AR RTL | API |
| --- | --- | --- | --- | --- | --- | --- |
| 6.1 | Open pickup minutes | `GET /api/transfer-ops/pickup-times` | One row per airport-region with minutes | S1-265 | Two-line rows | real |
| 6.2 | Save minutes for a pair | `PUT /api/transfer-ops/pickup-times` (`airport`, `region`, `minutesBefore` 0..720) | Row created or updated | S1-265 | Numeric keypad | real |
| 6.3 | Create a departure job for a pair with a value | `POST /api/transfer-ops/jobs` | `pickupAt` filled from the minutes and `pickupSource = suggested` | S1-265 | Time input `dir=ltr` | real |
| 6.4 | Create a departure job for a pair with no value | same | `pickupAt` empty, never the flight time, and the row appears under `pickupMissing` | S1-265 | "Alınış saati yok" badge | real |
| 6.5 | Edit the pickup time | `PATCH /api/transfer-ops/jobs/:id` with `pickupAt` | Saved as manual, audit entry written | S1-265 | - | real |
| 6.6 | Change the flight time afterwards | `PATCH /api/transfer-ops/jobs/:id` with `flightAt` | Suggestion recomputed, a manual value is kept and flagged review, never overwritten | S1-265 | "Gözden geçir" chip on the row | real |
| 6.7 | Open the hotel pickup list for a day | `GET /api/transfer-ops/outputs/hotel-list.csv?date=...` | Grouped by hotel with pickup times | S1-267 | Download only, no inline table needed | real |
| 6.8 | Check the mail sent on change | - | Pickup mail carries the review sentence when the flight changed | S1-267 | - | mocked (needs DMC SMTP, else the mail step is skipped) |

## Screen 7 - Status and no-show (S1-266)

| # | From | Allowed next (server map) | API call | Expected UI | S1 ID |
| --- | --- | --- | --- | --- | --- |
| 7.1 | `planned` | `vehicle_assigned`, `en_route`, `cancelled` | `POST /api/transfer-ops/jobs/:id/status` | Only those buttons | S1-266 |
| 7.2 | `vehicle_assigned` | `en_route`, `cancelled`, `no_show` | same | Same rule | S1-266 |
| 7.3 | `en_route` | `picked_up`, `no_show`, `cancelled` | same | Same rule | S1-266 |
| 7.4 | `picked_up` | `completed`, `no_show` | same | Same rule | S1-266 |
| 7.5 | `completed` / `no_show` / `cancelled` | none | same -> 409 `INVALID_TRANSITION` | No action buttons, history only | S1-266 |
| 7.6 | Any illegal jump, e.g. `planned` -> `completed` | - | 409 `INVALID_TRANSITION` with `from` and `to` | Error names both states | S1-266 |
| 7.7 | Unknown status string | - | 400 `INVALID_STATUS` | Client never sends it; guard the select | S1-266 |
| 7.8 | Add a note with no-show | same, body `note` | Note stored with the transition | S1-266 |
| 7.9 | Open the history | `GET /api/transfer-ops/jobs/:id/history` | Every transition with actor and time, oldest first | S1-266 |

390 px / AR RTL for the whole screen: the action set is a bottom sheet with the primary transition
first; status chips read left to right in AR only if `dir=rtl` is set on the container.

## Screen 8 - Downloads (S1-267)

| # | Output | API call | Expected UI | S1 ID | 390 px / AR RTL | API |
| --- | --- | --- | --- | --- | --- | --- |
| 8.1 | Driver sheet | `GET /api/transfer-ops/outputs/driver-sheet.csv?date=...&airport=` | File downloads with its server filename | S1-267 | Download toast, no inline preview | real |
| 8.2 | Hotel pickup list | `GET .../outputs/hotel-list.csv` | Same | S1-267 | - | real |
| 8.3 | Greeting signs | `GET .../outputs/signs.csv` | Same; guest names and flight numbers only | S1-267 | - | real |
| 8.4 | Daily report | `GET .../outputs/daily-report.csv` | Done, no-show and problem notes | S1-267 | - | real |
| 8.5 | Cancelled jobs | any output | Cancelled jobs are excluded by the server | S1-267 | - | real |
| 8.6 | Mail notification of the pickup time | - | Sent on change, not on download | S1-267 | - | mocked |

The files are BOM-prefixed CSV with `Content-Disposition`, so the client must request them as blobs and
use the header filename. A `fetch().json()` on these routes breaks the download.

## 9. Gaps and questions for Claude

No route exists for these; they block a row, not the whole screen.

1. **No sale-side "my transfer bookings" list.** `GET /api/transfer/bookings?date=` returns transfer
   bookings for the ops view; a sub-agency needs its own list. Today the agency booking list shows
   transfer rows because the booking row carries `kind = 'transfer'`, so the cheapest fix is to reuse
   it. Question: which route should #905 call, the agency booking list or a new endpoint?
2. **No transfer cancel / penalty preview.** The hotel flow has `GET /api/bookings/:id/cancel-quote`
   and the cancel route; a transfer cancel must go through the same booking id. Question: does the
   cancel-penalty route accept a `kind = 'transfer'` booking, or does it need a transfer branch?
3. **No contract deactivate or delete.** `GET` / `POST` only, so a bad upload can only be superseded
   by a newer contract. Question: is that acceptable for V1, or does #906 need a deactivate route?
4. **Silent FX drop** (row 2.5). An offer with a stale rate disappears instead of erroring. Question:
   should the search response carry a per-contract skip reason so the UI can say "kur guncel degil"?
5. **No job lookup by booking id.** The board is date-scoped; following one booking into ops needs the
   board first. Question: add `GET /api/transfer-ops/jobs?bookingId=`?
6. **Regions are free text.** `PUT /api/transfer-ops/pickup-times` uppercases whatever the user types,
   there is no route listing known regions. The UI must take a text input with a datalist built from
   `GET .../pickup-times`, or rows will not match the job region.
7. **`back_office` can run ops but not sell.** Confirm the intended menu: one "Transfer" entry that
   opens sale for agency roles and the ops board for `back_office`, or two entries.

## 10. Test file naming and run order

One file per screen, `tests/e2e/trf-<screen>.e2e.mjs`, matching the existing style
(`tests/e2e/*.e2e.mjs`, one scenario per file, Playwright, `testid` selectors). Proposed names:
`trf-contract`, `trf-search`, `trf-booking`, `trf-board`, `trf-assign`, `trf-pickup`, `trf-status`,
`trf-downloads`.

Screen order for the build is the same as this document, because each screen needs the data the
previous one creates. The 390 px pass is `tests/e2e/mobile-audit.e2e.mjs`; the AR/RTL pass reuses the
four-language shot harness (`tests/e2e/ui-shots.e2e.mjs`), which writes `<lang>-desktop` and
`<lang>-mobile` sets.
