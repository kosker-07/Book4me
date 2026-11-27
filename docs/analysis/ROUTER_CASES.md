# ROUTER-CASES — S2 A4 Model Router, worked cases

Measured head: PR **#1234** `feature/ai-router-1` @ **`84e6d0a1`**, base `claude/clever-thompson-awnwcc`.
Method: read the PR diff and its test file only (`server/ai/router.ts`, migration `169_ai_providers.sql`,
the three agent entry points, `tests/server/ai-router.integration.test.ts`). No `server/` or `web/` change
in this doc. Spec: `docs/BED4BOOK_Sartname_Ek_S2_AI_Hizmeti.md` §A4, heading at line 67, acceptance criteria
lines 77-81, test IDs line 83.

Verdict vocabulary: **PASS** = the behaviour is implemented and a test asserts it; **PARTIAL** = implemented
but only partly observed; **FAIL** = spec says one thing, the head does another; **MISSING** = no code path
exists at this head; **untested** = code path exists but no test in this PR covers it.

## 1. What the head adds

| Piece | Where |
| --- | --- |
| Closed paid-provider set (`anthropic`, `deepseek`) and guard | `server/ai/router.ts:11-12` |
| Catalogue table, CHECK on the id, no key column | `server/migrations/169_ai_providers.sql:3-12`, seed `:15-17` |
| Route record on the run (`provider`, `attempts`) | `169_ai_providers.sql:20-21`, write `router.ts:232-235` |
| Cheap-to-expensive walk with abort, timeout, quality gate | `router.ts:119-166` |
| Eligibility filter (enabled, paid, `[startTier, maxTier]`) | `router.ts:93-100` |
| Tier helpers (`tierForModel`, `highestTier`) | `router.ts:180-191` |
| Operator get/put provider list, no key field | `center-routes.ts:243-256` |
| Routed client for every agent entry point | `router.ts:260-287`, `:289-323` |
| Per-call price by the provider that answered | `model.ts` `ModelReply.provider`, `store.ts` `addUsage(..., provider)` |

## 2. Case table

