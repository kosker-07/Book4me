# TOUR-MINPAX-CASES — S1-307 below-minimum departure cancel

Task #1476 (this lane, docs-only). Supports **JARVIS-G #1470 TOUR-MINPAX-1**; this PR carries no
code, no test and no spec text. Measured 2026-11-28 17:05-17:12 UTC.

**Extends:** task **#1492** (same lane, docs-only) adds the two cases the #1484 review asked for
(**S1-307f** a cancelled departure must not be sellable, **S1-307g** the fee must not stack), the
cancel-vs-booking race, and the four-language below-minimum notice with sold / minimum / percent.
This PR carries no code, no test and no spec text either. Re-measured 2026-11-28 18:30-18:40 UTC
on `feature/tour-minpax-1` @`d181c1a1`.

| Item | Value |
| --- | --- |
| Spec | S1.29 §3.3 — `docs/spec-atlas-export` @`708b8202`, `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:449-453`; rule at **452** |
| Test ID | **S1-307** — same file, ID list at line **470** ("en az kişi altı kalkış iptali e-posta ve yükleyen koşuluyla ücret") |
| Measured on | `feature/tour-1` @`7467fffd` (PR #1221), `feature/tour-ops-2` @`8181a91b` (PR #1273) |
| Base | `1e7b75b4` (`claude/clever-thompson-awnwcc`) |
| Measured on (2) | `feature/tour-minpax-1` @`d181c1a1` (PR #1484, REJECTED at 17:59Z): five red specs `S1-307a..e` (`tests/server/s1-307-tour-below-min.integration.test.ts:134/155/166/178/193`). The review asks for S1-307f/g, a race fix and mutant M395 |
| Out of scope | `server/`, `web/`, spec file, `docs/CODEMAP.md` |

Tour code is on **no** base commit: `git ls-tree -r origin/<base> server | grep -c tour` is 0, so every
anchor below is qualified with its branch. Verdict key: **PASS-READY** = route, behaviour and an
ID-tagged test exist; **PARTIAL** = route exists, one leg missing; **BLOCKED-NOT-BUILT** = no route.

## 1. What the spec asks

Line 452 (verbatim):

> En az kişi sayısına ulaşmayan kalkış için operasyon "iptal et" veya "birleştir" kararı verir. İptalde
> acenteye ve otele e-posta gider; ücret etkisi yükleyenin koşuluna göredir.

Three obligations follow, and each needs a different subsystem:

1. **Decide** on a departure whose active pax is below the tour minimum (`tours.min_pax`).
2. **Cancel** it: every live tour booking on that departure, seats released, status terminal, audited.
3. **Notify** the agency and the hotel by e-mail, and apply the **uploader's** fee condition.

"Birleştir" (merge) is a separate task (#1471, TOUR-MERGE-1) and is not covered here.

## 2. State 2026-11-28

| Fact | Anchor | Note |
| --- | --- | --- |
| `tours.min_pax int NOT NULL DEFAULT 1 CHECK (min_pax >= 1)` | `164_tour_products.sql:22` | departure-level minimum per §1 of S1.29 |
| `tours.max_pax int DEFAULT 50` with `CHECK (max_pax >= min_pax)` | `164_tour_products.sql:23` | |
| `tour_departures(capacity, booked, sale_open)` | `165_tour_sale.sql:31-42` | `UNIQUE (tour_id, depart_date)`, `CHECK (booked <= capacity)` |
| `tour_bookings.cancellation_terms jsonb` | `165_tour_sale.sql:68` | uploader terms snapshotted at sale time |
| `tour_bookings.pax_adult/child/infant`, `parent_booking_id` | `165_tour_sale.sql:44-57` | pax drives the seat count |
| Ops status chain | `tour-ops.ts:15-22` | `planned → guide_assigned → started → completed`; `no_show`, `cancelled` terminal. **No `started → cancelled` edge** |
| Ops route set (5) | `tour-ops-routes.ts:41,56,66,79,87` | board, assign, status, history, pickup-notice |
| Ops access | `tour-ops-routes.ts:18` | `system_admin`, `back_office`, `master_agency`; `sub_agency` never |
| Buyer cancel (one booking) | `tour-sale-routes.ts:110` (sub_agency, `:17`) | per-booking, not per-departure |
| Fee rule | `tour-sale.ts:168-172` | sort terms by `days_before` asc, first term with `daysLeft <= days_before` wins, else **0 %** |
| Cancel body | `tour-sale.ts:249-276` | statuses `pending`, `approved`, `awaiting_credit_approval` (`:257`); fee = `round(totalMinor * pct / 100)`, currency exponent from `CURRENCIES` (`:260`) |
| Seat helpers | `tour-sale.ts:190-201` | hold is conditional (`booked + n <= capacity`); release is `greatest(booked - n, 0)` |
| Sale-window toggle | `tour-sale.ts:211` `setSaleOpen`: departure id → `tour_departures.sale_open` (`:216`), otherwise `tours.sale_open` (`:220`); route `tour-sale-routes.ts:146` | search requires **both** flags (`tour-sale.ts:129`); not the below-min canceller |
| Mail queue | `tour-ops.ts:298-322` (`queuePickupNotice`) | `enqueueMail` + `tenantOf`, key `tour-pickup:<dep>:<to>` |
| Mail policy | `mail/templates.ts:5-11` | `FORBIDDEN_KEY` rejects any data key matching net, margin, markup, fee, platform, supplier, dmc, cost, commission |
| Supplier address | `174_tour_ops_2.sql:35-42` `tour_supplier_contacts(owner_agency_id, name, email)` | the only tour-side address store |
| Hotel address | — | **`hotels` has no e-mail column** (`001_initial.sql:22-35`); `agencies` has none either (`001:3-9`); the only addresses are `users.email` (`001:14`), `bookings.guest_email` (`001:96`), `dmc_onboarding.admin_email` (`076:10`) and `tour_supplier_contacts.email` (`174:39`) |

Now on `feature/tour-minpax-1` @`d181c1a1` - the numbers in #1470's map drifted, these are re-read:
`tours.below_min_fee_percent` (`194_tour_below_min.sql:5-7`, the file is not `194_tour_minpax.sql`),
`POST /api/tour-ops/departures/:id/cancel-below-min` (`tour-ops-routes.ts:80`), `cancelBelowMin`
(`tour-ops.ts:227`), five red specs `S1-307a..e`
(`tests/server/s1-307-tour-below-min.integration.test.ts:134/155/166/178/193`). There is no mutant file
for this flow yet: M361 in #1470's map does not exist on the branch, and M395 is the id the #1484
review reserved for the f-case fix.

| Sale path ignores `ops_status` | `tour-sale.ts:129`, `:190-195` | 0 hits for `ops_status` in `tour-sale.ts` at `d181c1a1`, so a cancelled departure is still offered and still holds seats |
| Below-min cancel is priced twice | `tour-ops.ts:235` (application) vs `165_tour_sale.sql:135-176` (ledger trigger) | the response says the below-min percent, the ledger charges the snapshotted terms (F7) |

## 3. Worked cases

Common fixture: tour `ANT-CITY` in `Antalya`, `min_pax = 6`, `max_pax = 20`, `capacity = 20`,
`tour_cancellation_terms = [(2, 50), (7, 20)]`, adult price 120.00 EUR, depart 2026-12-12 (7 days out).
`P1` = booking of 4 adults (480.00 EUR), `P2` = booking of 4 adults (480.00 EUR).

| ID | Given | Action | Expected under S1-307 | Today | Test to add |
| --- | --- | --- | --- | --- | --- |
| C01 | `booked = 8`, then `P1` cancels → `booked = 4 < 6` | DMC calls cancel-below-min | All live tour bookings on the departure → `cancelled`; `booked = 0`; `ops_status = cancelled`; history row + audit `tour_ops.below_min.cancelled` with pax and fee; mail queued to agency and hotel | BLOCKED — no route. `changeStatus` (`tour-ops.ts:202`) can set `cancelled` from `planned`/`guide_assigned`, but it cancels no booking, releases no seat and posts no fee (manual, partial) | S1-307a |
| C02 | `booked = 6` (exactly at minimum) | same | `409 BELOW_MIN_NOT_MET`; no booking, seat, status, audit or mail change | BLOCKED | S1-307b |
| C03 | `booked = 7` (above minimum) | same | `409 BELOW_MIN_NOT_MET` | BLOCKED | S1-307b |
| C04 | `ops_status = started`, `booked = 3` | same | `409` and nothing written: the chain has no `started → cancelled` edge (`tour-ops.ts:15-22`); a running departure is closed by the guide, not cancelled in bulk | BLOCKED; today the status route answers `409 INVALID_TRANSITION` (`:209-210`) | s1-307c |
| C05 | `ops_status` is `completed`, `no_show` or `cancelled` | same | `409`; a second call after a successful cancel is `409`, i.e. idempotent by state, not silently 200 | BLOCKED | s1-307c |
| C06 | Departure belongs to another DMC | same with that id | `404`, never `403` (same rule as S1-302, `tour-ops.ts:204` `departureOr404`) | BLOCKED | s1-307d |
| C07 | Caller is `sub_agency` | same | `403 FORBIDDEN` — selling is the sub-agency's area, departing is the DMC's (`tour-ops-routes.ts:18`) | BLOCKED | proposed f |
| C08 | `below_min_fee_percent = 0` (the planned default) or no term covers `daysLeft` | same | Bookings cancelled, seats released, mail sent, **no** ledger penalty row; response carries `feePercent: 0` | BLOCKED | proposed h |
| C09 | `below_min_fee_percent = 30` | same | Penalty per booking = `round(totalMinor * 30 / 100)` and posted once: EUR 480.00 → **144.00**; the same numbers in a 0-digit currency (48 000 → 14 400) and a 3-digit currency (480.000 → 144.000) | BLOCKED | s1-307e |
| C10 | Departure also holds a `cancelled` and a `rejected` tour booking | same | Only live pax counts: `pending`, `approved`, `awaiting_credit_approval` (`tour-sale.ts:257`). Counting cancelled rows would keep the departure permanently below minimum, and re-cancelling a cancelled row answers `409` | BLOCKED | proposed g |
| C11 | After C01 | Operator re-opens sale (`PATCH /api/admin/tours/:id/sale`) and a party of 6 books | `booked` returns to 0 on cancel, so the new hold succeeds; `booked <= capacity` holds | BLOCKED (release helper exists, `tour-sale.ts:197`) | proposed g |
| C12 | Same departure, cancel called twice within a minute | second call | No second mail batch: one row per recipient, idempotency key `tour-below-min:<dep>:<recipient>` (the pickup-notice pattern, `tour-ops.ts:314-319`) | BLOCKED | proposed j |
| C13 | No `tour_supplier_contacts` row for the owner agency (no hotel/supplier address) | same | Cancel **proceeds**; the hotel leg is recorded as skipped (`hotelMail: "no-address"`) in the audit row instead of failing the whole operation | BLOCKED — and the address itself does not exist today, see F2 | proposed i |
| C14 | Tour booking attached to a hotel booking (`parent_booking_id`) | same | Only the **tour** booking is cancelled; the hotel booking, its ledger row and its voucher stay untouched | BLOCKED | proposed i |
| C15 | `P2` is `awaiting_credit_approval` (no ledger revenue yet) | same | Booking cancelled, no penalty row (nothing was posted), no reversal; an `approved` booking with revenue gets the penalty row only | BLOCKED; the buyer cancel path already behaves this way for one booking (`tour-sale.ts:249-276`) | proposed h |

| C16 | A departure was cancelled below minimum: `ops_status = cancelled`, `sale_open` still true, `booked = 0` | Search 2026-12-12 with party 6 | The cancelled departure is not offered at all (S1-307f) | **FAIL** - `searchTours` filters `d.sale_open` (`tour-sale.ts:129`) but never `d.ops_status` (0 hits in `tour-sale.ts`), and `cancelBelowMin` leaves `sale_open` true (`tour-ops.ts:241-242`), so the cancelled departure is still offered | S1-307f |
| C17 | Quote taken before the cancel, still unexpired | `POST /api/tour/bookings` with the same facts and a fresh idempotency key | `409 DEPARTURE_CANCELLED`; no booking row, no seat held, no ledger entry | **FAIL** - `bookTour` revalidates through `searchTours` (`tour-sale.ts:316`) and then `holdTourSeats` checks only `sale_open` and capacity (`:190-195`), so the booking is created (201) | S1-307f |
| C18 | The departure is cancelled between the revalidate and the seat UPDATE | same booking | `409 DEPARTURE_CANCELLED`, never `TOUR_SOLD_OUT` | **FAIL** - the seat UPDATE returns 0 rows for a full *and* for a closed departure (`:192-195`), so the caller cannot tell the two apart | S1-307f (R3) |
| C19 | Terms `[(2, 50), (7, 20)]`, `below_min_fee_percent = 10`, departure 1 day out (`daysLeft <= 2`), one live booking 480.00 EUR, `booked = 4 < 6` | Cancel below minimum | API `feePercent: 10` and `fee: 48.00`; audit `booking.cancelled` carries `feePercent: 10`; exactly one ledger `booking_cancel_penalty` of 48.00; the 50 % term does not apply | **PARTIAL-FAIL** - the API and the audit are 10 % (`tour-ops.ts:235`, `tour-sale.ts:266-267`), but the ledger trigger posts from the snapshotted terms (`165_tour_sale.sql:135-149`, `:154-177`) -> 50 % / 240.00, so one cancellation applies two rules | S1-307g |
| C20 | C19 already posted a `booking_cancel_penalty`; a retry arrives | same call | One penalty row, no second charge; the retry answers 409 because the bookings are no longer cancellable | behaviour right by construction (`165_tour_sale.sql:160-162` one-penalty guard, `tour-sale.ts:262-263` status guard) but no ID-tagged test | S1-307g |
| C21 | Quote taken before the cancel, no booking yet | Quote refresh / re-price | `409 DEPARTURE_CANCELLED` | **FAIL** - with only the search filter added, `revalidateTourOffer` answers `TOUR_NOT_AVAILABLE` (`tour-sale.ts:181`); the availability read must surface the cancelled state so the quote path can answer the required code | S1-307f |

Result: 0 PASS-READY, 1 PARTIAL (C01 through the manual status route), 1 PARTIAL-FAIL (C19: the API fee is right, the ledger penalty is not), 19 BLOCKED-NOT-BUILT.

### 3.1 Race: a booking arriving while operations cancel (review item 2)

Current order in `cancelBelowMin` (`tour-ops.ts:227-243`): read the departure (`departureOr404`, `:230`,
`pax` included), check `ops_status`, read `min_pax` and `below_min_fee_percent`, compare `pax < minPax`
(`:236-237`), read the recipients (`:240`), **then** claim (`UPDATE tour_departures SET ops_status = 'cancelled' ...`, `:241-242`).
The pax number is therefore stale by the time of the claim, and the claim is not the first write. The
fix is to claim first (the UPDATE takes the departure row lock) and count live pax after it, inside
the same transaction; a count at or above the minimum answers `409 BELOW_MIN_NOT_MET` and the rollback
undoes the claim.

| ID | Order | Sequence | Expected | Why |
| --- | --- | --- | --- | --- |
| R1 | Booking first, cancel after | booking commits (seats held) -> cancel reads pax | If the new pax reaches `minPax`: `409 BELOW_MIN_NOT_MET`, claim rolled back, departure stays `planned`, booking stays live, no mail, no fee | The minimum is now met, so §3.3 gives nothing to cancel |
| R2 | Cancel first, booking after | cancel commits (`ops_status = cancelled`) -> booking revalidates | `409 DEPARTURE_CANCELLED`, no booking row, no seat, no ledger | S1-307f |
| R3 | Overlap, booking reaches the seat UPDATE while the claim is uncommitted | cancel holds the departure row lock -> `holdTourSeats` waits -> cancel commits | The seat UPDATE re-checks the new row version, sees `ops_status = cancelled`, matches 0 rows -> `409 DEPARTURE_CANCELLED` | Needs `AND ops_status <> 'cancelled'` in the seat UPDATE (`tour-sale.ts:192`); capacity alone cannot tell cancelled from full |
| R4 | Overlap, cancel starts after the booking's seat UPDATE | booking holds the row lock -> claim waits -> booking commits | Claim proceeds; the pax count inside the transaction sees the new booking; if `pax >= minPax` -> `409 BELOW_MIN_NOT_MET` and the rollback undoes the claim | Claim-first makes the visibility deterministic: under READ COMMITTED each statement sees what committed before it started |
| R5 | Two operators cancel at once | both pass the status read -> the first claim wins | The second claim matches 0 rows -> `409 CONCURRENT_UPDATE`, nothing cancelled by the loser | Existing behaviour (`tour-ops.ts:243`) |

Also move the recipient read (`belowMinRecipients`, `:240`) after a successful claim: a rolled-back
claim must not have built a mail list, and the addresses must match the bookings that are live at claim
time. Transaction order then is: claim -> count pax (409 + rollback if the minimum is met) -> read live
bookings -> cancel each with the fee -> history + audit -> enqueue mail.

R1 is C02 with a concurrent insert instead of a pre-existing pax count; R3 is C18 from the seat side.
Both need the same two guards, so one test file can cover all three paths.

## 4. Findings that change the cases

**F1 — `min_pax` is used as a per-booking party floor, not a departure minimum.** The search filter is
`AND $2 BETWEEN t.min_pax AND t.max_pax` (`tour-sale.ts:130`) where `$2` is the party size, and test
S1-303k pins that behaviour ("a party outside the tour's min and max pax is neither offered nor
booked"). Consequence for S1-307: a below-minimum departure can **never** be produced by sales, because
the first booking alone already reaches `min_pax`. It can only arise **after a cancellation releases
seats** (C01), which is exactly the flow the spec describes — but it also means a family of two cannot
buy a seat on a 6-person tour, which contradicts §1 (min_pax is described there as the per-departure
minimum). Two options, both need the owner's call:
- (a) keep the field and rename it (`party_min_pax`), and give the departure minimum its own column;
- (b) drop the lower bound from the search (`1..max_pax`) and let `min_pax` mean only "the departure
  runs if at least N seats are sold". This changes S1-303k, so it must not be done by a worker.

**F2 — there is no hotel e-mail address in the data model.** S1-307 says the e-mail goes to the agency
*and the hotel*, but `hotels` has no e-mail column (`001_initial.sql:22-35`), `agencies` has none
either, and no migration adds a hotel contact table: the only e-mail columns at base are
`users.email` (`001:14`), `bookings.guest_email` (`001:96`) and `dmc_onboarding.admin_email`
(`076:10`), plus `tour_supplier_contacts.email` on `174:39`. The closest address for the hotel leg is
`tour_supplier_contacts.email` (owner agency's tour supplier contacts, `174:35-42`), which is what
`mailSupplierSheet` already uses (`tour-ops.ts:490-491`). Note the existing precedent: the pick-up notice mails only the
`guest_email` rows and the supplier contact (`tour-ops.ts:302-311`) — the hotel appears there as a name,
never as a recipient. Recommendation: send the hotel leg to the tour
supplier contact, keep the wording "otel / tur tedarikçisi" neutral, and if there is no row, skip the
leg and record it (C13) rather than 409 the cancel. Adding a real hotel address column is a schema
decision, not this lane's.

**F3 — two fee sources.** §3.3 says the fee follows *the uploader's condition*, and that condition
already exists per tour as `tour_cancellation_terms`, snapshotted onto every booking
(`165_tour_sale.sql:68`, `tour-sale.ts:168-172`). #1470's plan adds a second source,
`tours.below_min_fee_percent` (default 0). Both readings are defensible: (a) reuse the uploader's
terms at `daysLeft` = 0 (i.e. the last-minute term wins, likely the max), so one rule covers buyer
cancel and below-min cancel; (b) keep the explicit column, so a supplier-side cancel is priced
differently from a buyer cancel. Option (a) needs no new column and no new default to explain; option
(b) needs the spec text to name the column. Ask the owner before writing S1-307e, and do not let the
same cancellation post two different penalties.

**F4 — the mail layer cannot express these strings yet.** `server/mail/templates.ts` holds four
English-only templates with no locale parameter (`:23`, `:29`, `:34`, `:43`), and
`assertSafeTemplateData` (`:5-11`) throws `FORBIDDEN_MAIL_FIELD` on any data key containing net,
margin, markup, fee, platform, supplier, dmc, cost or commission. So the S1-307 mail must not carry the
fee under any of those names (use none of them: state that the penalty is visible in the accounting
record, or add a neutral key name if the owner wants the amount on the mail), and the TR/EN/AR/RU
strings in §6 are **proposals** — they need a locale-aware template path (same gap as MAIL-I18N, #843)
before the code can use them. Recipient language: `agencies.document_language` (`070:2`) for the
agency leg; the hotel leg has no language field, so default to the tour's operating language.

**F5 — no departure-level notice exists, only per-booking cancel.** `cancelTourBooking`
(`tour-sale.ts:249`) cancels one booking for the buying agency. A below-min cancel must do the same
work for every booking on the departure **as the DMC/operator**, in one transaction, with one audit row
for the batch plus one per booking. Do not loop the buyer route: it authorises by `agency_id` (the
buyer), and the operator is not the buyer.

**F6 — the mail carries one pax number for every recipient.** `cancelBelowMin` builds a single `line`
with the departure total and enqueues it for every address (`tour-ops.ts:266-274`), so a hotel that
picks up 2 of the 8 seats is told that 8 guests were cancelled. The hotel leg needs the sum over
`tour_bookings.pickup_hotel_id`, the agency leg keeps the departure total. `belowMinRecipients` already
separates the parties (`:284-298`), so the count can be computed per recipient without a schema
change. The `{sold}` placeholder in §6.3 is defined that way.

**F7 — the below-min percent and the snapshotted terms both price one cancellation.** The application
computes the fee from `tours.below_min_fee_percent` (`tour-ops.ts:235` -> `tour-sale.ts:266-267`) and
reports it on the response and the audit row, while `bookings_ledger` posts
`ledger_post_tour_cancel_penalty` from the booking's snapshotted `cancellation_terms`
(`165_tour_sale.sql:135-149`, `:154-177`; the comment at `:151-153` states the rule). For a departure 1-2 days out the API says 10 % and the
ledger charges 50 %. S1-307g cannot pass until one source prices the cancel. The review's answer
(17:29Z item 2) is the below-min percent, which means either the trigger stops posting the buyer terms
for a below-min cancel, or the below-min percent is snapshotted onto the booking like the terms are.
The fix PR owes one line on where the amount is posted (review item 4: ledger row or report only).

## 5. Pilot scenario rows for `docs/pilot/PILOT_TOUR_OPS.md`

The file's §3 (MUTED) row for *Below-minimum cancel or merge with agency + hotel e-mail* (S1-307, §3.3)
said "no route and no mail template". Both files change in this PR: the row now points at a new §6, and
the scenarios below are applied there in the file's `ID | Role | Steps | Expected | Spec | Verdict`
shape. Numbering continues after S250; S251-S256 were free on base (only `S250` occurs, 3 times, in the
whole `docs/pilot/` tree).

| ID | Role | Steps | Expected | Spec | Verdict |
| --- | --- | --- | --- | --- | --- |
| S251 | DMC (`master_agency`) | Take a departure with `min_pax 6`, sell 4 + 4 seats, cancel one party, then cancel the departure below minimum | Both remaining tour bookings `cancelled`, `booked` back to 0, departure `cancelled`, history + audit rows present | §3.3, S1-307 | BLOCKED-NOT-BUILT (needs #1470) |
| S252 | DMC | Call the cancel on a departure whose `booked` equals or exceeds `min_pax` | `409 BELOW_MIN_NOT_MET`, board row unchanged | §3.3, S1-307 | BLOCKED-NOT-BUILT |
| S253 | DMC | Call it on a departure already `started`, then on one already `completed` | `409`, nothing written (a running departure is not cancelled in bulk) | §3.3, S1-309 | BLOCKED-NOT-BUILT |
| S254 | DMC / sub-agency | Call it with a foreign departure id; then with a sub-agency session | `404` for the foreign id, `403 FORBIDDEN` for the seller session | §6, S1-302 | BLOCKED-NOT-BUILT (the rules exist; the route does not) |
| S255 | DMC | Run S251 with `below_min_fee_percent 0`, then with `30` | 0 %: no penalty row. 30 %: one penalty row per booking, 144.00 EUR on a 480.00 EUR booking | §3.3, S1-307 | BLOCKED-NOT-BUILT |
| S256 | Operator | Open the mail outbox after S251, then cancel again | One agency mail and one hotel/supplier mail; a second attempt sends nothing new; with no supplier contact the cancel still succeeds and the hotel leg is recorded as skipped | §3.3, S1-310 | BLOCKED-NOT-BUILT |

Two corrections to that file, also applied in this PR:

- the same §3 table's *"Open / close sales per tour or departure | S1-306"* row is **stale**: both
  flags ship — `tours.sale_open` default false (`164_tour_products.sql:27`) and
  `tour_departures.sale_open` default true (`165_tour_sale.sql:37`) — with one switch,
  `PATCH /api/admin/tours/:id/sale` (`tour-sale-routes.ts:146`, writer `tour-sale.ts:211-221`), and the
  search needs both (`tour-sale.ts:129`). That row is PASS-READY, not BLOCKED.
- §4 of that file tells the runner to prove each row with
  `git grep -n "S1-30[6-9]" origin/feature/tour-ops-1 -- tests/server`; for S1-307 the tests will be on
  **`feature/tour-minpax-1`** (`s1-307a..e`), not on a tour-ops branch.

## 6. Mail strings (proposal, TR/EN/AR/RU)

Placeholders: `{agencyName}`, `{operatorName}` (the tour uploader — do **not** name it `dmcName`),
`{tourName}`, `{departDate}` (ISO `YYYY-MM-DD`), `{minPax}`, `{reference}`, `{pax}`,
`{hotelName}` (may be empty), `{currency}`, `{total}`. The fee amount is deliberately absent (F4);
if the owner wants it on the mail, it needs its own neutral key name and a template signature change.

### 6.1 Agency notice (the agency that sold the seats)

| Lang | Subject | Body |
| --- | --- | --- |
| TR | Tur iptali — {tourName} / {departDate} | Sayın {agencyName}, {departDate} tarihli {tourName} turu, kalkış için gereken en az {minPax} kişiye ulaşılamadığı için iptal edilmiştir. İptal edilen rezervasyon: {reference} ({pax} kişi). Ücret etkisi, turu yükleyenin iptal koşullarına göre uygulanır ve muhasebe kaydında görünür. Tur bedeli {total} {currency} olarak kayıtlıdır. Bilgi için: {operatorName}. |
| EN | Tour cancelled — {tourName} / {departDate} | Dear {agencyName}, the {tourName} tour on {departDate} has been cancelled because it did not reach the minimum of {minPax} guests. Cancelled booking: {reference} ({pax} guests). The cancellation fee follows the tour uploader's conditions and is shown in the accounting record. Booked amount: {total} {currency}. Contact: {operatorName}. |
| AR | إلغاء جولة — {tourName} / {departDate} | عزيزي {agencyName}، تم إلغاء جولة {tourName} بتاريخ {departDate} لعدم الوصول إلى الحد الأدنى {minPax} مشاركين. الحجز الملغى: {reference} ({pax} مشاركين). تُطبق رسوم الإلغاء وفق شروط مُدخل الجولة وتظهر في السجل المحاسبي. المبلغ المحجوز: {total} {currency}. للتواصل: {operatorName}. |
| RU | Отмена тура — {tourName} / {departDate} | Уважаемый {agencyName}, тур {tourName} на {departDate} отменён: не достигнут минимум {minPax} участников. Отменённое бронирование: {reference}. Количество гостей: {pax}. Сбор за отмену применяется по условиям загрузившего тур и отображается в бухгалтерской записи. Сумма бронирования: {total} {currency}. Контакт: {operatorName}. |

### 6.2 Hotel / tour-supplier notice

| Lang | Subject | Body |
| --- | --- | --- |
| TR | Tur iptali — {tourName} / {departDate} | Sayın {hotelName}, {departDate} tarihli {tourName} turu, en az {minPax} kişilik katılım koşulu sağlanamadığı için iptal edilmiştir. Alınış listesinden {pax} misafir düşülmüştür. Bilgi için: {agencyName}. |
| EN | Tour cancelled — {tourName} / {departDate} | Dear {hotelName}, the {tourName} tour on {departDate} has been cancelled because it did not reach the minimum of {minPax} guests. Please remove {pax} guests from the pick-up list. Contact: {agencyName}. |
| AR | إلغاء جولة — {tourName} / {departDate} | عزيزي {hotelName}، تم إلغاء جولة {tourName} بتاريخ {departDate} لعدم الوصول إلى الحد الأدنى {minPax} مشاركين. يُرجى حذف {pax} ضيوف من قائمة الاصطحاب. للتواصل: {agencyName}. |
| RU | Отмена тура — {tourName} / {departDate} | Уважаемый {hotelName}, тур {tourName} на {departDate} отменён: не достигнут минимум {minPax} участников. Просьба убрать гостей из списка трансфера. Количество гостей: {pax}. Контакт: {agencyName}. |

Rules applied, worth keeping in the implemented template:

- **No fee, price split or margin word in the payload.** The rejection list is
  `net, margin, markup, fee, platform, supplier, dmc, cost, commission` (`mail/templates.ts:5`).
  `{total}` and `{currency}` are the booking amount the agency already knows; if the owner objects to
  that on a cancel mail, drop the sentence — it is not load-bearing.
- **Brand and reference tokens stay Latin** (`{tourName}`, `{reference}`, `{currency}`) so the AR line
  does not break direction; do not translate "B2B", "DMC" or a voucher number.
- **Russian plurals:** the body avoids `1 гость / 2 гостя / 5 гостей` by writing
  `Количество гостей: {pax}`. If a future template needs the noun inline, it needs the three-form rule.
- **Arabic:** the mail is plain text/HTML with `dir="rtl"` on the wrapper; the ISO date and the
  reference keep `dir="ltr"` spans. Do not uppercase or letter-space the Arabic block.
- **One mail per recipient per cancel**, keyed `tour-below-min:<departureId>:<recipient>`; the same
  key on retry means the second call queues nothing (C12).

### 6.3 Below-minimum notice with sold / minimum / percent (TR/EN/AR/RU)

Placeholders, exactly the five the task names: `{tourName}`, `{departDate}` (ISO `YYYY-MM-DD`),
`{sold}`, `{minimum}`, `{cancelPercent}`. The template rules from §6 still apply:

- The **data key must be `cancelPercent`**, not `feePercent`: `assertSafeTemplateData`
  (`mail/templates.ts:5-13`) rejects any key containing `fee`, `margin`, `markup`, `net`, `cost`,
  `commission`, `platform`, `supplier` or `dmc`. Only the key is restricted; the rendered sentence may
  say "cancellation fee".
- `{sold}` means the cancelled seats on **the recipient's own list**: the departure total for the
  agency leg, the seats picked up at that hotel for the hotel leg (F6).

The amount-free variant in §6.1/6.2 stays valid; these strings replace them only when the owner
accepts the percent on the mail (open decisions 3 and 6).

| Lang | Recipient | Subject | Body |
| --- | --- | --- | --- |
| TR | Agency | Tur iptali — en az kişi sağlanamadı — {tourName} / {departDate} | Sayın yetkili, {departDate} tarihli {tourName} turu, en az {minimum} kişilik katılım koşulu sağlanamadığı için iptal edilmiştir. Satılan kişi sayısı: {sold}. İptal ücreti, turu yükleyenin koşuluna göre %{cancelPercent} olarak uygulanır. |
| EN | Agency | Tour cancelled below minimum - {tourName} / {departDate} | Dear Sir or Madam, the {tourName} tour on {departDate} has been cancelled because the minimum of {minimum} guests was not reached. Seats sold: {sold}. The cancellation fee follows the uploader's condition and is {cancelPercent} %. |
| AR | Agency | إلغاء جولة لعدم بلوغ الحد الأدنى - {tourName} / {departDate} | السادة الكرام، تم إلغاء جولة {tourName} بتاريخ {departDate} لعدم الوصول إلى الحد الأدنى {minimum} مشاركين. عدد المقاعد المباعة: {sold}. تُطبق رسوم الإلغاء وفق شروط مُدخل الجولة وبنسبة {cancelPercent} %. |
| RU | Agency | Тур отменён: не достигнут минимум - {tourName} / {departDate} | Уважаемые господа, тур {tourName} на {departDate} отменён: не достигнут минимум {minimum} участников. Продано мест: {sold}. Сбор за отмену применяется по условиям загрузившего тур и составляет {cancelPercent} %. |
| TR | Hotel / supplier | Tur iptali — en az kişi sağlanamadı — {tourName} / {departDate} | Sayın yetkili, {departDate} tarihli {tourName} turu, en az {minimum} kişilik katılım koşulu sağlanamadığı için iptal edilmiştir. Alınış listesinden düşülecek misafir sayısı: {sold}. İptal ücreti, turu yükleyenin koşuluna göre %{cancelPercent} olarak uygulanır. |
| EN | Hotel / supplier | Tour cancelled below minimum - {tourName} / {departDate} | Dear Sir or Madam, the {tourName} tour on {departDate} has been cancelled because the minimum of {minimum} guests was not reached. Guests to remove from the pick-up list: {sold}. The cancellation fee follows the uploader's condition and is {cancelPercent} %. |
| AR | Hotel / supplier | إلغاء جولة لعدم بلوغ الحد الأدنى - {tourName} / {departDate} | السادة الكرام، تم إلغاء جولة {tourName} بتاريخ {departDate} لعدم الوصول إلى الحد الأدنى {minimum} مشاركين. عدد الضيوف الذين يجب حذفهم من قائمة الاصطحاب: {sold}. تُطبق رسوم الإلغاء وفق شروط مُدخل الجولة وبنسبة {cancelPercent} %. |
| RU | Hotel / supplier | Тур отменён: не достигнут минимум - {tourName} / {departDate} | Уважаемые господа, тур {tourName} на {departDate} отменён: не достигнут минимум {minimum} участников. Гостей к удалению из списка трансфера: {sold}. Сбор за отмену применяется по условиям загрузившего тур и составляет {cancelPercent} %. |

Rendering notes, same as §6: Arabic needs `dir="rtl"` on the wrapper and `dir="ltr"` spans around
`{tourName}`, `{departDate}` and `{cancelPercent}`; no uppercase or letter-spacing on the AR block.
Russian avoids the plural forms by writing "Продано мест: {sold}" and "Гостей к удалению: {sold}".
The percent is a number only, so the caller formats it; do not pre-format it into a money string.

## 7. Test plan for S1-307

The specs named in #1470's map landed as red tests on `feature/tour-minpax-1` @`d181c1a1`
(`tests/server/s1-307-tour-below-min.integration.test.ts`, all five `{ skip }`). The letters shipped
with a **different case mapping** than the map implied, so use this table, not the map:

| Test | Line | Case | Asserts (shipped title) |
| --- | --- | --- | --- |
| `S1-307a` | `:134` | C01 | "below the minimum cancels every live booking, releases seats and records the decision" |
| `S1-307b` | `:155` | C02, C03 | "a departure at its minimum is refused and nothing changes" |
| `S1-307c` | `:166` | C12 | "the agency and the hotel are mailed once, deduplicated" |
| `S1-307d` | `:178` | C08, C09 | "the fee follows the uploader's percent and is zero by default" |
| `S1-307e` | `:193` | C06 | "another operator's departure answers 404 and nothing is cancelled" |

Cases the shipped five do not name — open them on #1470 if the owner agrees:

| Case | Uncovered assertion |
| --- | --- |
| C04, C05 | `started` and `completed` departure → `409`, no status edge |
| C07 | `sub_agency` session → `403 FORBIDDEN` |
| C10, C11 | cancelled / rejected rows excluded from the pax count; sale re-opened after the release |
| C13, C14 | no supplier address → cancel succeeds with `hotelMail: "no-address"`; a parent hotel booking is untouched |
| C15 | an `awaiting_credit_approval` booking posts no penalty |

### 7.1 New specs the #1484 review asks for (not written yet at `d181c1a1`)

| Test | Review item | Cases | Must assert | Mutant |
| --- | --- | --- | --- | --- |
| `S1-307f` | 1 | C16, C17, C18, C21 | Search hides a cancelled departure; booking and quote refresh answer `409 DEPARTURE_CANCELLED`; the seat UPDATE distinguishes cancelled from full | M395 (reserved in #1484) |
| `S1-307g` | 3 | C19, C20 | 50 % term + 10 % below-min -> 10 % only, in the response, the audit and the single ledger penalty | none named |
| race test (no ID yet) | 2 | R1-R5 | Claim-first ordering: a booking that commits first turns the cancel into `409 BELOW_MIN_NOT_MET` with a rollback; a cancel that commits first turns the booking into `409 DEPARTURE_CANCELLED` | none named |

## 8. Evidence table

| Claim | Anchor | Verified |
| --- | --- | --- |
| `min_pax` default 1, `CHECK (min_pax >= 1)` | `164_tour_products.sql:22` | yes |
| search uses `min_pax` as a party floor | `tour-sale.ts:130`, test S1-303k (`tour-1.integration.test.ts`) | yes |
| departures hold `capacity`, `booked`, `sale_open` | `165_tour_sale.sql:31-42` | yes |
| booking snapshots `cancellation_terms` | `165_tour_sale.sql:68` | yes |
| fee = first term with `daysLeft <= days_before`, else 0 | `tour-sale.ts:168-172` | yes |
| fee arithmetic in minor units, currency exponent | `tour-sale.ts:259-263` | yes |
| buyer cancel statuses and errors | `tour-sale.ts:257-259` | yes |
| seats release, no underflow | `tour-sale.ts:197-201` | yes |
| ops transitions, no `started → cancelled` | `tour-ops.ts:15-22` | yes |
| ops access excludes `sub_agency` | `tour-ops-routes.ts:18` | yes |
| foreign departure → 404 | `tour-ops.ts:204` (`departureOr404`) | yes |
| mail queue pattern + idempotency key | `tour-ops.ts:298-322` | yes |
| forbidden mail data keys | `mail/templates.ts:5-11` | yes |
| supplier address is the only tour-side address | `174_tour_ops_2.sql:35-42`, `tour-ops.ts:490-491` | yes |
| hotels have no e-mail column | `001_initial.sql:22-35` | yes |
| agencies have no e-mail column (contact = `users.email`) | `001_initial.sql:3-9`, `:14` | yes |
| `min_pax`/`max_pax` and the min-pax cancel are absent from `server/` on base | `git ls-tree -r origin/1e7b75b4 server \| grep -c tour` = 0 | yes |
| S1.29 §3.3 text and S1-307 ID | spec `708b8202`:452, :470 | yes |
| `ops_status` is never read by the sale path | `grep -n ops_status server/tour-sale.ts` = 0 at `d181c1a1` | yes |
| seat hold ignores the departure status | `tour-sale.ts:190-195` | yes |
| search filters `sale_open` but not `ops_status` | `tour-sale.ts:129` | yes |
| below-min cancel leaves `sale_open` true | `tour-ops.ts:241-242` | yes |
| pax is read before the claim | `tour-ops.ts:236` vs `:241-242` | yes |
| `DEPARTURE_CANCELLED` does not exist yet | `git grep DEPARTURE_CANCELLED` on `feature/tour-minpax-1` = 0 | yes |
| ledger penalty is priced from the snapshotted terms | `165_tour_sale.sql:135-149`, `:154-177` | yes |
| application fee is priced from `below_min_fee_percent` | `tour-ops.ts:235`, `tour-sale.ts:266-267` | yes |
| one mail line is built for every recipient | `tour-ops.ts:266-274` | yes |

## 9. Open decisions

1. **`min_pax` semantics** (F1): per-party floor or per-departure minimum? Option (b) changes S1-303k,
   so it is the owner's call and not a worker edit.
2. **Hotel recipient** (F2): `tour_supplier_contacts.email` is the only address. Confirm the wording
   ("otel / tur tedarikçisi") and the skip-and-record behaviour when it is missing, or add a hotel
   address column in a later schema task.
3. **Fee source** (F3): reuse `tour_cancellation_terms` at `daysLeft = 0`, or keep
   `tours.below_min_fee_percent`. Only one may post a penalty for a single cancellation.
4. **Mail language** (F4): the four-language strings need a locale-aware template path; today's
   templates take no locale. Until then the mail is English-only and these strings are the target text.
5. **Merge instead of cancel** (`birleştir`): #1471, not covered here.
6. **Fee posting source** (F7): one cancellation currently prices twice (API 10 %, ledger 50 %). The
   review's answer is 10 % only; the fix must say whether the percent reaches the ledger through a
   snapshot or the trigger skips a below-min cancel. Until then S1-307g fails on the ledger amount,
   not on the API.
7. **Per-recipient sold count** (F6): confirm that the hotel leg quotes that hotel's seats and the
   agency leg the departure total, and that a hotel with no tour booking on the departure is skipped
   rather than mailed a zero.
