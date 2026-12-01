# S4 Integration — gap table vs spec (S4-001..S4-029, S4-048)

Task: #583 (labels `task:serhat`, lane SERHAT = docs only).
Spec: `docs/BED4BOOK_Sartname_Ek_S4_Entegrasyon.md` (§S4.1 general principles, S4.2 supplier
inbound adapter, S4.3 outbound API, S4.5 hotel mapping, S4.6 query log, S4.7 speed/cache/reporting,
§S4.14 Hotelbeds TEST connection + its acceptance list).
Base checked: `claude/clever-thompson-awnwcc` @ `d7d9b233` (2026-11-25; first pass was `4eb3809`; the only
`server/`/`web/` changes in between are `4scout.ts`, `crm-routes.ts`, `crm/pipeline.ts`, none cited here).
Scope of this document: **nothing is changed in `server/` or `web/`**. Every status below is
derived from files on that base plus the open PRs listed in §3.

---

## 1. Status legend

| Token | Meaning |
| --- | --- |
| `DONE` | Requirement has a test or a shipped module on base at `4eb3809`. |
| `PR #n` | Implemented or specified in open PR `#n`, not on base. Merge order matters. |
| `PARTIAL` | Part of the requirement is on base; the gap is named in the evidence column. |
| `MISSING` | No code, no test, no PR. Needs a slice. |

Spec numbering note: **S4-025 does not exist** in the spec. The list jumps S4-024 → S4-026, and
adds S4-048 as the end-to-end case for §S4.14. Issue #583 asked for `S4-001..S4-026`; this table
covers the real spec set (`S4-001..S4-024`, `S4-026..S4-029`, `S4-048`) so nothing is invented.

---

## 2. Gap table

