# BED4BOOK — Rebooking System + RateRelay System
## PDF-derived requirements transcription
- Source: BED4BOOK_Teknik_Sartname.pdf
- Source version/date: 1.0 / 7 November 2026
- This Markdown is a working transcription of the uploaded PDF requirements; refer to the PDF for original page layout.

## Scope
Two independent commercial modules under BED4BOOK Core. They share user, reservation, authorization, audit, reporting and integration infrastructure, but their business rules remain separate.

## Core and security
- Canonical reservation model; retain source DMC, current supplier, sales channel and agency/customer sensitive fields separately.
- Explicit currency, tax, commission, net/gross and included-fee treatment.
- UTC timestamps; preserve supplier timezone and exact cancellation deadline.
- Correlation IDs and idempotency keys on external calls.
- Append-only audit log.
- Feature flags and independent module operation.
- Server-side tenant, role, source and object authorization; UI hiding alone is insufficient.
- Prevent uncontrolled concurrent supplier changes on the same reservation using operation lock or optimistic concurrency/version checks.

## Reservation model
Minimum fields: reservation ID, supplier booking reference, hotel, destination/region, room, board, dates, occupancy/guest count, currency, total price, cancellation policy/deadline, current supplier, source agency, status and timestamps.
Required state concepts include ACTIVE, UNDER_REVIEW, REBOOKING_SEARCH, REBOOKING_PENDING, RATЕRELAY_OPEN, TRANSFER_PENDING, TRANSFERRED, CANCEL_PENDING, CANCELLED, FAILED and EXPIRED. Adapt naming to existing code while preserving explicit state transitions.

## Rebooking System
- Continuously or on configured intervals search for a more advantageous valid alternative for an existing reservation.
- Compare property, room/capacity, board, dates, occupancy, child ages, bed/view/services, taxes/mandatory fees, cancellation/no-show and payment terms.
- Normalize currencies with a defined FX source and timestamp.
- Calculate net advantage after replacement cost, cancellation/rebooking fees, FX, taxes and platform costs.
- Minimum saving, risk thresholds and automatic permission are configurable; do not invent non-zero hard-coded defaults.
- Support recommendation mode and automatic mode.
- Sequence: revalidate alternative; create replacement; obtain supplier confirmation/reference; verify room/date/occupancy/price/cancellation; only then cancel old booking.
- If replacement is unconfirmed, keep old booking. If old cancellation fails after replacement confirmation, raise Back Office alarm and expose double-cost risk.

## RateRelay System
- Offer eligible existing reservations to an anonymous bid pool for relevant DMCs; this is distinct from Rebooking's continuous alternative search.
- Participants may see operational details needed to price, but never source agency, current supplier, other DMC identities, bids, count or ranking.
- Privacy must cover UI, API payloads, exports, notifications and accessible logs.
- Any authorized DMC may bid unless a future explicit management policy says otherwise. No source-DMC right to hold/match or see competitor bids.
- Bids include total price, currency, validity, included taxes/fees and required commercial terms.
- First valid bid starts 24 hours. A better valid bid renews the window while cancellation deadline is sufficiently far away.
- Close at a configurable safe cutoff before cancellation deadline; do not rely on a provider API call at the last second.
- No valid bid means preserve existing reservation and record NO_WINNER/EXPIRED.
- Select the lowest comparable valid total-cost bid, subject to the binding minimum advantage of 10 USD equivalent versus current cost. Each subsequent bid must beat the best valid bid by at least 10 USD equivalent; equal bids are rejected.
- Confirm replacement with winning DMC before source cancellation. On failure preserve existing booking; on source cancellation failure create critical Back Office reconciliation. No second winner or parallel transfer.

## Back Office and integrations
Separate Rebooking and RateRelay dashboards, filters, statuses and histories. Configure module enablement, manual/automatic mode, scope, 24-hour window, safety buffer, minimum saving and equivalence policies. Alert on API failures, timeouts, missing confirmation, cancellation errors and duplicate-operation prevention.
Supplier adapters must implement timeout, retry/backoff, rate limiting, error mapping, authentication/signatures and idempotency. Never treat missing supplier confirmation as success.

