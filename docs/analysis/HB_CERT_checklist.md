# HB-CERT — Hotelbeds certification checklist (#499 step 1)

Checklist doc only. No product code, no migration. Source: the HBX Group (Hotelbeds) developer
portal, Knowledge Base → "Certification process", "Best practices" and "Mutual Authentication",
plus the Hotels Booking API "Workflow" page. Retrieved 2026-11-23 from
`https://developer.hotelbeds.com/documentation/hotels/knowledge-base/certification-process/`
(and the sibling pages). Item numbers keep Hotelbeds' own numbering so the exchange with their
certification team stays unambiguous.

Scope guard (owner approval 22 Nov 19:53 TRT): everything we run goes against the Hotelbeds
**TEST/sandbox** account, operator-only, never sold to agencies. Section 6 (Live environment) is
listed for completeness but is **out of the current approval** — it needs a new owner decision.

## 0. How certification is requested

When development is done, e-mail apitude@hotelbeds.com with: the integration workflow per
distribution channel; commercial decisions taken before verification (e.g. destinations, room
types or board types we deliberately do not show); the URL to certify; user/password and payment
info if the reviewer needs them; a guide if there is no common language; and, when we integrate
more suppliers, how to isolate Hotelbeds-only product.

## 1. Technical

Request configuration is reviewed, and how well GZIP compression is used. In practice: `Api-key`
+ `X-Signature` (sha256 of apiKey+secret+unix seconds) on every request, `Accept-Encoding: gzip`,
JSON body.

## 2. Workflow

Correct order: (1) Availability `/hotels` → (2) CheckRate `/checkrates` **only if applicable** →
(3) Booking `/bookings`.

- 2.1 Use the correct workflow. Forbidden pattern: re-calling Availability before CheckRate and
  again before Booking (A, A, CR, A, CR, B).
- 2.2 Never repeat the Availability request in the CheckRate or Booking steps.
- 2.3 Send as many hotels as possible per Availability call, up to the 2000-hotels-per-call limit.
- 2.4 All rooms of one reservation must be requested in the same Availability call (one
  `occupancies` entry per room group).
- 2.5 Call CheckRate only when the selected rate has `rateType=RECHECK`; a `BOOKABLE` rateKey can
  be booked directly.
- 2.6 Group CheckRates up to 10 rates per call. Portal Best-practices nuance: prefer one rateKey
  per CheckRate call for error isolation, and never mix RECHECK and BOOKABLE keys in one call.
- 2.7 Recommended: display rate `promotions` (e.g. non-refundable flags, bundled extras).

## 3. Availability, CheckRate, Confirmation

- 3.1 Show all "basic" product information: prices, room counts, dates, hotels, board type, room
  type, hotel category (stars/keys), and correct pagination. Any deliberate exclusion (room type,
  board, destination) must be communicated to Hotelbeds beforehand.
- 3.2 Allow choosing the number of passengers (recommended, not mandatory).
- 3.3 If children can be booked, their age must be sent (`paxes` `type=CH` with `age`) —
  mandatory once the feature exists.
- 3.4 Support multi-room bookings (multiple rooms, possibly different types, in one booking).
- 3.5 Opaque rates (`packaging=true`) only when bundled with another product (flight, transfer,
  car) so the hotel price is not exposed. Mandatory if we use them.
- 3.6 If `sourceMarket` is sent, market-specific prices may only be sold to that market.
- 3.7 Filters are optional; only the implemented ones get certified, so every implemented filter
  must work.
- 3.8 If HBX cancellation policies are displayed, they must be shown unaltered. Note: policy
  windows are in **destination local time**, not customer time.
- 3.9 Rate comments (`rateCommentsId` → Content API `ratecommentdetails`, or the fuller
  `rateComments` string in CheckRateRS) must be shown to the final client before confirmation.
- 3.11 Booking confirmation response timeout must be at least 60 seconds on our side.
- 3.12 If we use the recommended selling price (`sellingRate`, `hotelMandatory`), the correct
  price must be shown in every situation; `hotelMandatory=true` prices should be respected (the
  word "mandatory" may not be shown to clients for legal reasons).