| S4-ID | Requirement (short) | Status | Evidence (file / test) | Next slice |
| --- | --- | --- | --- | --- |
| S4-001 | Adapter contract: a mock supplier completes search → price check → book → cancel | `PARTIAL` | Interface only: `server/suppliers/booking-state.ts:17 SupplierAdapter`. No mock adapter, no S4-001 test (`grep -rn S4-001 tests/` = 0 hits). Task #603 (ADAPT1) queued, no branch. | **SL-6** |
| S4-002 | Supplier timeout/error never drops our search; breaker removes supplier temporarily | `DONE` | `server/suppliers/circuit-breaker.ts`; `tests/server/supplier-circuit-breaker.test.ts` S4-002-1..5. Search-side timeout: S4-019 below. | — |
| S4-003 | Hotel mapping: same hotel grouped, suspicious match to operator queue | `PARTIAL` | Grouping on base: `hotel_group_key()` (migration `021_hotel_groups.sql`) + `tests/server/hotel-groups.integration.test.ts`. Suspicious-match queue is in PR #500/#503, not on base. | **SL-2** |
| S4-004 | Supplier net price through our margin chain; supplier name hidden from sub-agency | `DONE` | `server/suppliers/hotelbeds/search.ts` (`supplierMarkupPercent`); `tests/server/hotelbeds-search.integration.test.ts` S4-016-5 (markup on net) and S4-016-6 (no supplier name, no raw rateKey). | — |
| S4-005 | Price change at booking ⇒ no unapproved booking; failed supplier booking never left open | `PARTIAL` | FX leg done: `server/app.ts:655-661` throws `409 PRICE_CHANGED` on rate drift. Supplier failure leg done: `server/suppliers/recovery.ts` FAILED path releases allotment/credit (`tests/server/supplier-booking-state.integration.test.ts:174`). **Gap:** the supplier *price* drift confirm-with-new-price flow (S4.2) has no test. | **SL-5** |
| S4-006 | Outbound API: bad/missing key 401, over limit 429, customer sees only its products | `PR #497` | OUT1a: API keys, per-key rate limit, product isolation. Not on base. | merge #497 |
| S4-007 | Outbound responses carry no DMC/supplier identity; customer markup applied | `PR #497` | Same PR, second half. | merge #497 |
| S4-008 | Idempotency: repeated booking request with same key ⇒ one booking | `PR #504` | Base has an inbound guard only (`server/app.ts:771` `Idempotency-Key`, `idempotency_keys`). Outbound API customer path is OUT2, PR #504. | merge #504 |
| S4-009 | API customer over credit limit ⇒ booking waiting approval, never auto-approved | `PR #504` | OUT2 credit chain. Credit machinery exists on base (migration `030_credit_limit_approval.sql`, `050_finance_ledger.sql` "awaiting credit approval never posts") but is not wired to an API customer. | merge #504 |
| S4-010 | Credentials stored encrypted; never in logs/screens; every outbound call logged | `PR #585` | #585 (stacked on #339) adds `server/migrations/130_supplier_credentials.sql`, `server/suppliers/credentials.ts`, `credential-routes.ts` + tests `supplier-credentials` (S4-010a) and `supplier-call-log-wiring` (S4-010b). On base, Hotelbeds creds are env vars only (`HOTELBEDS_API_KEY`/`HOTELBEDS_SECRET`) — no vault, no `api_keys` table. | merge #339 then #585 |
| S4-011 | GIATA/JP code matches directly; no code ⇒ scoring; mid score to approval queue | `PR #500` | MAP1: `server/mapping/{engine,service,routes,notice-worker}.ts` + `tests/server/map1-mapping.integration.test.ts`. `server/mapping/` does not exist on base. | merge #500 |
| S4-012 | Unmatched hotel invisible in search and unsellable | `PR #500` | Sale gate inside MAP1. No `S4-012`/sale-gate grep hit in `server/suppliers/...` on base. | merge #500 |
| S4-013 | Daily operator notice for pending matches; urgency at 3/7 days; closes on match/reject | `PR #500` | `notice-worker.ts` in MAP1. | merge #500 |
| S4-014 | Same code on two hotels / extreme price deviation ⇒ suspicious alert | `PR #503` | MAP2 (`feat(map2): suspicious-match alerts and freeze crisis flow`) + follow-up #509 feeds the supplier quote into `supplier_hotels`. | merge #503, #509 |
| S4-015 | Crisis flow: freeze pulls offers from sale, lists affected bookings, writes audit | `PR #503` | Same PR. | merge #503 |
| S4-016 | Customer-side mapping checked and mis-mappings reported | `PR #506` | `test(map3): red specs` — specs only, no implementation yet. | merge #506, then impl |
| S4-017 | Every query logged without personal data; look-to-book and lost-demand consistent | `PARTIAL` | Logging done on base: `server/migrations/093_query_log.sql`, `server/query-log.ts`, `tests/server/query-log.test.ts` S4-017-1..5 (row per search, zero-result flag, no personal data, `booked_booking_id`, insert failure tolerated); operator screen from PR #344 (merged). **Gap:** the look-to-book / lost-demand *report* is #346. | merge #346 |
| S4-018 | Analytics add-on gated: off ⇒ no report, on ⇒ own data only | `PR #346` | LOG1b: `097_query_analytics.sql` (the branch carried 094 before its last renumber), `agencies.query_analytics_addon`, per-day summary. | merge #346 |
| S4-019 | Slow supplier does not delay own results; skipped and event recorded | `DONE` | `tests/server/hotelbeds-search.integration.test.ts:284` (S4-016-3: 3 s skip, own results untouched, S4-019 event) and `:261` (parallel). Event name `supplier.hotelbeds.search_timeout` in `server/suppliers/hotelbeds/search.ts`. Call-log row wiring is #339 (S4-010b). | — |
| S4-020 | Supplier report: latency, timeout/error rate, lost searches; threshold alert | `PR #339` | PERF1: `090_supplier_call_log.sql`, `server/suppliers/call-log.ts`, `tests/server/supplier-call-log.integration.test.ts` (S4-020-1/1b/2), M91 mutant. | merge #339 |
| S4-021 | Cache holds best price only for analysis-selected hotel-dates; others live | `PR #624` | CACHE2: `server/suppliers/search-cache.ts`, `tests/server/cache-selection.integration.test.ts` (selection driven by `query_log` + bookings). No cache module on base. | merge #624 |
| S4-022 | Cached price live-verified before booking; diff ⇒ no unapproved booking | `MISSING` | `grep -rn S4-022 tests/` on base = 0 hits. Issue #571 reserved S4-022 for its scope, but PR #585 delivers only S4-010a/b; #571 is ticked DONE with S4-022 uncovered. | **SL-1** |
| S4-023 | Quote FX locked; booking inside validity uses quote rate, after expiry re-priced | `PR #528` | CACHE1b `book at the frozen quote FX rates`: `server/app.ts`, `tests/server/cache1b-quote-lock.integration.test.ts`, M142/M143. Base has `quotes.fxRateId` and the `PRICE_CHANGED` guard, but no "book at the frozen rate" test. | merge #528 |
| S4-024 | Signature correct at a fixed clock vector; key/secret in no log, error or screen | `DONE` | `tests/server/hotelbeds-client.test.ts:19` (sha256 of key+secret+unix seconds), `:29` (secret absent from errors/logs), `:104` (gzip body still parses). | — |
| S4-026 | RECHECK ⇒ exactly one CheckRate; BOOKABLE ⇒ none; book only after 200 | `DONE` | `tests/server/hotelbeds-client.test.ts:43, :56`; `server/suppliers/hotelbeds/client.ts:195-197`. | — |
| S4-027 | rateKey stored and sent byte-identical | `DONE` | `tests/server/hotelbeds-client.test.ts:69`; quote leg `hotelbeds-search.integration.test.ts:420` (special characters preserved). | — |
| S4-028 | Booking timeout ⇒ `SUPPLIER_UNKNOWN`, no resend; lookup by clientReference confirms | `DONE` | `tests/server/hotelbeds-client.test.ts:80`; chain `tests/server/supplier-booking-state.integration.test.ts:118`; `server/suppliers/recovery.ts:9-10`. | — |
| S4-029 | Lookup finds nothing ⇒ `FAILED` + operator queue, no ledger entry | `DONE` | `tests/server/hotelbeds-client.test.ts:97`; `supplier-booking-state.integration.test.ts:174` (FAILED once: exception row, no ledger entry, allotment and credit released). | — |
| S4-048 | E2E on TEST env: status → search → (CheckRate) → book → cancel, calls logged | `PARTIAL` | Specs exist: `tests/e2e/hotelbeds-integrations.e2e.mjs:70,82,93` (S4-048g) and `:103,138` (S4-048h); `tests/e2e/hotelbeds-search.e2e.mjs`. **Gap:** `grep -c hotelbeds .github/workflows/bed4book-web-ui.yml` = 0, so neither file runs in CI. The full live-TEST chain also needs a real Hotelbeds TEST account (currently mocked). | **SL-4** |

