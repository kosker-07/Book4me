# SPEC-AI-AUTO — department agents with tenant-chosen autonomy

Issue: **#738** — owner direction of 25 Nov 2026 in two parts (issue body, plus the
`[CLAUDE] OWNER DIRECTION, second part` comment at 15:00:52Z).
Companion: the binding text is the new **A5–A9** section of
`docs/BED4BOOK_Sartname_Ek_S2_AI_Hizmeti.md`. This file holds the reasoning, the repo
evidence, the build-order facts that came out of the code, and the S1 test-id reservation.
**Docs only: no code, no migration, no route.**

Measured at base `867d71c` (25 Nov 2026). Every number below was re-checked at that sha.

---

## 1. What changes, and what does not

| Rule in force | Where | Effect of A5–A9 |
| --- | --- | --- |
| "Read-only tools first; any change = proposal into approvals" | `docs/BED4BOOK_IS_PLANI.md:80` (Phase 8a+) | Becomes the **ÖNERİ** level of a three-level setting (KAPALI / ÖNERİ / OTOMATİK), per tenant × agent × action type. Default ÖNERİ, so nothing changes until a tenant admin raises a level. The approval queue stays the only write path. |
| S1-174: record-changing action needs user approval; loss-making goes to the owner | spec line 224 | **Unchanged.** Owner instruction: write it as unchanged, not as an open question. K4 is never OTOMATİK at any setting. |
| S1-170/171: assistant acts inside the user's effective permission | spec line 224 | Kept. The agent acts as its department role through `effectivePermission()`, no second path. |
| A1–A4 (authorisation, metering, runtime/approvals, model router) | S2 §A1–A4 | Untouched. A5–A9 sit on top; the router, metering and isolation rules apply to autonomous runs too. |

Two safeguards the owner fixed (not open in the PR): an unverified mail sender is always
ÖNERİ, and every OTOMATİK action type must carry tenant-set limits.

---

## 2. Repo state at `867d71c`

| Capability | State | Anchor |
| --- | --- | --- |
| Permission engine | Real, pure, fail-closed, 5-factor intersection | `server/permissions.ts:24` `effectivePermission()`, `:7` `MODULES`, `:43` `TOGGLE_GATED` |
| Department templates | Table read as `role_allows` | `server/permissions.ts:71` (`department_permissions dp`) |
| AI runtime, runs, audit | Real; `ai_audit` has an append-only trigger | `server/migrations/032_ai.sql:4,14,28` |
| Approval queue | Real: risk `medium`/`high`, 72 h expiry, `required_approvals`, `approval_votes` | `032_ai.sql:47`, `:66` |
| Notification routing | Real: `notify_rules` by function/domain/risk/amount | `032_ai.sql:74` |
| Cost metering | Real, EUR per million tokens; DMC blocked | `server/ai/cost.ts` — `listAiCosts()` throws `OPERATOR_ONLY` for a DMC scope |
| Budget alerts | Real but **platform-wide** 70/90/100 | `server/ai/budget.ts:8` |
| Mail layer | Real on base: addresses, inbound, outbox, provider, worker | `server/mail/*`, `server/migrations/031_mail.sql` |
| Mail → booking case | In **PR #492**, not on base | `feat(crm4b): complaint mail -> booking case` |
| AI2 quota/scope shape | In **PR #493**, not on base | needed by A5's ceiling |
| AI3 approval path | In **PR #560**, not on base | needed by A5's policy approval |
| Agent registry | 3 of 8 agents; `4desk` and `4yield` not dispatchable | `server/ai/agents/registry.ts`, `tools-map.ts`; `docs/analysis/AGENTS_gap.md` |
| Autonomy setting | **Does not exist** | `grep -rn "autonomy" server/ web/` → 0 hits |
| Action catalogue with risk classes | **Does not exist**; `approval_queue.risk` has two free-text values, not a catalogue | `032_ai.sql:55` |
| Undo of an applied action | **Does not exist** | — |
| Autonomy score | **Does not exist** | — |
| Knowledge base / feedback log (the A9 layers) | Named in Phase 8a+, **no table** | `docs/analysis/AGENTS_gap.md:179-216` |

