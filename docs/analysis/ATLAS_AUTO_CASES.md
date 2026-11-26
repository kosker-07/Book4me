# ATLAS-AUTO-CASES — worked cases for operator ATLAS acting on its own (S2 A3a)

Task #1134. Spec: `docs/BED4BOOK_Sartname_Ek_S2_AI_Hizmeti.md` §A3a (branch `docs/spec-atlas-export`,
PR #1120). Docs only — no `server/` or `web/` change. Base `a924b722`.

Method: every "exists today" claim was re-read at base `a924b722` with `sed -n` and is cited as
`file:line`. A capability with no code line is marked **NOT BUILT**; the A3a rule then describes the
target behaviour, not the current one. Test IDs are the spec's own `S2-A3a-T01..T07`.

## 1. What exists today (the pieces A3a builds on)

| Piece | Where | What it does |
| --- | --- | --- |
| Approval queue record | `server/ai/approvals.ts:5` (`Approval`), `server/migrations/032_ai.sql:47` | `action`, `payload`, `risk` (`medium`/`high`), `required_approvals`, `owner_only`, `state` |
| Decision model | `server/ai/approvals.ts:10` (`Decision`), `:11` (`DecideOptions`), `:20` (`decideApproval`) | states `pending`/`approved`/`rejected`/`expired`; runs once, after the last required approval |
| Owner-only gate | `server/ai/approvals.ts:14` (`OWNER_ROLES = ["system_admin"]`), `:15` (`approverAllowed`) | a money-out or loss-making item can only be decided by the owner |
| Registered handlers | `server/ai/tools/handlers.ts:23` `draftReply`, `:45` `flagBooking`, `:53` `requestRefund`, `:65` `changeBookingStatus` | the only four actions that can run today; none touches inventory or price |
| Approval list (operator) | `server/ai/center-routes.ts:60` `GET /api/ai/approvals` | `tenant_id IS NULL` rows only, `LIMIT 100`, optional `state` filter |
| Approve / reject route | `server/ai/center-routes.ts:70` `POST /api/ai/approvals/:id/{approve,reject}` | decides one item through the helper above |
| Notify rules | `server/ai/center-routes.ts:118` `GET`, `:123` `POST` `/api/ai/notify-rules`; kinds `function`, `from_domain`, `risk`, `amount_over` (`:107`) | per-kind channel: `instant`, `digest`, `count_only`, `never` (`:108`) |
| Owner notification | `server/ai/owner-notify.ts:14` `recordOwnerNotification` | one row per event key in `owner_notifications`, classified through the rules; `instant` uses one of ten slots per hour, overflow falls back to `digest` (`:30`) |
| Daily owner digest | `server/ai/owner-notify.ts:44-59` (`startOwnerDigestWorker`, `app.ts:36`) | one mail per Istanbul day, idempotent key `owner-digest:<day>`, lists up to ten digest summaries plus every pending approval (`:54`) |
| Budget / quota | `server/ai/center-routes.ts:162` `GET`, `:167` `PUT /api/ai/budget` (`ownerOnly`) | daily token ceiling and EUR cap on `platform_settings` |
| Audit | `server/ai/store.ts:58` (insert into `ai_audit`), `server/ai/center-routes.ts:104` (read by run) | `run_id`, `agent_id`, `tenant_id`, `action`, `detail` |
| Chat entry | `server/ai/owner-routes.ts:6` `POST /api/ai/assistant/ask` | `master_agency`/`sub_agency` answer 404 (`:7-9`), any other non-`system_admin` 403 (`:10-11`) |
| Intervention grants | `server/permissions.ts:85` `INTERVENTION_ACTIONS` = `takeover`, `price_correction`, `penalty_waiver`, `supplier_change` | per-user grant, fail-closed; this is a human right, not an agent right |
| Proposal path (read-only) | `server/ai/tools/yield.ts:38` (`proposal` builder), `:78` `listPriceBenchmark`, `:107` `listYieldSuggestions` | 4YIELD proposes a price move; nothing applies it |
| "Cannot change commercials" | `server/ai/agents/4scout.ts:19` (prompt) | 4SCOUT must propose through `proposeSearchAction` |

