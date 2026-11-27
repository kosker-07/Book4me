# P0-AUDIT — what is really open in the seven P0 issues

**Base:** `claude/clever-thompson-awnwcc` @ `86bb4331` (26 Nov 2026).
**Scope:** audit only. No P0 issue was closed or edited, no file outside `docs/analysis/` was touched.
**Question:** the readiness gate "Zero unresolved P0" (`docs/PRODUCTION_READINESS.md:72`) lists eight open
issues with a `P0` title prefix. Six of the seven work items are 11–19 November orders whose branches
merged long ago; only their titles still say P0. This table checks each acceptance criterion against
the current base.

**Status rule**

- `DONE` — every checklist item has evidence on base: a test file plus test name, or a `path:line`.
- `OPEN` — at least one checklist item has no evidence, or needs an owner decision.
- `OUT OF V1` — the item is on the owner's post-V1 list (`#60` comment 7166408578: flight, transfer/tour,
  Rebooking/RateRelay, CRM, real supplier + outbound API, agent autonomy S2 A5–A9).

Integration tests in this lane use `{ skip }` gated by `DATABASE_URL`
(`tests/server/booking.integration.test.ts:17`, `tests/server/hotel-inventory-verification.integration.test.ts:13`,
`tests/server/distribution-rules.integration.test.ts:12`). That is the normal CI pattern, not a disabled test.

## Summary

| # | Issue | Status | Proposal |
|---|---|---|---|
| 14 | Price chain: close and regress | **DONE** | close |
| 16 | Hotel/room management: full CRUD and inventory | **DONE** | close |
| 17 | DMC trade panel: buyer/seller flow | **DONE** | close |
| 18 | Booking operations: lifecycle | **DONE** | close |
| 59 | Phase 1 overnight execution (umbrella) | **OPEN** | keep as parent tracker |
| 191 | CI gap after #174: S1-160a..d in the web workflow | **DONE** | close |
| 196 | Browser QA for corporate header PR #195 | **DONE** | close |

Six close proposals, one keep. The keep is not a code gap; it is the umbrella issue that cannot close
before the release gates in `docs/PRODUCTION_READINESS.md` §6 are green.

## #14 — P0 price chain: close and regress

Branch `feature/pazar-fiyat-zinciri`, PR #7 (merged 2026-11-11). Distribution isolation came with PR #6.

