# RR-GAP — Rebooking / RateRelay gap table and slice plan

Spec: `docs/BED4BOOK_Rebooking_RateRelay_Teknik_Sartname.md` (RR-S1-01..10) and
`docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` § S1.13 (S1-130..S1-138).
Plan slot: `docs/BED4BOOK_IS_PLANI.md` Phase 10 (benchmark = later phase).
Base measured: `claude/clever-thompson-awnwcc` @ `db58425`, 23 Nov 2026.

Lane: analysis only. No `server/` or `web/` change comes from this document.
Every "code" claim below was checked against the tree at that base, plus the open
RR1 branch `feature/rr1-bid-rules` @ `b2e90f4` (PR #477).

Status legend: **DONE** = implemented and covered by a test at this base ·
**PR** = implemented only on an open PR branch · **QUEUED** = owned by another
open task · **MISSING** = no code, no test · **N/A** = document-level criterion.

## 1. Gap table

### 1a. Shared spec IDs (RateRelay technical spec)

| ID | Criterion | Status | Evidence / reference |
|---|---|---|---|
| RR-S1-01 | Bid must beat current cost by ≥ USD 10 equivalent, using one captured FX snapshot | **PR** | `server/rateRelay/bidRules.ts` (`MIN_ADVANTAGE_USD = 10`, `evaluateBid`, `BidFx`); tests `tests/server/rr1-bid-rules.test.ts` "RR-S1-01 bid must be at least USD 10 …", "… FX rate", "… non-EUR bid" |
| RR-S1-02 | New bid must beat best valid bid by ≥ USD 10; equal bids rejected, no tie-break | **PR** | same file, `BidReason`; tests "RR-S1-02 a new bid must beat …", "equal bids are rejected, with no tie-break" |
| RR-S1-03 | Submitted bid immutable, no update/withdraw path; only operator intervention | **PR (pure core only)** | test "RR-S1-03 a submitted (frozen) bid is never mutated and no update API exists" — this is a unit-level assertion, no bid store exists yet (RR2 #488) |
| RR-S1-04 | Operator intervention on a bid, with immutable operator audit | **MISSING** | No bid table, so no bid audit. Analogue exists for bookings: `user_intervention_permissions` (`server/migrations/078_booking_intervention_rights.sql`) and audit actions `booking.taken_over` / `booking.price_corrected` / `booking.penalty_waived` / `booking.supplier_changed` (`server/app.ts:1032`) |
| RR-S1-05 | Anonymity of source agency, supplier, other DMCs, bids, count, ranking across UI/API/export/notification/log | **QUEUED** | Owned by RR2 #488 (S1-132). Buyer-side supplier identity is already stripped from booking detail (`server/app.ts:1072`, `:1082`) |
| RR-S1-06 | Revenue shares: DMC-initiated 50/50, operator-initiated 100% operator, with attribution | **MISSING** | Ledger has `platform_revenue` party kind (`server/migrations/050_finance_ledger.sql:32`) and `marketplace_platform_margin`, but no rebooking income row, no 50/50 split, no attribution column |
| RR-S1-07 | Buyer continuity: sale price, booking number, voucher unchanged through replacement | **MISSING (partly protected)** | Price/guest snapshots are immutable (`server/migrations/006_contracts_nationality.sql:224-227`), `booking_no` is never updated in code, `vouchers` rows are append-only (`003_draft_sessions_vouchers.sql:39`). No replacement flow exists that could violate it, and no test states the rule |
| RR-S1-08 | Later-phase benchmark gate: same hotel only, operator margin included, own rank + best price only, per-DMC enable | **DONE (as AI agent) / later phase** | `server/ai/agents/4yield.ts` `benchmarkHotelPrices`, group key from `hotels.group_key`; tests Y1-Y6 in `tests/server/ai-agent-4yield.test.ts` (Y2 = own position only, Y4/Y5 = operator grant gate); `benchmark` in `TOGGLE_GATED` (`server/permissions.ts:43`). Not listed as a RateRelay benchmark, and § S1.13 pins it to a later phase — do not slice |
| RR-S1-09 | Related invariants: price live ≤ 1 h, same-hotel reservations group, reminders e-mail only | **Partly DONE** | Price: quotes expire in 30 min (`QUOTE_TTL_SECONDS` in `server/quotes.ts:6`), `currentTotalMinor` reads `inventory_daily` per request with no cache (`server/app.ts:729`), FX cache 60 s (`server/fx.ts:33`) — no stale cache path, but no test states "1 hour". Grouping: booking-level grouping **MISSING** (only hotel offers group, see S1-137). Reminders: `server/booking-reminders.ts` + `server/migrations/040_booking_reminders.sql` + `server/migrations/031_mail.sql` outbox, tests `tests/server/booking-reminders.integration.test.ts`; no SMS/push code anywhere in `server/` — **DONE** |
| RR-S1-10 | Decision register consistency: closed owner decisions not reopened | **N/A (doc)** | § S1.13 and the spec's "Owner decisions — 11 November 2026" list the same set: USD 10 thresholds, bid immutability, anonymity, 50/50 vs 100%, buyer continuity, benchmark later phase, 1 h price, same-hotel grouping, e-mail-only reminders. No contradiction found at this base |

### 1b. DMC panel spec IDs (§ S1.13)

| ID | Criterion | Status | Evidence / reference |
|---|---|---|---|
| S1-130 | Bid thresholds (≥ USD 10 vs current cost, ≥ USD 10 vs best bid, equal rejected) | **PR** | Same as RR-S1-01/02 (RR1 #477) |
| S1-131 | Immutable bid | **PR + QUEUED** | Pure core in RR1; persistence append-only rules in RR2 #488 (migration reserved there) |
| S1-132 | Anonymity on every surface | **QUEUED** | RR2 #488 (mutations M132 reserved there) |
| S1-133 | Revenue share 50/50 DMC/operator, 100% operator for operator-initiated | **MISSING** | No rebooking income model; see RR-S1-06 |
| S1-134 | Buyer continuity (price, booking number, voucher fixed) | **MISSING** | See RR-S1-07 |
| S1-135 | Benchmark authority (later phase, per-DMC gate) | **DONE (as AI agent) / later phase** | See RR-S1-08; list only, do not slice |
| S1-136 | Price change live within 1 hour | **MISSING (test only)** | No cache layer longer than 60 s and 30-min quote TTL, so the property holds by construction; nothing asserts or watches it |
| S1-137 | Same-hotel reservations group automatically | **MISSING (booking level)** | `server/migrations/021_hotel_groups.sql` groups *offers* by `hotels.group_key`; tests G1-G3 in `tests/server/hotel-groups.integration.test.ts`. No reservation grouping |
| S1-138 | Reminders e-mail only | **DONE** | `server/booking-reminders.ts`, `server/migrations/040_booking_reminders.sql`, `server/migrations/031_mail.sql`, tests `tests/server/booking-reminders.integration.test.ts` (idempotency per reminder+user) |

### 1c. Counts

| Status | IDs |
|---|---|
| DONE at base | S1-138, RR-S1-09 (reminders), S1-135/RR-S1-08 (benchmark, later phase) |
| PR #477 (RR1) | RR-S1-01, RR-S1-02, RR-S1-03 (unit level), S1-130, and half of S1-131 |
| QUEUED on #488 (RR2) | RR-S1-05, S1-131 (persistence), S1-132, and by extension RR-S1-04 |
| MISSING | RR-S1-04, RR-S1-06, RR-S1-07, S1-133, S1-134, S1-136 (test), S1-137 |
| N/A | RR-S1-10 |

There is no Rebooking or RateRelay module in `server/` at this base. The only
product code is RR1's pure bid rules on its own branch. Everything else in
`src/updates/u002e-rebooking.js`, `u013-raterelay-op-ui.js` and
`u014-raterelay-dmc-ui.js` is legacy demo code that § S1.13 explicitly declares
non-reference, and it is not loaded by `tools/build.js` into the server.

## 2. Slice plan for the missing part

Each slice is one task, one branch, one PR. Migration numbers are **not**
reserved here — the tech lead assigns them. Dependencies are named by task.

### RR3 — Rebooking income attribution and 50/50 split (S1-133, RR-S1-06)

- New files: `server/rateRelay/revenue.ts` (pure share calculation +
  `rebookingRevenue(initiator, amount)` returning operator/DMC minor amounts),
  `server/rateRelay/revenue-posting.ts` (writes one ledger entry per replacement).
- Touched symbols: `ledger_post_booking` / `ledger_reverse_booking` usage from
  `server/migrations/050_finance_ledger.sql`; booking detail finance block in
  `server/app.ts`.
- New table (migration needed): rebooking income record — booking id, superseded
  booking id, initiator (`dmc` | `operator`), currency, gross amount, operator
  share, DMC share, FX snapshot, created_at. Append-only, no UPDATE path.
- Tests: `tests/server/rr3-revenue-split.test.ts` with IDs `RR-S1-06` and
  `S1-133` — DMC-initiated → exactly 50/50 with no cent lost to rounding;
  operator-initiated → 100% operator and zero DMC line; reversal mirrors the
  split; tenant isolation (DMC sees only its own share).
- Depends on: RR2 (#488) for the bid/replacement record; needs ACCEPTED from
  tech lead before coding because it touches the ledger.

### RR4 — Buyer continuity guard (S1-134, RR-S1-07)

- New file: `server/rateRelay/continuity.ts` — `assertBuyerContinuity(before,
  after)` comparing sale price, booking number and voucher hash; a mismatch
  throws `BUYER_CONTINUITY_VIOLATION` and the replacement aborts (old booking
  stays active).
- Touched symbols: booking snapshot tables
  (`booking_price_snapshots`, `booking_guests`), `vouchers` (`003`), booking
  number generation; no existing UPDATE path is changed.
- No new table needed.
- Tests: `tests/server/rr4-buyer-continuity.test.ts`, IDs `RR-S1-07`, `S1-134`
  — sale price/booking no/voucher unchanged after a replacement; a forced price
  drift is rejected before any cancel call; buyer payload carries no supplier
  identity.
- Depends on: RR3 (replacement record exists).

### RR5 — Price freshness contract (S1-136, RR-S1-09)

- New file: `tests/server/rr5-price-freshness.test.ts` plus a small observer in
  `server/rateRelay/freshness.ts` (`PRICE_MAX_AGE_SECONDS = 3600`, helper that
  rejects a comparison on a snapshot older than one hour).
- Touched symbols: `loadCachedFreshRates` (`server/fx.ts`) TTL, quote TTL
  (`server/quotes.ts`), search read of `inventory_daily`.
- No migration.
- Tests: ID `S1-136` — a published price change is visible to a comparison
  within 60 min; the FX snapshot used for a comparison is ≤ 1 h old; an older
  snapshot is refused rather than silently used.
- Depends on: none (can land before RR2).

### RR6 — Same-hotel reservation grouping (S1-137)

- New file: `server/rateRelay/grouping.ts` reusing `hotels.group_key`
  (`server/migrations/021_hotel_groups.sql`) — `groupReservations(rows)`
  returning groups keyed by hotel group + normalized room.
- Touched symbols: `hotel_group_key`, `bookingDetail` scope query.
- Probably a small migration for a reservation→group view or index; tech lead
  decides whether an index on `bookings.hotel_id` suffices.
- Tests: `tests/server/rr6-reservation-grouping.test.ts`, ID `S1-137` — same
  hotel, different DMC bookings land in one group; same name in another city
  does not; grouping never leaks the other DMC's identity to the buyer.
- Depends on: none for the pure function; RR2 for the anonymity assertion.

### RR7 — Reminder invariant test (S1-138, RR-S1-09 reminders)

- No product code. One test file `tests/server/rr7-email-only-reminders.test.ts`
  (or extend `booking-reminders.integration.test.ts`) asserting: every reminder
  leaves through `email_outbox` only; no second channel exists; a repeated run
  sends once (idempotency key `reminder:<id>:<user>`).
- No migration, no dependency.

### Order and gates

1. RR5 and RR7 are independent and cheap — they can run in parallel with RR2.
2. RR3 needs RR2 merged (replacement record) and tech-lead review of ledger
   impact.
3. RR4 needs RR3.
4. RR6 is independent; its anonymity test needs RR2.
5. S1-135 / RR-S1-08 benchmark stays a later phase: listed, not sliced.

## 3. Open spec questions for the owner

1. **50/50 base.** Is the split taken on the rebooking *income* (new cost minus
   old cost, i.e. the saved amount) or on the platform's margin on the new
   booking, and which side absorbs FX difference and rounding?
2. **Settlement mechanics.** Does the DMC share settle per transaction onto its
   ledger balance immediately, or by a periodic statement? The spec lists
   accounting mechanics as open and this decides RR3's table design.
3. **Buyer continuity scope.** Does "sale price, booking number and voucher
   unchanged" also cover extras, notes and payment terms attached to the old
   booking, or only the three named fields?
4. **One-hour price window.** Does the 1-hour promise start at the moment the
   DMC saves the price, or at the moment the price is visible to a buyer — and
   does an FX refresh inside that hour count as a price change?
5. **Benchmark phase trigger.** Which milestone unlocks S1-135 (e.g. first N
   RateRelay closures), and is the per-DMC benchmark grant the same switch as
   the existing `benchmark` module toggle?

## 4. Notes

- RR1's bid rules are pure and already carry the FX-snapshot rule, so later
  slices must call `evaluateBid` instead of re-implementing the threshold.
- No `bids` table exists anywhere in `server/migrations/`; the 50/50 ledger rows
  and the anonymity guarantees cannot be built before RR2 lands the record.
- The legacy `src/updates/u002e`, `u013`, `u014` files are demo-only and are not
  a gap: § S1.13 replaces them.
