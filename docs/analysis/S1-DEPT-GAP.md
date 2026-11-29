# S1-DEPT-GAP — departments, roles, guiding and the AI management assistant (S1-010..S1-013, S1-204..S1-207)

Analysis only. Base `claude/clever-thompson-awnwcc` @ `99d9e34`, read 25 Nov 2026.
Re-checked at `86bb4331` (25 Nov): `web/app.js`, `web/i18n.js`, `tests/e2e/department-menu.e2e.mjs`
and `server/audit-read-routes.ts` are byte-identical to the stamp, so the line numbers below hold.

Source: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` §S1.2 (line 16, IDs at line 43) and §S1.18
(line 195, IDs at line 203). Both line references in task #720 are correct on base, and both ID ranges exist
as written. Unlike #556, #673, #674 and #682 the brief does not name IDs that belong to another section.

State scale (same as `docs/analysis/S1-SEC-GAP.md`):

- **DONE** — code and a test exist at base.
- **PARTIAL** — code exists but a named part of the clause, a test, or a panel is missing.
- **MISSING** — no implementation at base.

PR #690 (`test/s1-204-206-management-assistant`) is cited, not duplicated: it carries the MA2 work for
S1-204..S1-206. It was **CONFLICTING** at the time of writing, like most open AI PRs.

## 1. S1.2 — departments and menu

| ID | Clause (short) | State | Evidence at base | Open PR / issue | Proposed next task |
| --- | --- | --- | --- | --- | --- |
| S1-010 | Department navigation: the 18 Nov menu, independent Reports/Management menus, correct per panel | PARTIAL | Groups exist: `web/app.js:127` `operatorDepartments` (12 groups), `:141` `dmcDepartments` (8), `:585-588` panel selection and the `query-log` append, `:626-632` group build, `:676` `navItems`, `:695` group summaries, `:768` the `query-log` guard. Test: `tests/e2e/department-menu.e2e.mjs:97` asserts the top-level labels in order, `:104-105` transfer visible / tour visible, `:109-119` DMC sidebar reaches sub-agencies and credit approvals. Three clause parts are missing at base, all in `web/` — see §1.1 | — | The menu order and the two screen placements are `web/` work (Claude-PC lane, issue #756); this doc records the gap only |
| S1-011 | Role permissions: screen and action protection per role | DONE | `server/permissions.ts:7` `MODULES` (9), `:43` `TOGGLE_GATED`, `:55-63` fail-closed resolver (contract ∩ package ∩ role ∩ user ∩ toggle, `user_permission === false` wins at `:60`), `:71` `department_permissions` EXISTS check inside the SQL; `server/http.ts` `authenticate` / `roles` gate every router and re-check per request (no session cache, `permissions.ts:4-5`). Tests: `tests/server/f1-permissions.test.ts`, `tests/server/s1-011-013-module-gate.integration.test.ts` (`S1-011c` cases) | — | No gap. Note the module-gate test needs a database and skips without one (`{ skip }` at `:81`), so CI without PG does not run it |
| S1-012 | Guiding: guide list, guide-to-tour assignment, guide tour sale via voucher, per-tour voucher sale switched on/off by Operations; a closed tour blocks new voucher sales but old records stay visible | MISSING | `grep -rln "guide\|rehber" server/ web/ --include=*.ts --include=*.js` and `tests/` return **zero** hits. No `guides` or `tours` table in `server/migrations/`. `tour` exists only as a module name (`server/permissions.ts:7`) and as menu text `soon-tour` (`web/app.js:136`, `:142`), with no route behind it | — | Build task, same shape as FL1a: `guides` + `tours` tables, assignment route, per-tour `voucher_sale_open` flag with an operator/Operations toggle, sale gate `409 TOUR_VOUCHER_CLOSED`. Do not count the booking voucher as this feature |
| S1-013 | Flight default off, opened and closed for one DMC in a single action, activation cannot exceed the contract scope, one DMC never affects another | PARTIAL | Default off and per-agency toggle are real: `server/permissions.ts:43` `TOGGLE_GATED` includes `"flight"`, `:58` `agency_toggle ?? !TOGGLE_GATED.includes(module)`; `server/admin-routes.ts:697` `PUT /api/admin/agencies/:id/modules` (system_admin + back_office), audit `agency.modules_updated` at `:706`. Isolation test: `tests/server/s1-011-013-module-gate.integration.test.ts:112` (closing a module for DMC A leaves DMC B open) | #551 `feature/fl1a-flight-contracts` (OPEN, MERGEABLE) adds `requireFlight`; #668 stacks the S1-150..152 tests on it | The menu/API half needs a flight route to gate. At base `soon-flight` is only a label (`web/app.js:136`) and there is no `server/flight-*` file, so enforcement lands with #551. Mark this ID PARTIAL until #551 merges |

The spec's "Operations / Guiding" is encoded as one `operations` department holding `soon-transfer` and
`soon-tour`. There is no separate Guiding department, and the spec does not require one: the guiding
*content* is S1-012, which is missing.

### 1.1 Why S1-010 is PARTIAL at base

**Order.** §S1.2 lists the operator departments as Product & Contracts, Distribution & Pricing,
Reservations, Operations, Flight, Finance, Commercial, HR, Integrations, with Panel and Management as
the independent top-level menus and Reports outside the table. Base `operatorDepartments`
(`web/app.js:127-140`) renders Dashboard, Management, **Reservations, Product & Contracts,
Distribution & Pricing, Finance, Commercial, Operations, Flight, Integrations, Reports, HR**. Three
positions differ:

| Position | §S1.2 | base `web/app.js:127-140` |
| --- | --- | --- |
| 3-4 | Product & Contracts, Distribution & Pricing | Reservations, Product & Contracts |
| 6-7 | Operations, Flight | Finance, Commercial |
| 11-12 | HR, Integrations | Reports, HR |

`tests/e2e/department-menu.e2e.mjs:20-24` expects the base order, so the test locks the mismatch in.
It has to change with `web/app.js`; per the standing rule an existing assertion is never edited
silently, it needs Claude's approval with the change.

**Query log.** The screen is appended to the **Reports** department (`web/app.js:585-588`,
`system_admin` only). §S1.2 puts "sorgu kayıtları (S4.6)" under **Integrations**.

**Audit log.** §S1.2 lists `audit log` under Management. `web/` has no audit screen at all
(`grep -c audit web/app.js` = 0) while the read API exists (`server/audit-read-routes.ts:31`
`GET /api/admin/audit`, `system_admin` + `back_office`). The Management → Audit log entry and its
screen are missing.

**Panel parity.** The DMC sidebar is fine for this clause: `dmcDepartments` (`web/app.js:141-150`)
renders Dashboard, My Products, Reservations, Operations, Finance, My Sub-agencies, Management,
Reports, and `department-menu.e2e.mjs:30-33` asserts that order.

## 2. S1.18 — AI management assistant

| ID | Clause (short) | State | Evidence at base | Open PR / issue | Proposed next task |
| --- | --- | --- | --- | --- | --- |
| S1-204 | A loss-making operation or booking produces a warning and cannot be applied without the owner's own approval (back-office approval is not enough) | PARTIAL | Approval gate at base: `server/ai/approvals.ts:14-19` `OWNER_ROLES = ["system_admin"]`, `approverAllowed()` with the comment "Owner-only actions (money out, loss-making) are decided by the system administrator alone"; queue `server/migrations/032_ai.sql:47` `approval_queue`, `:66` `approval_votes`; financial handlers `server/ai/tools/handlers.ts:53` `requestRefund`, `:65` `changeBookingStatus`; second CRM path `server/crm-approval.ts:24` `requiresApproval(action, book)` | #690 (CONFLICTING): `server/ai/alerts.ts` +11, `server/ai/runtime.ts`, `server/app.ts` +2, tests `ai-ma2-management-assistant{,.integration}.test.ts`, mutations M180/M181 | The gate exists; the loss *detection* and the warning text do not. Land #690 after a rebase, then add the case "loss-making booking goes to system_admin even when a back-office user approves" |
| S1-205 | Quota / credit critical threshold produces a panel alert and an e-mail | PARTIAL | Implementation is real: `server/ai/alerts.ts:1-4` header (credit usage and allotment vs owner thresholds → `owner_notifications` kind `alert` + one owner e-mail, one alert per day per event key, unique `event_key`), `:12-13` `CREDIT_RATIO = 0.9` / `ALLOTMENT_MIN = 3`, `:30-35` channel from `notify_rules` and the insert. Budget side: `server/ai/budget.ts:8` `ALERT_LEVELS = [70, 90, 100]`, tested by `tests/server/gl5-ai-budget-caps.test.ts` | #690 adds the sweep wiring in `runtime.ts` | No test covers the credit/allotment alert *emission*; `tests/server/ai-ma1.test.ts:36` covers the underlying `listDmcCredit` / `listCriticalAllotment` tools, not the alert. One test that a breach writes `owner_notifications` once per day closes this |
| S1-206 | The assistant cannot put anything live or make a financial transaction without approval | PARTIAL | `server/ai/approvals.ts:1-3` (an agent can only queue medium/high risk; a human decides; the action runs exactly once after the last required approval), `approval_queue.required_approvals`, `owner_only` column; UI gate `tests/e2e/ai-approval-gate.e2e.mjs`; server tests `tests/server/ai-owner.integration.test.ts`, `ai-inbound.integration.test.ts` | #690 (S1-204..206 scope) | Financial is covered (`requestRefund`, `changeBookingStatus`). "Put live" is not modelled: the registered handlers are only `draftReply`, `flagBooking`, `requestRefund`, `changeBookingStatus` (`server/ai/tools/handlers.ts:23,45,53,65`). Add a publish handler or state in the spec that no assistant action can publish |
| S1-207 | Management chat and the e-mail channel stay consistent on the same record and both are audited | MISSING | No management chat surface exists: `server/ai/` has `center-routes.ts` (AI center settings), `owner-routes.ts` (owner console), `notify.ts` / `owner-notify.ts` (one-way alert e-mail). `notify_rules.channel` is a delivery channel for alerts, not a two-way channel. E-mail appears only as that delivery channel. No `conversations` / `threads` table in `server/migrations/` | — | Design task first: define the management conversation record and its audit row, then build one channel adapter. Two channels on one record cannot be built before the record exists |

## 3. Summary

| Section | Clauses | DONE | PARTIAL | MISSING |
| --- | --- | --- | --- | --- |
| S1.2 departments | 4 | 1 (S1-011) | 2 (S1-010, S1-013) | 1 (S1-012) |
| S1.18 AI management | 4 | 0 | 3 (S1-204, S1-205, S1-206) | 1 (S1-207) |
| **Total** | **8** | **1** | **5** | **2** |

Two findings worth carrying forward:

1. **S1-012 is a whole feature, not a gap to patch.** Guiding has no table, route, test or string anywhere
   in `server/`, `web/` or `tests/`. It also depends on a `tours` entity that does not exist, so it cannot be
   done as a single PR alongside FL1a's flight work; it needs its own slice.
2. **The assistant's approval gate is stronger than the spec text assumes.** Owner-only decisions are
   already restricted to `system_admin` (`server/ai/approvals.ts:14-19`), and financial handlers already
   route through the queue. The real gaps are the loss *warning* (#690) and the missing publish action
   (S1-206), not the gate itself.

## 4. Verification notes

- Spec refs re-checked against **base**, not the working tree: on base, line 43 is the S1.2 test-ID line and
  line 203 is the S1.18 test-ID line (§S1.18 starts at 195). A branch that inserts text into the spec shifts
  both, which is how a wrong "line 245" reading appears.
- Cite spot-check done with `sed -n` on `server/permissions.ts:43,58`, `server/admin-routes.ts:697`,
  `web/app.js:127,136`, `server/ai/approvals.ts:14`, `server/ai/alerts.ts:12`, `server/ai/alerts.ts:30`, `server/app.ts:1444`.
- PR #690 state read from the API on 25 Nov 2026: OPEN, CONFLICTING, head `test/s1-204-206-management-assistant`.
