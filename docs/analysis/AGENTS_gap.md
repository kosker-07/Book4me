# AG-GAP — Eight named AI agents vs S2 spec, Phase 8a+ and #296

Spec: `docs/BED4BOOK_Sartname_Ek_S2_AI_Hizmeti.md` (A1–A4, binding annex, accepted by Claude from
issue #60 `[CLAUDE][TECH LEAD] OWNER DECISIONS — AI service, FINAL`, 15 Nov 2026).
Plan slot: `docs/BED4BOOK_IS_PLANI.md` Phase **8a** (MA1, AIC1) and Phase **8a+** (AG1..AG8, owner
decision 20 Nov 2026).
UI contract: issue **#296** — AI Center grid of square cards, named icons, chat drawer,
"Coming soon" for agents without a backend.
Runtime dependency: issue **#294** (closed) and PR **#485** MA1 (merged).
Base measured: `claude/clever-thompson-awnwcc` @ **`a2b742e`** (24 Nov 2026).

Lane: analysis only. This document changes no `server/` or `web/` file.
Naming: visible display names carry no `4` (owner decision, 25 Nov 2026, #813). Internal ids
(`4desk`, `4yield`, ...) are unchanged and always written as code.

Status legend:

| Token | Meaning |
|---|---|
| **BASE** | Code, migration and tests exist on base `a2b742e` |
| **PR** | Implemented only on an open PR branch (not on base) |
| **PARTIAL** | Some pieces on base, the agent is not reachable end to end |
| **MISSING** | No code, no migration, no test anywhere |
| **N/A** | Document-level criterion, no code expected |

---

## 1. Headline

Five of the eight named agents have no working path at base `a2b742e`. Only ATLAS and SCOUT are
complete, and DESK is half-landed: the agent module and its migration exist, but the agent is
absent from `PLATFORM_AGENTS` and from `TOOL_MAP`, so the runtime cannot dispatch it.

Worse than the missing agents is a **naming split** in the UI. `web/ai-agent-icons.js` maps the eight
card names to agent ids, and four of those ids point at *legacy* platform agents, not at the named
agent:

```
{ name: 'YIELD',  id: 'pricing' }      // not 4yield
{ name: 'DESK',   id: 'reservations' } // not 4desk
{ name: 'LEDGER', id: 'accounting' }   // not 4ledger
{ name: 'LINK',   id: 'integrations' } // not 4link
{ name: 'CARE' }                       // no id at all
```

So a card can look "On" while the AI Center is driving a legacy agent with a different tool
allowlist and a different system prompt. This is the single highest-risk item in this table.

Two S2 annex areas are entirely unbuilt at base: the **provider-neutral Model Router (A4)** and the
**per-DMC monthly quota / tier / price (A1, A2)**. Neither has a table, a route or a test.

---

## 2. Agent-by-agent table

Evidence column names the concrete file, migration or test at base `a2b742e`, or the PR that holds
it. "Issue" is the open task that owns the remaining work.

| # | Agent | UI id expected | Seeded id at base | Status | Evidence | Issue |
|---|---|---|---|---|---|---|
| AG1 | **ATLAS** management assistant | `owner-assistant` | `owner-assistant` (033) | **BASE** | `server/ai/agents/registry.ts` (first entry), `server/ai/tools/platform.ts`, `tests/server/ai-ma1.test.ts` (22 tests), `tests/server/ai-owner.integration.test.ts`, `tests/server/agent-platform.test.ts` | #294 closed, #485 merged |
| AG2 | **GUARD** allotment + credit guard | `4guard` | none | **PR** | PR **#350** (draft, `feature/jarvis-l-ag2-4guard` @ `5b69ade`): `server/ai/agents/4guard.ts`, `server/ai/tools/guard.ts`, `094_ai_4guard.sql`, `tests/server/ai-agent-4guard.test.ts` | #330 (PR #350) |
| AG3 | **DESK** reservations follow-up | `4desk` | `4desk` (101) | **PARTIAL** | On base: `server/ai/agents/4desk.ts`, `server/ai/tools/desk.ts` (`DESK_AGENT_ID = "4desk"`), `101_ai_agent_4desk.sql`, `tests/server/ai-agent-4desk.test.ts`. **Not** in `PLATFORM_AGENTS` nor `TOOL_MAP`, so `runPlatformAgent("4desk")` throws `UNKNOWN_AGENT` (`server/ai/agents/runner.ts:14`). Daily list on PR **#544** (`feature/ag3-4desk-daily-list`): `tests/server/ag3-desk-agent.integration.test.ts` | #331 closed, #533 closed, #544 open |
| AG4 | **LEDGER** finance | `4ledger` | none | **PR** | PR **#445** (`feature/ag4-4ledger` @ `23c1a97`): `server/ai/agents/4ledger.ts`, `server/ai/tools/ledger.ts`, `127_ai_agent_4ledger.sql`, `tests/server/ai-agent-4ledger.test.ts` (317 lines) | #332 open |
| AG5 | **LINK** supplier monitor | `4link` | none | **MISSING** | No agent file, no tool file, no migration. Source table `supplier_call_log` does not exist at base (no migration creates it). `web/ai-agent-icons.js` maps LINK to legacy `integrations` | #333 open (queued) |
| AG6 | **SCOUT** search analytics | `4scout` | `4scout` (095) | **BASE** | `server/ai/agents/4scout.ts`, `server/ai/tools/scout.ts`, `095_ai_agent_4scout.sql`, `tests/server/ai-agent-4scout.test.ts`, PR #471 fixed DeepSeek-only provider; source table `query_log` exists (`093_query_log.sql`) | #334 closed |
| AG7 | **YIELD** price + margin suggestions | `4yield` | `4yield` (096) | **BASE** | `server/ai/agents/4yield.ts`, `server/ai/tools/yield.ts`, `096_ai_4yield.sql` (also `ai_agent_grants`), `tests/server/ai-agent-4yield.test.ts`. **Not** in `PLATFORM_AGENTS`/`TOOL_MAP` either — same dispatch gap as DESK; grants lookup at `4yield.ts:191` | #335 closed |
| AG8 | **CARE** CRM | `4care` | none | **PR** | PRs **#564** (slice A), **#565** (slice B), **#590** (slice C, `feature/ag8-4care-c` @ `131_ai_agent_4care.sql`). Depends on Phase 8c CRM1–CRM5 | #568 open |

### 2.1 Dispatch gap shared by DESK and YIELD

`server/ai/agents/registry.ts` declares `PLATFORM_AGENTS` with nine ids (`owner-assistant`,
`reservations`, `accounting`, `contracts`, `support`, `pricing`, `operations`, `integrations`,
`4yield`). It contains neither `4desk` nor `4scout`. `4scout` is reachable through its own
`runScoutAgent` export and its own test, but not through the generic runner.

`server/ai/agents/tools-map.ts` declares `TOOL_MAP` the same way. `toolsForAgent` throws
`UNKNOWN_AGENT` for any id outside that record other than `4yield`, which has its own branch.

Consequence: the AI Center card for DESK or SCOUT cannot start a run through the platform
runner. Any fix must add them to both `PLATFORM_AGENTS` and `TOOL_MAP`, and every entry must keep
the byte-exact `TOOL_RISKS` value (the guard in `makePlatformAgent` throws `INVALID_TOOL_RISK`).

### 2.2 UI id mapping (issue #296 contract)

| Card | Mapped id at base | Correct target | Gap |
|---|---|---|---|
| ATLAS | `owner-assistant` | `owner-assistant` | none |
| GUARD | `4guard` | `4guard` | agent missing at base (PR #350) |
| YIELD | `pricing` | `4yield` | **wrong agent** |
| DESK | `reservations` | `4desk` | **wrong agent** |
| LEDGER | `accounting` | `4ledger` | **wrong agent** |
| LINK | `integrations` | `4link` | **wrong agent** + agent missing |
| SCOUT | `4scout` | `4scout` | none |
| CARE | *(no id)* | `4care` | no id, no agent at base |

`web/ai-center.js:102` renders `ai.comingSoon` for every agent except `owner-assistant`, so the
drawer already has the "Coming soon" branch #296 step 2 asks for. The problem is the id it is
called with.

Note for step 2 of #296: `tests/e2e/ai-center-grid.e2e.mjs` asserts `cards.count() === 8` and
expects the ATLAS card to show `On`, `Pending approvals · 1`, `Tokens today · 1,234` and
`Cost today · —`. Any id remap must keep those eight cards in the grid.

---

## 3. S2 annex gap table (A1–A4)

The S2 annex is binding and predates all eight agents. It defines the platform rules every agent
must obey. This section measures those rules, not the agents.

### A1 — DMC authorisation, package, quota, tier, price

| Requirement | Test id | Status | Evidence at `a2b742e` |
|---|---|---|---|
| AI as a package × module matrix row | `S2-A1-T01` | **MISSING** | `server/permissions.ts:7` `MODULES` has nine entries and no `"ai"`. No `ai` toggle, no package row |
| Operator opens/closes AI per DMC; closed → 404 | `S2-A1-T01` | **PARTIAL** | `ai_agents.enabled` exists (033) and `center-routes.ts` gates role scope, but there is no per-DMC AI switch; the gate is operator-role only |
| Monthly quota per DMC | `S2-A1-AC02` | **MISSING** | Only `ai_agents.daily_token_budget` (per agent, not per DMC, not monthly). No quota column, no quota route |
| Maximum model tier per DMC | `S2-A1-AC02` | **MISSING** | No tier column anywhere; `server/ai/model.ts` has no tier concept |
| Per-DMC / per-package price set by the owner | `S2-A1-AC02` | **MISSING** | No price column on `ai_agents`, `agencies` or `packages`; no route writes one |
| DMC cannot change price/tier/providers | `S2-A1-AC03` | **N/A→PARTIAL** | True by absence: there is nothing to change. Not testable as written |
| No BYOK, no free model | `S2-A1-T05` | **PARTIAL** | DMC has no key input anywhere (good), but `model.ts:61` accepts `ANTHROPIC_API_KEY` / `DEEPSEEK_API_KEY` from env with no operator-managed provider registry, so the "operator adds providers" half is missing |
| Settings changes audited | `S2-A1-AC04` | **PARTIAL** | `ai_agents` PATCH writes audit; no AI-module, quota, tier or price setting exists to audit |
| Mutation `S2-A1-M01` caught | — | **MISSING** | `tests/ci/ci3-baseline.json` has no `S2-A1-*` entry |

### A2 — Usage metering, idempotent ledger, quota alerts

| Requirement | Test id | Status | Evidence |
|---|---|---|---|
| Every run metered: DMC, agent, provider/model, tokens in/out, cost, time, result | `S2-A2-T01` | **PARTIAL** | `ai_runs` stores input/output tokens and timestamps; cost is priced at read time by `server/ai/cost.ts` and booked by `091_ai_cost_line.sql` (`ai_cost` kind → `expense` / `ai_provider_payable`). No DMC column on `ai_runs` |
| Failure/timeout usage is not shown as zero | `S2-A2-AC01` | **MISSING** | Status values exist (`failed`, `budget_exceeded`), but nothing records partial usage on failure |
| One idempotent usage row per run; retry cannot double-charge | `S2-A2-T03` | **MISSING** | No `idempotency_key` on `ai_runs` or on the AI ledger path. The only idempotent index in the tree is `email_outbox` (031) |
| Monthly DMC quota monitored, alerts at **80 %** and **100 %** | `S2-A2-T04/T05` | **MISMATCH** | `server/ai/budget.ts:8` alerts at **70/90/100** and only at *platform* level (`platform_settings.ai_daily_token_ceiling`, `ai_daily_eur_cap`, `112_ai_budget_caps.sql`). Spec asks per-DMC monthly at 80/100 |
| At 100 % AI stops, booking continues | `S2-A2-T05` | **PARTIAL** | Platform halt works and is tested (`tests/server/gl5-ai-budget-caps.test.ts`, GL5-1/1b/1c/5). Simplified per-DMC stop with a booking positive control is not tested |
| Package price vs provider cost vs billable usage separated | `S2-A2-AC04` | **MISSING** | Cost is metered, price and billable usage are not modelled |
| Mutation `S2-A2-M01` caught | — | **MISSING** | No mutation removes an idempotency check |

### A3 — Isolated agents on the existing runtime, approval queue

| Requirement | Test id | Status | Evidence |
|---|---|---|---|
| Cross-tenant read refused | `S2-A3-T01` | **BASE** | `AG2`, `AG11`, `AG12` in `tests/server/agent-platform.test.ts`; mutation `M29` (DMC reads AI runs) and `M30` (seller identity reaches the model) guard it |
| No write without approval | `S2-A3-T02` | **BASE** | `AG3`, `AG10`; `approval_queue` + `decideApproval`; `M93` guards the owner-only approver check; `tests/server/ai-center.integration.test.ts` AP1..AP8 |
| Prompt/log redaction of net price, margin, fee, supplier, other DMC | `S2-A3-T03` | **BASE** | `AG9`, `AG11`, `AG12`; `M30` |
| Existing runtime and queue reused, no parallel service | `S2-A3-AC04` | **BASE** | `server/ai/{runtime,store,approvals}.ts` are the only path |
| AI failure does not stop booking | `S2-A3-T05` | **BASE** | `GL5-3` (no provider key: run fails cleanly, booking still works) |
| Mutation `S2-A3-M01` penalty gate removed | — | **PARTIAL** | `M93` covers owner-only approval; the broad "approval gate removed" mutation named `S2-A3-M01` does not exist under that id |

A3 is the healthy area. Every named agent inherits these guarantees for free, because they live in
the runtime, not in the agent.

### A4 — Provider-neutral, paid Model Router

| Requirement | Test id | Status | Evidence |
|---|---|---|---|
| One router, operator-managed paid providers, cost order | `S2-A4-T01` | **MISSING** | `server/ai/model.ts` picks a provider from `AI_PROVIDER` env or whichever key exists (Anthropic first). Two hard-coded families, no registry, no ordering, no operator UI |
| Auto-escalate on error/timeout/validation/quality | `S2-A4-T02/T03` | **MISSING** | No escalation. `modelForProvider` only prevents a foreign model id |
| DMC maximum tier never exceeded | `S2-A4-T04` | **MISSING** | No tier concept (same root as A1) |
| Data classes (`public` / `tenant-commercial` / `guest-personal`) | `S2-A4-T05` | **MISSING** | No data-class field on any provider record or request |
| Fail-closed: queue the task and alert the operator | `S2-A4-T06` | **MISSING** | No provider selection logic to fail. Owner alerts exist (`036_owner_notifications.sql`) but are not wired to a router |
| Task-type higher starting tier | `S2-A4-T07` | **MISSING** | — |
| Provider add/remove/order, no free model, no BYOK | `S2-A4-T08` | **MISSING** | No provider table, no admin route |
| Escalation obeys A2 ledger and A3 approval | `S2-A4-T09` | **MISSING** | — |
| Mutations `S2-A4-M01`, `S2-A4-M02` | — | **MISSING** | No entries in `ci3-baseline.json` |

A4 is the largest single build item. It is a platform service, not an agent, so it blocks nothing
in the eight agent cards directly — but every agent will eventually route through it.

### 3.1 Test-id coverage

`S2-A1-*`, `S2-A2-*`, `S2-A4-*` test ids appear **zero** times in `tests/`. The single grep hit is a
code comment, `tests/server/ai-center.integration.test.ts:131` (`// S2-A1-AC02: agent configuration is
operator-only`), which names the rule but is not the named test. `S2-A3` rules are
covered under the `AG*` and `GL5-*` names, not under the S2 ids. The annex says each implementation
PR must run its own `S2-A*-T*` and `S2-A*-M*` checks in CI; that convention is not yet in place.

---

## 4. Phase 8a / 8a+ obligations not yet met

Phase 8a+ says: *"All agents run on the #294 runtime (provider switch DeepSeek/Anthropic, knowledge
base + feedback log, owner-only approval for loss-making actions, AIC1 cost metering). Read-only
tools first; any change = proposal into approvals."*

| 8a+ promise | Status | Evidence |
|---|---|---|
| Runs on #294 runtime | **BASE** | `server/ai/agents/runner.ts` |
| Provider switch DeepSeek/Anthropic | **BASE** | `server/ai/model.ts:61-71`, `createModelClient`; GL5-5, MA1-H |
| **Knowledge base** | **MISSING** | No table, file or grep hit for `knowledge_base` in `server/ai/` or `server/migrations/` |
| **Feedback log** | **MISSING** | No table, no grep hit for `feedback` |
| Owner-only approval for loss-making actions | **BASE** | `approval_queue.owner_only` (091), `M93`, `ai-ma1.test.ts` S1-204 test |
| AIC1 cost metering, operator-only visibility | **BASE** | `091_ai_cost_line.sql`, `MA1-E/K`, `112_ai_budget_caps.sql` |
| Read-only tools first, change = proposal | **BASE** | `TOOL_MAP` in `tools-map.ts`; `makePlatformAgent` drops mutation tools for `owner-assistant` |
| DMC sees only its own book and only agents in its package | **PARTIAL** | Tenant isolation is solid (A3), the *package* half is missing (A1 module matrix has no `ai` row) |

The two documented-but-absent pieces are the knowledge base and the feedback log. Both are named in
the plan text and neither exists.

---

## 5. Ordered gap list (what to build, smallest first)

Each line names the owner issue and whether it is docs-only.

1. **Fix the UI id map** (`web/ai-agent-icons.js`): YIELD→`4yield`, DESK→`4desk`, LEDGER→`4ledger`,
   LINK→`4link`, CARE→`4care`. Without this, every later agent lands behind the wrong card.
   Code change, AI Center/UI lane, #296.
2. **Register DESK and YIELD (`4desk`, `4yield`) in `PLATFORM_AGENTS` + `TOOL_MAP`** so the runner can dispatch them.
   Code, AG3/AG7 lane.
3. **Merge AG2 GUARD** (PR #350, green except queue-skipped jobs) and **AG4 LEDGER** (PR #445).
4. **Build AG5 LINK** (#333). This needs `supplier_call_log` first — it does not exist at base.
5. **Finish AG8 CARE** (#568, three stacked PRs) after Phase 8c CRM1–CRM5.
6. **Add the `ai` package module row** (A1) plus per-DMC monthly quota, maximum tier and price
   columns, with the operator route and audit. Code, AI platform lane.
7. **Align quota alerts to 80/100 per DMC** (A2) and add a usage idempotency key.
8. **Build the Model Router** (A4) with provider registry, data classes, cost-ordered escalation,
   tier ceiling and fail-closed queue + alert. Largest item; it is a platform service.
9. **Add knowledge base and feedback log tables** (Phase 8a+ text).
10. **Port the S2 test ids and mutations** (`S2-A1-*`, `S2-A2-*`, `S2-A3-*`, `S2-A4-*`) into
    `tests/` and `tests/ci/ci3-baseline.json`.

Items 1–5 are per-agent and independent. Items 6–9 are one platform programme and should be one
tracked epic, not eight agent tasks.

---

---

## 6. Requirement IDs per agent

Every agent shares the same S2 requirement set. The per-agent difference is only the tool allowlist
and the data it reads, so this is one mapping, not eight.

| Req id | Applies to | Where it is met |
|---|---|---|
| `S2-A1-AC01..04` (enable/disable, quota, tier, price, no BYOK) | all AG1..AG8 | **missing** — no `ai` module row (`server/permissions.ts:7`) |
| `S2-A2-AC01..04` (metering, idempotency, 80/100 alerts, cost privacy) | all | **partial** — `ai_runs` + `091_ai_cost_line.sql`; alerts are 70/90/100 platform-wide (`budget.ts:8`) |
| `S2-A3-AC01..04` (tenant isolation, approval gate, redaction, reuse runtime) | all | **base** — `AG9..AG12`, `AP1..AP8`, `GL5-3`, `M29/M30/M93` |
| `S2-A4-AC01..05` (single router, escalation, tier ceiling, fail-closed) | all | **missing** — `server/ai/model.ts` reads env keys |
| `S2-A*-T01..T09`, `S2-A*-M01/M02` | all | **missing** as named ids; behaviour covered under `AG*`/`GL5-*`/`MA1-*` |

Agent-specific gates beyond S2: AG1 `owner_only` approval (`091`), AG2 critical thresholds →
panel + e-mail (`036_owner_notifications.sql`), AG3 problem-booking list, AG5 needs
`supplier_call_log` (absent), AG6 needs `query_log` (`093_query_log.sql`, present), AG7
`ai_agent_grants` (`096`), AG8 depends on Phase 8c CRM1–CRM5.

## 7. Open spec questions for the owner (max 5)

1. **`ai` module row or a separate AI toggle?** S2 A1 says AI is a row in the F2 package × module
   matrix. `server/permissions.ts:7` has nine modules and no `ai`. Confirm the row is added to
   `MODULES` (visible to DMC admins) and not kept as an operator-only setting.
2. **Quota unit: tokens, EUR, or both?** A2 says "monthly quota" without a unit. Today
   `ai_agents.daily_token_budget` is tokens per agent and `112` adds platform EUR caps. A per-DMC
   monthly quota needs one unit; token quota and EUR cap behave differently under escalation.
3. **Alert thresholds 80/100 or 70/90/100?** A2 fixes 80 % and 100 %. `budget.ts:8` alerts at
   70/90/100. Should the existing platform alerts stay at 70/90/100 and only the new per-DMC ones
   use 80/100, or move both to 80/100?
4. **Knowledge base and feedback log: still in scope?** Phase 8a+ names both; neither has a table.
   If they are still required, they need an owner decision on retention and on whether feedback is
   per DMC or platform-wide.
5. **Model Router ownership.** A4 is a platform service that no agent task owns. Should the eight
   agent cards wait for A4, or ship on the current two-provider switch (DeepSeek now, Anthropic
   later per #322/#382) and adopt the router afterwards?

---

## 8. What this document does not claim

- It does not claim PR #350 or PR #445 are correct; it records that the files exist on those heads.
- It does not re-verify CI on those PRs beyond the `gh pr checks` sample for #350 (Graphify pass,
  mutation jobs skipped in that run).
- It does not reserve migration numbers. Base max is `112_ai_budget_caps.sql`; PR #445 holds `127`,
  PR #350 holds `094_ai_4guard.sql`. Numbers must be picked at rebase time, as the FL-GAP doc also notes.
- Counts for the S2 test-id coverage are grep-level, on base `a2b742e`.

## 9. Evidence commands

```bash
# agent registry and dispatch surface
sed -n '1,30p' server/ai/agents/registry.ts
sed -n '1,25p' server/ai/agents/tools-map.ts
grep -rn "4desk\|4scout" server/ai/agents/registry.ts server/ai/agents/tools-map.ts   # no hits

# UI id map (the four wrong targets)
cat web/ai-agent-icons.js

# A1 package module list has no "ai"
sed -n '7p' server/permissions.ts

# A2 alert levels are 70/90/100 platform-wide, not 80/100 per DMC
sed -n '8p' server/ai/budget.ts
sed -n '1,10p' server/migrations/112_ai_budget_caps.sql

# A4: provider chosen from env, no router
sed -n '55,80p' server/ai/model.ts

# knowledge base and feedback log absent
grep -rniE "knowledge_base|feedback" server/ai/ server/migrations/     # no hits

# S2 test ids absent
grep -rn "S2-A[1-4]-" tests/ | wc -l

# migrations holding each agent
ls server/migrations/ | grep -E "095|096|101|112"
```