---

## 3. PR / issue state used for this table

All PRs below are **OPEN** at the time of writing (`gh pr view <n> --json state`):

| PR | Head / title | Covers |
| --- | --- | --- |
| #497 | OUT1a — outbound API v1: keys, rate limit, product isolation, markup | S4-006, S4-007 |
| #500 | MAP1 — mapping engine with sale gate and daily notice | S4-011, S4-012, S4-013 |
| #503 | MAP2 — suspicious-match alerts, freeze crisis flow | S4-014, S4-015 |
| #509 | MAP2b — feed the supplier quote into `supplier_hotels` | S4-014b |
| #504 | OUT2 — idempotent booking + credit-approval chain | S4-008, S4-009 |
| #506 | MAP3 — red specs for customer-side mapping check | S4-016 |
| #339 | PERF1 — supplier call log, performance report, late-call alert | S4-010b, S4-019, S4-020 |
| #585 | S4-010 credentials encrypted at rest (stacked on #339) | S4-010a |
| #346 | LOG1b — query analytics: demand, lost demand, look-to-book | S4-018 |
| #624 | CACHE2 — analysis-selected supplier offer cache | S4-021 |
| #528 | CACHE1b — book at the frozen quote FX rates | S4-023 |

Numbers that matter for merge order:

1. #339 must land before #585 (stacked, both add `supplier_call_log`).
2. #500 before #503/#509 (mapping tables).
3. #506 is specs-only; S4-016 stays `PARTIAL` after it merges.