## Testing
Unit, service, integration, end-to-end, security, load and pre-production operational tests. Mock suppliers do not replace sandbox/production validation.
Rebooking acceptance: equivalent cheaper offer selected; non-equivalent rejected; unconfirmed replacement leaves old booking active; confirmed replacement then old cancellation; cancellation failure alarm; retry creates no duplicate; manual mode does not mutate reservation.
RateRelay acceptance: eligible audience only; anonymity across UI/API/export; 24-hour window and renewal; safe cutoff; invalid/more expensive bid cannot win; equal-price unresolved tie does not choose arbitrarily; failed transfer leaves old booking; concurrent closing/bids deterministic; timer survives restart; no bids preserve old booking; no double winner/transfer.
Core acceptance: tenant isolation, independent feature flags, correct FX/tax totals, immutable audit log, controlled retries and concurrency safety.

## Deployment stages
Discovery; design/migrations/rollback; Core lock/audit/feature flags/adapters/test foundation; Rebooking recommendation then sandbox then limited pilot; RateRelay anonymized panel/timer/close/transfer sandbox; selected pilot; general release only after acceptance/security/performance/monitoring/rollback/operations.

## Owner decisions — 11 November 2026 (closed items)
- **RateRelay advantage:** A bid is eligible to win only if its comparable total cost is at least **USD 10 (or FX equivalent)** lower than the current reservation cost. A new bid must improve on the current best eligible bid by at least USD 10 equivalent. Equal bids are **not accepted**, so no tie-break is needed. FX source and timestamp must be captured consistently for the comparison.
- **Bid immutability:** Once submitted, a bid cannot be modified or withdrawn. Only the operator may intervene, with explicit permission and immutable operator audit.
- **Participant anonymity:** Never expose source agency, current supplier, other DMCs, their bids, bid count or ranking in UI, API, exports, notifications or tenant-visible logs.
- **Rebooking revenue:** Income belongs to the operator. When a DMC uses Rebooking, income is split **50% DMC / 50% operator**; operator-initiated Rebooking is **100% operator**. Record attribution and settlement without exposing hidden identities.
- **Buyer continuity:** Buyer-facing sale price, booking number and voucher remain unchanged through Rebooking/RateRelay replacement.
- **Later-phase benchmark:** Compare the **same hotel only**, with operator margin included. An operator-enabled DMC sees only its own rank and the best price and may offer an immediate percentage discount; no competitor identity or bid detail is revealed. Disabled by default per DMC.
- **Related invariants:** Rate changes go live within one hour; same-hotel reservations group automatically; reminders are email-only. These do not override tenant isolation or reservation safety.

**Acceptance criteria:** USD 10 eligibility and incremental improvement, rejected equal bids, immutable bids, operator-only intervention, participant anonymity, correct 50/50 versus 100% revenue attribution, unchanged buyer-facing records, gated same-hotel benchmark.
**Test IDs:** RR-S1-01 threshold vs current; RR-S1-02 threshold vs best/equal rejection; RR-S1-03 immutable bids; RR-S1-04 operator intervention audit; RR-S1-05 anonymity; RR-S1-06 revenue shares; RR-S1-07 buyer continuity; RR-S1-08 benchmark gate; RR-S1-09 rate/group/reminder invariants.

## Open decisions — remaining implementation details
Safety buffer and cancellation cutoff; mandatory non-price bid terms; Rebooking search minimum saving outside the fixed RateRelay bid threshold; FX provider/source and refresh cadence; detailed accounting posting and settlement mechanics (revenue allocation itself is decided); real supplier sandbox/production access. These implementation choices must not reopen the owner decisions above.

**Acceptance criteria:** Closed owner decisions are not treated as open questions; unresolved operational parameters remain explicitly listed.
**Test IDs:** RR-S1-10 decision register consistency.

## Important note
This document specifies requirements and acceptance expectations. It does not prove that code has been completed, supplier integrations exist or production behavior has been verified.
