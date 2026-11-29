# HOTEL_INV_CHECK - stop-sale, release days, min stay, SPO: spec vs code

Base: `claude/clever-thompson-awnwcc` @ `93b06085` (2026-11-26). Task #965, M2 hotel flow.
Analysis only - no code and no spec file changed.

Purpose: #960 (PR #964, PILOT-CONTRACT) told the owner that (a) SPO is never read by pricing,
(b) there is no date-range stop-sale, (c) `release_days` is stored but not enforced in search.
Claude asked for each claim to be confirmed or corrected against code, and for the answer to one
question: `stayRestriction()` exists and checks release - **where is it applied, and where is it not?**

Short answer: (c) is **wrong** - `stayRestriction()` runs on search, quote and booking, and the
search side is tested (`X11` in `occupancy-booking.integration.test.ts`). (a) and (b) are
**confirmed**. The real gaps are narrower and different from what #960 said: only the arrival night's
`min_stay` / `release_days` is read, search drops a restricted offer with no reason code, and the
quote/booking 409 reasons `MIN_STAY` / `RELEASE_PASSED` are never asserted.

## 0. Rule x stage table

Spec column: `S1.3@63` = `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` line 63 (My Products
bullet); `S1.24` = search-rules clause starting at line 330, ids at 339; `AM@27` / `AM@117` =
`docs/Cloude_Book4me_Arama_Motoru_Teknik_Sartname.md` lines 27 and 117.

| # | Rule | Spec | Search | Quote | Book | Code | Test at base | Gap |
|---|---|---|---|---|---|---|---|---|
| 1 | Allotment per night (`allotment - reserved >= rooms`) | AM@27, S1.3@63 | enforced in SQL filter | enforced again | atomic decrement, 409 `ALLOTMENT_UNAVAILABLE` | `app.ts:283` (filter), `:690-693` (`UPDATE ... RETURNING`, `rowCount !== 1`) | `hotel-inventory-verification` T05/T06/T07, `booking.integration`, `cross-dmc-concurrency` | no |
| 2 | Min stay, arrival night | no behaviour rule; data model `022:4`, `:8` | offer dropped silently | 409 `STAY_RESTRICTED` / `MIN_STAY` | 409 same | `stayRestriction` `app.ts:321-327` (`:323`), called at `:484` (search), `:735` (quote/draft reprice), `:695` (booking) | search: `X11` `:76-82`; 409 reason: **none** | partial - reason asserts |
| 3 | Max stay, contract `max_stay_nights` else 21 | S1.24 (S1-213, ids @339) | offer dropped | 409 | 409 | default `app.ts:319`, override `:642-646`, check `:324` | `X13` `:84-121` (search `:99-105`, booking `:119-120`) | no |
| 4 | Release days, arrival night | no behaviour rule; data model `022:4`, `:9` | offer dropped silently, **no reason in response** | 409 `RELEASE_PASSED` | 409 same | `app.ts:325` via `:484` / `:735` / `:695` | search: `X11` `:81`; booking reason: **none** | partial - reason + UX |
| 5 | `min_stay` / `release_days` on night 2..n | `022:4` declares arrival-only | ignored | ignored | ignored | reads `nights[0]` / `rows[0]` only (`:484`, `:735`, `:695`) | none | **yes - data model invites it** |
| 6 | Stop-sale, whole rate plan | S1.3@63 | filter `rp.active` | 409 (plan invisible) | 409 | `app.ts:274` (search), `:617` (quote load), toggle `admin-routes.ts:301-320`, audit action `:319` | T08 `:374-392` (booking side), `audit-coverage:151` | no |
| 7 | Stop-sale, **date range** | S1.3@63 ("stop-sale durumlari") | absent | absent | absent | no column: `inventory_daily` = `001:59-67` + `022:7-9` only; no route | none | **yes - feature** |
| 8 | SPO / EB price effect | S1.3@63 | absent | absent | absent | table + CRUD only: `085_special_offers.sql`, `admin-routes.ts:334-435`; **0 reads** in `app.ts`, `quotes.ts`, `pricing.ts`, `occupancy-pricing.ts` | `special-offers.integration.test.ts` = CRUD only | **yes - see section 4 (branch `feature/spo-price`)** |
| 9 | SPO on voucher / proforma | - | n/a | n/a | n/a | `special_offer` appears only in `admin-routes.ts` + its migration; no document template reads it | none | **yes, after #803** |
| 10 | Occupancy price for the requested occupancy | S1.24 (S1-214) | dropped (`roomNets` null) | 409 `OCCUPANCY_NOT_PRICED` | 409 same | `app.ts:676-680`, `:489` | `occupancy-pricing`, `occupancy-booking` | no |
| 11 | Max stay on the draft / credit path | S1.24 (S1-213) | ok (contract override passed, `:484`) | **21 always** - override dropped at `:735` | ok (`sale.maxStayNights`, `:695`) | `stayRestriction(...)` default param `:322`; `:731-735` passes no override | `X13` covers direct booking only | **yes - defect, see section 8** |