---

## 4. Slice plan (6 slices)

Ordered by risk to a live supplier pilot, then by cost of delay.

**SL-1 — S4-022 cached price live re-check (only true `MISSING`).**
Smallest useful slice. A booking made from a cached/shown price must call the supplier for a live
price right before submit; a diff returns `409 PRICE_CHANGED` with the new price and books nothing.
Reuses the existing `PRICE_CHANGED` path in `server/app.ts:655-661` and the CheckRate call in
`server/suppliers/hotelbeds/client.ts:185`. Work: one red test with a registered mutant, then wire
the check into the quote-booking flow. Note for the owner: #571 claimed this ID but shipped only
S4-010, so the ID is free.

**SL-2 — merge the mapping chain (#500 → #509 → #503) and re-verify S4-003.**
Three PRs already carry S4-011..S4-015. The slice is merge order plus a check that suspicious-match
alerts reach the same operator queue that S4-003 names. Nothing new to write unless the merge
conflicts.

**SL-3 — merge the outbound API pair (#497 + #504) as one vertical.**
S4-006/007/008/009 only make business sense together: keys and isolation without idempotency and the
credit chain would let an API customer double-book or bypass approval. Merge #497, then #504, then
run the exact-head server gate.

**SL-4 — wire the Hotelbeds e2e specs into CI (S4-048).**
`tests/e2e/hotelbeds-integrations.e2e.mjs` and `hotelbeds-search.e2e.mjs` exist but no workflow runs
them. Add a job (or extend `bed4book-web-ui.yml`) that starts the server and runs both. Until then
S4-048g/h are decorative. A live TEST-account variant stays out of scope until the owner supplies
credentials.

**SL-5 — close the supplier price-drift leg of S4-005.**
FX drift is covered; supplier price drift is not. Add a test: supplier returns a higher net at
booking time ⇒ user sees the new price and the difference, and no booking exists without that
confirmation. Depends on SL-1 (same re-check call).

**SL-6 — adapter contract + mock supplier (S4-001, issue #603).**
The `SupplierAdapter` interface exists; no mock adapter and no end-to-end flow test. A mock supplier
would also let S4-048 run in CI without Hotelbeds credentials, so SL-6 unblocks SL-4's live variant.

Optional 7th slice, only if the owner wants it: S4-020 threshold alert tuning (part of #339) after a
real week of supplier latency data.

---

## 5. How to re-verify this table

```bash
git fetch origin claude/clever-thompson-awnwcc
B=origin/claude/clever-thompson-awnwcc

# covered IDs on base (empty output = not covered)
for id in S4-001 S4-010 S4-022; do echo "== $id"; git grep -n "$id" "$B" -- tests/ ; done

# mapping engine must be absent on base
git ls-tree -r --name-only "$B" server/mapping/ | head        # expect no output

# e2e wiring
git grep -c hotelbeds "$B" -- .github/workflows/               # expect no output

# PR state
for p in 339 585 497 500 503 504 506 346 624 528; do
  printf "#%s " "$p"; gh pr view "$p" --json state --jq .state
done
```

Every line in §2 above came from one of these commands plus a direct read of the named test or
module.

---

## 6. Known traps for the next worker

- Issue #583 lists `S4-001..S4-026`. The spec has no S4-025, and it adds S4-048. Do not invent rows
  to match the issue text.
- #571 is ticked DONE but S4-022 is not implemented and not tested. Do not copy "#571 covers S4-022"
  into a later doc without re-running the grep.
- `S4-019` is genuinely done on base (test `:284`), but its *call-log row* is #339. Split the two when
  reporting, or the status flips depending on which half you look at.
- Several supplier integration tests are gated with `const skip = !process.env.DATABASE_URL`, so a
  plain `node --test` run reports them as skipped, not passed. That is not a regression.
- `docs/analysis/API_OUT_v1.md` already records that no `/v1` surface exists on base and that a
  gateway is the build path for S4.3; reuse it instead of re-deriving it.
