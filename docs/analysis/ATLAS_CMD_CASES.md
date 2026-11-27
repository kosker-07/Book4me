# ATLAS owner-command — the seven open review items as cases

Task: #1370 (ATLAS-CMD-CASES). Supports PR #1233 (ATLAS-CMD-1, #1193, M3).
Base: `claude/clever-thompson-awnwcc` @ `1d24a985`.
Measured head: `feature/atlas-cmd-1` @ `84699af6` (PR #1233, 15 files, MERGEABLE at measure time).
Review under test: Claude's `[CLAUDE] REJECTED @ a1a500ca` comment of 2026-11-27T18:44Z on #1233,
items 1-7. The head moved past the reviewed sha, so each row below records what the **head** does
now, not what the review saw.

Spec: S2 A3a is **not on base**. It lives at PR #1120 (`docs/spec-atlas-export`, head `f539f477`)
in `docs/BED4BOOK_Sartname_Ek_S2_AI_Hizmeti.md`: heading line 69, §1 71, §2 73-77, **§2a owner
command 79**, §2b 80-83, §3 85, §4 (with emergency stop) 87, test IDs 89 (`T08` owner command +
impact summary + no external source, `T09` credit/money/ledger prep only, `T05` emergency stop,
`T10` close DMC for sale, `T11` query limits). The base copy of the same file has §A3 at line 51
with AC02 (writes need approval) at 61 and the T01-T05 ID list at 65; §S1.20 of
`docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` is line 241.

## Case table

| # | Item | Spec | What the head does | Expected | Verdict |
|---|---|---|---|---|---|
| A1 | Tools wiring | A3a §2b 80-83, T08/T10/T11 (89) | Command route exists (`server/ai/owner-routes.ts:22-36`) and the handlers are registered (`server/ai/tools/handlers.ts:111-128`), but `server/ai/agents/tools-map.ts:13` still gives `owner-assistant` only `[...READ,"flagBooking"]` | The agent can call `closeDmcForSale`, `openDmcForSale`, `setQueryLimits`, `proposeMarginChange` from the command route | **FAIL** |
| A2 | 2FA session claim | A3a §2a 79 ("oturum ve 2FA ile doğrulanır") | `ownerCommandAttested` reads `users.totp_enabled` (`server/ai/atlas-policy.ts:358-362`), called at `owner-routes.ts:26` | The session token carries the 2FA-passed claim; a TOTP-enabled user with a non-2FA session cannot command | **FAIL** |
| A3 | Injection binding | A3a §2a 79 (mail/document/chat text is not a command), T08 | `runtime.ts:63-66` stamps **every** tool call of an `ownerCommand` run as `owner_command`; action and target come from the model's tool input | The applied action is bound to the owner's typed text; a command run that reads hostile mail must not apply the mail's action | **FAIL** |
| A4 | Per-seller deny rule | A3a §2b 80-83, T10 (89) | `setDmcSale` now flips seller allow rules (market) and buyer allow rules (distribution) with `scope` validation (`handlers.ts:78-97`), undo restores each rule's flag (`:99-110`) | Both sides closed, target must be `type='master'`, undo exact, and a control that the DMC's own sub-agency sale still works | **PARTIAL** |
| A5 | Impact summary | A3a §2a 79 ("Uygulamadan önce tek satır etki özeti") | Notification is `"Applied your command: " + a.action` (`atlas-policy.ts:346-347`), sent after the apply | One line before applying: what changes and how many agencies / products / rules / bookings are affected | **FAIL** |
| A6 | Emergency stop audit | A3a §4 87, T05 (89) | `applyOwnerCommand` never reads `atlas_policy.enabled`; the audit detail carries `{approvalId, policyId?, actionClass, action, source, undoId}` only (`atlas-policy.ts:338`); no T05 test | Owner command still applies while the stop is on, and the audit entry says so | **FAIL** |
| A7 | T09 test | A3a ID line 89 (`S2-A3a-T09`) | Test file has T08a-e, T10a/b, T11a-c only (`tests/server/atlas-owner-command.integration.test.ts:77,110,124,148,179,197,229,250,268,284`); money/credit/refund sits in T08c `:124`; no ledger or loss case | A `T09` that proves credit, money, ledger and loss only write the record | **FAIL** |

Summary: 0 PASS, 1 PARTIAL, 6 FAIL at `84699af6`.

## A1 — the command is reachable, the actions are not

The route is real and correctly gated: `system_admin` only, then `ownerCommandAttested`, then
`runPlatformAgent(pool, "owner-assistant", { trigger:"owner_command", ownerCommand:true })`
(`owner-routes.ts:22-36`). The gap is one table row: `tools-map.ts:13` gives the operator agent the
read set plus `flagBooking`. `closeDmcForSale` / `openDmcForSale` / `setQueryLimits` have approval
handlers (`handlers.ts:111-113,123`) and undo specs (`:113-114,128`) but **no tool declares them**,
and `proposeMarginChange` is mapped to `4yield` only (`tools-map.ts:21`; the tool itself is
`server/ai/tools/yield.ts:117`, risk `medium` at `:71`).

Consequence: the model cannot name any of the four actions, so `/api/ai/assistant/command` can only
ever produce `flagBooking` approvals. The tests do not catch it because T08d registers a fake
handler inline (`test:149`) and T10/T11 call `registerPlatformApprovalHandlers` and the policy
functions directly. Claude's item 1 wording — "tests call `enqueueApproval` with fake handlers" —
still holds at this head.

To PASS: add the four tool declarations for `owner-assistant` (or a command-only allowlist) and one
test that drives the HTTP route from a typed command to an applied record.

## A2 — "2FA-attested" is a database flag, not a session claim

`ownerCommandAttested` (`atlas-policy.ts:358-362`) answers `users.totp_enabled = true AND active`.
Nothing in the session token records that this session passed the second factor: `POST /api/auth/login`
(`server/app.ts:114`) issues the token and 2FA enrolment is forced separately
(`server/app.ts:141-143`, `server/totp-routes.ts`). So a user who enrolled TOTP months ago and logs
in with a password only — or whose `TOTP_ENFORCE` scope excludes them — satisfies the check.

T08e (`test:179-186`) asserts the flag path: true for an enrolled user, false after
`UPDATE users SET totp_enabled=false`, false for an unknown id. It never builds a session without the
challenge, so the spec sentence "komutun owner'dan geldiği oturum ve 2FA ile doğrulanır" is untested.

To PASS: put a `second_factor` (or `2fa_at`) claim in the token, require it at `owner-routes.ts:26`,
and add a case with an enrolled user and a token that lacks the claim.

## A3 — the flag is per run, not per action

`runtime.ts:63-66` writes `commandSource: input.ownerCommand ? "owner_command" : "tool"` for every
tool call the model makes in that run, and `store.ts:62,71` turns that into `command_source` and the
immediate-approval path. The owner's typed text (`input.prompt`) is passed to the model and never
parsed into an action + target. So within a command run, an action the model picked up from a tool
result (mail body, booking note, contract text) is stamped as the owner's command.

T08d (`test:148-177`) covers the weaker half: a `mail_ingest` run stays `pending` with
`command_source = "tool"` (`test:167-170`), and an `owner_command` run applies (`test:172-176`). It
does not build the reviewer's case — one command run that also reads hostile mail.

To PASS: derive the applied action from the command text (a small parser: verb + target + amount),
require the model's tool call to match it, and add the hostile-mail case.

## A4 — both sides are closed; two asks remain

At this head `setDmcSale` (`handlers.ts:78-97`) validates `scope` (`:84-85`), flips
`seller_agency_id=$1 AND effect='allow'` for `market` (`:88-89`) and `buyer_agency_id=$1 AND
effect='allow'` for `distribution` (`:93-94`), and the comment at `:71-74` states the intended effect
(market + distribution, panel and sub-agency sales untouched). `saleUndo` captures every rule around
the agency (`:75-77,100`) and restores each flag by id (`:101-108`). T10a asserts market and
distribution rules off, a `deny` rule untouched, `panel_open` unchanged, booking count unchanged, and
undo restoring all three rules (`test:197-227`); T10b asserts `scope=market` leaves the distribution
side alone (`test:229-240`).

Two of the reviewer's asks are still open:
- the target is checked only for `is_platform_owner` (`handlers.ts:83`); `agencies.type = 'master'`
  is never required, so a `sub_agency` id passes;
- no control assertion that the DMC's own sub-agency sale still works (T10's own sentence).