Row 3 vs row 2: max stay works because the contract value is a single number; min stay and release
are read from a per-night column but only the arrival row is consulted. That asymmetry is the whole
finding.

## 1. Where `stayRestriction()` is applied (the answer to the question)

Definition `app.ts:321-327`:

```
nights = daysBetween(checkIn, checkOut)
if (arrival.min && nights < arrival.min) -> "MIN_STAY"                          (:323)
if (nights > maxStayNights) -> "MAX_STAY"                                      (:324)
if (arrival.rel != null && daysBetween(today, checkIn) < arrival.rel)
                                               -> "RELEASE_PASSED"             (:325)
```

Three call sites, all reading the **arrival** row:

| Stage | Call | Row passed | Effect |
|---|---|---|---|
| Search | `app.ts:484` inside the offer pipeline | `r.nights[0]` from `json_agg(... ORDER BY d.stay_date)` (`:269`) | offer filtered out of the candidate set; the response is `{ results, pagination }` (`:570`) with no reason field, so the panel shows fewer or zero offers and cannot say why |
| Quote / draft reprice | `app.ts:735` in `currentTotalMinor` | `rows[0]` of `SELECT ... WHERE stay_date >= $2 AND < $3 ORDER BY stay_date` (`:731`) | throws 409 `STAY_RESTRICTED` with `{ reason }` |
| Booking | `app.ts:695` in `reserveNights` | `updated.rows[0]`, first night of the loop | throws 409 `STAY_RESTRICTED` after the allotment `UPDATE` in the same transaction, so it rolls back |

Booking paths that reach it: direct booking `:855`, draft / awaiting-credit branch `:856` (compares
`currentTotalMinor` to the quoted total), credit approve `:914`, back-office approve `:965`.

Not applied: anywhere that reads inventory without those three functions - e.g. the admin calendar
(`admin-routes.ts:465-533`) accepts any date range and never reports that the resulting nights are
unsellable inside the release window.

## 2. Corrections to #960 / PR #964

- "release_days stored but not enforced in search" - **wrong**. It is enforced at search, quote and
  booking, and the search side is asserted by `X11` (`occupancy-booking.integration.test.ts:81`
  sets `release_days = 365` and expects 0 offers). Correct statement: release is enforced **from the
  arrival night only**, search hides the offer without a reason code, and the booking-side
  `RELEASE_PASSED` reason is untested. PR #964 needs this line changed before it is used as the
  product brief. My own first draft of the table above also said "min stay: no test" - `X11:78-79`
  covers 2 nights < min stay 3 and 3 nights selling, so the gap is the 409 reason, not the search.
- "no date-range stop-sale" - **confirmed**. `inventory_daily` has `price`, `allotment`, `reserved`,
  `occupancy_prices`, `min_stay`, `release_days` and no stop flag (`001:59-67`, `022:7-9`). The only
  stop-sale is `rate_plans.active`, which closes every date of the plan.
- "SPO never read by pricing" - **confirmed at base**. `git grep special_offer -- server/` returns
  only `admin-routes.ts` and `085_special_offers.sql`.

## 3. Per-night values (row 5)