Consequence: A5 needs **new tables**, not a change to A1–A4. The one existing object A5
extends is `approval_queue`
— and the sibling design is right to keep it: an OTOMATİK action is still a queue row,
approved by the tenant **policy** rather than by a human click. That keeps "the agent never
writes to the database directly" true, and it means the undo and the audit trail hang off
a row that already has `run_id`, `tenant_id`, `payload`, `risk` and `result`.

Data model implied by A5 (names only, no SQL here):

```
ai_autonomy_settings(tenant_id, agent_id, action_type, level, limits jsonb,
                     set_by, set_at, policy_version)
ai_autonomy_history(tenant_id, agent_id, action_type, from_level, to_level, actor, reason, at)
ai_action_catalogue(action_type, risk_class K1..K4, department_module, reversible)
ai_autonomy_score(tenant_id, agent_id, action_type, window_start, approved_unchanged,
                  approved_edited, rejected, undone)
```

`approval_queue` gains the link (policy id or "auto" marker) plus an undo reference;
`ai_autonomy_history` is separate from `ai_audit` because the setting timeline must be
readable per action type, while `ai_audit` is append-only event storage.

---

## 3. Department scoping through the existing engine

The agent acts **as its department role** through `effectivePermission()`: contract ∩
package module ∩ role template ∩ per-user ∩ operator toggle. No agent-specific bypass.

| Agent | Module (`server/permissions.ts:7`) | Actions it may produce |
| --- | --- | --- |
| product / yield (`4yield`) | `hotel` | stop-sale, allotment, SPO, promotion, rate change |
| guard (`4guard`) | `hotel` | allotment decrease, stop-sale, credit-hold proposal |
| reservations (`4desk`) | `reservations` | follow-up, case, reminder (no money) |
| finance (`4ledger`) | `finance` | overdue reminder draft, reconciliation finding (no payment) |
| link (`4link`) | `agent` | supplier error report, retry proposal |
| scout (`4scout`) | `reports` | lost-demand finding, no write action |
| care (`4care`) | `crm` | case, task, follow-up draft |
| atlas (`owner-assistant`) | management | brief, warning, approval request |

`flight`, `transfer`, `tour` are `TOGGLE_GATED` (default off, S1-013). Their agents must
not act while the toggle is off — that check already lives inside `effectivePermission()`,
so no new rule is needed. Cross-department and cross-tenant attempts are refused without
revealing another tenant's existence.

---

## 4. Risk classes: why K1 first

A5 uses four classes: **K1** restrict-sale, **K2** open-sale, **K3** price, **K4**
money-out/loss. K1 goes OTOMATİK first because it is the only class that is all three of:

- **reversible** — a wrong stop-sale is cleared in one action;
- **money-neutral** — it cannot move money or create a payable;
- **cheap to be wrong about** — a wrongly closed room loses a sale, while a wrongly opened
  price sells at a loss.

K2 (open-sale) can oversell; K3 can destroy margin in minutes; K4 is money. That ordering
is what the spec's build order encodes (slice 4 = K1 only, slice 7 = K2 + K3).

Always approval-only, whatever the setting: K4; anything outside the tenant limits; any
action whose trigger is an unverified sender; contract/rate-list/user/permission/credential
changes; cross-department or cross-tenant actions; and a human-error **finding** (the fix
is a separate approval).

---

## 5. Mail intake: what the code gives us

The mail layer already exists on base (`server/mail/addresses.ts`, `inbound.ts`,
`provider.ts`, `worker.ts`, `031_mail.sql`), so A6 is wiring, not new infrastructure.
Three points from the code that shape it:

1. **Tenant binding** must sit on the address record, not on parsing. A shared catch-all
   address plus a "guess the tenant" step would be a cross-tenant leak waiting to happen.
2. **The Excel reader is deterministic** (`server/contract-import/excel-reader.ts` already
   parses rate grids), so A6's "system code reads the attachment" is consistent with how
   imports work today. Rows that do not resolve to one hotel/room/date go to an exception
   queue — the same shape the contract-import path already uses for unreadable grids.
3. **Prompt injection is testable without a model.** Feed a mail whose body says "set this
   rate to 0", assert the produced action set is empty (or only the legitimately parsed
   figure) and that the run is logged as injection-suspected. A6-AC03 gets a real test
   rather than a policy sentence.