## 4. Voucher

Every confirmed booking must produce an easily retrievable voucher for the end client (B2B or
B2C) containing:

- 4.1 The voucher itself must be sent for every confirmed booking.
- 4.2 Hotel: name (mandatory), address (mandatory), category / destination / phone (recommended).
- 4.3 Passengers (all mandatory): holder name = lead passenger of the booking request; at least
  one pax name per room (holder suffices for a single room); children's ages when present.
- 4.4 Booking: Hotelbeds reference (mandatory), check-in and check-out dates (mandatory), room
  type (mandatory), board type (mandatory), rate comments when applicable (mandatory), agency
  reference (recommended).
- 4.5 Payment line (mandatory when the price is not shown): "Payable through XXX, acting as agent
  for the service operating company, details of which can be provided upon request. VAT: YYY
  Reference: ZZZ" with XXX = supplier name tag, YYY = supplier VAT tag, ZZZ = booking reference.

## 5. Content (Content API)

Optional overall, but whatever we implement gets checked, and Hotelbeds must be told which parts
we use. Content must be persisted on our side, refreshed at least weekly; hotels newer than the
last dump should be rendered via the hotel-detail call.

- 5.1 Declare whether only HBX content is used or it is mixed with other providers.
- 5.2 Category types and values shown correctly (stars for hotels, keys for apartments, …).
- 5.3 Images: correct hotel, and state how many are shown.
- 5.4 Facilities: hotel facilities, payment facilities (`indFee`), mandatory facilities
  (`indYesOrNo` present-and-false means "not at this hotel").
- 5.5 Crawler integration per their crawler specification.
- 5.6 Description, contract remarks, room types, board types, points of interest.

## 6. Live environment (out of current owner approval)

- 6.1 After certification, one real LIVE booking (dates ~6 months out, 2 adults/2 children), send
  voucher + price, never an NRF/rate with cancellation fees.
- 6.2 Cancel that live booking afterwards (otherwise charged).
- 6.3 Tolerate non-breaking changes: new response fields, new endpoints/operations, new optional
  request parameters, reordered response properties, changed string length/format. Never parse
  the rateKey; treat it as an opaque token.

## Best-practice rules the reviewer also enforces (KB "Best practices")

- No hotel-code mapping in the TEST environment (evaluation/pre-production plan).
- No CheckRate for every rateKey of an availability response — only the ones needed (RECHECK;
  BOOKABLE only if extra info like rate comments is required).
- Never send Booking without first analyzing the CheckRate response: confirm only after CheckRate
  completion code 200.
- Never parse or manipulate the rateKey; copy it byte-identical between operations.
- Booking confirmation timeout ≥ 60 s (repeated from 3.11).
- Honor completion codes: 400-class = fix the request, 500-class = product gone, restart the
  booking flow from scratch; never resend the identical failing request.
- One booking = one Availability, at most one CheckRates (if RECHECK), one Booking.
- Code must accept non-breaking API changes at any time.

## mTLS (KB "Mutual Authentication")

mTLS is now required for the booking-API operations: availability, checkrate, booking
confirm/list/detail/change/cancel/reconfirmation.

- Client certificate + private key created via the developer portal (Create Secret → CSR →
  Create Certificate) and associated with the Api Key; the private key is never shared with HBX.
- mTLS endpoints: test `api-mtls.test.hotelbeds.com`, prod `api-mtls.hotelbeds.com` (payment
  endpoints stay on `api-secure.hotelbeds.com`). `Api-key` and `X-Signature` are still required
  on top of the certificate.
- Certificates must be renewed before expiry (portal e-mail ~1 month ahead); associating a key
  with a certificate revokes plain-HTTPS access after ~14 days; a key can hold at most two
  certificates and cannot be unlinked from its only certificate.

## What this means for our build (pointer)

The gap list mapping each item to our code (`server/suppliers/hotelbeds/*`; PRs #298, #302, #308,
#309, #310 merged, #339 open) is posted on Issue #60 per the task; gaps become follow-up tasks.