The implementation also satisfies the reviewer's intent without a literal deny row: closing writes
`active=false` on the allow rows, which is equivalent for a fail-closed filter, and undo restores the
previous flag per rule. Say that in the reply so the row is not re-litigated.

## A5 — no impact summary, and it is written after the fact

`applyOwnerCommand` notifies with `"Applied your command: " + a.action` (`atlas-policy.ts:346-347`)
after the transaction commits. Spec §2a asks for one line *before* applying: what changes and how
many agencies / products / rules / bookings are affected. The undo capture already reads the rows
(`:327`), so the counts exist at that moment and are simply not reported. No test asserts the text.

To PASS: build the summary from `before`/`after` captures, send it before the apply, assert it in a
test.

## A6 — the stop is ignored and unrecorded

`applyOwnerCommand` (`atlas-policy.ts:304-356`) checks `state`, `command_source`, `agent_id`,
`tenant_id`, `owner_only`, `required_approvals`, action class and K3 loss risk (`:310-323`). It never
reads `atlas_policy.enabled`, so an owner command applies while `emergencyStopAtlas`
(`:409-419`) is on. That matches the decision in the review ("the stop is for ATLAS's own
initiative"), but the audit detail at `:338` says nothing about the stop state, and there is no T05
case in the file (grep for `emergency` in the test returns nothing).

To PASS: add `emergencyStop: boolean` to the audit detail (read `atlas_policy.enabled` in the same
transaction) and one T05 case for owner command + stop on.

## A7 — T09 is missing

The test file covers `T08a-e` (`:77,110,124,148,179`), `T10a/b` (`:197,229`) and `T11a-c`
(`:250,268,284`). `S2-A3a-T09` ("credit / money / ledger: the owner command only prepares the
record") has no case of its own. T08c (`:124`) covers money, credit and refund through
`OWNER_TAP_REQUIRED`; `ledger` and `loss` are not exercised, which is exactly the reviewer's
sentence. Every test skips without `DATABASE_URL` and throws in CI (`:20-21`).

Base merge: PR #1233 is MERGEABLE at `84699af6` and the branch carries
`tests/ci/ci3-baseline.json` plus `M329-M332`, so the "merge base `e63579f9`" ask is satisfied; the
CI-runs-to-T08-T11 gap depends on #1243 being on base, not on this branch.

## What the review needs from the next push

1. Tools for the four command actions + one HTTP-level test (A1).
2. A 2FA claim in the session token, required by the route (A2).
3. Action bound to the owner's text + the hostile-mail case (A3).
4. `type='master'` on the target + the sub-agency sale control (A4).
5. Impact summary before apply (A5).
6. `emergencyStop` in the audit detail + T05 (A6).
7. `T09` for credit, money, ledger and loss (A7).

Graphify: this doc is docs-only. Reviewed over REST, not through MCP tools (`graphify: not
connected` in this lane).