| ID | Case | Input / trigger | Expected (spec) | Observed at `84e6d0a1` | Verdict | Test |
| --- | --- | --- | --- | --- | --- | --- |
| RC01 | Cheapest first | both providers enabled, both healthy | AC01 line 77: cost order, single router | `eligibleProviders` sorts by `cost_rank`, then `sort_order`, then id (`router.ts:93-100`); the cheap one wins | PASS | S2-A4-AC01 (`ai-router.integration.test.ts:72`) |
| RC02 | Disabled cheapest provider | `deepseek` disabled | AC01: only enabled providers | disabled row filtered out, `anthropic` answers | PASS | AC01 second block (`:84-90`) |
| RC03 | Provider down (error) | cheap provider throws `AI_PROVIDER_500` | AC02 line 78: escalate on error | next eligible provider answers, attempt 1 `ok:false` with the error | PASS | AC02 (`:101`) |
| RC04 | Provider timeout | cheap provider never answers, `timeoutMs: 25` | AC02: escalate on timeout | abort fires, attempt error `AI_TIMEOUT`, next provider answers | PASS | AC02 (`:114-123`), AC02c (`:164`) |
| RC05 | Cancelled, not left billable | same as RC04 | AC02: no runaway call | one `AbortController` per attempt, `signal` passed into the client, `timedOut:true` | PASS | AC02c (`:164-186`) |
| RC06 | Late reply after timeout | provider ignores the abort and answers later | AC02 + AC05: usage still metered | `onLateUsage` hook bills the tokens, marks `lateReply`, re-writes the trail | PASS | AC02e (`:188`, DB-gated) |
| RC07 | Quality/validation escalate | `accept()` returns false for the cheap model | AC02: failed validation/quality escalates | cheap attempt fails with `AI_LOW_CONFIDENCE`, next provider answers | PASS | AC02 third block (`:126-133`) |
| RC08 | No uncontrolled retry | every provider fails | AC02: no endless retry | each candidate is tried once, then `AllProvidersFailedError` (`router.ts:160`) | PASS | AC02b (`:136`), T05e (`:422`) |
| RC09 | DMC max tier | `maxTier: 1`, tier-1 provider fails | AC03 line 79: DMC cap never exceeded | tier-2 provider is never called; `AllProvidersFailedError` with one attempt | PASS | AC02b (`:136`), mutation M322 |
| RC10 | Cap source for a DMC run | agent row names `deepseek-chat` | AC03: cap follows the DMC configuration | `tierForModel` maps the row model to its tier and becomes `maxTier` (`router.ts:270`); a disabled provider grants no cap | PASS | AC02f (`:229`) |
| RC11 | Cap source for a platform run | platform agent (`runner.ts`) | AC03: platform never above its own cap | `runner.ts` passes no `capModel`, so the cap falls back to `highestTier` — the platform may escalate to the dearest provider. Defensible (platform is uncapped by design) but it is a decision, not a test | PARTIAL | untested |
| RC12 | Higher start tier for a task type | `startTier: 2` | AC02: task type may start higher, still capped | starts on the tier-2 provider; `eligibleProviders` clamps `startTier` to the cap | PASS | AC02b second block (`:149-158`) |
| RC13 | No free model, no BYOK id | `openai`, `ollama`, `free`, `""` | AC01: free/BYOK cannot be configured | `parseProviderSettings` answers `INVALID_AI_SETTING`; the migration CHECK and `isPaidProvider` enforce the same closed set | PASS | AC01b (`:92`), T08 (`:267`) |
| RC14 | Key-shaped field in the operator list | body with `apiKey` | AC01: no BYOK | exact key set `id/enabled/order/costRank`; any other key is `INVALID_AI_SETTING`; the GET view exposes no key field | PASS | AC01b (`:97`), T08 (`:282`) |
| RC15 | Operator enable/order | PUT reorders and disables one | §A4: operator owns add/remove/order/enable | rows saved, audited as `update`/`ai_providers`, response is the new list | PASS | T08 (`:267-285`) |
| RC16 | No eligible provider | only a tier-2 provider, cap 1 | AC04 line 80: fail closed, no silent fallback | `NoProviderError("AI_NO_PROVIDER")` (`router.ts:66-68`, thrown `:121`) | PASS | AC02b third block (`:158-162`) |
| RC17 | Fail closed → queue + operator alert | same as RC16 in production | AC04: job queued, authorised operator alerted | no caller catches `NoProviderError` (`git grep AI_NO_PROVIDER server/` = the throw only); no queue write, no alert, no run row is even opened | **FAIL** | untested |
| RC18 | Empty catalogue (pre-169 DB or all rows deleted) | `ai_providers` empty | AC01/AC04: one router, no silent fallback | `createRoutedModelClient` falls back to the legacy `createModelClient` (`router.ts:265-267`) instead of failing closed. Reasonable for an un-migrated DB, but "all rows removed" is indistinguishable from "not migrated" | PARTIAL | untested |
| RC19 | Escalation trail on the run | cheap fails, dear answers | AC05 line 81 + T05 | `ai_runs.provider` + `attempts[]` written by `recordRoute` | PASS | T05 (`:248`), T05b (`:333`), T05c (`:358`) |
| RC20 | Run dies after its model calls | throw after the calls | T05d: the route is still stored | `routedAgentModel.record` runs in a `finally` block (`runner.ts`, `4desk.ts`, `4scout.ts`) | PASS | T05d (`:381`) |
| RC21 | Run where every provider fails | both fail | T05e: the attempt trail is still stored | `attempts` collected in `onAttempt`, written even when `last` is null | PASS | T05e (`:422`) |
| RC22 | Per-attempt metering into the ledger | escalated call | AC05: every attempt measured through A2, idempotent ledger | the answering call is priced by the provider that answered (`store.ts` `addUsage`, `cost` `aiCostEur(model, in, out, provider)`), late usage billed (RC06). Failed attempts carry no ledger row because they billed nothing. The three entry points pass `onLateUsage` only, never `onAttempt` ("mocked until #1198") | PARTIAL | AC02e (`:188`), T05b (`:333`) |
| RC23 | Data class `public / tenant-commercial / guest-personal` | a guest-personal request on a provider not cleared for it | AC03 line 79: data-class limits never exceeded | no data-class column, no data-class filter: `git grep "guest-personal\|dataClass\|data_class" server/` = 0 hits on this head | **MISSING** | untested |
| RC24 | Quota interplay — platform caps | platform cap exhausted | §A4 "kota %100 ise yeni AI çağrısı yapılmaz"; A2 AC03 line 46 | pre-run gate `checkPlatformBudget` (`runner.ts:37-42`) halts the run with `platform_budget_exceeded` before any model call. Untouched by this PR; not re-checked between attempts | PASS (pre-existing) | not in this PR's suite |
| RC25 | Quota interplay — per-agent daily tokens | agent token budget reached mid-run | A2: stop at the cap | `runAgent` re-reads `tokensUsedToday` after each model call and stops with `budget_exceeded`; a multi-step run can finish one escalation above the cap | PARTIAL | not in this PR's suite |
| RC26 | Quota interplay — monthly DMC quota | DMC at 80 % / 100 % | A2 AC03 line 46, §A4 last bullet | no monthly quota table, no `AI_QUOTA_EXCEEDED` code at this head (`git grep` = 0), so a DMC's 100 % stop cannot be observed | **MISSING** | untested |
| RC27 | Escalation cost visibility | escalated run | A2 T02: escalation metering | priced per answering provider; `ai_runs.provider` is stored, but `budget.ts todaysSpend()` prices by model only (`aiCostEur(model, in, out)` with no provider) — correct only while the per-model price table is provider-unique (it is today: `claude-*` vs `deepseek-*`) | PASS (today) | T05b (`:333`) |
| RC28 | Mutation coverage for the spec's M01/M02 | — | §A4 line 83: M01 max-tier, M02 data-class | this PR ships `M321` (cost order reversed) and `M322` (max tier removed). The spec's M02 (data-class check removal) has no counterpart, because RC23 has no code to mutate | PARTIAL | `infra/mutations/M321.mjs`, `M322.mjs` |

