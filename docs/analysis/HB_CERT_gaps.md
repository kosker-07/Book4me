# HB-CERT — Certification gap list (#499 step 2)

Maps every item of `HB_CERT_checklist.md` to the code on this branch, and lists the gaps as
follow-up tasks. Checklist item numbers (2.5, 3.11, §4.5 …) are Hotelbeds' own.

Built so far: #298, #302, #308, #309, #310 merged; #339 (persisted supplier call log) still OPEN.
Evidence is `file:line` on `feature/hb-cert-checklist`.

## What already passes

| Item | Where |
|---|---|
| §1 signature `sha256(apiKey+secret+unixSeconds)` hex | `client.ts:27-29`, `:150-157` |
| §1 `Accept-Encoding: gzip`, gzip body handled both ways | `client.ts:143-146`, `content-sync.ts:96-101` |
| 2.1/2.2 one Availability, never repeated before CheckRate/Booking | `test-booking-routes.ts:146-149`, `client.ts:196-203` |
| 2.4 one occupancy per room, own pax list | `client.ts:37-51` |
| 2.5 CheckRate only when `rateType=RECHECK`; BOOKABLE books direct | `client.ts:196-203` |
| 2.6 CheckRate carries exactly one rateKey | `client.ts:187` |
| 3.3 every child sent as `paxes type=CH` with an age, age-less child refused | `client.ts:31-51` |
| 3.4 multi-room: one `occupancies` entry per room | `client.ts:37-44` |
| Never parse/mutate the rateKey; sent byte-identical | `client.ts:185-187`, asserted `hotelbeds-client.test.ts:69` |
| Best practice: never resend a failed booking; resolve by `clientReference` | `client.ts:212-219`, `:220-233` |
| Best practice: 400-class ≠ 5xx; neither retried | `client.ts:174-178` |
| Booking only after a completed CheckRate | `client.ts:198-202` |
| Operator-only gating; other roles get a 404 | `test-booking-routes.ts:88,149,210,219,234`, `smoke-routes.ts:99` |
| Secret never appears in errors or logs | asserted `hotelbeds-client.test.ts:29-41` |
| Non-refundable rate never booked | asserted `hotelbeds-smoke.test.ts:211`, `hotelbeds-test-bookings.integration.test.ts:265` |

## GAPS

### G-01 mTLS not implemented — **BLOCKER, needs an owner action** (mTLS §)
No client certificate anywhere in the supplier tree: no `node:https`, `https.Agent`, `pfx`, `cert`,
`key`, `passphrase`, or `ca`; plain `fetch` only (`client.ts:161-166`). All calls go to
`https://api.test.hotelbeds.com` (`client.ts:7`). Hotelbeds requires mTLS for availability,
checkrate and booking operations on `api-mtls.test.hotelbeds.com`.
Work: create the CSR/certificate in the HBX developer portal, store key+cert outside the repo,
attach a client `https.Agent` to the fetch dispatcher, switch the host.
**Blocked on an owner action:** the certificate is created in the portal and the private key is
never shared with HBX, so nobody on this lane can create it.

### G-02 Production host guard is a denylist, not an allowlist — **HIGH, cheap fix**
`client.ts:138` and `content-sync.ts:90-92` only reject a URL containing `api.hotelbeds.com`.
Verified at runtime against `createHotelbedsClient` (2026-11-23, this branch):

```
ALLOWED  https://api.test.hotelbeds.com
ALLOWED  https://api-mtls.test.hotelbeds.com
BLOCKED  https://api.hotelbeds.com
ALLOWED  https://api-mtls.hotelbeds.com     <-- production
ALLOWED  https://api-secure.hotelbeds.com   <-- production
```

The two production mTLS/secure hosts pass the guard. There is no assertion that the host contains
`test` and no sandbox-only flag. Owner approval covers TEST only, so this is the guard that has to
hold — and the mTLS work in G-01 will push us onto exactly those unguarded hostnames.
Work: allowlist a TEST host (or assert `/.test.hotelbeds.com$/`) plus a `HOTELBEDS_SANDBOX` gate.
Tests first.

### G-03 Booking timeout conflicts with the owner's 15 s rule (3.11) — **DECISION NEEDED**
`TIMEOUT_MS.book = 60_000` (`client.ts:111-118`). Hotelbeds 3.11 asks for ≥ 60 s on our side, which
we meet. The task text carries the owner rule "our booking timeout max 15 s". The two cannot both
hold. Today nobody is blocked, because `search.ts:9` caps supplier search at 3 s and booking runs
operator-only in the background.
Work: owner picks one — document the 60 s exception, or move the booking out of the request path
and keep a 15 s user-facing budget. Not code until the decision lands.

