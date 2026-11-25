# S1.20 assistant coverage — S1-170..S1-175, S1-177

Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` line 224.
Scope: `S1-170`, `S1-171`, `S1-172`, `S1-173`, `S1-174`, `S1-175`, `S1-177`.
`S1-176` (tenant/user isolation, 404) is out of scope here; it is pinned by separate tasks
(AI1 #490 covers the assistant-side slice, AI6 #537 the request-box slice).

Method: grep `tests/` by behaviour, `git log --all -S"<ID>" -- tests/`, and every open AI
PR head (`feature/ai1-assistant-scope`, `feature/ai2-assistant-enable`,
`feature/ai4-assistant-audit`, `feature/ai6-dev-request-box`).

Result: **7 of 7 clauses are already pinned.** No test and no product change is added by this
task, because any new test would duplicate an open or accepted PR. The reserved mutation IDs
`M188`/`M189` are not used and stay free.

## Map

| ID | Clause | Base tree | Pinned by |
|----|--------|-----------|-----------|
| S1-170 | Assistant reaches only the screens/records inside the user's **effective** authority | PARTIAL: ask route is operator-only (`server/ai/owner-routes.ts:9-12`); no per-user tool filter | PR #490 `tests/server/ai1-assistant-scope.integration.test.ts:84` (modules), `:93` (tenant); engine itself in `tests/server/f1-permissions.test.ts:12,20,26,30,33` |
| S1-171 | Assistant scope is a subset of the user's (read-only cannot write) | MISSING | PR #490 `ai1-assistant-scope.integration.test.ts:53` (read-only cannot write), `:69` (never wider) |
| S1-172 | Only the operator's authorised person opens/closes the assistant for operator users | PARTIAL: only `system_admin` may ask (`owner-routes.ts:9-12`); no enable switch | PR #493 `tests/server/ai2-assistant-enable.integration.test.ts:77`, `:98` |
| S1-173 | A DMC admin enables only its own users, inside operator quota/scope; overrun refused | MISSING | PR #493 `ai2-assistant-enable.integration.test.ts:120` (own users + scope), `:146` (seat quota) |
| S1-174 | A record-changing action runs only after approval; a loss-making action needs the owner | DONE | `tests/server/ai.integration.test.ts:53` (runs once), `:63` (reject), `:99` (concurrent reject), `:109` (retry once); `tests/server/ai-agents.integration.test.ts:53` (human actor on status history); `tests/server/ai-ma1.test.ts:69` (loss-making queued owner-only), `:263` (only owner approves) |
| S1-175 | Every assistant action is audited as assistant + user; cost measured per user | PARTIAL: cost is per run/agent (`ai-ma1.test.ts:121`); no acting user | PR #517 (**[CLAUDE] ACCEPTED**) `tests/server/ai4-assistant-audit-cost.integration.test.ts:88` (audit actor), `:124` (cost per user, operator-only read) |
| S1-177 | A missing capability opens a development request; no code/action; operator-only decision | MISSING | PR #537 (**[CLAUDE] ACCEPTED**) `tests/server/ai6-dev-request-box.integration.test.ts:82,107,117,141,160,177` |

## Why nothing is duplicated

- `S1-170`/`S1-171` live only on PR #490 (`server/ai/assistant-scope.ts`,
  `server/ai/agents/tools-map.ts`). Writing them here would copy that diff.
- `S1-172`/`S1-173` live only on PR #493 (`server/ai/assistant-enable.ts`,
  `server/ai/enable-routes.ts`, migrations 113/114). Copying them would fork the schema.
- `S1-175` and `S1-177` are already **[CLAUDE] ACCEPTED** on #517 and #537.
- `S1-174` needs no PR: the generic gate is in `server/ai/runtime.ts:59-65` and
  `server/ai/approvals.ts:decideApproval`, and both branches the spec names (user approval,
  owner-only loss-making) are pinned on the base tree. The rejected PR #560 adds booking
  status/price handlers, not the gate; this task does not depend on it and does not revive it.

## Caveats to carry forward

1. **S1-170 composition is not pinned by anyone yet.** PR #490's `toolsForUser` takes
   `modules` as a caller argument; nothing on that branch reads `server/permissions.ts`
   (`effectiveModules` / `PERMISSION_SQL`), and the live ask route still calls
   `runPlatformAgent`. So the engine and the filter are each tested, but the join is not.
   That join belongs to #490, which owns `agents/tools-map.ts`; it is flagged for #490 review
   rather than fixed here.
2. **#490 and #493 are open but not `[CLAUDE] ACCEPTED`** (#493 is `CONFLICTING`). If either is
   rejected or rewritten, `S1-170..S1-173` reopen. `S1-174`/`S1-175`/`S1-177` do not depend
   on them.
3. Spec distinguishes "the operator's authorised person" from the owner for `S1-172`. All
   current code (and #493) uses `system_admin` as that person. That is a product decision, not
   a test gap.
