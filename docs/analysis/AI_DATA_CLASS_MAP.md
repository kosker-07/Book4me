# AI data-class map — which agent sends which data class (S2-A4-AC03)

Task #1396 (OPS/AI gap for PR #1395). Docs-only analysis; no `server/`, `web/` or spec edit.

**Measured at** `feature/ai-router-2b` @ `3754f296` (PR #1395 head on 2026-11-28T12:40Z). The task body
named `0353343b`; the branch has moved since, so every line below was re-read at `3754f296`.

**Spec:** `docs/BED4BOOK_Sartname_Ek_S2_AI_Hizmeti.md` — S2-A4-AC03 at line 79, S2-A3-AC03 at line 62.
The rule: a provider is never sent a class it is not cleared for, so a run must declare the class of the
data its tools can return.

## How the class is chosen at this head

- `DataClass` = `public | tenant-commercial | guest-personal` (`server/ai/router.ts:15`).
- `eligibleProviders()` drops every provider whose `dataClasses` lacks the requested class
  (`router.ts:120-126`); with no eligible provider the run waits in the queue instead of failing
  (S2-A4-AC04, `187_ai_runs_queued_status.sql`).
- The class enters the router through `RoutedClientOptions.dataClass` (`router.ts:292-295`, used at
  `:329`), defaulting to `public` (the narrowest clearance) when a caller omits it.
- Three production call sites pass one, so the default is never used today:

| call site | class source |
|---|---|
| `server/ai/agents/runner.ts:51-54` | `dataClassForAgent(id)` — derived from `TOOL_MAP` |
| `server/ai/agents/4desk.ts:84-86` | hardcoded `"guest-personal"` |
| `server/ai/agents/4scout.ts:79-81` | hardcoded `"tenant-commercial"` |

`dataClassForTools()` (`server/ai/agents/tools-map.ts:40-42`) answers `guest-personal` when the tool set
contains `getBooking`, `listBookings` or `getInboxEmail` (`GUEST_READING_TOOLS`, `:32-33`); every other set
is `tenant-commercial`.

## What the guest-reading tools actually return

- `getBooking` / `listBookings` use one shared column list (`server/ai/tools/platform.ts:62-63`):
  `booking_no, status, check_in, check_out, total, currency, hotel_name, room_name, agency_name`. **No
  guest name, no guest contact, no mail body.** They are booking metadata, i.e. tenant-commercial.
- `getInboxEmail` (`platform.ts:102-107`) returns `to_address, from_address, subject, text_body
  …` — the mail body is guest-personal. This is the only platform tool that carries guest data.
- `findRecord` (ATLAS, `server/ai/tools/atlas.ts`) is added to the owner assistant only and returns the
  record kinds listed in `docs/analysis/ATLAS_FIND_CASES.md` (PR #1368, still open); its booking kind omits guest contact.
- 4DESK tools (`server/ai/tools/desk.ts:123-126`) select `guest_first_name`, `guest_last_name` — genuinely
  guest-personal.
- 4SCOUT tools (`server/ai/tools/scout.ts:78-159`) read `query_log` aggregates (`region_id`, `hotel_id`,
  counts, prices) — tenant-commercial, no personal data.
- 4YIELD tools (`server/ai/tools/yield.ts`) are price benchmarks and margin proposals — tenant-commercial.

## The map

Required class = the class of the data the tool set can actually return.

| agent id | entry point (file:line) | tools (from `tools-map.ts:13-23`) | data returned | required class | class PR #1395 sends | match |
|---|---|---|---|---|---|---|
| owner-assistant | `server/ai/owner-routes.ts:15` | READ + `flagBooking` + ATLAS `findRecord` | bookings, agencies, approvals, stats + **mail body** | guest-personal | guest-personal (`runner.ts:54`) | Y |
| reservations | `server/ai/jobs.ts:21-30` inbound-mail queue | READ + `changeBookingStatus` + `flagBooking` + `draftReply` | same + **mail body** | guest-personal | guest-personal | Y |
| accounting | same queue | READ + `requestRefund` + `draftReply` | same + refund amounts | guest-personal | guest-personal | Y |
| contracts | same queue | READ + `draftReply` | same + **mail body** | guest-personal | guest-personal | Y |
| support | same queue | READ + `flagBooking` + `draftReply` | same + **mail body** | guest-personal | guest-personal | Y |
| pricing | `PLATFORM_AGENTS` (`registry.ts:12`), no caller at this head | `getBooking`, `listBookings`, `getAgencySummary`, `getDailyStats` | booking metadata + prices only, **no guest field** | tenant-commercial | guest-personal | Y (over-declared) |
| operations | `PLATFORM_AGENTS` (`registry.ts:13`), no caller at this head | READ + `flagBooking` + `changeBookingStatus` | same + **mail body** | guest-personal | guest-personal | Y |
| integrations | `PLATFORM_AGENTS` (`registry.ts:14`), no caller at this head | `getDailyStats`, `listOpenApprovals` | counts only | tenant-commercial | tenant-commercial | Y |
| 4yield | `PLATFORM_AGENTS` (`registry.ts:15`); tools from `yieldTools()` | `listPriceBenchmark`, `listYieldSuggestions`, `proposeMarginChange`, `proposeDiscount` | prices, margins | tenant-commercial | tenant-commercial | Y |
| 4desk | `server/ai/agents/4desk.ts:60` `runDeskAgent` | `deskTools()` | **guest first/last name**, booking flags | guest-personal | guest-personal, hardcoded `:86` | Y (not derived) |
| 4scout | `server/ai/agents/4scout.ts:56` `runScoutAgent` | `scoutTools()` | `query_log` aggregates | tenant-commercial | tenant-commercial, hardcoded `:81` | Y (not derived) |
| tenant assistant | — | — | — | — | — | n/a: no such module on this branch |

12 rows: 11 agents, 9 of which derive the class from their tools, 2 hardcode it. **No row under-declares**,
so S2-A4-AC03 holds for every reachable path. One row (`pricing`) over-declares.

## Findings

**F1 — `GUEST_READING_TOOLS` over-classifies booking metadata (safe, but wrong model).**
`getBooking` and `listBookings` are listed as guest-reading (`tools-map.ts:33`), yet the platform SQL
returns no guest column (`platform.ts:62-63`). Consequence: `pricing` (and any future agent that only
reads bookings) is pinned to guest-personal and can never run on a tenant-commercial-only provider, even
though it sends no guest data. The class model also cannot express "booking metadata vs guest contact",
which is the distinction S2-A4-AC03 is about. Test `tests/server/ai-router.integration.test.ts:536` pins
`getBooking → guest-personal`, so a change must move that assertion with it.

**F2 — 4DESK and 4SCOUT hardcode the class instead of deriving it** (`4desk.ts:86`, `4scout.ts:81`).
Correct today, but a new tool added to `deskTools()`/`scoutTools()` will not move the class. No test
asserts either literal.

**F3 — an explicit model or API key bypasses the router, and with it the class filter.**
`runner.ts:51` (`options.model || options.apiKey ? null : routedAgentModel(...)`) and the same guard at
`4desk.ts:84` / `4scout.ts:79` mean a caller that passes `apiKey` or `model` calls a provider directly.
S2-A4-AC03 then does not apply at all. Today `owner-routes.ts:15` and the job worker pass neither, so the
hole is latent, not open.

**F4 — the class is derived from `TOOL_MAP`, not from the tool list the runner actually uses.**
`dataClassForAgent(id)` reads `TOOL_MAP[id]` (`tools-map.ts:45-49`) while `toolsForAgent()` appends
`atlasTools()` for the owner assistant (`:29`). Harmless here (that agent is already guest-personal), but
the derivation is not tool-set-faithful; a future agent that gains a guest-reading tool only through the
appended set would be under-declared.

**F5 — test coverage is one agent deep.** Only the owner assistant has an end-to-end class test
(`S2-A4-T05i`, `ai-router.integration.test.ts:522-539`) plus the provider-filter test (`S2-A4-T05g`,
`:482-499`) and the `dataClassForTools` unit (`:534-536`). There is no test that asserts the class of
`reservations`, `accounting`, `contracts`, `support`, `operations`, `pricing`, `integrations` or `4yield`,
and none for the two hardcoded values.

**F6 — "tenant assistant" from the task brief does not exist at this head.** No
`tenantAssistant` / `runTenantAssistant` symbol on `feature/ai-router-2b`; tenant-scoped assistants live
in other PRs (#522 `server/ai/assistant-scope.ts`, #1395 does not add one). Recorded as n/a, not a gap.

## Gaps to hand to the code lane

| id | gap | fix sketch |
|---|---|---|
| G1 | `GUEST_READING_TOOLS` lists booking metadata | keep `getInboxEmail` only, or split `booking-metadata` out of `guest-personal`; move test `:536` |
| G2 | 4DESK/4SCOUT hardcoded class | derive from `dataClassForTools(tools)`; add a literal assertion per agent |
| G3 | `options.apiKey` / `options.model` bypass the class filter | refuse a class-bearing run when an override is present, or route the override through `eligibleProviders` |
| G4 | no per-agent class test | table-driven test over `PLATFORM_AGENTS` asserting `dataClassForAgent(id)` |
| G5 | class derived from `TOOL_MAP` only | derive from `toolsForAgent(id, db).map(t => t.name)` |

## Evidence index

- Class plumbing: `server/ai/router.ts:15`, `:120-126`, `:292-295`, `:329`; `server/ai/agents/tools-map.ts:32-49`;
  `server/ai/agents/runner.ts:51-56`.
- Data carriers: `server/ai/tools/platform.ts:62-63` (booking columns), `:102-107` (mail body),
  `server/ai/tools/desk.ts:123-126` (guest names), `server/ai/tools/scout.ts:78-159` (query_log).
- Entry points: `server/ai/owner-routes.ts:15`, `server/ai/jobs.ts:21-30`, `server/ai/agents/registry.ts:6-17`.
- Tests: `tests/server/ai-router.integration.test.ts:482-499` (S2-A4-T05g), `:522-539` (S2-A4-T05i),
  `tests/server/ai-agents.integration.test.ts:72-75` (a run declares the class its tools need).