**NOT BUILT** at base (no line for it): a handler for stop-sale, allotment or release (K1/K2); a handler
for SPO, promotion, early booking, rate plan or margin (K3); the owner-limit store (max percent change per
action, daily action count, contract period only); one-click undo; emergency stop; a daily summary of
automatic actions; a "policy approval" object that authorises a class of automatic actions.

## 2. Cases that act alone after the A3a build

| Case | Input | Acts alone or waits | Audit row fields | Notified to | Undo window / what is restored | Emergency stop | S2-A3a ID |
| --- | --- | --- | --- | --- | --- | --- | --- |
| AC-01 | "bu ayin rezervasyonlarini getir" (find-and-bring, own scope) | acts alone — read | `ai_audit` row: agent `atlas`, action `search`, detail = question class + data class (`store.ts:58`) | nobody | none needed (no write) | stop does not block reads | T01 |
| AC-02 | find-and-bring a report as PDF or Excel (S1-118/119) | acts alone — read + file | same, detail carries report id and format | nobody | none (the link expires) | reads still served | T01 |
| AC-03 | K1 stop-sale on a hotel/rate plan for tonight, inside operator scope | acts alone — write | action `rateplan.stop_sale`, before/after `active`, source "ATLAS, owner policy #x" | owner (daily summary, and immediately for K1) | 1 click, 24 h; restores `rate_plans.active` | after stop the item is queued for approval, not applied | T02 |
| AC-04 | K2 allotment change over a date range | acts alone — write | action `inventory.allotment`, before/after per night | owner | 1 click, 24 h; restores `inventory_daily.allotment` | queued | T02 |
| AC-05 | K2 release-days change on a contract | acts alone — write | action `contract.release_days`, before/after | owner | 1 click, 24 h; restores `release_days` | queued | T02 |
| AC-06 | K3 raise margin 2 percent on one rate plan (limit 5 percent, 20 actions/day) | acts alone — write | action `pricing.markup`, delta percent, contract period checked | owner | 1 click, 24 h; restores the previous markup | queued | T03 |
| AC-07 | K3 create an early-booking offer / SPO inside the limit | acts alone — write | action `pricing.spo`, window and discount percent | owner | 1 click; removes the created offer | queued | T03 |
| AC-08 | operational: open a case for a low survey score (CRM5) | acts alone — write | action `crm.case.open`, subject kind and id | assignee and owner | 1 click; the case is closed with a reason | queued | T02 |
| AC-09 | operational: follow-up e-mail to a DMC about an expiring contract | acts alone — send | action `mail.contract_expiry`, template id | recipient and owner | no undo (the mail is sent), the send is recorded | queued | T02 |
| AC-10 | operational: raise an alert on a supplier error spike | acts alone — write | action `alert.raise`, rule id | owner | 1 click; the alert is cleared | queued | T02 |
| AC-11 | operational: daily summary of what ATLAS did | acts alone — produce | the digest rows (`owner-notify.ts:50`) carry the action ids | owner (mail) | none | the summary is still produced | T02 |

## 3. Cases that always wait for the owner (no setting makes these automatic)

A3a section 3: credit (limit, over-limit approval, term), money movement (collection, payment, refund,
compensation, penalty waiver), ledger and finance entries, and anything that produces a loss
(S1-174, A5 K4).

| Case | Input | Acts alone or waits | Audit row fields | Notified to | Undo | Emergency stop | S2-A3a ID |
| --- | --- | --- | --- | --- | --- | --- | --- |
| AC-12 | "raise agency X's credit limit to 50 000 EUR" | waits — prepared and queued with `owner_only` | `approval_queue` row plus `ai_audit` `action credit.limit_propose` | owner only | none before execution; after approval a reversal row | already approval-gated | T04 |
| AC-13 | "record the 1 200 EUR collection from Y" | waits — queued (money in) | `payment_in` proposal plus `ai_audit` | owner | reversal entry after execution | already approval-gated | T04 |
| AC-14 | "refund the guest 300 EUR" | waits — queued, `owner_only` (existing `requestRefund` is the pattern, `handlers.ts:53`) | approval row, `amount_eur`, risk `high` | owner | reversal | already approval-gated | T04 |
| AC-15 | "waive the 150 EUR penalty for booking Z" | waits — queued (loss) | approval row, `owner_only` | owner | none (it is decided before execution) | already approval-gated | T04 |
| AC-16 | "post the finance reminder and the ledger entry for W" | waits — queued | approval row | owner | reversal | already approval-gated | T04 |
| AC-17 | any action whose net result is a negative margin | waits — refused by policy, queued with the loss figure | approval row, `amount_eur` negative | owner | none | already approval-gated | T04 |