`022:4` states the design: "min_stay applies to the arrival night; release_days = days before arrival
after which the night is closed". The importer, however, writes these **per night** -
`contract-import-routes.ts:124-127` inserts arrays `m` and `rl` for every date of the contract, and
`ON CONFLICT ... DO UPDATE` overwrites them per night. A contract file that says "Saturday: 3 nights"
lands in the database and then has no effect, because night 2..n values are never read.

Two options for the product task, both cheap:
1. enforce per-night (`nightNets`-style loop over `rows` instead of `rows[0]`), or
2. reject/ignore non-arrival values at import so the data cannot claim what the engine ignores.

Do not do both blindly: option 1 changes search results for existing contracts.

## 4. SPO - what branch `feature/spo-price` (#803, Jarvis-L2) changes

Diff file list only (not my branch, not merged): `server/special-offer-pricing.ts` (new, 60 lines),
`server/app.ts` (+107/-26), `server/pricing.ts`, `server/quotes.ts`,
`server/migrations/139_special_offer_price_snapshot.sql` (`booking_price_snapshots.special_offer_id`,
`special_offer_pct`), `tests/server/special-offer-pricing.test.ts`,
`tests/server/spo-booking.integration.test.ts`, mutations M227/M228.

What it covers if merged: eligible offer selection (`active`, sale window on the booking date, room
targeting, `min_nights`, stay window), best-percent-wins with a deterministic tie-break, discount
applied to the net before markup and platform fee, same function used by search, quote and book, and
the offer id + pct frozen into the snapshot.

Still missing after #803 merges (each is a separate small task):
1. **Document surface.** Voucher and proforma read the snapshot total; no template prints the SPO
   line, so the guest sees a lower price with no explanation. The snapshot has `special_offer_pct`,
   so this is presentation only (`server/documents-i18n.ts` key + PDF row).
2. **`min_nights` counts the whole stay**, not the nights inside `stay_from..stay_to`
   (`bestOffer`: `nights.length < o.minNights`). A 7-night stay with a 5-night offer window still
   satisfies `min_nights = 7`.
3. **No SPO on the non-hotel inventory** (transfer/tour) - out of scope for V1, listed so nobody
   assumes parity.
4. **No reporting**: DMC margin / lost-margin report still prices at net, so an SPO booking shows the
   discount nowhere in the margin view.

## 5. What the existing tests really assert

- `hotel-inventory-verification.integration.test.ts` **T08** (`:374-392`): stop-sale = deactivate the
  rate plan, then a booking from a quote issued before the sale-stop is refused (`status !== 201`).
  It asserts the **booking** side only; nothing asserts that the hotel disappears from **search**.
- Same file **T11** (`:457-486`) is titled "cancellation and release" but its release is *stock
  release on cancel*, not `release_days`. Anyone reading T11 as coverage for row 4 is wrong; worth a
  rename later (`release` -> `stock release`).
- Same file **T14** (`:573-600`): the 60-night search expects `status 200`. With the 21-night default,
  that request answers 200 with **zero offers** by design - the assertion is about request validity,
  not availability. Expect 200 + 0 results, not 400.
- `occupancy-booking.integration.test.ts` **X11** (`:76-82`) is the real stay-restriction test: 2
  nights against `min_stay = 3` answers 0 offers, 3 nights answers 1, and `release_days = 365` closes
  the offer. It sets both columns on **every** night, so it cannot tell arrival-only from per-night.
- Same file **X13** (`:84-121`) seeds `min_stay = 3, release_days = 1` (`:89`) and asserts the
  21-night default and the 28-night contract override (`:99-105`), plus the booking-side `MAX_STAY`
  (`:119-120`). The `MIN_STAY` and `RELEASE_PASSED` reason strings are never asserted anywhere:
  deleting the `min` or `rel` branch breaks X11, so search behaviour is protected, but the 409
  reasons on the quote/booking path are not.
- `special-offers.integration.test.ts` covers CRUD and validation, not pricing.

So row 5 has no test at all, rows 2 and 4 have no quote/booking reason test, row 6 has no
**search-side** test, and rows 7-9 are unbuilt rather than untested.

## 6. Proposed test IDs (names only; no spec edits)