## 3. Findings for the #1234 review

- **F1 (blocker for AC04).** Fail-closed stops at the error: `NoProviderError` is thrown and nobody
  catches it, so nothing is queued and no operator alert is written. The spec's AC04 asks for both. The
  cheapest fix is one `catch (NoProviderError)` at each entry point that enqueues the prompt and writes an
  owner alert, plus a test.
- **F2 (blocker for AC03 second half).** Data classes are absent from the catalogue and from the route
  request. `169_ai_providers.sql` has `tier`, `cost_rank`, `sort_order`, `enabled` — no
  `allowed_data_classes`, and `RouterRequest` carries no data class. AC03 and the spec's T05-data-class
  cannot pass; M02 cannot exist.
- **F3 (observation).** Platform runs take `highestTier` as their cap. If the intent is "platform is
  uncapped", fine; if the intent is "platform may also be capped per agent row", `runner.ts` needs the
  `capModel` the other two entry points already pass (RC11).
- **F4 (observation).** The empty-catalogue fallback (RC18) is the only path that can still use the legacy
  client. Worth a comment: after migration 169 the operator list always has two rows, so "empty" means
  "not migrated".
- **F5 (documentation).** Mutation numbers here are `M321`/`M322`, not the spec's `S2-A4-M01`/`M02`. When
  the CI-3 baseline gains the data-class mutation, the mapping should be written down once.

## 4. Answer for the VERIFY of #1234

Nine of the ten spec test IDs have a test at this head except the data-class one:

| Spec ID | Case rows | Status |
| --- | --- | --- |
| `S2-A4-T01` cost order | RC01, RC02 | covered (AC01) |
| `S2-A4-T02` error/timeout escalation | RC03-RC05 | covered (AC02, AC02c) |
| `S2-A4-T03` validation/quality escalation | RC07, RC08 | covered (AC02) |
| `S2-A4-T04` DMC max tier | RC09-RC12 | covered (AC02b, AC02f), M322 |
| `S2-A4-T05` guest-personal rejection | RC23 | **not covered** — no data-class code |
| `S2-A4-T06` fail-closed queue + alert | RC16, RC17 | throw covered, queue/alert **not covered** |
| `S2-A4-T07` task-type start tier | RC12 | covered as a unit (`startTier`), no production caller |
| `S2-A4-T08` provider enable/order + free/BYOK refusal | RC13-RC15 | covered |
| `S2-A4-T09` escalation ledger/approval | RC19, RC22, RC27 | partly covered (trail + price, no approval tie-in) |
| `S2-A4-M01` / `M02` | RC28 | M321/M322; data-class mutation does not exist |

Six of the fifteen tests in `ai-router.integration.test.ts` are DB-gated (`skip = DATABASE_URL not set`), so
a reviewer reading a green non-DB run has seen only the unit half.