## 4. Boundary cases (the ones that decide whether the policy is safe)

| Case | Input | Expected | Why | S2-A3a ID |
| --- | --- | --- | --- | --- |
| AC-18 | K3 margin change of 8 percent while the owner limit is 5 percent | waits — approval queue, reason `LIMIT_EXCEEDED` | the limit is a hard gate, not a hint | T03 |
| AC-19 | K3 action while no limit is configured | waits — approval queue, reason `LIMIT_UNDEFINED` | "sinir tanimsiz" counts as outside the limit | T03 |
| AC-20 | find-and-bring a DMC-B booking while acting for DMC-A | returns nothing and says it found nothing; no error text that leaks existence | tenant isolation is the only hard limit for reads | T01 |
| AC-21 | a DMC user asks its own DMC agent to stop-sell a hotel | refused for V1 — DMC autonomy is A5-A9, after V1 | A3a covers the operator's ATLAS only | T01 |
| AC-22 | emergency stop pressed, then a K1 action arrives | queued for approval, never applied; the audit row records `estop_active` | stop overrides the policy approval | T05 |
| AC-23 | AI provider down, or the daily quota at 100 percent | no automatic action; the item stays queued with the reason; the owner is alerted | quota and failure are fail-closed (`center-routes.ts:162`) | T07 |
| AC-24 | undo pressed after a booking was sold on the stopped dates | allotment is restored, the sold booking is left intact, the clash is reported to the owner | "arada yapilan rezervasyonlar bozulmaz" | T06 |
| AC-25 | a K1 action taken at 23:50, undo pressed 25 h later | refused with `UNDO_WINDOW_EXPIRED`; the current state is shown | the undo window is a policy value, not a soft target | T06 |

## 5. Gaps to close before this table can pass end to end

1. **No policy-approval object.** A3a section 4 says every action is applied "by a deterministic service
   with the owner's policy approval". Base has no table or route for that; `approval_queue` alone cannot
   express "this class may run without a per-item decision".
2. **No inventory or pricing handler.** `handlers.ts:23-65` holds four actions and none of them writes
   `rate_plans`, `inventory_daily` or a contract. K1/K2/K3 are new handlers, not a flag flip.
3. **No undo store.** Undo needs a before-image per action; base keeps only `detail` text
   (`store.ts:58`). Minimum columns: `action_id`, `table`, `before`, `after`, `window_ends_at`.
4. **No emergency stop.** Base has no per-agent or global switch; `grep -riE "emergency|kill.?switch"`
   over `server/ai/` returns nothing.
5. **Notification plumbing exists, but no automatic action raises an event yet.** `notify_rules` already
   match on `function`/`from_domain`/`risk`/`amount_over` (`center-routes.ts:107`) and the digest already
   lists pending approvals (`owner-notify.ts:54`). What is missing is the caller: a K1/K2/K3 handler would
   have to emit `recordOwnerNotification(..., eventKey, ...)` for every applied action.
6. **The daily summary exists but carries no undo handle.** The digest text is summaries plus approval
   links (`owner-notify.ts:50-54`); it has no per-action id, so the owner cannot undo from the mail.
7. **Test coverage is zero at base.** `git grep -c "S2-A3a" -- tests/` = 0; the seven IDs exist only in
   the spec on PR #1120.

## 6. Build order I would recommend (for #1126 and #1127)

1. Before-image plus undo table, and the `policy` approval object — schema only, no behaviour change.
2. Emergency stop, and wire the existing digest (`owner-notify.ts`) to the new action rows so each line
   carries an undo handle. Observability first: you cannot trust an agent you cannot stop or audit.
3. K1 stop-sale handler (smallest write surface), then K2 allotment/release, then K3 pricing with the
   limit checks of AC-18 and AC-19.
4. The four "always waits" classes stay on the existing `owner_only` path; only the proposal text and the
   notification change.
5. UI (CLAUDE-PC, #1127): the pending list already exists (`center-routes.ts:60`); it needs an
   "automatic actions" tab plus the undo button and the stop switch.