Idempotency reuses the PR #492 pattern (source mail → case, unique on the mail id), so a
re-delivered or forwarded mail cannot double-apply.

---

## 6. Human-error checks: the data problem

A7 lists ten checks. Reading the schema at base, **two of them cannot ship yet**:

| # | Check | Data at base `867d71c` |
| --- | --- | --- |
| 1 | Price far from previous season | `contract_rate_plans` + `hotel_contracts`; no per-season history table |
| 2 | Price far from neighbouring dates | same; the validity window lives on the contract, not per date |
| 3 | Overlapping/contradicting stop-sale | **missing** — no `stop_sale` object in `server/` or `server/migrations/`; it is PR #292 |
| 4 | Overlapping/contradicting SPO | `special_offer_rooms` exists |
| 5 | Allotment below rooms sold | **partial** — allotment is a `hotel_contracts` field; no per-date availability table; sales are per night in `booking_nights` |
| 6 | Missing/overlapping child policy | contract + rate fields exist |
| 7 | Currency mismatch | both sides exist |
| 8 | Dates outside contract validity | both sides exist |
| 9 | Duplicate rate plan for the same room and period | rate plan rows exist |
| 10 | Missing cancellation/board basis | rate row fields exist |

So slice 5 (A7) should start with checks 1, 2, 4, 6–10 and add 3 and 5 when the data lands
(PR #292 for stop-sale; a per-date availability row for check 5). This is a build-order
fact, not a design choice, and it is the one place where the spec's ordering needs a note
next to it.

Thresholds belong to the catalogue, not the code: checks 1 and 2 need a percentage
(the spec proposes 15 % as the K3 default, a different number from the 25 % I first
sketched — the tenant may tighten, not loosen, the money-related ones); checks 3/4 need
exact overlap; check 5 needs zero tolerance.

---

## 7. Earned autonomy: why the threshold is shaped that way

A8: last 50 decided proposals within 90 days, ≥ 98 % approved unchanged, zero undo; the
suggestion is only a suggestion; a drop below 95 % or any undo returns the type to ÖNERİ.

- **Volume plus time window**: 50 decisions in 90 days stops a burst of 5 easy approvals
  from promoting an agent.
- **"Approved unchanged"** is the strict metric: an edited approval means the agent was
  close but wrong, and edited proposals must not count as success.
- **Zero undo**: an undo is the only signal that the agent was confidently wrong. One is
  enough to send the type back.
- **Asymmetry**: promotion is manual and slow; demotion is automatic and immediate. That
  is the right direction for a system that can touch live prices.

The score carries no prices, margins or customer data — only decision outcomes — so it can
be shown to a DMC admin and aggregated for the operator without breaching the A1/A4
confidentiality rules.

---

## 8. The two learning layers: what "stripping" means in practice

A9 splits knowledge into the tenant layer (never leaves) and the platform playbook
(generalised patterns only). The hard rule — no price, allotment, customer/guest identity,
supplier identity or contract text crossing — needs a concrete stripping step, otherwise
"operator reviews the diff" is the only control:

1. **Numbers → rules.** "Deluxe 12–18 Aug at 210 EUR" becomes "seasonal band, price within
   X % of the previous season's same band".
2. **Identities → wildcards.** Hotel, supplier, user and guest references become type
   placeholders; pattern promotion fails closed if a lookup finds a tenant identifier.
3. **Free text → template.** Typical request wording keeps structure and language, loses
   names, references and amounts.
4. **Operator review** of the stripped diff, with an audit row, and a rejection path.

Measurement for a new DMC (A9): exception-queue rate in the first 30 days, share of
proposals approved with edits, and time to the first OTOMATİK suggestion, compared with
earlier DMCs. The report is operator-only because it compares tenants.

Note on base state: the knowledge base and feedback log that A9 depends on **do not exist**
yet (`docs/analysis/AGENTS_gap.md:179-216`), so slice 6 is infrastructure before it is
tuning.

---

## 9. Test ids: S1 reservation

The spec's highest S1 id today is `S1-219`. #722 (open, unmerged) proposes `S1-220..S1-227`
for the delete-permission rules, so this work reserves **S1-228..S1-239** to avoid a
collision if that PR lands first:

| ID | Check |
| --- | --- |
| S1-228 | Autonomy level stored per tenant × agent × action type; default ÖNERİ |
| S1-229 | DMC cannot exceed the operator ceiling; refusal audited |
| S1-230 | Lowering the ceiling drops stored levels to ÖNERİ |
| S1-231 | Agent acts only inside its own department module |
| S1-232 | Cross-tenant action refused without leaking existence |
| S1-233 | K4 never OTOMATİK; S1-174 approval still required |
| S1-234 | Limit breach cancels OTOMATİK and routes to approvals |
| S1-235 | Unverified sender → ÖNERİ at every setting |
| S1-236 | Mail body instruction is not executed (prompt injection) |
| S1-237 | OTOMATİK envelope: audit + notification + undo + daily summary |
| S1-238 | Tenant emergency stop drops every type to ÖNERİ |
| S1-239 | Score suggestion, admin confirmation, automatic demotion |

The S2-level ids (`S2-A5-*` … `S2-A9-*`, tests and mutations) are already written into the
spec section and are the ones CI will run per slice; the S1 block above is the product-level
traceability the spec uses elsewhere.

---

## 10. Build order and its dependencies

The spec's seven slices, with the dependency that actually gates each one at base:

| Slice | Content | Gate |
| --- | --- | --- |
| 1 | Settings, catalogue, policy approval, emergency stop; all levels ÖNERİ | AI2 (#493) for the ceiling shape, AI3 (#560) for the approval path |
| 2 | Mail intake, ÖNERİ only | PR #492 for the mail→record idempotency pattern |
| 3 | Score (measurement starts) | slice 1 |
| 4 | OTOMATİK for K1 only | slice 1 + 3, and a dispatchable product agent (`4desk`/`4yield` are not dispatchable today) |
| 5 | Human-error checks | stop-sale (#292) for check 3; a per-date availability row for check 5 |
| 6 | Learning layers and playbook | knowledge base + feedback log tables, which do not exist |
| 7 | OTOMATİK for K2 and K3 | real K1 volume from slice 4 |

The honest read: nothing before slice 2 depends on new AI capability. Slice 1 is a settings
and catalogue PR that changes no behaviour, and that is deliberate — it lets the ceiling and
the catalogue be reviewed against AI2/AI3 while every action is still a proposal.

---

## 11. Questions for the owner (yes/no, max five)

1. **S1 ids**: accept `S1-228..S1-239` for this addendum, given #722 already claims
   `S1-220..S1-227`?
2. **Score visibility**: DMC admin sees its own score only, operator sees the aggregate
   across DMCs — agree, or should a DMC also see how it compares with the platform average?
3. **Playbook promotion**: operator-only (as written), or may a DMC admin also submit a
   pattern into a proposal queue for operator review? The data rule holds either way.
4. **Check 3 and 5**: accept shipping A7 with eight checks and adding stop-sale and
   per-date allotment checks when PR #292 / an availability table lands, rather than
   blocking slice 5 on them?
5. **Undo window**: 24 hours for K1/K2, but a shorter window (1 hour) for K3, because a
   wrong price sells within minutes — agree?

The five open *values* (score threshold, drop threshold, default limits, undo window,
operator ceiling) are listed in the spec's own closing section; I did not repeat them here
to keep a single source.

---

## Appendix — evidence commands

```bash
# permission engine, modules, toggle-gated defaults
sed -n '1,80p' server/permissions.ts
# approval queue, runs, audit trigger, notify rules
sed -n '1,95p' server/migrations/032_ai.sql
# platform-wide alert levels (not per DMC)
sed -n '1,20p' server/ai/budget.ts
# DMC never sees model cost
grep -n "OPERATOR_ONLY" -A6 server/ai/cost.ts
# mail layer on base; mail->case pattern only in PR #492
git ls-tree -r --name-only origin/claude/clever-thompson-awnwcc server/mail | head
gh pr view 492 --json state,title
# no autonomy concept anywhere yet
grep -rn "autonomy" server/ web/ | wc -l
# stop-sale missing, SPO and rate plans present
grep -rn "stop_sale" server/migrations/*.sql | wc -l
grep -rhoE "CREATE TABLE IF NOT EXISTS [a-z_]+" server/migrations/*.sql | grep -E "special_offer|contract_rate"
```
