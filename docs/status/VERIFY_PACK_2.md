# VERIFY pack 2 - four briefs for the ChatGPT verifier

Measured 2026-11-28T18:47Z at base `1e7b75b4`. Docs-only; no code, test or spec file is touched.

**Rules of this pack.** Each block is at most 12 lines and holds only facts a verifier can re-read:
head sha, the ledger / auth / tenant semantics taken from the PR body and the newest `[CLAUDE]`
verdict, the files with their line ranges in the PR diff, the tests that pin the rules, the mutants,
the exact-head run ids, and the one open question. No opinion on correctness is added here, and no
code was read outside the PR diff.

Runs are `BED4BOOK v1 server checks` (server) and `BED4BOOK web UI checks` (web).

## 1. #902 - operator sets a DMC package and contract services (S1.6)

- Head `1facad03`, base `claude/clever-thompson-awnwcc`, `clean`. Verdict: **READY TO MERGE @1facad03**
  (18:30Z), ChatGPT VERIFY OK on this head at 18:08Z.
- Auth: `PUT /api/admin/agencies/:id/plan` for `system_admin | back_office`; `GET /api/admin/agencies/:id`
  now returns `package_id` + `contract_services` to platform-wide roles only. Non-master target is
  `400 INVALID_AGENCY`, unknown/out-of-scope is `404`.
- Tenant: the write only touches the target DMC row; scope itself is still decided by
  `server/permissions.ts` (unchanged, sole reader), so a removed service closes the module on the next
  request (S1-053) and Flight still needs its per-agency toggle row (S1-013).
- Ledger: none. No migration - `agencies.package_id` / `contract_services` already exist
  (`server/migrations/073_permission_engine.sql:7,32`).
- Files: `server/admin-routes.ts` 788-964 (+62/-1), `tests/server/agency-plan.integration.test.ts` 1-247
  (+246), `tests/ci/ci3-baseline.json` 1817-1856, `infra/mutations/M257.mjs`, `M293.mjs`.
- Tests: AP-1 exact module set, AP-2 service removal closes an open session (S1-053), AP-3 fail-closed
  roles/target/unknown ids, AP-4 Flight stays closed without its toggle (S1-013), AP-5 before/after audit,
  AP-6 concurrent package + service edits both survive.
- Mutants: M257, M293. Runs: server `46171818469` success (831/831, 0 skips), web `46171818392` success.
- Open question: a lost SERIALIZABLE race answers `409 PLAN_CHANGED`; is the retry contract (re-read, resend)
  acceptable to the client, or must the route retry once internally?

## 2. #1019 - cancel a sold transfer, reverse the shared journal (S1.27 §6)