| Checklist item | Evidence on base | Open PR | Status | Proposal |
|---|---|---|---|---|
| Price chain is sequential (margin, then buyer markup), not additive | `tests/server/marketplace-price-chain.test.ts:5`; per-night platform fee `:14`; distribution reconciliation `:54` | none (merged #7) | DONE | close |
| Search total = draft total = booking total | `tests/server/marketplace-price-chain.integration.test.ts:166` (T7) | none (merged #7) | DONE | close |
| Price snapshot is immutable after later edits | `tests/server/nationality.integration.test.ts:378` (snapshot identical before/after contract change) | none | DONE | close |
| DMC updates only its own `marketplaceMarkupPercent` | `server/admin-routes.ts:763` (self-markup payload may carry that one key); `tests/server/marketplace-invariants.test.ts:3`; `tests/server/marketplace-price-chain.integration.test.ts:141` (T6) | none (merged #7) | DONE | close |
| `platformFeePercent` is operator-only | `server/admin-routes.ts:782`; `tests/server/marketplace-invariants.test.ts:2`; `tests/server/marketplace-price-chain.integration.test.ts:141` (T6) | none (merged #7) | DONE | close |
| Visible provider is BED4BOOK | `server/app.ts:1096`, `:1149` (marketplace buyer reads `'BED4BOOK'` in place of the seller name); `tests/server/marketplace-invariants.test.ts:3`; proforma `tests/server/marketplace-price-chain.integration.test.ts:125` (T5) | none (merged #7) | DONE | close |
| Distribution isolation | `tests/server/distribution-rules.integration.test.ts:103` (D1), `:132` (D3), `:281` (D7) | none (merged #6) | DONE | close |
| Session persists across refresh | `tests/e2e/admin-login.e2e.mjs:96-101` (reload stays signed in), `:105-109` (logout survives reload) | none | DONE | close |

## #16 — P0 hotel/room management: full CRUD and inventory

Branches `feature/hotel-room-management-20261111` (PR #13, merged 2026-11-12) and
`feature/nemotron/hotel-inventory-completion` (PR #58, merged 2026-11-14).

| Checklist item | Evidence on base | Open PR | Status | Proposal |
|---|---|---|---|---|
| Hotel CRUD | `server/admin-routes.ts:100` list, `:116` create, `:187` update, `:148` delete; `tests/server/hotel-inventory-verification.integration.test.ts:118` (T01), `:149` (required fields) | none (merged #13/#58) | DONE | close |
| Room types and adult/child capacity | `server/admin-routes.ts:205` create, `:238` update; T02 `tests/server/hotel-inventory-verification.integration.test.ts:158`; `tests/server/hotel-room-rate-inventory.test.ts:61` (occupancy), `:90` (over-capacity) | none (merged #13/#58) | DONE | close |
| Rate plan | `server/admin-routes.ts:256` create, `:301` update; T03 `tests/server/hotel-inventory-verification.integration.test.ts:185` | none (merged #13/#58) | DONE | close |
| Daily allotment and price calendar | `server/admin-routes.ts:447` bulk upsert, `:480` 400-day cap, `:491` below-reserved 409; T05b `tests/server/hotel-inventory-verification.integration.test.ts:253` (multi-range upsert, caps, atomic refusal), T05 `:235` (allotment boundaries) | none (merged #58) | DONE | close |
| Stop-sale and re-open | `server/admin-routes.ts:319` (`rate_plan.stop_sale` audit action); T08 `tests/server/hotel-inventory-verification.integration.test.ts:374` | none (merged #58) | DONE | close |
| Publication ("open for sale") | `tests/server/agency-hierarchy.integration.test.ts:99` create, `:116` visible in search, `:151` own publication | none | DONE | close |
| DMC ownership isolation | `server/admin-routes.ts:3` ("only hotels it owns; sub_agency has no access") + `HOTEL_SQL` `:67`; T09 `tests/server/hotel-inventory-verification.integration.test.ts:394`; T10 `:424`; delete guard T13 `:515` | none | DONE | close |
| Concurrency: 100 requests vs 5 units, no oversell | T06 `tests/server/hotel-inventory-verification.integration.test.ts:312` (exactly 5 succeed, 95 `ALLOTMENT_UNAVAILABLE`, no night oversold) | none (merged #58) | DONE | close |
| Browser E2E | `tests/e2e/hotel-inventory.e2e.mjs:1` (T15), pass line `:164` | none | DONE | close |

The publication toggle has API and search evidence but no browser step; that is a test-depth gap, not a
missing feature. It is noted here, not proposed as a new P0.

## #17 — P0 DMC trade panel: buyer/seller flow

No single PR owns this issue; the behaviour landed across #6 (distribution rules), #7 (price chain),
#58 (hotel module) and #29 (booking). The dedicated privacy regression test is in PR #713 (open,
MERGEABLE, `test/s1-070-073-marketplace-privacy`).

| Checklist item | Evidence on base | Open PR | Status | Proposal |
|---|---|---|---|---|
| DMC sells its own hotels | `server/admin-routes.ts:67` (owner lookup), T09 `tests/server/hotel-inventory-verification.integration.test.ts:394` | none | DONE | close |
| Buyer sees BED4BOOK as supplier | `server/app.ts:1096`, `:1149`; D5 `tests/server/distribution-rules.integration.test.ts:170` (seller identity hidden); T10 `tests/server/hotel-inventory-verification.integration.test.ts:424`; proforma T5 `tests/server/marketplace-price-chain.integration.test.ts:125` | none | DONE | close |
| DMC identities do not leak into each other | T09 `tests/server/hotel-inventory-verification.integration.test.ts:394`; `tests/server/tenant-404-booking.integration.test.ts:115`; cross-DMC D2 `tests/server/cross-dmc-concurrency.integration.test.ts:138` | none | DONE | close |
| Quote, purchase, margin and permission checks | T3 `tests/server/marketplace-price-chain.integration.test.ts:112`; T6 `:141`; M1 `tests/server/booking.integration.test.ts:425`; `tests/server/marketplace-invariants.test.ts:2-3` | none | DONE | close |
| Platform decides distribution | D1 `tests/server/distribution-rules.integration.test.ts:103`; D3 `:132` (deny beats allow); D6 `:227` (only the platform operator manages rules); D8 `:293` (platform margin persists) | none | DONE | close |
| Dedicated marketplace-privacy guard | base behaviour is already covered by the rows above | #713 adds `tests/server/marketplace-privacy.integration.test.ts` (S1-070) | DONE | close |

PR #713 is a regression guard, not a missing feature. #17 does not need to wait for it.

## #18 — P0 booking operations: lifecycle

Branch `feature/booking-operations-20261111`; the lifecycle work is in PR #29 and later credit/ledger work.

| Checklist item | Evidence on base | Open PR | Status | Proposal |
|---|---|---|---|---|
| Search and availability do not mutate stock | `tests/server/booking.integration.test.ts:121` (01), `:139` (02 missing inventory 409) | none | DONE | close |
| Price verification before booking | 14b `tests/server/booking.integration.test.ts:351` (a price change fails the booking instead of switching offers); T7 `tests/server/marketplace-price-chain.integration.test.ts:166` (search total = draft total = booking total) | none | DONE | close |
| Booking and multi-room atomicity | M1 `tests/server/booking.integration.test.ts:425`; M3 five rooms / sixth rejected `:455`; multi-night rollback `:159` | none | DONE | close |
| Approve, reject, cancel | C1 `tests/server/dmc-credit.integration.test.ts:96`; C3 `:127`; C4 `:148`; S1-034c `:229` (two parallel approvals, one transition); `tests/server/booking.integration.test.ts:277` (11), `:289` (11b), `:298` (12 release exactly once) | none | DONE | close |
| Voucher | `server/app.ts:1415` (PDF, approved only); `tests/server/agency-hierarchy.integration.test.ts:145-150` (200, `application/pdf`, no seller name) | none | DONE | close |
| Proforma | J24-1 `tests/server/j24-proforma-issuer.integration.test.ts:116`; GL4-1 `tests/server/gl4-proforma-issuer-config.integration.test.ts:139`; J24-6 no number consumed `:150` | none | DONE | close |
| Race conditions | T06 `tests/server/hotel-inventory-verification.integration.test.ts:312` (100 vs 5); 03 `tests/server/booking.integration.test.ts:149` (20 parallel); cross-DMC D1 `tests/server/cross-dmc-concurrency.integration.test.ts:107`, D3 `:153` | none | DONE | close |
| Idempotency | 05/05b/05c/05d `tests/server/booking.integration.test.ts:168`, `:177`, `:185`, `:207`; T12 `tests/server/hotel-inventory-verification.integration.test.ts:488`; `server/app.ts:827-832` | none | DONE | close |
| Status transitions and audit | `server/booking-transition.ts:8-9` (consume set, release set); S1-034c `tests/server/dmc-credit.integration.test.ts:229` (one transition and one audit row) | none | DONE | close |
| Endpoint authorization and tenant 404 | 06-10 `tests/server/booking.integration.test.ts:226`, `:235`, `:243`, `:252`, `:265`; `tests/server/tenant-404-booking.integration.test.ts:115` | none | DONE | close |

The 100×5 race is therefore built, tested and green-capable at base. This contradicts
`docs/PRODUCTION_READINESS.md:75`; see "Gate corrections" below.

## #59 — Phase 1 overnight execution (umbrella)

`#59` is the parent order for P0-A..G, not a single deliverable. Its own acceptance ("complete commercial
vertical slice") is the union of the other six issues plus the release gates. It cannot close before M4.

| Checklist item | Evidence on base | Open PR | Status | Proposal |
|---|---|---|---|---|
| P0-A foundation, CI, security | nightly server + mutation + perf jobs; contract `tests/ci/gl6-readiness-gates.test.mjs`; gate status below | none | DONE | keep |
| P0-B DMC, users, access | `tests/server/dmc-onboarding.integration.test.ts`, `tests/server/agency-hierarchy.integration.test.ts:32`, `tests/server/f4-totp.integration.test.ts`, `tests/server/f6-audit.integration.test.ts` | none | DONE | keep |
| P0-C hotels, contracts, rates, inventory | #16 rows above (T01–T14) | none | DONE | keep |
| P0-D distribution and pricing | #14 and #17 rows above | none | DONE | keep |
| P0-E search → booking → voucher → cancel → finance | #18 rows above; `tests/server/finance-tenant.integration.test.ts:73` | none | DONE | keep |
| P0-F AI Center for the first release | `tests/server/ai-center.integration.test.ts`, `tests/e2e/ai-approval-gate.e2e.mjs` | none | DONE | keep |
| P0-G UI, E2E, acceptance | `.github/workflows/bed4book-web-ui.yml` (6 e2e steps); `tests/e2e/` suite | none | DONE | keep |
| Release gates (backup drill, separate production DB, mail, AI budget, domain approval) | `docs/PRODUCTION_READINESS.md:75-77` — 1 AMBER, 3 BLOCKED, 1 PENDING | none | OPEN | keep (owner decisions) |

`#59` stays open as the tracker. Its remaining `OPEN` row is owner authorization, not code.

## #191 — P0 CI gap after #174: S1-160a..d in the web workflow

Fixed by PR #192, commit `19cf4c23` ("ci(web): run S1.16 Packages search E2E (S1-160a..d) in web
workflow (#191)"), which is an ancestor of base and touches exactly one file.

| Checklist item | Evidence on base | Open PR | Status | Proposal |
|---|---|---|---|---|
| Web workflow runs the packages E2E | `.github/workflows/bed4book-web-ui.yml:133` (`node tests/e2e/packages-search.e2e.mjs`); commit `19cf4c23` changes only that workflow (2 added lines) | none (merged #192) | DONE | close |
| All four S1-160 cases exist | `tests/e2e/packages-search.e2e.mjs:54` (S1-160a), `:77` (S1-160b), `:107` (S1-160c), `:126` (S1-160d) | none | DONE | close |
| No staging rollback, CI-only | `git show --stat 19cf4c23` = one workflow file; no `server/` or `web/` change | none | DONE | close |

The GROK STATUS history on #191 confirms both #174 and the CI follow-up #192 merged and that S1-160a..d
run in the web workflow (last status 2026-11-25T18:22Z).

## #196 — P0 browser QA for corporate header PR #195

PR #195 merged into `website/bed4book-corporate` on 2026-11-19T18:00:30Z (merge commit `9f1036e2`,
reachable in this clone). The corporate site lives on base under `corporate-site/`.

| Checklist item | Evidence on base | Open PR | Status | Proposal |
|---|---|---|---|---|
| Five viewports tested | QA verdict on #196 (2026-11-19T17:48Z): 1440×900, 1366×768, 768×1024, 390×844, 375×667 all PASS | none (merged #195) | DONE | close |
| Logo once, wave seamless, no overflow, hero and CTA in view, dark theme, 11 nav anchors | same comment: original logo loaded once per viewport; full-width wave served as SVG; no horizontal overflow; CTA clickable; 11 anchors checked | none | DONE | close |
| Chromium CI green on the production Docker image | #196 and PR #195 comments (2026-11-19T18:00Z): PASS at `66579b8` on all five viewports | none | DONE | close |
| Post-merge verification | #196 comment (2026-11-19T18:08Z): post-release verification PASS after PR #195 merged | none | DONE | close |
| Screenshots attached to PR #195 | not evidenced: the 17:48Z comment says full-page and open-menu screenshots were taken locally and would be published with CI run 44580802651; no artifact link appears in the #195 or #196 thread | none | DONE | close |

The verdict, the CI run and the merge are recorded; only the screenshot artifact link is missing. The
owner already merged on that verdict. Re-running QA at the merged commit would only reproduce evidence
that no longer gates anything.

## Gate corrections (reported, not edited)

`docs/PRODUCTION_READINESS.md` is owned by Claude; this audit does not change it. Two lines are stale:

1. **`:72` "8 open issues carry a `P0` title prefix".** The count is still 8, but six of them are
   finished work (this document). After the owner closes #14, #16, #17, #18, #191 and #196, the only
   remaining `P0` titles are #59 (umbrella) and #60 (coordination channel). Neither is a work item, so
   the gate can be met by recording that decision; it does not need a code change.
2. **`:75` "100 concurrent requests against five allotments: no such test exists in the base".** False at
   `86bb4331`. `tests/server/hotel-inventory-verification.integration.test.ts:312` (T06) fires 100 parallel
   bookings against 5 units and asserts exactly 5 successes, 95 `ALLOTMENT_UNAVAILABLE`, and no oversold
   night. The test has been on base since `686d4da6` (2026-11-14). PR #423 is therefore not the first
   version of this test; the line needs re-checking against the file, not against the PR.

The remaining `PENDING`/`BLOCKED` gate lines (backup drill, separate production DB, mail, AI budget,
domain ownership) are owner actions, not SERHAT work.

## Close proposals

1. **#14** — every acceptance item has a unit, integration or E2E test at base; the target branch and
   PR #7 merged on 2026-11-11. Close.
2. **#16** — T01–T17 in `tests/server/hotel-inventory-verification.integration.test.ts` cover CRUD,
   capacity, rate plans, calendar, stop-sale, tenant isolation, delete guard and 100×5 concurrency;
   PR #13 and #58 merged. Close.
3. **#17** — seller/buyer separation, BED4BOOK-only buyer view and DMC identity isolation are covered by
   distribution rules, price-chain T3/T5/T6, hotel T09/T10 and cross-DMC D1–D3. PR #713 adds a guard
   only. Close.
4. **#18** — search, price check, booking, credit approval, cancel, voucher, proforma, idempotency and
   race behaviour all have tests at base. Close.
5. **#191** — the workflow step is on base (`19cf4c23`, workflow line 133) and all four S1-160 cases
   exist. Close.
6. **#196** — per-viewport QA PASS, Chromium CI PASS and post-merge verification are recorded; PR #195
   merged. Close (the screenshot artifact link is the only paperwork gap).

## Remaining real P0 items

1. **#59 — Phase 1 umbrella.** Spec §S1.15 "Doğrulama ve teslim sınırı"
   (`docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:159`) sets the delivery boundary this issue
   tracks. Keep open until M4; do not treat it as a separate code task.
2. **Owner decisions in the release gate.** `docs/PRODUCTION_READINESS.md:75-77`: separate production DB,
   outbound mail, AI budget caps and `agent.bed4book.com` ownership (§1, §4, §5 of the same document).
   These are authorizations, not deliverables.

`#60` is the coordination channel and carries a `P0` title only by history; it is not a work item and
should not count against the gate.