### G-04 No voucher for supplier bookings (§4) — **BLOCKER for certification**
`server/suppliers/` contains no voucher code at all. The agency voucher (`server/voucher.ts:14-39`)
is a PDF with our `bookingNo` plus hotel, dates, room/board and guest fields, and its own comment
says "The supplier's reference never reaches this PDF" (`server/voucher.ts:33-35`). So §4.4 "Hotelbeds
reference (mandatory)" is missing by design. Hotel address, category, telephone and the supplier
payment line (§4.5) are absent, and `rateComments` is captured (`test-booking-routes.ts:64,122`) but
never rendered.
Note: §4.5 exists because Hotelbeds sells as agent. If we never display the supplier price, §4.5 is
likely not applicable — ask Hotelbeds rather than build it (see Q-1).

### G-05 Content sync implemented but never wired (5.x) — **HIGH, small fix**
`createHotelbedsContentSync` (`content-sync.ts:88`) is imported by its test file only. Nothing in
`server/app.ts` calls it; no scheduler and no weekly refresh exist. It stores
`supplier_hotels` and `supplier_codes` with incremental `lastUpdateTime`
(`content-sync.ts:137,148-201`), so the module works but never runs. §5 "persist content, refresh
at least weekly" fails today. Missing content pieces: images, facilities, descriptions, room and
board text, `ratecommentdetails`, and the crawler path (5.3–5.6).

### G-06 Cancellation windows compared in UTC, not destination local time (3.8) — **HIGH**
`policyOf` copies the supplier policy verbatim (`test-booking-routes.ts:20-21`), which is what 3.8
wants for display. But the fee calculation `quoteAt` (`test-booking-routes.ts:42-48`) runs
`Date.parse(entry.from)` against `Date.now()` (`:223`). Hotelbeds policy windows are destination
local time, so the chargeable moment is wrong for any destination not on UTC — for the Turkey
market up to 3 h early. Tests first, with a fixed clock and a non-UTC destination.

### G-07 No evidence trail for certification runs (step 4) — **MEDIUM**
`onCall` is defined (`client.ts:107,168,172`) but no caller passes it. Only an audit row with counts
and timings exists (`smoke-routes.ts:226`); no request/response log. The persisted supplier call log
is PR #339, still OPEN, so no exportable evidence today.
Work: wire `onCall` once #339 merges.

### G-08 Availability search never narrows by hotel, every offer costs a CheckRate (2.3, 2.6, best practices) — **MEDIUM**
`searchHotelbedsOffers` sends only `destinationCode` (`search.ts:142`) and never `hotelCodes`
(`client.ts:244-250` supports it). The best-practice rule forbids a CheckRate for every rateKey in
an availability response, and 2.3 asks us to send as many hotels as possible per call.
Also missing: `sourceMarket` (§3.6), hotel filters (§3.7), `sellingRate`/`hotelMandatory` (§3.12),
opaque `packaging` rates (§3.5), pagination (3.1) — all absent in code. Most are conditional in the
checklist ("only if implemented"), so several may be answered "not implemented" instead of built
(see Q-2, Q-3).

## Questions for the lead / owner
- Q-1 §4.5: do we display the supplier price at all? If not, is the agent payment line waived?
- Q-2 §3.5/3.6/3.12: may we declare opaque rates, `sourceMarket` and `sellingRate` out of scope?
- Q-3 §3.7: which filters do we actually ship? Only implemented filters get certified.
- Q-4 §0: which URL do we certify, and which commercial exclusions do we declare?
- Q-5 G-03: 60 s exception or a 15 s budget with the booking out of the request path?
- Q-6 G-01: who creates the portal certificate, and where do the key and cert live?

## Step 4 status — BLOCKED
Step 4 runs the scenarios against the Hotelbeds TEST account through the operator buttons. This
worker has no `HOTELBEDS_API_KEY` / `HOTELBEDS_SECRET` (read from `smoke-routes.ts:26-30`; the names
exist nowhere in this environment), no staging deployment to call, and no mTLS certificate (G-01).
The smoke and test-booking flows are covered by unit tests against a local fake HTTP server, so they
are proven offline but never exercised against the real sandbox. Steps 3 and 4 need credentials and
a staging host before any evidence can exist.