- Head `a6f7d604`, base **`feature/trf-sale-1`** (stacked on #943, not on the V1 base), `clean`.
  Verdict: **ACCEPTED @a6f7d604** (16:29Z).
- Ledger: fee = the uploader condition (free window, percent, no-show = no refund); reverse journal entries
  are posted for the original sale; a transfer `market` entry now follows the sale's operator book
  (direct sale = seller's own book only). `trigger` keys on `transfer_bookings.booking_id = bookings.id`.
- Auth / tenant: `POST /api/transfer-sales/:id/cancel` refuses a foreign tenant and a completed job; a
  transfer with no quote is `409 CANCEL_QUOTE_MISSING`.
- Files: `server/migrations/193_transfer_cancel.sql` (body text still says `158_` - the number moved),
  `server/transfer-sale-routes.ts`, `tests/server/s1-261-transfer-cancel.integration.test.ts`,
  `tests/ci/ci3-baseline.json`, `infra/mutations/M244-M248, M253-M256, M284, M287, M288`.
- Tests: S1-261c no-show cancelled for full price + reverse entry, 261d free window pays no fee,
  261e foreign agency, 261f `nights` on a transfer = percent of sell, 261g caller time ignored,
  261h DMC cancels its sub-agency, 261i `409 CANCEL_QUOTE_MISSING`, 266d job closed with history,
  266e concurrent completion blocks with 409. Suite 21/21.
- Mutants: M287 kills S1-261c, M288 kills S1-266d; the rest are the transfer baseline set.
- Runs: server `46162864152` success (892/0/0), web `46162864155` success.
- Open question: the migration file number (193) does not match the body (158); confirm the intended
  number owner and that no open transfer PR claims 193.

## 3. #1343 - server paging and filters on five list endpoints (LIST-FILTER-API-1)

- Head `d4d999bf`, base `claude/clever-thompson-awnwcc`, `unstable`. Verdict: ACCEPTED carries, but
  **server is red on the perf step only** - CLAUDE asked Codex-L for one re-run (17:29Z).
- Auth / tenant: scope is applied first and filters only add `AND`; a foreign `agencyId`/`hotelId` returns
  an empty set, a sub-agency still cannot read the back-office list, and bad input is
  `400 INVALID_FILTER` before any booking query.
- Paging: `items` kept, `{total, limit, offset, nextCursor}` added; no paging parameter keeps the previous
  row cap, so old clients are unaffected. `limit` max 200; cursor wins over offset.
- Files: `server/list-query.ts` (new), `server/hotel-list.ts`, `server/admin-routes.ts` 12-118,
  `server/app.ts` 17-1366 (+93/-33), `server/contract-import-routes.ts` 11-117,
  `server/migrations/176_list_filter_indexes.sql`, three test files, `tests/ci/ci3-baseline.json`.
- Tests: `list-filter-1` LF1-01..20 (10-12 are scope and fail-closed), `list-filter-2` CI0..CI5,
  `list-query.test.ts` LQ-1..10 (parsers and `listPage` envelope). Full suite 824/824 on a fresh PG.
- Mutants: M345-M347 (each turns `list-filter-2` red), M370, M371.
- Runs: server `46169150569` **failure** - job `server`, step "Basic performance smoke test (search p95
  must stay under 500 ms)"; web `46169150498` success. No failing test step in that run.
- Open question: the red is the perf p95 gate, not a list-filter assertion. Does one re-run settle it, or
  does the index migration (176) need an `ANALYZE` before the smoke is meaningful?

## 4. #1484 - cancel a tour departure below its minimum pax (S1-307)

- Head `d181c1a1`, base **`feature/tour-ops-2`** (stacked), `clean`, server `46169519933` + web
  `46169519875` success. Verdict: **REJECTED @d181c1a1** (17:59Z) - so this block is context for the
  fix head, not a request to verify the current one.
- Accepted in that verdict: the shared cancel write, the uploader fee, the tenant 404 and the mail dedup.
- Ledger: the fee is per booking, percent of the booking total in integer minor units, and it is **not**
  posted directly - the existing booking-cancel ledger path moves the money.
- Auth / tenant: `POST /api/tour-ops/departures/:id/cancel-below-min` uses the same `...access` gate and
  module check as the status route; `409 BELOW_MIN_NOT_MET` when live pax >= `min_pax`,
  `409 INVALID_STATUS` unless `planned`/`guide_assigned`, `409 CONCURRENT_UPDATE` on a lost claim.
- Files: `server/migrations/194_tour_below_min.sql`, `server/tour-ops.ts` 5-303, `server/tour-sale.ts`
  245-297, `server/tour-ops-routes.ts` 9-92, `server/tours.ts` 20-214,
  `tests/server/s1-307-tour-below-min.integration.test.ts`, `infra/mutations/M390.mjs`, `M391.mjs`.
- Tests: S1-307a cancel + seat release + history, 307b at-minimum refused, 307c one mail per recipient,
  307d fee follows the uploader, 307e foreign operator 404.
- Mutants: M390 drops the pax check (kills S1-307b), M391 forces the fee to 0 (kills S1-307d).
- Open question for the fix head: the two rejection items are "a cancelled departure stays sellable"
  (needs `AND ops_status <> 'cancelled'` in the seat claim and the availability read, `409
  DEPARTURE_CANCELLED`, test **S1-307f**, mutant **M395**) and "pax read before the claim" (claim first).
  S1-307f and S1-307g (fee never stacks with the cancellation term) are specified in
  `docs/analysis/TOUR_MINPAX_CASES.md` §S1-307, which this repo carries from PR #1497.

## 5. Order to verify

1. #902 - everything is in place (accepted at head, VERIFY OK, both jobs green); the only question is the
   `409 PLAN_CHANGED` retry contract.
2. #1019 - accepted at head and green, but on a stack branch: the verifier reads it against
   `feature/trf-sale-1`, not the V1 base.
3. #1343 - needs the perf re-run first; the code question is the index/`ANALYZE` ordering.
4. #1484 - waits for the fix head; verify S1-307f/g there, not at `d181c1a1`.