| ID | Test | Covers row | Status |
|---|---|---|---|
| HINV-MIN-1 | arrival `min_stay` 3: 2-night search 0 offers, 3-night search 1 offer | 2 | EXISTS - `X11:78-79` |
| HINV-MIN-2 | quote/booking for a stay below arrival `min_stay` answers 409 `STAY_RESTRICTED`, `reason = MIN_STAY` | 2 | NEW |
| HINV-REL-1 | `release_days = 365`, arrival in 3 days: search returns 0 offers | 4 | EXISTS - `X11:81` |
| HINV-REL-2 | booking the same stay answers 409, `reason = RELEASE_PASSED` | 4 | NEW |
| HINV-REL-3 | `release_days = 0` still sells a same-day arrival | 4 | NEW (edge) |
| HINV-NIGHT-1 | characterisation: `min_stay` set on night 3 only does not block a 2-night stay today (locks the current behaviour until the product decision) | 5 | NEW |
| HINV-STOP-1 | plan stop-sale removes the hotel from search, not only from booking | 6 | NEW |
| HINV-STOP-2 | after implementation: stop-sale on 12-14 Dec blocks only those nights | 7 | NEW (after feature) |
| HINV-MAX-1 | 22-night booking **with credit approval** under a 28-night contract is accepted (today the reprice at `:735` answers 409 `MAX_STAY`) | 11 | NEW (fails today) |
| HINV-SPO-1 | with an active SPO, search price equals booked price and the snapshot records `special_offer_id` / `pct` (guard for #803) | 8 | NEW (after #803) |
| HINV-SPO-2 | after #803: voucher PDF prints the SPO line (pct + label from `documents-i18n`) | 9 | NEW (after #803) |

## 7. Notes for the product task

- Cheapest useful order: HINV-MIN-2 and HINV-REL-2 first (test-only, no behaviour change - the search
  side already exists as X11), then the search response reason code (small server change, unblocks
  pilot support "0 results" tickets), then date-range stop-sale (schema + filter + audit), then the
  two SPO follow-ups after #803.
- Date-range stop-sale can be modelled per night on `inventory_daily` (`stop_sale boolean`) so the
  existing `HAVING count(*) = nights` guarantee keeps working; a separate table would need a join in
  `LOAD_CANDIDATES_SQL` and would break that count.
- Interim workaround for the pilot, no code: set `allotment = 0` on the closed nights. The search
  filter `d.allotment - d.reserved >= $4` (`app.ts:283`) then removes the offer, and a missing
  `inventory_daily` row has the same effect via `HAVING count(*) = $5`.
- Do not use `rate_plans.active` for a two-night closure: it kills the plan for the whole season and
  the audit entry (`rate_plan.stop_sale`) will tell the wrong story.

## 8. Defect found on the way: contract max-stay is dropped on the credit-approval path

Not in #960, found while mapping the call sites. Server code, so this is a report, not a fix from
this lane.

`stayRestriction(arrival, checkIn, checkOut, maxStayNights = DEFAULT_MAX_STAY_NIGHTS)` (`:321-327`)
takes the contract override as its fourth argument. Three call sites:

- search `:484` passes `r.contract_max_stay_nights` - override honoured;
- booking `:695` passes `sale.maxStayNights` - override honoured (`null` falls back to 21 at `:325`);
- draft / awaiting-credit reprice `:735` passes **nothing** - `DEFAULT_MAX_STAY_NIGHTS = 21` applies.

Consequence: a contract with `max_stay_nights = 28` quotes a 28-night stay in search, and a direct
booking of 28 nights succeeds, but the same booking routed through credit approval (over the credit
limit, `:856` compares `currentTotalMinor` to the quoted total) answers
`409 STAY_RESTRICTED { reason: "MAX_STAY" }`. The customer sees "maximum stay exceeded" on a stay the
engine just sold them.

Fix is one argument: `stayRestriction(rows[0], checkIn, checkOut, sale.maxStayNights)` at `:735`.
`sale` is already a parameter of `currentTotalMinor` and already carries `maxStayNights` (`:596`,
`:631`), so no plumbing is needed.

Why no test caught it: `X13` books the 28-night stay directly (`:113-118`), never through the draft
branch, and no test combines a max-stay override with a credit-limit breach. HINV-MAX-1 in section 6
is the missing case; it fails at `93b06085`.
